import { NextResponse } from "next/server";
import { SessionEventSchema } from "@expone/core";
import { getSessionView, recordSessionEvent } from "@/lib/data";
import { scheduleObserverInBackground } from "@/lib/observer-scheduler";

export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return NextResponse.json(await getSessionView(sessionId));
}

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  try {
    const body = await request.text();
    if (!body) return NextResponse.json({ error: "Event body is required." }, { status: 400 });
    const parsed = SessionEventSchema.safeParse(JSON.parse(body));
    if (!parsed.success) return NextResponse.json({ error: "Invalid session event.", issues: parsed.error.issues }, { status: 400 });
    const event = parsed.data;
    const created = await recordSessionEvent(sessionId, event);
    if (event.type === "code_edit") {
      scheduleObserverInBackground(
        sessionId,
        typeof event.payload.attemptId === "string" ? event.payload.attemptId : null
      );
    }

    return NextResponse.json({
      id: created.id,
      sessionId,
      ...event,
      captured: true
    });
  } catch (error) {
    const message = error instanceof SyntaxError ? "Event body must be valid JSON." : "The session event could not be recorded.";
    return NextResponse.json({ error: message }, { status: error instanceof SyntaxError ? 400 : 500 });
  }
}
