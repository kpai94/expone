import { describe, expect, it } from "vitest";

import {
  AgentResultSchema,
  AgentTaskSchema,
  DOMAIN_SCHEMA_VERSION,
  EvidenceItemSchema,
  EvaluationReportSchema,
  InterviewCommandSchema,
  InvalidInterviewTransitionError,
  adaptLegacySessionEvents,
  createEvaluationSnapshot,
  replayLegacyInterviewState,
  transitionInterview,
  type InterviewCommand,
  type SessionEvent
} from "@expone/core";

const occurredAt = "2026-07-30T16:00:00.000Z";

function command(
  type: InterviewCommand["type"],
  actor: InterviewCommand["actor"],
  payload: Record<string, unknown> = {},
  id: string = type
) {
  return InterviewCommandSchema.parse({
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    sessionId: "session-1",
    attemptId: "attempt-1",
    correlationId: "interview-1",
    causationId: `cause:${id}`,
    idempotencyKey: `key:${id}`,
    occurredAt,
    commandId: `command:${id}`,
    type,
    actor,
    payload
  });
}

describe("versioned agent contracts", () => {
  it("requires correlation and idempotency metadata on durable tasks", () => {
    const valid = {
      schemaVersion: DOMAIN_SCHEMA_VERSION,
      sessionId: "session-1",
      attemptId: "attempt-1",
      correlationId: "evaluation-1",
      causationId: "submission-1",
      idempotencyKey: "evidence:attempt-1",
      occurredAt,
      taskId: "task-1",
      taskType: "extract_evidence",
      agentId: "evidence-agent",
      agentVersion: "1.0",
      input: { snapshotId: "snapshot-1" },
      deadline: "2026-07-30T16:01:00.000Z",
      callBudget: {
        maxModelCalls: 1,
        maxInputTokens: 8_000,
        maxOutputTokens: 2_000,
        maxDurationMs: 30_000
      },
      allowedTools: ["read_snapshot"]
    };

    expect(AgentTaskSchema.parse(valid).taskType).toBe("extract_evidence");
    expect(() => AgentTaskSchema.parse({ ...valid, idempotencyKey: undefined })).toThrow();
  });

  it("validates evidence-backed reports and bounded agent results", () => {
    expect(() => EvidenceItemSchema.parse({
      evidenceId: "evidence-1",
      schemaVersion: DOMAIN_SCHEMA_VERSION,
      sessionId: "session-1",
      attemptId: "attempt-1",
      dimensionId: "ai-verification",
      behaviorId: "targeted-test",
      observation: "Candidate verified the suggestion with a targeted test.",
      sourceEventIds: ["event-1", "event-2"],
      factIds: ["fact-1"],
      interactionChainIds: ["chain-1"],
      polarity: "positive",
      confidence: 0.92,
      limitations: [],
      extractorVersion: "1.0"
    })).not.toThrow();

    expect(() => EvaluationReportSchema.parse({
      reportId: "report-1",
      schemaVersion: DOMAIN_SCHEMA_VERSION,
      sessionId: "session-1",
      attemptId: "attempt-1",
      snapshotId: "snapshot-1",
      reportType: "ai_collaboration",
      rubricVersion: "adr-0002-v1",
      dimensions: [{
        dimensionId: "ai-verification",
        level: "insufficient_evidence",
        matchedAnchorIds: [],
        evidenceIds: [],
        contradictoryEvidenceIds: [],
        confidence: 0.4,
        limitations: ["Copilot response was not persisted."],
        reviewReasons: ["critical_dimension_missing"],
        evaluatorVersion: "1.0"
      }],
      limitations: [],
      requiresHumanReview: true,
      reviewReasons: ["critical_dimension_missing"],
      evaluatorVersion: "1.0",
      createdAt: occurredAt
    })).not.toThrow();

    expect(() => AgentResultSchema.parse({
      schemaVersion: DOMAIN_SCHEMA_VERSION,
      sessionId: "session-1",
      attemptId: "attempt-1",
      correlationId: "evaluation-1",
      causationId: "task-1",
      idempotencyKey: "result:task-1",
      occurredAt,
      resultId: "result-1",
      taskId: "task-1",
      agentId: "evidence-agent",
      agentVersion: "1.0",
      status: "completed",
      output: { evidenceIds: ["evidence-1"] },
      confidence: 1.2,
      error: null,
      modelProvider: "openai",
      modelId: "evaluation-model",
      promptVersion: "1.0",
      durationMs: 1200
    })).toThrow();
  });
});

