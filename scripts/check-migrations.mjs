import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  branchMigrations,
  migrationRoot,
  migrations,
  tablesOf,
} from "./migration-files.mjs";

const added = new Set(branchMigrations());
const created = new Map();
const db = new DatabaseSync(":memory:");
try {
  for (const file of migrations()) {
    const sql = readFileSync(join(migrationRoot, file), "utf8");
    if (added.has(file)) {
      const { creates, changes } = tablesOf(sql);
      for (const name of changes) {
        if (created.has(name)) {
          throw new Error(
            `${file} changes ${name}. Move the change into ${created.get(name)}.`,
          );
        }
      }
      for (const name of creates) {
        created.set(name, file);
      }
    }
    try {
      db.exec(sql);
    } catch (cause) {
      throw new Error(`Cannot apply ${file}`, { cause });
    }
  }
} finally {
  db.close();
}
