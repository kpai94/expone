import { describe, expect, it } from "vitest";
import {
  deterministicObserverFallback,
  observerAgentDefinition,
  ObserverOutputSchema
} from "@expone/interview-agents";
import type { SessionEvent } from "@expone/core";
import {
  formatObserverContext,
  latestFreshObserverOutput
} from "../../apps/web/features/interview/server/observer";

const attemptId = "attempt-observer";
const transcriptId = "transcript-1";
const codeId = "code-1";

const observerInput = {
  sessionId: "session-1",
  attemptId,
  observedAt: "2026-07-30T20:00:00.000Z",
  validForSeconds: 120,
  events: [
    {
      sourceEventId: transcriptId,
      sequence: 2,
      type: "transcript_final" as const,
      at: "2026-07-30T19:59:40.000Z",
      text: "I am using a set and checking each number.",
      file: null,
      code: null,
      testStatus: null
    },
    {
      sourceEventId: codeId,
      sequence: 3,
      type: "code_edit" as const,
      at: "2026-07-30T19:59:55.000Z",
      text: null,
      file: "src/contains_duplicate.py",
      code: "seen = set()",
      testStatus: null
    }
  ]
};

function event(
  type: SessionEvent["type"],
  at: string,
  sourceEventId: string,
  payload: Record<string, unknown>
): SessionEvent {
  return { type, actor: "system", at, sourceEventId, payload };
}

describe("observer agent", () => {
  it("is registered as a bounded asynchronous observation capability", () => {
    expect(observerAgentDefinition).toMatchObject({
      id: "observer",
      version: "1.0.0",
      taskType: "observe_interview",
      permittedTools: []
    });
  });

  it("produces an evidence-linked deterministic fallback", () => {
    const output = deterministicObserverFallback(observerInput);

    expect(output.summary).toContain("src/contains_duplicate.py");
    expect(output.approach).toContain("using a set");
    expect(output.sourceEventIds).toEqual([transcriptId, codeId]);
    expect(output.observedThrough).toBe("2026-07-30T19:59:55.000Z");
    expect(output.validUntil).toBe("2026-07-30T20:02:00.000Z");
  });

  it("selects and formats a fresh observation", () => {
    const output = deterministicObserverFallback(observerInput);
    const events: SessionEvent[] = [
      event("transcript_final", observerInput.events[0].at, transcriptId, {
        attemptId,
        text: observerInput.events[0].text
      }),
      event("code_edit", observerInput.events[1].at, codeId, {
        attemptId,
        file: observerInput.events[1].file
      }),
      event("agent_result", "2026-07-30T20:00:01.000Z", "agent-result-1", {
        agentId: "observer",
        attemptId,
        output
      })
    ];

    const selected = latestFreshObserverOutput(
      events,
      attemptId,
      "2026-07-30T20:01:00.000Z"
    );

    expect(selected).toEqual(output);
    expect(formatObserverContext(selected)).toContain("Advisory Observer context");
  });

  it("rejects stale observations", () => {
    const output = deterministicObserverFallback(observerInput);
    const events: SessionEvent[] = [
      event("transcript_final", observerInput.events[0].at, transcriptId, { attemptId }),
      event("code_edit", observerInput.events[1].at, codeId, { attemptId }),
      event("agent_result", "2026-07-30T20:00:01.000Z", "agent-result-1", {
        agentId: "observer",
        attemptId,
        output
      })
    ];

    expect(latestFreshObserverOutput(
      events,
      attemptId,
      "2026-07-30T20:02:01.000Z"
    )).toBeNull();
  });

  it("rejects observations that cite events outside the session timeline", () => {
    const output = ObserverOutputSchema.parse({
      ...deterministicObserverFallback(observerInput),
      sourceEventIds: ["invented-source"]
    });
    const events: SessionEvent[] = [
      event("agent_result", "2026-07-30T20:00:01.000Z", "agent-result-1", {
        agentId: "observer",
        attemptId,
        output
      })
    ];

    expect(latestFreshObserverOutput(
      events,
      attemptId,
      "2026-07-30T20:01:00.000Z"
    )).toBeNull();
  });

  it("degrades to no context when observer execution failed", () => {
    const events: SessionEvent[] = [
      event("agent_result", "2026-07-30T20:00:01.000Z", "agent-result-failed", {
        agentId: "observer",
        attemptId,
        status: "failed",
        output: null,
        error: { code: "model_execution_failed", retryable: true }
      })
    ];

    expect(latestFreshObserverOutput(
      events,
      attemptId,
      "2026-07-30T20:01:00.000Z"
    )).toBeNull();
    expect(formatObserverContext(null)).toBeNull();
  });
});
