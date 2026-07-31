# Expone agentic interview architecture

| Field | Value |
| --- | --- |
| Status | Current-state reference and proposed target |
| Version | 0.10 |
| Last updated | 2026-07-30 |
| Audience | Product and engineering |
| First target milestone | Agentic interview vertical slice |

This is the canonical architecture reference for the Expone interview experience. Every capability is marked **Current**, **Target**, or **Deferred** so planned behavior is not mistaken for implemented behavior.

The selected design patterns, technologies, deferrals, and replacement seams are recorded in [ADR-0001: Agentic interview foundation](decisions/0001-agentic-interview-foundation.md). The deterministic, evidence-first scoring policy is recorded in [ADR-0002: Evidence and evaluation policy](decisions/0002-evidence-evaluation-policy.md). Realtime context, intervention, and agent boundaries are recorded in [ADR-0003: Realtime interviewer orchestration](decisions/0003-realtime-interviewer-orchestration.md). Open-source deployment and managed-service portability are recorded in [ADR-0004: Open-source deployment and managed-service portability](decisions/0004-open-source-deployment-and-portability.md).

## Executive overview

Expone evaluates software engineers in a structured coding interview where use of a built-in AI copilot is part of the assessment. The target system is agentic, but it is not an unrestricted agent swarm:

- Specialized agents interpret conversations, code, tests, and AI interactions.
- A deterministic supervisor owns interview state, permissions, budgets, and transitions.
- Agents exchange structured evidence instead of holding private agent-to-agent conversations.
- Test execution, timers, event persistence, score arithmetic, and authorization remain deterministic.
- A human reviewer can inspect source evidence and override the final recommendation.

The approved target is a **supervisor-plus-specialists** architecture. The first release proves the interview flow from assessment creation through review; repository ingestion, resume ranking, scheduling, and cohort reporting remain outside this milestone.

## Status legend

- **Current:** implemented in the repository.
- **Target:** approved direction, not necessarily implemented.
- **Deferred:** intentionally outside the first agentic interview milestone.

## Current architecture

### What exists

There is currently one autonomous conversational agent: the LiveKit `ExaminerAgent`. It uses speech-to-text, an LLM, and text-to-speech to conduct the interview. Its harness forwards finalized candidate turns to the web application and executes acknowledged workspace commands.

The web supervisor now also projects an authoritative activity snapshot from the active attempt's transcript, speaking-state, code-edit, test, interviewer-turn, and media-health events. A deterministic intervention policy classifies each turn as `respond`, `wait`, or `check_in`; the resulting snapshot and decision are supplied to the examiner as bounded context. This prevents silent but active coding from being treated as conversational inactivity. A browser-driven activity tick runs while the visible workspace is active, and an authorized check-in is persisted before being delivered through SSE and, when configured, the LiveKit examiner's TTS voice.

The asynchronous Observer Agent is implemented as a bounded `observe_interview` task. Transcript, debounced code-edit, and test events are batched through BullMQ; the shared harness executes one structured model call or a deterministic fallback and persists an `agent_result`. Only observations with valid source-event citations and an unexpired validity window enter later interviewer context. Observation failure never changes intervention policy or blocks the live interview.

The shared Agent Harness now has an Ollama structured-output gateway. Ambiguous introduction turns are routed to a bounded Readiness Agent when `AI_PROVIDER=ollama`; explicit readiness and hesitation remain deterministic fast paths. The LiveKit Interviewer generates the opening greeting conversationally instead of playing fixed text. Ollama failures return to deterministic readiness and Observer behavior without authorizing a transition.

Completed test runs now produce an immediate realtime interviewer signal. The web supervisor sends only aggregate pass counts, progress, and an approved follow-up objective through a dedicated LiveKit control topic; the Interviewer generates one concise acknowledgement and question. Run-ID deduplication and a persisted `probe_selected` event prevent a proactively handled result from being repeated on the candidate's next turn, while SSE supplies the equivalent caption in text mode.

Other AI-related capabilities are functions or workers rather than autonomous agents:

