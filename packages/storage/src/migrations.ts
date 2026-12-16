/**
 * Forward-only migrations. The canonical Phase 0 artefact is
 * docs/phase-0/schema.sql; this is the executable copy the SQLite adapter runs.
 * The Dexie adapter mirrors the same logical tables in its own version block.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

const V1 = `
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  position TEXT NOT NULL,
  preferences_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(preferences_json)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX IF NOT EXISTS ix_folders_workspace ON folders(workspace_id, parent_id, position);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  editor_type TEXT NOT NULL DEFAULT 'rich' CHECK (editor_type IN ('rich','code','plain')),
  language TEXT,
  rev INTEGER NOT NULL DEFAULT 1,
  body_state TEXT NOT NULL DEFAULT 'clean' CHECK (body_state IN ('clean','dirty','recovering')),
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0,1)),
  is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0,1)),
  last_opened_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS ix_documents_tree ON documents(workspace_id, folder_id, deleted_at);
CREATE INDEX IF NOT EXISTS ix_documents_updated ON documents(updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS document_bodies (
  document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  body_text TEXT,
  body_rich_json TEXT,
  format TEXT NOT NULL CHECK (format IN ('text','rich')),
  rich_stale INTEGER NOT NULL DEFAULT 0 CHECK (rich_stale IN (0,1)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS document_preferences (
  document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  background_json TEXT CHECK (background_json IS NULL OR json_valid(background_json)),
  font_family TEXT,
  font_size_px REAL,
  font_weight INTEGER,
  font_color TEXT,
  heading_colors_json TEXT CHECK (heading_colors_json IS NULL OR json_valid(heading_colors_json)),
  line_height REAL,
  letter_spacing_px REAL,
  paragraph_spacing_px REAL,
  text_align TEXT,
  editor_theme TEXT,
  word_wrap INTEGER,
  custom_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(custom_json)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS document_revisions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  body_text TEXT,
  body_rich_json TEXT,
  format TEXT NOT NULL CHECK (format IN ('text','rich')),
  reason TEXT NOT NULL CHECK (reason IN ('autosave','close','manual','import','restore','recovery')),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_revisions_doc_rev ON document_revisions(document_id, rev);

CREATE TABLE IF NOT EXISTS tab_groups (
  id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color_hex TEXT NOT NULL CHECK (color_hex GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
  color_token TEXT,
  icon TEXT,
  position TEXT NOT NULL,
  collapsed INTEGER NOT NULL DEFAULT 0 CHECK (collapsed IN (0,1)),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_tab_groups_default
  ON tab_groups(COALESCE(workspace_id,'')) WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS open_sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'session',
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  window_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(window_json)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_open_sessions_active ON open_sessions(is_active) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS tabs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES open_sessions(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  group_id TEXT REFERENCES tab_groups(id) ON DELETE SET NULL,
  position TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  editor_type TEXT NOT NULL DEFAULT 'rich' CHECK (editor_type IN ('rich','code','plain')),
  cursor_json TEXT,
  scroll_top REAL NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 0 CHECK (dirty IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_tabs_session ON tabs(session_id, group_id, position);

CREATE TABLE IF NOT EXISTS user_preferences (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS edit_journal (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  body_text TEXT,
  body_rich_json TEXT,
  format TEXT NOT NULL CHECK (format IN ('text','rich')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (document_id, seq)
);
`;

const V2 = `
CREATE TABLE IF NOT EXISTS attachment_bytes (
  attachment_id TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,
  bytes         BLOB NOT NULL
);
`;

const V4 = `
CREATE TABLE IF NOT EXISTS sync_devices (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  platform     TEXT NOT NULL CHECK (platform IN ('web','windows')),
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_operations (
  id           TEXT PRIMARY KEY,
  device_id    TEXT NOT NULL REFERENCES sync_devices(id) ON DELETE CASCADE,
  entity       TEXT NOT NULL CHECK (entity IN ('workspace','folder','document','document_body','document_preferences','tab_group','attachment')),
  entity_id    TEXT NOT NULL,
  op           TEXT NOT NULL CHECK (op IN ('upsert','delete')),
  base_rev     INTEGER,
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','acked','failed')),
  error        TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sync_ops_pending ON sync_operations(status, created_at) WHERE status IN ('pending','failed');
`;

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: '0001_initial', sql: V1 },
  { version: 2, name: '0002_attachment_bytes', sql: V2 },
  { version: 3, name: '0003_sync_outbox', sql: V4 },
];
