# FlowPost

FlowPost turns technical content into a ready-to-publish social media waterfall: LinkedIn slides, Twitter threads, and newsletter summaries.

## Features

- Convert GitHub READMEs or raw markdown into multi-channel social outputs.
- Live pipeline dashboard with server-sent events and polling fallback.
- Worker pipeline that preserves code blocks and enforces parsing safety.
- Queue-backed processing via BullMQ and Redis stream bridge.

## Architecture

- Web + API Producer: Next.js App Router, Tailwind, Shadcn-style UI
- Queue + Orchestration: BullMQ + Redis stream `content-engine`
- Worker: FastAPI (Python)
- Data: Postgres + pgvector

## Repository Structure

```
apps/
  web/               # Next.js app + API routes
  worker/            # FastAPI worker
db/                  # Database schema
```

## Requirements

- Node.js 20+
- Python 3.11+
- Docker + Docker Compose

## Getting Started

### 1) Start Infrastructure

```bash
docker compose up -d
```

### 2) Start the Web App

```bash
cd apps/web
npm install
npm run dev
```

### 3) Start the Worker

```bash
cd apps/worker
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

### 4) Open the App

Visit http://localhost:3000.

## Environment Variables

Copy `.env.example` into your environment and set the following for both services:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `REDIS_URL`
- `DATABASE_URL`

### Model Mode Behavior

- If `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are present, the worker uses the APIs.
- If either key is missing, the worker falls back to mock mode.
- If Redis or BullMQ is unavailable, the web API returns a direct-mode response.

## API

### POST /api/repurpose

Accepts a GitHub URL or raw markdown and returns a job id. When queue infrastructure is unavailable, a direct-mode response is returned.

Example body:

```json
{
  "githubUrl": "https://github.com/owner/repo",
  "stylePreset": "founder",
  "audience": "engineers",
  "length": "medium"
}
```

Direct-mode response example:

```json
{
  "jobId": "direct-1700000000000",
  "mode": "direct",
  "result": {
    "linkedin_carousel": [{ "text": "...", "image_prompt": "..." }],
    "twitter_thread": ["..."],
    "newsletter_summary": "..."
  }
}
```

### GET /api/jobs/:jobId/events

Server-sent events stream for real-time pipeline updates.

Example:

```bash
curl -N http://localhost:3000/api/jobs/<jobId>/events
```

### GET /api/jobs/:jobId/status

Polling endpoint that returns job status and final output.

## Output Schema

- `linkedin_carousel`: array of `{ text, image_prompt }`
- `twitter_thread`: string array (max 280 chars each)
- `newsletter_summary`: markdown string

## Troubleshooting

- If you always see mock outputs, verify API keys are set for the worker process.
- If jobs stay queued, confirm Redis is running and the worker is connected.
- If direct mode is returned, check Redis or BullMQ connectivity.

## Notes

- The producer uses BullMQ for orchestration and Redis stream as the bridge to the Python worker.
- Worker status/results are stored in Redis keys (`job:<id>:status`, `job:<id>:result`) and persisted in Postgres.
- For semantic style matching, add embeddings write path into `style_embedding` (schema scaffolded).

## License

MIT (update if different).