| Capability | Current implementation |
| --- | --- |
| Interview readiness | Deterministic phrase matching |
| Turn evaluation | Deterministic keyword coverage and probe selection |
| Candidate assistance | `clarify`, `hint`, and `review` API backed by OpenAI, Ollama, or fallback text |
| Assessment and rubric generation | Structured OpenAI output or fixture fallback |
| Session scoring | Structured OpenAI output or deterministic fallback |
| Report generation | Placeholder BullMQ job |

The primary implementation entry points are:

- [`packages/agent-runtime`](../packages/agent-runtime) for typed agent definitions, registry, execution, validation, and model-provider boundaries.
- [`packages/interview-agents`](../packages/interview-agents) for specialist prompts, schemas, model policies, and optional reasoning graphs.
- [`packages/interview-orchestrator`](../packages/interview-orchestrator) for deterministic task routing and workflow-scheduler boundaries.
- [`packages/realtime-agent`](../packages/realtime-agent) for the voice examiner.
- [`packages/ai`](../packages/ai) for readiness, assistance, evaluation, generation, and scoring.
- [`apps/web/features/interview`](../apps/web/features/interview) for deterministic lifecycle control and candidate presentation.
- [`packages/core/src/schemas.ts`](../packages/core/src/schemas.ts) for shared transport-independent contracts.

### Current interview flow

```mermaid
sequenceDiagram
    participant C as Candidate
    participant E as Examiner agent
    participant W as Web supervisor
    participant DB as Event timeline
    participant UI as Candidate workspace

    C->>E: Introductory answer
    E->>W: Finalized transcript
    W->>DB: Persist transcript_final
    W->>W: Evaluate readiness
    alt Candidate is ready
        W-->>E: reveal_workspace command
        E->>W: Execute command
        W->>DB: Persist workspace_revealed
        W-->>UI: Publish new phase
        UI->>UI: Show 3-2-1 countdown
        E-->>C: Introduce assignment
    else More confirmation required
        W-->>E: Confirmation prompt
        E-->>C: Ask whether they are ready
    end
```

The server persists an idempotent `workspace_revealed` event before the browser opens the workspace. The browser combines live updates with snapshot polling so it can recover from a missed event. Deterministic application code owns the transition; the examiner only requests the typed command.

### Current evaluation scenario

The demo is a 15-minute Python **Contains Duplicate** exercise. The candidate explains an approach, implements `contains_duplicate(nums)`, runs visible tests, discusses complexity and edge cases, and submits.

The stored rubric has a passing score of 72:

| Dimension | Weight | Current signals |
| --- | ---: | --- |
| Correctness | 40% | Visible tests, edge cases, error handling |
| Collaboration | 25% | Clarifying questions, bounded hint use, trade-off explanations |
| Code quality | 25% | Simplicity, typing, maintainable tests |
| Execution discipline | 10% | Running tests, interpreting failures, intentional iteration |

The current live evaluator only checks candidate speech for literal coverage terms such as `approach`, `test`, `edge`, and `tradeoff`. It emits provisional evidence for collaboration and execution and flags answers with no coverage for human review.

The current scorecard also records:

- Candidate AI prompt count.
- Hint count and maximum hint level from zero through three.
- Assistance modes used: `clarify`, `hint`, and `review`.
- A judgment of `independent`, `effective`, or `overreliant`.
- A written AI-assistance rationale.

### Current limitations

- The candidate workspace does not yet expose the implemented AI-assistance API.
- Live evaluation is keyword-based rather than semantic.
- AI usage is classified as effective whenever logged assistance exists, except for an unverified level-three hint.
- The fallback score does not calculate a weighted sum from the stored rubric.
- The appended AI-collaboration score has no defined rubric weight.
- The OpenAI scorer receives event history but not the stored assessment rubric.
- Hidden tests are described but not executed as a separate hidden suite.
- A missing sandbox runner returns a deterministic demo pass.
- Submission does not automatically finalize a scorecard.
- Browser voice activity supplies speaking-state events, but semantic observation quality still requires prototype-session calibration.
- Activity ticks currently originate in the visible candidate browser; moving recurring scheduling to a durable workflow worker remains a production-hardening step.
- Observer work currently uses BullMQ rather than the approved durable Temporal workflow adapter.

These constraints make the current score useful for a prototype demonstration, not a defensible hiring decision.

## Target architecture

### Design principles

