import { NextResponse } from "next/server";
import { generateAiAssistance } from "@expone/ai";
import { AiAssistRequestSchema } from "@expone/core";
import { getSessionView, recordSessionEvent } from "@/lib/data";

const modeLabels = {
  clarify: "Clarify",
  hint: "Hint",
  review: "Review"
};

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const payload = AiAssistRequestSchema.parse(await request.json());
  const session = await getSessionView(sessionId);
  const now = new Date().toISOString();
  const hintLevel = payload.mode === "hint" ? payload.hintLevel ?? 1 : undefined;

  await recordSessionEvent(sessionId, {
    type: "chat",
    actor: "candidate",
    at: now,
    payload: {
      message: payload.prompt,
      aiMode: payload.mode,
      hintLevel,
      activeFile: payload.activeFile,
      testContext: payload.testContext,
      policyTags: ["ai_assisted", "logged_for_scoring"]
    }
  });

  const aiResponse = await generateAiAssistance({
    mode: payload.mode,
    prompt: payload.prompt,
    assessment: {
      title: session.assessment.title,
      prompt: session.assessment.prompt,
      hiddenTestSummary: session.assessment.hiddenTestSummary,
      testCommand: session.assessment.testCommand
    },
    activeFile: payload.activeFile,
    code: payload.code,
    testContext: payload.testContext,
    hintLevel
  });

  const event = await recordSessionEvent(sessionId, {
    type: "hint",
    actor: "ai",
    at: new Date().toISOString(),
    payload: {
      message: aiResponse,
      aiMode: payload.mode,
      hintLevel,
      candidatePrompt: payload.prompt,
      aiResponse,
      activeFile: payload.activeFile,
      fileSnapshot: payload.code,
      testContext: payload.testContext,
      policyTags: ["no_complete_solution", "logged_for_scoring", `mode_${payload.mode}`]
    }
  });

  return NextResponse.json({
    id: event.id,
    mode: payload.mode,
    label: modeLabels[payload.mode],
    hintLevel,
    message: aiResponse
  });
}
