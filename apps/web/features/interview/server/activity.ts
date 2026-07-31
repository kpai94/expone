import {
  decideIntervention,
  projectInterviewActivity,
  type InterventionTrigger
} from "@expone/interview-orchestrator";
import type { SessionEvent } from "@expone/core";
import { getRealtimeState } from "@/lib/realtime";
import { formatObserverContext, latestFreshObserverOutput } from "./observer";

type ActivityContextInput = {
  sessionId: string;
  attemptId: string | null;
  events: SessionEvent[];
  observedAt?: string;
  trigger: InterventionTrigger;
};

export function buildInterviewActivityContext(input: ActivityContextInput) {
  const realtime = getRealtimeState(input.sessionId);
  const observedAt = input.observedAt ?? new Date().toISOString();
  const snapshot = projectInterviewActivity({
    sessionId: input.sessionId,
    attemptId: input.attemptId,
    phase: realtime.phase,
    mediaHealth: realtime.mediaHealth,
    events: input.events,
    observedAt
  });
  const observation = latestFreshObserverOutput(input.events, input.attemptId, observedAt);
  return {
    snapshot,
    decision: decideIntervention(snapshot, input.trigger),
    observerContext: formatObserverContext(observation)
  };
}
