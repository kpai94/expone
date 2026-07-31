import type { ModelGateway, ModelRequest, ModelResponse } from "./contracts";

type OllamaGatewayOptions = {
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
};

export class OllamaModelGateway implements ModelGateway {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaGatewayOptions = {}) {
    this.baseUrl = (options.baseUrl ?? process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/$/, "");
    this.model = options.model ?? process.env.OLLAMA_MODEL ?? "qwen2.5-coder:7b";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async generate<Input, Output>(request: ModelRequest<Input, Output>): Promise<ModelResponse> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: request.signal,
      body: JSON.stringify({
        model: request.modelPolicy.preferredModel ?? this.model,
        stream: false,
        format: "json",
        keep_alive: "15m",
        messages: [
          {
            role: "system",
            content: `${request.instructions}\nReturn only one JSON object matching the requested output contract.`
          },
          {
            role: "user",
            content: JSON.stringify(request.input)
          }
        ],
        options: {
          temperature: request.modelPolicy.capability === "realtime_conversation" ? 0.35 : 0.1,
          num_predict: request.callBudget.maxOutputTokens,
          num_ctx: Math.min(32_768, Math.max(2_048, request.callBudget.maxInputTokens))
        }
      })
    });
    if (!response.ok) {
      throw new Error(`Ollama request failed with status ${response.status}.`);
    }
    const payload = await response.json() as { message?: { content?: string }; model?: string };
    const content = payload.message?.content?.trim();
    if (!content) throw new Error("Ollama returned an empty structured response.");
    return {
      output: JSON.parse(content),
      provider: "ollama",
      modelId: payload.model ?? this.model
    };
  }
}
