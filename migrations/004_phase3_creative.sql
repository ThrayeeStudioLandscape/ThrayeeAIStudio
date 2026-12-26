CREATE TABLE IF NOT EXISTS brand_settings (
  owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand_name TEXT NOT NULL DEFAULT 'Thrayee Studio' CHECK (brand_name = 'Thrayee Studio'),
  logo_storage_key TEXT UNIQUE,
  logo_mime_type TEXT CHECK (logo_mime_type IS NULL OR logo_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  primary_color TEXT NOT NULL DEFAULT '#355a43' CHECK (length(primary_color) = 7),
  secondary_color TEXT NOT NULL DEFAULT '#eaf0e8' CHECK (length(secondary_color) = 7),
  accent_color TEXT NOT NULL DEFAULT '#a18d58' CHECK (length(accent_color) = 7),
  background_color TEXT NOT NULL DEFAULT '#f7f7f3' CHECK (length(background_color) = 7),
  font_family TEXT NOT NULL DEFAULT 'Manrope' CHECK (font_family IN ('Manrope', 'DM Sans', 'Georgia', 'Playfair Display')),
  phone TEXT NOT NULL DEFAULT '+91 96769 43498' CHECK (length(phone) BETWEEN 1 AND 40),
  email TEXT NOT NULL DEFAULT 'shruthi@thrayeestudio.in' CHECK (length(email) BETWEEN 3 AND 254),
  website TEXT NOT NULL DEFAULT 'https://thrayeestudio.in' CHECK (length(website) BETWEEN 8 AND 300),
  location TEXT NOT NULL DEFAULT 'Hyderabad, India' CHECK (length(location) BETWEEN 1 AND 120),
  standard_cta TEXT NOT NULL DEFAULT 'Begin your landscape story.' CHECK (length(standard_cta) BETWEEN 1 AND 160),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creative_templates (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  format TEXT NOT NULL CHECK (format IN (
    'instagram-portrait', 'instagram-story', 'instagram-square',
    'youtube-thumbnail', 'youtube-community', 'carousel', 'before-after'
  )),
  layout_json TEXT NOT NULL CHECK (json_valid(layout_json)),
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, name)
);

INSERT OR IGNORE INTO creative_templates (id, name, format, layout_json, is_builtin, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000101', 'Rooted Editorial', 'instagram-portrait', '{"headlineX":0.08,"headlineY":0.78,"headlineSize":64,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000102', 'Garden Notes', 'instagram-story', '{"headlineX":0.1,"headlineY":0.83,"headlineSize":68,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000103', 'Quiet Geometry', 'instagram-square', '{"headlineX":0.07,"headlineY":0.8,"headlineSize":58,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000104', 'Landscape Feature', 'youtube-thumbnail', '{"headlineX":0.06,"headlineY":0.82,"headlineSize":72,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000105', 'Community Garden', 'youtube-community', '{"headlineX":0.08,"headlineY":0.78,"headlineSize":58,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000106', 'Living Sequence', 'carousel', '{"headlineX":0.08,"headlineY":0.78,"headlineSize":64,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000107', 'Before / After', 'before-after', '{"headlineX":0.07,"headlineY":0.84,"headlineSize":60,"alignment":"left","overlayOpacity":0.16}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

CREATE INDEX IF NOT EXISTS creative_templates_owner_updated_idx
  ON creative_templates(owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  template_id TEXT REFERENCES creative_templates(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'youtube')),
  format TEXT NOT NULL CHECK (format IN (
    'instagram-portrait', 'instagram-story', 'instagram-square',
    'youtube-thumbnail', 'youtube-community', 'carousel', 'before-after'
  )),
  headline TEXT NOT NULL DEFAULT '' CHECK (length(headline) <= 180),
  caption TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 5000),
  hashtags TEXT NOT NULL DEFAULT '' CHECK (length(hashtags) <= 2000),
  youtube_hashtags TEXT NOT NULL DEFAULT '' CHECK (length(youtube_hashtags) <= 2000),
  cta TEXT NOT NULL DEFAULT '' CHECK (length(cta) <= 300),
  project_description TEXT NOT NULL DEFAULT '' CHECK (length(project_description) <= 5000),
  ad_copy TEXT NOT NULL DEFAULT '' CHECK (length(ad_copy) <= 5000),
  seo_description TEXT NOT NULL DEFAULT '' CHECK (length(seo_description) <= 5000),
  youtube_title TEXT NOT NULL DEFAULT '' CHECK (length(youtube_title) <= 120),
  youtube_description TEXT NOT NULL DEFAULT '' CHECK (length(youtube_description) <= 5000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'exported', 'archived')),
  image_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(image_refs_json)),
  layout_json TEXT NOT NULL CHECK (json_valid(layout_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS marketing_campaigns_owner_updated_idx
  ON marketing_campaigns(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS marketing_campaigns_project_idx
  ON marketing_campaigns(project_id, created_at DESC);
