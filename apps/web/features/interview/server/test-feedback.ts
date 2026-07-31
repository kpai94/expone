import {
  InterviewerTestSignalSchema,
  type InterviewerTestSignal,
  type PrivateTestFeedbackRule
} from "@expone/core";

type RawTestResult = {
  status: "passed" | "failed" | "timeout";
  stdout: string;
  stderr: string;
  durationMs: number;
  runId: string;
};

export type CandidateTestResult = RawTestResult;

export function buildPrivateTestFeedback(input: {
  result: RawTestResult;
  rules: PrivateTestFeedbackRule[];
  previousPassed?: number | null;
}) {
  const combined = `${input.result.stdout}\n${input.result.stderr}`;
  const total = Number(combined.match(/Ran (\d+) tests?/)?.[1] ?? 0);
  if (!total) return null;

  const failures = Number(combined.match(/failures=(\d+)/)?.[1] ?? 0);
  const errors = Number(combined.match(/errors=(\d+)/)?.[1] ?? 0);
  const passed = input.result.status === "passed"
    ? total
    : Math.max(0, total - failures - errors);
  const failedTestNames = Array.from(
    combined.matchAll(/^(?:FAIL|ERROR): ([A-Za-z0-9_]+)/gm),
    (match) => match[1]
  );
  const matchingRules = input.rules.filter((rule) => failedTestNames.includes(rule.testName));
  const categories = Array.from(new Set(matchingRules.map((rule) => rule.category)));
  const suggestedProbeIntentIds = Array.from(
    new Set(matchingRules.flatMap((rule) => rule.suggestedProbeIntentIds))
  );
  const previous = input.previousPassed;
  const progress = previous === null || previous === undefined
    ? "first_run"
    : passed > previous
      ? "improved"
      : passed < previous
        ? "regressed"
        : "unchanged";

  const interviewerSignal = InterviewerTestSignalSchema.parse({
    runId: input.result.runId,
    passed,
    total,
    progress,
    categories,
    suggestedProbeIntentIds
  });

  return {
    candidateResult: {
      ...input.result,
      stdout: `${passed} of ${total} predefined tests passed.`,
      stderr: ""
    } satisfies CandidateTestResult,
    interviewerSignal
  };
}

export function interviewerProbeForTestSignal(signal: InterviewerTestSignal) {
  if (signal.passed === signal.total) {
    return "Acknowledge that the implementation now passes the checks, then ask the candidate to explain its complexity and one additional edge case they considered.";
  }
  if (signal.progress === "regressed") {
    return "Ask the candidate what changed in their last iteration and how they would isolate the regression without revealing any private test input.";
  }
  if (signal.categories.includes("edge_case_reasoning")) {
    return "Ask the candidate which boundary or unusual inputs they would manually trace next. Do not reveal a private test case.";
  }
  if (signal.categories.includes("performance")) {
    return "Ask the candidate to reason about the time and space complexity of the current approach. Do not reveal a private test case.";
  }
  if (signal.categories.includes("input_variety")) {
    return "Ask the candidate to manually trace the algorithm with a different kind of input and explain what invariant should hold. Do not reveal a private test case.";
  }
  return "Ask the candidate to manually trace a small example and identify where the current behavior could diverge from the requirement. Do not reveal a private test case.";
}

export function interviewerTestAcknowledgement(signal: InterviewerTestSignal) {
  if (signal.passed === signal.total) {
    return "The predefined tests are passing. Let’s discuss your solution.";
  }
  if (signal.progress === "improved") {
    return `That iteration improved the result to ${signal.passed} of ${signal.total} checks passing.`;
  }
  if (signal.progress === "regressed") {
    return `The latest iteration now passes ${signal.passed} of ${signal.total} checks.`;
  }
  return `${signal.passed} of ${signal.total} predefined checks are currently passing.`;
}
