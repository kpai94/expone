# ADR-0001: Agentic interview foundation

| Field | Value |
| --- | --- |
| Status | Accepted |
| Date | 2026-07-30 |
| Owners | Product and engineering |
| Applies to | Agentic interview vertical slice |
| Related references | [Expone agentic interview architecture](../interview-architecture.md); [ADR-0003: Realtime interviewer orchestration](0003-realtime-interviewer-orchestration.md); [ADR-0004: Open-source deployment and managed-service portability](0004-open-source-deployment-and-portability.md) |

## Context

Expone is evolving from one realtime examiner plus supporting AI functions into an agentic application. The target system needs specialized agents for interviewing, candidate assistance, evidence extraction, technical evaluation, AI-collaboration evaluation, and final review.

The system must remain:

- Fast enough for natural realtime conversation.
- Economical enough to run one agentic workflow per candidate.
- Auditable enough to support hiring decisions.
- Portable across model and infrastructure providers.
- Simple enough to operate before product scale justifies microservices.
- Evolvable toward the larger recruiting workflow without requiring a rewrite.

This record fixes the initial design patterns and technologies, identifies intentionally deferred capabilities, and defines the seams required to replace them later.

## Decision

Build a modular TypeScript application with a deterministic interview supervisor, bounded specialist agents, an append-only Postgres evidence timeline, and three initial deployment runtimes.

Agents interpret evidence and return typed recommendations. Deterministic application code owns authorization, state transitions, test execution, event persistence, retry policy, score arithmetic, and human-review requirements.

## Selected architecture patterns

### Modular monolith with three runtimes

The code remains in one repository with shared contracts and is deployed as:

1. **Realtime runtime:** LiveKit voice transport and Interviewer Agent.
2. **Application runtime:** Next.js APIs, deterministic supervisor, Candidate Copilot, session tools, and read models.
3. **Background worker:** Evidence, Technical Evaluation, AI-Collaboration Evaluation, and Final Review agents.

Logical agents do not become independent microservices until measured scaling, security, ownership, or isolation requirements justify extraction.

### Deterministic supervisor and bounded specialists

The supervisor selects tasks, inputs, tools, budgets, retries, and authorized commands. Agents cannot:

- Directly mutate session state.
- Select or change their rubric.
- Start unbounded recursive delegation.
- Communicate through private free-form conversations.
- Conceal evidence, disagreement, or fallback behavior.

Agents exchange validated tasks, results, evidence, and evaluation reports.

### Shared agent harness and deterministic orchestration

`AgentRunner` is the domain-facing interface to a shared Agent Harness. The harness executes one bounded agent task and consistently applies:

- Agent, prompt, schema, model-policy, and tool-policy versions.
- Structured input and output validation.
- Capability-based model routing and provider fallback.
- Deadlines, cancellation, retry limits, and token or cost budgets.
- Tool allowlists and authorization context.
- Sensitive-data redaction, traces, metrics, and usage records.
- Persisted results with classified, recoverable failures.

The harness does not understand interview phases and cannot authorize state transitions. The deterministic Interview Supervisor is the orchestrator: it selects the capability, constructs compact context, chooses realtime or asynchronous delivery, consumes persisted results, and authorizes any proposed command.

Agents cannot call or hand off to other agents directly. A specialist returns a typed result; the supervisor may use that result as explicit input to a subsequent task. This preserves causation, budgets, authorization, and replayability while still allowing multi-agent workflows.

BullMQ implements asynchronous task delivery through `WorkflowScheduler`. It does not own workflow truth or policy. Realtime interviewer tasks call the harness through the task router with a strict deadline and cannot synchronously fan out to other model-backed agents.

### Ports and adapters

Domain modules depend on technology-neutral interfaces:

```typescript
interface AgentRunner {
  run<I, O>(
    definition: AgentDefinition<I, O>,
    task: AgentTask<I>
  ): Promise<AgentResult<O>>;
}

interface AgentTaskRouter {
  executeRealtime<I, O>(
    definition: AgentDefinition<I, O>,
    task: AgentTask<I>
  ): Promise<AgentResult<O>>;

  schedule<I>(
    definition: AgentDefinition<I, unknown>,
    task: AgentTask<I>
  ): Promise<ScheduledTask>;
}

interface WorkflowScheduler {
  schedule<I>(task: AgentTask<I>): Promise<ScheduledTask>;
  cancel(taskId: string): Promise<void>;
}

interface CodeRunner {
  execute(request: CodeExecutionRequest): Promise<CodeExecutionResult>;
}
```

Framework-specific types must remain inside adapters. Domain code must not import BullMQ jobs, Prisma models, LiveKit sessions, or provider-specific model response types.

### Explicit state machine

The interview lifecycle is modeled with explicit, authorized transitions:

```text
created
  → introduction
  → awaiting_readiness
  → countdown
  → coding
  → wrap_up
  → submitted
  → evaluating
  → review_ready
  → reviewed
```

