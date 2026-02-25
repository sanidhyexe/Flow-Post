# FlowPost (Foundational Scaffold)

FlowPost repurposes GitHub READMEs / technical markdown into a social media waterfall:

- LinkedIn carousel
- Twitter thread
- Newsletter summary

## Stack

- Frontend + API Producer: Next.js 15 (App Router), Tailwind, Shadcn-style primitives
- Queue + Orchestration: BullMQ + Redis stream bridge (`content-engine`)
- Worker: FastAPI (Python)
- Data: PostgreSQL + pgvector

## Implemented Components

1. `POST /api/repurpose`
   - Accepts `githubUrl` or `markdown`
   - Validates payload with Zod
   - Enqueues job in BullMQ queue `content-engine`
   - Mirrors payload to Redis stream `content-engine` for Python worker

2. FastAPI worker
   - Consumes `content-engine` Redis stream (consumer group)
   - Scrapes/cleans source with BeautifulSoup + markdownify
   - Dual-model flow:
     - Claude 3.5/4 equivalent endpoint for technical extraction
     - GPT-4o/5 equivalent endpoint for social hook generation
   - `CodeAwareFilter` protects fenced code blocks from any mutation and validates parseability for Python code via `ast`

3. Waterfall output schema
   - `linkedin_carousel`: `[{ text, image_prompt }]`
   - `twitter_thread`: `string[]` with max 280 chars each
   - `newsletter_summary`: markdown string

4. Live pipeline dashboard
   - SSE endpoint `/api/jobs/:jobId/events`
   - Polling fallback endpoint `/api/jobs/:jobId/status`
   - Prevents request timeout for long-running jobs

## Run Locally

1. Start infra:

   ```bash
   docker compose up -d
   ```

2. Web app:

   ```bash
   cd apps/web
   npm install
   npm run dev
   ```

3. Worker:

   ```bash
   cd apps/worker
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8001
   ```

4. Env setup:
   - Copy `.env.example` values into your runtime env for both services
   - Set `OPENAI_API_KEY` and `ANTHROPIC_API_KEY`

## Notes

- The producer uses BullMQ for orchestration and Redis stream as the interop bridge to the Python worker.
- Worker status/result are written to Redis keys (`job:<id>:status`, `job:<id>:result`) and persisted in Postgres.
- For true semantic style matching, add embeddings write path into `style_embedding` (currently scaffolded schema only).
