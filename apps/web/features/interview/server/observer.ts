import { ObserverOutputSchema, type ObserverOutput } from "@expone/interview-agents";
import type { SessionEvent } from "@expone/core";

export function latestFreshObserverOutput(
  events: SessionEvent[],
  attemptId: string | null,
  observedAt: string
): ObserverOutput | null {
  if (!attemptId) return null;
  for (const event of [...events].reverse()) {
    if (
      event.type !== "agent_result"
      || event.payload.agentId !== "observer"
      || event.payload.attemptId !== attemptId
    ) continue;
    const parsed = ObserverOutputSchema.safeParse(event.payload.output);
    if (!parsed.success) continue;
    const availableSourceIds = new Set(events.map((candidate) => candidate.sourceEventId).filter(Boolean));
    if (parsed.data.sourceEventIds.some((sourceEventId) => !availableSourceIds.has(sourceEventId))) {
      continue;
    }
    if (Date.parse(parsed.data.validUntil) <= Date.parse(observedAt)) return null;
    return parsed.data;
  }
  return null;
}

export function formatObserverContext(observation: ObserverOutput | null) {
  if (!observation) return null;
  return [
    "Advisory Observer context; source events remain authoritative:",
    observation.summary,
    observation.approach ? `Observed approach: ${observation.approach}` : null,
    observation.currentFocus ? `Likely current focus: ${observation.currentFocus}` : null,
    observation.uncertainty ? `Explicit uncertainty: ${observation.uncertainty}` : null,
    `Valid until: ${observation.validUntil}.`
  ].filter(Boolean).join("\n");
}
