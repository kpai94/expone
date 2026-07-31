import { zodResponseFormat } from "openai/helpers/zod";
import { AssessmentBlueprintSchema, RubricSchema, ScorecardSchema } from "@expone/core";

export const responseFormats = {
  assessmentBlueprint: zodResponseFormat(AssessmentBlueprintSchema, "assessment_blueprint"),
  rubric: zodResponseFormat(RubricSchema, "rubric"),
  scorecard: zodResponseFormat(ScorecardSchema, "scorecard")
};

export const prompts = {
  assessmentBlueprint: "Generate a role-specific pair-programming coding assessment. Return only the structured schema.",
  rubric: "Generate a defensible scoring rubric for a pair-programming assessment. Return only the structured schema.",
  scorecard: "Score the completed session using the rubric and replay events. Return only the structured schema."
};
