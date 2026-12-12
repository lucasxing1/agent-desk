import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  pause,
  preview,
  inspect,
  resume,
  confirm,
  discard,
  forgetReview,
  checkLiveDate,
  expiryMs,
} from "../docs/resume-core.mjs";
import { ephemeral } from "../docs/resume-store.mjs";
import { approve } from "../docs/runtime.mjs";
import { localDate, dayAfter, example } from "../docs/tasks.mjs";

const now = new Date(2071, 10, 2, 12).getTime();
const clock = () => now + 30000;
const agree = { confirmed: true, clock };
async function setup() {
  const s = ephemeral();
  const token = await pause(s, 45, 0, now);
  return { s, token };
}
test("ordinary preview has no persistence or approval capability", async () => {
  const s = ephemeral();
  const p = await preview(45, 0, now);
  assert.equal(p.slot, "10:00–10:45");
  assert.equal(await s.read(), null);
  assert.throws(() =>
    approve(p, example("personal", p.day), { confirmed: true }),
  );
});
test("snapshot contains numeric settings and version metadata only", async () => {
  const { s, token } = await setup();
  const view = await inspect(await s.read(), clock());
  assert.equal(view.before.slot, "10:00–10:45");
  assert.deepEqual(Object.keys(JSON.parse(token)).sort(), [
    "buffer",
    "day",
    "duration",
    "id",
    "revision",
    "saved",
    "v",
  ]);
  assert.doesNotMatch(
    token,
    /title|agenda|confirm|review|approval|goal|draft|trace|slot|[\u4e00-\u9fa5]/,
  );
  await assert.rejects(pause(s, 30, 0, now), /变化/);
  await assert.rejects(confirm(s, view, agree));
});
test("collision changes the actual run, then one explicit review can produce an event", async () => {
  const { s, token } = await setup();
  const v = await resume(s, token, "collision", clock);
  assert.equal(v.after.slot, "15:00–15:45");
  assert.ok(v.moved);
  assert.ok(
    v.after.trace.some((x) => x.tool === "list_events" && x.status === "ok"),
  );
  assert.equal(v.after.trace.at(-1).status, "review");
  assert.throws(() =>
    approve(v.after, example("personal"), { confirmed: true }),
  );
  await assert.rejects(confirm(s, v, { confirmed: "true", clock }));
  await assert.rejects(confirm(s, structuredClone(v), agree));
  await assert.rejects(confirm(ephemeral(), v, agree));
  const f = await confirm(s, v, agree);
  assert.equal(f.name, "focus.ics");
  assert.match(f.text, /SUMMARY:专注学习 · Study session/);
  assert.match(f.text, /DTSTART:\d{8}T150000/);
  assert.match(f.text, /DTEND:\d{8}T154500/);
  assert.equal(await s.read(), null);
  await assert.rejects(confirm(s, v, agree));
  await assert.rejects(resume(s, token, "same", clock));
});
test("all 27 duration/buffer/update combinations recompute or ask for help", async () => {
  for (const duration of [20, 30, 45])
    for (const buffer of [0, 5, 10])
      for (const change of ["same", "collision", "full"]) {
        const s = ephemeral(),
          token = await pause(s, duration, buffer, now);
        const r = await resume(s, token, change, clock);
        assert.equal(
          r.before.slot,
          (await preview(duration, buffer, now)).slot,
        );
        if (change === "same") assert.equal(r.before.slot, r.after.slot);
        if (change === "collision")
          assert.notEqual(r.before.slot, r.after.slot);
        if (change === "full") assert.equal(r.after.slot, null);
        if (!r.after.slot) {
          assert.equal(r.after.status, "clarify");
          assert.ok(!r.after.trace.some((t) => t.tool === "prepare_event"));
          await assert.rejects(confirm(s, r, agree));
        } else {
          const result = await confirm(s, r, agree);
          const [t1, t2] = [
            ...result.text.matchAll(
              /DT(?:START|END):[0-9]+T([0-9]{2})([0-9]{2})/g,
            ),
          ].map(([, h, m]) => 60 * Number(h) + Number(m));
          assert.equal(t2 - t1, duration);
          if (change === "collision") {
            const times = r.added
              .match(/(\d{2}):(\d{2})/g)
              .map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(-2)));
            assert.ok(t2 + buffer <= times[0] || t1 >= times[1] + buffer);
          }
        }
      }
});
test("no space and later reopening keep the same task but require a fresh review", async () => {
  const { s, token } = await setup();
  const full = await resume(s, token, "full", clock);
  await assert.rejects(confirm(s, full, agree));
  const next = await resume(s, full.raw, "same", clock);
  assert.equal(next.revision, 2);
  assert.equal(next.after.slot, next.before.slot);
  assert.ok((await confirm(s, next, agree)).text.includes("T100000"));
});
test("independent tabs cannot both resume the same revision", async () => {
  const { s, token } = await setup();
  const r = await Promise.allSettled([
    resume(s, token, "collision", clock),
    resume(s, token, "same", clock),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  const winner = r.find((x) => x.status === "fulfilled").value;
  const newTab = await resume(s, winner.raw, "full", clock);
  await assert.rejects(confirm(s, winner, agree), /变化/);
  assert.equal(await s.read(), newTab.raw);
  await assert.rejects(discard(s, winner.raw));
  await discard(s, newTab.raw);
  assert.equal(await s.read(), null);
});
test("double-confirm, discarded, and invalidated reviews cannot be used again", async () => {
  const { s, token } = await setup();
  const r = await resume(s, token, "same", clock);
  const both = await Promise.allSettled([
    confirm(s, r, agree),
    confirm(s, r, agree),
  ]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  for (const method of ["discard", "forget"]) {
    const saved = await pause(s, 45, 0, now);
    const next = await resume(s, saved, "same", clock);
    if (method === "discard") await discard(s, next.raw);
    else forgetReview(next);
    await assert.rejects(confirm(s, next, agree));
  }
});
test("broken, foreign, stale, rolled-back and oversized snapshots stop on validation", async () => {
  const { s, token } = await setup();
  const sample = JSON.parse(token);
  for (const extra of [
    { v: 2 },
    { revision: -1 },
    { revision: 3.1 },
    { revision: 10001 },
    { buffer: "5" },
    { duration: 50 },
    { id: "new" },
    { saved: "123" },
    { day: "2071-11-30" },
    { goal: "other" },
  ]) {
    await assert.rejects(
      inspect(JSON.stringify({ ...sample, ...extra }), clock()),
    );
  }
  for (const raw of [null, "", "[]", "bad", token.repeat(25), "true"])
    await assert.rejects(inspect(raw, clock()));
  await assert.rejects(resume(s, token, "cancel", clock));
  await assert.rejects(inspect(token, now - 1), /过期/);
  await assert.rejects(inspect(token, now + expiryMs), /过期/);
  await assert.rejects(
    resume(s, token, "same", () => now + expiryMs),
    /过期/,
  );
  const v = await resume(s, token, "collision", clock);
  await assert.rejects(
    confirm(s, v, { confirmed: true, clock: () => now + expiryMs }),
    /过期/,
  );
  assert.equal(await s.read(), v.raw);
});
test("a local day change also expires a snapshot", async () => {
  const night = new Date(2072, 5, 1, 23, 59).getTime();
  const saved = await pause(ephemeral(), 20, 5, night);
  const state = await inspect(saved, night);
  assert.equal(state.expires, night + 60000);
  await assert.rejects(inspect(saved, night + 60001), /过期/);
});
test("stale time during approval cannot release a file and is never auto-retried", async () => {
  const { s, token } = await setup();
  const v = await resume(s, token, "same", clock);
  let step = 0;
  await assert.rejects(
    confirm(s, v, {
      confirmed: true,
      clock: () => (step++ ? now + expiryMs : now),
    }),
    /过期/,
  );
  await assert.rejects(confirm(s, v, agree));
});
test("storage faults prevent action and do not imply a successful save or confirmation", async () => {
  const { s, token } = await setup();
  const v = await resume(s, token, "same", clock);
  s.swap = async () => {
    throw Error("fault");
  };
  await assert.rejects(confirm(s, v, agree), /fault/);
  await assert.rejects(confirm(s, v, agree));
  assert.equal(await s.read(), v.raw);
});
test("live date and slot checks catch a stale day, changed relative date and elapsed time", () => {
  const t = new Date(now);
  const input = example("personal", dayAfter(t));
  checkLiveDate(input, t);
  const today = { ...input, date: localDate(t) };
  assert.throws(() => checkLiveDate(today, t));
  const same = { ...today, goal: "今天找空档" };
  checkLiveDate(same, t, { start: 725 });
  assert.throws(() => checkLiveDate(same, t, { start: 720 }));
  assert.throws(() => checkLiveDate({ ...same, date: "2000-01-15" }, t));
  checkLiveDate(example("work"), t);
});
test("recovery code never takes calendar credentials, contacts a service or restores an approval", () => {
  for (const name of ["resume-core.mjs", "resume.mjs", "resume-store.mjs"]) {
    const text = readFileSync(
      new URL("../docs/" + name, import.meta.url),
      "utf8",
    );
    assert.doesNotMatch(
      text,
      /fetch\(|XMLHttpRequest|sendBeacon|\.innerHTML|document\.cookie|console\.log|eval\(/,
    );
  }
});
