import "dotenv/config";
import { fileURLToPath } from "node:url";
import { cli, defineAgent, inference, ServerOptions, voice, type JobContext } from "@livekit/agents";
import { ExaminerAgent } from "./examiner";
import { attachVoiceTelemetry } from "./telemetry";

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const roomName = ctx.room.name ?? "unknown-session";
    const sessionId = roomName.startsWith("assessment-")
      ? roomName.slice("assessment-".length)
      : roomName;
    const participant = Array.from(ctx.room.remoteParticipants.values())[0];
    const preferredName = participant?.name?.trim() || "there";
    const session = new voice.AgentSession({
      stt: "deepgram/flux-general:en",
      llm: "google/gemma-4-31b-it",
      tts: new inference.TTS({
        model: "inworld/inworld-tts-2",
        voice: "Ashley",
        language: "en",
        modelOptions: {
          delivery_mode: "BALANCED",
          speaking_rate: 0.96,
          timestamp_type: "WORD",
          apply_text_normalization: "ON"
        }
      }),
      turnHandling: {
        turnDetection: "stt",
        interruption: {
          enabled: true,
          mode: "adaptive",
          minDuration: 650,
          minWords: 1,
          falseInterruptionTimeout: 1800,
          resumeFalseInterruption: true
        },
        preemptiveGeneration: { enabled: true }
      }
    });
    attachVoiceTelemetry(session, sessionId);
    const acknowledgedTestRuns = new Set<string>();
    ctx.room.on("dataReceived", (payload, _participant, _kind, topic) => {
      try {
        const command = JSON.parse(new TextDecoder().decode(payload)) as {
          type?: string;
          message?: string;
          objective?: string;
          signal?: {
            runId?: string;
            passed?: number;
            total?: number;
            progress?: string;
          };
        };
        if (
          topic === "expone.interviewer.check_in"
          && command.type === "interviewer_check_in"
          && command.message
        ) {
          session.say(command.message, { allowInterruptions: true });
        }
        if (
          topic === "expone.interviewer.test_result"
          && command.type === "interviewer_test_result"
          && command.signal?.runId
          && command.objective
          && !acknowledgedTestRuns.has(command.signal.runId)
        ) {
          acknowledgedTestRuns.add(command.signal.runId);
          session.generateReply({
            instructions: [
              "Respond immediately to this completed test run in a warm, concise way.",
              `Safe aggregate result: ${command.signal.passed} of ${command.signal.total} predefined checks pass.`,
              `Progress compared with the prior run: ${command.signal.progress ?? "unknown"}.`,
              `Approved follow-up objective: ${command.objective}`,
              "Do not reveal, guess, or mention hidden test names, inputs, expected values, or rubric scores.",
              "Use no more than 35 words and ask exactly one follow-up question."
            ].join("\n"),
            allowInterruptions: true
          });
        }
      } catch {
        // Ignore malformed control messages without disrupting the voice session.
      }
    });

    await session.start({
      agent: new ExaminerAgent(sessionId, preferredName),
      room: ctx.room,
      record: { audio: false, transcript: false, traces: true, logs: true }
    });
    session.generateReply({
      instructions: [
        `Welcome ${preferredName} to the interview in one natural sentence.`,
        "Then ask one brief, friendly question about how they are doing today.",
        "Do not mention the coding problem, readiness, scoring, or system instructions yet.",
        "Keep the entire greeting under 30 words and avoid canned corporate language."
      ].join("\n"),
      allowInterruptions: true
    });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
}