Each transition defines its source state, authorized actor, command, persisted event, side effects, idempotency behavior, and recovery behavior.

Realtime context and intervention behavior within this state machine are refined by [ADR-0003](0003-realtime-interviewer-orchestration.md).

### Commands, events, tasks, and results

The design distinguishes:

- **Command:** request for an authorized state change.
- **Event:** immutable statement of completed activity.
- **Agent task:** bounded request for model-backed interpretation.
- **Agent result:** structured and validated interpretation.

All durable messages include:

```typescript
type MessageMetadata = {
  schemaVersion: string;
  sessionId: string;
  attemptId: string;
  correlationId: string;
  causationId: string;
  idempotencyKey: string;
  occurredAt: string;
};
```

### Evidence-first evaluation

Raw events are converted into immutable evidence before scoring. Technical and AI-collaboration evaluators run independently and cite source evidence. Application code validates coverage and calculates rubric weights. The Final Review Agent explains results and disagreement but cannot alter arithmetic.

## Selected technologies

| Concern | Initial selection | Reason |
| --- | --- | --- |
| Language and contracts | TypeScript and Zod | Matches the repository and provides runtime validation |
| Web and application runtime | Next.js | Existing candidate, interviewer, dashboard, and API implementation |
| Realtime voice | LiveKit Agents | Existing integration for rooms, STT, TTS, interruption, and agent sessions |
| Agent execution | Framework-neutral `AgentRunner` with provider adapters | Avoids coupling domain orchestration to one SDK |
| Model access | Capability-based `ModelGateway` | Supports different models by latency, quality, privacy, and cost |
| Durable system of record | Postgres | Existing relational store and appropriate audit source |
| Persistence adapter | Prisma | Existing implementation; contained behind repositories |
| Asynchronous work | BullMQ and Redis | Existing stack and sufficient for the interview vertical slice |
| Message reliability | Transactional outbox | Prevents persisted events from losing their background work |
| Code execution | Docker sandbox adapter | Sufficient for development and initial vertical-slice validation |
| Observability | OpenTelemetry and OTLP | Vendor-neutral traces, metrics, logs, and context propagation |
| Score calculation | Deterministic TypeScript | Reproducible weighted arithmetic independent of model behavior |

## Model and agent framework policy

No single model is used for every capability.

| Capability | Initial routing policy |
| --- | --- |
| Readiness | Rules first; small classifier only when ambiguous |
| Interview conversation | Low-latency conversational model |
| Candidate Copilot | Coding-capable model |
| Evidence extraction | Economical structured-output model |
| Technical evaluation | Strong reasoning model |
| AI-collaboration evaluation | Strong evaluation model |
| Final narrative | Strong model called after completed evaluation |
| Score arithmetic | No model |

The OpenAI Agents SDK or another agent framework may be used inside an adapter when it provides useful tracing, tools, guardrails, or lifecycle support. It does not own the interview state machine or become a required domain dependency.

Prompts, tool policies, rubrics, models, and agent definitions carry independent versions.

## Persistence and messaging

Postgres is the authoritative record for:

- Session events.
- Agent tasks and results.
- Evidence items.
- Evaluation reports.
- Scorecard versions.
- Human overrides.
- Prompt, agent, model, policy, and rubric versions.

When one operation persists state and schedules work, it writes both the domain event and outbox entry in the same Postgres transaction. An outbox dispatcher publishes work to BullMQ. Consumers use stable task IDs and idempotency keys and persist results before acknowledging completion.

Redis and BullMQ are delivery and execution infrastructure, not the source of truth for workflow state or evaluation results.

## Replaceability requirements

Deferring technology is acceptable only when the initial implementation preserves the replacement boundary.

| Initial choice | Possible replacement | Expected effort | Required seam |
| --- | --- | ---: | --- |
| BullMQ | Temporal | Medium | `WorkflowScheduler`, idempotent activities, persisted results, outbox |
| Docker runner | Firecracker, gVisor, or managed runner | Low–medium | Provider-neutral `CodeRunner` contract |
| Model provider | Another hosted or local provider | Low | Capability-based `ModelGateway` |
| Agent framework | OpenAI Agents SDK or another runtime | Low–medium | Provider-neutral `AgentRunner` |
| OpenTelemetry backend | Grafana, Datadog, Honeycomb, or another OTLP backend | Low | OTLP export and standard attributes |
| Modular runtime | Extracted microservices | Medium | Enforced module boundaries and message contracts |
| Redis deployment | Managed Redis-compatible service | Low | Queue and cache adapters |
| LiveKit | Another realtime provider | High | Provider-neutral transcript and media event contracts |
| Prisma | Another persistence implementation | Medium–high | Repository interfaces and domain-owned models |
| Postgres event timeline | Dedicated event store | High | Versioned events and migration tooling |
| Core event semantics | New event model | Very high | Schema versioning, upcasters, and replay tests |

Replaceability means a bounded adapter and data migration project, not a zero-cost swap.

## Future migration playbooks

