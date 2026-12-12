import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  cases,
  routes,
  variants,
  orders,
  requestFor,
  summarize,
} from "../tools/order-study.mjs";
import {
  example,
  localDate,
  slots,
  preferences,
  titleFromGoal,
} from "../docs/tasks.mjs";
import { run } from "../docs/runtime.mjs";

const load = async (file) =>
  JSON.parse(await readFile(new URL(file, import.meta.url)));
const a = await load("../docs/study.json");
const b = await load("../evidence/repeat.json");
const p = example("personal", "2027-01-15");

test("each reference class has eight distinct goals, including both languages", () => {
  assert.equal(cases.length, 24);
  assert.equal(new Set(cases.map((x) => x.goal)).size, 24);
  for (const key of routes) {
    const group = cases.filter((x) => x.expected === key);
    assert.deepEqual(group.map((x) => x.locale).sort(), [
      "en",
      "en",
      "mixed",
      "mixed",
      "zh",
      "zh",
      "zh",
      "zh",
    ]);
  }
  assert.equal(orders.length, 6);
  assert.equal(new Set(orders.map((row) => row.join("|"))).size, 6);
  for (const o of orders) assert.deepEqual([...o].sort(), [...routes].sort());
});
test("the reference labels are absent from model requests and names stay aligned", () => {
  for (const c of cases)
    for (const o of orders)
      for (const variant in variants) {
        const request = requestFor(c.goal, o, variant);
        assert.deepEqual(Object.keys(request).sort(), [
          "goal",
          "observed",
          "options",
        ]);
        assert.deepEqual(
          request.options,
          o.map((x) => variants[variant][x]),
        );
        assert.equal(request.goal, c.goal);
      }
});
test("both recordings identify the frozen picker and complete protocol", async () => {
  const hash = async (file) =>
    createHash("sha256")
      .update(await readFile(new URL(file, import.meta.url)))
      .digest("hex");
  const protocol = await Promise.all(
    [
      "../tools/order-study.mjs",
      "../tools/planner.mjs",
      "../tools/mlx_picker.py",
    ].map(hash),
  );
  for (const report of [a, b]) {
    assert.deepEqual(report.protocol, protocol);
    assert.deepEqual(report.orders, orders);
    assert.deepEqual(report.cases, cases);
    assert.deepEqual(report.variants, variants);
    assert.equal(report.records.length, 288);
    for (const r of report.records) {
      const position = r.weights.indexOf(Math.max(...r.weights));
      assert.equal(r.weights.length, 3);
      assert.ok(Math.abs(1 - r.weights.reduce((x, y) => x + y, 0)) < 0.00002);
      assert.equal(orders[r.order][position], r.picked);
      assert.ok(r.ms >= 0 && r.contextTokens > 0);
    }
    assert.deepEqual(summarize(report.records), report.stats);
  }
  const choices = (report) => report.records.map(({ ms, ...row }) => row);
  assert.deepEqual(choices(a), choices(b));
});
test("the summary separates class errors, order changes and consensus abstention", () => {
  const rows = a.records.map((r) => ({
    ...r,
    picked: cases.find((c) => c.id === r.id).expected,
  }));
  const ok = summarize(rows).baseline;
  assert.equal(ok.stableCorrect, 24);
  assert.equal(ok.flips, 0);
  assert.equal(ok.correct, 144);
  assert.deepEqual(ok.allAgree, {
    correct: 24,
    accepted: 16,
    abstain: 8,
    unsupportedActivations: 0,
    wrongWorkspace: 0,
  });
  const bad = rows.find((x) => x.id === "A01" && x.variant === "baseline");
  bad.picked = "personal";
  const noisy = summarize(rows).baseline;
  assert.equal(noisy.flips, 1);
  assert.equal(noisy.unsupportedActivations, 1);
  assert.equal(noisy.allAgree.accepted, 16);
  assert.equal(noisy.allAgree.unsupportedActivations, 0);
  assert.throws(() => summarize(rows.slice(1)));
  rows[2] = rows[0];
  assert.throws(() => summarize(rows));
});
test("the access regression is reproducible even when the first offered tool is a calendar read", async () => {
  const before = await load("../evidence/prior-reads.json"),
    after = await load("../evidence/after-reads.json");
  const actual = JSON.parse(
    execFileSync(process.execPath, [
      fileURLToPath(new URL("../tools/access-check.mjs", import.meta.url)),
    ]),
  );
  assert.deepEqual(actual, after);
  assert.deepEqual(
    before.rows.filter((r) => r.calendarRead).map((x) => x.id),
    ["A02", "A04", "A06", "A07"],
  );
  assert.equal(after.rows.length, 8);
  assert.deepEqual(
    before.rows.map((x) => x.id),
    after.rows.map((x) => x.id),
  );
  for (const r of after.rows) {
    assert.equal(r.calendarRead, false);
    assert.equal(r.proposal, false);
    assert.deepEqual(r.tools, [["policy", "hold"]]);
  }
});
test("unsupported calendar changes and ambiguous input never enter the tool loop", async () => {
  for (const goal of [
    "取消明天的会议",
    "请把这次会议移到下午",
    "Delete the event from my calendar",
    "下午的天气怎么样？",
    "给我找20分钟或30分钟",
    "改期日程",
    "今天或者明天找一小时专注时间",
  ]) {
    let calls = 0;
    const r = await run(
      { ...p, goal },
      {
        choose: () => {
          calls++;
          return "list_events";
        },
      },
    );
    assert.equal(calls, 0, goal);
    assert.ok(!r.output);
    assert.equal(r.trace[0].tool, "policy");
  }
});
test("same-day search only proposes remaining slots, rounded up to a five-minute boundary", () => {
  const now = new Date(2032, 3, 2, 14, 22, 1);
  const date = localDate(now);
  const goal = "今天下午帮我找一个小时写代码。";
  const pref = preferences({ ...p, date, goal }, now);
  assert.equal(pref.duration, 60);
  assert.equal(pref.notBefore, 865);
  assert.equal(pref.period, "pm");
  assert.equal(slots(pref, [])[0].start, 865);
  assert.equal(
    slots(preferences({ ...p, date, goal }, new Date(2032, 3, 2, 17, 35)), [])
      .length,
    0,
  );
  assert.equal(titleFromGoal(goal), "写代码");
  assert.throws(() => preferences({ ...p, goal }, now));
});
test("supported English scheduling phrases do not fall back to a default duration", () => {
  const now = new Date(2026, 11, 10, 9, 0, 0);
  for (const [goal, expected] of [
    ["Find a free hour for writing", 60],
    ["Schedule half an hour to code", 30],
    ["Find two hours", 120],
  ])
    assert.equal(preferences({ ...p, goal }, now).duration, expected);
});
