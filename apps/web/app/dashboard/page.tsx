import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Gauge,
  GitCompareArrows,
  MessageSquareText,
  Play,
  MonitorUp,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles
} from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { createGeneratedAssessment, createScorecardOverride, generateSessionScorecard, getDashboardView } from "@/lib/data";
import { LiveEvaluationPanel } from "@/components/LiveEvaluationPanel";

export const dynamic = "force-dynamic";

const scoreDrift = "4.8";

function recommendationTone(recommendation: string) {
  if (recommendation === "advance") return "good";
  if (recommendation === "hold" || recommendation === "reject") return "warn";
  return "neutral";
}

export default async function DashboardPage() {
  const data = await getDashboardView();
  const selected = data.selectedSession;
  const scorecard = selected.latestScorecard;
  const scorecardHistory = selected.scorecards;

  async function generateAssessmentAction() {
    "use server";
    await createGeneratedAssessment();
  }

  async function overrideAction(formData: FormData) {
    "use server";
    const sessionId = String(formData.get("sessionId") ?? "");
    const recommendation = String(formData.get("recommendation") ?? "hold");
    const reason = String(formData.get("reason") ?? "Reviewer adjusted the recommendation after evidence review.");
    if (recommendation !== "advance" && recommendation !== "hold" && recommendation !== "reject") return;
    await createScorecardOverride(sessionId, recommendation, reason);
  }

  async function generateScorecardAction(formData: FormData) {
    "use server";
    const sessionId = String(formData.get("sessionId") ?? "");
    if (!sessionId) return;
    await generateSessionScorecard(sessionId);
  }

  const reviewStats = [
    { label: "Ready to review", value: String(data.readyToReview), icon: FileText },
    { label: "Avg score drift", value: scoreDrift, icon: Gauge },
    { label: "Overrides", value: String(data.overrides), icon: GitCompareArrows },
    { label: "Audit coverage", value: "100%", icon: ShieldCheck }
  ];

  return (
    <main className="min-h-[calc(100vh-56px)] bg-panel px-5 py-5">
      <div className="mx-auto grid max-w-[1440px] gap-5">
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-accent">Recruiter workspace</p>
            <h1 className="mt-1 text-3xl font-semibold text-ink">Candidate review queue</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="inline-flex items-center gap-2 rounded-md border border-[#cfd7cd] bg-white px-3 py-2 text-sm font-medium text-ink">
              <Search size={16} /> Search
            </button>
            <button className="inline-flex items-center gap-2 rounded-md border border-[#cfd7cd] bg-white px-3 py-2 text-sm font-medium text-ink">
              <SlidersHorizontal size={16} /> Filters
            </button>
            <form action={generateAssessmentAction}>
              <button className="inline-flex items-center gap-2 rounded-md bg-[#13201b] px-3 py-2 text-sm font-semibold text-white">
                <Sparkles size={16} /> Generate assessment
              </button>
            </form>
          </div>
        </section>

        <section className="grid gap-3 md:grid-cols-4">
          {reviewStats.map((stat) => (
            <article key={stat.label} className="rounded-md border border-[#d9ded7] bg-white p-4">
              <stat.icon className="text-accent" size={19} />
              <p className="mt-4 text-3xl font-semibold text-ink">{stat.value}</p>
              <p className="mt-1 text-sm text-ink/55">{stat.label}</p>
            </article>
          ))}
        </section>

        <section className="grid gap-5 xl:grid-cols-[440px_1fr]">
          <aside className="rounded-md border border-[#d9ded7] bg-white">
            <div className="border-b border-[#e1e6df] p-4">
              <h2 className="font-semibold text-ink">Candidates</h2>
            </div>
            <div className="divide-y divide-[#e8ece6]">
              {data.sessions.map((session, index) => (
                <article key={session.id} className={index === 0 ? "bg-[#f6faf7] p-4" : "p-4"}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-ink">{session.candidateName}</h3>
                      <p className="mt-1 text-sm text-ink/55">{session.roleTitle} / {session.status}</p>
                    </div>
                    <span className="text-2xl font-semibold text-ink">{session.score ?? "--"}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="line-clamp-2 text-sm text-ink/65">{session.signal}</p>
                    <StatusPill tone={recommendationTone(session.recommendation)}>{session.recommendation}</StatusPill>
                  </div>
                </article>
              ))}
            </div>
          </aside>

          <div className="grid gap-5">
            <section className="rounded-md border border-[#d9ded7] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-accent">Recruiter review packet</p>
                  <h2 className="mt-1 text-2xl font-semibold text-ink">{selected.candidate.name}</h2>
                  <p className="mt-1 text-ink/60">{selected.assessment.title}</p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/interviewer/${selected.id}`} className="inline-flex items-center gap-2 rounded-md border border-[#cfd7cd] px-3 py-2 text-sm font-medium text-ink">
                    <MonitorUp size={16} /> Open interview
                  </Link>
                  <form action={generateScorecardAction}>
                    <input type="hidden" name="sessionId" value={selected.id} />
                    <button className="inline-flex items-center gap-2 rounded-md border border-[#cfd7cd] px-3 py-2 text-sm font-medium text-ink">
                      <Sparkles size={16} /> Generate scorecard
                    </button>
                  </form>
                  <button className="inline-flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white">
                    <Download size={16} /> Export
                  </button>
                </div>
              </div>
              <div className="mt-5 grid gap-3 md:grid-cols-[170px_1fr_260px]">
                <div className="rounded-md bg-[#eff5f0] p-4">
                  <p className="text-sm text-ink/60">Overall</p>
                  <p className="mt-1 text-4xl font-semibold text-ink">{scorecard.overallScore}</p>
                  <div className="mt-3"><StatusPill tone={recommendationTone(scorecard.recommendation)}>{scorecard.recommendation}</StatusPill></div>
                </div>
                <div className="rounded-md bg-[#eff5f0] p-4">
                  <p className="text-sm text-ink/60">Evidence summary</p>
                  <p className="mt-2 leading-7 text-ink/75">
                    {scorecard.dimensionScores[1]?.rationale ?? "No collaboration rationale is available yet."}
                    {" "}
                    {scorecard.risks[0] ?? "No active risk flagged."}
                  </p>
                </div>
                <div className="rounded-md bg-[#eff5f0] p-4">
                  <p className="text-sm text-ink/60">Session health</p>
                  <div className="mt-3 grid gap-2 text-sm text-ink/75">
                    <p className="flex items-center gap-2"><CheckCircle2 size={15} className="text-accent" /> Identity verified</p>
                    <p className="flex items-center gap-2"><MessageSquareText size={15} className="text-accent" /> {selected.events.length} evidence events</p>
                    <p className="flex items-center gap-2"><Clock3 size={15} className="text-accent" /> Scorecard v{scorecardHistory[0]?.version ?? 1}</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid gap-5 lg:grid-cols-[1fr_380px]">
              <div className="rounded-md border border-[#d9ded7] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-ink">Rubric evidence</h2>
                  <button className="inline-flex items-center gap-2 rounded-md border border-[#cfd7cd] px-3 py-2 text-sm font-medium text-ink">
                    <ArrowUpRight size={15} /> Open score model
                  </button>
                </div>
                <div className="mt-4 grid gap-3">
                  {scorecard.dimensionScores.map((dimension) => (
                    <article key={dimension.name} className="rounded-md border border-[#e1e6df] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-semibold text-ink">{dimension.name}</h3>
                        <StatusPill tone={dimension.score >= 75 ? "good" : "warn"}>{dimension.score}</StatusPill>
                      </div>
                      <div className="mt-3 h-2 rounded-full bg-[#edf1eb]">
                        <div className="h-2 rounded-full bg-accent" style={{ width: `${dimension.score}%` }} />
                      </div>
                      <p className="mt-3 text-sm leading-6 text-ink/70">{dimension.rationale}</p>
                    </article>
                  ))}
                </div>

                <form action={overrideAction} className="mt-5 rounded-md border border-[#e1e6df] bg-[#fbfcfa] p-4">
                  <input type="hidden" name="sessionId" value={selected.id} />
                  <h3 className="font-semibold text-ink">Reviewer override</h3>
                  <div className="mt-3 grid gap-3 md:grid-cols-[160px_1fr_auto]">
                    <select name="recommendation" defaultValue={scorecard.recommendation} className="rounded-md border border-[#cfd7cd] bg-white px-3 py-2 text-sm text-ink">
                      <option value="advance">advance</option>
                      <option value="hold">hold</option>
                      <option value="reject">reject</option>
                    </select>
                    <input name="reason" className="rounded-md border border-[#cfd7cd] px-3 py-2 text-sm text-ink" defaultValue="Reviewer adjusted after evidence review." />
                    <button className="rounded-md bg-[#13201b] px-3 py-2 text-sm font-semibold text-white">Save override</button>
                  </div>
                </form>
              </div>

              <div className="grid gap-5">
                <LiveEvaluationPanel sessionId={selected.id} />
                <section className="rounded-md border border-[#d9ded7] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-ink">Replay timeline</h2>
                    <button className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#cfd7cd]" aria-label="Play replay">
                      <Play size={15} />
                    </button>
                  </div>
                  <div className="mt-4 grid gap-4">
                    {selected.events.map((event, index) => (
                      <article key={`${event.at}-${index}`} className="grid grid-cols-[74px_1fr] gap-3">
                        <p className="pt-1 text-xs font-medium text-ink/45">{new Date(event.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</p>
                        <div className="border-l-2 border-accent pl-3">
                          <p className="text-xs font-semibold uppercase text-ink/50">{event.actor} / {event.type}</p>
                          <p className="mt-1 text-sm leading-6 text-ink/75">{String(event.payload.message ?? event.payload.stderr ?? event.payload.file ?? "event")}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>

                <section className="rounded-md border border-[#d9ded7] bg-white p-5">
                  <h2 className="text-lg font-semibold text-ink">AI assistance profile</h2>
                  <div className="mt-4 grid gap-3">
                    <article className="rounded-md border border-[#e1e6df] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-semibold text-ink">Judgment</p>
                        <StatusPill tone={scorecard.aiAssistance.judgment === "overreliant" ? "warn" : "good"}>{scorecard.aiAssistance.judgment}</StatusPill>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-ink/70">{scorecard.aiAssistance.rationale}</p>
                    </article>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-md bg-[#eff5f0] p-3">
                        <p className="text-xs text-ink/50">Prompts</p>
                        <p className="mt-1 text-2xl font-semibold text-ink">{scorecard.aiAssistance.prompts}</p>
                      </div>
                      <div className="rounded-md bg-[#eff5f0] p-3">
                        <p className="text-xs text-ink/50">Hints</p>
                        <p className="mt-1 text-2xl font-semibold text-ink">{scorecard.aiAssistance.hints}</p>
                      </div>
                      <div className="rounded-md bg-[#eff5f0] p-3">
                        <p className="text-xs text-ink/50">Max level</p>
                        <p className="mt-1 text-2xl font-semibold text-ink">{scorecard.aiAssistance.maxHintLevel}</p>
                      </div>
                    </div>
                    <p className="text-sm leading-6 text-ink/65">Modes: {scorecard.aiAssistance.modesUsed.length ? scorecard.aiAssistance.modesUsed.join(", ") : "none"}</p>
                  </div>
                </section>

                <section className="rounded-md border border-[#d9ded7] bg-white p-5">
                  <h2 className="text-lg font-semibold text-ink">Scorecard history</h2>
                  <div className="mt-4 grid gap-3">
                    {scorecardHistory.map((item) => (
                      <article key={item.id} className="rounded-md border border-[#e1e6df] p-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-semibold text-ink">Version {item.version}</p>
                          <StatusPill tone={recommendationTone(item.recommendation)}>{item.recommendation}</StatusPill>
                        </div>
                        <p className="mt-2 text-xs text-ink/50">{new Date(item.createdAt).toLocaleString()}</p>
                        {item.reviewerOverride ? (
                          <p className="mt-2 text-sm leading-6 text-ink/70">{item.reviewerOverride.reason}</p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
