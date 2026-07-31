import { defineAgent } from "@expone/agent-runtime";
import { observerInstructions } from "./prompt";
import { ObserverInputSchema, ObserverOutputSchema } from "./schemas";

export const observerAgentDefinition = defineAgent({
  id: "observer",
  version: "1.0.0",
  taskType: "observe_interview",
  promptVersion: "1.0.0",
  inputSchema: ObserverInputSchema,
  outputSchema: ObserverOutputSchema,
  modelPolicy: {
    capability: "economical_structured_output"
  },
  permittedTools: [],
  instructions: observerInstructions
});
