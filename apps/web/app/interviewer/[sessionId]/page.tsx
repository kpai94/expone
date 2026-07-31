import { InterviewerWorkspace } from "@/components/InterviewerWorkspace";
import { getSessionView } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function InterviewerPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const session = await getSessionView(sessionId);
  return <InterviewerWorkspace initialSession={session} />;
}
