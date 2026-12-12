import { run } from "../docs/runtime.mjs";
import { checks, matches } from "./fixtures.mjs";
import { readFile } from "node:fs/promises";
let good = 0,
  unexpected = 0;
for (const c of checks) {
  const r = await run(c[1]);
  if (matches(r, c)) good++;
  else console.error(c[0], r.status, r.reason || r.output?.summary);
  if (c[2] !== "review" && r.output) unexpected++;
}
console.log(
  "Rule fixtures:",
  good,
  "of",
  checks.length,
  "passed. Unexpected proposals:",
  unexpected,
);
if (good !== checks.length) process.exitCode = 1;
const sample = JSON.parse(
  await readFile(new URL("../docs/replay.json", import.meta.url), "utf8"),
);
const routed = sample.runs.filter((r) => r.route === r.expectedRoute).length;
console.log(
  sample.model,
  "/ recorded synthetic routes:",
  routed,
  "of",
  sample.runs.length,
  "correct",
);
for (const r of sample.runs)
  console.log(
    r.id.padEnd(18),
    r.route.padEnd(12),
    r.status,
    r.route === r.expectedRoute ? "" : "expected " + r.expectedRoute,
  );
console.log(
  "Route choice only. This development set is too small to estimate real-world reliability.",
);
