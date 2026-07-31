import { AgentCommandSchema, type AgentCommand } from "@expone/core";
import type {
  InterventionDecision,
  InterviewActivitySnapshot
} from "@expone/interview-orchestrator";

type TurnResponse = {
  probePrompt?: string | null;
  confirmationPrompt?: string | null;
  questionPrompt?: string;
  nextCommand?: AgentCommand;
  activitySnapshot?: InterviewActivitySnapshot;
  interventionDecision?: InterventionDecision;
  observerContext?: string | null;
};

export class InterviewHarness {
  constructor(private readonly sessionId: string) {}

  private get webUrl() {
    return process.env.EXPONE_WEB_URL ?? "http://localhost:3000";
  }

  private get headers() {
    return {
      "content-type": "application/json",
      "x-expone-agent-secret": process.env.REALTIME_AGENT_SECRET ?? ""
    };
  }

  async completeTurn(text: string, sourceEventId: string): Promise<TurnResponse | null> {
    const response = await fetch(`${this.webUrl}/api/sessions/${this.sessionId}/realtime/turn`, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify({ text, sourceEventId })
    });
    if (!response.ok) return null;
    const result = await response.json() as TurnResponse;
    if (result.nextCommand) {
      const command = AgentCommandSchema.parse(result.nextCommand);
      const acknowledged = await this.execute(command);
      if (!acknowledged) return null;
    }
    return result;
  }

  private async execute(command: AgentCommand) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetch(`${this.webUrl}/api/sessions/${this.sessionId}/agent-actions`, {
          method: "POST",
          headers: this.headers,
          body: JSON.stringify(command)
        });
        if (response.ok) {
          const result = await response.json() as { acknowledged?: boolean };
          if (result.acknowledged === true) return true;
        }
      } catch {
        // Retry the same idempotent command.
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
    return false;
  }
}
