import { NextResponse } from "next/server";
import { AgentCommandSchema } from "@expone/core";
import { executeAgentCommand } from "@/features/interview/server/harness";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const configuredSecret = process.env.REALTIME_AGENT_SECRET;
  if (configuredSecret && request.headers.get("x-expone-agent-secret") !== configuredSecret) {
    return NextResponse.json({ error: "Unauthorized agent command." }, { status: 401 });
  }
  const { sessionId } = await params;
  const parsed = AgentCommandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid agent command.", issues: parsed.error.issues }, { status: 400 });
  const result = await executeAgentCommand(sessionId, parsed.data);
  return NextResponse.json(result, { status: result.acknowledged ? 200 : 503 });
}
