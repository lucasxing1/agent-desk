import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { mlxPlanner } from "./planner.mjs";
import {
  orders,
  cases,
  variants,
  requestFor,
  summarize,
} from "./order-study.mjs";

const {
  values: { mlx, out, label },
} = parseArgs({
  options: {
    mlx: { type: "string" },
    out: { type: "string" },
    label: { type: "string" },
  },
});
if (!mlx || !out || !label?.trim() || label.length > 140)
  throw Error(
    "Specify --mlx <local folder> --out <new file> --label <public model name>",
  );
const hash = async (name) =>
  createHash("sha256")
    .update(await readFile(new URL(name, import.meta.url)))
    .digest("hex");
const protocol = await Promise.all(
  ["./order-study.mjs", "./planner.mjs", "./mlx_picker.py"].map(hash),
);
const records = [];
const planner = mlxPlanner(mlx);
try {
  // Cross language/content with all six placements. Alternate variant order per case.
  for (const [i, item] of cases.entries()) {
    const keys = Object.keys(variants);
    if (i % 2 === 1) keys.reverse();
    for (const [order, names] of orders.entries()) {
      for (const variant of keys) {
        const input = requestFor(item.goal, names, variant);
        const start = performance.now();
        const { index, weights, contextTokens } = await planner.next(input);
        if (
          !Number.isInteger(index) ||
          !names[index] ||
          weights?.length !== 3 ||
          !weights.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
          !Number.isInteger(contextTokens)
        )
          throw Error("Incomplete inference");
        records.push({
          id: item.id,
          variant,
          order,
          picked: names[index],
          weights,
          contextTokens,
          ms: Math.round(performance.now() - start),
        });
      }
    }
    console.error(item.id, records.length, "decisions");
  }
} finally {
  planner.close();
}
const stats = summarize(records);
const result = {
  schema: 1,
  model: label,
  protocol,
  orders,
  cases,
  variants,
  stats,
  records,
};
await writeFile(out, JSON.stringify(result, null, 2) + "\n", {
  flag: "wx",
  mode: 0o600,
});
console.log(JSON.stringify(stats));
