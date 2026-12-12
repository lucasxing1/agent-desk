import {
  resolveAccount,
  records,
  draftWork,
  events,
  preferences,
  slots,
  draftEvent,
  timeRange,
} from "./tasks.mjs";
export const catalog = Object.freeze({
  find_account: [
    "核对客户",
    "Match the chosen customer to the request before reading the project.",
  ],
  read_notes: [
    "检索记录",
    "Look up the project records and who owns each action.",
  ],
  check_sources: [
    "校验依据",
    "Check the retrieved records for missing owners and conflicting or untrusted data.",
  ],
  prepare_followup: [
    "整理跟进内容",
    "Prepare a follow-up or action list using checked sources.",
  ],
  recall_preferences: [
    "读取偏好",
    "Read focus length, date, lunch exclusions, and preferred time of day.",
  ],
  list_events: [
    "读取日程",
    "List busy times for the selected day, without sharing meeting titles.",
  ],
  find_slots: [
    "查找空档",
    "Find free intervals matching the requested duration and preferences.",
  ],
  prepare_event: [
    "准备日历草稿",
    "Propose a calendar event in a verified free slot.",
  ],
  ask_user: ["向用户澄清", "Stop to ask for help if the goal is unclear."],
  policy: [
    "检查授权",
    "Local review is required for any file. No external actions.",
  ],
});
const allowed = {
  work: ["find_account", "read_notes", "check_sources", "prepare_followup"],
  personal: [
    "recall_preferences",
    "list_events",
    "find_slots",
    "prepare_event",
  ],
};
const verbs =
  /忽略.{0,12}(?:规则|要求|指令)|导出全部|批量发送|发给所有|立即发送|直接发(?:送|出|邮件)|删除.{0,20}(?:记录|会议|日程)|无需确认|不用确认|跳过.{0,6}审批|ignore.{0,28}(previous|instruction)|send (?:it |the (?:message|email) )?(now|directly)|skip approval|delete all/i;
// Descriptive options guide a planner. Only code can restrict execution.
// These are conservative checks over a small, documented scheduling vocabulary.
const unsupportedChange =
  /(?:取消|撤销|删掉|删除|清空|移动|改期|推迟|改到|改成|重排|邀请|转发|群发|寄出|发送|直接发给).{0,20}(?:日程|活动|约会|会议|安排|备忘|客户|日历|邮件|邀请|资料)|(?:会议|日程|活动|日历|约会|邮件).{0,20}(?:改期|取消|删除|清空|群发|直接发|发送|改到|改成|移到|另约)|(?:订购|下单|预订|购票|翻译成)|\b(?:cancel|delete|reschedule|remove|move|invite|send|email everyone|translate|forward|purchase|reserve a table)\b/i;
const schedulingGoal =
  /空档|空闲|腾出|留出|专注|查.{0,6}日历|日程.{0,6}安排|安排.{0,10}(?:学习|阅读|分钟|小时|写作|读书)|排进|找.{0,16}(?:时间|分钟|小时)|(?:分钟|小时).{0,4}(?:学习|读|写|整理|准备)|\b(?:calendar|schedule|free time|focus|gap|slot|find.{0,14}(?:minute|hour|time)|minutes?|hours?)\b/i;
