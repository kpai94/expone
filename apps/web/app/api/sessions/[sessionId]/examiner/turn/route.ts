import { NextResponse } from "next/server";
import { InterviewPlanSchema, type SessionEvent } from "@expone/core";
import { evaluateCandidateTurn } from "@expone/ai";
import { getPendingInterviewerTestSignal, getSessionView, recordSessionEvent } from "@/lib/data";
import { chooseExaminerReply, publishLiveUpdate, updateRealtimeState } from "@/lib/realtime";
import { executeAgentCommand, getInterviewSnapshot } from "@/features/interview/server/harness";
import { interviewerProbeForTestSignal } from "@/features/interview/server/test-feedback";
import { buildInterviewActivityContext } from "@/features/interview/server/activity";
import { scheduleObserverInBackground } from "@/lib/observer-scheduler";
import { evaluateReadinessWithAgent } from "@/features/interview/server/readiness";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const body = await request.json() as { message?: string };
  const text = body.message?.trim();
  if (!text) return NextResponse.json({ error: "A transcript or typed message is required." }, { status: 400 });

  const session = await getSessionView(sessionId);
  const plan = InterviewPlanSchema.parse(session.assessment.interviewPlan);
  const lifecycle = await getInterviewSnapshot(sessionId);
  const isIntroduction = !lifecycle.workspaceRevealed;
  const turnId = crypto.randomUUID();
  const transcriptSourceId = crypto.randomUUID();
  const transcriptAt = new Date().toISOString();
  const questionId = plan.questions[0].id;
  const transcriptEvent = {
    type: "transcript_final",
    actor: "candidate",
    at: transcriptAt,
    sourceEventId: transcriptSourceId,
    payload: {
      turnId,
      attemptId: lifecycle.attemptId,
      speaker: "candidate",
      text,
      questionId: isIntroduction ? null : questionId,
      confidence: null,
      source: "typed_fallback"
    }
  } satisfies SessionEvent;
  let persisted = true;
  let evidenceEventId = transcriptSourceId;
  try {
    const transcript = await recordSessionEvent(sessionId, transcriptEvent);
    evidenceEventId = transcript.id;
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
        reply: readiness.confirmationPrompt,
        questionReady: false,
        readiness,
        persisted,
        activitySnapshot: activity.snapshot,
        interventionDecision: activity.decision,
        observerContext: activity.observerContext
      });
    }
    const reply = `It’s great to meet you. Let’s move into the coding exercise: ${session.assessment.prompt}`;
    const command = await executeAgentCommand(sessionId, {
      commandId: `typed-introduction:${turnId}`,
      type: "reveal_workspace",
      issuedBy: "examiner",
      payload: { reason: "Introductory exchange completed" }
    });
    updateRealtimeState(sessionId, { activeQuestionId: questionId, activeTurnId: turnId });
    if (persisted) {
      try {
        await recordSessionEvent(sessionId, { type: "examiner_turn", actor: "ai", at: new Date().toISOString(), sourceEventId: crypto.randomUUID(), payload: { turnId, message: reply, questionId, transition: "question_revealed" } });
      } catch { persisted = false; }
    }
    return NextResponse.json({
      reply: command.acknowledged ? reply : "I’m having trouble opening the workspace. I’ll retry; you can also use the recovery control in a moment.",
      questionReady: command.acknowledged,
      readiness,
      persisted: persisted && command.persisted,
      activitySnapshot: activity.snapshot,
      interventionDecision: activity.decision,
      observerContext: activity.observerContext
    }, { status: command.acknowledged ? 200 : 503 });
  }
  const evaluation = evaluateCandidateTurn({ turnId, questionId, text, interviewPlan: plan, evidenceEventId });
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
    } catch {
      persisted = false;
    }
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
    } catch {
      persisted = false;
    }
  }
  const reply = testFeedbackPrompt ?? chooseExaminerReply(plan, evaluation);
  let examinerEventId = crypto.randomUUID();
  if (persisted) {
    try {
      const examinerEvent = await recordSessionEvent(sessionId, {
        type: "examiner_turn",
        actor: "ai",
        at: new Date().toISOString(),
        sourceEventId: crypto.randomUUID(),
        payload: { turnId, message: reply, questionId, probeIntentId: evaluation.probeIntentId }
      });
      examinerEventId = examinerEvent.id;
    } catch {
      persisted = false;
    }
  }
  const state = updateRealtimeState(sessionId, {
    phase: evaluation.probeIntentId ? "probe" : "question",
    activeQuestionId: questionId,
    activeTurnId: turnId,
    pendingProbeIntentId: evaluation.probeIntentId,
    transcriptCursor: persisted ? 1 : 0
  });
  publishLiveUpdate({ sessionId, type: "evaluation_update", at: new Date().toISOString(), payload: evaluation });
  return NextResponse.json({
    reply,
    evaluation,
    testFeedback,
    state,
    eventId: examinerEventId,
    persisted,
    activitySnapshot: activity.snapshot,
    interventionDecision: activity.decision,
    observerContext: activity.observerContext
  });
}
