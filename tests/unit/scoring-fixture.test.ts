import { describe, expect, it } from "vitest";
import { scoreSession } from "@expone/ai";
import { sampleEvents } from "@expone/core";

describe("scoreSession fallback", () => {
  it("returns a structured local scorecard when OPENAI_API_KEY is absent", async () => {
    const originalKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const scorecard = await scoreSession(sampleEvents);
    process.env.OPENAI_API_KEY = originalKey;

    expect(scorecard.overallScore).toBeGreaterThan(0);
    expect(scorecard.dimensionScores.length).toBeGreaterThanOrEqual(3);
  });
});
