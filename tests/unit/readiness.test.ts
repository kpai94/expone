import { describe, expect, it } from "vitest";
import { evaluateInterviewReadiness } from "@expone/ai";

describe("interview readiness", () => {
  it("reveals for an explicit readiness signal", () => {
    expect(evaluateInterviewReadiness({ text: "I'm doing well and ready to begin.", introTurnCount: 1 })).toMatchObject({
      ready: true,
      reason: "explicit_ready"
    });
  });

  it("respects hesitation even when ready language is also present", () => {
    expect(evaluateInterviewReadiness({ text: "I'm not ready yet, give me a moment.", introTurnCount: 1 })).toMatchObject({
      ready: false,
      reason: "explicit_hesitation"
    });
  });

  it("asks for confirmation when conversational readiness is ambiguous", () => {
    const decision = evaluateInterviewReadiness({ text: "I'm doing pretty well today.", introTurnCount: 1 });
    expect(decision.ready).toBe(false);
    expect(decision.confirmationPrompt).toContain("begin");
  });

  it("uses an explicit confirmation after repeated ambiguous turns", () => {
    const decision = evaluateInterviewReadiness({ text: "That sounds good.", introTurnCount: 2 });
    expect(decision.ready).toBe(false);
    expect(decision.confirmationPrompt).toContain("ready");
  });

  it("accepts a short affirmative answer after the confirmation question", () => {
    expect(evaluateInterviewReadiness({ text: "Yes.", introTurnCount: 2 }).ready).toBe(true);
  });
});
