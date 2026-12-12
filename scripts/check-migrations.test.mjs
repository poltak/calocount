import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrations, migrationRoot } from "./migration-files.mjs";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "calocount-migrations-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const directory = join(cwd, "backend/migrations");
  mkdirSync(directory, { recursive: true });
  mkdirSync(join(cwd, "scripts"));
  for (const name of [
    "check-migrations.mjs",
    "create-d1-migration.mjs",
    "migration-files.mjs",
  ]) {
    copyFileSync(new URL(name, import.meta.url), join(cwd, "scripts", name));
  }
  const git = (...args) => execFileSync("git", args, { cwd });
  const base = join(directory, "0017_planned_entries.sql");
  writeFileSync(base, "create table plans (id text);");
  git("init", "-q", "-b", "main");
  git("add", ".");
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "Initial",
  );
  git("switch", "-qc", "change");
  const run = (script, ...args) =>
    spawnSync(process.execPath, ["scripts/" + script + ".mjs", ...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, MIGRATION_BASE: "" },
    });
  const check = () => run("check-migrations");
  const add = (name, sql) => writeFileSync(join(directory, name), sql);
  return { check, run, base, add, directory, git };
}

for (const [action, modify] of [
  [
    "edit",
    (path) => writeFileSync(path, "create table plans(id text, name text);"),
  ],
  ["delete", (path) => rmSync(path)],
  [
    "rename",
    (path) => renameSync(path, path.replace("planned_entries", "renamed")),
  ],
]) {
  test(`reject a merged SQL file after a branch ${action}`, (t) => {
    const { base, check } = fixture(t);
    modify(base);
    const result = check();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Restore merged migrations/);
  });
}
test("generate the next D1 SQL file and apply an untracked migration", (t) => {
  const { run, add, check, directory } = fixture(t);
  const result = run("create-d1-migration", "add-note");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(directory, "0018_add_note.sql"), "utf8"), "");
  add("0018_add_note.sql", "alter table plans add column note text;");
  assert.equal(check().status, 0);
  assert.equal(run("create-d1-migration", "../bad").status, 1);
});
test("reject a split change to a new table and ignore comments", (t) => {
  const { check, add, git } = fixture(t);
  add("0018_notes.sql", "create table `Notes` (id text);");
  git("add", ".");
  add(
    "0019_index.sql",
    "-- alter table notes add x text;\n create index idx on plans(id);",
  );
  assert.equal(check().status, 0);
  add("0019_index.sql", 'create index idx on "notes"(id);');
  assert.match(check().stderr, /0019_index.sql changes notes/);
});
for (const [file, reason] of [
  ["0016_early.sql", /must follow/],
  ["0017_extra.sql", /Duplicate/],
  ["extra.sql", /Invalid D1/],
  ["0018_bad.sql", /Cannot apply/],
]) {
  test(`reject ${file}`, (t) => {
    const { check, add } = fixture(t);
    add(file, "invalid sql");
    assert.match(check().stderr, reason);
  });
}
test("upgrade the previous D1 schema without losing existing meals", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const files = migrations();
    const apply = (file) =>
      db.exec(readFileSync(join(migrationRoot, file), "utf8"));
    for (const file of files.slice(0, -1)) {
      apply(file);
    }
    db.exec(
      "insert into meal_logs (id,owner_key,consumed_at,caption) values ('one','owner',1,'Soup')",
    );
    apply(files.at(-1));
    assert.equal(
      db.prepare("select caption from meal_logs where id='one'").get().caption,
      "Soup",
    );
    assert.equal(
      db.prepare("select count(*) as n from day_calorie_targets").get().n,
      0,
    );
  } finally {
    db.close();
  }
});
