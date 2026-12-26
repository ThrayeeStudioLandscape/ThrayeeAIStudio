ALTER TABLE processing_jobs ADD COLUMN stage TEXT NOT NULL DEFAULT 'cleaning'
  CHECK (stage IN ('analysis', 'cleaning'));
ALTER TABLE processing_jobs ADD COLUMN parent_job_id TEXT REFERENCES processing_jobs(id) ON DELETE SET NULL;
ALTER TABLE processing_jobs ADD COLUMN provider_job_id TEXT;
ALTER TABLE processing_jobs ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE processing_jobs ADD COLUMN mask_edits_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE processing_jobs ADD COLUMN model_name TEXT;
ALTER TABLE processing_jobs ADD COLUMN model_version TEXT;
ALTER TABLE processing_jobs ADD COLUMN analysis_storage_key TEXT;
ALTER TABLE processing_jobs ADD COLUMN analysis_mime_type TEXT;
ALTER TABLE processing_jobs ADD COLUMN mask_storage_key TEXT;
ALTER TABLE processing_jobs ADD COLUMN mask_mime_type TEXT;
ALTER TABLE processing_jobs ADD COLUMN result_storage_key TEXT;
ALTER TABLE processing_jobs ADD COLUMN result_mime_type TEXT;
ALTER TABLE processing_jobs ADD COLUMN completed_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE processing_jobs ADD COLUMN approved_at TEXT;

CREATE INDEX IF NOT EXISTS processing_jobs_media_created_idx
  ON processing_jobs(media_id, created_at DESC);
CREATE INDEX IF NOT EXISTS processing_jobs_parent_idx
  ON processing_jobs(parent_job_id);

CREATE TABLE IF NOT EXISTS processing_job_logs (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('info', 'warning', 'error')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS processing_job_logs_job_created_idx
  ON processing_job_logs(job_id, created_at);
