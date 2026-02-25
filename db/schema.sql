CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS repurpose_jobs (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_ref TEXT,
  result_json JSONB,
  status TEXT NOT NULL DEFAULT 'queued',
  style_embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_repurpose_jobs_status ON repurpose_jobs(status);
CREATE INDEX IF NOT EXISTS idx_repurpose_jobs_created_at ON repurpose_jobs(created_at DESC);
