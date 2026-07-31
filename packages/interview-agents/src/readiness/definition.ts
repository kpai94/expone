import { defineAgent } from "@expone/agent-runtime";
import { ReadinessInputSchema, ReadinessOutputSchema } from "./schemas";

export const readinessAgentDefinition = defineAgent({
  id: "readiness",
  version: "1.0.0",
  taskType: "classify_readiness",
  promptVersion: "1.0.0",
  inputSchema: ReadinessInputSchema,
  outputSchema: ReadinessOutputSchema,
  modelPolicy: {
    capability: "economical_structured_output"
  },
  permittedTools: [],
  instructions: ({ preferredName, introTurnCount }) => [
    "You classify whether a coding-interview candidate is ready to begin.",
    "Understand conversational meaning, not keywords alone.",
    "Explicit hesitation always means ready=false with reason explicit_hesitation.",
    "Clear willingness to start means ready=true with reason explicit_ready.",
    "Ordinary small talk or ambiguity means ready=false with reason needs_confirmation.",
    "When confirmation is needed, write one warm, concise follow-up question.",
    "Never pressure the candidate or begin the exercise yourself.",
    `Candidate preferred name: ${preferredName}.`,
    `Introduction turn number: ${introTurnCount}.`,
    "Output fields: ready, confidence, reason, introTurnCount, confirmationPrompt."
  ].join("\n")
});
