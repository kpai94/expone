import { evaluateInterviewReadiness } from "@expone/ai";
import {
  OllamaModelGateway,
  StructuredAgentHarness
} from "@expone/agent-runtime";
import {
  AgentTaskSchema,
  DOMAIN_SCHEMA_VERSION,
  ReadinessDecisionSchema,
  type ReadinessDecision
} from "@expone/core";
import { readinessAgentDefinition } from "@expone/interview-agents";

type ReadinessInput = {
  sessionId: string;
  attemptId: string;
  preferredName: string;
  text: string;
  introTurnCount: number;
};

export async function evaluateReadinessWithAgent(input: ReadinessInput): Promise<ReadinessDecision> {
  const deterministic = evaluateInterviewReadiness(input);
  if (
    deterministic.reason !== "needs_confirmation"
    || process.env.AI_PROVIDER?.toLowerCase() !== "ollama"
  ) {
    return deterministic;
  }

  const occurredAt = new Date().toISOString();
  const task = AgentTaskSchema.parse({
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    sessionId: input.sessionId,
    attemptId: input.attemptId,
    correlationId: `interview:${input.sessionId}:${input.attemptId}`,
    causationId: `readiness-turn:${input.introTurnCount}`,
    idempotencyKey: `readiness:${input.sessionId}:${input.attemptId}:${input.introTurnCount}`,
    occurredAt,
    taskId: crypto.randomUUID(),
    taskType: "classify_readiness",
    agentId: readinessAgentDefinition.id,
    agentVersion: readinessAgentDefinition.version,
    input: {
      preferredName: input.preferredName,
      text: input.text,
      introTurnCount: input.introTurnCount
    },
    deadline: new Date(Date.parse(occurredAt) + 4_000).toISOString(),
    callBudget: {
      maxModelCalls: 1,
      maxInputTokens: 1_500,
      maxOutputTokens: 180,
      maxDurationMs: 3_500
    },
    allowedTools: []
  });
  const result = await new StructuredAgentHarness(new OllamaModelGateway()).execute(
    readinessAgentDefinition,
    task
  );
  if (result.status !== "completed") return deterministic;
  const parsed = ReadinessDecisionSchema.safeParse(result.output);
  if (!parsed.success || parsed.data.introTurnCount !== input.introTurnCount) {
    return deterministic;
  }
  return parsed.data;
}
