import { NextResponse } from "next/server";
import { activityTickOutcome } from "@expone/interview-orchestrator";
import { buildInterviewActivityContext } from "@/features/interview/server/activity";
import { getInterviewSnapshot } from "@/features/interview/server/harness";
import { getSessionView, recordSessionEvent } from "@/lib/data";
import { publishInterviewerCheckIn } from "@/lib/livekit-control";
import { publishLiveUpdate } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const body = await request.json().catch(() => ({})) as { attemptId?: string };
  const lifecycle = await getInterviewSnapshot(sessionId, body.attemptId);
  if (!lifecycle.attemptId || lifecycle.attemptId !== body.attemptId || !lifecycle.workspaceRevealed) {
    return NextResponse.json({ action: "wait", reason: "inactive_attempt" });
  }

  const session = await getSessionView(sessionId);
  const observedAt = new Date().toISOString();
  const activity = buildInterviewActivityContext({
    sessionId,
    attemptId: lifecycle.attemptId,
    events: session.events,
    observedAt,
    trigger: "activity_tick"
  });
  const outcome = activityTickOutcome(activity.snapshot, activity.decision);
  if (!outcome.checkInId || !outcome.message) {
    return NextResponse.json({
      action: outcome.decision.action,
      reason: outcome.decision.reason,
      activitySnapshot: activity.snapshot
    });
  }

  const alreadyRecorded = session.events.some((event) => event.sourceEventId === outcome.checkInId);
  if (alreadyRecorded) {
    return NextResponse.json({ action: "wait", reason: "check_in_already_delivered" });
  }

  try {
    await recordSessionEvent(sessionId, {
      type: "examiner_turn",
      actor: "ai",
      at: observedAt,
      sourceEventId: outcome.checkInId,
      payload: {
        attemptId: lifecycle.attemptId,
        message: outcome.message,
        source: "activity_policy",
        reason: outcome.decision.reason
      }
    });
  } catch {
    return NextResponse.json({ error: "The check-in could not be persisted." }, { status: 503 });
  }

  publishLiveUpdate({
    sessionId,
    type: "examiner_check_in",
    at: observedAt,
    payload: {
      attemptId: lifecycle.attemptId,
      checkInId: outcome.checkInId,
      message: outcome.message
    }
  });
  let voiceDelivered = false;
  try {
    voiceDelivered = await publishInterviewerCheckIn(sessionId, outcome.checkInId, outcome.message);
  } catch {
    // The SSE caption remains available if the voice room cannot receive the command.
  }

  return NextResponse.json({
    action: "check_in",
    reason: outcome.decision.reason,
    checkInId: outcome.checkInId,
    message: outcome.message,
    voiceDelivered,
    activitySnapshot: activity.snapshot
  });
}
