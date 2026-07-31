import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  AgentRegistry,
  StructuredAgentHarness,
  defineAgent,
  type ModelGateway
} from "@expone/agent-runtime";
import {
  AgentTaskSchema,
  DOMAIN_SCHEMA_VERSION,
  type AgentResult,
  type AgentTask
} from "@expone/core";
import {
  DefaultAgentTaskRouter,
  type WorkflowScheduler
} from "@expone/interview-orchestrator";

const now = "2026-07-30T18:00:00.000Z";

const observerDefinition = defineAgent({
  id: "observer",
  version: "1.0.0",
  taskType: "observe_interview",
  promptVersion: "1.0.0",
  inputSchema: z.object({ eventIds: z.array(z.string()).min(1) }),
  outputSchema: z.object({ progress: z.string().min(1) }),
  modelPolicy: { capability: "economical_structured_output" },
  permittedTools: ["read_snapshot"],
  instructions: ({ eventIds }) => `Observe ${eventIds.length} events.`
});

function task(overrides: Partial<AgentTask> = {}) {
  return AgentTaskSchema.parse({
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    sessionId: "session-1",
    attemptId: "attempt-1",
    correlationId: "interview-1",
    causationId: "event-1",
    idempotencyKey: "observer:attempt-1:1",
    occurredAt: now,
    taskId: "task-1",
    taskType: "observe_interview",
    agentId: "observer",
    agentVersion: "1.0.0",
    input: { eventIds: ["event-1"] },
    deadline: "2026-07-30T18:01:00.000Z",
    callBudget: {
      maxModelCalls: 1,
      maxInputTokens: 2_000,
      maxOutputTokens: 500,
      maxDurationMs: 5_000
    },
    allowedTools: ["read_snapshot"],
    ...overrides
  });
}

describe("agent runtime", () => {
  it("validates model output and persists a versioned result", async () => {
    const generate = vi.fn(async () => ({
      output: { progress: "Candidate is implementing a set-based approach." },
      provider: "local",
      modelId: "fixture-model",
      confidence: 0.9
    }));
    const saved: AgentResult[] = [];
    const harness = new StructuredAgentHarness(
      { generate } as ModelGateway,
      { save: async (result) => { saved.push(result); } },
      { now: () => new Date(now), createId: () => "result-1" }
    );

    const result = await harness.execute(observerDefinition, task());

    expect(result.status).toBe("completed");
    expect(result.output).toEqual({
      progress: "Candidate is implementing a set-based approach."
    });
    expect(result.modelProvider).toBe("local");
    expect(result.promptVersion).toBe("1.0.0");
    expect(saved).toEqual([result]);
    expect(generate).toHaveBeenCalledOnce();
  });

  it("rejects unpermitted tools before invoking a model", async () => {
    const generate = vi.fn();
    const harness = new StructuredAgentHarness(
      { generate } as unknown as ModelGateway,
      undefined,
      { now: () => new Date(now), createId: () => "result-2" }
    );

    const result = await harness.execute(
      observerDefinition,
      task({ allowedTools: ["read_hidden_tests"] })
    );

    expect(result.status).toBe("failed");
    expect(result.error?.code).toBe("tool_not_permitted");
    expect(result.error?.retryable).toBe(false);
    expect(generate).not.toHaveBeenCalled();
  });

  it("classifies invalid structured output without exposing it", async () => {
    const harness = new StructuredAgentHarness(
      {
        generate: async () => ({
          output: { progress: "" },
          provider: "local",
          modelId: "fixture-model"
        })
      },
      undefined,
      { now: () => new Date(now), createId: () => "result-3" }
    );

    const result = await harness.execute(observerDefinition, task());

    expect(result.status).toBe("failed");
    expect(result.output).toBeNull();
    expect(result.error?.code).toBe("schema_validation_failed");
  });

  it("registers each agent definition exactly once", () => {
    const registry = new AgentRegistry().register(observerDefinition);

    expect(registry.get("observer")).toBe(observerDefinition);
    expect(() => registry.register(observerDefinition)).toThrow("already registered");
    expect(() => registry.get("missing")).toThrow("not registered");
  });
});

describe("agent task router", () => {
  it("keeps realtime execution separate from asynchronous scheduling", async () => {
    const completed = {
      status: "completed"
    } as AgentResult;
    const harness = {
      execute: vi.fn(async () => completed)
    };
    const scheduler: WorkflowScheduler = {
      schedule: vi.fn(async (scheduledTask) => ({
        taskId: scheduledTask.taskId,
        acceptedAt: now
      })),
      cancel: vi.fn(async () => undefined)
    };
    const router = new DefaultAgentTaskRouter(harness, scheduler);
    const agentTask = task();

    expect(await router.executeRealtime(observerDefinition, agentTask)).toBe(completed);
    expect(await router.schedule(observerDefinition, agentTask)).toEqual({
      taskId: "task-1",
      acceptedAt: now
    });
    expect(harness.execute).toHaveBeenCalledOnce();
    expect(scheduler.schedule).toHaveBeenCalledOnce();
  });
});
