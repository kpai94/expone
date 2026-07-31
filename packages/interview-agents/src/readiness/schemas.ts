import { z } from "zod";
import { ReadinessDecisionSchema } from "@expone/core";

export const ReadinessInputSchema = z.object({
  preferredName: z.string().min(1),
  text: z.string().min(1).max(2_000),
  introTurnCount: z.number().int().positive()
});

export { ReadinessDecisionSchema as ReadinessOutputSchema };
export type ReadinessInput = z.infer<typeof ReadinessInputSchema>;
