import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const directory = "backend/migrations";
export const migrationRoot = join(root, directory);

function git(...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export function migrations() {
  const files = readdirSync(migrationRoot, { withFileTypes: true }).filter(
    (entry) => !entry.name.startsWith("."),
  );
  const numbers = new Set();
  for (const file of files) {
    if (
      !file.isFile() ||
      !/^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/.test(file.name)
    ) {
      throw new Error(`Invalid D1 migration: ${file.name}`);
    }
    const number = file.name.slice(0, 4);
    if (numbers.has(number)) {
      throw new Error(`Duplicate migration number: ${number}`);
    }
    numbers.add(number);
  }
  return files.map((file) => file.name).toSorted();
}

function baseRef() {
  // A push to main has already advanced origin/main. Compare with the previous push.
  const before = process.env.MIGRATION_BASE;
  if (before && !/^0+$/.test(before)) {
    if (!/^[a-f0-9]{40}$/.test(before)) {
      throw new Error("Invalid migration base.");
    }
    return before;
  }
  for (const ref of ["origin/main", "main"]) {
    try {
      return git("merge-base", "HEAD", ref);
    } catch {
      /* Try the local branch if the remote ref is absent. */
    }
  }
  throw new Error("Fetch main and its history before checking migrations.");
}

export function branchMigrations() {
  const files = migrations();
  const base = baseRef();
  const changed = git(
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=MDT",
    base,
    "--",
    directory,
  );
  if (changed) {
    throw new Error(
      `Restore merged migrations and add a new file instead.\n${changed}`,
    );
  }
  const merged = git("ls-tree", "--name-only", base + ":" + directory)
    .split("\n")
    .filter((name) => name.endsWith(".sql"))
    .toSorted();
  const added = files.filter((file) => !merged.includes(file));
  const last = merged.at(-1);
  if (last && added.some((name) => name < last)) {
    throw new Error(`New migration numbers must follow ${last}.`);
  }
  return added;
}

export function tablesOf(source) {
  const sql = source
    .replace(/'(?:''|[^'])*'|--[^\n]*|\/\*[\s\S]*?\*\//g, " ")
    .replace(/["`[\]]/g, "")
    .toLowerCase();
  const names = (pattern) =>
    [...sql.matchAll(pattern)].map((match) => match[1]);
  return {
    creates: names(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(\w+)/g),
    changes: [
      ...names(/\b(?:alter|drop)\s+table\s+(?:if\s+exists\s+)?(\w+)/g),
      ...names(
        /\bcreate\s+(?:unique\s+)?(?:index|trigger)\b[^;]*?\bon\s+(\w+)/g,
      ),
    ],
  };
}
