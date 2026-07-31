# ADR-0003: Realtime interviewer orchestration

| Field | Value |
| --- | --- |
| Status | Accepted |
| Date | 2026-07-30 |
| Owners | Product and engineering |
| Applies to | Realtime candidate interview experience |
| Depends on | [ADR-0001: Agentic interview foundation](0001-agentic-interview-foundation.md) |
| Related reference | [Expone agentic interview architecture](../interview-architecture.md) |

## Context

The realtime interviewer currently receives finalized candidate speech and limited lifecycle context. Speech alone is not a reliable representation of candidate progress: a candidate may work silently, inspect a failure, edit code, wait for a test, experience degraded audio, or pause to think.

An interviewer that treats silence as inactivity will interrupt productive work. An interviewer that sees only code changes may miss explicit requests, uncertainty, or conversational commitments. Giving a language model unrestricted control of workspace transitions would make the experience difficult to reproduce, recover, and audit.

The system needs a natural interviewer that understands multimodal interview activity while preserving deterministic control over phase changes, timing, permissions, assistance depth, and persisted state.

## Decision

Use a dedicated Interviewer Agent for candidate-facing conversation, governed by a deterministic Interview Supervisor. The supervisor builds an authoritative realtime snapshot from a unified interview event stream and applies a versioned intervention policy before asking the interviewer to speak or authorizing a proposed action.

Add an asynchronous Observer Agent to summarize meaningful workspace and conversation progress. The observer is advisory: it cannot speak, score, change phase, authorize assistance, or override deterministic code and test facts.

Only the Interviewer Agent is model-backed on the realtime response path. Evidence extraction, workspace summarization, technical evaluation, AI-collaboration evaluation, and final review remain asynchronous.

The Interview Supervisor is also the realtime orchestrator. It coordinates specialists through the shared Agent Harness and Workflow Scheduler defined by ADR-0001. Orchestration and agent execution remain separate: the supervisor decides what should run, while the harness determines how one bounded task is executed safely and consistently.

## Coordination protocol

Agents never invoke, hand off to, or recursively delegate to other agents. Coordination occurs through typed tasks and persisted results:

```text
event or persisted result
  → supervisor decision
  → bounded agent task
  → agent harness execution
  → validated persisted result
  → supervisor decision
```

The supervisor may route a realtime Interviewer task directly to the harness when it fits the response deadline. Observer and evaluator tasks are delivered asynchronously through the Workflow Scheduler. A result from one specialist may become explicit input to a later task, but the supervisor creates that task and records the causation relationship.

This rule prevents hidden agent conversations, unbounded delegation, accidental tool escalation, and synchronous multi-agent fan-out on the voice path.

## Responsibilities

### Interview Supervisor

The supervisor:

- Owns the interview phase and legal transitions.
- Projects transcripts, code activity, test activity, timer events, UI lifecycle, and media health into a compact snapshot.
- Applies quiet periods, inactivity thresholds, cooldowns, intervention budgets, and phase policy.
- Chooses whether to speak, wait, request observation, or evaluate a proposed action.
- Persists authorized commands before publishing UI state.
- Continues using deterministic facts if observer or model output is unavailable.
- Routes bounded capabilities to the shared harness or asynchronous scheduler.
- Records task causation when one specialist result informs another task.

The supervisor is application code, not a language-model agent.

### Interviewer Agent

The interviewer:

- Greets the candidate and conducts the spoken or typed interview.
- Receives only the compact context needed for the current turn.
- Produces candidate-facing speech and typed proposed actions.
- May adapt tone, brevity, and questioning to the phase and observed activity.
- Cannot directly mutate session state, score the candidate, expose hidden tests, or provide an unrestricted solution.

### Observer Agent

The observer:

- Processes batched transcript, code-edit, activity, and test events outside the realtime path.
- Produces timestamped, structured summaries of approach, progress, uncertainty, and likely working focus.
- Identifies meaningful milestones without assigning evaluation scores.
- Never initiates candidate-facing communication.

Observer output is discarded or refreshed when stale and is always subordinate to source events and deterministic facts.

## Event and context model

The unified timeline accepts provider-neutral events including:

- Final and partial candidate speech.
- Candidate speaking-state changes.
- Meaningful code edits and active-file changes.
- Test execution, completion, and safe result categories.
- Candidate help requests and interviewer turns.
- Workspace reveal, countdown, phase, timer, and submission events.
- Media-health and system-degradation events.

High-frequency signals such as keystrokes and cursor movement are aggregated before durable persistence. Raw code remains in the workspace or versioned code events; summaries do not become the source of truth.

The interviewer snapshot includes phase, candidate name, remaining time, speech recency, speaking state, meaningful workspace activity, active file, progress summary, test history, interviewer recency, intervention budget, and media health. Every derived observation includes its production time and validity window.

## Intervention policy

The default policy is:

- Stay quiet while meaningful code or test-related activity continues.
- Do not interpret silence as uncertainty while media health is degraded.
- Permit a gentle check-in only after both speech and meaningful activity exceed phase-specific inactivity thresholds.
- After a failed test, wait while the candidate is inspecting or editing; prompt only after inactivity or an explicit request.
- After a passing test, allow completion of the current work before requesting explanation, complexity, or edge cases.
- Respect candidate interruptions and explicit help requests.
- Enforce cooldowns and a bounded number of unsolicited interventions.
- Allow deterministic time warnings and safety messages to bypass ordinary conversational cooldowns.

