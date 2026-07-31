# ADR-0002: Evidence and evaluation policy

| Field | Value |
| --- | --- |
| Status | Accepted for prototype; calibration required before hiring use |
| Date | 2026-07-30 |
| Owners | Product, engineering, and assessment design |
| Applies to | Agentic interview vertical slice |
| Depends on | [ADR-0001: Agentic interview foundation](0001-agentic-interview-foundation.md) |

## Context

Expone will use model-backed agents to interpret candidate conversations, code changes, tests, and interactions with the required built-in Candidate Copilot. A model can understand semantic behavior that deterministic counters cannot, but one opaque model response must not become a hiring decision.

Evaluation must be evidence-backed, replayable, explicit about missing evidence, deterministic in arithmetic and workflow, versioned, and reviewable by a human.

## Decision

Use AI to extract and classify evidence against fixed behavioral anchors. Use deterministic application code to validate evidence, calculate weighted scores, apply gates, select review paths, and version the scorecard.

```text
frozen attempt snapshot
  → deterministic facts and interaction chains
  → AI evidence extraction
  → deterministic evidence validation
  → anchored technical and AI-collaboration evaluations
  → deterministic score calculation and gates
  → AI final narrative
  → human review when required
```

The Final Review Agent can summarize findings and disagreements. It cannot change dimension levels, arithmetic, evidence requirements, or decision gates.

## Evaluation snapshot

Submission freezes an immutable snapshot:

```typescript
type EvaluationSnapshot = {
  snapshotId: string;
  snapshotHash: string;
  schemaVersion: string;
  sessionId: string;
  attemptId: string;
  assessmentVersion: string;
  rubricVersion: string;
  events: NormalizedSessionEvent[];
  finalFiles: Record<string, string>;
  visibleTestResultIds: string[];
  hiddenTestResultIds: string[];
  degradationEventIds: string[];
  createdAt: string;
};
```

Canonical serialization produces `snapshotHash`. Snapshot hash, evaluator version, rubric version, and scoring-policy version form the evaluation idempotency key. An identical request returns the stored evaluation instead of rerunning a model.

Evaluator inputs exclude candidate identity and unrelated profile information.

## Facts and interaction chains

Application code calculates facts that do not require interpretation:

- Visible and hidden test outcomes.
- Exit status and execution duration.
- Final files and code-diff sequence.
- Tests added, changed, or removed.
- Ordering of prompts, edits, tests, and submission.
- Candidate Copilot modes and response depth.
- Whether code changed after an AI response.
- Whether verification followed an AI response.
- System failures or degraded media and sandbox states.

Deterministic facts take precedence when they conflict with model-generated observations.

Application code groups AI-assisted work into complete chains:

```typescript
type AiInteractionChain = {
  chainId: string;
  candidatePromptEventId: string;
  aiResponseEventId: string;
  decisionEventIds: string[];
  resultingEditEventIds: string[];
  verificationEventIds: string[];
  outcomeFactIds: string[];
};
```

AI-collaboration evaluation uses complete chains rather than isolated prompts or prompt counts.

## Evidence items

The Evidence Agent assigns no scores. It emits:

```typescript
type EvidenceItem = {
  evidenceId: string;
  schemaVersion: string;
  sessionId: string;
  attemptId: string;
  dimensionId: string;
  behaviorId: string;
  observation: string;
  sourceEventIds: string[];
  factIds: string[];
  interactionChainIds: string[];
  polarity: "positive" | "negative" | "neutral";
  confidence: number;
  limitations: string[];
  extractorVersion: string;
};
```

Evidence is rejected when:

- A referenced event, fact, or interaction chain does not exist.
- Sources belong to another attempt.
- The dimension or behavior is not in the active rubric.
- The observation contradicts a deterministic fact.
- Required source coverage is incomplete.
- Confidence is outside the valid range.
- The observation uses forbidden identity or profile attributes.

Rejected evidence is retained for audit but cannot contribute to evaluation.

## Behavioral anchor scale

Evaluators select a fixed level rather than an arbitrary score:

| Level | General meaning | Points |
| ---: | --- | ---: |
| 1 | Counterproductive or materially deficient behavior | 20 |
| 2 | Inconsistent behavior requiring substantial improvement | 40 |
| 3 | Competent behavior meeting the expected standard | 60 |
| 4 | Strong and consistently effective behavior | 80 |
| 5 | Exceptional, systematic, and clearly explained behavior | 100 |
| IE | Insufficient evidence | No score |

`IE` is not equivalent to level 1. It triggers review, recovery, or reassessment.

```typescript
type DimensionEvaluation = {
  dimensionId: string;
  level: 1 | 2 | 3 | 4 | 5 | "insufficient_evidence";
  matchedAnchorIds: string[];
  evidenceIds: string[];
  contradictoryEvidenceIds: string[];
  confidence: number;
  limitations: string[];
  reviewReasons: string[];
  evaluatorVersion: string;
};
```

Evaluators cannot create dimensions, anchors, weights, or scoring rules.

## Prototype rubric

The initial rubric is provisional and must be calibrated before production hiring use.

### Technical engineering: 65%

