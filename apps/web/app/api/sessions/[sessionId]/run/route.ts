import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAssessmentExecutionConfig,
  getLatestInterviewerTestSignal,
  recordSessionEvent
} from "@/lib/data";
import {
  buildPrivateTestFeedback,
  interviewerProbeForTestSignal,
  interviewerTestAcknowledgement
} from "@/features/interview/server/test-feedback";
import { getInterviewSnapshot } from "@/features/interview/server/harness";
import { scheduleObserverInBackground } from "@/lib/observer-scheduler";
import { publishInterviewerTestResult } from "@/lib/livekit-control";
import { publishLiveUpdate } from "@/lib/realtime";

const RunPayloadSchema = z.object({
  files: z.record(z.string())
});

type SandboxResult = {
  status: "passed" | "failed" | "timeout";
  stdout: string;
  stderr: string;
  durationMs: number;
  runId: string;
};

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const parsed = RunPayloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid code execution request." }, { status: 400 });
  }

  let execution;
  try {
    execution = await getAssessmentExecutionConfig(sessionId);
  } catch (error) {
    const errorId = crypto.randomUUID();
    console.error("Failed to load assessment execution configuration", {
      errorId,
      sessionId,
      error
    });
    return NextResponse.json({
      error: "The test configuration is temporarily unavailable.",
      note: "Restart the web app after database migrations, then retry.",
      errorId
    }, { status: 503 });
  }

  const allowedFiles = new Set(Object.keys(execution.starterFiles));
  const submittedFiles = Object.keys(parsed.data.files);
  if (
    submittedFiles.length !== allowedFiles.size
    || submittedFiles.some((file) => !allowedFiles.has(file))
  ) {
    return NextResponse.json({ error: "Submitted files do not match the candidate workspace." }, { status: 400 });
  }

  const runnerUrl = process.env.SANDBOX_RUNNER_URL;

  if (!runnerUrl) {
    return NextResponse.json({
      sessionId,
      status: "failed",
      durationMs: 0,
      stdout: "",
      stderr: "The sandbox runner is not configured.",
      command: execution.testCommand,
      note: "Set SANDBOX_RUNNER_URL to execute inside Docker."
    }, { status: 503 });
  }

  try {
    const response = await fetch(`${runnerUrl}/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        language: execution.language,
        files: {
          ...parsed.data.files,
          ...execution.testFiles
        },
        command: execution.testCommand
      })
    });
    const result = await response.json() as SandboxResult;
    const previousSignal = await getLatestInterviewerTestSignal(sessionId);
    const feedback = Object.keys(execution.testFiles).length
      ? buildPrivateTestFeedback({
          result,
          rules: execution.testFeedbackRules,
          previousPassed: previousSignal?.passed
        })
      : null;
    const candidateResult = feedback?.candidateResult ?? result;

    await recordSessionEvent(sessionId, {
      type: "test_run",
      actor: "system",
      at: new Date().toISOString(),
      sourceEventId: `test-run:${result.runId}`,
      payload: {
        status: result.status,
        durationMs: result.durationMs,
        runId: result.runId,
        stdout: candidateResult.stdout,
        stderr: candidateResult.stderr,
        testFeedback: feedback?.interviewerSignal ?? null
      }
    });
    const lifecycle = await getInterviewSnapshot(sessionId);
    scheduleObserverInBackground(sessionId, lifecycle.attemptId);
    if (feedback?.interviewerSignal) {
      const signal = feedback.interviewerSignal;
      const objective = interviewerProbeForTestSignal(signal);
      publishLiveUpdate({
        sessionId,
        type: "examiner_test_update",
        at: new Date().toISOString(),
        payload: {
          runId: signal.runId,
          message: interviewerTestAcknowledgement(signal),
          passed: signal.passed,
          total: signal.total
        }
      });
      try {
        const voiceDelivered = await publishInterviewerTestResult(sessionId, signal, objective);
        if (voiceDelivered) {
          await recordSessionEvent(sessionId, {
            type: "probe_selected",
            actor: "system",
            at: new Date().toISOString(),
            sourceEventId: `proactive-test-probe:${signal.runId}`,
            payload: {
              attemptId: lifecycle.attemptId,
              testRunId: signal.runId,
              objective,
              source: "proactive_voice"
            }
          });
        }
      } catch {
        // Captions and the persisted test event remain available if voice delivery fails.
      }
    }

    return NextResponse.json(candidateResult, { status: response.status });
  } catch {
    return NextResponse.json({
      sessionId,
      status: "failed",
      durationMs: 0,
      stdout: "",
      stderr: "The sandbox runner is not reachable.",
      command: execution.testCommand,
      note: "Start it with `docker compose up -d sandbox-runner` and retry."
    }, { status: 503 });
  }
}
