import { Worker } from "bullmq";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  StructuredAgentHarness,
  OllamaModelGateway,
  type AgentResultRepository,
  type ModelGateway
} from "@expone/agent-runtime";
import {
  evaluateCandidateTurn,
  generateAssessmentBlueprint,
  generateObserverOutput,
  scoreSession
} from "@expone/ai";
import { AgentTaskSchema, sampleEvents, sampleRoles } from "@expone/core";
import {
  deterministicObserverFallback,
  normalizeObserverOutput,
  observerAgentDefinition,
  ObserverInputSchema
} from "@expone/interview-agents";

const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };
const prisma = new PrismaClient();
const ollamaGateway = new OllamaModelGateway();

const observerGateway: ModelGateway = {
  async generate(request) {
    if (request.agentId !== observerAgentDefinition.id) {
      throw new Error(`Unsupported worker agent: ${request.agentId}`);
    }
    const input = ObserverInputSchema.parse(request.input);
    if (process.env.AI_PROVIDER?.toLowerCase() === "ollama") {
      try {
        const generated = await ollamaGateway.generate({ ...request, input });
        return {
          ...generated,
          output: normalizeObserverOutput(input, generated.output)
        };
      } catch {
        return {
          output: deterministicObserverFallback(input),
          provider: "deterministic",
          modelId: "observer-fallback-v1"
        };
      }
    }
    const generated = await generateObserverOutput(input);
    return {
      output: generated.output,
      provider: generated.provider,
      modelId: generated.modelId
    };
  }
};

const observerResults: AgentResultRepository = {
  async save(result) {
    await prisma.$transaction(async (transaction) => {
      const session = await transaction.assessmentSession.update({
        where: { id: result.sessionId },
        data: { nextEventSequence: { increment: 1 } },
        select: { nextEventSequence: true }
      });
      await transaction.sessionEvent.upsert({
        where: { sourceEventId: `agent-result:${result.taskId}` },
        update: {},
        create: {
          sessionId: result.sessionId,
          type: "agent_result",
          actor: "system",
          payload: {
            agentId: result.agentId,
            attemptId: result.attemptId,
            taskId: result.taskId,
            status: result.status,
            output: result.output,
            confidence: result.confidence,
            error: result.error,
            modelProvider: result.modelProvider,
            modelId: result.modelId,
            validAt: result.occurredAt
          } as Prisma.InputJsonValue,
          sourceEventId: `agent-result:${result.taskId}`,
          sequence: session.nextEventSequence - 1,
          occurredAt: new Date(result.occurredAt),
          createdAt: new Date(result.occurredAt)
        }
      });
    });
  }
};

const observerHarness = new StructuredAgentHarness(observerGateway, observerResults);

new Worker("assessment-generation", async (job) => {
  const role = sampleRoles.find((item) => item.id === job.data.roleId) ?? sampleRoles[0];
  return generateAssessmentBlueprint(role);
}, { connection });

new Worker("scoring", async (job) => {
  return scoreSession(job.data.events ?? sampleEvents);
}, { connection });

new Worker("turn-evaluation", async (job) => evaluateCandidateTurn(job.data), { connection });

new Worker("report-generation", async (job) => {
  return {
    sessionId: job.data.sessionId,
    generatedAt: new Date().toISOString(),
    artifactPath: `local://reports/${job.data.sessionId}.json`
  };
}, { connection });

new Worker("interview-observer", async (job) => {
  const task = AgentTaskSchema.parse(job.data);
  return observerHarness.execute(observerAgentDefinition, task);
}, { connection, concurrency: 4 });

console.log("Expone workers listening for assessment generation, scoring, reporting, and interview observation jobs.");
