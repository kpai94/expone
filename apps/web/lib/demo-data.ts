import { sampleBlueprints, sampleEvents, sampleInterviewPlan, sampleRoles, sampleRubric, sampleScorecard } from "@expone/core";

export const demoData = {
  roles: sampleRoles,
  assessments: sampleBlueprints.map((blueprint, index) => ({
    id: `assessment-${index + 1}`,
    ...blueprint,
    rubric: sampleRubric,
    interviewPlan: sampleInterviewPlan
  })),
  session: {
    id: "demo-session",
    status: "submitted",
    candidate: { name: "Candidate 1", email: "candidate-1@example.com" },
    events: sampleEvents,
    scorecard: sampleScorecard
  }
};
