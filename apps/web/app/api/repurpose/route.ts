import { NextRequest, NextResponse } from "next/server";
import { repurposeInputSchema } from "@/lib/schema";
import { getContentEngineQueue } from "@/lib/queue";
import { getRedisClient } from "@/lib/redis";
import type { WaterfallOutput } from "@/lib/schema";

function normalizeGithubUrl(input?: string): string | undefined {
  if (!input) {
    return undefined;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.startsWith("github.com/")) {
    return `https://${trimmed}`;
  }

  if (!/^https?:\/\//i.test(trimmed) && trimmed.includes("github.com/")) {
    return `https://${trimmed}`;
  }

  return trimmed;
}

function toTweets(text: string): string[] {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) {
    return ["No content available."];
  }

  const words = compact.split(" ");
  const tweets: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > 260) {
      tweets.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) {
    tweets.push(current);
  }

  return tweets.slice(0, 7).map((tweet, index) => `${index + 1}/${Math.min(tweets.length, 7)} ${tweet}`);
}

async function fetchGithubReadme(githubUrl: string): Promise<string | null> {
  const match = githubUrl.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (!match) {
    return null;
  }

  const [, owner, repo] = match;
  const candidates = [
    `https://raw.githubusercontent.com/${owner}/${repo}/main/README.md`,
    `https://raw.githubusercontent.com/${owner}/${repo}/master/README.md`
  ];

  for (const candidate of candidates) {
    const response = await fetch(candidate, { cache: "no-store" });
    if (response.ok) {
      const text = await response.text();
      if (text.trim().length > 0) {
        return text;
      }
    }
  }

  return null;
}

async function buildDirectResult(
  githubUrl?: string,
  markdown?: string,
  options?: { stylePreset?: string; audience?: string; length?: string }
): Promise<WaterfallOutput> {
  const length = options?.length ?? "medium";
  const lineLimit = length === "short" ? 16 : length === "long" ? 36 : 24;
  const summaryLimit = length === "short" ? 1000 : length === "long" ? 2400 : 1800;
  const slideLimit = length === "short" ? 4 : length === "long" ? 8 : 6;
  const tweetLimit = length === "short" ? 4 : length === "long" ? 9 : 7;
  const stylePreset = options?.stylePreset ?? "founder";
  const sourceMarkdown = markdown?.trim() || (githubUrl ? (await fetchGithubReadme(githubUrl)) ?? "" : "");
  const lines = sourceMarkdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, lineLimit);

  const summaryText = lines.join(" ").slice(0, summaryLimit);
  const topPoints = lines.filter((line) => !line.startsWith("```") && !line.startsWith("#")).slice(0, 6);
  const stylePrefix = stylePreset === "devrel" ? "DevRel" : stylePreset === "product" ? "Launch" : "Founder";

  return {
    linkedin_carousel: (topPoints.length > 0 ? topPoints : ["Project overview", "Core architecture", "Implementation details"])
      .slice(0, slideLimit)
      .map((point) => ({
        text: `${stylePrefix} note: ${point}`,
        image_prompt: "Minimal technical illustration with architecture blocks and code context"
      })),
    twitter_thread: toTweets(summaryText).slice(0, tweetLimit),
    newsletter_summary: `## FlowPost Summary\n\n${summaryText || "Unable to fetch repository README content."}\n\n---\nGenerated in direct mode because queue infrastructure is unavailable.`
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const normalizedInput = {
      ...body,
      githubUrl: normalizeGithubUrl(body?.githubUrl)
    };
    const parsed = repurposeInputSchema.safeParse(normalizedInput);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    try {
      const sourceType = parsed.data.githubUrl ? "github_url" : "markdown";
      const contentEngineQueue = getContentEngineQueue();
      const redis = getRedisClient();
      const job = await contentEngineQueue.add("repurpose-content", {
        sourceType,
        githubUrl: parsed.data.githubUrl,
        markdown: parsed.data.markdown,
        stylePreset: parsed.data.stylePreset,
        audience: parsed.data.audience,
        length: parsed.data.length,
        submittedAt: new Date().toISOString()
      });

      await redis.set(`job:${job.id}:status`, "queued", "EX", 60 * 60 * 24);
      await redis.xadd(
        "content-engine",
        "*",
        "jobId",
        String(job.id),
        "sourceType",
        sourceType,
        "githubUrl",
        parsed.data.githubUrl ?? "",
        "markdown",
        parsed.data.markdown ?? "",
        "stylePreset",
        parsed.data.stylePreset ?? "",
        "audience",
        parsed.data.audience ?? "",
        "length",
        parsed.data.length ?? ""
      );

      await redis.publish(
        `job:${job.id}:events`,
        JSON.stringify({ step: "queued", message: "Job accepted and queued.", ts: new Date().toISOString() })
      );

      return NextResponse.json({ jobId: job.id, queue: "content-engine" }, { status: 202 });
    } catch {
      const result = await buildDirectResult(parsed.data.githubUrl, parsed.data.markdown, {
        stylePreset: parsed.data.stylePreset,
        audience: parsed.data.audience,
        length: parsed.data.length
      });
      return NextResponse.json(
        {
          jobId: `direct-${Date.now()}`,
          mode: "direct",
          result
        },
        { status: 200 }
      );
    }
  } catch (error) {
    return NextResponse.json(
      {
        error: {
          message: error instanceof Error ? error.message : "Unable to submit job"
        }
      },
      { status: 500 }
    );
  }
}
