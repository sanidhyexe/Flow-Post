"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type PipelineEvent = {
  step: string;
  message: string;
  ts: string;
};

type JobResult = {
  linkedin_carousel: Array<{ text: string; image_prompt: string }>;
  twitter_thread: string[];
  newsletter_summary: string;
};

type NewsletterLine = {
  type: "heading" | "bullet" | "text" | "divider";
  content: string;
};

export default function DashboardPage() {
  const [githubUrl, setGithubUrl] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [stylePreset, setStylePreset] = useState("founder");
  const [audience, setAudience] = useState("engineers");
  const [lengthPreference, setLengthPreference] = useState("medium");
  const [linkedinView, setLinkedinView] = useState<"slides" | "post">("slides");
  const [jobId, setJobId] = useState<string | null>(null);
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState<JobResult | null>(null);
  const [loading, setLoading] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);
  const linkedinScrollRef = useRef<HTMLDivElement | null>(null);
  const twitterScrollRef = useRef<HTMLOListElement | null>(null);
  const newsletterScrollRef = useRef<HTMLDivElement | null>(null);

  const newsletterLines = useMemo<NewsletterLine[]>(() => {
    if (!result?.newsletter_summary) return [];

    return result.newsletter_summary.split("\n").map((line) => {
      const trimmed = line.trim();
      if (trimmed === "---") {
        return { type: "divider", content: "" };
      }
      if (trimmed.startsWith("## ")) {
        return { type: "heading", content: trimmed.slice(3) };
      }
      if (trimmed.startsWith("- ")) {
        return { type: "bullet", content: trimmed.slice(2) };
      }
      return { type: "text", content: line };
    });
  }, [result]);

  const canSubmit = useMemo(() => githubUrl.trim().length > 0 || markdown.trim().length >= 50, [githubUrl, markdown]);

  useEffect(() => {
    if (!jobId) return;

    sourceRef.current?.close();
    const source = new EventSource(`/api/jobs/${jobId}/events`);
    sourceRef.current = source;

    source.onmessage = (event) => {
      const data = JSON.parse(event.data) as PipelineEvent;
      setEvents((current) => [data, ...current]);
    };

    source.onerror = () => {
      source.close();
    };

    const polling = setInterval(async () => {
      const res = await fetch(`/api/jobs/${jobId}/status`, { cache: "no-store" });
      if (!res.ok) return;

      const payload = await res.json();
      setStatus(payload.state);
      if (payload.result) {
        setResult(payload.result);
      }
      if (["completed", "failed"].includes(payload.state)) {
        source.close();
        clearInterval(polling);
      }
    }, 3000);

    return () => {
      source.close();
      clearInterval(polling);
    };
  }, [jobId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setEvents([]);
    setResult(null);

    try {
      const response = await fetch("/api/repurpose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          githubUrl: githubUrl.trim() || undefined,
          markdown: markdown.trim() || undefined,
          stylePreset,
          audience,
          length: lengthPreference
        })
      });

      const payload = await response.json().catch(() => null);
      setLoading(false);

      if (!response.ok) {
        const message = payload?.error?.message ?? JSON.stringify(payload?.error ?? "Submission failed");
        setEvents([
          {
            step: "error",
            message,
            ts: new Date().toISOString()
          }
        ]);
        return;
      }

      if (payload.mode === "direct" && payload.result) {
        setResult(payload.result);
        setStatus("completed");
        setEvents([
          {
            step: "direct",
            message: "Processed directly (queue infrastructure unavailable)",
            ts: new Date().toISOString()
          }
        ]);
        return;
      }

      setJobId(payload.jobId);
      setStatus("waiting");
    } catch (error) {
      setLoading(false);
      setEvents([
        {
          step: "error",
          message: error instanceof Error ? error.message : "Submission failed",
          ts: new Date().toISOString()
        }
      ]);
    }
  }

  function scrollSection(ref: React.RefObject<HTMLElement>, direction: "left" | "right") {
    const node = ref.current;
    if (!node) return;
    const amount = Math.max(260, Math.round(node.clientWidth * 0.8));
    node.scrollBy({ left: direction === "left" ? -amount : amount, behavior: "smooth" });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="futuristic-header rounded-lg border border-border px-6 py-5 backdrop-blur">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">FlowPost</p>
          <h1 className="glow-text text-3xl font-semibold text-foreground sm:text-4xl">Social Media Waterfall</h1>
          <p className="text-sm text-muted-foreground">
            Turn technical content into LinkedIn slides, Twitter threads, and newsletters.
          </p>
        </div>
      </header>
      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="futuristic-card">
          <CardHeader>
            <CardTitle>FlowPost: Social Media Waterfall</CardTitle>
            <CardDescription>Submit a GitHub README/blog URL or raw markdown to generate LinkedIn, Twitter, and newsletter outputs.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <Input
                placeholder="https://github.com/owner/repo"
                value={githubUrl}
                onChange={(event) => setGithubUrl(event.target.value)}
                className="h-9"
              />
              <Textarea
                placeholder="Paste technical markdown content (minimum 50 chars)..."
                value={markdown}
                onChange={(event) => setMarkdown(event.target.value)}
                className="min-h-36"
              />
              <div className="grid gap-3 md:grid-cols-3">
                <label className="flex flex-col gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Style preset
                  <select
                    value={stylePreset}
                    onChange={(event) => setStylePreset(event.target.value)}
                    className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="founder">Founder</option>
                    <option value="devrel">DevRel</option>
                    <option value="product">Product launch</option>
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Audience
                  <select
                    value={audience}
                    onChange={(event) => setAudience(event.target.value)}
                    className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="engineers">Engineers</option>
                    <option value="pm">Product managers</option>
                    <option value="founders">Founders</option>
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Length
                  <select
                    value={lengthPreference}
                    onChange={(event) => setLengthPreference(event.target.value)}
                    className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="short">Short</option>
                    <option value="medium">Medium</option>
                    <option value="long">Long</option>
                  </select>
                </label>
              </div>
              <Button disabled={!canSubmit || loading} className="h-9">
                {loading ? "Submitting..." : "Start Pipeline"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="futuristic-card">
          <CardHeader>
            <CardTitle>Live Pipeline</CardTitle>
            <CardDescription>Real-time progress from worker via SSE with polling fallback.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em] text-muted-foreground">
              <span className="hacking-caret">Status: {status}</span>
              <span>Job: {jobId ?? "-"}</span>
            </div>
            <div className="hacking-panel rounded-md p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-emerald-300/80">
                <span>SYSLOG STREAM</span>
                <span>{events.length} events</span>
              </div>
              <div className="max-h-64 space-y-2 overflow-auto pr-2 font-mono text-xs text-emerald-200/90">
                {events.length === 0 ? <p className="hacking-line">Awaiting packets...</p> : null}
                {events.map((item, index) => (
                  <p key={`${item.ts}-${index}`} className="hacking-line">
                    [{item.step}] {item.message}
                  </p>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="futuristic-card">
        <CardHeader>
          <CardTitle>Waterfall Output</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!result ? <p className="text-sm text-muted-foreground">No output yet.</p> : null}
          {result ? (
            <div className="space-y-6">
              <Card className="futuristic-card">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">LinkedIn Carousel</CardTitle>
                      <CardDescription>Slides with text and image ideas.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-2 rounded-full border border-border bg-muted/40 p-1 text-xs text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => setLinkedinView("slides")}
                          className={
                            linkedinView === "slides"
                              ? "rounded-full bg-background px-3 py-1 text-foreground"
                              : "px-3 py-1"
                          }
                        >
                          Slides
                        </button>
                        <button
                          type="button"
                          onClick={() => setLinkedinView("post")}
                          className={
                            linkedinView === "post"
                              ? "rounded-full bg-background px-3 py-1 text-foreground"
                              : "px-3 py-1"
                          }
                        >
                          One post
                        </button>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(linkedinScrollRef, "left")}
                        disabled={linkedinView !== "slides"}
                      >
                        Left
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(linkedinScrollRef, "right")}
                        disabled={linkedinView !== "slides"}
                      >
                        Right
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {linkedinView === "post" ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2">
                        <p className="text-xs text-muted-foreground">Copy the full LinkedIn post as one block.</p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            const content = result.linkedin_carousel.map((slide) => slide.text).join("\n\n");
                            navigator.clipboard.writeText(content);
                          }}
                        >
                          Copy LinkedIn Post
                        </Button>
                      </div>
                      <div className="rounded-md border border-border bg-background/60 p-3">
                        <p className="mb-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">Preview</p>
                        <pre className="whitespace-pre-wrap text-sm text-foreground">
                          {result.linkedin_carousel.map((slide) => slide.text).join("\n\n")}
                        </pre>
                      </div>
                    </div>
                  ) : (
                    <div
                      ref={linkedinScrollRef}
                      className="scrollbar-themed flex w-full gap-3 overflow-x-auto pb-2 snap-x snap-mandatory"
                    >
                      {result.linkedin_carousel.map((slide, index) => (
                        <div
                          key={`slide-${index}`}
                          className="min-w-[22rem] flex-1 snap-start space-y-2 rounded-md border border-border bg-muted/40 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-xs text-muted-foreground">Slide {index + 1}</p>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => navigator.clipboard.writeText(slide.text)}
                            >
                              Copy
                            </Button>
                          </div>
                          <p className="text-sm whitespace-pre-wrap">{slide.text}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-2 py-1 text-xs text-muted-foreground">
                            <span>Image idea: {slide.image_prompt}</span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => navigator.clipboard.writeText(slide.image_prompt)}
                            >
                              Copy image
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="futuristic-card">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Twitter Thread</CardTitle>
                      <CardDescription>Threaded tweets with character counts.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(twitterScrollRef, "left")}
                      >
                        Left
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(twitterScrollRef, "right")}
                      >
                        Right
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <ol
                    ref={twitterScrollRef}
                    className="scrollbar-themed flex w-full gap-3 overflow-x-auto pb-2 snap-x snap-mandatory"
                  >
                    {result.twitter_thread.map((tweet, index) => (
                      <li
                        key={`tweet-${index}`}
                        className="min-w-[22rem] flex-1 snap-start rounded-md border border-border bg-muted/40 p-3 text-sm"
                      >
                        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                          <span>Tweet {index + 1}</span>
                          <span>{tweet.length}/280</span>
                        </div>
                        <div className="mb-2 flex items-center justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => navigator.clipboard.writeText(tweet)}
                          >
                            Copy
                          </Button>
                        </div>
                        <p className="whitespace-pre-wrap">{tweet}</p>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>

              <Card className="futuristic-card">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Newsletter</CardTitle>
                      <CardDescription>Long-form summary formatted for email.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(newsletterScrollRef, "left")}
                      >
                        Left
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollSection(newsletterScrollRef, "right")}
                      >
                        Right
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    ref={newsletterScrollRef}
                    className="scrollbar-themed flex w-full gap-3 overflow-x-auto pb-2 snap-x snap-mandatory"
                  >
                    <div className="min-w-[26rem] flex-1 snap-start space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
                      {newsletterLines.map((line, index) => {
                        if (line.type === "divider") {
                          return <hr key={`line-${index}`} className="border-border" />;
                        }
                        if (line.type === "heading") {
                          return (
                            <h4 key={`line-${index}`} className="pt-2 text-base font-semibold">
                              {line.content}
                            </h4>
                          );
                        }
                        if (line.type === "bullet") {
                          return (
                            <p key={`line-${index}`} className="flex gap-2">
                              <span className="text-muted-foreground">•</span>
                              <span>{line.content}</span>
                            </p>
                          );
                        }
                        return line.content.trim() ? (
                          <p key={`line-${index}`} className="whitespace-pre-wrap">
                            {line.content}
                          </p>
                        ) : (
                          <div key={`line-${index}`} className="h-2" />
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
