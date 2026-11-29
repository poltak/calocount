CREATE TABLE `day_calorie_targets` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_key` text NOT NULL,
  `logical_date` text NOT NULL,
  `daily_calorie_target` integer NOT NULL,
  `created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
CREATE UNIQUE INDEX `day_calorie_targets_owner_date_idx`
  ON `day_calorie_targets` (`owner_key`, `logical_date`);
