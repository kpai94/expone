import { describe, expect, it, vi } from "vitest";
import { OllamaModelGateway } from "@expone/agent-runtime";
import { z } from "zod";

describe("Ollama model gateway", () => {
  it("requests bounded JSON and parses the response", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toMatchObject({
        model: "qwen-test",
        stream: false,
        format: "json",
        keep_alive: "15m"
      });
      return new Response(JSON.stringify({
        model: "qwen-test",
        message: { content: JSON.stringify({ ready: true }) }
      }), { status: 200 });
    });
    const gateway = new OllamaModelGateway({
      baseUrl: "http://ollama.test/",
      model: "qwen-test",
      fetchImpl: fetchImpl as typeof fetch
    });

    const result = await gateway.generate({
      agentId: "readiness",
      instructions: "Classify readiness.",
      input: { text: "I am ready." },
      outputSchema: z.object({ ready: z.boolean() }),
      modelPolicy: { capability: "economical_structured_output" },
      allowedTools: [],
      callBudget: { maxModelCalls: 1, maxInputTokens: 1_000, maxOutputTokens: 100, maxDurationMs: 2_000 },
      signal: new AbortController().signal
    });

    expect(result).toEqual({
      output: { ready: true },
      provider: "ollama",
      modelId: "qwen-test"
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://ollama.test/api/chat",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("fails clearly when Ollama is unavailable", async () => {
    const gateway = new OllamaModelGateway({
      fetchImpl: vi.fn(async () => new Response("", { status: 503 })) as typeof fetch
    });

    await expect(gateway.generate({
      agentId: "observer",
      instructions: "Observe.",
      input: {},
      outputSchema: z.object({}),
      modelPolicy: { capability: "economical_structured_output" },
      allowedTools: [],
      callBudget: { maxModelCalls: 1, maxInputTokens: 100, maxOutputTokens: 100, maxDurationMs: 1_000 },
      signal: new AbortController().signal
    })).rejects.toThrow("status 503");
  });
});