| Dimension | Weight | Critical |
| --- | ---: | --- |
| Correctness and completeness | 25% | Yes |
| Problem solving and engineering reasoning | 15% | No |
| Testing and debugging | 15% | Yes |
| Code quality and maintainability | 10% | No |

### AI collaboration: 35%

| Dimension | Weight | Critical |
| --- | ---: | --- |
| Problem framing and task decomposition | 8% | No |
| Assistance strategy and context selection | 5% | No |
| Verification and critical judgment | 12% | Yes |
| Iteration and recovery | 5% | No |
| Ownership and final explanation | 5% | Yes |

Weights total 100%. Prompt count, response length, and number of hints are telemetry and cannot directly add or subtract points.

## Dimension anchors

Each assessment may add role-specific examples without changing the meaning of these anchors.

### Correctness and completeness

- **1:** Final solution is substantially incorrect or does not execute.
- **2:** Partial solution handles the main example but misses important requirements.
- **3:** Solution satisfies the core requirements and expected cases.
- **4:** Solution handles core and edge cases with no material defects.
- **5:** Solution is complete, robust, and demonstrates unusually strong requirement coverage.

Deterministic hidden-test facts constrain the maximum level.

### Problem solving and engineering reasoning

- **1:** Cannot explain the approach or proceeds without a coherent model of the problem.
- **2:** Gives a partial approach with unexplained assumptions or major gaps.
- **3:** Explains a viable approach, complexity, and important trade-offs.
- **4:** Compares alternatives and adapts reasoning as evidence changes.
- **5:** Demonstrates systematic decomposition, precise assumptions, and unusually strong trade-off judgment.

### Testing and debugging

- **1:** Does not test meaningfully or ignores failures.
- **2:** Runs basic tests but makes weak use of failures.
- **3:** Uses relevant tests and responds competently to failures.
- **4:** Adds targeted tests and diagnoses failures methodically.
- **5:** Builds a systematic verification strategy that exposes subtle defects and guides efficient correction.

### Code quality and maintainability

- **1:** Code is unsafe, opaque, or materially difficult to maintain.
- **2:** Code works partially but contains avoidable complexity or poor structure.
- **3:** Code is clear, appropriately structured, and maintainable for the task.
- **4:** Code is concise, idiomatic, and communicates intent well.
- **5:** Code demonstrates exceptional clarity and design judgment without unnecessary abstraction.

### Problem framing and task decomposition

- **1:** Gives AI a vague objective and delegates the complete task without meaningful framing.
- **2:** Provides limited context or uses requests that are too broad to evaluate safely.
- **3:** States the goal, relevant context, and a bounded request.
- **4:** Decomposes work into deliberate requests aligned with the current engineering need.
- **5:** Uses a systematic decomposition strategy that reduces uncertainty and preserves candidate ownership.

### Assistance strategy and context selection

- **1:** Requests inappropriate solution depth or supplies misleading context.
- **2:** Uses assistance modes inconsistently or omits important available context.
- **3:** Selects a reasonable assistance mode and provides enough context for the request.
- **4:** Adjusts assistance depth and context intentionally as the problem evolves.
- **5:** Uses AI selectively and efficiently, supplying precisely the context needed for each decision.

### Verification and critical judgment

- **1:** Accepts substantial AI output without inspection or verification.
- **2:** Performs superficial verification, such as running only unchanged existing tests.
- **3:** Inspects suggestions and verifies them with relevant tests or reasoning.
- **4:** Identifies limitations, adds targeted verification, and corrects weak output.
- **5:** Systematically challenges assumptions, detects subtle errors, and explains why the accepted result is trustworthy.

### Iteration and recovery

- **1:** Repeats ineffective requests or follows failed suggestions without adapting.
- **2:** Makes limited adjustments that do not address the observed failure.
- **3:** Uses results to refine the request, code, or test strategy.
- **4:** Recovers efficiently from weak AI output or implementation failures.
- **5:** Demonstrates a disciplined feedback loop combining AI, code, tests, and reasoning exceptionally well.

### Ownership and final explanation

- **1:** Cannot explain or defend the submitted AI-influenced solution.
- **2:** Explains portions of the solution but shows important understanding gaps.
- **3:** Explains the final solution, trade-offs, and verification in their own words.
- **4:** Clearly distinguishes their decisions from AI suggestions and owns the final engineering judgment.
- **5:** Provides a precise, critical account of what was accepted, rejected, changed, and verified.

## Deterministic score calculation

Application code maps levels to points and applies versioned decimal weights:

```typescript
const levelPoints = {
  1: 20,
  2: 40,
  3: 60,
  4: 80,
  5: 100
} as const;

const overallScore = dimensions.reduce(
  (total, dimension) =>
    total + levelPoints[dimension.level] * dimension.weight,
  0
);
```

Arithmetic uses a documented rounding policy and is tested independently of models.

An overall score is not calculated when a critical dimension is `IE`. Noncritical missing evidence may only be scored after human adjudication; it is never silently treated as zero or imputed by a model.

## Recommendation policy

The prototype retains a passing threshold of 72 for compatibility.

### Advance eligible

