import { NextRequest, NextResponse } from "next/server";
import { getContentEngineQueue } from "@/lib/queue";
import { getRedisClient } from "@/lib/redis";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const contentEngineQueue = getContentEngineQueue();
  const redis = getRedisClient();
  const job = await contentEngineQueue.getJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const state = await job.getState();
  const workerStatus = await redis.get(`job:${jobId}:status`);
  const resultRaw = await redis.get(`job:${jobId}:result`);
  const result = resultRaw ? JSON.parse(resultRaw) : null;

  return NextResponse.json({
    id: job.id,
    state: workerStatus ?? state,
    progress: job.progress,
    result
  });
}
