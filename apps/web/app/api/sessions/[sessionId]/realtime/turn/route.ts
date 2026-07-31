import { NextResponse } from "next/server";
import { InterviewPlanSchema, type SessionEvent } from "@expone/core";
import { evaluateCandidateTurn } from "@expone/ai";
import { getPendingInterviewerTestSignal, getSessionView, recordSessionEvent } from "@/lib/data";
import { publishLiveUpdate, updateRealtimeState } from "@/lib/realtime";
import { getInterviewSnapshot } from "@/features/interview/server/harness";
import { interviewerProbeForTestSignal } from "@/features/interview/server/test-feedback";
import { buildInterviewActivityContext } from "@/features/interview/server/activity";
import { scheduleObserverInBackground } from "@/lib/observer-scheduler";
import { evaluateReadinessWithAgent } from "@/features/interview/server/readiness";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const configuredSecret = process.env.REALTIME_AGENT_SECRET;
  if (configuredSecret && request.headers.get("x-expone-agent-secret") !== configuredSecret) {
    return NextResponse.json({ error: "Unauthorized agent event." }, { status: 401 });
  }
  const { sessionId } = await params;
  const body = await request.json() as { text?: string; sourceEventId?: string };
  const text = body.text?.trim();
  if (!text) return NextResponse.json({ error: "A finalized transcript is required." }, { status: 400 });

  const session = await getSessionView(sessionId);
  const plan = InterviewPlanSchema.parse(session.assessment.interviewPlan);
  const question = plan.questions[0];
  const lifecycle = await getInterviewSnapshot(sessionId);
  const isIntroduction = !lifecycle.workspaceRevealed;
  const turnId = crypto.randomUUID();
  const sourceEventId = body.sourceEventId || crypto.randomUUID();
  const transcriptAt = new Date().toISOString();
  const transcriptEvent = {
    type: "transcript_final",
    actor: "candidate",
    at: transcriptAt,
    sourceEventId,
    payload: {
      turnId,
      attemptId: lifecycle.attemptId,
      speaker: "candidate",
      text,
      questionId: isIntroduction ? null : question.id,
      source: "livekit_stt"
    }
  } satisfies SessionEvent;
  let evidenceEventId = sourceEventId;
  let persisted = true;
  try {
    const event = await recordSessionEvent(sessionId, transcriptEvent);
    evidenceEventId = event.id;
  } catch {
    persisted = false;
  }
  if (persisted && lifecycle.workspaceRevealed) {
    scheduleObserverInBackground(sessionId, lifecycle.attemptId);
  }
  const activity = buildInterviewActivityContext({
    sessionId,
    attemptId: lifecycle.attemptId,
    events: [...session.events, transcriptEvent],
    observedAt: transcriptAt,
    trigger: "candidate_turn"
  });
  if (isIntroduction) {
    const previousIntroTurns = session.events.filter((event) => event.type === "transcript_final" && event.payload.attemptId === lifecycle.attemptId && event.payload.questionId == null).length;
    const readiness = await evaluateReadinessWithAgent({
      sessionId,
      attemptId: lifecycle.attemptId!,
      preferredName: session.candidate.name,
      text,
      introTurnCount: previousIntroTurns + 1
    });
    if (!readiness.ready) {
      return NextResponse.json({
        readiness,
        confirmationPrompt: readiness.confirmationPrompt,
        persisted,
        activitySnapshot: activity.snapshot,
        interventionDecision: activity.decision,
        observerContext: activity.observerContext
      });
    }
    return NextResponse.json({
      nextCommand: {
        commandId: `voice-introduction:${turnId}`,
        type: "reveal_workspace",
        issuedBy: "examiner",
        payload: { reason: "Introductory exchange completed" }
      },
      questionPrompt: session.assessment.prompt,
      readiness,
      persisted,
      activitySnapshot: activity.snapshot,
      interventionDecision: activity.decision,
      observerContext: activity.observerContext
    });
  }
  const evaluation = evaluateCandidateTurn({ turnId, questionId: question.id, text, interviewPlan: plan, evidenceEventId });
  const probe = question.probeIntents.find((item) => item.id === evaluation.probeIntentId) ?? null;
  const testFeedback = await getPendingInterviewerTestSignal(sessionId);
  const testFeedbackPrompt = testFeedback ? interviewerProbeForTestSignal(testFeedback) : null;
  if (testFeedback && testFeedbackPrompt) {
    try {
      await recordSessionEvent(sessionId, {
        type: "probe_selected",
        actor: "system",
        at: new Date().toISOString(),
        sourceEventId: `test-feedback-probe:${testFeedback.runId}`,
        payload: {
          testRunId: testFeedback.runId,
          objective: testFeedbackPrompt,
          suggestedProbeIntentIds: testFeedback.suggestedProbeIntentIds,
          testFeedback
        }
      });
    } catch { persisted = false; }
  }
  if (persisted) {
    try {
      await recordSessionEvent(sessionId, {
        type: "evaluation_update",
        actor: "system",
        at: new Date().toISOString(),
        sourceEventId: crypto.randomUUID(),
        payload: evaluation
      });
    } catch { persisted = false; }
  }
  updateRealtimeState(sessionId, {
    phase: probe ? "probe" : "question",
    activeQuestionId: question.id,
    activeTurnId: turnId,
    pendingProbeIntentId: probe?.id ?? null
  });
  publishLiveUpdate({ sessionId, type: "evaluation_update", at: new Date().toISOString(), payload: evaluation });
  return NextResponse.json({
    evaluation,
    probePrompt: testFeedbackPrompt ?? probe?.objective ?? null,
    testFeedback,
    persisted,
    activitySnapshot: activity.snapshot,
    interventionDecision: activity.decision,
    observerContext: activity.observerContext
  });
}
