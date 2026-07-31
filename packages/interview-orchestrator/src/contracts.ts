import type { AgentDefinition, AgentHarness } from "@expone/agent-runtime";
import type { AgentResult, AgentTask } from "@expone/core";

export type ScheduledAgentTask = {
  taskId: string;
  acceptedAt: string;
};

export interface WorkflowScheduler {
  schedule(task: AgentTask): Promise<ScheduledAgentTask>;
  cancel(taskId: string): Promise<void>;
}

export interface AgentTaskRouter {
  executeRealtime<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ): Promise<AgentResult>;

  schedule<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ): Promise<ScheduledAgentTask>;
}

export class DefaultAgentTaskRouter implements AgentTaskRouter {
  constructor(
    private readonly harness: AgentHarness,
    private readonly workflowScheduler: WorkflowScheduler
  ) {}

  executeRealtime<Input, Output>(
    definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ) {
    return this.harness.execute(definition, task);
  }

  schedule<Input, Output>(
    _definition: AgentDefinition<Input, Output>,
    task: AgentTask
  ) {
    return this.workflowScheduler.schedule(task);
  }
}
