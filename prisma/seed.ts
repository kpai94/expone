import { PrismaClient, type Prisma } from "@prisma/client";
import { sampleBlueprints, sampleEvents, sampleInterviewPlan, sampleRoles, sampleRubric, sampleScorecard } from "@expone/core";

const prisma = new PrismaClient();

async function main() {
  await prisma.scorecard.deleteMany();
  await prisma.sessionEvent.deleteMany();
  await prisma.assessmentSession.deleteMany();
  await prisma.assessment.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.role.deleteMany();
  await prisma.tenant.deleteMany();

  const tenant = await prisma.tenant.upsert({
    where: { id: "tenant-demo" },
    update: {},
    create: { id: "tenant-demo", name: "Demo Hiring Team" }
  });

  for (const role of sampleRoles) {
    await prisma.role.upsert({
      where: { id: role.id },
      update: {
        title: role.title,
        level: role.level,
        competencies: role.competencies
      },
      create: {
        id: role.id,
        tenantId: tenant.id,
        title: role.title,
        level: role.level,
        competencies: role.competencies
      }
    });
  }

  const candidateNames = ["Maya Chen", "Jon Bell", "Priya Shah", "Luis Ortega"];
  for (let index = 0; index < 20; index += 1) {
    await prisma.candidate.upsert({
      where: { email: `candidate-${index + 1}@example.com` },
      update: {},
      create: {
        name: candidateNames[index] ?? `Candidate ${index + 1}`,
        email: `candidate-${index + 1}@example.com`,
        resume: `Synthetic resume for candidate ${index + 1}.`
      }
    });
  }

  const firstCandidate = await prisma.candidate.findUniqueOrThrow({ where: { email: "candidate-1@example.com" } });

  for (const blueprint of sampleBlueprints) {
    const assessmentIndex = sampleBlueprints.indexOf(blueprint) + 1;
    const assessment = await prisma.assessment.create({
      data: {
        id: `assessment-${assessmentIndex}`,
        roleId: blueprint.roleId,
        title: blueprint.title,
        language: blueprint.language,
        prompt: blueprint.prompt,
        starterFiles: blueprint.starterFiles,
        testFiles: blueprint.privateTestFiles,
        testFeedbackRules: blueprint.privateTestFeedbackRules,
        testCommand: blueprint.testCommand,
        hiddenTestSummary: blueprint.hiddenTestSummary,
        timeboxMinutes: blueprint.timeboxMinutes,
        rubric: sampleRubric,
        interviewPlan: sampleInterviewPlan
      }
    });

    const session = await prisma.assessmentSession.create({
      data: {
        id: blueprint.roleId === "frontend-engineer" ? "demo-session" : `demo-session-${assessmentIndex}`,
        assessmentId: assessment.id,
        candidateId: firstCandidate.id,
        status: "submitted",
        submittedAt: new Date()
      }
    });

    await prisma.sessionEvent.createMany({
      data: sampleEvents.map((event) => ({
        sessionId: session.id,
        type: event.type,
        actor: event.actor,
        payload: event.payload as Prisma.InputJsonValue,
        createdAt: new Date(event.at)
      }))
    });

    await prisma.scorecard.create({
      data: {
        sessionId: session.id,
        payload: sampleScorecard
      }
    });
  }
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  });