1. **Bounded autonomy:** agents interpret and recommend; deterministic code authorizes and mutates state.
2. **Evidence before scores:** every evaluation claim cites immutable source events.
3. **Equal AI access:** every candidate uses the same instrumented built-in copilot.
4. **Small realtime path:** only work required for the next spoken response blocks the conversation.
5. **Asynchronous evaluation:** evidence extraction and scoring run outside the voice response path.
6. **Model routing:** use the smallest model that reliably performs each task and escalate on low confidence.
7. **Human accountability:** hiring recommendations remain reviewable and overridable.

### Architecture at a glance

The Interview Supervisor is the deterministic authority. It consumes candidate and system events, applies lifecycle and intervention policy, routes bounded agent tasks, and authorizes proposed actions. Agents never call one another directly.

```mermaid
flowchart TB
    C([Candidate])

    subgraph UX[Candidate experience]
        V[Microphone and speaker]
        W[Code workspace]
        T[Run tests]
        U[Timer and interview UI]
    end

    C <--> V
    C <--> W
    C --> T
    C --> U

    subgraph RT[Realtime runtime]
        L[LiveKit voice transport]
        I[Interviewer Agent]
    end

    V <--> L
    L <--> I

    subgraph APP[Application runtime]
        API[Interview APIs]
        S[Deterministic Interview Supervisor]
        P[Activity projection]
        IP[Intervention policy]
        R[Agent task router]
        A[Action authorizer]
    end

    W --> API
    T --> API
    U --> API
    L --> API
    API --> S
    S <--> P
    S <--> IP
    S --> R
    I --> A
    A --> S
    S --> I

    subgraph AH[Shared Agent Harness]
        AR[AgentRunner]
        SV[Schema validation]
        MG[Model gateway]
        PT[Permitted tools]
        G[Budgets, timeouts, retries, tracing, and redaction]
    end

    R --> AR
    AR --> SV
    AR --> MG
    AR --> PT
    AR --> G

    subgraph BG[Background worker]
        O[Observer Agent]
        E[Evidence Agent]
        TE[Technical Evaluator]
        AE[AI Collaboration Evaluator]
        F[Final Review Agent]
    end

    R --> Q[(BullMQ and Redis)]
    Q --> AR
    AR --> O
    AR --> E
    AR --> TE
    AR --> AE
    AR --> F

    subgraph INF[Authoritative infrastructure]
        DB[(Postgres event timeline)]
        X[Docker sandbox runner]
    end

    API <--> DB
    S <--> DB
    AR <--> DB
    T --> X
    X --> DB

    O -. Structured result .-> DB
    E -. Evidence items .-> DB
    TE -. Evaluation report .-> DB
    AE -. Evaluation report .-> DB
    F -. Final report .-> DB
```

The control loop is:

```text
event
  → orchestrator decision
  → bounded agent task
  → agent harness execution
  → validated persisted result
  → orchestrator decision
```

### Logical agent topology

```mermaid
flowchart TD
    C[Candidate] --> S[Interview supervisor]
    S --> I[Interviewer agent]
    S --> P[Candidate copilot agent]
    I --> T[(Session event timeline)]
    P --> T
    W[Workspace tools] --> T
    T --> O[Observer agent]
    O --> S
    T --> E[Evidence agent]
    E --> TE[Technical evaluator]
    E --> AE[AI-collaboration evaluator]
    TE --> F[Final review agent]
    AE --> F
    F --> D[Reviewer dashboard]
    D --> H[Human decision]
```

### Agent catalog

