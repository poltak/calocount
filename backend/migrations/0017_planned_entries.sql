CREATE TABLE `planned_entries` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_key` text NOT NULL,
  `logical_date` text NOT NULL,
  `snapshot_json` text NOT NULL,
  `caption` text DEFAULT '' NOT NULL,
  `meal_type` text,
  `total_calories` real DEFAULT 0 NOT NULL,
  `total_protein_g` real DEFAULT 0 NOT NULL,
  `total_carbs_g` real DEFAULT 0 NOT NULL,
  `total_fat_g` real DEFAULT 0 NOT NULL,
  `saved_entry_id` text,
  `request_id` text,
  `revision` integer DEFAULT 1 NOT NULL,
  `created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
CREATE INDEX `planned_entries_owner_date_idx` ON `planned_entries` (`owner_key`, `logical_date`);
CREATE UNIQUE INDEX `planned_entries_owner_request_idx` ON `planned_entries` (`owner_key`, `request_id`);
