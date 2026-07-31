"use client";

import { useEffect, useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";

type Evaluation = {
  coverage?: string[];
  evidence?: Array<{ rubricDimensionId: string; signal: string; confidence: number }>;
  probeIntentId?: string | null;
  needsHumanReview?: boolean;
};

export function LiveEvaluationPanel({ sessionId }: { sessionId: string }) {
  const [connected, setConnected] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);

  useEffect(() => {
    const source = new EventSource(`/api/sessions/${sessionId}/live`);
    source.addEventListener("connected", () => setConnected(true));
    source.addEventListener("evaluation_update", (event) => {
      const update = JSON.parse((event as MessageEvent).data) as { payload: Evaluation };
      setEvaluation(update.payload);
    });
    source.onerror = () => setConnected(false);
    return () => source.close();
  }, [sessionId]);

  return (
    <section className="rounded-md border border-[#d9ded7] bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-accent">Live examiner signal</p>
          <h2 className="mt-1 text-lg font-semibold text-ink">Provisional evaluation</h2>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-[#eff5f0] px-3 py-1 text-xs font-semibold text-accent">
          <Activity size={13} /> {connected ? "Listening" : "Waiting"}
        </span>
      </div>
      {evaluation ? (
        <div className="mt-4 grid gap-3">
          {evaluation.evidence?.map((item) => (
            <article key={item.rubricDimensionId} className="rounded-md border border-[#e1e6df] p-3">
              <div className="flex justify-between gap-3"><p className="font-semibold text-ink">{item.rubricDimensionId}</p><span className="text-xs text-ink/45">{Math.round(item.confidence * 100)}% confidence</span></div>
              <p className="mt-2 text-sm leading-6 text-ink/70">{item.signal}</p>
            </article>
          ))}
          <p className="flex items-center gap-2 text-xs text-ink/50"><ShieldCheck size={13} /> Provisional only · human review required</p>
        </div>
      ) : <p className="mt-4 text-sm leading-6 text-ink/60">Signals appear here as finalized candidate turns are evaluated.</p>}
    </section>
  );
}
