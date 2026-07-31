import { z } from "zod";

export const InterviewerInputSchema = z.object({
  preferredName: z.string().min(1)
});

export const ProposedInterviewActionSchema = z.object({
  type: z.enum([
    "confirm_candidate_ready",
    "reveal_workspace",
    "suggest_test_run",
    "provide_hint",
    "ask_complexity",
    "begin_wrap_up"
  ]),
  reason: z.string().min(1)
});

export const InterviewerTurnSchema = z.object({
  speech: z.string().min(1).nullable(),
  proposedActions: z.array(ProposedInterviewActionSchema)
});

export type InterviewerInput = z.infer<typeof InterviewerInputSchema>;
export type ProposedInterviewAction = z.infer<typeof ProposedInterviewActionSchema>;
export type InterviewerTurn = z.infer<typeof InterviewerTurnSchema>;
