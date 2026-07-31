import { InterviewPlanSchema, type EvaluationUpdate } from "@expone/core";

export type TurnEvaluationInput = {
  turnId: string;
  questionId: string | null;
  text: string;
  interviewPlan: unknown;
  evidenceEventId: string;
};

export function evaluateCandidateTurn(input: TurnEvaluationInput): EvaluationUpdate {
  const plan = InterviewPlanSchema.parse(input.interviewPlan);
  const question = plan.questions.find((item) => item.id === input.questionId) ?? plan.questions[0];
  const normalized = input.text.toLowerCase();
  const coverage = ["approach", "test", "edge", "tradeoff"].filter((term) => normalized.includes(term));
  const probe = question.probeIntents.find((item) => item.id === "edge-cases" && !normalized.includes("edge"))
    ?? question.probeIntents.find((item) => item.id === "tradeoff" && !normalized.includes("tradeoff"))
    ?? null;
  return {
    turnId: input.turnId,
    questionId: question.id,
    coverage,
    evidence: question.rubricDimensionIds.map((rubricDimensionId) => ({
      rubricDimensionId,
      signal: coverage.length > 1 ? "Candidate explained a structured, verifiable approach." : "Answer needs a more concrete example or verification step.",
      confidence: coverage.length > 1 ? 0.82 : 0.62,
      evidenceEventIds: [input.evidenceEventId]
    })),
    probeIntentId: probe?.id ?? null,
    needsHumanReview: coverage.length === 0
  };
}
