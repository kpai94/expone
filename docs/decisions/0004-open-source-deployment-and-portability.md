# ADR-0004: Open-source deployment and managed-service portability

| Field | Value |
| --- | --- |
| Status | Accepted |
| Date | 2026-07-30 |
| Owners | Product and engineering |
| Applies to | Agentic interview platform infrastructure |
| Depends on | [ADR-0001: Agentic interview foundation](0001-agentic-interview-foundation.md) and [ADR-0003: Realtime interviewer orchestration](0003-realtime-interviewer-orchestration.md) |
| Related reference | [Expone agentic interview architecture](../interview-architecture.md) |

## Context

Expone needs production-shaped infrastructure without committing every capability to a managed vendor before usage and reliability requirements are understood. The platform must support local development, controlled self-hosted pilots, and later movement to managed services without rewriting interview policy, agent definitions, evidence contracts, or durable business records.

Open-source software does not remove operational responsibility. Realtime media, durable workflows, model inference, databases, observability, and untrusted code execution have different scaling and security requirements. Docker images provide a consistent packaging format, but Docker Compose alone does not provide production high availability.

## Decision

Adopt an open-source-first deployment with provider-neutral ports at every infrastructure boundary:

- LiveKit Server and LiveKit Agents for realtime media and voice-agent sessions.
- Temporal Server for durable business workflows.
- LangGraph core inside bounded specialist workers when a capability requires a stateful reasoning graph.
- A provider-neutral Agent Harness for agent execution.
- PostgreSQL as the authoritative business and evidence store.
- OpenTelemetry for traces, metrics, and correlation.
- S3-compatible object storage for retained artifacts.
- Containerized model, speech, and code-execution adapters.

Managed services remain supported compositions of the same domain ports. Provider-specific types, credentials, event formats, and lifecycle semantics remain inside adapters.

## Workflow ownership

Each stateful layer has one authority:

| Layer | Authority | Scope |
| --- | --- | --- |
| Realtime media | LiveKit session | Audio, rooms, turn detection, interruption, and participant lifecycle |
| Live interview | Interview Supervisor | Phase, intervention policy, permissions, and authorized UI actions |
| Durable business process | Temporal workflow | Scheduling, expiration, evaluation fan-out, review waiting, and reporting |
| Specialist reasoning | Optional LangGraph graph | One bounded agent capability executed as a workflow activity |
| Business record | Expone PostgreSQL | Interview events, agent tasks and results, evidence, evaluations, and overrides |

Temporal does not own spoken turns. LangGraph does not own the interview lifecycle or durable recruiting workflow. LiveKit does not become the business system of record.

## Portability contracts

Domain modules depend on interfaces such as:

```typescript
interface RealtimeGateway {
  createSession(request: RealtimeSessionRequest): Promise<RealtimeSession>;
  dispatchAgent(request: AgentDispatchRequest): Promise<void>;
  closeSession(sessionId: string): Promise<void>;
}

interface ModelGateway {
  generate<I, O>(request: ModelRequest<I, O>): Promise<ModelResult<O>>;
}

interface WorkflowScheduler {
  schedule(task: AgentTask): Promise<ScheduledAgentTask>;
  cancel(taskId: string): Promise<void>;
}

interface CodeRunner {
  execute(request: CodeExecutionRequest): Promise<CodeExecutionResult>;
}
```

Application code owns the canonical request, result, event, and error contracts. An adapter converts those contracts to a provider SDK and back.

## LangGraph policy

The MIT-licensed LangGraph core library may be embedded in an Expone worker. Expone owns the worker API, authentication, checkpoint adapter, and deployment.

The packaged LangGraph Agent Server or LangSmith deployment platform is not required for the first implementation. Adopting it later requires a separate licensing and state-migration review.

Simple agents use one structured model call. A LangGraph graph is justified only when a specialist needs conditional reasoning stages, checkpoints, tool approval, or resumable internal state.

## Local and production deployment

Local development uses version-pinned Docker Compose profiles:

- `workflow`: Temporal Server, Temporal UI, workflow database, and worker.
- `realtime`: LiveKit Server, TURN configuration, and realtime agent.
- `local-ai`: local model, speech-to-text, and text-to-speech adapters.
- `observability`: OpenTelemetry Collector, metrics, logs, and dashboards.

Production uses the same application images on an orchestrated container platform. Stateful services use dedicated persistent storage, backups, encryption, health checks, and tested restore procedures. Realtime media and untrusted code execution receive isolated scaling and network policies.

## Managed-service migration

Migration follows a composition-root change plus state movement:

- LiveKit rooms drain on the self-hosted cluster while new rooms use LiveKit Cloud.
- Existing Temporal workflows drain on the old namespace while new workflows start in Temporal Cloud unless a separately tested history migration is available.
- Model providers change through `ModelGateway`; every adapter must pass capability-specific quality and schema contract tests.
- LangGraph checkpoints move through `AgentCheckpointStore`; business records remain in Expone PostgreSQL.
- MinIO artifacts copy to managed S3-compatible storage.
- OpenTelemetry exporters switch to the managed observability backend.

Provider substitution does not imply behavioral equivalence. Voice quality, model output, latency, and failure behavior require evaluation before traffic migration.

## Data ownership

Essential business state cannot exist only in LiveKit, Temporal, LangGraph, a model provider, Redis, or an observability backend. Expone PostgreSQL stores the durable audit record and references retained artifacts.

Infrastructure services may store operational state needed to execute work, but replay, evaluation, and human review must remain possible from Expone-owned records.

## Security and operational requirements

Before production hiring use:

- Encrypt traffic and persistent data.
- Use a secret manager rather than environment files in deployed workloads.
- Separate application, workflow, and observability credentials.
- Redact candidate content from third-party telemetry by default.
- Establish retention and deletion policies.
- Threat-model and harden candidate code execution beyond ordinary shared Docker isolation.
- Test backup restoration, workflow recovery, dependency failure, and provider fallback.
- Define service-level objectives and alerting for media, workflow, model, sandbox, and database paths.

## Consequences

### Positive

- Local development can exercise production-shaped boundaries.
- Managed adoption remains an adapter and migration project instead of a domain rewrite.
- Vendor-specific licensing and operations remain replaceable decisions.
- Temporal and LangGraph have distinct, non-overlapping responsibilities.
- The authoritative evidence record remains portable.

### Costs

- Self-hosting creates patching, scaling, backup, security, and on-call responsibilities.
- Provider adapters and contract suites require ongoing maintenance.
- Active workflow and checkpoint migrations still require draining or conversion.
- Local full-stack development may exceed ordinary laptop resources and therefore needs optional profiles.

## Implementation sequence

1. Establish Agent Harness, agent-definition, task-router, and workflow-scheduler contracts.
2. Extract the Interviewer definition without changing LiveKit behavior.
3. Add deterministic activity projection and intervention policy.
4. Add version-pinned Temporal development services and a worker.
5. Add the Observer Agent behind the harness; keep it as one structured call until conditional stages or resumable internal state justify LangGraph core.
6. Add OpenTelemetry correlation and failure/replay tests.
7. Deploy the same images to a staging environment and exercise recovery.

## Supersession

A future decision may select managed implementations or a different open-source component without superseding this record if the domain ports, data authority, and migration requirements remain intact. Moving business authority into a provider-specific runtime must explicitly supersede this decision.
