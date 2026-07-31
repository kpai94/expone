import { NextResponse } from "next/server";
import { getSessionView, recordSessionEvent } from "@/lib/data";
import { updateRealtimeState } from "@/lib/realtime";
import { AccessToken } from "livekit-server-sdk";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getSessionView(sessionId);
  const body = await request.json().catch(() => ({})) as { preferredName?: string };
  const preferredName = body.preferredName?.trim().slice(0, 80) || session.candidate.name;
  const roomName = `assessment-${sessionId}`;
  const configured = Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
  let token: string | null = null;
  if (configured) {
    const accessToken = new AccessToken(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!, {
      identity: `candidate-${sessionId}`,
      name: preferredName,
      metadata: JSON.stringify({ sessionId, preferredName }),
      ttl: "10m"
    });
    accessToken.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
    token = await accessToken.toJwt();
  }
  const at = new Date().toISOString();
  updateRealtimeState(sessionId, { phase: "introduction", mediaHealth: configured ? "healthy" : "text_only" });
  try {
    await recordSessionEvent(sessionId, {
      type: "session_started",
      actor: "system",
      at,
      sourceEventId: crypto.randomUUID(),
      payload: { roomName, preferredName, transport: configured ? "livekit" : "fallback", audioRecorded: false }
    });
  } catch {
    // Local fallback mode remains usable while Postgres is unavailable.
  }

  return NextResponse.json({
    transport: configured ? "livekit" : "fallback",
    roomName,
    url: configured ? process.env.LIVEKIT_URL : null,
    token,
    captions: "remote",
    audioRecorded: false,
    message: configured
      ? "Secure realtime room credentials issued."
      : "Voice provider is not configured. The examiner will continue in text mode."
  });
}
