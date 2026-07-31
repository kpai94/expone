import { ObserverInputSchema, ObserverOutputSchema, type ObserverInput } from "./schemas";

export function normalizeObserverOutput(rawInput: ObserverInput, rawOutput: unknown) {
  const input = ObserverInputSchema.parse(rawInput);
  const parsed = ObserverOutputSchema.parse(rawOutput);
  const allowedSourceIds = new Set(input.events.map((event) => event.sourceEventId));
  const sourceEventIds = parsed.sourceEventIds.filter((id) => allowedSourceIds.has(id));
  if (!sourceEventIds.length) throw new Error("Observer output did not cite a supplied source event.");
  return ObserverOutputSchema.parse({
    ...parsed,
    sourceEventIds,
    observedThrough: input.events.at(-1)?.at ?? input.observedAt,
    validUntil: new Date(Date.parse(input.observedAt) + input.validForSeconds * 1000).toISOString()
  });
}

export function deterministicObserverFallback(rawInput: ObserverInput) {
  const input = ObserverInputSchema.parse(rawInput);
  const latestCode = [...input.events].reverse().find((event) => event.type === "code_edit");
  const latestTranscript = [...input.events].reverse().find((event) => event.type === "transcript_final");
  const latestTest = [...input.events].reverse().find((event) => event.type === "test_run");
  const codeFocus = latestCode?.file ? `working in ${latestCode.file}` : null;
  const testFocus = latestTest?.testStatus ? `the latest test run ${latestTest.testStatus}` : null;
  const currentFocus = [codeFocus, testFocus].filter(Boolean).join("; ") || "explaining an approach";
  const approach = latestTranscript?.text?.slice(0, 220) || null;
  const milestones = [
    latestCode ? `Updated ${latestCode.file ?? "the implementation"}.` : null,
    latestTest?.testStatus ? `Ran tests with status ${latestTest.testStatus}.` : null
  ].filter((value): value is string => Boolean(value));
  const sourceEventIds = input.events.map((event) => event.sourceEventId);

  return ObserverOutputSchema.parse({
    summary: `The candidate is ${currentFocus}.`,
    approach,
    currentFocus,
    milestones,
    uncertainty: latestTest?.testStatus === "failed"
      ? "The candidate may be diagnosing the latest failed test; no cause is established yet."
      : null,
    sourceEventIds,
    observedThrough: input.events.at(-1)?.at ?? input.observedAt,
    validUntil: new Date(Date.parse(input.observedAt) + input.validForSeconds * 1000).toISOString()
  });
}