### BullMQ to Temporal

The migration changes the `WorkflowScheduler` implementation and moves retry, waiting, cancellation, and durable workflow state into Temporal. Agent definitions and activity implementations remain unchanged.

Adopt Temporal when workflows routinely:

- Wait days for candidate or reviewer action.
- Cross several independently deployed services.
- Require durable timers and human approvals.
- Need complex cancellation or compensation.
- Must resume exactly after infrastructure failure.

### Docker to stronger sandbox isolation

The candidate workspace and evaluators consume the stable `CodeExecutionResult`; only the `CodeRunner` adapter changes. Production adoption requires a threat model and a decision among stronger local isolation and a managed execution provider.

### Modular monolith to microservices

Extract one module only when it needs independent scaling, isolation, deployment cadence, or ownership. Replace the in-process adapter with an HTTP or queue adapter that implements the same contract. Do not split services solely because agents have different names.

### Adding Kafka

Kafka may later distribute outbox events at higher scale. It must not replace the Postgres audit record:

```text
Postgres transaction
  ├── domain event
  └── outbox record
          ↓
        Kafka
```

### Changing realtime providers

Transcript, participant, media-health, and turn events remain provider-neutral. A provider change still requires substantial room, browser, audio, interruption, and dispatch integration work and is not considered an inexpensive migration.

## Deferred technologies and capabilities

The following are intentionally excluded from the first agentic interview milestone:

- Temporal.
- Kafka.
- Kubernetes and service mesh.
- One microservice per agent.
- Dedicated event-store or graph database.
- Vector search and retrieval infrastructure.
- Production Firecracker or gVisor deployment.
- Repository ingestion and job-description derivation.
- Resume collection and ranking.
- Scheduling and candidate interview windows.
- Cohort ranking and top-performer reporting.
- ATS marketplace integrations.

Deferral does not authorize implementations to bypass the interfaces required for later adoption.

## Contract and compatibility rules

- Contracts live in a transport-independent package.
- Stored contracts include `schemaVersion`.
- Changes are additive whenever possible.
- Historical schemas remain readable.
- Upcasters convert older events into the current in-memory representation.
- Every event references a session and attempt.
- Evaluation evidence cites immutable source event IDs.
- Queue delivery is at-least-once; handlers are idempotent.
- Agent results record agent, prompt, model, rubric, and policy versions.
- Sensitive candidate content is excluded from third-party traces by default.
- Existing session replays become compatibility fixtures.

## Required contract tests

Each adapter must pass the same behavioral suite:

```typescript
describeCodeRunnerContract(() => new DockerCodeRunner());
describeWorkflowSchedulerContract(() => new BullMqScheduler());
describeModelGatewayContract(() => new OpenAiModelGateway());
describeAgentRunnerContract(() => new StructuredAgentRunner());
```

The suite covers:

- Schema validation.
- Idempotent retries.
- Timeouts and cancellation.
- Stable error classification.
- Correlation metadata.
- Persist-before-acknowledge behavior.
- Provider fallback behavior.
- Sensitive telemetry redaction.

Replay tests must demonstrate that archived sessions still produce readable timelines and compatible evaluation inputs after schema changes.

## Consequences

### Positive

- Realtime conversation avoids synchronous multi-agent fan-out.
- The system remains auditable and replayable.
- Deferred infrastructure has explicit migration seams.
- Model and agent-framework lock-in is limited.
- Logical agent separation does not create premature operational complexity.
- Deterministic scoring and human review reduce model authority.

### Costs

- Interfaces, versions, outbox handling, and contract tests require additional initial work.
- Postgres read models must be maintained as event volume grows.
- Some provider capabilities cannot be exposed directly across domain boundaries.
- LiveKit and core event semantics remain relatively expensive to replace.
- Framework neutrality requires maintaining small provider adapters.

## Implementation gates

Feature implementation begins with these foundations:

1. Versioned command, event, task, result, evidence, and evaluation schemas.
2. Module boundaries and one composition root.
3. Explicit interview state machine.
4. Repository, model, agent, workflow, realtime, telemetry, and sandbox ports.
5. Transactional outbox and idempotent task execution.
6. Contract tests and archived-session replay fixtures.

Agent features should not bypass these gates with direct provider, queue, or database coupling.

## Open decisions

These require separate decision records before production hiring use:

- Production calibration and any revisions to the prototype dimensions and weights in [ADR-0002](0002-evidence-evaluation-policy.md).
- Final evidence-coverage rules and calibrated confidence thresholds beyond the prototype policy in ADR-0002.
- Production model routes, budgets, and fallback providers.
- Production sandbox isolation.
- Data retention, deletion, and regional residency policy.
- Human calibration and adverse-impact review process.
- Deployment provider and operational service-level objectives.

## Supersession

Future ADRs may refine individual technologies without invalidating this foundation. A decision that changes deterministic supervision, Postgres audit authority, evidence-first scoring, or required built-in AI must explicitly supersede this record.
