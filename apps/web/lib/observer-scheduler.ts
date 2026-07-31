import { Queue } from "bullmq";
import {
  AgentTaskSchema,
  DOMAIN_SCHEMA_VERSION,
  type SessionEvent
} from "@expone/core";
import type { ObserverInput } from "@expone/interview-agents";
import { getSessionView } from "@/lib/data";

const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };
const globalObserver = globalThis as unknown as { exponeObserverQueue?: Queue };
const observerQueue = globalObserver.exponeObserverQueue
  ?? new Queue("interview-observer", { connection });
globalObserver.exponeObserverQueue = observerQueue;
observerQueue.on("error", () => {
  // Redis failure degrades observation only; deterministic interview control continues.
});

function activeAttemptEvents(events: SessionEvent[], attemptId: string) {
  const start = events.findIndex(
    (event) => event.type === "session_resumed" && event.payload.attemptId === attemptId
  );
  if (start < 0) return [];
  return events.slice(start).filter((event) =>
    event.payload.attemptId == null || event.payload.attemptId === attemptId
  );
}

function observerInput(sessionId: string, attemptId: string, events: SessionEvent[], observedAt: string): ObserverInput | null {
  const relevant = activeAttemptEvents(events, attemptId)
    .filter((event) =>
      event.type === "transcript_final"
      || event.type === "code_edit"
      || event.type === "test_run"
    )
    .filter((event) => Boolean(event.sourceEventId))
    .slice(-40)
    .map((event) => {
      const status = event.payload.status;
      const testStatus: "passed" | "failed" | "timeout" | null =
        status === "passed" || status === "failed" || status === "timeout" ? status : null;
      return {
        sourceEventId: event.sourceEventId!,
        sequence: event.sequence ?? null,
        type: event.type as "transcript_final" | "code_edit" | "test_run",
        at: event.at,
        text: typeof event.payload.text === "string" ? event.payload.text : null,
        file: typeof event.payload.file === "string" ? event.payload.file : null,
        code: typeof event.payload.code === "string" ? event.payload.code.slice(0, 12_000) : null,
        testStatus
      };
    });
  if (!relevant.length) return null;
  return { sessionId, attemptId, observedAt, validForSeconds: 120, events: relevant };
}

export async function scheduleObserver(sessionId: string, attemptId: string | null) {
  if (!attemptId) return false;
  const session = await getSessionView(sessionId);
  const occurredAt = new Date().toISOString();
  const input = observerInput(sessionId, attemptId, session.events, occurredAt);
  if (!input) return false;
  const latestSourceEventId = input.events.at(-1)!.sourceEventId;
  const task = AgentTaskSchema.parse({
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    sessionId,
    attemptId,
    correlationId: `interview:${sessionId}:${attemptId}`,
    causationId: latestSourceEventId,
    idempotencyKey: `observer-task:${sessionId}:${attemptId}:${latestSourceEventId}`,
    occurredAt,
    taskId: crypto.randomUUID(),
    taskType: "observe_interview",
    agentId: "observer",
    agentVersion: "1.0.0",
    input,
    deadline: new Date(Date.parse(occurredAt) + 30_000).toISOString(),
    callBudget: {
      maxModelCalls: 1,
      maxInputTokens: 8_000,
      maxOutputTokens: 500,
      maxDurationMs: 20_000
    },
    allowedTools: []
  });
  await observerQueue.add("observe", task, {
    delay: 2_500,
    attempts: 2,
    backoff: { type: "exponential", delay: 1_000 },
    removeOnComplete: 100,
    removeOnFail: 100,
    deduplication: {
      id: `observer-${sessionId}-${attemptId}`,
      ttl: 5_000,
      extend: true,
      replace: true,
      keepLastIfActive: true
    }
  });
  return true;
}

export function scheduleObserverInBackground(sessionId: string, attemptId: string | null) {
  void scheduleObserver(sessionId, attemptId).catch(() => {
    // Observer scheduling is advisory and must never block the interview.
  });
}