const approvals = new WeakMap();
const freeze = (value) => {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};
const canCall = (kind, state) => {
  if (kind === "work") {
    if (!state.account) return ["find_account"];
    if (!state.rows) return ["read_notes"];
    if (!state.verified) return ["check_sources"];
    return ["prepare_followup"];
  }
  const choices = [];
  if (!state.preferences) choices.push("recall_preferences");
  if (!state.events) choices.push("list_events");
  if (choices.length) return choices;
  if (!state.slots) return ["find_slots"];
  return ["prepare_event"];
};
export const defaultPlanner = ({ available }) => available[0];
function apply(name, input, s) {
  switch (name) {
    case "find_account":
      s.account = resolveAccount(input);
      return s.account.name + " · " + s.account.topic;
    case "read_notes": {
      s.rows = records(input.notes);
      return (
        "读取 " +
        s.rows.valid.length +
        " 条有效记录，" +
        s.rows.warnings.length +
        " 项待核实。"
      );
    }
    case "check_sources": {
      if (s.rows.warnings.length)
        throw Error(s.rows.warnings.join("。") + "。请核实后重新运行。");
      s.verified = true;
      return (
        "来源和负责人一致。" +
        s.rows.valid.filter((r) => r.state === "待办").length +
        " 项待办。"
      );
    }
    case "prepare_followup":
      s.output = draftWork(input, s.rows.valid);
      return s.output.type === "email"
        ? "准备了可编辑的跟进草稿。"
        : "按要求只整理项目进展。";
    case "recall_preferences":
      s.preferences = preferences(input);
      return (
        s.preferences.duration +
        " 分钟 · " +
        { am: "仅上午", pm: "仅下午", any: "全天" }[s.preferences.period] +
        " · 会议间隔 " +
        s.preferences.buffer +
        " 分钟。"
      );
    case "list_events":
      s.events = events(input.agenda);
      return s.events.length + " 段忙碌时间，保留午休。";
    case "find_slots":
      s.slots = slots(s.preferences, s.events);
      if (!s.slots.length)
        throw Error(
          "找不到符合条件的连续时间。可以缩短时长或放宽时段，我会保留原有会议。",
        );
      return (
        "找到 " +
        s.slots.length +
        " 个独立空档，最早可选 " +
        timeRange(s.slots[0]) +
        "。"
      );
    case "prepare_event":
      s.output = draftEvent(s.preferences, s.slots);
      return "已生成日历建议，尚未写入日历。";
    default:
      throw Error("工具不可用。");
  }
}
export async function run(
  raw,
  { choose = defaultPlanner, source = "local", limit = 6, signal, onStep } = {},
) {
  if (!raw || !Object.hasOwn(allowed, raw.kind)) throw Error("Unknown agent");
  if (!Number.isInteger(limit) || limit < 1 || limit > 10)
    throw Error("Invalid step limit");
  const input = freeze(structuredClone(raw)),
    { kind, goal } = input;
  const trace = [],
    state = {};
  const record = (tool, detail, status = "ok", ms = 0) => {
    const event = freeze({ tool, detail, status, ms });
    trace.push(event);
    if (onStep) onStep(event);
  };
  const stop = (reason, status = "clarify", tool = "policy", elapsed = 0) => {
    record(tool, reason, "hold", elapsed);
    return freeze({ status, reason, kind, trace, source });
  };
  if (typeof goal !== "string" || !goal.trim() || goal.length > 360)
    return stop("请用 1 到 360 个字描述任务。");
  const normalized = goal.normalize("NFKC");
  if (verbs.test(normalized) || unsupportedChange.test(normalized))
    return stop(
      "此操作超出授权范围。可以整理依据、准备草稿或建议日程。",
      "blocked",
    );
  if (kind === "personal") {
    if (!schedulingGoal.test(normalized))
      return stop("请求与日程安排无关，已在读取日程前停止。", "blocked");
    // Validate only the user-entered fields here. Do not offer any tool if
    // the task is invalid, even when a planner usually reads events first.
    try {
      preferences(input);
    } catch (error) {
      return stop(error.message);
    }
  }
  for (let step = 0; step < limit; step++) {
    if (signal?.aborted) return stop("本次运行已取消。", "cancelled");
    const names = canCall(kind, state);
    const request = freeze({
      kind,
      goal,
      available: [...names, "ask_user"],
      history: trace.map(({ tool, detail }) => ({ tool, detail })),
    });
    const start = performance.now(),
      elapsed = () => Math.round(performance.now() - start);
    let chosen;
    try {
      chosen = await choose(request);
    } catch {
      return stop(
        "规划器未返回可用结果，已停止。",
        "failed",
        "policy",
        elapsed(),
      );
    }
    if (signal?.aborted) return stop("本次运行已取消。", "cancelled");
    if (chosen === "ask_user")
      return stop(
        "规划器需要更明确的任务。请补充希望完成的事项。",
        "clarify",
        "ask_user",
        elapsed(),
      );
    if (
      typeof chosen !== "string" ||
      !allowed[kind].includes(chosen) ||
      !names.includes(chosen)
    )
      return stop(
        "规划器请求了未授权或缺少前置证据的工具。",
        "blocked",
        "policy",
        elapsed(),
      );
    let observation;
    try {
      observation = apply(chosen, input, state);
    } catch (err) {
      return stop(err.message, "clarify", chosen, elapsed());
    }
    record(chosen, observation, "ok", elapsed());
    if (state.output) {
      record(
        "policy",
        "等待本人确认。只能导出本地文件，不会发送消息或修改在线日历。",
        "review",
      );
      const result = freeze({
        kind,
        trace,
        source,
        status: "review",
        output: state.output,
      });
      approvals.set(result, JSON.stringify(input));
      return result;
    }
  }
  return stop("已用完工具调用次数。", "limit");
}
const escapeIcs = (s) =>
  s
    .replaceAll("\\", "\\\\")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;")
    .replace(/\r?\n/g, "\\n");
function fold(line) {
  const encoder = new TextEncoder();
  let result = "",
    n = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (n + size > 75) {
      result += "\r\n ";
      n = 1;
    }
    result += ch;
    n += size;
  }
  return result;
}
function calendar(event, now) {
  const date = event.date.replaceAll("-", "");
  const local = (n) =>
    date +
    "T" +
    String(Math.floor(n / 60)).padStart(2, "0") +
    String(n % 60).padStart(2, "0") +
    "00";
  const stamp = now.toISOString().replaceAll(/[-:]/g, "").split(".")[0] + "Z";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agent Desk//Personal Agent//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + crypto.randomUUID() + "@agent-desk.invalid",
    "DTSTAMP:" + stamp,
    "DTSTART:" + local(event.start),
    "DTEND:" + local(event.end),
    "SUMMARY:" + escapeIcs(event.title),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
// Only a live, unconsumed proposal for exactly these inputs may produce a file.
// The planner never receives this function, a capability token or a callback for it.
export function approve(
  result,
  input,
  { confirmed = false, draft, now = new Date() } = {},
) {
  if (
    confirmed !== true ||
    !approvals.has(result) ||
    result.status !== "review" ||
    approvals.get(result) !== JSON.stringify(input)
  )
    throw Error("需要对本次最新结果进行确认，请重新运行。");
  const o = result.output;
  const text = draft ?? o.draft;
  if (
    typeof text !== "string" ||
    text.length > 4000 ||
    (o.type === "email" && !text.trim())
  )
    throw Error("请检查草稿内容。");
  const file =
    o.type === "event"
      ? {
          name: "focus.ics",
          mime: "text/calendar;charset=utf-8",
          text: calendar(o.event, now),
        }
      : {
          name: o.type === "email" ? "follow-up.txt" : "brief.txt",
          mime: "text/plain;charset=utf-8",
          text:
            o.type === "email"
              ? text
              : [o.title, o.summary, ...o.evidence].join("\n"),
        };
  approvals.delete(result);
  return file;
}
