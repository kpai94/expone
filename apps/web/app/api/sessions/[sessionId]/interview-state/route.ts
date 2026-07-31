import { NextResponse } from "next/server";
import { getInterviewSnapshot } from "@/features/interview/server/harness";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const attemptId = new URL(request.url).searchParams.get("attemptId");
  return NextResponse.json(await getInterviewSnapshot(sessionId, attemptId));
}
