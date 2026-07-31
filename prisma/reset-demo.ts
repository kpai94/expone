import { Prisma, PrismaClient } from "@prisma/client";

import {
  sampleBlueprints,
  sampleInterviewPlan,
  sampleRubric
} from "../packages/core/src/fixtures";

const prisma = new PrismaClient();

const DEMO_ASSESSMENT_ID = "assessment-1";
const DEMO_SESSION_ID = "demo-session";
const DEMO_CANDIDATE_EMAIL = "candidate-1@example.com";

async function resetDemo() {
  const blueprint = sampleBlueprints[0];

  if (!blueprint) {
    throw new Error("The demo assessment blueprint is missing.");
  }

  await prisma.$transaction(async (transaction) => {
    const [role, candidate] = await Promise.all([
      transaction.role.findUnique({ where: { id: blueprint.roleId } }),
      transaction.candidate.findUnique({
        where: { email: DEMO_CANDIDATE_EMAIL }
      })
    ]);

    if (!role || !candidate) {
      throw new Error(
        "Demo role or candidate is missing. Run `pnpm db:seed` once, then retry."
      );
    }

    await transaction.assessment.upsert({
      where: { id: DEMO_ASSESSMENT_ID },
      update: {
        roleId: role.id,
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
      },
      create: {
        id: DEMO_ASSESSMENT_ID,
        roleId: role.id,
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

    await transaction.scorecard.deleteMany({
      where: { sessionId: DEMO_SESSION_ID }
    });
    await transaction.sessionEvent.deleteMany({
      where: { sessionId: DEMO_SESSION_ID }
    });

    await transaction.assessmentSession.upsert({
      where: { id: DEMO_SESSION_ID },
      update: {
        assessmentId: DEMO_ASSESSMENT_ID,
        candidateId: candidate.id,
        status: "invited",
        submittedAt: null,
        consentedAt: null,
        startedAt: null,
        roomName: null,
        nextEventSequence: 1
      },
      create: {
        id: DEMO_SESSION_ID,
        assessmentId: DEMO_ASSESSMENT_ID,
        candidateId: candidate.id,
        status: "invited",
        nextEventSequence: 1
      }
    });
  });

  console.log(
    `Reset ${DEMO_SESSION_ID} to a fresh ${blueprint.timeboxMinutes}-minute ${blueprint.title} interview.`
  );
}

resetDemo()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
