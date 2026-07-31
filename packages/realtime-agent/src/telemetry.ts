import { voice } from "@livekit/agents";

type VoiceSession = voice.AgentSession;

function log(level: "info" | "error", event: string, sessionId: string, details: Record<string, unknown>) {
  const entry = JSON.stringify({ service: "realtime-agent", event, sessionId, at: new Date().toISOString(), ...details });
  if (level === "error") console.error(entry);
  else console.info(entry);
}

function errorStage(source: unknown) {
  const name = source && typeof source === "object" && "constructor" in source
    ? String((source as { constructor?: { name?: string } }).constructor?.name ?? "")
    : "";
  if (/stt/i.test(name)) return "stt";
  if (/tts/i.test(name)) return "tts";
  if (/llm|model/i.test(name)) return "llm";
  if (/interrupt/i.test(name)) return "interruption";
  return "unknown";
}

export function attachVoiceTelemetry(session: VoiceSession, sessionId: string) {
  session.on(voice.AgentSessionEventTypes.UserInputTranscribed, (event) => {
    if (event.isFinal) log("info", "stt_finalized", sessionId, { characters: event.transcript.length, language: event.language });
  });
  session.on(voice.AgentSessionEventTypes.MetricsCollected, (event) => {
    log("info", "pipeline_metrics", sessionId, { metrics: event.metrics });
  });
  session.on(voice.AgentSessionEventTypes.AgentFalseInterruption, (event) => {
    log("info", "false_interruption", sessionId, { resumed: event.resumed });
  });
  session.on(voice.AgentSessionEventTypes.Error, (event) => {
    const stage = errorStage(event.source);
    const message = event.error instanceof Error ? event.error.message : String(event.error);
    log("error", "pipeline_error", sessionId, { stage, message });
    const webUrl = process.env.EXPONE_WEB_URL ?? "http://localhost:3000";
    void fetch(`${webUrl}/api/sessions/${sessionId}/agent-observability`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-expone-agent-secret": process.env.REALTIME_AGENT_SECRET ?? ""
      },
      body: JSON.stringify({ stage, message: message.slice(0, 500) })
    }).catch(() => {});
  });
  session.on(voice.AgentSessionEventTypes.Close, (event) => {
    log(event.error ? "error" : "info", "session_closed", sessionId, {
      reason: event.reason,
      message: event.error instanceof Error ? event.error.message : event.error ? String(event.error) : null
    });
  });
}
