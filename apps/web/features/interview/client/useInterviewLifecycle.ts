"use client";

import { useCallback, useEffect, useState } from "react";
import type { InterviewSnapshot } from "@expone/core";

export function useInterviewLifecycle(sessionId: string, attemptId: string | null, recoveryEnabled: boolean) {
  const [workspaceRevealed, setWorkspaceRevealed] = useState(false);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const reveal = useCallback(() => setWorkspaceRevealed(true), []);

  useEffect(() => {
    setWorkspaceRevealed(false);
    if (!attemptId) return;
    let cancelled = false;
    const synchronize = async () => {
      try {
        const response = await fetch(`/api/sessions/${sessionId}/interview-state?attemptId=${encodeURIComponent(attemptId)}`, { cache: "no-store" });
        if (!response.ok) return;
        const snapshot = await response.json() as InterviewSnapshot;
        if (!cancelled && snapshot.attemptId === attemptId) setWorkspaceRevealed(snapshot.workspaceRevealed);
      } catch {
        // The next poll or live event can recover the state.
      }
    };
    void synchronize();
    const interval = window.setInterval(() => void synchronize(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [attemptId, sessionId]);

  useEffect(() => {
    if (!recoveryEnabled || workspaceRevealed) {
      setRecoveryAvailable(false);
      return;
    }
    const timeout = window.setTimeout(() => setRecoveryAvailable(true), 8000);
    return () => window.clearTimeout(timeout);
  }, [recoveryEnabled, workspaceRevealed]);

  const recover = useCallback(async () => {
    setRecoveryPending(true);
    setRecoveryError("");
    try {
      const response = await fetch(`/api/sessions/${sessionId}/workspace/reveal`, { method: "POST" });
      if (!response.ok) throw new Error("recovery failed");
      reveal();
    } catch {
      setRecoveryError("The workspace still can’t be opened. Please ask the interviewer to retry.");
    } finally {
      setRecoveryPending(false);
    }
  }, [reveal, sessionId]);

  return { workspaceRevealed, reveal, recoveryAvailable, recoveryPending, recoveryError, recover };
}
