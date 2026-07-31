import { ReadinessDecisionSchema, type ReadinessDecision } from "@expone/core";

const hesitationPattern = /\b(not\s+(?:quite\s+)?ready|not yet|need (?:a|one) (?:moment|minute|second)|give me (?:a|one) (?:moment|minute|second)|hold on|wait|before we (?:start|begin))\b/i;
const readyPattern = /\b(i(?:'m| am) ready|ready to (?:go|start|begin)|good to go|all set|let(?:'s| us) (?:go|start|begin)|we can (?:start|begin)|go ahead|start the (?:problem|exercise|interview)|begin the (?:problem|exercise|interview))\b/i;
const confirmationPattern = /^(?:yes|yeah|yep|sure|absolutely|okay|ok|sounds good|let(?:'s| us) do it)[.! ]*$/i;

export function evaluateInterviewReadiness(input: { text: string; introTurnCount: number }): ReadinessDecision {
  const text = input.text.trim();
  if (hesitationPattern.test(text)) {
    return ReadinessDecisionSchema.parse({
      ready: false,
      confidence: 0.98,
      reason: "explicit_hesitation",
      introTurnCount: input.introTurnCount,
      confirmationPrompt: "Of course. Take your time, and tell me when you’re ready to begin."
    });
  }
  if (readyPattern.test(text) || (input.introTurnCount >= 2 && confirmationPattern.test(text))) {
    return ReadinessDecisionSchema.parse({
      ready: true,
      confidence: 0.98,
      reason: "explicit_ready",
      introTurnCount: input.introTurnCount,
      confirmationPrompt: null
    });
  }
  return ReadinessDecisionSchema.parse({
    ready: false,
    confidence: input.introTurnCount >= 2 ? 0.9 : 0.72,
    reason: "needs_confirmation",
    introTurnCount: input.introTurnCount,
    confirmationPrompt: input.introTurnCount >= 2
      ? "Whenever you’re comfortable, are you ready for me to open the coding exercise?"
      : "It’s good to meet you. Would you like to begin the coding exercise?"
  });
}
