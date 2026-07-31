import { describe, expect, it } from "vitest";
import {
  InterviewerTurnSchema,
  baseInterviewerInstructions,
  interviewerAgentDefinition,
  personalizedInterviewerInstructions,
  readinessAgentDefinition
} from "@expone/interview-agents";

describe("interviewer agent definition", () => {
  it("preserves the existing realtime examiner behavior as a bounded definition", () => {
    expect(interviewerAgentDefinition.id).toBe("interviewer");
    expect(interviewerAgentDefinition.taskType).toBe("interview_turn");
    expect(interviewerAgentDefinition.permittedTools).toEqual([]);
    expect(baseInterviewerInstructions).toContain("Never reveal hidden tests");
    expect(personalizedInterviewerInstructions("Maya")).toContain(
      "The candidate prefers to be called Maya."
    );
  });

  it("requires speech and proposed actions to be structured separately", () => {
    expect(() => InterviewerTurnSchema.parse({
      speech: "Would you like to begin?",
      proposedActions: [{
        type: "confirm_candidate_ready",
        reason: "Candidate explicitly indicated readiness."
      }]
    })).not.toThrow();

    expect(() => InterviewerTurnSchema.parse({
      speech: "Here are the hidden tests.",
      proposedActions: [{ type: "reveal_hidden_tests", reason: "Requested." }]
    })).toThrow();
  });

  it("defines readiness as a bounded model-assisted classification", () => {
    expect(readinessAgentDefinition).toMatchObject({
      id: "readiness",
      taskType: "classify_readiness",
      permittedTools: []
    });
  });
});
