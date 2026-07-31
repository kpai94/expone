import {
  DOMAIN_SCHEMA_VERSION,
  NormalizedSessionEventSchema,
  type InterviewState,
  type NormalizedSessionEvent
} from "./contracts";
import { canonicalize, orderNormalizedEvents } from "./snapshots";
import type { SessionEvent } from "../schemas";

type LegacyEventContext = {
  sessionId: string;
  attemptId: string;
};

function eventIdentity(event: SessionEvent) {
  if (event.sourceEventId) return event.sourceEventId;
  if (event.sequence !== undefined) return `sequence:${event.sequence}`;
  return `${event.type}:${event.at}:${canonicalize(event.payload)}`;
}

export function adaptLegacySessionEvent(
  event: SessionEvent,
  context: LegacyEventContext
): NormalizedSessionEvent {
  const identity = eventIdentity(event);
  const payloadAttemptId =
    typeof event.payload.attemptId === "string" ? event.payload.attemptId : context.attemptId;

  return NormalizedSessionEventSchema.parse({
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    sessionId: context.sessionId,
    attemptId: payloadAttemptId,
    correlationId: identity,
    causationId: identity,
    idempotencyKey: `legacy:${context.sessionId}:${identity}`,
    occurredAt: event.at,
    eventId: identity,
    eventType: event.type,
    actor: event.actor,
    sequence: event.sequence ?? null,
    data: {
      sourceEventId: event.sourceEventId ?? null,
      originalType: event.type,
      originalActor: event.actor,
      originalAt: event.at,
      originalSequence: event.sequence ?? null,
      originalPayload: event.payload
    }
  });
}

export function adaptLegacySessionEvents(
  events: SessionEvent[],
  context: LegacyEventContext
) {
  return orderNormalizedEvents(events.map((event) => adaptLegacySessionEvent(event, context)));
}

export function replayLegacyInterviewState(
  events: SessionEvent[],
  attemptId?: string
): InterviewState {
  let state: InterviewState = "created";

  for (const event of [...events].sort((left, right) => {
    const leftSequence = left.sequence ?? Number.MAX_SAFE_INTEGER;
    const rightSequence = right.sequence ?? Number.MAX_SAFE_INTEGER;
    return leftSequence - rightSequence || left.at.localeCompare(right.at);
  })) {
    const eventAttemptId =
      typeof event.payload.attemptId === "string" ? event.payload.attemptId : null;
    if (attemptId && eventAttemptId && eventAttemptId !== attemptId) continue;

    if (event.type === "session_resumed") state = "introduction";
    if (event.type === "workspace_revealed") state = "coding";
    if (event.type === "submission") state = "submitted";
    if (event.type === "review_override" && event.actor === "system") state = "review_ready";
    if (event.type === "scorecard_generated" && event.actor === "reviewer") state = "reviewed";
  }

  return state;
}
