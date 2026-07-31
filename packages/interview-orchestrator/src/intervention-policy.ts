import { z } from "zod";
import type { InterviewActivitySnapshot } from "./activity";

export const InterventionTriggerSchema = z.enum([
  "candidate_turn",
  "activity_tick",
  "test_completed",
  "time_warning"
]);

export const InterventionDecisionSchema = z.object({
  action: z.enum(["respond", "wait", "check_in"]),
  reason: z.enum([
    "candidate_addressed_interviewer",
    "candidate_is_speaking",
    "candidate_is_actively_coding",
    "candidate_is_debugging",
    "media_is_degraded",
    "cooldown_active",
    "insufficient_inactivity",
    "inactivity_threshold_reached",
    "time_warning_due"
  ])
});

export type InterventionTrigger = z.infer<typeof InterventionTriggerSchema>;
export type InterventionDecision = z.infer<typeof InterventionDecisionSchema>;

export type InterventionPolicy = {
  workspaceInactivitySeconds: number;
  failedTestInactivitySeconds: number;
  minimumInterviewerCooldownSeconds: number;
};

export const defaultInterventionPolicy: InterventionPolicy = {
  workspaceInactivitySeconds: 60,
  failedTestInactivitySeconds: 45,
  minimumInterviewerCooldownSeconds: 30
};

export function decideIntervention(
  snapshot: InterviewActivitySnapshot,
  trigger: InterventionTrigger,
  policy: InterventionPolicy = defaultInterventionPolicy
): InterventionDecision {
  if (trigger === "time_warning") {
    return { action: "respond", reason: "time_warning_due" };
  }
  if (trigger === "candidate_turn") {
    return { action: "respond", reason: "candidate_addressed_interviewer" };
  }
  if (snapshot.candidateIsSpeaking) {
    return { action: "wait", reason: "candidate_is_speaking" };
  }
  if (snapshot.mediaHealth === "degraded") {
    return { action: "wait", reason: "media_is_degraded" };
  }
  if (
    snapshot.secondsSinceInterviewerSpeech !== null
    && snapshot.secondsSinceInterviewerSpeech < policy.minimumInterviewerCooldownSeconds
  ) {
    return { action: "wait", reason: "cooldown_active" };
  }
  if (
    snapshot.secondsSinceMeaningfulWorkspaceActivity !== null
    && snapshot.secondsSinceMeaningfulWorkspaceActivity < policy.workspaceInactivitySeconds
  ) {
    if (
      snapshot.latestTestStatus === "failed"
      && snapshot.secondsSinceMeaningfulWorkspaceActivity < policy.failedTestInactivitySeconds
    ) {
      return { action: "wait", reason: "candidate_is_debugging" };
    }
    return { action: "wait", reason: "candidate_is_actively_coding" };
  }
  const inactivity = Math.min(
    snapshot.secondsSinceCandidateSpeech ?? Number.POSITIVE_INFINITY,
    snapshot.secondsSinceMeaningfulWorkspaceActivity ?? Number.POSITIVE_INFINITY
  );
  if (inactivity >= policy.workspaceInactivitySeconds) {
    return { action: "check_in", reason: "inactivity_threshold_reached" };
  }
  return { action: "wait", reason: "insufficient_inactivity" };
}
