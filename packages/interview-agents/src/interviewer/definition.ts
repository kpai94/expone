import { defineAgent } from "@expone/agent-runtime";
import { personalizedInterviewerInstructions } from "./prompt";
import { InterviewerInputSchema, InterviewerTurnSchema } from "./schemas";

export const interviewerAgentDefinition = defineAgent({
  id: "interviewer",
  version: "1.0.0",
  taskType: "interview_turn",
  promptVersion: "1.0.0",
  inputSchema: InterviewerInputSchema,
  outputSchema: InterviewerTurnSchema,
  modelPolicy: {
    capability: "realtime_conversation"
  },
  permittedTools: [],
  instructions: ({ preferredName }) => personalizedInterviewerInstructions(preferredName)
});
