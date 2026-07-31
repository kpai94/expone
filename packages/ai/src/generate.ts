import OpenAI from "openai";
import { AssessmentBlueprintSchema, ScorecardSchema, sampleBlueprints, sampleRubric, sampleScorecard, type Role, type Scorecard, type SessionEvent } from "@expone/core";
import {
  deterministicObserverFallback,
  observerInstructions,
  ObserverInputSchema,
  ObserverOutputSchema,
  type ObserverInput
} from "@expone/interview-agents";
import { prompts, responseFormats } from "./contracts";

const model = "gpt-4.1-mini";
const asResponseFormat = <T>(format: T) => format as never;

export type AiProvider = "openai" | "ollama" | "fallback";

export function getAiProvider(): AiProvider {
  const configured = process.env.AI_PROVIDER?.toLowerCase();
  if (configured === "ollama") return "ollama";
  if (configured === "openai") return process.env.OPENAI_API_KEY ? "openai" : "fallback";
  if (configured === "fallback") return "fallback";
  return process.env.OPENAI_API_KEY ? "openai" : "fallback";
}

export function getAiProviderLabel() {
  const provider = getAiProvider();
  if (provider === "openai") return "OpenAI connected";
  if (provider === "ollama") return `Ollama: ${process.env.OLLAMA_MODEL ?? "qwen2.5-coder:7b"}`;
  return "Local fallback mode";
}

