import { describe, expect, it } from "vitest";
import { AgentCommandSchema, InterviewSnapshotSchema } from "@expone/core";

describe("interview orchestration contracts", () => {
  it("accepts an idempotent workspace reveal command", () => {
    const command = AgentCommandSchema.parse({
      commandId: "intro-turn-1",
      type: "reveal_workspace",
      issuedBy: "examiner",
      payload: { reason: "Introduction completed" }
    });
    expect(command.type).toBe("reveal_workspace");
  });

  it("models a recoverable revealed workspace snapshot", () => {
    const snapshot = InterviewSnapshotSchema.parse({
      sessionId: "session-1",
      attemptId: "attempt-1",
      phase: "question",
      workspaceRevealed: true,
      revealedAt: new Date().toISOString(),
      commandId: "intro-turn-1"
    });
    expect(snapshot.workspaceRevealed).toBe(true);
  });
});
