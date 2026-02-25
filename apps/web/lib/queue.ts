import { Queue } from "bullmq";
import { getRedisClient } from "@/lib/redis";

export const CONTENT_ENGINE_QUEUE_NAME = "content-engine";

export type ContentEnginePayload = {
  sourceType: "github_url" | "markdown";
  githubUrl?: string;
  markdown?: string;
  stylePreset?: "founder" | "devrel" | "product";
  audience?: "engineers" | "pm" | "founders";
  length?: "short" | "medium" | "long";
  submittedAt: string;
};

let contentEngineQueue: Queue<ContentEnginePayload> | null = null;

export function getContentEngineQueue(): Queue<ContentEnginePayload> {
  if (!contentEngineQueue) {
    contentEngineQueue = new Queue<ContentEnginePayload>(CONTENT_ENGINE_QUEUE_NAME, {
      connection: getRedisClient(),
      defaultJobOptions: {
        removeOnComplete: 200,
        removeOnFail: 200,
        attempts: 2,
        backoff: {
          type: "exponential",
          delay: 3000
        }
      }
    });
  }
  return contentEngineQueue;
}
