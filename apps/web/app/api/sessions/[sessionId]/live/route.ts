import { subscribeLiveUpdates } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`event: connected\ndata: ${JSON.stringify({ sessionId })}\n\n`));
      unsubscribe = subscribeLiveUpdates(sessionId, (update) => {
        controller.enqueue(encoder.encode(`event: ${update.type}\ndata: ${JSON.stringify(update)}\n\n`));
      });
    },
    cancel() { unsubscribe(); }
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
