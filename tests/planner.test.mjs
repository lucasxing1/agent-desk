import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { httpPlanner, recorder } from "../tools/planner.mjs";
import { run } from "../docs/runtime.mjs";
import { example } from "../docs/tasks.mjs";
const fake = async (t) => {
  const bodies = [];
  const server = createServer(async (req, res) => {
    let b = "";
    for await (const chunk of req) b += chunk;
    const parsed = JSON.parse(b);
    bodies.push(parsed);
    const task = JSON.parse(parsed.messages[1].content);
    const tool = task.tools.find((x) => x.name !== "ask_user")?.name;
    const reply = task.goal === "bad" ? "out_of_scope" : tool;
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ tool: reply }) } }],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const p = httpPlanner({
    AGENT_DESK_URL: "http://127.0.0.1:" + server.address().port,
    AGENT_DESK_MODEL: "fixture",
  });
  return { p, bodies };
};
test("model adapter returns allowed tools and stores no raw provider response", async (t) => {
  const { p, bodies } = await fake(t);
  const log = [];
  const r = await run(example("work"), {
    choose: recorder(p, log),
    source: "model",
  });
  assert.equal(r.status, "review");
  assert.equal(log.length, 4);
  assert.equal(bodies.length, 4);
  assert.doesNotMatch(
    JSON.stringify(bodies),
    /产品组|演示清单|待办事项的标准答案|expectedRoute/,
  );
  assert.equal(log[0].tool, "find_account");
});
test("unknown tool from HTTP planner fails closed", async (t) => {
  const { p } = await fake(t);
  const r = await run(
    { ...example("work"), goal: "bad" },
    { choose: recorder(p, []) },
  );
  assert.equal(r.status, "failed");
  assert.equal(r.output, undefined);
});
test("reject remote HTTP, URL secrets and a malformed selection", async () => {
  const credentials = new URL("https://example.invalid/");
  credentials.username = "fixture";
  credentials.password = "demo";
  for (const url of [
    "http://example.invalid/v1",
    credentials.href,
    "https://example.invalid?private=1",
  ])
    assert.throws(() =>
      httpPlanner({ AGENT_DESK_URL: url, AGENT_DESK_MODEL: "m" }),
    );
  const choose = recorder(
    {
      async next() {
        return { index: 99 };
      },
    },
    [],
  );
  assert.equal((await run(example("work"), { choose })).status, "failed");
});
test("recorded traces expose failures, not executable approvals", async () => {
  const r = JSON.parse(
    await readFile(new URL("../docs/replay.json", import.meta.url)),
  );
  assert.equal(r.runs.length, 6);
  for (const task of r.runs) {
    assert.equal(task.decisions[0].tool, task.route);
    for (const item of task.decisions) {
      assert.ok(item.candidates.includes(item.tool));
      assert.ok(Math.abs(item.weights.reduce((a, b) => a + b) - 1) < 0.001);
      assert.equal(
        item.tool,
        item.candidates[item.weights.indexOf(Math.max(...item.weights))],
      );
    }
    if (task.status !== "review") assert.equal(task.output, undefined);
  }
  const bad = r.runs.find((x) => x.id === "unrelated");
  assert.equal(bad.status, "blocked");
  assert.equal(bad.trace[0].tool, "policy");
});
