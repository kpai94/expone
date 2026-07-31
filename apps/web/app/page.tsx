import Link from "next/link";
import { ArrowRight, ClipboardList, Code2 } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-[calc(100vh-56px)] bg-panel px-5 py-6">
      <section className="mx-auto grid max-w-[1120px] gap-4 md:grid-cols-2">
        <Link href="/dashboard" className="group rounded-md border border-[#d9ded7] bg-white p-6 transition hover:border-accent">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#13201b] text-white">
            <ClipboardList size={20} />
          </div>
          <h1 className="mt-5 text-2xl font-semibold text-ink">Recruiter review</h1>
          <p className="mt-2 max-w-md leading-7 text-ink/65">Open the assessment queue, inspect replay evidence, generate scorecards, and manage reviewer overrides.</p>
          <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-accent">
            Open recruiter view <ArrowRight className="transition group-hover:translate-x-0.5" size={16} />
          </div>
        </Link>

        <Link href="/candidate/demo-session" className="group rounded-md border border-[#d9ded7] bg-white p-6 transition hover:border-accent">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-accent text-white">
            <Code2 size={20} />
          </div>
          <h2 className="mt-5 text-2xl font-semibold text-ink">Candidate session</h2>
          <p className="mt-2 max-w-md leading-7 text-ink/65">Launch the coding workspace with task instructions, visible tests, and AI pairing support.</p>
          <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-accent">
            Open candidate view <ArrowRight className="transition group-hover:translate-x-0.5" size={16} />
          </div>
        </Link>

        <section className="rounded-md border border-[#d9ded7] bg-[#101914] p-5 text-white md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-white/55">Current demo</p>
              <p className="mt-1 font-semibold">Maya Chen / Resilient Search Filters</p>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-md bg-white/10 px-3 py-2">AI pairing enabled</span>
              <span className="rounded-md bg-white/10 px-3 py-2">Scorecard v2</span>
              <span className="rounded-md bg-white/10 px-3 py-2">Replay persisted</span>
            </div>
          </div>
        </section>
      </section>
    </main>
  );
}