Thresholds and budgets are versioned policy configuration. Prompt wording cannot silently redefine them.

## Structured interviewer turns

Interviewer output separates speech from requested effects:

```typescript
type InterviewerTurn = {
  speech: string | null;
  proposedActions: ProposedInterviewAction[];
};

type ProposedInterviewAction = {
  type:
    | "confirm_candidate_ready"
    | "reveal_workspace"
    | "suggest_test_run"
    | "provide_hint"
    | "ask_complexity"
    | "begin_wrap_up";
  reason: string;
};
```

The supervisor validates phase, permissions, budgets, cooldowns, assistance policy, and idempotency before accepting an action. A proposal is not an event and has no effect until authorization is persisted.

## Failure behavior

- If the Observer Agent is unavailable, the supervisor uses speech, code, test, timer, and media facts directly.
- If any asynchronous specialist is late or unavailable, its failure cannot block the realtime interview.
- If the Interviewer Agent times out, the system waits or uses a short phase-safe fallback; it does not advance phase automatically.
- If voice is unavailable, the same snapshot and policy drive text mode.
- If activity data is stale, the supervisor chooses silence over an unsolicited prompt unless a deterministic warning is due.
- If event delivery reconnects, snapshot reconstruction and idempotent commands prevent duplicate reveals, countdowns, or transitions.

## Consequences

### Positive

- Silent coding is understood as activity rather than missing context.
- Candidate interruptions become less frequent and more predictable.
- Realtime latency is protected from multi-agent fan-out.
- UI and voice behavior share one authoritative lifecycle.
- Conversation remains model-flexible while control remains auditable.
- Observer capability can improve independently without becoming a safety-critical dependency.

### Costs

- The application must maintain an activity projection and policy configuration.
- Editor telemetry requires aggregation and privacy-conscious retention.
- Intervention thresholds require usability testing and calibration.
- Structured turn validation adds contracts and failure paths.
- Observer summaries require freshness handling and additional model cost.
- The shared harness and task router add infrastructure that must be contract-tested independently of interview policy.

## Rejected alternatives

### Let the Interviewer Agent own the interview state

Rejected because model-generated transitions are difficult to reproduce, authorize, and recover after reconnects.

### Use speech context only

Rejected because silence cannot distinguish focused work, confusion, media failure, and inactivity.

### Put multiple agents in the realtime response chain

Rejected because synchronous observer and evaluator calls increase latency, cost, and correlated failure risk.

### Allow direct agent-to-agent delegation

Rejected because direct handoffs obscure authorization, causation, cost, failure recovery, and persisted workflow state. The supervisor can compose the same capabilities through explicit tasks and results.

### Make every logical agent a microservice

Rejected for the initial milestone. The logical boundaries can be hosted in the three runtimes established by ADR-0001 and extracted only when operational evidence justifies it.

## Implementation sequence

1. Define the shared Agent Harness and task-router contracts.
2. Define provider-neutral activity events and the realtime snapshot contract.
3. Build the deterministic activity projection and intervention policy.
4. Change interviewer output to structured speech plus proposed actions.
5. Feed editor, test, timer, UI, speech, and media events into the projection.
6. Add replay, harness contract, and policy tests for silent coding, inactivity, test failure, media degradation, reconnection, duplicate commands, and agent failure.
7. Add the asynchronous Observer Agent behind the bounded harness.
8. Calibrate thresholds, budgets, latency, and interruption rate with recorded prototype sessions.

The first six steps deliver correct agentic behavior without depending on the Observer Agent.

## Implementation status

As of 2026-07-30, the repository implements:

- Provider-neutral candidate speech-start and speech-end events from browser voice activity.
- Active-attempt replay of transcripts, code edits, test runs, interviewer turns, and media health into a typed activity snapshot.
- A deterministic `respond`, `wait`, or `check_in` policy with versioned default thresholds.
- Compact activity context passed to both realtime and text-mode interviewer turns.
- Replay and policy tests covering silent coding, failed-test debugging, inactivity, media degradation, explicit candidate turns, and attempt isolation.
- A visible-workspace activity ticker that requests deterministic policy evaluation every ten seconds.
- Idempotent check-ins persisted to the event timeline and delivered through SSE captions and LiveKit TTS control messages.
- A debounced asynchronous Observer task executed through BullMQ and the shared Agent Harness.
- Evidence-linked Observer results with deterministic validity windows, provider fallback, and fresh-only interviewer context.

Moving activity ticks and Observer delivery into the durable Temporal workflow scheduler, intervention budgets, structured interviewer action proposals, and richer event aggregation remain later implementation steps. Check-in identity is anchored to the latest candidate, workspace, or test activity, so repeated ticks cannot deliver the same unsolicited prompt again until meaningful activity resumes.

## Supersession

This record refines ADR-0001 without replacing its deterministic-supervisor, modular-runtime, or evidence-first decisions. A future decision that places model-backed agents in control of state transitions or adds synchronous multi-agent fan-out to the realtime path must explicitly supersede this record.
