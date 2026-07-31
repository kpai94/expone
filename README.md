# Expone

TypeScript-first MVP for generated pair-programming assessments with a realtime AI examiner, replayable evidence, and structured scoring.

## Architecture

The [agentic interview architecture](docs/interview-architecture.md) documents the current implementation and target design. [ADR-0001](docs/decisions/0001-agentic-interview-foundation.md) records the implementation foundation, [ADR-0002](docs/decisions/0002-evidence-evaluation-policy.md) defines deterministic evidence-first evaluation, [ADR-0003](docs/decisions/0003-realtime-interviewer-orchestration.md) defines realtime agent coordination, and [ADR-0004](docs/decisions/0004-open-source-deployment-and-portability.md) defines self-hosting and managed-service portability.

## Stack

- Next.js, React, TypeScript, Tailwind
- Prisma and Postgres
- BullMQ and Redis workers
- Docker-backed sandbox runner for code execution
- OpenAI Responses API with Structured Outputs for assessment blueprints, rubrics, and scorecards
- LiveKit WebRTC transport with a browser AudioWorklet fast path for voice activity and barge-in
- A decoupled turn-evaluation contract with bounded, rubric-approved follow-up probes
- Playwright and Vitest for e2e and unit coverage

## Local Setup

1. Install Node.js 22, pnpm, and Docker.
2. Copy `.env.example` to `.env`.
3. Start dependencies with `docker compose up postgres redis sandbox-runner`.
4. Install packages with `pnpm install`.
5. Run `pnpm db:migrate && pnpm db:seed`.
6. Start the app with `pnpm dev`.
7. Start workers in another terminal with `pnpm worker:dev`.

The focused candidate workspace is available at `/candidate/demo-session`; the live interviewer workspace is at `/interviewer/demo-session`; and the hiring dashboard is available at `/dashboard`.

Run `pnpm db:demo:reset` whenever you need a fresh 15-minute Contains Duplicate interview. It resets only `demo-session` and leaves other assessments and candidates untouched.

The demo runs ten predefined server-side Python `unittest` cases without exposing a test-file tab to candidates. If code execution reports that Docker is unavailable, rebuild the runner after starting Docker Desktop:

```bash
docker compose up -d --build sandbox-runner
```

## Local AI With Ollama

Start Ollama only when you want local model-backed AI assistance:

```bash
docker compose --profile ai up -d ollama
docker compose exec ollama ollama pull qwen2.5-coder:7b
```

Then set:

```env
AI_PROVIDER="ollama"
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="qwen2.5-coder:7b"
```

Use `AI_PROVIDER="openai"` with `OPENAI_API_KEY` for OpenAI, or `AI_PROVIDER="fallback"` for deterministic local responses.

## Realtime Examiner

The candidate workspace always supports the stateful typed examiner. To enable hosted voice, configure:

```env
LIVEKIT_URL="wss://your-project.livekit.cloud"
LIVEKIT_API_KEY="..."
LIVEKIT_API_SECRET="..."
```

Candidate audio is processed locally for interruption detection and is not recorded by Expone. Partial captions remain ephemeral; only finalized transcript turns are stored as assessment evidence. When voice, microphone access, or WebRTC is unavailable, the same interview continues in text mode.

The production voice agent is a separate LiveKit room participant. It should forward finalized transcript events to the session event API and consume only approved probe intents from turn evaluation; provisional numeric scores and hidden-test details must never be included in its prompt.

Start the included LiveKit Inference agent in a separate terminal:

```bash
pnpm realtime-agent:dev
```

It uses Deepgram Flux STT, LiveKit-hosted Gemma, and Inworld TTS 2 with balanced delivery through LiveKit Inference, so no separate provider API keys are required. Set the same `REALTIME_AGENT_SECRET` for the web process and agent process.

## Verification

- `pnpm test` validates schemas, scorecard fallback behavior, and the sandbox runner contract.
- `pnpm test:e2e` covers candidate session -> test run -> dashboard replay.

## MVP Scope

On-device speech generation, ATS marketplace apps, custom ML scoring, and broad language support remain deferred. Candidate-device acceleration is intentionally optional so hardware capability cannot affect scoring.
