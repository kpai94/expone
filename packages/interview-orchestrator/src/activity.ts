import type { RealtimeSessionState, SessionEvent } from "@expone/core";
import { z } from "zod";

export const InterviewActivitySnapshotSchema = z.object({
  schemaVersion: z.literal("1.0"),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1).nullable(),
  observedAt: z.string().datetime(),
  phase: z.enum(["connecting", "introduction", "question", "probe", "transition", "wrap_up", "completed", "degraded"]),
  candidateIsSpeaking: z.boolean(),
  lastCandidateSpeechAt: z.string().datetime().nullable(),
  secondsSinceCandidateSpeech: z.number().int().nonnegative().nullable(),
  lastMeaningfulWorkspaceActivityAt: z.string().datetime().nullable(),
  secondsSinceMeaningfulWorkspaceActivity: z.number().int().nonnegative().nullable(),
  lastInterviewerSpeechAt: z.string().datetime().nullable(),
  secondsSinceInterviewerSpeech: z.number().int().nonnegative().nullable(),
  lastTestRunAt: z.string().datetime().nullable(),
  latestTestStatus: z.enum(["passed", "failed", "timeout"]).nullable(),
  activeFile: z.string().nullable(),
  hasMeaningfulCode: z.boolean(),
  codeEditCount: z.number().int().nonnegative(),
  testRunCount: z.number().int().nonnegative(),
  mediaHealth: z.enum(["healthy", "degraded", "text_only"])
});

export type InterviewActivitySnapshot = z.infer<typeof InterviewActivitySnapshotSchema>;

type ProjectionInput = {
  sessionId: string;
  attemptId: string | null;
  phase: RealtimeSessionState["phase"];
  mediaHealth: RealtimeSessionState["mediaHealth"];
  events: SessionEvent[];
  observedAt: string;
};

function ordered(events: SessionEvent[]) {
  return [...events].sort((left, right) => {
    const leftSequence = left.sequence ?? Number.MAX_SAFE_INTEGER;
    const rightSequence = right.sequence ?? Number.MAX_SAFE_INTEGER;
    return leftSequence - rightSequence || left.at.localeCompare(right.at);
  });
}

function eventsForAttempt(events: SessionEvent[], attemptId: string | null) {
  if (!attemptId) return [];
  const sorted = ordered(events);
  const attemptStart = sorted.findIndex(
    (event) => event.type === "session_resumed" && event.payload.attemptId === attemptId
  );
  if (attemptStart < 0) return [];
  return sorted.slice(attemptStart).filter((event) => {
    const payloadAttemptId = typeof event.payload.attemptId === "string"
      ? event.payload.attemptId
      : null;
    return payloadAttemptId === null || payloadAttemptId === attemptId;
  });
}

function latest(events: SessionEvent[], predicate: (event: SessionEvent) => boolean) {
  return [...events].reverse().find(predicate);
}

function secondsSince(timestamp: string | null, observedAt: string) {
  if (!timestamp) return null;
  return Math.max(0, Math.floor((Date.parse(observedAt) - Date.parse(timestamp)) / 1000));
}

function testStatus(event: SessionEvent | undefined) {
  const status = event?.payload.status;
  return status === "passed" || status === "failed" || status === "timeout"
    ? status
    : null;
}

export function projectInterviewActivity(input: ProjectionInput): InterviewActivitySnapshot {
  const events = eventsForAttempt(input.events, input.attemptId);
  const speechStarted = latest(events, (event) => event.type === "candidate_speech_started");
  const speechEnded = latest(events, (event) =>
    event.type === "candidate_speech_ended"
    || (event.type === "transcript_final" && event.actor === "candidate")
  );
  const candidateTurn = latest(events, (event) =>
    event.type === "transcript_final" && event.actor === "candidate"
  );
  const attemptStarted = events.find((event) => event.type === "session_resumed");
  const workspaceActivity = latest(events, (event) => event.type === "code_edit");
  const interviewerTurn = latest(events, (event) =>
    event.type === "examiner_turn" && event.actor === "ai"
  );
  const testRuns = events.filter((event) => event.type === "test_run");
  const latestTest = testRuns.at(-1);
  const codeEdits = events.filter((event) => event.type === "code_edit");
  const latestCodeEdit = codeEdits.at(-1);
  const candidateIsSpeaking = Boolean(
    speechStarted
    && (!speechEnded || Date.parse(speechStarted.at) > Date.parse(speechEnded.at))
  );
  const mediaDegraded = latest(events, (event) => event.type === "media_degraded");
  const sessionStarted = latest(events, (event) => event.type === "session_started");
  const inferredMediaHealth = mediaDegraded
    ? "degraded"
    : sessionStarted?.payload.transport === "fallback"
      ? "text_only"
      : input.mediaHealth;
  const lastCandidateSpeechAt = candidateTurn?.at ?? speechEnded?.at ?? speechStarted?.at ?? attemptStarted?.at ?? null;
  const lastMeaningfulWorkspaceActivityAt = workspaceActivity?.at ?? null;
  const lastInterviewerSpeechAt = interviewerTurn?.at ?? null;

  return InterviewActivitySnapshotSchema.parse({
    schemaVersion: "1.0",
    sessionId: input.sessionId,
    attemptId: input.attemptId,
    observedAt: input.observedAt,
    phase: input.phase,
    candidateIsSpeaking,
    lastCandidateSpeechAt,
    secondsSinceCandidateSpeech: secondsSince(lastCandidateSpeechAt, input.observedAt),
    lastMeaningfulWorkspaceActivityAt,
    secondsSinceMeaningfulWorkspaceActivity: secondsSince(lastMeaningfulWorkspaceActivityAt, input.observedAt),
    lastInterviewerSpeechAt,
    secondsSinceInterviewerSpeech: secondsSince(lastInterviewerSpeechAt, input.observedAt),
    lastTestRunAt: latestTest?.at ?? null,
    latestTestStatus: testStatus(latestTest),
    activeFile: typeof latestCodeEdit?.payload.file === "string"
      ? latestCodeEdit.payload.file
      : null,
    hasMeaningfulCode: codeEdits.length > 0,
    codeEditCount: codeEdits.length,
    testRunCount: testRuns.length,
    mediaHealth: inferredMediaHealth
  });
}

export function formatInterviewerActivityContext(snapshot: InterviewActivitySnapshot) {
  const workspace = snapshot.secondsSinceMeaningfulWorkspaceActivity === null
    ? "No meaningful code edit has been observed yet."
    : `The latest meaningful code activity was ${snapshot.secondsSinceMeaningfulWorkspaceActivity} seconds ago${snapshot.activeFile ? ` in ${snapshot.activeFile}` : ""}.`;
  const tests = snapshot.testRunCount === 0
    ? "The candidate has not run the predefined tests yet."
    : `The candidate has run tests ${snapshot.testRunCount} time${snapshot.testRunCount === 1 ? "" : "s"}; the latest status is ${snapshot.latestTestStatus ?? "unknown"}.`;
  return [
    "Use this deterministic interview activity context without mentioning telemetry:",
    `Interview phase: ${snapshot.phase}.`,
    snapshot.candidateIsSpeaking ? "The candidate is currently speaking." : "The candidate is not currently speaking.",
    workspace,
    tests,
    `Media health: ${snapshot.mediaHealth}.`
  ].join("\n");
}