describe("deterministic interview state machine", () => {
  it("moves through the approved lifecycle and schedules evaluation", () => {
    let state = transitionInterview(
      "created",
      command("start_interview", "candidate", { preferredName: "Maya" })
    ).nextState;
    state = transitionInterview(
      state,
      command("request_readiness", "examiner")
    ).nextState;
    state = transitionInterview(
      state,
      command("confirm_ready", "examiner")
    ).nextState;
    state = transitionInterview(
      state,
      command("complete_countdown", "system")
    ).nextState;
    state = transitionInterview(
      state,
      command("submit_interview", "candidate", { submissionEventId: "event-8" })
    ).nextState;

    const evaluation = transitionInterview(
      state,
      command("begin_evaluation", "system", { snapshotId: "snapshot-1" })
    );

    expect(evaluation.nextState).toBe("evaluating");
    expect(evaluation.sideEffects).toContain("enqueue_evaluation");
    expect(evaluation.scheduledTaskTypes).toEqual(["extract_evidence"]);
  });

  it("rejects invalid and unauthorized transitions without side effects", () => {
    expect(() =>
      transitionInterview("introduction", command("submit_interview", "candidate"))
    ).toThrow(InvalidInterviewTransitionError);

    expect(() =>
      transitionInterview("countdown", command("complete_countdown", "candidate"))
    ).toThrow("candidate is not authorized");
  });

  it("returns the same identity for an idempotently repeated command", () => {
    const ready = command("confirm_ready", "examiner", {}, "ready-1");
    const first = transitionInterview("awaiting_readiness", ready);
    const second = transitionInterview("awaiting_readiness", ready);

    expect(second.transitionId).toBe(first.transitionId);
    expect(second.event).toEqual(first.event);
  });
});

describe("legacy compatibility and evaluation snapshots", () => {
  const legacyEvents: SessionEvent[] = [
    {
      type: "session_resumed",
      actor: "candidate",
      at: "2026-07-30T16:00:00.000Z",
      sourceEventId: "resume-1",
      sequence: 1,
      payload: { attemptId: "attempt-1", preferredName: "Maya" }
    },
    {
      type: "workspace_revealed",
      actor: "ai",
      at: "2026-07-30T16:01:00.000Z",
      sourceEventId: "reveal-1",
      sequence: 2,
      payload: { attemptId: "attempt-1", commandId: "ready-1" }
    },
    {
      type: "submission",
      actor: "candidate",
      at: "2026-07-30T16:10:00.000Z",
      sourceEventId: "submission-1",
      sequence: 3,
      payload: {
        attemptId: "attempt-1",
        files: { "src/contains_duplicate.py": "def contains_duplicate(nums): return False" }
      }
    }
  ];

  it("preserves legacy event data and replays the current demo lifecycle", () => {
    const adapted = adaptLegacySessionEvents(legacyEvents, {
      sessionId: "demo-session",
      attemptId: "attempt-1"
    });

    expect(adapted.map((event) => event.eventType)).toEqual([
      "session_resumed",
      "workspace_revealed",
      "submission"
    ]);
    expect(adapted[2]?.data.originalPayload).toEqual(legacyEvents[2]?.payload);
    expect(replayLegacyInterviewState(legacyEvents, "attempt-1")).toBe("submitted");
  });

  it("produces the same canonical snapshot for equivalent event and object order", async () => {
    const events = adaptLegacySessionEvents(legacyEvents, {
      sessionId: "demo-session",
      attemptId: "attempt-1"
    });
    const base = {
      sessionId: "demo-session",
      attemptId: "attempt-1",
      assessmentVersion: "assessment-1:v1",
      rubricVersion: "adr-0002-v1",
      createdAt: "2026-07-30T16:10:01.000Z",
      visibleTestResultIds: ["test-2", "test-1"],
      hiddenTestResultIds: ["hidden-1"],
      degradationEventIds: []
    };

    const first = await createEvaluationSnapshot({
      ...base,
      events,
      finalFiles: {
        "src/z.py": "z = 1",
        "src/a.py": "a = 1"
      }
    });
    const second = await createEvaluationSnapshot({
      ...base,
      events: [...events].reverse(),
      visibleTestResultIds: ["test-1", "test-2"],
      finalFiles: {
        "src/a.py": "a = 1",
        "src/z.py": "z = 1"
      }
    });

    expect(first.snapshotHash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.snapshotHash).toBe(first.snapshotHash);
    expect(second.snapshotId).toBe(first.snapshotId);
    expect(second.events.map((event) => event.sequence)).toEqual([1, 2, 3]);
  });
});
