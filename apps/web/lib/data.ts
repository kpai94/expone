import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateAssessmentBlueprint, generateRubric, scoreSession } from "@expone/ai";
import {
  AssessmentBlueprintSchema,
  InterviewerTestSignalSchema,
  ScorecardSchema,
  SessionEventSchema,
  sampleBlueprints,
  sampleEvents,
  sampleInterviewPlan,
  sampleRoles,
  sampleRubric,
  sampleScorecard,
  type AssessmentBlueprint,
  type Scorecard,
  type SessionEvent
} from "@expone/core";
import { prisma } from "@/lib/db";
import { demoData } from "@/lib/demo-data";

export type SessionView = {
  id: string;
  status: string;
  candidate: {
    name: string;
    email: string;
  };
  assessment: AssessmentBlueprint & {
    id: string;
    rubric: unknown;
    interviewPlan: unknown;
    version: number;
  };
  events: SessionEvent[];
  scorecards: Array<Scorecard & { id: string; version: number; createdAt: string }>;
  latestScorecard: Scorecard;
};

export type DashboardView = {
  roles: Array<{
    id: string;
    title: string;
    level: string;
    competencies: string[];
  }>;
  sessions: Array<{
    id: string;
    status: string;
    candidateName: string;
    roleTitle: string;
    assessmentTitle: string;
    score: number | null;
    recommendation: string;
    signal: string;
    eventsCount: number;
    createdAt: string;
  }>;
  selectedSession: SessionView;
  readyToReview: number;
  overrides: number;
};

function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Revalidation is only available inside a Next request/action context.
  }
}

function toBlueprint(assessment: {
  id: string;
  roleId: string;
  title: string;
  language: string;
  prompt: string;
  starterFiles: unknown;
  testCommand: string;
  hiddenTestSummary: string;
  timeboxMinutes: number;
  rubric: unknown;
  interviewPlan: unknown;
  version: number;
}) {
  const blueprint = AssessmentBlueprintSchema.parse({
    title: assessment.title,
    roleId: assessment.roleId,
    language: assessment.language,
    prompt: assessment.prompt,
    starterFiles: assessment.starterFiles,
    testCommand: assessment.testCommand,
    hiddenTestSummary: assessment.hiddenTestSummary,
    timeboxMinutes: assessment.timeboxMinutes
  });

  return {
    id: assessment.id,
    ...blueprint,
    rubric: assessment.rubric,
    interviewPlan: assessment.interviewPlan ?? sampleInterviewPlan,
    version: assessment.version
  };
}

function toSessionEvent(event: {
  type: string;
  actor: string;
  payload: unknown;
  sourceEventId: string | null;
  sequence: number | null;
  occurredAt: Date | null;
  createdAt: Date;
}) {
  return SessionEventSchema.parse({
    type: event.type,
    actor: event.actor,
    at: (event.occurredAt ?? event.createdAt).toISOString(),
    sourceEventId: event.sourceEventId ?? undefined,
    sequence: event.sequence ?? undefined,
    payload: event.payload
  });
}

function toScorecard(scorecard: { id: string; version: number; payload: unknown; createdAt: Date }) {
  const parsed = ScorecardSchema.safeParse(scorecard.payload);
  const payload = parsed.success ? parsed.data : { ...sampleScorecard, ...(typeof scorecard.payload === "object" && scorecard.payload ? scorecard.payload : {}) };
  return {
    id: scorecard.id,
    version: scorecard.version,
    createdAt: scorecard.createdAt.toISOString(),
    ...ScorecardSchema.parse(payload)
  };
}

function fallbackSession(sessionId = "demo-session"): SessionView {
  return {
    id: sessionId,
    status: demoData.session.status,
    candidate: demoData.session.candidate,
    assessment: { ...demoData.assessments[0], version: 1 },
    events: demoData.session.events,
    scorecards: [{ id: "scorecard-demo", version: 1, createdAt: new Date().toISOString(), ...demoData.session.scorecard }],
    latestScorecard: demoData.session.scorecard
  };
}

