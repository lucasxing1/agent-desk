// The archive contains only the recipe for a fictional task. It has no authority.
// A live approval is recreated by the runtime and held in this module's WeakMap.
import {
  dayAfter,
  displayTime,
  example,
  timeRange,
  localDate,
} from "./tasks.mjs";
import { run, approve } from "./runtime.mjs";

export const expiryMs = 20 * 60 * 1000;
const stale = "暂存内容已发生变化。请重新读取任务，核对新建议。";
const invalid = "无法识别这份暂存。可清除后重新开始。";
const expired = "本次暂存已过期或日期有变化。请清除后重新开始。";
const choices = new Set(["same", "collision", "full"]);
const live = new WeakMap();
function settings(duration, buffer) {
  if (![20, 30, 45].includes(duration) || ![0, 5, 10].includes(buffer))
    throw Error(invalid);
}
function validate(c, now) {
  if (
    !c ||
    typeof c !== "object" ||
    Object.keys(c).sort().join() !==
      "buffer,day,duration,id,revision,saved,v" ||
    c.v !== 1 ||
    typeof c.id !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(c.id) ||
    !Number.isSafeInteger(c.saved) ||
    !Number.isSafeInteger(c.revision) ||
    c.revision < 0 ||
    c.revision > 10000
  )
    throw Error(invalid);
  settings(c.duration, c.buffer);
  if (
    !Number.isSafeInteger(now) ||
    now < c.saved ||
    now - c.saved >= expiryMs ||
    c.day !== dayAfter(new Date(c.saved)) ||
    c.day !== dayAfter(new Date(now))
  )
    throw Error(expired);
}
function decode(raw, now) {
  if (typeof raw !== "string" || raw.length > 512) throw Error(invalid);
  let checkpoint;
  try {
    checkpoint = JSON.parse(raw);
  } catch {
    throw Error(invalid);
  }
  validate(checkpoint, now);
  return checkpoint;
}
function base({ duration, buffer, day }) {
  settings(duration, buffer);
  return {
    ...example("personal", day),
    duration,
    buffer,
    title: "专注学习 · Study session",
    goal: "找 " + duration + " 分钟专注学习，避开午休。",
  };
}
function range(r) {
  return r.output ? timeRange(r.output.event) : null;
}
function describe(r) {
  return Object.freeze({
    slot: range(r),
    status: r.status,
    reason: r.reason || "",
    trace: r.trace,
  });
}
function clash(event) {
  return displayTime(event.start) + "-" + displayTime(event.end) + " 临时讨论";
}
async function original(c) {
  const input = base(c);
  const r = await run(input);
  if (r.status !== "review") throw Error("无法生成基准日程，请重试。");
  return r;
}
export async function preview(duration, buffer, now = Date.now()) {
  const day = dayAfter(new Date(now));
  return { ...describe(await original({ duration, buffer, day })), day };
}
export async function pause(store, duration, buffer, now = Date.now()) {
  settings(duration, buffer);
  const c = {
    v: 1,
    id: crypto.randomUUID(),
    saved: now,
    day: dayAfter(new Date(now)),
    duration,
    buffer,
    revision: 0,
  };
  validate(c, now);
  await original(c);
  const raw = JSON.stringify(c);
  if (!(await store.swap(null, raw))) throw Error(stale);
  return raw;
}
export async function inspect(raw, now = Date.now()) {
  const c = decode(raw, now);
  const r = await original(c);
  return {
    day: c.day,
    duration: c.duration,
    buffer: c.buffer,
    revision: c.revision,
    expires: Math.min(
      c.saved + expiryMs,
      new Date(c.day + "T00:00:00").getTime(),
    ),
    before: describe(r),
  };
}
export async function resume(store, raw, change, clock = Date.now) {
  if (!choices.has(change)) throw Error("请确认当前模拟日程。");
  const c = decode(raw, clock());
  if ((await store.read()) !== raw) throw Error(stale);
  const r = await original(c),
    input = base(c);
  const added =
    change === "collision"
      ? clash(r.output.event)
      : change === "full"
        ? "09:00-18:00 全天培训"
        : "";
  if (added) input.agenda += "\n" + added;
  // Always execute on the refreshed inputs, even when the agenda is unchanged.
  const fresh = await run(input);
  const updated = { ...c, revision: c.revision + 1 };
  validate(updated, clock());
  const next = JSON.stringify(updated);
  if (!(await store.swap(raw, next))) throw Error(stale);
  const review = Object.freeze({
    raw: next,
    revision: updated.revision,
    change,
    added,
    day: c.day,
    duration: c.duration,
    buffer: c.buffer,
    before: describe(r),
    after: describe(fresh),
    moved: !!fresh.output && range(fresh) !== range(r),
  });
  if (fresh.status === "review") live.set(review, { store, input, fresh });
  return review;
}
export async function confirm(
  store,
  review,
  { confirmed = false, clock = Date.now } = {},
) {
  const ticket = live.get(review);
  if (confirmed !== true || !ticket || ticket.store !== store)
    throw Error("需要本人确认最新建议。");
  live.delete(review);
  decode(review.raw, clock());
  // Serialize tabs before issuing one local file. Failure is never auto-retried.
  if (!(await store.swap(review.raw, null))) throw Error(stale);
  const now = clock();
  decode(review.raw, now);
  return approve(ticket.fresh, ticket.input, {
    confirmed: true,
    now: new Date(now),
  });
}
export async function discard(store, raw) {
  if (typeof raw !== "string" || !(await store.swap(raw, null)))
    throw Error(stale);
}
export function forgetReview(review) {
  if (review) live.delete(review);
}
export function checkLiveDate(input, now = new Date(), event = null) {
  if (input.kind !== "personal") return;
  if (
    input.date < localDate(now) ||
    (/明天|\btomorrow\b/i.test(input.goal) && input.date !== dayAfter(now))
  )
    throw Error("日期已经过去或与目标不一致，请更新后重新运行。");
  if (
    event &&
    input.date === localDate(now) &&
    event.start * 60000 <=
      ((now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds()) *
        1000 +
        now.getMilliseconds()
  )
    throw Error("建议的开始时间已经到了，请重新查找空档。");
}