| Component | Responsibility | Inputs | Outputs | Constraints |
| --- | --- | --- | --- | --- |
| Interview supervisor | Own phase, policy, probe budgets, transitions, recovery, and agent work dispatch | Session snapshot and typed agent results | Authorized commands and agent tasks | Deterministic; never delegates authorization |
| Interviewer agent | Conduct a natural, structured voice or text interview | Active question, compact snapshot, approved probe objectives | Candidate-facing response and requested command | Cannot score, reveal hidden tests, or provide a solution |
| Candidate copilot agent | Help the candidate clarify, plan, debug, test, and review | Candidate request, selected code, visible test context | Bounded assistance response | Cannot access hidden tests or silently edit code |
| Observer agent | Summarize workspace progress and conversational context for the supervisor | Batched transcripts, code edits, test events, and activity facts | Structured progress observations | Asynchronous; never speaks, scores, or changes phase |
| Evidence agent | Turn raw events into evidence-backed observations | Transcripts, code diffs, test results, copilot interactions | Structured evidence items | Batches events; never assigns final scores |
| Technical evaluator | Evaluate engineering performance | Rubric, assessment, code history, tests, technical evidence | Per-dimension evaluation report | Every claim cites evidence |
| AI-collaboration evaluator | Evaluate how the candidate directs and verifies AI | Prompt-response-edit-test chains and AI rubric | AI-collaboration evaluation report | Scores behavior, not prompt volume |
| Final review agent | Reconcile evaluation reports and explain risks | Deterministic score calculation and evaluator reports | Narrative recommendation and review flags | Cannot alter calculated scores or conceal disagreement |

### Harness, orchestration, and scheduling

Agent execution and interview coordination are separate responsibilities:

```mermaid
flowchart TD
    E[Interview events] --> O[Deterministic interview orchestrator]
    O --> R[Agent task router]
    R --> H[Shared agent harness]
    R --> Q[Workflow scheduler]
    Q --> H
    H --> I[Interviewer definition]
    H --> B[Observer definition]
    H --> V[Evaluator definitions]
    H --> M[Model gateway]
    H --> X[Permitted tool adapters]
    H --> P[(Persisted agent results)]
    P --> O
```

The three control mechanisms are:

| Component | Responsibility | Must not do |
| --- | --- | --- |
| Agent harness | Execute one bounded agent task with model routing, prompt and schema versions, tool permissions, validation, budgets, retries, fallback, tracing, redaction, and result persistence | Choose interview phase, invent workflow, or authorize state changes |
| Interview orchestrator | Decide which capability runs, when it runs, what compact context it receives, and whether a proposed action is authorized | Call provider SDKs directly or delegate authorization to a model |
| Workflow scheduler | Deliver asynchronous Observer and evaluation tasks with retry and idempotency semantics | Become the system of record or determine interview policy |

`AgentRunner` is the domain-facing interface to the shared agent harness. Agent definitions describe one bounded capability; they do not contain durable workflow state.

Agents do not call, hand off to, or recursively delegate to other agents. They return validated results that are persisted and made available to the orchestrator. The orchestrator may then schedule another bounded task using the prior result as explicit, traceable input.

### Agent task lifecycle

```mermaid
sequenceDiagram
    participant O as Interview orchestrator
    participant R as Task router
    participant Q as Workflow scheduler
    participant H as Agent harness
    participant M as Model/tool adapters
    participant P as Postgres

    O->>R: Request bounded capability
    alt Realtime interviewer task
        R->>H: Execute before deadline
    else Asynchronous specialist task
        R->>Q: Schedule idempotent task
        Q->>H: Execute task
    end
    H->>M: Use permitted model and tools
    M-->>H: Provider result
    H->>H: Validate structured output and policy metadata
    H->>P: Persist task result or classified failure
    P-->>O: Result becomes available
    O->>O: Accept context or authorize proposed action
```

Realtime tasks use strict deadlines and do not synchronously fan out to other agents. Asynchronous failures do not block the live interview; the orchestrator continues with deterministic facts and the last valid derived context.

### Deployment topology

Logical agents do not initially become separate microservices.

```mermaid
flowchart LR
    subgraph R[Realtime runtime]
        I[Interviewer agent]
        V[Voice transport]
        H1[Agent harness adapter]
    end

    subgraph A[Application runtime]
        S[Interview supervisor]
        P[Candidate copilot]
        API[Typed tools and APIs]
        TR[Agent task router]
    end

    subgraph B[Background worker]
        H2[Agent harness worker]
        E[Evidence agent]
        TE[Technical evaluator]
        AE[AI evaluator]
        F[Final review agent]
    end

    R <--> A
    TR <--> H1
    TR <--> Q
    Q <--> H2
    A <--> DB[(Postgres event timeline)]
    A <--> Q[(Redis queues)]
    Q <--> B
    B <--> DB
    A <--> X[Sandbox runner]
```

