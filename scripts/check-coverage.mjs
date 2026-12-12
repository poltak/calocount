import { readFileSync } from "node:fs";

const { total: _total, ...files } = JSON.parse(
  readFileSync(
    new URL("../frontend/coverage/coverage-summary.json", import.meta.url),
    "utf8",
  ),
);
const paths = Object.keys(files);
if (
  !paths.some(
    (file) =>
      file.endsWith("/common/src/features/goals/utils/daily-targets.ts") &&
      files[file].lines.covered > 0,
  )
) {
  throw new Error("Coverage did not measure the shared goal calculations.");
}
for (const file of paths) {
  if (
    /\/(?:api-tests|black-box-tests|tests)\/|\.test\.|\.d\.ts$|\/dist\//.test(
      file,
    )
  ) {
    throw new Error(`Unexpected coverage path: ${file}`);
  }
}
for (const [label, pattern] of [
  [
    "UI Logic",
    /\/frontend\/src\/features\/[^/]+\/ui\/.*-(?:logic|plugin)\.ts$/,
  ],
  ["Backend", /\/backend\/src\//],
  ["Shared", /\/common\/src\//],
]) {
  const rows = paths
    .filter((file) => pattern.test(file))
    .map((file) => files[file].lines);
  if (!rows.length) {
    throw new Error(`No files for ${label}`);
  }
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  console.log(`${label} lines: ${sum("covered")} of ${sum("total")}`);
}