function client() {
  if (getAiProvider() !== "openai" || !process.env.OPENAI_API_KEY) return null;
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

export type AssistanceMode = "clarify" | "hint" | "review";

type AssistanceInput = {
  mode: AssistanceMode;
  prompt: string;
  assessment: {
    title: string;
    prompt: string;
    hiddenTestSummary: string;
    testCommand: string;
  };
  activeFile: string;
  code: string;
  testContext?: string;
  hintLevel?: 1 | 2 | 3;
};

function fallbackAssistance(input: AssistanceInput) {
  if (input.mode === "clarify") {
    return "Restate the requirement you are unsure about, choose one explicit assumption, and mention how you will verify it with a small test.";
  }

  if (input.mode === "review") {
    return "Check the empty-array case, distinct negative values, and a duplicate that appears far from its first occurrence. Then run the visible tests.";
  }

  if (input.hintLevel === 3) {
    return "Keep a set of values already visited. For each number, return true if it is already present; otherwise add it and continue. Return false after the loop.";
  }

  if (input.hintLevel === 2) {
    return "Add one visible test for the edge case you are worried about before changing the implementation.";
  }

  return "Consider what data structure can answer whether you have already seen the current number in constant average time.";
}

async function ollamaChat(messages: Array<{ role: "system" | "user"; content: string }>) {
  const baseUrl = process.env.OLLAMA_BASE_URL ?? "http://localhost:11434";
  const modelName = process.env.OLLAMA_MODEL ?? "qwen2.5-coder:7b";
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: modelName,
      messages,
      stream: false,
      options: {
        temperature: 0.2,
        num_ctx: 8192
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Ollama request failed: ${response.status}`);
  }

  const data = await response.json() as { message?: { content?: string } };
  return data.message?.content?.trim() ?? "";
}

export async function generateAiAssistance(input: AssistanceInput) {
  const provider = getAiProvider();
  const openai = client();

  const policy = [
    "You are an assessment pair-programmer.",
    "Do not provide a complete solution or full replacement file.",
    "Help the candidate reason, test, debug, and clarify.",
    "Prefer questions, small hints, and review comments.",
    "Keep the response under 140 words.",
    `Mode: ${input.mode}.`,
    `Hint level: ${input.hintLevel ?? 1}.`
  ].join("\n");
  const userContent = [
    `Assessment: ${input.assessment.title}`,
    `Task: ${input.assessment.prompt}`,
    `Hidden test summary for context only: ${input.assessment.hiddenTestSummary}`,
    `Visible test command: ${input.assessment.testCommand}`,
    `Active file: ${input.activeFile}`,
    `Current code:\n${input.code}`,
    `Recent test context:\n${input.testContext ?? "No test run yet."}`,
    `Candidate request: ${input.prompt}`
  ].join("\n\n");

  if (provider === "ollama") {
    try {
      const output = await ollamaChat([
        { role: "system", content: policy },
        { role: "user", content: userContent }
      ]);
      return output || fallbackAssistance(input);
    } catch {
      return fallbackAssistance(input);
    }
  }

  if (!openai) return fallbackAssistance(input);

  const response = await openai.responses.create({
    model,
    input: [
      { role: "system", content: policy },
      { role: "user", content: userContent }
    ]
  });

  const output = (response as { output_text?: string }).output_text?.trim();
  return output || fallbackAssistance(input);
}

export async function generateObserverOutput(rawInput: ObserverInput) {
  const input = ObserverInputSchema.parse(rawInput);
  const provider = getAiProvider();
  const openai = client();
  const prompt = [
    observerInstructions(input),
    "Return only JSON with summary, approach, currentFocus, milestones, uncertainty, sourceEventIds, observedThrough, and validUntil.",
    `Input events: ${JSON.stringify(input.events)}`,
    `Observed at: ${input.observedAt}`
  ].join("\n\n");
  const normalize = (rawOutput: unknown) => {
    const parsed = ObserverOutputSchema.parse(rawOutput);
    const allowedSourceIds = new Set(input.events.map((event) => event.sourceEventId));
    const sourceEventIds = parsed.sourceEventIds.filter((id) => allowedSourceIds.has(id));
    if (!sourceEventIds.length) throw new Error("Observer output did not cite a supplied source event.");
    return ObserverOutputSchema.parse({
      ...parsed,
      sourceEventIds,
      observedThrough: input.events.at(-1)?.at ?? input.observedAt,
      validUntil: new Date(Date.parse(input.observedAt) + input.validForSeconds * 1000).toISOString()
    });
  };

  try {
    if (provider === "ollama") {
      const output = await ollamaChat([
        { role: "system", content: observerInstructions(input) },
        { role: "user", content: prompt }
      ]);
      return {
        output: normalize(JSON.parse(output)),
        provider: "ollama",
        modelId: process.env.OLLAMA_MODEL ?? "qwen2.5-coder:7b"
      };
    }
    if (openai) {
      const response = await openai.responses.create({
        model,
        input: prompt
      });
      const output = (response as { output_text?: string }).output_text?.trim() ?? "";
      return {
        output: normalize(JSON.parse(output)),
        provider: "openai",
        modelId: model
      };
    }
  } catch {
    // Advisory observation falls back to deterministic facts.
  }
  return {
    output: deterministicObserverFallback(input),
    provider: "deterministic",
    modelId: "observer-fallback-v1"
  };
}

export async function generateAssessmentBlueprint(role: Role) {
  const openai = client();
  if (!openai) return sampleBlueprints.find((blueprint) => blueprint.roleId === role.id) ?? sampleBlueprints[0];

  const response = await openai.responses.parse({
    model,
    input: `${prompts.assessmentBlueprint}\nRole: ${JSON.stringify(role)}`,
    text: { format: asResponseFormat(responseFormats.assessmentBlueprint) }
  });

  return AssessmentBlueprintSchema.parse(response.output_parsed);
}

export async function generateRubric(role: Role) {
  const openai = client();
  if (!openai) return sampleRubric;

  const response = await openai.responses.parse({
    model,
    input: `${prompts.rubric}\nRole: ${JSON.stringify(role)}`,
    text: { format: asResponseFormat(responseFormats.rubric) }
  });

  return response.output_parsed;
}

export async function scoreSession(events: SessionEvent[]): Promise<Scorecard> {
  const openai = client();
  const aiEvents = events.filter((event) => event.payload.aiMode);
  const hints = aiEvents.filter((event) => event.type === "hint");
  const maxHintLevel = hints.reduce((max, event) => Math.max(max, Number(event.payload.hintLevel ?? 0)), 0);
  const modesUsed = Array.from(new Set(aiEvents.map((event) => String(event.payload.aiMode)).filter((mode): mode is "clarify" | "hint" | "review" => mode === "clarify" || mode === "hint" || mode === "review")));
  const testRuns = events.filter((event) => event.type === "test_run");
  const submissions = events.filter((event) => event.type === "submission");
  const passedRuns = testRuns.filter((event) => String(event.payload.status) === "passed");
  const aiJudgment: Scorecard["aiAssistance"]["judgment"] = maxHintLevel >= 3 && passedRuns.length === 0 ? "overreliant" : aiEvents.length > 0 ? "effective" : "independent";
  const fallback: Scorecard = {
    ...sampleScorecard,
    overallScore: Math.min(92, Math.max(58, 68 + passedRuns.length * 7 + submissions.length * 3 - Math.max(0, maxHintLevel - 1) * 4)),
    recommendation: passedRuns.length > 0 || submissions.length > 0 ? "advance" : "hold",
    aiAssistance: {
      prompts: aiEvents.filter((event) => event.actor === "candidate").length,
      hints: hints.length,
      maxHintLevel,
      modesUsed,
      judgment: aiJudgment,
      rationale: aiEvents.length > 0
        ? `Used ${modesUsed.join(", ") || "AI"} support with maximum hint level ${maxHintLevel}. Scoring considers whether the candidate verified suggestions through tests.`
        : "No AI support was used; scoring treats the session as independent work."
    },
    dimensionScores: [
      ...sampleScorecard.dimensionScores,
      {
        name: "AI collaboration",
        score: aiJudgment === "overreliant" ? 58 : aiJudgment === "effective" ? 82 : 76,
        evidenceEventIds: [],
        rationale: aiEvents.length > 0
          ? "Candidate used AI assistance as part of the workflow; review should inspect whether suggestions were verified rather than copied blindly."
          : "Candidate did not use AI assistance."
      }
    ]
  };

  if (!openai) return fallback;

  const response = await openai.responses.parse({
    model,
    input: [
      prompts.scorecard,
      "Include an aiAssistance profile. Evaluate whether AI was used independently, effectively, or overreliantly.",
      "Reward candidates who use AI to clarify, test, and review. Penalize unverified high-depth hints or copying without test evidence.",
      `Events: ${JSON.stringify(events)}`
    ].join("\n"),
    text: { format: asResponseFormat(responseFormats.scorecard) }
  });

  return ScorecardSchema.parse(response.output_parsed);
}