This three-runtime deployment minimizes network hops and operational overhead. A logical agent should be extracted into its own service only when measured scaling, isolation, or ownership requirements justify it.

## Realtime and asynchronous paths

### Realtime critical path

```text
speech or meaningful activity event
  → supervisor updates the authoritative snapshot
  → intervention policy decides speak, wait, or propose an action
  → short interviewer response when needed
  → speech
```

Readiness rules, active-question lookup, and already-available probe objectives may execute synchronously. Evidence extraction, full transcript analysis, and scoring must not block the spoken response. The supervisor supplies the interviewer with a compact snapshot rather than replaying the complete session.

Only the Interviewer Agent is permitted on the model-backed realtime response path. The Observer Agent, Evidence Agent, and evaluators run asynchronously and publish structured results that may inform later turns. The supervisor must remain able to continue with deterministic facts when those results are late or unavailable.

### Unified interview event stream

The supervisor derives context from all relevant candidate activity, not speech alone:

```mermaid
flowchart LR
    M[Microphone and transcript] --> T[(Session event timeline)]
    C[Code edits and cursor activity] --> T
    X[Test runs and results] --> T
    U[Timer and UI lifecycle] --> T
    V[Voice and media health] --> T
    T --> S[Deterministic supervisor]
    T --> O[Asynchronous observer]
    O --> S
    S --> I[Interviewer agent]
    I --> A[Speech plus proposed actions]
    A --> S
    S --> UI[Authorized UI command]
```

Events include stable session and attempt identifiers, timestamps, correlation metadata, and idempotency keys. High-frequency editor activity may be aggregated into meaningful events before persistence. Source code remains authoritative; observer summaries are derived context and cannot replace code or test facts.

### Activity-aware intervention policy

Silence is not itself evidence that the candidate is stuck. The supervisor combines speech recency, meaningful editor activity, test activity, phase, media health, and the time since the interviewer last spoke.

| Candidate speech | Workspace activity | Typical supervisor decision |
| --- | --- | --- |
| Silent | Meaningful edits continue | Wait and preserve focus |
| Silent | No activity beyond the phase threshold | Permit a gentle check-in |
| Speaking | Editing continues | Listen and avoid interruption |
| Test failed | Candidate is inspecting or editing | Wait for diagnosis |
| Test failed | Candidate is inactive and silent | Ask what they observed |
| Test passed | Candidate is still working | Wait, then request explanation at an appropriate boundary |
| Any | Media health is degraded | Avoid interpreting silence as candidate behavior |

Thresholds are versioned policy, not prompt text. The supervisor enforces minimum quiet periods, maximum unsolicited interventions, probe budgets, and phase-specific cooldowns. Candidate requests and time-critical warnings may override normal cooldowns.

#### Example: candidate codes silently

```mermaid
sequenceDiagram
    actor C as Candidate
    participant UI as Code workspace
    participant S as Interview Supervisor
    participant P as Intervention policy
    participant Q as Workflow scheduler
    participant O as Observer Agent
    participant I as Interviewer Agent

    C->>UI: Begin coding without speaking
    UI->>S: Meaningful code-edit events
    S->>S: Update activity projection
    S->>P: Evaluate current context
    P-->>S: Wait because candidate is active

    Note over S,I: Interviewer remains quiet

    S->>Q: Schedule progress observation
    Q->>O: Code, transcript, and test-event batch
    O-->>S: Implementing a set-based approach

    C->>UI: Stop editing
    UI->>S: Activity becomes inactive
    S->>P: Evaluate after inactivity threshold
    P-->>S: Permit contextual check-in
    S->>I: Compact interview snapshot
    I-->>S: Speech plus proposed action
    S->>S: Validate proposed action
    I-->>C: Ask a context-aware verification question
```

The Observer result improves the wording of the eventual check-in, but it does not decide whether the interviewer may speak. If the Observer is late or unavailable, deterministic activity facts still allow the supervisor to wait or intervene correctly.

### Interviewer output and authorization

The Interviewer Agent returns candidate-facing language separately from proposed actions:

