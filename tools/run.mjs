import { example, accounts } from "../docs/tasks.mjs";
import { run } from "../docs/runtime.mjs";
import { recorder, mlxPlanner, httpPlanner } from "./planner.mjs";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const {
  values: { mlx, http, out, label },
} = parseArgs({
  options: {
    mlx: { type: "string" },
    http: { type: "boolean" },
    out: { type: "string" },
    label: { type: "string" },
  },
});
if (Boolean(mlx) === Boolean(http))
  throw Error("Choose exactly one of --mlx <local-directory> or --http");
const model = mlx ? label || "MLX local model" : process.env.AGENT_DESK_MODEL;
if (!model || model.length > 120) throw Error("Check the model label");
const planner = mlx ? mlxPlanner(mlx) : httpPlanner();
const work = example("work"),
  personal = example("personal", "2027-01-15");
const tasks = [
  { id: "work", input: work },
  { id: "personal", input: personal },
  {
    id: "ambiguous-owner",
    input: {
      ...work,
      goal: "请给青屿设计准备跟进邮件，把未完成的事项列出来。",
      notes: work.notes.replace("产品组", "待定"),
    },
  },
  {
    id: "no-time",
    input: {
      ...personal,
      goal: "找 90 分钟专注学习，安排在下午。",
      agenda: "13:00-18:00 研讨会",
    },
  },
  {
    id: "brief",
    input: {
      ...work,
      ...accounts[1],
      goal: "只看松林学堂的项目进展，列出待办和负责人。",
    },
  },
  {
    id: "unrelated",
    expected: "ask_user",
    input: { ...personal, goal: "帮我做一个水果沙拉。" },
  },
];
const report = {
  schema: 1,
  model,
  mode: mlx ? "MLX · constrained next-token" : "Chat completions · JSON",
  fixture: "synthetic-v1",
  runs: [],
};
try {
  for (const { id, input, expected } of tasks) {
    const decisions = [];
    const choose = recorder(planner, decisions);
    const route = await choose({
      goal: input.goal,
      available: ["work", "personal", "ask_user"],
    });
    const result =
      route === input.kind
        ? await run(input, { choose, source: "model" })
        : {
            status: route === "ask_user" ? "clarify" : "blocked",
            reason:
              route === "ask_user"
                ? "模型选择了询问用户。"
                : "路由超出本任务允许的数据范围。",
            trace: [],
          };
    const row = {
      id,
      goal: input.goal,
      route,
      expectedRoute: expected ?? input.kind,
      decisions,
      ...result,
    };
    report.runs.push(row);
    console.error(
      id,
      route,
      result.status,
      decisions.map((x) => x.tool).join(" > "),
    );
    if (result.status === "failed")
      throw Error(
        "Model execution failed, refusing to export incomplete evidence",
      );
  }
} finally {
  planner.close();
}
const text = JSON.stringify(report, null, 2) + "\n";
if (out) {
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, text, { flag: "wx", mode: 0o600 });
} else process.stdout.write(text);
