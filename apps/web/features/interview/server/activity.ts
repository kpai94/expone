import {
  decideIntervention,
  projectInterviewActivity,
  type InterventionTrigger
} from "@expone/interview-orchestrator";
import type { SessionEvent } from "@expone/core";
import { getRealtimeState } from "@/lib/realtime";

type ActivityContextInput = {
  sessionId: string;
  attemptId: string | null;
  events: SessionEvent[];
  observedAt?: string;
  trigger: InterventionTrigger;
};

export function buildInterviewActivityContext(input: ActivityContextInput) {
  const realtime = getRealtimeState(input.sessionId);
  const snapshot = projectInterviewActivity({
    sessionId: input.sessionId,
    attemptId: input.attemptId,
    phase: realtime.phase,
    mediaHealth: realtime.mediaHealth,
    events: input.events,
    observedAt: input.observedAt ?? new Date().toISOString()
  });
  return {
    snapshot,
    decision: decideIntervention(snapshot, input.trigger)
  };
}
