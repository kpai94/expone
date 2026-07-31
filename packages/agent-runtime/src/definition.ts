import type { AgentDefinition } from "./contracts";

export function defineAgent<Input, Output>(
  definition: AgentDefinition<Input, Output>
): AgentDefinition<Input, Output> {
  return Object.freeze({
    ...definition,
    permittedTools: Object.freeze([...definition.permittedTools])
  });
}
