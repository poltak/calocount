CREATE TABLE skipped_days (
  id TEXT PRIMARY KEY NOT NULL,
  owner_key TEXT NOT NULL,
  logical_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (owner_key, logical_date)
);
