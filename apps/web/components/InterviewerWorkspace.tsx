"use client";

import { useEffect, useMemo, useState } from "react";
import Editor from "@monaco-editor/react";
import { Activity, CheckCircle2, CircleDot, Clock3, Code2, MessageSquareText, ShieldCheck, UserRound } from "lucide-react";
import type { SessionEvent } from "@expone/core";
import type { SessionView } from "@/lib/data";

function payloadString(event: SessionEvent, ...keys: string[]) {
  for (const key of keys) {
    const value = event.payload[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

function codeSnapshot(session: SessionView) {
  const event = [...session.events].reverse().find((item) => item.type === "code_edit" || item.type === "submission");
  const eventFiles = event?.payload.files;
  if (eventFiles && typeof eventFiles === "object" && !Array.isArray(eventFiles)) {
    const entries = Object.entries(eventFiles).filter((entry): entry is [string, string] => typeof entry[1] === "string");
    if (entries.length) return Object.fromEntries(entries);
  }
  return session.assessment.starterFiles;
}

function eventTime(at: string) {
  return new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

export function InterviewerWorkspace({ initialSession }: { initialSession: SessionView }) {
  const [session, setSession] = useState(initialSession);
  const [connected, setConnected] = useState(true);
  const [activeFile, setActiveFile] = useState(Object.keys(codeSnapshot(initialSession))[0]);

  useEffect(() => {
    const refresh = async () => {
      try {
        const response = await fetch(`/api/sessions/${initialSession.id}/events`, { cache: "no-store" });
        if (!response.ok) throw new Error("refresh failed");
        setSession(await response.json() as SessionView);
        setConnected(true);
      } catch {
        setConnected(false);
      }
    };
    const interval = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(interval);
  }, [initialSession.id]);

  const files = useMemo(() => codeSnapshot(session), [session]);
  const fileNames = Object.keys(files);
  const selectedFile = files[activeFile] === undefined ? fileNames[0] : activeFile;
  const transcript = session.events.filter((event) => event.type === "transcript_final" || event.type === "examiner_turn" || event.type === "chat");
  const tests = session.events.filter((event) => event.type === "test_run");
  const evaluations = session.events.filter((event) => event.type === "evaluation_update" || event.type === "probe_selected");
  const latestTest = tests.at(-1);
  const scorecard = session.latestScorecard;

  return (
    <main className="min-h-[calc(100vh-56px)] bg-[#eef2ed] p-4 text-ink">
      <div className="mx-auto grid max-w-[1800px] gap-4">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#d9ded7] bg-white px-5 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-accent"><Activity size={14} /> Live interviewer view</div>
            <h1 className="mt-1 text-2xl font-semibold">{session.candidate.name} · {session.assessment.title}</h1>
            <p className="mt-1 text-sm text-ink/55">{session.candidate.email} · {session.assessment.language}</p>
          </div>
          <div className="flex items-center gap-4">
            <span className={connected ? "inline-flex items-center gap-2 text-sm font-medium text-emerald-700" : "inline-flex items-center gap-2 text-sm font-medium text-amber-700"}><CircleDot size={15} /> {connected ? "Live updates" : "Reconnecting"}</span>
            <span className="rounded-full bg-[#eef5ef] px-3 py-1.5 text-sm font-semibold capitalize">{session.status}</span>
          </div>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-lg border border-[#d9ded7] bg-white p-4"><UserRound size={17} className="text-accent" /><p className="mt-3 text-xs text-ink/50">Candidate</p><p className="mt-1 font-semibold">{session.candidate.name}</p></article>
          <article className="rounded-lg border border-[#d9ded7] bg-white p-4"><Clock3 size={17} className="text-accent" /><p className="mt-3 text-xs text-ink/50">Timebox</p><p className="mt-1 font-semibold">{session.assessment.timeboxMinutes} minutes</p></article>
          <article className="rounded-lg border border-[#d9ded7] bg-white p-4"><CheckCircle2 size={17} className="text-accent" /><p className="mt-3 text-xs text-ink/50">Latest test</p><p className="mt-1 font-semibold capitalize">{latestTest ? payloadString(latestTest, "status") || "Completed" : "Not run"}</p></article>
          <article className="rounded-lg border border-[#d9ded7] bg-white p-4"><ShieldCheck size={17} className="text-accent" /><p className="mt-3 text-xs text-ink/50">Current score</p><p className="mt-1 font-semibold">{scorecard.overallScore} · {scorecard.recommendation}</p></article>
        </section>

        <section className="grid min-h-[760px] gap-4 xl:grid-cols-[minmax(0,1fr)_430px]">
          <div className="grid min-h-0 grid-rows-[auto_auto_minmax(500px,1fr)] overflow-hidden rounded-lg border border-[#252d29] bg-[#111814] text-white">
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8bdcac]">Question</p>
              <p className="mt-2 text-sm leading-6 text-white/70">{session.assessment.prompt}</p>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <div className="flex gap-1">{fileNames.map((file) => <button key={file} onClick={() => setActiveFile(file)} className={selectedFile === file ? "rounded bg-white/10 px-3 py-2 font-mono text-xs" : "px-3 py-2 font-mono text-xs text-white/40"}>{file}</button>)}</div>
              <span className="flex items-center gap-2 text-xs text-white/35"><Code2 size={13} /> Candidate canvas · read only</span>
            </div>
            <Editor height="100%" path={selectedFile} value={files[selectedFile] ?? ""} language={selectedFile?.endsWith(".py") ? "python" : selectedFile?.endsWith(".json") ? "json" : "javascript"} theme="vs-dark" options={{ readOnly: true, minimap: { enabled: true }, fontSize: 14, lineHeight: 23, padding: { top: 18 }, scrollBeyondLastLine: false }} />
          </div>

          <aside className="grid content-start gap-4">
            <section className="rounded-lg border border-[#d9ded7] bg-white">
              <div className="flex items-center justify-between border-b border-[#e4e8e2] p-4"><h2 className="flex items-center gap-2 font-semibold"><MessageSquareText size={17} className="text-accent" /> Transcript</h2><span className="text-xs text-ink/45">{transcript.length} turns</span></div>
              <div className="max-h-[340px] space-y-4 overflow-y-auto p-4">
                {transcript.length ? transcript.map((event, index) => {
                  const speaker = payloadString(event, "speaker") || (event.actor === "candidate" ? "Candidate" : "Examiner");
                  const text = payloadString(event, "text", "message", "reply");
                  return <article key={`${event.at}-${index}`}><div className="flex items-center justify-between"><p className="text-xs font-semibold capitalize text-accent">{speaker}</p><time className="text-[11px] text-ink/35">{eventTime(event.at)}</time></div><p className="mt-1 text-sm leading-6 text-ink/70">{text || "Turn captured"}</p></article>;
                }) : <p className="py-6 text-center text-sm text-ink/45">Conversation will appear here as it happens.</p>}
              </div>
            </section>

            <section className="rounded-lg border border-[#d9ded7] bg-white p-4">
              <h2 className="font-semibold">Evaluation signals</h2>
              <div className="mt-3 space-y-3">{evaluations.length ? evaluations.slice(-4).reverse().map((event, index) => <article key={`${event.at}-${index}`} className="rounded-md bg-[#f2f6f2] p-3"><p className="text-xs font-semibold uppercase text-ink/45">{event.type.replaceAll("_", " ")}</p><p className="mt-1 text-sm leading-5 text-ink/70">{payloadString(event, "signal", "objective", "probeIntentId") || "Rubric evidence updated"}</p></article>) : <p className="text-sm text-ink/45">No live evaluation signals yet.</p>}</div>
            </section>

            <section className="rounded-lg border border-[#d9ded7] bg-white p-4">
              <h2 className="font-semibold">Scorecard & evidence</h2>
              <div className="mt-3 space-y-3">{scorecard.dimensionScores.map((dimension) => <article key={dimension.name}><div className="flex justify-between text-sm"><span>{dimension.name}</span><strong>{dimension.score}</strong></div><div className="mt-1.5 h-1.5 rounded-full bg-[#e8ede7]"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${dimension.score}%` }} /></div><p className="mt-1.5 text-xs leading-5 text-ink/50">{dimension.rationale}</p></article>)}</div>
            </section>

            <section className="rounded-lg border border-[#d9ded7] bg-white p-4">
              <h2 className="font-semibold">Activity</h2>
              <div className="mt-3 space-y-2">{session.events.slice(-6).reverse().map((event, index) => <div key={`${event.at}-${index}`} className="flex items-center justify-between gap-3 text-xs"><span className="capitalize text-ink/65">{event.type.replaceAll("_", " ")}</span><time className="text-ink/35">{eventTime(event.at)}</time></div>)}</div>
            </section>
          </aside>
        </section>
      </div>
    </main>
  );
}
