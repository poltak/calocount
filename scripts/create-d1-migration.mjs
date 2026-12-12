import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { migrations, migrationRoot } from "./migration-files.mjs";

const name = process.argv.slice(2).join("_").replaceAll("-", "_");
if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(name)) {
  throw new Error(
    "Give a short migration name in lowercase, such as add_notes.",
  );
}
const last = migrations().at(-1);
const number = last ? Number(last.slice(0, 4)) + 1 : 0;
if (number > 9999) {
  throw new Error("No four-digit migration number remains.");
}
const file = join(
  migrationRoot,
  `${String(number).padStart(4, "0")}_${name}.sql`,
);
writeFileSync(file, "", { flag: "wx" });
console.log(file);
