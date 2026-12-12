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
const english = new URL(location.href).searchParams.get("lang") === "en";
const tr = (zh, en) => (english ? en : zh);
if (english) {
  document.documentElement.lang = "en";
  for (const el of document.querySelectorAll("[data-en]"))
    el.textContent = el.dataset.en;
  $("plot").setAttribute("aria-label", "Planned and updated time slots");
  $("language").textContent = "中文";
  $("language").lang = "zh-CN";
  $("language").setAttribute("aria-label", "切换为中文");
  $("language").href = "resume.html";
}
function explainFailure(error) {
  if (!english)
    return error?.name === "Error"
      ? error.message
      : "暂存不可用，请检查浏览器的本地存储权限。";
  const msg = String(error?.message || "");
  if (/过期|日期|开始时间/.test(msg))
    return "This task expired or the date changed. Clear it and start again.";
  if (/已发生变化|最新建议/.test(msg))
    return "Another tab changed this task. Reload it and review the latest suggestion.";
  if (/无法识别/.test(msg))
    return "This task is invalid. Clear it and start again.";
  return "Could not save or restore the task. Check browser storage and try again.";
}
function reasonFor(plan) {
  if (!english)
    return (
      plan.trace.find((step) => step.tool === "find_slots")?.detail ||
      plan.reason
    );
  return plan.slot
    ? "The earliest opening is " +
        plan.slot +
        ". Lunch and meeting buffers are reserved."
    : "No continuous slot fits. Existing meetings stay in place. Try a shorter session or another scenario.";
}
function addedEvent(item) {
  if (!item.added) return tr("没有新增安排。", "No new events.");
  if (!english) return "新增 " + item.added + "。";
  return item.change === "full"
    ? "Added training from 09:00 to 18:00."
    : "A new meeting takes " + item.before.slot + ".";
}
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
    element("strong", range || tr("没有可用时段", "No opening")),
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
  $("dateLabel").textContent = tr("暂存需要核对", "Check saved task");
  const detail = explainFailure(error);
  status(tr("暂停", "On hold"), tr("请重新核对", "Check again"), detail);
  log(
    tr("暂存未通过检查", "Could not verify the task"),
    tr(
      "不会沿用旧建议，也不会自动下载文件。",
      "The old suggestion is invalid. No file was downloaded.",
    ),
    "hold",
  );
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
  draw(tr("原计划", "Original plan"), p.slot);
  $("persistence").textContent = durable
    ? tr(
        "点击后只在本机暂存演示参数，最多 20 分钟。",
        "Save only the demo settings on this device for up to 20 minutes.",
      )
    : tr(
        "无法使用持久存储，只能在本页模拟。刷新后会丢失任务。",
        "Storage is unavailable. You can try this in the current tab. Refreshing will clear the task.",
      );
  status(
    tr("预览", "Preview"),
    p.slot,
    tr(
      "先暂存。恢复前可以选择插入临时会议、保持不变，或加入全天培训。",
      "Pause the task first. Then add a meeting, keep the day unchanged or try a full day of training.",
    ),
  );
  log(tr("找到一个可用时段", "Found a time slot"), reasonFor(p));
  log(
    tr("等你决定是否暂存", "Waiting for you to save"),
    tr(
      "还没保存任务，也没有写入日历。",
      "Nothing has been saved or added to a calendar.",
    ),
    "review",
  );
}
function showDeadline(view) {
  const time = new Date(view.expires).toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  $("expiry").textContent = durable
    ? tr(
        "有效至本地时间 " + time + "，过期后需清除再开始。",
        "Saved until " +
          time +
          " local time. Clear expired tasks to start again.",
      )
    : tr(
        "本页模拟，刷新后任务会丢失。",
        "This example is temporary. Refreshing clears it.",
      );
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
    v.day +
    " · " +
    v.duration +
    tr(" 分钟，会议间隔 ", " min · Buffer ") +
    v.buffer +
    tr(" 分钟", " min");
  $("revision").textContent = tr("版本 ", "Revision ") + v.revision;
  draw(tr("暂存前", "Before pause"), v.before.slot);
  showDeadline(v);
  status(
    tr("已暂停", "Paused"),
    v.before.slot,
    tr(
      "这是暂存前的建议。现在要重新读取模拟日程，核对这个空档是否还在。",
      "This was the original suggestion. Resume to see if the time still works.",
    ),
  );
  log(
    tr("已保留学习任务", "Study plan saved"),
    tr(
      "只存演示参数，旧提案没有确认权限。",
      "Only demo settings are saved. Old suggestions cannot be approved.",
    ),
  );
  log(
    tr("等你恢复", "Waiting to resume"),
    durable
      ? tr(
          "现在可以刷新页面，或直接选择日程变化再恢复。",
          "Try refreshing this page. Choose what changed, then resume the task.",
        )
      : tr(
          "请直接选择日程变化再恢复。",
          "Choose what changed, then resume the task.",
        ),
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
  $("revision").textContent = tr("版本 ", "Revision ") + item.revision;
  draw(tr("暂存前", "Before pause"), before.slot);
  draw(tr("重新检查", "After checking"), after.slot, item.added);
  status(
    after.slot
      ? tr("请重新确认", "Review again")
      : tr("需要调整", "Adjust plan"),
    after.slot || tr("没有空档", "No opening"),
    !after.slot
      ? english
        ? reasonFor(after)
        : after.reason
      : item.moved
        ? tr(
            "临时会议占用了 " +
              before.slot +
              "。我重新查了空档，换成了仍能完成计划的时段。",
            "A meeting took " +
              before.slot +
              ". I checked your schedule again and found a new slot. Does it work for you?",
          )
        : tr(
            "最新日程没有变化。重新检查后，原来的时段仍然可用。",
            "Your schedule is unchanged. I checked again and the original time is still free.",
          ),
  );
  log(
    tr("恢复任务", "Resumed the task"),
    tr(
      "已核对日期、有效期和本地版本。旧建议无法导出。",
      "Checked the date, expiry and revision. Old proposals are no longer valid.",
    ),
  );
  log(tr("重新读取模拟日程", "Checked the sample calendar"), addedEvent(item));
  log(
    tr("再查一次空档", "Searched again"),
    reasonFor(after),
    after.slot ? "" : "hold",
  );
  log(
    after.slot
      ? tr("等待本人确认", "Ready for your review")
      : tr("停止生成提案", "Stopped without a proposal"),
    after.slot
      ? tr(
          "确认仅对本次检查有效。",
          "Confirmation only applies to this revision.",
        )
      : tr(
          "原有会议全部保留。请选择其他日程变化。",
          "No meetings were changed. Try another scenario.",
        ),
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
    tr("已生成草稿", "Draft ready"),
    selection,
    tr(
      "已生成 focus.ics 并请求本地下载。暂存已清除，没有写入在线日历。",
      "Requested a local download of focus.ics and cleared the task. No online calendar was changed.",
    ),
  );
  log(
    tr("完成一次确认", "Confirmed once"),
    tr("同一份提案无法再次导出。", "This proposal cannot be exported again."),
  );
}
async function remove() {
  await discard(store, raw);
  raw = null;
  await initial();
  note(
    tr(
      "已清除本次暂存。没有更改个人助理的其他偏好。",
      "Cleared this task. Your other preferences are unchanged.",
    ),
  );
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
    note(
      tr(
        "已选择新的日程情况。请重新检查空档。",
        "The scenario changed. Check the schedule again.",
      ),
    );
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
  $("badge").textContent = durable
    ? tr("本地规则 · 虚构日程", "Local rules · Sample day")
    : tr("本页模拟", "This tab only");
  await restore();
});
