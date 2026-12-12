import { agenda, events, displayTime } from "./tasks.mjs";
import { openStore, ephemeral } from "./resume-store.mjs";
import {
  pause,
  preview,
  inspect,
  resume,
  confirm,
  discard,
  forgetReview,
} from "./resume-core.mjs";
const $ = (id) => document.getElementById(id),
  field = (id) => Number($(id).value);
let store,
  raw = null,
  review,
  durable = true,
  busy = false;
function status(phase, slot, what) {
  $("phase").textContent = phase;
  $("slot").textContent = slot;
  $("explain").textContent = what;
}
function element(tag, text, cls = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}
function log(head, body, cls = "") {
  const li = element("li", "", cls);
  li.append(element("div", head, "step-name"), element("p", body));
  $("steps").append(li);
}
function screen(mode) {
  for (const id of ["first", "later", "repair", "restart"])
    $(id).hidden = mode !== id;
  $("choices").hidden = mode !== "first";
  $("approve").hidden = $("caution").hidden = true;
  $("revision").textContent = "";
  $("notice").hidden = true;
  $("steps").replaceChildren();
  $("plot").replaceChildren();
  $("legend").hidden = false;
  forgetReview(review);
  review = null;
}
function draw(label, range, added) {
  const plot = $("plot");
  const head = element("div", "", "axis-head");
  head.append(
    element("span", label),
    element("strong", range || "没有可用时段"),
  );
  const bar = element("div", "", "bar");
  const segment = (from, to, kind) => {
    const mark = element("span", "", kind);
    mark.style.left = (from - 540) / 5.4 + "%";
    mark.style.width = (to - from) / 5.4 + "%";
    mark.title = displayTime(from) + "–" + displayTime(to);
    bar.append(mark);
  };
  for (const m of events(agenda)) segment(m.start, m.end, "meeting");
  segment(720, 810, "lunch");
  if (added) for (const m of events(added)) segment(m.start, m.end, "added");
  if (range) for (const m of events(range)) segment(m.start, m.end, "focus");
  const axis = element("div", "", "axis");
  for (const t of ["09:00", "12:00", "15:00", "18:00"])
    axis.append(element("span", t));
  plot.append(head, bar, axis);
}
const note = (msg) => {
  $("notice").textContent = msg;
  $("notice").hidden = false;
};
function failed(error) {
  screen("repair");
  $("clear").hidden = typeof raw !== "string";
  $("legend").hidden = true;
  $("dateLabel").textContent = "暂存需要核对";
  const detail =
    error?.name === "Error"
      ? error.message
      : "暂存不可用，请检查浏览器的本地存储权限。";
  status("暂停", "请重新核对", detail);
  log("暂存未通过检查", "不会沿用旧建议，也不会自动下载文件。", "hold");
  note(detail);
}
async function locked(fn) {
  if (busy) return;
  busy = true;
  const all = Array.from(document.querySelectorAll("button,select"));
  all.forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    failed(e);
  } finally {
    busy = false;
    all.forEach((b) => (b.disabled = false));
  }
}
async function initial() {
  screen("first");
  const p = await preview(field("duration"), field("buffer"));
  $("dateLabel").textContent = p.day + "　·　09:00–18:00";
  draw("原计划", p.slot);
  $("persistence").textContent = durable
    ? "点击后只在本机暂存演示参数，最多 20 分钟。"
    : "无法使用持久存储，只能在本页模拟。刷新后会丢失任务。";
  status(
    "预览",
    p.slot,
    "先暂存。恢复前可以选择插入临时会议、保持不变，或加入全天培训。",
  );
  log("找到一个可用时段", p.trace.find((x) => x.tool === "find_slots").detail);
  log("等你决定是否暂存", "还没保存任务，也没有写入日历。", "review");
}
function showDeadline(view) {
  const time = new Date(view.expires).toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  $("expiry").textContent = durable
    ? "有效至本地时间 " + time + "，过期后需清除再开始。"
    : "本页模拟，刷新后任务会丢失。";
}
async function restore() {
  raw = await store.read();
  if (raw === null) {
    await initial();
    return;
  }
  screen("later");
  const v = await inspect(raw);
  $("dateLabel").textContent =
    v.day + "　·　" + v.duration + " 分钟，会议间隔 " + v.buffer + " 分钟";
  $("revision").textContent = "版本 " + v.revision;
  draw("暂存前", v.before.slot);
  showDeadline(v);
  status(
    "已暂停",
    v.before.slot,
    "这是暂存前的建议。现在要重新读取模拟日程，核对这个空档是否还在。",
  );
  log("已保留学习任务", "只存演示参数，旧提案没有确认权限。");
  log(
    "等你恢复",
    durable
      ? "现在可以刷新页面，或直接选择日程变化再恢复。"
      : "请直接选择日程变化再恢复。",
    "review",
  );
}
async function replan() {
  screen("later");
  const change = $("change").value;
  const item = await resume(store, raw, change);
  raw = item.raw;
  review = item;
  const { before, after } = item;
  $("revision").textContent = "版本 " + item.revision;
  draw("暂存前", before.slot);
  draw("重新检查", after.slot, item.added);
  status(
    after.slot ? "请重新确认" : "需要调整",
    after.slot || "没有空档",
    !after.slot
      ? after.reason
      : item.moved
        ? "临时会议占用了 " +
          before.slot +
          "。我重新查了空档，换成了仍能完成计划的时段。"
        : "最新日程没有变化。重新检查后，原来的时段仍然可用。",
  );
  log("恢复任务", "已核对日期、有效期和本地版本。旧建议无法导出。");
  log(
    "重新读取模拟日程",
    item.added ? "新增 " + item.added + "。" : "没有新增安排。",
  );
  log(
    "再查一次空档",
    after.trace.find((t) => t.tool === "find_slots")?.detail || after.reason,
    after.slot ? "" : "hold",
  );
  log(
    after.slot ? "等待本人确认" : "停止生成提案",
    after.slot
      ? "确认仅对本次检查有效。"
      : "原有会议全部保留。请选择其他日程变化。",
    after.slot ? "review" : "hold",
  );
  $("approve").hidden = $("caution").hidden = !after.slot;
  if (matchMedia("(max-width:830px)").matches)
    $("decision").scrollIntoView({ block: "start" });
}
async function exportFile() {
  const file = await confirm(store, review, { confirmed: true });
  raw = null;
  const blob = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
  const link = element("a", "");
  link.href = blob;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blob), 5000);
  const selection = review.after.slot;
  forgetReview(review);
  review = null;
  $("later").hidden = $("approve").hidden = $("caution").hidden = true;
  $("restart").hidden = false;
  status(
    "已生成草稿",
    selection,
    "已生成 focus.ics 并请求本地下载。暂存已清除，没有写入在线日历。",
  );
  log("完成一次确认", "同一份提案无法再次导出。");
}
async function remove() {
  await discard(store, raw);
  raw = null;
  await initial();
  note("已清除本次暂存。没有更改个人助理的其他偏好。");
}
for (const id of ["duration", "buffer"]) $(id).onchange = () => locked(initial);
$("pause").onclick = () =>
  locked(async () => {
    raw = await pause(store, field("duration"), field("buffer"));
    $("change").value = "collision";
    await restore();
  });
$("change").onchange = () =>
  locked(async () => {
    if (review) {
      forgetReview(review);
      review = null;
    }
    await restore();
    note("已选择新的日程情况。请重新检查空档。");
  });
$("resume").onclick = () => locked(replan);
$("approve").onclick = () => locked(exportFile);
for (const key of ["refresh", "reload", "again"])
  $(key).onclick = () => locked(restore);
for (const key of ["discard", "clear"]) $(key).onclick = () => locked(remove);
addEventListener("pageshow", (e) => {
  if (e.persisted) locked(restore);
});
await locked(async () => {
  try {
    store = await openStore();
  } catch {
    store = ephemeral();
    durable = false;
  }
  $("badge").textContent = durable ? "本地规则 · 虚构日程" : "本页模拟";
  await restore();
});
