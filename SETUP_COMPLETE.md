# FlowPost SaaS - Setup Complete! 🎉

## ✅ Infrastructure Status

All services are running:

- **Redis**: `flowpost-redis` on port 6379 (Up 5+ minutes)
- **PostgreSQL**: `flowpost-postgres` on port 5432 (Up 2+ minutes)
- **Database Schema**: Initialized with pgvector extension and repurpose_jobs table
- **Python Worker**: Running on http://localhost:8001 (health check: OK)
- **Next.js Frontend**: Running on http://localhost:3000

## ⚠️ IMPORTANT: Add Your API Keys

The worker needs API keys to function. Edit the `.env` file in the project root:

```bash
# Open .env file and replace the placeholder values:
ANTHROPIC_API_KEY=sk-ant-xxxxx...  # Your Anthropic API key
OPENAI_API_KEY=sk-xxxxx...          # Your OpenAI API key
```

After adding your keys, restart the Python worker:

```bash
# Find the worker process
ps aux | grep uvicorn

# Kill it (use the process ID from above)
kill <PID>

# Restart with new keys
cd apps/worker
. .venv/bin/activate
export $(cat ../../.env | xargs)
uvicorn app.main:app --reload --port 8001
```

## 🚀 Usage

1. **Access the Dashboard**: http://localhost:3000/dashboard
2. **Submit a GitHub Repository URL**: Example: `https://github.com/owner/repo`
3. **Watch Live Pipeline**: Real-time SSE events show progress
4. **View Results**: LinkedIn carousel, Twitter thread, and Newsletter summary

## 📁 Project Structure

```
.
├── apps/
│   ├── web/               # Next.js 15 frontend
│   │   ├── app/
│   │   │   ├── api/       # API routes (repurpose, events, status)
│   │   │   └── dashboard/ # Dashboard UI
│   │   ├── lib/           # Redis, Queue, Schema utilities
│   │   └── types/         # TypeScript declarations
│   └── worker/            # Python FastAPI worker
│       └── app/
│           ├── services/  # AI processing (ModelRouter, ContentIngestion)
│           └── utils/     # CodeAwareFilter
├── db/
│   └── schema.sql         # PostgreSQL schema with pgvector
├── docker-compose.yml     # Redis + Postgres services
└── .env                   # Environment variables

```

## 🔧 Architecture Flow

1. **User submits** GitHub URL or markdown via dashboard
2. **Next.js API** (`/api/repurpose`) enqueues job to BullMQ → Redis stream
3. **Python worker** consumes from Redis stream `content-engine`
4. **AI Processing**:
   - Step 1: Scrape/parse content with CodeAwareFilter protection
   - Step 2: Technical extraction with Claude (`claude-3-5-sonnet-latest`)
   - Step 3: Social hook generation with GPT (`gpt-4o`)
5. **Results published** via SSE to dashboard in real-time
6. **Output displayed** as waterfall: LinkedIn carousel + Twitter thread + Newsletter

## 🐛 Troubleshooting

### Worker Not Processing Jobs

Check worker logs:

```bash
cd apps/worker
tail -f logs/worker.log  # If logging configured
```

### Redis Connection Errors

Verify Redis is running:

```bash
sudo docker ps | grep flowpost-redis
redis-cli ping  # Should return PONG
```

### Database Connection Errors

Check Postgres:

```bash
sudo docker ps | grep flowpost-postgres
sudo docker exec -it flowpost-postgres psql -U postgres -d flowpost -c "\\dt"
```

### API Keys Not Working

Ensure keys are exported in worker environment:

```bash
cd apps/worker
. .venv/bin/activate
echo $ANTHROPIC_API_KEY  # Should show your key
echo $OPENAI_API_KEY     # Should show your key
```

## 📊 Monitoring

- **Worker Health**: http://localhost:8001/health
- **Next.js Ready**: http://localhost:3000
- **Dashboard**: http://localhost:3000/dashboard
- **Docker Containers**: `sudo docker ps`
- **Redis Streams**: `redis-cli XINFO STREAM content-engine`

## 🎯 Next Steps

1. **Add your API keys** to `.env`
2. **Restart the worker** with the new keys
3. **Test the full pipeline**:
   - Go to http://localhost:3000/dashboard
   - Submit a GitHub repo (e.g., `https://github.com/vercel/next.js`)
   - Watch the live events as AI processes the README
   - View the formatted output for LinkedIn, Twitter, and Newsletter

Enjoy FlowPost! 🚀
