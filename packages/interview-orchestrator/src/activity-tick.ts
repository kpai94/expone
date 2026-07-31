import type { InterviewActivitySnapshot } from "./activity";
import type { InterventionDecision } from "./intervention-policy";

export type ActivityTickOutcome = {
  decision: InterventionDecision;
  checkInId: string | null;
  message: string | null;
};

function latestActivityAnchor(snapshot: InterviewActivitySnapshot) {
  return [
    snapshot.lastCandidateSpeechAt,
    snapshot.lastMeaningfulWorkspaceActivityAt,
    snapshot.lastTestRunAt
  ].filter((value): value is string => Boolean(value)).sort().at(-1) ?? snapshot.observedAt;
}

export function checkInMessage(snapshot: InterviewActivitySnapshot) {
  if (snapshot.latestTestStatus === "failed") {
    return "Take your time. When you're ready, talk me through what the failed test is telling you.";
  }
  if (snapshot.testRunCount === 0 && snapshot.hasMeaningfulCode) {
    return "How is your approach coming along? Feel free to talk through what you're considering.";
  }
  if (!snapshot.hasMeaningfulCode) {
    return "Take your time. What approach are you considering so far?";
  }
  return "How is the implementation feeling? You can talk me through what you're verifying next.";
}

export function activityTickOutcome(
  snapshot: InterviewActivitySnapshot,
  decision: InterventionDecision
): ActivityTickOutcome {
  if (decision.action !== "check_in") {
    return { decision, checkInId: null, message: null };
  }
  return {
    decision,
    checkInId: `activity-check-in:${snapshot.sessionId}:${snapshot.attemptId ?? "none"}:${latestActivityAnchor(snapshot)}`,
    message: checkInMessage(snapshot)
  };
}