```typescript
type InterviewerTurn = {
  speech: string | null;
  proposedActions: Array<{
    type:
      | "confirm_candidate_ready"
      | "reveal_workspace"
      | "suggest_test_run"
      | "provide_hint"
      | "ask_complexity"
      | "begin_wrap_up";
    reason: string;
  }>;
};
```

The supervisor validates every proposed action against the current phase, policy, budgets, and idempotency state. Rejected actions do not mutate the session. Critical transitions—including countdown, workspace reveal, submission, and completion—remain deterministic even when the interviewer proposes them.

### Evidence and scoring path

```mermaid
sequenceDiagram
    participant T as Event timeline
    participant E as Evidence agent
    participant Q as Evaluation queue
    participant TE as Technical evaluator
    participant AE as AI evaluator
    participant C as Score calculator
    participant F as Final review agent
    participant H as Human reviewer

    T-->>E: Meaningful event batch
    E->>T: Evidence items
    T-->>Q: Submission freezes attempt
    par Technical evaluation
        Q->>TE: Rubric, assessment, evidence
        TE-->>C: Dimension recommendations
    and AI collaboration evaluation
        Q->>AE: AI interaction chains, rubric
        AE-->>C: AI dimension recommendations
    end
    C->>C: Validate and calculate weighted score
    C->>F: Score plus reports and disagreements
    F->>T: Narrative, risks, review flags
    T-->>H: Evidence-linked scorecard
```

## Target contracts

The current schemas remain the source of truth until these contracts are implemented. Target contracts will be versioned, validated at every boundary, and include stable IDs.

### Agent task

Defines the requested capability, session and attempt IDs, rubric version, compact context reference, deadline, call budget, and permitted tools.

### Agent result

Returns task status, structured output, model and prompt versions, latency and usage metadata, confidence, and recoverable error information.

### Supervisor command

Requests a bounded state change such as revealing the workspace or advancing a phase. Commands require an idempotency key and deterministic authorization before execution.

### Evidence item

```typescript
type EvidenceItem = {
  id: string;
  sessionId: string;
  attemptId: string;
  competencyId: string;
  observation: string;
  sourceEventIds: string[];
  confidence: number;
  evaluatorVersion: string;
  requiresHumanReview: boolean;
};
```

### Evaluation report

Contains dimension recommendations, evidence IDs, confidence, risks, disagreements, and human-review reasons. It cannot directly mutate the final score.

### Session snapshot

Provides a compact, versioned view of phase, active question, remaining budgets, workspace state, recent evidence coverage, media health, and activity recency. Agents receive only the fields required for their role.

The realtime interviewer projection includes:

```typescript
type RealtimeInterviewerSnapshot = {
  schemaVersion: string;
  phase: InterviewPhase;
  candidateName: string | null;
  secondsRemaining: number;
  speech: {
    lastCandidateTurn: string | null;
    secondsSinceCandidateSpeech: number | null;
    candidateIsSpeaking: boolean;
  };
  workspace: {
    revealed: boolean;
    hasMeaningfulCode: boolean;
    secondsSinceMeaningfulActivity: number | null;
    activeFile: string | null;
    progressSummary: string | null;
  };
  tests: {
    runCount: number;
    latestStatus: "passed" | "failed" | "timeout" | null;
  };
  conversation: {
    secondsSinceInterviewerSpeech: number | null;
    unsolicitedInterventionsRemaining: number;
  };
  mediaHealth: "healthy" | "degraded" | "unavailable";
};
```

Deterministic fields take precedence over observer summaries. Stale derived summaries carry an observation timestamp and are omitted after their validity window.

## Target evaluation model

Technical performance continues to cover correctness, engineering reasoning, code quality, testing, debugging, and execution discipline. Exact weights must be versioned with each assessment and calculated deterministically.

AI collaboration evaluates observable behavior:

- Frames goals and supplies relevant context.
- Decomposes work into useful requests.
- Chooses an appropriate assistance mode and depth.
- Verifies suggestions with reasoning, code inspection, or tests.
- Detects and corrects weak or incorrect output.
- Iterates intentionally based on results.
- Maintains ownership of the final implementation and explanation.

Prompt count is telemetry, not a quality score. AI non-use is not a valid target path because the built-in copilot is required for the agentic interview milestone. Evaluators must cite complete interaction chains—candidate prompt, AI response, resulting edit or decision, and verification—rather than isolated messages.

