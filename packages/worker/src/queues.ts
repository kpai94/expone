import { Queue } from "bullmq";

const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

export const queues = {
  assessmentGeneration: new Queue("assessment-generation", { connection }),
  scoring: new Queue("scoring", { connection }),
  turnEvaluation: new Queue("turn-evaluation", { connection }),
  reportGeneration: new Queue("report-generation", { connection }),
  interviewObserver: new Queue("interview-observer", { connection })
};
