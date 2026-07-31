import type { AgentCommand, InterviewSnapshot, SessionEvent } from "@expone/core";
import { getSessionView, recordSessionEvent } from "@/lib/data";
import { getRealtimeState, updateRealtimeState } from "@/lib/realtime";

function latestAttempt(events: SessionEvent[]) {
  return [...events].reverse().find((event) => event.type === "session_resumed" && typeof event.payload.attemptId === "string");
}

export async function getInterviewSnapshot(sessionId: string, requestedAttemptId?: string | null): Promise<InterviewSnapshot> {
  const session = await getSessionView(sessionId);
  const attempt = requestedAttemptId
    ? [...session.events].reverse().find((event) => event.type === "session_resumed" && event.payload.attemptId === requestedAttemptId)
    : latestAttempt(session.events);
  const attemptId = typeof attempt?.payload.attemptId === "string" ? attempt.payload.attemptId : null;
  const revealed = attemptId
    ? [...session.events].reverse().find((event) => event.type === "workspace_revealed" && event.payload.attemptId === attemptId)
    : undefined;
  const volatileState = getRealtimeState(sessionId);
  const workspaceRevealed = Boolean(revealed);
  return {
    sessionId,
    attemptId,
    phase: workspaceRevealed ? (volatileState.phase === "connecting" ? "question" : volatileState.phase) : "introduction",
    workspaceRevealed,
    revealedAt: revealed?.at ?? null,
    commandId: typeof revealed?.payload.commandId === "string" ? revealed.payload.commandId : null
  };
}

export async function executeAgentCommand(sessionId: string, command: AgentCommand) {
  if (command.type !== "reveal_workspace") throw new Error(`Unsupported command: ${command.type}`);
  const at = new Date().toISOString();
  const session = await getSessionView(sessionId);
  const attempt = latestAttempt(session.events);
  const attemptId = typeof attempt?.payload.attemptId === "string" ? attempt.payload.attemptId : null;
  if (!attemptId) {
    return { acknowledged: false, persisted: false, commandId: command.commandId, error: "No active interview attempt." };
  }
  try {
    await recordSessionEvent(sessionId, {
      type: "workspace_revealed",
      actor: "ai",
      at,
      sourceEventId: `agent-command:${sessionId}:${command.commandId}`,
      payload: { commandId: command.commandId, attemptId, issuedBy: command.issuedBy, ...command.payload }
    });
  } catch {
    return {
      acknowledged: false,
      persisted: false,
      commandId: command.commandId,
      error: "The workspace transition could not be persisted."
    };
  }
  const state = updateRealtimeState(sessionId, {
    phase: "question",
    pendingProbeIntentId: null
  });
  return {
    acknowledged: true,
    persisted: true,
    commandId: command.commandId,
    snapshot: {
      sessionId,
      attemptId,
      phase: state.phase,
      workspaceRevealed: true,
      revealedAt: at,
      commandId: command.commandId
    } satisfies InterviewSnapshot
  };
}
