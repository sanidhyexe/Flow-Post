import { NextRequest } from "next/server";
import { createRedisSubscriber } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const channel = `job:${jobId}:events`;
  const subscriber = createRedisSubscriber();

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (payload: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));

      send({ step: "connected", message: "SSE connected", ts: new Date().toISOString() });

      await subscriber.subscribe(channel);
      subscriber.on("message", (_chan: string, message: string) => {
        send(JSON.parse(message));
      });

      const keepAlive = setInterval(() => {
        controller.enqueue(encoder.encode(": ping\n\n"));
      }, 15000);

      subscriber.on("error", (error: Error) => {
        send({ step: "error", message: error.message, ts: new Date().toISOString() });
      });

      const close = async () => {
        clearInterval(keepAlive);
        await subscriber.unsubscribe(channel);
        subscriber.disconnect();
        controller.close();
      };

      setTimeout(close, 1000 * 60 * 30);
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      Connection: "keep-alive",
      "Cache-Control": "no-cache, no-transform"
    }
  });
}