function fallbackDashboard(): DashboardView {
  const session = fallbackSession();
  return {
    roles: demoData.roles,
    sessions: [
      {
        id: session.id,
        status: session.status,
        candidateName: session.candidate.name,
        roleTitle: "Frontend Engineer",
        assessmentTitle: session.assessment.title,
        score: session.latestScorecard.overallScore,
        recommendation: session.latestScorecard.recommendation,
        signal: "Strong collaboration",
        eventsCount: session.events.length,
        createdAt: new Date().toISOString()
      }
    ],
    selectedSession: session,
    readyToReview: 1,
    overrides: 0
  };
}

export async function getSessionView(sessionId: string): Promise<SessionView> {
  try {
    const session = await prisma.assessmentSession.findUnique({
      where: { id: sessionId },
      include: {
        candidate: true,
        assessment: true,
        events: { orderBy: { createdAt: "asc" } },
        scorecards: { orderBy: { version: "desc" } }
      }
    });

    if (!session) return fallbackSession(sessionId);

    const scorecards = session.scorecards.map(toScorecard);
    const latestScorecard = scorecards[0] ?? { id: "scorecard-fallback", version: 1, createdAt: new Date().toISOString(), ...sampleScorecard };

    return {
      id: session.id,
      status: session.status,
      candidate: {
        name: session.candidate.name,
        email: session.candidate.email
      },
      assessment: toBlueprint(session.assessment),
      events: session.events.map(toSessionEvent),
      scorecards,
      latestScorecard
    };
  } catch {
    return fallbackSession(sessionId);
  }
}

export async function getAssessmentExecutionConfig(sessionId: string) {
  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    select: {
      assessment: {
        select: {
          language: true,
          starterFiles: true,
          testFiles: true,
          testFeedbackRules: true,
          testCommand: true
        }
      }
    }
  });

  if (!session) throw new Error(`Session not found: ${sessionId}`);

  return {
    language: z.enum(["typescript", "javascript", "python"]).parse(session.assessment.language),
    starterFiles: z.record(z.string()).parse(session.assessment.starterFiles),
    testFiles: z.record(z.string()).parse(session.assessment.testFiles),
    testFeedbackRules: z.array(z.object({
      testName: z.string().min(1),
      category: z.enum(["core_behavior", "edge_case_reasoning", "input_variety", "performance"]),
      suggestedProbeIntentIds: z.array(z.string().min(1))
    })).parse(session.assessment.testFeedbackRules),
    testCommand: session.assessment.testCommand
  };
}

export async function getLatestInterviewerTestSignal(sessionId: string) {
  const event = await prisma.sessionEvent.findFirst({
    where: { sessionId, type: "test_run" },
    orderBy: { createdAt: "desc" },
    select: { payload: true }
  });
  if (!event || typeof event.payload !== "object" || !event.payload) return null;
  const payload = event.payload as Record<string, unknown>;
  const parsed = InterviewerTestSignalSchema.safeParse(payload.testFeedback);
  return parsed.success ? parsed.data : null;
}

export async function getPendingInterviewerTestSignal(sessionId: string) {
  const signal = await getLatestInterviewerTestSignal(sessionId);
  if (!signal) return null;
  const selections = await prisma.sessionEvent.findMany({
    where: { sessionId, type: "probe_selected" },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { payload: true }
  });
  const consumed = selections.some((event) => {
    if (typeof event.payload !== "object" || !event.payload) return false;
    return (event.payload as Record<string, unknown>).testRunId === signal.runId;
  });
  return consumed ? null : signal;
}

export async function updateSessionCandidateName(sessionId: string, name: string) {
  const session = await prisma.assessmentSession.findUnique({ where: { id: sessionId }, select: { candidateId: true } });
  if (!session) throw new Error("Session not found");
  await prisma.candidate.update({ where: { id: session.candidateId }, data: { name } });
  safeRevalidatePath(`/candidate/${sessionId}`);
  safeRevalidatePath(`/interviewer/${sessionId}`);
  safeRevalidatePath("/dashboard");
  return name;
}

