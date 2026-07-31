"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard, Mic, MicOff, Send, Sparkles } from "lucide-react";
import type { Room as LiveKitRoom } from "livekit-client";

type ConnectionState = "idle" | "connecting" | "listening" | "speaking" | "text_only" | "error";

type Props = {
  sessionId: string;
  attemptId: string | null;
  preferredName: string;
  openingPrompt: string;
  immersive: boolean;
  onQuestionReady: () => void;
  onIntroductionTurn: () => void;
  recoveryAvailable: boolean;
  recoveryPending: boolean;
  recoveryError: string;
  onRecover: () => void;
};

export function RealtimeExaminerPanel({ sessionId, attemptId, preferredName, openingPrompt, immersive, onQuestionReady, onIntroductionTurn, recoveryAvailable, recoveryPending, recoveryError, onRecover }: Props) {
  const [state, setState] = useState<ConnectionState>("idle");
  const [caption, setCaption] = useState(openingPrompt);
  const [typedMessage, setTypedMessage] = useState("");
  const [pending, setPending] = useState(false);
  const cleanupRef = useRef<() => void>(() => {});
  const roomRef = useRef<LiveKitRoom | null>(null);
  const tickPendingRef = useRef(false);

  useEffect(() => () => cleanupRef.current(), []);

  useEffect(() => {
    const source = new EventSource(`/api/sessions/${sessionId}/live`);
    source.addEventListener("session_state", (event) => {
      const update = JSON.parse((event as MessageEvent).data) as { payload?: { phase?: string } };
      if (update.payload?.phase === "question") onQuestionReady();
    });
    source.addEventListener("examiner_check_in", (event) => {
      const update = JSON.parse((event as MessageEvent).data) as { payload?: { message?: string } };
      if (update.payload?.message) setCaption(update.payload.message);
    });
    source.addEventListener("examiner_test_update", (event) => {
      const update = JSON.parse((event as MessageEvent).data) as { payload?: { message?: string } };
      if (update.payload?.message) setCaption(update.payload.message);
    });
    return () => source.close();
  }, [onQuestionReady, sessionId]);

  useEffect(() => {
    if (immersive || !attemptId) return;
    const tick = async () => {
      if (document.visibilityState !== "visible" || tickPendingRef.current) return;
      tickPendingRef.current = true;
      try {
        await fetch(`/api/sessions/${sessionId}/activity/tick`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ attemptId })
        });
      } finally {
        tickPendingRef.current = false;
      }
    };
    const interval = window.setInterval(() => void tick(), 10_000);
    void tick();
    return () => window.clearInterval(interval);
  }, [attemptId, immersive, sessionId]);

  function appendSpeakingEvent(type: "candidate_speech_started" | "candidate_speech_ended") {
    if (!attemptId) return;
    void fetch(`/api/sessions/${sessionId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type,
        actor: "candidate",
        at: new Date().toISOString(),
        sourceEventId: crypto.randomUUID(),
        payload: { attemptId, source: "browser_vad" }
      })
    }).catch(() => {});
  }

  async function startExaminer() {
    if (state !== "idle" && state !== "error") return;
    setState("connecting");
    try {
      const configResponse = await fetch(`/api/sessions/${sessionId}/realtime/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preferredName })
      });
      const config = await configResponse.json() as { transport: "livekit" | "fallback"; url: string | null; token: string | null; message: string };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const context = new AudioContext({ latencyHint: "interactive" });
      await context.audioWorklet.addModule("/edge-vad-processor.js");
      const source = context.createMediaStreamSource(stream);
      const vad = new AudioWorkletNode(context, "expone-vad");
      const silent = context.createGain();
      silent.gain.value = 0;
      source.connect(vad).connect(silent).connect(context.destination);
      vad.port.onmessage = (event) => {
        if (event.data.type === "speech_started") {
          setState("speaking");
          appendSpeakingEvent("candidate_speech_started");
        }
        if (event.data.type === "speech_ended") {
          setState("listening");
          appendSpeakingEvent("candidate_speech_ended");
          onIntroductionTurn();
        }
      };

      if (config.transport === "livekit" && config.url && config.token) {
        const { Room, RoomEvent, Track } = await import("livekit-client");
        const room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;
        room.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) {
            const element = track.attach();
            element.dataset.exponeExaminerAudio = "true";
            document.body.appendChild(element);
          }
        });
        room.on(RoomEvent.TranscriptionReceived, (segments) => {
          const latest = segments.at(-1);
          if (latest?.text) setCaption(latest.text);
        });
        await room.connect(config.url, config.token);
        await room.localParticipant.setMicrophoneEnabled(true);
        setState("listening");
      } else {
        setState("text_only");
        setCaption(config.message);
      }

      cleanupRef.current = () => {
        roomRef.current?.disconnect();
        stream.getTracks().forEach((track) => track.stop());
        void context.close();
      };
    } catch {
      setState("text_only");
      setCaption("Microphone access is unavailable. Continue with the examiner in text mode.");
    }
  }

  function stopExaminer() {
    cleanupRef.current();
    cleanupRef.current = () => {};
    roomRef.current = null;
    setState("idle");
    setCaption("Voice session stopped. Your assessment timeline is preserved.");
  }

  async function sendTypedTurn() {
    const message = typedMessage.trim();
    if (!message || pending) return;
    setPending(true);
    onIntroductionTurn();
    setTypedMessage("");
    try {
      const response = await fetch(`/api/sessions/${sessionId}/examiner/turn`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message })
      });
      const responseText = await response.text();
      let result: { reply?: string; error?: string; questionReady?: boolean } = {};
      try {
        result = responseText ? JSON.parse(responseText) : {};
      } catch {
        result = { error: response.ok ? "The examiner returned an invalid response." : `The examiner request failed (${response.status}).` };
      }
      setCaption(result.reply ?? result.error ?? `The examiner request failed (${response.status}).`);
      if (result.questionReady) onQuestionReady();
      setState("text_only");
    } catch {
      setCaption("The examiner is temporarily unavailable. Your workspace remains active; try again in a moment.");
      setState("text_only");
    } finally {
      setPending(false);
    }
  }

  const statusLabel = state === "speaking" ? "We hear you" : state === "listening" ? "Listening" : state === "text_only" ? "Text conversation" : state === "connecting" ? "Connecting" : "Ready when you are";
  const active = state === "speaking" || state === "listening" || state === "connecting";

  return (
    <aside className={immersive ? "flex min-h-screen min-w-0 flex-col bg-[radial-gradient(circle_at_center,rgba(139,220,172,0.08),transparent_55%),#0d1210] p-6 transition-colors duration-700" : "flex min-h-[420px] min-w-0 flex-col bg-[#101713] p-5 transition-colors duration-700 xl:min-h-0 xl:overflow-y-auto"} aria-label="Realtime examiner">
      <div className={immersive ? "mx-auto flex w-full max-w-2xl items-center justify-between gap-3" : "flex items-center justify-between gap-3"}>
        <div className="flex items-center gap-2 text-sm font-semibold text-white"><Sparkles size={15} className="text-[#8bdcac]" /> Conversation</div>
        {state === "idle" || state === "error" ? (
          <button onClick={startExaminer} className="inline-flex items-center gap-2 rounded-full bg-[#8bdcac] px-3 py-2 text-xs font-semibold text-[#102018]"><Mic size={14} /> Join</button>
        ) : (
          <button onClick={stopExaminer} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/75"><MicOff size={14} /> Leave</button>
        )}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center py-8">
        {immersive ? <p className="mb-8 text-xs font-semibold uppercase tracking-[0.2em] text-[#8bdcac]">A quick conversation before we begin</p> : null}
        <div className={active ? "relative flex h-32 w-32 items-center justify-center rounded-full bg-[#8bdcac]/10 shadow-[0_0_70px_rgba(139,220,172,0.14)]" : "relative flex h-32 w-32 items-center justify-center rounded-full bg-white/[0.04]"}>
          {active ? <span className="absolute inset-0 animate-ping rounded-full border border-[#8bdcac]/20" /> : null}
          <div className="flex h-20 w-20 items-center justify-center gap-1 rounded-full border border-white/10 bg-[#17231d]">
            {[12, 24, 34, 22, 14].map((height, index) => (
              <span key={index} className={active ? "w-1 animate-pulse rounded-full bg-[#8bdcac]" : "w-1 rounded-full bg-white/25"} style={{ height, animationDelay: `${index * 110}ms` }} />
            ))}
          </div>
        </div>
        <p className="mt-5 text-sm font-medium text-white/85">{statusLabel}</p>
        <p className="mt-1 text-xs text-white/35">Audio is used only for this interview</p>
      </div>

      <div aria-live="polite" className={immersive ? "mx-auto w-full max-w-2xl rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-6 text-white/70" : "rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-6 text-white/70"}>
        <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8bdcac]">Latest exchange</span>
        {caption}
      </div>
      <div className={immersive ? "mx-auto mt-3 flex w-full max-w-2xl gap-2" : "mt-3 flex gap-2"}>
        <div className="relative min-w-0 flex-1">
          <Keyboard size={14} className="absolute left-3 top-3 text-white/30" />
          <input value={typedMessage} onChange={(event) => setTypedMessage(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void sendTypedTurn(); }} className="h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] pl-9 pr-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#8bdcac]/50" placeholder="Type instead" />
        </div>
        <button disabled={pending || !typedMessage.trim()} onClick={sendTypedTurn} className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white disabled:opacity-30" aria-label="Submit examiner turn"><Send size={15} /></button>
      </div>
      {immersive && recoveryAvailable ? <button onClick={onRecover} disabled={recoveryPending} className="mx-auto mt-4 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white/75 hover:bg-white/10">{recoveryPending ? "Opening workspace…" : "Start coding"}</button> : null}
      {immersive && recoveryError ? <p className="mx-auto mt-3 text-sm text-amber-200">{recoveryError}</p> : null}
    </aside>
  );
}
