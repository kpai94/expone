import { NextResponse } from "next/server";
import { z } from "zod";
import { recordSessionEvent } from "@/lib/data";

const AgentIssueSchema = z.object({
  stage: z.enum(["room", "stt", "llm", "tts", "interruption", "session", "unknown"]),
  message: z.string().min(1).max(500),
  retryable: z.boolean().optional()
});

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const configuredSecret = process.env.REALTIME_AGENT_SECRET;
  if (configuredSecret && request.headers.get("x-expone-agent-secret") !== configuredSecret) {
    return NextResponse.json({ error: "Unauthorized agent telemetry." }, { status: 401 });
  }
  const { sessionId } = await params;
  const parsed = AgentIssueSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid agent telemetry." }, { status: 400 });
  try {
    await recordSessionEvent(sessionId, {
      type: "media_degraded",
      actor: "system",
      at: new Date().toISOString(),
      sourceEventId: crypto.randomUUID(),
      payload: parsed.data
    });
    return NextResponse.json({ captured: true });
  } catch {
    return NextResponse.json({ error: "Telemetry persistence failed." }, { status: 503 });
  }
}
