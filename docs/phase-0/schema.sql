-- NOTO Phase 0 - local store schema (SQLite dialect, desktop)
-- Forward-only migrations, one numbered file each, applied in a transaction
-- and recorded in schema_migrations. The web adapter (Dexie/IndexedDB)
-- mirrors these tables 1:1 as object stores; this logical schema is the
-- contract between the two adapters.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL,
  applied_at INTEGER NOT NULL
);

-- 13.1 Workspace
CREATE TABLE workspaces (
  id               TEXT    PRIMARY KEY,            -- ULID, generated on the client
  name             TEXT    NOT NULL,
  icon             TEXT,                           -- lucide icon name, never markup
  position         TEXT    NOT NULL,               -- fractional index
  preferences_json TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(preferences_json)),
  created_at       INTEGER NOT NULL,               -- epoch ms UTC
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER                         -- tombstone for sync
);

-- 13.2 Folder (nested; cycles rejected in the app layer before write)
CREATE TABLE folders (
  id           TEXT    PRIMARY KEY,
  workspace_id TEXT    NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  parent_id    TEXT    REFERENCES folders(id) ON DELETE CASCADE,
  name         TEXT    NOT NULL,
  position     TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX ix_folders_workspace ON folders(workspace_id, parent_id, position);
CREATE UNIQUE INDEX ux_folders_sibling_name
  ON folders(COALESCE(workspace_id,''), COALESCE(parent_id,''), name)
  WHERE deleted_at IS NULL;

-- 13.3 Document (metadata only: bodies live in document_bodies, so listing
-- hundreds of tabs never loads document text)
CREATE TABLE documents (
  id             TEXT    PRIMARY KEY,
  workspace_id   TEXT    REFERENCES workspaces(id) ON DELETE SET NULL,
  folder_id      TEXT    REFERENCES folders(id)    ON DELETE SET NULL,
  title          TEXT    NOT NULL DEFAULT '',
  editor_type    TEXT    NOT NULL DEFAULT 'rich' CHECK (editor_type IN ('rich','code','plain')),
  language       TEXT,                             -- CodeMirror language id for code docs
  rev            INTEGER NOT NULL DEFAULT 1,       -- bumped on every body write
  body_state     TEXT    NOT NULL DEFAULT 'clean' CHECK (body_state IN ('clean','dirty','recovering')),
  is_favorite    INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0,1)),
  is_pinned      INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0,1)),
  last_opened_at INTEGER,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER
);
CREATE INDEX ix_documents_tree ON documents(workspace_id, folder_id, deleted_at);
CREATE INDEX ix_documents_recent ON documents(last_opened_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ix_documents_updated ON documents(updated_at DESC) WHERE deleted_at IS NULL;

-- 13.3b Document bodies: the two representations a document can have.
-- format says which one is authoritative. rich_stale = 1 means the rich
-- snapshot no longer matches body_text (the document was edited in code
-- mode), so switching back to rich must ask before discarding the snapshot.
CREATE TABLE document_bodies (
  document_id    TEXT    PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  body_text      TEXT,                             -- plain text / code source
  body_rich_json TEXT,                             -- Tiptap JSON, schema-validated on read
  format         TEXT    NOT NULL CHECK (format IN ('text','rich')),
  rich_stale     INTEGER NOT NULL DEFAULT 0 CHECK (rich_stale IN (0,1)),
  updated_at     INTEGER NOT NULL
);

-- 13.3c Per-document preferences (13: DocumentPreferences)
CREATE TABLE document_preferences (
  document_id         TEXT    PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  background_json     TEXT    CHECK (background_json IS NULL OR json_valid(background_json)),
  font_family         TEXT,
  font_size_px        REAL,
  font_weight         INTEGER,
  font_color          TEXT,
  heading_colors_json TEXT    CHECK (heading_colors_json IS NULL OR json_valid(heading_colors_json)),
  line_height         REAL,
  letter_spacing_px   REAL,
  paragraph_spacing_px REAL,
  text_align          TEXT    CHECK (text_align IS NULL OR text_align IN ('left','center','right','justify')),
  editor_theme        TEXT,
  word_wrap           INTEGER CHECK (word_wrap IS NULL OR word_wrap IN (0,1)),
  custom_json         TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(custom_json)),
  updated_at          INTEGER NOT NULL
);

-- 13.4 Attachment (bytes on disk / in IndexedDB, metadata here)
CREATE TABLE attachments (
  id          TEXT    PRIMARY KEY,
  document_id TEXT    NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  filename    TEXT    NOT NULL,
  mime_type   TEXT    NOT NULL,
  byte_size   INTEGER NOT NULL,
  sha256      TEXT    NOT NULL,                    -- content address, dedupes identical files
  storage_key TEXT    NOT NULL,                    -- attachments/<sha256> on desktop, blob key on web
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);
CREATE INDEX ix_attachments_document ON attachments(document_id) WHERE deleted_at IS NULL;