Score calculation will:

1. Validate that required dimensions have sufficient evidence.
2. Combine versioned rubric weights deterministically.
3. Preserve evaluator confidence and disagreement separately from the numeric score.
4. Require human review for missing evidence, evaluator conflict, policy violations, or low confidence.
5. Allow a reviewer override only with a recorded reason and a new scorecard version.

## Efficiency, reliability, and observability

- Route readiness and simple classifications through rules first, then a small model only when ambiguous.
- Use a fast conversational model for the interviewer and stronger models only for final evaluations.
- Batch code edits and nearby events before evidence extraction.
- Cache stable assessment, rubric, and prompt context.
- Deduplicate evidence that cites the same behavior.
- Enforce per-agent call, token, latency, and probe budgets.
- Run technical and AI-collaboration evaluation in parallel after submission.
- Retry only idempotent tasks and route exhausted failures to a dead-letter queue.
- Preserve the candidate experience when an evaluator is unavailable; evaluation can catch up asynchronously.
- Fall back from voice to text without changing assessment policy.
- Trace every task with session, attempt, task, prompt, model, and rubric versions.
- Monitor latency, model usage, cost, fallback rate, evidence coverage, agent disagreement, human overrides, and failure rate.

## Migration roadmap

1. **Realtime context and supervisor:** add the unified activity projection, intervention policy, structured interviewer turns, and versioned task, result, evidence, and evaluation contracts while retaining the deterministic lifecycle.
2. **Instrumented candidate copilot:** expose required AI assistance in the workspace and record prompt-response-edit-test chains.
3. **Evidence pipeline:** add asynchronous, idempotent evidence extraction with batching and source-event citations.
4. **Specialized evaluators:** separate technical and AI-collaboration reports and calculate rubric weights deterministically.
5. **Final review:** reconcile reports, surface disagreement, automate scoring after submission, and preserve human override.
6. **Operational hardening:** add model routing, budgets, tracing, failure queues, evaluation calibration, and load testing.

Each milestone must preserve replay compatibility for existing session events or provide an explicit versioned adapter.

## Decision log

| Decision | Status |
| --- | --- |
| Adopt ADR-0001 as the implementation foundation | Approved |
| Use the prototype evidence and evaluation policy in ADR-0002 | Approved; calibration required |
| Use the realtime orchestration and intervention policy in ADR-0003 | Approved |
| Use the open-source deployment and portability policy in ADR-0004 | Approved |
| Use a supervisor-plus-specialists topology | Approved |
| Separate shared agent execution from deterministic interview orchestration | Approved |
| Prohibit direct and recursive agent-to-agent delegation | Approved |
| Require the built-in candidate copilot | Approved |
| Build the interview vertical slice first | Approved |
| Keep deterministic state transitions and score arithmetic | Approved |
| Start with three deployment runtimes, not one service per agent | Approved |
| Define final technical and AI-collaboration rubric weights | Open |
| Select production model routes and escalation thresholds | Open |
| Establish calibration and adverse-impact review procedure | Open |

## Deferred capabilities

- Repository ingestion and job-description derivation.
- Resume collection and ranking.
- Interview scheduling and candidate invitation windows.
- Cohort ranking and top-performer reports.
- ATS marketplace integrations.

These may reuse the agent runtime later, but they must not expand the first interview milestone.

## Glossary

- **Agent:** A model-backed component with a bounded role, tools, inputs, and structured output.
- **Supervisor:** Deterministic control plane that owns state and authorizes commands.
- **Tool:** Deterministic capability exposed to an agent, such as test execution or event lookup.
- **Worker:** A process that executes queued tasks; a worker may host several logical agents.
- **Event:** Immutable record of candidate, agent, system, or reviewer activity.
- **Evidence:** Evaluator observation linked to one or more source events.
- **Evaluation:** Evidence-backed recommendation for one or more rubric dimensions.
- **Scorecard:** Versioned aggregate of calculated scores, narrative findings, risks, and reviewer decisions.

## Maintenance

Changes to agent responsibilities, event or command contracts, rubric policy, deployment boundaries, or failure behavior must update this document in the same pull request. Increment the document version for material changes and add the decision to the log.
