import { z } from "zod";

export const ObserverSourceEventSchema = z.object({
  sourceEventId: z.string().min(1),
  sequence: z.number().int().nonnegative().nullable(),
  type: z.enum(["transcript_final", "code_edit", "test_run"]),
  at: z.string().datetime(),
  text: z.string().nullable(),
  file: z.string().nullable(),
  code: z.string().nullable(),
  testStatus: z.enum(["passed", "failed", "timeout"]).nullable()
});

export const ObserverInputSchema = z.object({
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  observedAt: z.string().datetime(),
  validForSeconds: z.number().int().positive().max(600),
  events: z.array(ObserverSourceEventSchema).min(1).max(40)
});

export const ObserverOutputSchema = z.object({
  summary: z.string().min(1).max(600),
  approach: z.string().min(1).max(240).nullable(),
  currentFocus: z.string().min(1).max(240).nullable(),
  milestones: z.array(z.string().min(1).max(160)).max(5),
  uncertainty: z.string().min(1).max(240).nullable(),
  sourceEventIds: z.array(z.string().min(1)).min(1),
  observedThrough: z.string().datetime(),
  validUntil: z.string().datetime()
});

export type ObserverInput = z.infer<typeof ObserverInputSchema>;
export type ObserverOutput = z.infer<typeof ObserverOutputSchema>;
