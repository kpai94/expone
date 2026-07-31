import { describe, expect, it } from "vitest";
import { AssessmentBlueprintSchema, ScorecardSchema, sampleBlueprints, sampleScorecard } from "@expone/core";

describe("assessment schemas", () => {
  it("accepts seeded assessment blueprints", () => {
    expect(() => sampleBlueprints.forEach((blueprint) => AssessmentBlueprintSchema.parse(blueprint))).not.toThrow();
  });

  it("rejects scorecards outside the scoring range", () => {
    expect(() => ScorecardSchema.parse({ ...sampleScorecard, overallScore: 101 })).toThrow();
  });
});