- Overall score is at least 72.
- Every critical dimension is at least level 3.
- No critical dimension is `IE`.
- No unresolved integrity or policy issue exists.
- No mandatory human-review trigger remains unresolved.

### Hold

- Overall score is between 60 and 71; or
- Evidence is insufficient; or
- A mandatory review condition is present; or
- Evaluators materially disagree.

### Reject eligible

- Overall score is below 60; or
- A critical dimension is below level 3.

Automated output is a recommendation. A reject recommendation requires human confirmation before becoming a hiring disposition.

## Confidence and adjudication

Confidence does not modify the numeric score. It determines whether the classification can proceed without additional review.

Adjudication is required when:

- A critical dimension has confidence below 0.80.
- A noncritical dimension has confidence below 0.70.
- Positive and negative evidence materially conflict.
- Evidence supports two adjacent anchors equally.
- The overall result is within three points of a recommendation boundary.
- Technical and AI-collaboration reports contradict each other.
- A degradation event may have affected evidence.
- Evidence validation rejects a material evaluator claim.

Adjudication uses the same frozen snapshot and may invoke a second evaluator version, stronger model, or human reviewer. It preserves both reports and the reason for the final selection.

## Evaluator input policy

An evaluator receives only:

- One active rubric dimension and its anchors.
- Validated evidence relevant to that dimension.
- Necessary source excerpts.
- Deterministic facts.
- Interaction chains for AI collaboration.
- The required structured-output schema.

It does not receive:

- Candidate name, photograph, age, graduation year, or protected attributes.
- Previous hiring recommendations or hiring-manager preference.
- Other evaluators' numeric levels before independent evaluation.
- Unrelated transcript or resume content.
- Hidden chain-of-thought from another model.

## Decision precedence

```text
deterministic fact conflicts with AI observation
  → deterministic fact wins

evidence lacks valid citations
  → reject evidence

critical evidence is missing
  → insufficient evidence and review

confidence is below threshold
  → adjudication

result is near a decision boundary
  → mandatory human review

evaluator versions materially disagree
  → preserve both and adjudicate
```

## Final review narrative

The Final Review Agent receives deterministically calculated scores, validated evaluations, limitations, disagreements, and review-policy results. It produces a concise evidence-backed summary, strengths, risks, AI-collaboration explanation, and questions for the reviewer.

It cannot change scores, recommendation eligibility, confidence, or review requirements.

## Versioning and audit

Every scorecard records:

- Snapshot ID and hash.
- Assessment and rubric versions.
- Anchor and scoring-policy versions.
- Evidence extractor version.
- Evaluator prompt and agent versions.
- Model and provider versions.
- Deterministic-feature version.
- Final Review Agent version.
- Adjudication records.
- Human reviewer and override reason when applicable.

Evaluation records are append-only. Re-evaluation creates a new version and never overwrites the historical decision.

## Calibration requirements

Before production hiring use, build a benchmark containing synthetic and human-reviewed sessions for:

- Effective AI use and uncritical copying.
- Strong verification.
- Incorrect AI advice and candidate correction.
- Strong technical work with weak AI collaboration.
- Strong AI prompting with weak implementation.
- Ambiguous and insufficient evidence.
- Voice, Copilot, and sandbox degradation.

Multiple trained reviewers label the benchmark using the same anchors.

An evaluator version must meet approved thresholds for:

- Exact anchor-level agreement and agreement within one level.
- Weighted inter-rater agreement.
- AI-to-human disagreement by dimension.
- Recommendation disagreement.
- Insufficient-evidence detection.
- Repeated-evaluation stability.
- Human override rate.
- Performance across relevant candidate groups.

Numerical acceptance thresholds will be fixed in a calibration protocol after the first labeled benchmark exists. Until then, scorecards are marked prototype-only.

## Required tests

- Snapshot canonicalization produces stable hashes.
- Identical evaluation keys return the stored result.
- Invalid and cross-attempt evidence references are rejected.
- Deterministic test facts constrain correctness.
- `IE` does not become zero.
- Level mapping and weighted arithmetic are exact.
- Recommendation gates operate independently of the narrative agent.
- Boundary scores and critical low confidence trigger review.
- Identity fields never enter evaluator packets.
- Historical snapshots replay against compatible schemas.
- A model cannot add dimensions, change weights, or bypass a gate.

## Consequences

### Positive

- Models provide semantic interpretation without controlling arithmetic.
- Every scored claim is traceable to immutable evidence.
- Missing evidence is separated from weak performance.
- Candidate AI use is evaluated through behavior and verification rather than volume.
- Re-evaluation remains auditable and versioned.
- Human review focuses on ambiguity and high-impact boundaries.

### Costs

- Evidence construction and validation add implementation complexity.
- Calibration requires a labeled benchmark and trained reviewers.
- Adjudication increases cost for ambiguous sessions.
- Provisional weights may change after calibration and require a new rubric version.
- The system cannot responsibly auto-disposition every candidate.

## Supersession

Changes to dimensions, weights, anchors, confidence thresholds, recommendation gates, identity-exclusion policy, or evidence precedence require a new ADR and rubric version. Historical scorecards retain this policy version.
