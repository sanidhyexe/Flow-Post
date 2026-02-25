import json
import os
from typing import Any

import psycopg
from psycopg.rows import dict_row

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/techflow")


def init_db() -> None:
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS repurpose_jobs (
                  id TEXT PRIMARY KEY,
                  source_type TEXT NOT NULL,
                  source_ref TEXT,
                  result_json JSONB,
                  status TEXT NOT NULL DEFAULT 'queued',
                  style_embedding vector(1536),
                  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        conn.commit()


def upsert_job_status(job_id: str, source_type: str, source_ref: str | None, status: str, result: dict[str, Any] | None = None) -> None:
    with psycopg.connect(DATABASE_URL, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO repurpose_jobs (id, source_type, source_ref, status, result_json)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (id)
                DO UPDATE SET
                  status = EXCLUDED.status,
                  result_json = COALESCE(EXCLUDED.result_json, repurpose_jobs.result_json),
                  updated_at = NOW()
                """,
                (job_id, source_type, source_ref, status, json.dumps(result) if result else None),
            )
        conn.commit()
