import type { AgentResult, AgentTask, AgentTaskType } from "@expone/core";
import type { z } from "zod";

export type AgentCallBudget = AgentTask["callBudget"];

export type ModelCapability =
  | "realtime_conversation"
  | "economical_structured_output"
  | "coding_assistance"
  | "strong_evaluation";

export type AgentModelPolicy = {
  capability: ModelCapability;
  preferredModel?: string;
  fallbackModels?: string[];
};

export type AgentDefinition<Input, Output> = {
  id: string;
  version: string;
  taskType: AgentTaskType;
  promptVersion: string;
  inputSchema: z.ZodType<Input>;
  outputSchema: z.ZodType<Output>;
  modelPolicy: AgentModelPolicy;
  permittedTools: readonly string[];
  instructions: (input: Input) => string;
};

export type ModelRequest<Input, Output> = {
  agentId: string;
  instructions: string;
  input: Input;
  outputSchema: z.ZodType<Output>;
  modelPolicy: AgentModelPolicy;
  allowedTools: readonly string[];
  callBudget: AgentCallBudget;
  signal: AbortSignal;
};

export type ModelResponse = {
  output: unknown;
  provider: string;
  modelId: string;
  confidence?: number | null;
};

export interface ModelGateway {
  generate<Input, Output>(request: ModelRequest<Input, Output>): Promise<ModelResponse>;
}

export interface AgentResultRepository {
  save(result: AgentResult): Promise<void>;
}

export interface AgentHarness {
  execute<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ): Promise<AgentResult>;
}
