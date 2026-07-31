import type { PrivateTestFeedbackRule } from "./domain/contracts";
import type { AssessmentBlueprint, Role, Rubric, Scorecard, SessionEvent } from "./schemas";

type AssessmentFixture = AssessmentBlueprint & {
  privateTestFiles: Record<string, string>;
  privateTestFeedbackRules: PrivateTestFeedbackRule[];
};

export const sampleRoles: Role[] = [
  {
    id: "frontend-engineer",
    title: "Frontend Engineer",
    level: "mid",
    competencies: ["React state modeling", "accessibility", "test-driven UI changes", "debugging"]
  },
  {
    id: "backend-engineer",
    title: "Backend Engineer",
    level: "senior",
    competencies: ["API design", "data modeling", "observability", "runtime reliability"]
  }
];

export const sampleBlueprints: AssessmentFixture[] = [
  {
    title: "Contains Duplicate",
    roleId: "frontend-engineer",
    language: "python",
    prompt: "Implement contains_duplicate(nums), which returns True when any integer appears at least twice and False when every value is distinct. Explain the time and space complexity of your approach, and briefly describe the edge cases you would test.",
    starterFiles: {
      "src/contains_duplicate.py": "def contains_duplicate(nums: list[int]) -> bool:\n    \"\"\"Return True when any integer occurs at least twice.\"\"\"\n    return False\n"
    },
    privateTestFiles: {
      "src/contains_duplicate_test.py": `import unittest

from contains_duplicate import contains_duplicate


class ContainsDuplicateTests(unittest.TestCase):
    def test_returns_true_when_a_duplicate_exists(self):
        self.assertTrue(contains_duplicate([1, 2, 3, 1]))

    def test_returns_false_when_all_values_are_distinct(self):
        self.assertFalse(contains_duplicate([1, 2, 3, 4]))

    def test_empty_list_has_no_duplicate(self):
        self.assertFalse(contains_duplicate([]))

    def test_single_value_has_no_duplicate(self):
        self.assertFalse(contains_duplicate([7]))

    def test_detects_adjacent_duplicate(self):
        self.assertTrue(contains_duplicate([4, 4]))

    def test_detects_negative_duplicate(self):
        self.assertTrue(contains_duplicate([-3, 1, 2, -3]))

    def test_distinct_negative_values_have_no_duplicate(self):
        self.assertFalse(contains_duplicate([-4, -3, -2, -1]))

    def test_detects_duplicate_zero(self):
        self.assertTrue(contains_duplicate([0, 5, 0]))

    def test_detects_distant_duplicate(self):
        self.assertTrue(contains_duplicate([9, 1, 2, 3, 4, 5, 9]))

    def test_large_distinct_input_has_no_duplicate(self):
        self.assertFalse(contains_duplicate(list(range(1000))))

if __name__ == "__main__":
    unittest.main()
`
    },
    privateTestFeedbackRules: [
      { testName: "test_returns_true_when_a_duplicate_exists", category: "core_behavior", suggestedProbeIntentIds: ["reason-through-example"] },
      { testName: "test_returns_false_when_all_values_are_distinct", category: "core_behavior", suggestedProbeIntentIds: ["reason-through-example"] },
      { testName: "test_empty_list_has_no_duplicate", category: "edge_case_reasoning", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_single_value_has_no_duplicate", category: "edge_case_reasoning", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_detects_adjacent_duplicate", category: "input_variety", suggestedProbeIntentIds: ["reason-through-example"] },
      { testName: "test_detects_negative_duplicate", category: "input_variety", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_distinct_negative_values_have_no_duplicate", category: "input_variety", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_detects_duplicate_zero", category: "edge_case_reasoning", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_detects_distant_duplicate", category: "edge_case_reasoning", suggestedProbeIntentIds: ["edge-cases"] },
      { testName: "test_large_distinct_input_has_no_duplicate", category: "performance", suggestedProbeIntentIds: ["complexity-tradeoff"] }
    ],
    testCommand: "python -m unittest discover -s src -p '*_test.py'",
    hiddenTestSummary: "Runs ten predefined server-side cases without exposing their source to the candidate.",
    timeboxMinutes: 15
  },
  {
    title: "Idempotent Webhook Intake",
    roleId: "backend-engineer",
    language: "typescript",
    prompt: "Build an idempotent webhook intake handler that validates payloads, stores dedupe keys, and returns deterministic results under retry storms.",
    starterFiles: {
      "src/webhook.ts": "export async function handleWebhook(payload: unknown) {\n  return { ok: true };\n}\n"
    },
    privateTestFiles: {},
    privateTestFeedbackRules: [],
    testCommand: "pnpm test",
    hiddenTestSummary: "Covers duplicate events, invalid payloads, retry races, persistence failures, and logging requirements.",
    timeboxMinutes: 75
  }
];

export const sampleRubric: Rubric = {
  passingScore: 72,
  dimensions: [
    { id: "correctness", name: "Correctness", weight: 0.4, signals: ["passes visible tests", "handles edge cases", "clear error handling"] },
    { id: "collaboration", name: "Collaboration", weight: 0.25, signals: ["asks clarifying questions", "uses hints judiciously", "explains tradeoffs"] },
    { id: "code-quality", name: "Code quality", weight: 0.25, signals: ["simple structure", "typed interfaces", "maintainable tests"] },
    { id: "execution", name: "Execution discipline", weight: 0.1, signals: ["runs tests", "interprets failures", "iterates intentionally"] }
  ]
};

export const sampleInterviewPlan = {
  openingPrompt: "Welcome. Before coding, talk me through how you would detect a repeated value in the array.",
  questions: [{
    id: "approach",
    prompt: "What data structure would you use, and what time and space complexity do you expect?",
    rubricDimensionIds: ["collaboration", "execution"],
    maxProbes: 2,
    probeIntents: [
      { id: "edge-cases", objective: "Ask about empty arrays, negative values, or distant duplicates", prompt: "Which edge cases could expose a mistake in this implementation?" },
      { id: "tradeoff", objective: "Ask them to compare a set-based solution with sorting", prompt: "How does using a set compare with sorting the array first?" }
    ]
  }],
  wrapUpPrompt: "Please summarize the solution, its complexity, and one additional test you would add."
};

export const sampleEvents: SessionEvent[] = [
  { type: "chat", actor: "candidate", at: "2026-06-12T16:00:00.000Z", payload: { message: "May I use additional space to avoid the quadratic comparison?" } },
  { type: "code_edit", actor: "candidate", at: "2026-06-12T16:05:00.000Z", payload: { file: "src/contains_duplicate.py", diff: "+ seen: set[int] = set()" } },
  { type: "test_run", actor: "system", at: "2026-06-12T16:10:00.000Z", payload: { command: "python -m unittest discover -s src -p '*_test.py'", status: "failed", stderr: "Expected True for [1, 2, 3, 1]" } },
  { type: "hint", actor: "ai", at: "2026-06-12T16:12:00.000Z", payload: { message: "Check membership before adding each value to the set." } }
];

export const sampleScorecard: Scorecard = {
  overallScore: 78,
  recommendation: "advance",
  aiAssistance: {
    prompts: 1,
    hints: 1,
    maxHintLevel: 1,
    modesUsed: ["clarify", "hint"],
    judgment: "effective",
    rationale: "Used AI to clarify requirements and accepted a bounded hint while still iterating through tests."
  },
  dimensionScores: [
    { name: "Correctness", score: 80, evidenceEventIds: ["event-2", "event-3"], rationale: "Used a set to detect repeated values and handled both duplicate and all-distinct inputs." },
    { name: "Collaboration", score: 84, evidenceEventIds: ["event-1", "event-4"], rationale: "Explained the chosen data structure and responded thoughtfully to bounded follow-up questions." },
    { name: "Code quality", score: 75, evidenceEventIds: ["event-2"], rationale: "Kept the implementation concise, readable, and appropriately typed." },
    { name: "Execution discipline", score: 70, evidenceEventIds: ["event-3"], rationale: "Ran the visible tests, interpreted the results, and discussed additional edge cases." }
  ],
  risks: ["Would benefit from explicitly testing empty input and negative values."],
  reviewerOverride: null
};
