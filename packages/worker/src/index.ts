import { Worker } from "bullmq";
import { evaluateCandidateTurn, generateAssessmentBlueprint, scoreSession } from "@expone/ai";
import { sampleEvents, sampleRoles } from "@expone/core";

const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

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

console.log("Expone workers listening for assessment-generation, scoring, and report-generation jobs.");
