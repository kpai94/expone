import { EventEmitter } from "node:events";
import { InterviewPlanSchema, type EvaluationUpdate, type RealtimeSessionState } from "@expone/core";

type LiveUpdate = { sessionId: string; type: string; at: string; payload: Record<string, unknown> };
type Store = {
  emitter: EventEmitter;
  states: Map<string, RealtimeSessionState>;
};

const globalRealtime = globalThis as unknown as { exponeRealtime?: Store };
const store = globalRealtime.exponeRealtime ?? {
  emitter: new EventEmitter(),
  states: new Map<string, RealtimeSessionState>()
};
globalRealtime.exponeRealtime = store;
store.emitter.setMaxListeners(100);

export function getRealtimeState(sessionId: string): RealtimeSessionState {
  return store.states.get(sessionId) ?? {
    phase: "connecting",
    activeQuestionId: null,
    activeTurnId: null,
    mediaHealth: "healthy",
    pendingProbeIntentId: null,
    transcriptCursor: 0
  };
}

export function updateRealtimeState(sessionId: string, patch: Partial<RealtimeSessionState>) {
  const state = { ...getRealtimeState(sessionId), ...patch };
  store.states.set(sessionId, state);
  publishLiveUpdate({ sessionId, type: "session_state", at: new Date().toISOString(), payload: state });
  return state;
}

export function publishLiveUpdate(update: LiveUpdate) {
  store.emitter.emit(sessionIdChannel(update.sessionId), update);
}

export function subscribeLiveUpdates(sessionId: string, listener: (update: LiveUpdate) => void) {
  const channel = sessionIdChannel(sessionId);
  store.emitter.on(channel, listener);
  return () => store.emitter.off(channel, listener);
}

function sessionIdChannel(sessionId: string) {
  return `session:${sessionId}`;
}

export function chooseExaminerReply(interviewPlan: unknown, evaluation: EvaluationUpdate) {
  const plan = InterviewPlanSchema.parse(interviewPlan);
  const question = plan.questions.find((item) => item.id === evaluation.questionId) ?? plan.questions[0];
  const probe = question.probeIntents.find((item) => item.id === evaluation.probeIntentId);
  return probe?.prompt ?? "Thanks. Continue with your implementation, and explain what you verify next.";
}
