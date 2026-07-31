import type { AgentDefinition } from "./contracts";

type AnyAgentDefinition = AgentDefinition<unknown, unknown>;

export class AgentRegistry {
  private readonly definitions = new Map<string, AnyAgentDefinition>();

  register<Input, Output>(definition: AgentDefinition<Input, Output>) {
    if (this.definitions.has(definition.id)) {
      throw new Error(`Agent definition '${definition.id}' is already registered.`);
    }
    this.definitions.set(definition.id, definition as AnyAgentDefinition);
    return this;
  }

  get<Input = unknown, Output = unknown>(agentId: string): AgentDefinition<Input, Output> {
    const definition = this.definitions.get(agentId);
    if (!definition) throw new Error(`Agent definition '${agentId}' is not registered.`);
    return definition as AgentDefinition<Input, Output>;
  }

  list() {
    return Array.from(this.definitions.values());
  }
}
