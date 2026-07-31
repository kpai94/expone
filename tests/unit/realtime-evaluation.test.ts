import { describe, expect, it } from "vitest";
import { evaluateCandidateTurn } from "@expone/ai";
import { EdgeAudioCapabilitiesSchema, EvaluationUpdateSchema, InterviewPlanSchema, sampleInterviewPlan } from "@expone/core";

describe("realtime examiner contracts", () => {
  it("accepts the seeded bounded interview plan", () => {
    expect(InterviewPlanSchema.parse(sampleInterviewPlan).questions[0].probeIntents).toHaveLength(2);
  });

  it("selects only a probe declared by the active question", () => {
    const update = evaluateCandidateTurn({
      turnId: "turn-1",
      questionId: "approach",
      text: "I will start with a test and iterate on the approach.",
      interviewPlan: sampleInterviewPlan,
      evidenceEventId: "event-1"
    });
    const allowed = sampleInterviewPlan.questions[0].probeIntents.map((probe) => probe.id);
    expect(update.probeIntentId === null || allowed.includes(update.probeIntentId)).toBe(true);
    expect(() => EvaluationUpdateSchema.parse(update)).not.toThrow();
  });

  it("keeps local acceleration optional for broad browser support", () => {
    expect(() => EdgeAudioCapabilitiesSchema.parse({
      audioWorklet: true,
      webGpu: false,
      localCaptions: false,
      captionMode: "remote",
      reason: "WebGPU unavailable"
    })).not.toThrow();
  });
});
