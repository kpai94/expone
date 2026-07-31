import { describe, expect, it } from "vitest";
import type { SessionEvent } from "@expone/core";
import {
  activityTickOutcome,
  checkInMessage,
  decideIntervention,
  projectInterviewActivity
} from "@expone/interview-orchestrator";

const attemptId = "attempt-current";
const observedAt = "2026-07-30T19:02:00.000Z";

function event(
  type: SessionEvent["type"],
  at: string,
  payload: Record<string, unknown> = {},
  actor: SessionEvent["actor"] = "candidate"
): SessionEvent {
  return { type, actor, at, payload };
}

function project(events: SessionEvent[], mediaHealth: "healthy" | "degraded" | "text_only" = "healthy") {
  return projectInterviewActivity({
    sessionId: "session-1",
    attemptId,
    phase: "question",
    mediaHealth,
    events: [
      event("session_resumed", "2026-07-30T19:00:00.000Z", { attemptId }),
      ...events
    ],
    observedAt
  });
}

describe("interview activity projection", () => {
  it("replays active-attempt speech, workspace, tests, and interviewer activity", () => {
    const snapshot = project([
      event("candidate_speech_started", "2026-07-30T19:00:20.000Z", { attemptId }),
      event("candidate_speech_ended", "2026-07-30T19:00:24.000Z", { attemptId }),
      event("transcript_final", "2026-07-30T19:00:25.000Z", { attemptId, text: "I will use a set." }),
      event("code_edit", "2026-07-30T19:01:52.000Z", {
        attemptId,
        file: "src/contains_duplicate.py",
        code: "seen = set()"
      }),
      event("test_run", "2026-07-30T19:01:20.000Z", { status: "failed" }, "system"),
      event("examiner_turn", "2026-07-30T19:00:30.000Z", { message: "Go ahead." }, "ai")
    ]);

    expect(snapshot).toMatchObject({
      candidateIsSpeaking: false,
      secondsSinceCandidateSpeech: 95,
      secondsSinceMeaningfulWorkspaceActivity: 8,
      secondsSinceInterviewerSpeech: 90,
      latestTestStatus: "failed",
      activeFile: "src/contains_duplicate.py",
      hasMeaningfulCode: true,
      codeEditCount: 1,
      testRunCount: 1,
      mediaHealth: "healthy"
    });
  });

  it("ignores activity from an earlier attempt", () => {
    const snapshot = project([
      event("session_resumed", "2026-07-30T18:00:00.000Z", { attemptId: "attempt-old" }),
      event("code_edit", "2026-07-30T18:01:00.000Z", {
        attemptId: "attempt-old",
        file: "old.py"
      }),
      event("code_edit", "2026-07-30T19:01:50.000Z", {
        attemptId,
        file: "current.py"
      })
    ]);

    expect(snapshot.codeEditCount).toBe(1);
    expect(snapshot.activeFile).toBe("current.py");
  });

  it("treats a speech-start event without a later end as currently speaking", () => {
    const snapshot = project([
      event("candidate_speech_started", "2026-07-30T19:01:58.000Z", { attemptId })
    ]);

    expect(snapshot.candidateIsSpeaking).toBe(true);
  });
});

describe("deterministic intervention policy", () => {
  it("stays quiet while a silent candidate is actively coding", () => {
    const snapshot = project([
      event("code_edit", "2026-07-30T19:01:55.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      })
    ]);

    expect(decideIntervention(snapshot, "activity_tick")).toEqual({
      action: "wait",
      reason: "candidate_is_actively_coding"
    });
  });

  it("stays quiet while the candidate is debugging a recent failed test", () => {
    const snapshot = project([
      event("test_run", "2026-07-30T19:01:40.000Z", { status: "failed" }, "system"),
      event("code_edit", "2026-07-30T19:01:50.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      })
    ]);

    expect(decideIntervention(snapshot, "test_completed")).toEqual({
      action: "wait",
      reason: "candidate_is_debugging"
    });
  });

  it("permits a check-in only after meaningful inactivity", () => {
    const snapshot = project([
      event("transcript_final", "2026-07-30T19:00:20.000Z", { attemptId, text: "Let me think." }),
      event("code_edit", "2026-07-30T19:00:30.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      }),
      event("examiner_turn", "2026-07-30T19:01:00.000Z", {
        attemptId,
        message: "Take your time."
      }, "ai")
    ]);

    expect(decideIntervention(snapshot, "activity_tick")).toEqual({
      action: "check_in",
      reason: "inactivity_threshold_reached"
    });
  });

  it("does not interpret silence while media is degraded", () => {
    const snapshot = project([
      event("media_degraded", "2026-07-30T19:01:00.000Z", { stage: "stt" }, "system")
    ]);

    expect(decideIntervention(snapshot, "activity_tick")).toEqual({
      action: "wait",
      reason: "media_is_degraded"
    });
  });

  it("always responds to an explicit candidate turn", () => {
    const snapshot = project([
      event("code_edit", "2026-07-30T19:01:59.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      })
    ]);

    expect(decideIntervention(snapshot, "candidate_turn")).toEqual({
      action: "respond",
      reason: "candidate_addressed_interviewer"
    });
  });
});

describe("activity tick outcome", () => {
  it("creates a stable check-in identity from the latest activity anchor", () => {
    const snapshot = project([
      event("transcript_final", "2026-07-30T19:00:20.000Z", { attemptId, text: "Let me think." }),
      event("code_edit", "2026-07-30T19:00:30.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      }),
      event("examiner_turn", "2026-07-30T19:01:00.000Z", {
        attemptId,
        message: "Take your time."
      }, "ai")
    ]);
    const decision = decideIntervention(snapshot, "activity_tick");

    expect(activityTickOutcome(snapshot, decision)).toEqual({
      decision: {
        action: "check_in",
        reason: "inactivity_threshold_reached"
      },
      checkInId: `activity-check-in:session-1:${attemptId}:2026-07-30T19:00:30.000Z`,
      message: "How is your approach coming along? Feel free to talk through what you're considering."
    });
  });

  it("does not construct a check-in when policy says to wait", () => {
    const snapshot = project([
      event("code_edit", "2026-07-30T19:01:55.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      })
    ]);
    const decision = decideIntervention(snapshot, "activity_tick");

    expect(activityTickOutcome(snapshot, decision)).toEqual({
      decision,
      checkInId: null,
      message: null
    });
  });

  it("uses failed-test context without revealing hidden test details", () => {
    const snapshot = project([
      event("test_run", "2026-07-30T19:00:00.000Z", { status: "failed" }, "system"),
      event("code_edit", "2026-07-30T19:00:20.000Z", {
        attemptId,
        file: "src/contains_duplicate.py"
      })
    ]);

    expect(checkInMessage(snapshot)).toBe(
      "Take your time. When you're ready, talk me through what the failed test is telling you."
    );
  });
});
