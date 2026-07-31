import { describe, expect, it } from "vitest";

import { sampleBlueprints } from "@expone/core";
import {
  buildPrivateTestFeedback,
  interviewerProbeForTestSignal,
  interviewerTestAcknowledgement
} from "@/features/interview/server/test-feedback";

describe("private test feedback broker", () => {
  const rules = sampleBlueprints[0].privateTestFeedbackRules;

  it("turns private failures into a candidate count and bounded interviewer categories", () => {
    const feedback = buildPrivateTestFeedback({
      result: {
        status: "failed",
        stdout: "",
        stderr: [
          "FAIL: test_detects_duplicate_zero (contains_duplicate_test.ContainsDuplicateTests.test_detects_duplicate_zero)",
          "FAIL: test_returns_true_when_a_duplicate_exists (contains_duplicate_test.ContainsDuplicateTests.test_returns_true_when_a_duplicate_exists)",
          "Ran 10 tests in 0.001s",
          "FAILED (failures=5)"
        ].join("\n"),
        durationMs: 15,
        runId: "run-1"
      },
      rules
    });

    expect(feedback?.candidateResult).toMatchObject({
      status: "failed",
      stdout: "5 of 10 predefined tests passed.",
      stderr: ""
    });
    expect(JSON.stringify(feedback?.candidateResult)).not.toContain("test_detects_duplicate_zero");
    expect(feedback?.interviewerSignal).toMatchObject({
      runId: "run-1",
      passed: 5,
      total: 10,
      progress: "first_run",
      categories: ["core_behavior", "edge_case_reasoning"]
    });
    expect(interviewerProbeForTestSignal(feedback!.interviewerSignal)).toContain(
      "boundary or unusual inputs"
    );
    expect(interviewerProbeForTestSignal(feedback!.interviewerSignal)).not.toContain(
      "test_detects_duplicate_zero"
    );
  });

  it("tracks improvement without exposing passing or failing test names", () => {
    const feedback = buildPrivateTestFeedback({
      result: {
        status: "failed",
        stdout: "",
        stderr: [
          "FAIL: test_large_distinct_input_has_no_duplicate (contains_duplicate_test.ContainsDuplicateTests.test_large_distinct_input_has_no_duplicate)",
          "Ran 10 tests in 0.001s",
          "FAILED (failures=1)"
        ].join("\n"),
        durationMs: 15,
        runId: "run-2"
      },
      rules,
      previousPassed: 5
    });

    expect(feedback?.interviewerSignal.progress).toBe("improved");
    expect(feedback?.interviewerSignal.categories).toEqual(["performance"]);
    expect(feedback?.candidateResult.stdout).toBe("9 of 10 predefined tests passed.");
  });

  it("produces an approved wrap-up probe when all tests pass", () => {
    const feedback = buildPrivateTestFeedback({
      result: {
        status: "passed",
        stdout: "",
        stderr: "..........\nRan 10 tests in 0.001s\n\nOK",
        durationMs: 10,
        runId: "run-3"
      },
      rules,
      previousPassed: 9
    });

    expect(feedback?.interviewerSignal).toMatchObject({
      passed: 10,
      total: 10,
      progress: "improved",
      categories: []
    });
    expect(interviewerProbeForTestSignal(feedback!.interviewerSignal)).toContain(
      "explain its complexity"
    );
    expect(interviewerTestAcknowledgement(feedback!.interviewerSignal)).toBe(
      "The predefined tests are passing. Let’s discuss your solution."
    );
  });
});
