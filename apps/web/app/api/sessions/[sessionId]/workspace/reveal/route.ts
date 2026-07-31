import { NextResponse } from "next/server";
import { executeAgentCommand } from "@/features/interview/server/harness";

export async function POST(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const result = await executeAgentCommand(sessionId, {
    commandId: `candidate-recovery:${crypto.randomUUID()}`,
    type: "reveal_workspace",
    issuedBy: "system",
    payload: { reason: "Candidate used the delayed recovery control" }
  });
  return NextResponse.json(result, { status: result.acknowledged ? 200 : 503 });
}
