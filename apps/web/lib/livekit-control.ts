import { DataPacket_Kind, RoomServiceClient } from "livekit-server-sdk";

export const CHECK_IN_TOPIC = "expone.interviewer.check_in";

function serviceClient() {
  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!url || !apiKey || !apiSecret) return null;
  return new RoomServiceClient(url, apiKey, apiSecret);
}

export async function publishInterviewerCheckIn(sessionId: string, checkInId: string, message: string) {
  const client = serviceClient();
  if (!client) return false;
  await client.sendData(
    `assessment-${sessionId}`,
    new TextEncoder().encode(JSON.stringify({ type: "interviewer_check_in", checkInId, message })),
    DataPacket_Kind.RELIABLE,
    { topic: CHECK_IN_TOPIC }
  );
  return true;
}
