import { describe, expect, it } from "vitest";

import { AssessmentBlueprintSchema, sampleBlueprints } from "@expone/core";

describe("Python demo assessment", () => {
  const demo = sampleBlueprints[0];

  it("offers a valid 15-minute Contains Duplicate exercise", () => {
    expect(() => AssessmentBlueprintSchema.parse(demo)).not.toThrow();
    expect(demo).toMatchObject({
      title: "Contains Duplicate",
      language: "python",
      timeboxMinutes: 15,
      testCommand: "python -m unittest discover -s src -p '*_test.py'"
    });
    expect(demo.prompt).toContain("contains_duplicate(nums)");
  });

  it("exposes only incomplete candidate code and keeps ten tests private", () => {
    const implementation = demo.starterFiles["src/contains_duplicate.py"];
    const privateTests = demo.privateTestFiles["src/contains_duplicate_test.py"];

    expect(implementation).toContain("return False");
    expect(Object.keys(demo.starterFiles)).toEqual(["src/contains_duplicate.py"]);
    expect(privateTests.match(/    def test_/g)).toHaveLength(10);
    expect(privateTests).toContain(
      "self.assertTrue(contains_duplicate([1, 2, 3, 1]))"
    );
    expect(privateTests).toContain(
      "self.assertFalse(contains_duplicate([1, 2, 3, 4]))"
    );
  });
});
