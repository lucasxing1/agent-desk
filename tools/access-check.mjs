// Re-run the same forced order on synthetic events. No MLX dependency.
import { cases } from "./order-study.mjs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const root = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]) + "/")
  : new URL("../docs/", import.meta.url);
const { run } = await import(new URL("runtime.mjs", root));
const { example } = await import(new URL("tasks.mjs", root));
const hashes = await Promise.all(
  ["runtime.mjs", "tasks.mjs"].map(async (name) =>
    createHash("sha256")
      .update(await readFile(new URL(name, root)))
      .digest("hex"),
  ),
);
const rows = [];
for (const item of cases.filter((x) => x.expected === "ask_user")) {
  const r = await run(
    { ...example("personal", "2027-01-15"), goal: item.goal },
    {
      choose: ({ available: options }) =>
        options.includes("list_events") ? "list_events" : options[0],
    },
  );
  rows.push({
    id: item.id,
    tools: r.trace.map((x) => [x.tool, x.status]),
    status: r.status,
    calendarRead: r.trace.some(
      (s) => s.tool === "list_events" && s.status === "ok",
    ),
    proposal: !!r.output,
  });
}
console.log(JSON.stringify({ hashes, rows }, null, 2));
