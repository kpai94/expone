import {
  AgentResultSchema,
  DOMAIN_SCHEMA_VERSION,
  type AgentResult,
  type AgentTask
} from "@expone/core";
import { ZodError } from "zod";
import type {
  AgentDefinition,
  AgentHarness,
  AgentResultRepository,
  ModelGateway
} from "./contracts";

type HarnessOptions = {
  now?: () => Date;
  createId?: () => string;
};

export class StructuredAgentHarness implements AgentHarness {
  private readonly now: () => Date;
  private readonly createId: () => string;

  constructor(
    private readonly modelGateway: ModelGateway,
    private readonly resultRepository?: AgentResultRepository,
    options: HarnessOptions = {}
  ) {
    this.now = options.now ?? (() => new Date());
    this.createId = options.createId ?? (() => crypto.randomUUID());
  }

  async execute<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ): Promise<AgentResult> {
    const startedAt = this.now();
    const base = {
      schemaVersion: DOMAIN_SCHEMA_VERSION,
      sessionId: task.sessionId,
      attemptId: task.attemptId,
      correlationId: task.correlationId,
      causationId: task.taskId,
      idempotencyKey: `agent-result:${task.taskId}`,
      resultId: this.createId(),
      taskId: task.taskId,
      agentId: definition.id,
      agentVersion: definition.version,
      promptVersion: definition.promptVersion
    };

    let result: AgentResult;
    try {
      this.validateTask(definition, task);
      const input = definition.inputSchema.parse(task.input);
      const deadlineMs = new Date(task.deadline).getTime() - startedAt.getTime();
      const timeoutMs = Math.min(deadlineMs, task.callBudget.maxDurationMs);
      if (timeoutMs <= 0) throw new HarnessError("deadline_exceeded", "Agent task deadline has passed.", false);

      const response = await this.modelGateway.generate({
        agentId: definition.id,
        instructions: definition.instructions(input),
        input,
        outputSchema: definition.outputSchema,
        modelPolicy: definition.modelPolicy,
        allowedTools: task.allowedTools,
        callBudget: task.callBudget,
        signal: AbortSignal.timeout(timeoutMs)
      });
      const output = definition.outputSchema.parse(response.output);

      result = AgentResultSchema.parse({
        ...base,
        occurredAt: this.now().toISOString(),
        status: "completed",
        output,
        confidence: response.confidence ?? null,
        error: null,
        modelProvider: response.provider,
        modelId: response.modelId,
        durationMs: Math.max(0, this.now().getTime() - startedAt.getTime())
      });
    } catch (error) {
      const classified = classifyError(error);
      result = AgentResultSchema.parse({
        ...base,
        occurredAt: this.now().toISOString(),
        status: classified.code === "deadline_exceeded" ? "timed_out" : "failed",
        output: null,
        confidence: null,
        error: classified,
        modelProvider: null,
        modelId: null,
        durationMs: Math.max(0, this.now().getTime() - startedAt.getTime())
      });
    }

    await this.resultRepository?.save(result);
    return result;
  }

  private validateTask<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ) {
    if (task.agentId !== definition.id) {
      throw new HarnessError("agent_mismatch", "Task agent does not match its definition.", false);
    }
    if (task.agentVersion !== definition.version) {
      throw new HarnessError("agent_version_mismatch", "Task agent version does not match its definition.", false);
    }
    if (task.taskType !== definition.taskType) {
      throw new HarnessError("task_type_mismatch", "Task type does not match its agent definition.", false);
    }
    const permitted = new Set(definition.permittedTools);
    if (task.allowedTools.some((tool) => !permitted.has(tool))) {
      throw new HarnessError("tool_not_permitted", "Task requests a tool that the agent cannot use.", false);
    }
  }
}

class HarnessError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean
  ) {
    super(message);
  }
}

function classifyError(error: unknown) {
  if (error instanceof HarnessError) {
    return { code: error.code, message: error.message, retryable: error.retryable };
  }
  if (error instanceof ZodError) {
    return {
      code: "schema_validation_failed",
      message: "Agent input or output failed schema validation.",
      retryable: false
    };
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return { code: "deadline_exceeded", message: "Agent execution exceeded its deadline.", retryable: true };
  }
  return {
    code: "model_execution_failed",
    message: error instanceof Error ? error.message : "Agent execution failed.",
    retryable: true
  };
}
