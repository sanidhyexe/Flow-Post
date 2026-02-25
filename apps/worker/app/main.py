import asyncio
import json
import os
import re
from contextlib import asynccontextmanager

from fastapi import FastAPI
from redis.asyncio import Redis

from app.models.schema import JobPayload
from app.services.content_ingestion import ingest_source
from app.services.model_router import ModelRouter
from app.services.store import init_db, upsert_job_status
from app.utils.code_aware_filter import CodeAwareFilter

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
QUEUE_STREAM = "content-engine"
CONSUMER_GROUP = "content-engine-worker"
CONSUMER_NAME = os.getenv("WORKER_NAME", "py-worker-1")

redis = Redis.from_url(REDIS_URL, decode_responses=True)
model_router = ModelRouter()
code_filter = CodeAwareFilter()


async def publish_event(job_id: str, step: str, message: str) -> None:
    await redis.publish(
        f"job:{job_id}:events",
        json.dumps({"step": step, "message": message, "ts": __import__("datetime").datetime.utcnow().isoformat()}),
    )


def extract_markdown_from_github_url(url: str) -> str | None:
    pattern = r"https://github.com/(?P<owner>[^/]+)/(?P<repo>[^/#]+)"
    matched = re.search(pattern, url)
    if not matched:
        return None
    owner = matched.group("owner")
    repo = matched.group("repo")
    return f"https://raw.githubusercontent.com/{owner}/{repo}/refs/heads/main/README.md"


async def process_job(job: JobPayload) -> None:
    source_ref = job.githubUrl if job.sourceType == "github_url" else "inline-markdown"
    upsert_job_status(job.id, job.sourceType, source_ref, "processing")
    await redis.set(f"job:{job.id}:status", "processing")

    await publish_event(job.id, "step-1", "Step 1: Parsing code and content...")
    content = await ingest_source(job.sourceType, job.githubUrl, job.markdown)

    if job.githubUrl:
        raw_candidate = extract_markdown_from_github_url(job.githubUrl)
        if raw_candidate:
            try:
                import httpx

                async with httpx.AsyncClient(timeout=20) as client:
                    response = await client.get(raw_candidate)
                    if response.status_code == 200 and response.text.strip():
                        content = response.text
            except Exception:
                pass

    directive_content = code_filter.inject_non_editable_directive(content)

    await publish_event(job.id, "step-2", "Step 2: Technical extraction with Claude...")
    extracted = await model_router.technical_extraction(directive_content)
    code_filter.assert_preserved(content, extracted)

    await publish_event(job.id, "step-3", "Step 3: Generating hooks with GPT...")
    waterfall = await model_router.social_hook_generation(
        extracted,
        style_preset=job.stylePreset,
        audience=job.audience,
        length=job.length,
        source_url=job.githubUrl,
    )

    payload = waterfall.model_dump()
    await redis.set(f"job:{job.id}:result", json.dumps(payload), ex=60 * 60 * 24)
    await redis.set(f"job:{job.id}:status", "completed", ex=60 * 60 * 24)
    upsert_job_status(job.id, job.sourceType, source_ref, "completed", payload)

    await publish_event(job.id, "completed", "Pipeline complete.")


async def worker_loop() -> None:
    try:
        await redis.xgroup_create(name=QUEUE_STREAM, groupname=CONSUMER_GROUP, id="$", mkstream=True)
    except Exception as exc:
        if "BUSYGROUP" not in str(exc):
            raise

    while True:
        events = await redis.xreadgroup(
            groupname=CONSUMER_GROUP,
            consumername=CONSUMER_NAME,
            streams={QUEUE_STREAM: ">"},
            count=1,
            block=5000,
        )

        if not events:
            await asyncio.sleep(0.2)
            continue

        for _, entries in events:
            for stream_id, fields in entries:
                job = JobPayload(
                    id=fields["jobId"],
                    sourceType=fields["sourceType"],
                    githubUrl=fields.get("githubUrl"),
                    markdown=fields.get("markdown"),
                    stylePreset=fields.get("stylePreset") or None,
                    audience=fields.get("audience") or None,
                    length=fields.get("length") or None,
                )

                try:
                    await process_job(job)
                    await redis.xack(QUEUE_STREAM, CONSUMER_GROUP, stream_id)
                except Exception as exc:
                    await redis.set(f"job:{job.id}:status", "failed", ex=60 * 60 * 24)
                    await publish_event(job.id, "failed", f"Pipeline failed: {exc}")
                    upsert_job_status(job.id, job.sourceType, job.githubUrl, "failed", {"error": str(exc)})
                    await redis.xack(QUEUE_STREAM, CONSUMER_GROUP, stream_id)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    task = asyncio.create_task(worker_loop())
    try:
        yield
    finally:
        task.cancel()
        await redis.close()


app = FastAPI(lifespan=lifespan, title="TechFlow Worker")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