-- 13.5 Revision history
CREATE TABLE document_revisions (
  id             TEXT    PRIMARY KEY,
  document_id    TEXT    NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  rev            INTEGER NOT NULL,
  body_text      TEXT,
  body_rich_json TEXT,
  format         TEXT    NOT NULL CHECK (format IN ('text','rich')),
  reason         TEXT    NOT NULL CHECK (reason IN ('autosave','close','manual','import','restore','recovery')),
  created_at     INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_revisions_doc_rev ON document_revisions(document_id, rev);
CREATE INDEX ix_revisions_recent ON document_revisions(document_id, created_at DESC);

-- 4 / 13 TabGroup
CREATE TABLE tab_groups (
  id           TEXT    PRIMARY KEY,
  workspace_id TEXT    REFERENCES workspaces(id) ON DELETE CASCADE, -- NULL = global group
  name         TEXT    NOT NULL,
  color_hex    TEXT    NOT NULL CHECK (color_hex GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
  color_token  TEXT,                               -- palette token, e.g. 'blue', NULL for custom hex
  icon         TEXT,                               -- lucide icon name
  position     TEXT    NOT NULL,
  collapsed    INTEGER NOT NULL DEFAULT 0 CHECK (collapsed IN (0,1)),
  pinned       INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  is_default   INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER
);
CREATE INDEX ix_tab_groups_workspace ON tab_groups(workspace_id, position) WHERE deleted_at IS NULL;
-- at most one default group per workspace (and one global default)
CREATE UNIQUE INDEX ux_tab_groups_default
  ON tab_groups(COALESCE(workspace_id,''))
  WHERE is_default = 1 AND deleted_at IS NULL;

-- 13.6 Open session (window state + which session is restored on boot)
CREATE TABLE open_sessions (
  id           TEXT    PRIMARY KEY,
  name         TEXT    NOT NULL DEFAULT 'session',
  is_active    INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  window_json  TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(window_json)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_open_sessions_active ON open_sessions(is_active) WHERE is_active = 1;

-- 13.7 Tab
CREATE TABLE tabs (
  id          TEXT    PRIMARY KEY,
  session_id  TEXT    NOT NULL REFERENCES open_sessions(id) ON DELETE CASCADE,
  document_id TEXT    NOT NULL REFERENCES documents(id)    ON DELETE CASCADE,
  group_id    TEXT    REFERENCES tab_groups(id) ON DELETE SET NULL,
  position    TEXT    NOT NULL,
  pinned      INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  editor_type TEXT    NOT NULL DEFAULT 'rich' CHECK (editor_type IN ('rich','code','plain')),
  cursor_json TEXT    CHECK (cursor_json IS NULL OR json_valid(cursor_json)),
  scroll_top  REAL    NOT NULL DEFAULT 0,
  dirty       INTEGER NOT NULL DEFAULT 0 CHECK (dirty IN (0,1)),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX ix_tabs_session ON tabs(session_id, group_id, position);
CREATE INDEX ix_tabs_document ON tabs(document_id);

-- 13.8 User preferences (validated per key by Zod, not by the DB)
CREATE TABLE user_preferences (
  key        TEXT    PRIMARY KEY,
  value_json TEXT    NOT NULL CHECK (json_valid(value_json)),
  updated_at INTEGER NOT NULL
);

-- 13.9 Sync device / 13.10 Sync operation (outbox + inbox log)
CREATE TABLE sync_devices (
  id           TEXT    PRIMARY KEY,
  name         TEXT    NOT NULL,
  platform     TEXT    NOT NULL CHECK (platform IN ('web','windows')),
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL
);

CREATE TABLE sync_operations (
  id           TEXT    PRIMARY KEY,
  device_id    TEXT    NOT NULL REFERENCES sync_devices(id) ON DELETE CASCADE,
  entity       TEXT    NOT NULL CHECK (entity IN ('workspace','folder','document','document_body','document_preferences','tab_group','attachment')),
  entity_id    TEXT    NOT NULL,
  op           TEXT    NOT NULL CHECK (op IN ('upsert','delete')),
  base_rev     INTEGER,
  payload_json TEXT    CHECK (payload_json IS NULL OR json_valid(payload_json)),
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','acked','failed')),
  error        TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX ix_sync_ops_pending ON sync_operations(status, created_at) WHERE status IN ('pending','failed');

-- 14 Crash recovery journal: written synchronously-ish while a document is
-- dirty, truncated on a clean save. On boot any rows here mean the previous
-- run died mid-edit, and the recovery prompt reads from them.
CREATE TABLE edit_journal (
  document_id    TEXT    NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  seq            INTEGER NOT NULL,
  body_text      TEXT,
  body_rich_json TEXT,
  format         TEXT    NOT NULL CHECK (format IN ('text','rich')),
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (document_id, seq)
);

-- 11 Workspace search: FTS5 maintained by the app on save (no triggers, so the
-- same code path feeds Dexie's search index on web). remove_diacritics=2 makes
-- Arabic alef/hamza and tashkeel differences match.
CREATE VIRTUAL TABLE document_search USING fts5(
  title,
  body_text,
  tokenize = 'unicode61 remove_diacritics 2'
);

INSERT INTO schema_migrations (version, name, applied_at)
VALUES (1, '0001_initial', CAST(strftime('%s','now') AS INTEGER) * 1000);
