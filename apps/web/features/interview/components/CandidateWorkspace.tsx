"use client";

import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { CheckCircle2, Clock3, FileCode2, Play, Sparkles, Upload } from "lucide-react";
import type { AssessmentBlueprint, SessionEvent } from "@expone/core";
import { RealtimeExaminerPanel } from "@/features/interview/components/RealtimeExaminerPanel";
import { useInterviewLifecycle } from "@/features/interview/client/useInterviewLifecycle";

type Props = {
  sessionId: string;
  assessment: AssessmentBlueprint;
  candidateName: string;
};

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function CandidateWorkspace({ sessionId, assessment, candidateName }: Props) {
  const fileNames = Object.keys(assessment.starterFiles);
  const firstFile = fileNames.find((file) => file.endsWith(".py") || file.endsWith(".js") || file.endsWith(".ts")) ?? fileNames[0];
  const [activeFile, setActiveFile] = useState(firstFile);
  const [files, setFiles] = useState(assessment.starterFiles);
  const [remainingSeconds, setRemainingSeconds] = useState(assessment.timeboxMinutes * 60);
  const [preferredName, setPreferredName] = useState(candidateName.startsWith("Candidate ") ? "" : candidateName);
  const [joined, setJoined] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [introductionTurnCompleted, setIntroductionTurnCompleted] = useState(false);
  const { workspaceRevealed: revealAcknowledged, reveal: revealQuestion, recoveryAvailable, recoveryPending, recoveryError, recover } = useInterviewLifecycle(sessionId, attemptId, joined && introductionTurnCompleted);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [joining, setJoining] = useState(false);
  const [nameError, setNameError] = useState("");
  const [runState, setRunState] = useState<"idle" | "running" | "passed" | "failed" | "submitted">("idle");
  const [runSummary, setRunSummary] = useState("Your work is saved to the assessment timeline.");
  const initialSnapshot = useRef(true);

  useEffect(() => {
    if (!workspaceOpen) return;
    const timer = window.setInterval(() => setRemainingSeconds((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [workspaceOpen]);

  useEffect(() => {
    if (!joined || !revealAcknowledged || workspaceOpen) return;
    setCountdown(3);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const next = 3 - Math.floor((Date.now() - startedAt) / 1000);
      if (next <= 0) {
        window.clearInterval(timer);
        setCountdown(null);
        setWorkspaceOpen(true);
      } else {
        setCountdown(next);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [joined, revealAcknowledged, workspaceOpen]);

  useEffect(() => {
    if (initialSnapshot.current) {
      initialSnapshot.current = false;
      return;
    }
    const timeout = window.setTimeout(() => {
      void fetch(`/api/sessions/${sessionId}/events`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "code_edit",
          actor: "candidate",
          at: new Date().toISOString(),
          sourceEventId: crypto.randomUUID(),
          payload: { attemptId, file: activeFile, code: files[activeFile], files }
        })
      });
    }, 1200);
    return () => window.clearTimeout(timeout);
  }, [activeFile, attemptId, files, sessionId]);

  async function appendEvent(type: SessionEvent["type"], actor: SessionEvent["actor"], payload: Record<string, unknown>) {
    await fetch(`/api/sessions/${sessionId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, actor, at: new Date().toISOString(), sourceEventId: crypto.randomUUID(), payload })
    });
  }

  async function runTests() {
    setRunState("running");
    setRunSummary("Running visible tests…");
    try {
      const response = await fetch(`/api/sessions/${sessionId}/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ files })
      });
      const result = await response.json() as {
        status?: string;
        stdout?: string;
        stderr?: string;
        durationMs?: number;
        error?: string;
        note?: string;
      };
      if (!response.ok) {
        throw new Error(
          [result.error, result.note].filter(Boolean).join(" ")
          || `Test execution failed (${response.status}).`
        );
      }
      const passed = result.status === "passed";
      setRunState(passed ? "passed" : "failed");
      setRunSummary((result.stderr || result.stdout || `${result.status ?? "unknown"} in ${result.durationMs ?? 0}ms`).trim());
    } catch (error) {
      setRunState("failed");
      setRunSummary(
        error instanceof Error
          ? `${error.message} Your code is still saved.`
          : "The test runner is unavailable. Your code is still saved."
      );
    }
  }

  async function submit() {
    await appendEvent("submission", "candidate", { file: activeFile, code: files[activeFile], files });
    setRunState("submitted");
    setRunSummary("Submission captured. You may remain connected while the examiner wraps up.");
  }

  async function beginInterview(event: React.FormEvent) {
    event.preventDefault();
    const name = preferredName.trim();
    if (!name) {
      setNameError("Please tell us what you would like the interviewer to call you.");
      return;
    }
    setJoining(true);
    setNameError("");
    try {
      const response = await fetch(`/api/sessions/${sessionId}/profile`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preferredName: name })
      });
      const result = await response.json() as { attemptId?: string; error?: string };
      if (!response.ok || !result.attemptId) throw new Error(result.error ?? "Unable to begin interview.");
      setAttemptId(result.attemptId);
      setPreferredName(name);
      setJoined(true);
    } catch (error) {
      setNameError(error instanceof Error ? error.message : "Unable to begin interview.");
    } finally {
      setJoining(false);
    }
  }

  if (!joined) {
    return (
      <main data-candidate-workspace className="flex min-h-screen items-center justify-center bg-[#0d1210] px-5 text-white">
        <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#121a16] p-7 shadow-2xl shadow-black/30 sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8bdcac]/10 text-[#8bdcac]"><Sparkles size={21} /></div>
          <p className="mt-7 text-xs font-semibold uppercase tracking-[0.18em] text-[#8bdcac]">Before you begin</p>
          <h1 className="mt-2 text-3xl font-semibold">Welcome to your interview</h1>
          <p className="mt-3 text-sm leading-6 text-white/55">The examiner would like to greet you properly. Your timer won’t start until you enter the workspace.</p>
          <form onSubmit={beginInterview} className="mt-8">
            <label htmlFor="preferred-name" className="text-sm font-medium text-white/80">What should the interviewer call you?</label>
            <input id="preferred-name" autoFocus autoComplete="name" value={preferredName} onChange={(event) => setPreferredName(event.target.value)} placeholder="Your preferred name" className="mt-2 h-12 w-full rounded-lg border border-white/15 bg-white/[0.05] px-4 text-white outline-none placeholder:text-white/25 focus:border-[#8bdcac]" />
            {nameError ? <p className="mt-2 text-sm text-amber-200">{nameError}</p> : null}
            <div className="mt-7 flex items-center justify-between gap-4">
              <p className="text-xs text-white/35">{assessment.timeboxMinutes} minutes · {assessment.language}</p>
              <button disabled={joining} className="rounded-lg bg-[#8bdcac] px-5 py-3 text-sm font-semibold text-[#102018]">{joining ? "Preparing…" : "Begin interview"}</button>
            </div>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main data-candidate-workspace className="relative flex min-h-screen flex-col overflow-hidden bg-[#0d1210] text-white xl:h-screen">
      <header className={workspaceOpen ? "flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#111814] px-5 py-3" : "hidden"}>
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#b9f5d0]/10 text-[#b9f5d0]"><FileCode2 size={18} /></div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">{assessment.title}</h1>
            <p className="text-xs text-white/45">{assessment.language} assessment</p>
          </div>
        </div>
        <div className={remainingSeconds < 300 ? "flex items-center gap-2 rounded-full bg-amber-300/10 px-4 py-2 font-mono text-sm text-amber-200" : "flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 font-mono text-sm text-white/75"}>
          <Clock3 size={15} /> {formatTime(remainingSeconds)}
        </div>
      </header>

      <section className={workspaceOpen ? "border-b border-white/10 bg-[#151d19] px-5 py-4" : "hidden"}>
        <div className="mx-auto max-w-[1500px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8bdcac]">Question</p>
          <p className="mt-2 max-w-5xl text-sm leading-6 text-white/78">{assessment.prompt}</p>
        </div>
      </section>

      <div className={workspaceOpen ? "grid min-h-0 flex-1 grid-cols-1 transition-[grid-template-columns] duration-700 ease-out xl:grid-cols-[minmax(0,1fr)_350px]" : "grid min-h-0 flex-1 grid-cols-[0_minmax(0,1fr)] transition-[grid-template-columns] duration-700 ease-out"}>
        <section aria-hidden={!workspaceOpen} className={workspaceOpen ? "grid min-h-[560px] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden border-r border-white/10 opacity-100 transition-opacity duration-500 xl:min-h-0" : "min-w-0 overflow-hidden opacity-0"}>
          {workspaceOpen ? <>
          <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#111814] px-4 py-2.5">
            <div className="flex gap-1 overflow-x-auto">
              {fileNames.map((file) => (
                <button key={file} onClick={() => setActiveFile(file)} className={activeFile === file ? "rounded-md bg-white/10 px-3 py-2 font-mono text-xs text-white" : "rounded-md px-3 py-2 font-mono text-xs text-white/45 hover:text-white/75"}>{file}</button>
              ))}
            </div>
            <span className="hidden text-xs text-white/35 md:block">Autosaved</span>
          </div>
          <div className="min-h-0">
            <Editor
              height="100%"
              language={activeFile.endsWith(".py") ? "python" : activeFile.endsWith(".json") ? "json" : "javascript"}
              theme="vs-dark"
              path={activeFile}
              value={files[activeFile] ?? ""}
              onChange={(value) => setFiles((current) => ({ ...current, [activeFile]: value ?? "" }))}
              options={{ minimap: { enabled: false }, fontSize: 15, lineHeight: 24, padding: { top: 20 }, scrollBeyondLastLine: false, wordWrap: "on", tabSize: 4 }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#111814] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2 text-xs text-white/50">
              {runState === "passed" || runState === "submitted" ? <CheckCircle2 size={14} className="shrink-0 text-[#8bdcac]" /> : null}
              <span className="line-clamp-1">{runSummary}</span>
            </div>
            <div className="flex gap-2">
              <button disabled={runState === "running"} onClick={runTests} className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold hover:bg-white/10"><Play size={15} /> Run tests</button>
              <button onClick={submit} className="inline-flex items-center gap-2 rounded-md bg-[#8bdcac] px-3 py-2 text-sm font-semibold text-[#102018]"><Upload size={15} /> Submit</button>
            </div>
          </div>
          </> : null}
        </section>

        <RealtimeExaminerPanel
          sessionId={sessionId}
          attemptId={attemptId}
          preferredName={preferredName}
          immersive={!workspaceOpen}
          onQuestionReady={revealQuestion}
          onIntroductionTurn={() => setIntroductionTurnCompleted(true)}
          openingPrompt={`Hi ${preferredName}. Before we begin, how are you feeling today?`}
          recoveryAvailable={recoveryAvailable}
          recoveryPending={recoveryPending}
          recoveryError={recoveryError}
          onRecover={() => void recover()}
        />
      </div>
      {countdown !== null ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0d1210]/95 backdrop-blur-md" aria-live="assertive" aria-label={`Workspace opens in ${countdown}`}>
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#8bdcac]">Your workspace is ready</p>
            <p key={countdown} className="mt-4 animate-pulse text-9xl font-semibold tabular-nums text-white">{countdown}</p>
            <p className="mt-5 text-sm text-white/40">Let’s begin</p>
          </div>
        </div>
      ) : null}
    </main>
  );
}
