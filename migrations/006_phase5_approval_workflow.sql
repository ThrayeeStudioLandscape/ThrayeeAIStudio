ALTER TABLE projects ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'draft'
  CHECK (workflow_status IN (
    'draft', 'uploaded', 'processing', 'ready-for-review',
    'changes-requested', 'approved', 'exported', 'published'
  ));

ALTER TABLE video_jobs ADD COLUMN workflow_key TEXT NOT NULL DEFAULT '';
UPDATE video_jobs SET workflow_key = 'video-existing:' || id WHERE workflow_key = '';

CREATE TABLE campaign_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE (campaign_id, revision_number)
);

ALTER TABLE marketing_campaigns ADD COLUMN current_revision_id TEXT
  REFERENCES campaign_revisions(id) ON DELETE SET NULL;

CREATE TABLE creative_exports (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id) ON DELETE RESTRICT,
  revision_id TEXT NOT NULL REFERENCES campaign_revisions(id) ON DELETE RESTRICT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type = 'image/png'),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL,
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  created_at TEXT NOT NULL
);

CREATE INDEX creative_exports_campaign_created_idx
  ON creative_exports(campaign_id, created_at DESC);

CREATE TABLE asset_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_type TEXT NOT NULL CHECK (asset_type IN (
    'photo-original', 'photo-processed', 'creative', 'video'
  )),
  asset_id TEXT NOT NULL,
  version_id TEXT NOT NULL UNIQUE,
  family_id TEXT NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'approved', 'rejected', 'changes_requested'
  )),
  storage_key TEXT,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER,
  width INTEGER,
  height INTEGER,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (family_id, version_number)
);

CREATE INDEX asset_reviews_owner_status_created_idx
  ON asset_reviews(owner_id, status, created_at DESC);
CREATE INDEX asset_reviews_project_created_idx
  ON asset_reviews(project_id, created_at DESC);
CREATE INDEX asset_reviews_family_version_idx
  ON asset_reviews(family_id, version_number DESC);

CREATE TABLE review_comments (
  id TEXT PRIMARY KEY NOT NULL,
  review_id TEXT NOT NULL REFERENCES asset_reviews(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
);

CREATE INDEX review_comments_review_created_idx
  ON review_comments(review_id, created_at);

INSERT INTO asset_reviews (
  id, project_id, owner_id, asset_type, asset_id, version_id, family_id,
  version_number, status, storage_key, filename, mime_type, size_bytes,
  width, height, created_at, updated_at, reviewed_at
)
SELECT
  'review-original-' || m.id, m.project_id, p.owner_id, 'photo-original',
  m.id, m.id, 'photo-original:' || m.id, 1, 'pending', m.storage_key,
  m.original_name, m.mime_type, m.size_bytes, m.width, m.height,
  m.created_at, m.created_at, NULL
FROM media m
JOIN projects p ON p.id = m.project_id
WHERE m.mime_type LIKE 'image/%' AND p.owner_id IS NOT NULL;

WITH completed_photos AS (
  SELECT
    j.id, j.project_id, j.media_id, p.owner_id, j.result_storage_key,
    j.result_mime_type,
    j.completed_at, j.approval_status,
    ROW_NUMBER() OVER (
      PARTITION BY j.media_id ORDER BY j.completed_at, j.created_at, j.id
    ) AS version_number
  FROM processing_jobs j
  JOIN projects p ON p.id = j.project_id
  WHERE j.status = 'completed'
    AND j.job_type = 'cleaning'
    AND j.result_storage_key IS NOT NULL
    AND j.media_id IS NOT NULL
    AND p.owner_id IS NOT NULL
)
INSERT INTO asset_reviews (
  id, project_id, owner_id, asset_type, asset_id, version_id, family_id,
  version_number, status, storage_key, filename, mime_type, size_bytes,
  width, height, metadata_json, created_at, updated_at, reviewed_at
)
SELECT
  'review-photo-' || j.id, j.project_id, j.owner_id, 'photo-processed',
  j.media_id, j.id, 'photo-processed:' || j.media_id, j.version_number,
  j.approval_status, j.result_storage_key, 'cleaned-' || m.original_name,
  COALESCE(j.result_mime_type, m.mime_type), NULL,
  NULL, NULL,
  json_object('processingJobId', j.id), j.completed_at, j.completed_at,
  CASE WHEN j.approval_status = 'pending' THEN NULL ELSE j.completed_at END
FROM completed_photos j
JOIN media m ON m.id = j.media_id;

WITH completed_videos AS (
  SELECT j.*, p.owner_id, p.name AS project_name
  FROM video_jobs j
  JOIN projects p ON p.id = j.project_id
  WHERE j.status = 'completed' AND j.result_storage_key IS NOT NULL
    AND p.owner_id IS NOT NULL
)
INSERT INTO asset_reviews (
  id, project_id, owner_id, asset_type, asset_id, version_id, family_id,
  version_number, status, storage_key, filename, mime_type, size_bytes,
  metadata_json, created_at, updated_at, reviewed_at
)
SELECT
  'review-video-' || id, project_id, owner_id, 'video', id, id,
  'video-existing:' || id, 1, review_status, result_storage_key,
  'thrayee-' || id || '.mp4', 'video/mp4', NULL,
  json_object('jobType', job_type, 'modelName', model_name, 'modelVersion', model_version),
  COALESCE(completed_at, created_at), updated_at,
  CASE WHEN review_status = 'pending' THEN NULL ELSE updated_at END
FROM completed_videos;

CREATE INDEX IF NOT EXISTS activity_logs_project_created_idx
  ON activity_logs(target_type, target_id, created_at DESC);

UPDATE projects SET workflow_status = 'uploaded'
WHERE EXISTS (SELECT 1 FROM media m WHERE m.project_id = projects.id)
  AND workflow_status = 'draft';

UPDATE projects SET workflow_status = 'ready-for-review'
WHERE EXISTS (
  SELECT 1 FROM asset_reviews r
  WHERE r.project_id = projects.id AND r.status = 'pending'
);