export async function getDashboardView(): Promise<DashboardView> {
  try {
    const [roles, sessions] = await Promise.all([
      prisma.role.findMany({ orderBy: { title: "asc" } }),
      prisma.assessmentSession.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          candidate: true,
          assessment: { include: { role: true } },
          events: true,
          scorecards: { orderBy: { version: "desc" } }
        },
        take: 8
      })
    ]);

    if (sessions.length === 0) return fallbackDashboard();

    const selectedSession = await getSessionView(sessions[0].id);
    const sessionRows = sessions.map((session) => {
      const parsed = session.scorecards[0] ? ScorecardSchema.safeParse(session.scorecards[0].payload) : null;
      const latest = parsed?.success ? parsed.data : session.scorecards[0] ? ScorecardSchema.parse({ ...sampleScorecard, ...(typeof session.scorecards[0].payload === "object" && session.scorecards[0].payload ? session.scorecards[0].payload : {}) }) : null;
      return {
        id: session.id,
        status: session.status,
        candidateName: session.candidate.name,
        roleTitle: session.assessment.role.title,
        assessmentTitle: session.assessment.title,
        score: latest?.overallScore ?? null,
        recommendation: latest?.recommendation ?? session.status,
        signal: latest?.dimensionScores[1]?.rationale ?? "Awaiting scorecard",
        eventsCount: session.events.length,
        createdAt: session.createdAt.toISOString()
      };
    });

    const overrides = sessions.reduce((count, session) => {
      const parsed = session.scorecards[0] ? ScorecardSchema.safeParse(session.scorecards[0].payload) : null;
      const latest = parsed?.success ? parsed.data : null;
      return count + (latest?.reviewerOverride ? 1 : 0);
    }, 0);

    return {
      roles: roles.map((role) => ({
        id: role.id,
        title: role.title,
        level: role.level,
        competencies: role.competencies
      })),
      sessions: sessionRows,
      selectedSession,
      readyToReview: sessionRows.filter((session) => session.status === "submitted").length,
      overrides
    };
  } catch {
    return fallbackDashboard();
  }
}

export async function recordSessionEvent(sessionId: string, event: SessionEvent) {
  if (event.sourceEventId) {
    const existing = await prisma.sessionEvent.findUnique({ where: { sourceEventId: event.sourceEventId } });
    if (existing) return existing;
  }
  const created = await prisma.$transaction(async (transaction) => {
    const session = await transaction.assessmentSession.update({
      where: { id: sessionId },
      data: { nextEventSequence: { increment: 1 } },
      select: { nextEventSequence: true }
    });
    return transaction.sessionEvent.create({
      data: {
        sessionId,
        type: event.type,
        actor: event.actor,
        payload: event.payload as Prisma.InputJsonValue,
        sourceEventId: event.sourceEventId,
        sequence: event.sequence ?? session.nextEventSequence - 1,
        occurredAt: new Date(event.at),
        createdAt: new Date(event.at)
      }
    });
  });

  if (event.type === "submission") {
    await prisma.assessmentSession.update({
      where: { id: sessionId },
      data: { status: "submitted", submittedAt: new Date(event.at) }
    });
  }

  safeRevalidatePath("/dashboard");
  safeRevalidatePath(`/candidate/${sessionId}`);
  return created;
}

export async function createGeneratedAssessment() {
  const role = await prisma.role.findFirst({ orderBy: { title: "asc" } });
  const roleInput = role
    ? { id: role.id, title: role.title, level: role.level as "junior" | "mid" | "senior" | "staff", competencies: role.competencies }
    : sampleRoles[0];

  const [blueprint, rubric] = await Promise.all([
    generateAssessmentBlueprint(roleInput),
    generateRubric(roleInput)
  ]);

  const assessment = await prisma.assessment.create({
    data: {
      roleId: blueprint.roleId,
      title: blueprint.title,
      language: blueprint.language,
      prompt: blueprint.prompt,
      starterFiles: blueprint.starterFiles as Prisma.InputJsonValue,
      testFiles: {} as Prisma.InputJsonValue,
      testFeedbackRules: [] as Prisma.InputJsonValue,
      testCommand: blueprint.testCommand,
      hiddenTestSummary: blueprint.hiddenTestSummary,
      timeboxMinutes: blueprint.timeboxMinutes,
      rubric: (rubric ?? sampleRubric) as Prisma.InputJsonValue,
      interviewPlan: sampleInterviewPlan as Prisma.InputJsonValue
    }
  });

  safeRevalidatePath("/dashboard");
  return assessment;
}

