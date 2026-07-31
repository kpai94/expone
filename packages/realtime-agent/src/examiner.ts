import { voice, type llm } from "@livekit/agents";
import { personalizedInterviewerInstructions } from "@expone/interview-agents";
import { formatInterviewerActivityContext } from "@expone/interview-orchestrator";
import { InterviewHarness } from "./harness";

export class ExaminerAgent extends voice.Agent {
  private readonly harness: InterviewHarness;

  constructor(sessionId: string, private readonly preferredName: string) {
    super({ instructions: personalizedInterviewerInstructions(preferredName) });
    this.harness = new InterviewHarness(sessionId);
  }

  override async onUserTurnCompleted(_chatCtx: llm.ChatContext, newMessage: llm.ChatMessage) {
    const text = newMessage.textContent?.trim();
    if (!text) return;
    try {
      const result = await this.harness.completeTurn(text, newMessage.id);
      if (!result) return;
      const instructions = [
        personalizedInterviewerInstructions(this.preferredName),
        result.activitySnapshot
          ? formatInterviewerActivityContext(result.activitySnapshot)
          : null,
        result.observerContext ?? null
      ].filter(Boolean).join("\n");
      await this.updateInstructions(result.nextCommand && result.questionPrompt
        ? `${instructions}\nThe workspace command was acknowledged. Transition naturally into the coding portion, introduce this assignment, then ask for initial thoughts: ${result.questionPrompt}`
        : result.confirmationPrompt
          ? `${instructions}\nThe candidate has not clearly indicated readiness. Respond naturally, then ask exactly this concise confirmation question: ${result.confirmationPrompt}`
        : result.probePrompt
          ? `${instructions}\nFor the next response, naturally pursue this approved objective: ${result.probePrompt}`
          : instructions);
    } catch {
      // The voice loop remains available if the orchestration service is temporarily unavailable.
    }
  }
}
