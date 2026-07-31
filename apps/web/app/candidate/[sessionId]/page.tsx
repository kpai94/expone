import { CandidateWorkspace } from "@/features/interview/components/CandidateWorkspace";
import { getSessionView } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function CandidatePage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getSessionView(sessionId);
  return (
    <CandidateWorkspace
      sessionId={session.id}
      assessment={session.assessment}
      candidateName={session.candidate.name}
    />
  );
}
