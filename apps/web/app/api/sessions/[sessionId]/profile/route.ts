import { NextResponse } from "next/server";
import { z } from "zod";
import { recordSessionEvent, updateSessionCandidateName } from "@/lib/data";

const ProfileSchema = z.object({ preferredName: z.string().trim().min(1).max(80) });

export async function PATCH(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const parsed = ProfileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please enter the name you would like us to use." }, { status: 400 });
  const attemptId = crypto.randomUUID();
  try {
    await updateSessionCandidateName(sessionId, parsed.data.preferredName);
    await recordSessionEvent(sessionId, {
      type: "session_resumed",
      actor: "candidate",
      at: new Date().toISOString(),
      sourceEventId: `interview-attempt:${sessionId}:${attemptId}`,
      payload: { attemptId, preferredName: parsed.data.preferredName, reason: "candidate_began_interview" }
    });
    return NextResponse.json({ preferredName: parsed.data.preferredName, attemptId, saved: true });
  } catch (error) {
    const errorId = crypto.randomUUID();
    console.error("Failed to start interview attempt", { errorId, sessionId, error });
    return NextResponse.json({
      error: "The interview attempt could not be started.",
      errorId
    }, { status: 503 });
  }
}