export async function createScorecardOverride(sessionId: string, recommendation: "advance" | "hold" | "reject", reason: string) {
  const latest = await prisma.scorecard.findFirst({
    where: { sessionId },
    orderBy: { version: "desc" }
  });
  const payload = latest ? ScorecardSchema.parse(latest.payload) : sampleScorecard;
  const nextPayload: Scorecard = {
    ...payload,
    recommendation,
    reviewerOverride: {
      recommendation,
      reason
    }
  };

  const created = await prisma.scorecard.create({
    data: {
      sessionId,
      version: (latest?.version ?? 0) + 1,
      payload: nextPayload as Prisma.InputJsonValue
    }
  });

  await recordSessionEvent(sessionId, {
    type: "scorecard_generated",
    actor: "reviewer",
    at: new Date().toISOString(),
    payload: { recommendation, reason, scorecardVersion: created.version }
  });

  safeRevalidatePath("/dashboard");
  return created;
}

export async function generateSessionScorecard(sessionId: string) {
  const session = await prisma.assessmentSession.findUnique({
    where: { id: sessionId },
    include: {
      events: { orderBy: { createdAt: "asc" } },
      scorecards: { orderBy: { version: "desc" } }
    }
  });

  if (!session) throw new Error(`Session not found: ${sessionId}`);

  const events = session.events.map(toSessionEvent);
  const scorecard = await scoreSession(events);
  const latest = session.scorecards[0];
  const created = await prisma.scorecard.create({
    data: {
      sessionId,
      version: (latest?.version ?? 0) + 1,
      payload: scorecard as Prisma.InputJsonValue
    }
  });

  await recordSessionEvent(sessionId, {
    type: "review_override",
    actor: "system",
    at: new Date().toISOString(),
    payload: {
      message: `Generated scorecard version ${created.version}`,
      scorecardVersion: created.version,
      aiAssistance: scorecard.aiAssistance,
      policyTags: ["scorecard_generated", "ai_usage_scored"]
    }
  });

  safeRevalidatePath("/dashboard");
  return created;
}

export async function ensureDemoData() {
  const existing = await prisma.assessmentSession.findUnique({ where: { id: "demo-session" } });
  if (existing) return;

  await prisma.tenant.upsert({
    where: { id: "tenant-demo" },
    update: {},
    create: { id: "tenant-demo", name: "Demo Hiring Team" }
  });

  for (const role of sampleRoles) {
    await prisma.role.upsert({
      where: { id: role.id },
      update: { title: role.title, level: role.level, competencies: role.competencies },
      create: { id: role.id, tenantId: "tenant-demo", title: role.title, level: role.level, competencies: role.competencies }
    });
  }

  const candidate = await prisma.candidate.upsert({
    where: { email: "candidate-1@example.com" },
    update: { name: "Maya Chen" },
    create: { name: "Maya Chen", email: "candidate-1@example.com", resume: "Synthetic resume for Maya Chen." }
  });

  const blueprint = sampleBlueprints[0];
  const assessment = await prisma.assessment.upsert({
    where: { id: "assessment-1" },
    update: {},
    create: {
      id: "assessment-1",
      roleId: blueprint.roleId,
      title: blueprint.title,
      language: blueprint.language,
      prompt: blueprint.prompt,
      starterFiles: blueprint.starterFiles as Prisma.InputJsonValue,
      testFiles: blueprint.privateTestFiles as Prisma.InputJsonValue,
      testFeedbackRules: blueprint.privateTestFeedbackRules as Prisma.InputJsonValue,
      testCommand: blueprint.testCommand,
      hiddenTestSummary: blueprint.hiddenTestSummary,
      timeboxMinutes: blueprint.timeboxMinutes,
      rubric: sampleRubric as Prisma.InputJsonValue,
      interviewPlan: sampleInterviewPlan as Prisma.InputJsonValue
    }
  });

  await prisma.assessmentSession.create({
    data: {
      id: "demo-session",
      assessmentId: assessment.id,
      candidateId: candidate.id,
      status: "submitted",
      submittedAt: new Date()
    }
  });

  await prisma.sessionEvent.createMany({
    data: sampleEvents.map((event) => ({
      sessionId: "demo-session",
      type: event.type,
      actor: event.actor,
      payload: event.payload as Prisma.InputJsonValue,
      createdAt: new Date(event.at)
    }))
  });

  await prisma.scorecard.create({
    data: {
      sessionId: "demo-session",
      version: 1,
      payload: sampleScorecard as Prisma.InputJsonValue
    }
  });
}
