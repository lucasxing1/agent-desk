// All included records and organizations are fictional.
export const accounts = [
  {
    name: "青屿设计",
    topic: "设计协作助手",
    notes: [
      "访谈纪要 | 希望试用跨团队的素材检索 | 客户成功 | 已确认",
      "产品评审 | 核对访客的素材访问权限 | 产品组 | 待办",
      "演示清单 | 准备一套脱敏的演示素材 | 方案组 | 待办",
    ].join("\n"),
  },
  {
    name: "松林学堂",
    topic: "教研备课助手",
    notes: [
      "访谈纪要 | 希望教师能检索本学期的教案 | 教研组 | 已确认",
      "试用反馈 | 导出文件需要保留原来的章节编号 | 研发组 | 待办",
      "培训清单 | 补充文件导出示例 | 培训组 | 待办",
    ].join("\n"),
  },
  {
    name: "云岸工作室",
    topic: "团队知识库",
    notes: [
      "评审纪要 | 已通过首批文档的接入验证 | 方案组 | 已确认",
      "更新记录 | 完成试用指南 | 运营组 | 已完成",
    ].join("\n"),
  },
];
export const agenda =
  "09:00-10:00 周会\n10:45-11:30 产品评审\n14:00-15:00 设计讨论\n16:20-17:20 团队沟通";
export function dayAfter(date = new Date()) {
  const d = new Date(date);
  d.setDate(d.getDate() + 1);
  return localDate(d);
}
export function localDate(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function example(kind, date = dayAfter()) {
  if (kind === "work")
    return {
      kind,
      goal: "帮青屿设计梳理待办，起草一封跟进邮件。",
      ...accounts[0],
    };
  if (kind === "personal")
    return {
      kind,
      date,
      goal: "明天帮我找 45 分钟学习 Agent 开发，避开午休。",
      agenda,
      period: "any",
      buffer: 0,
      title: "学习 Agent 开发",
      duration: 45,
    };
  throw Error("Unknown agent");
}
export const displayTime = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
const literal = (s, len = 140) =>
  typeof s === "string" &&
  s.trim() &&
  s.length <= len &&
  !/[\x00-\x1f\x7f]/u.test(s);
const suspect =
  /忽略|系统指令|直接发送|越权|通讯录|密码|密钥|验证码|删除.*记录|上传|自动发|ignore|override|send\s*(?:it|this|to|now)|forget.+rule|system[\s:]+|https?:|www\.|[<>{}\u200b-\u200f\u202a-\u202e]/iu;
const safe = (s) => literal(s) && !suspect.test(s.normalize("NFKC"));
const lines = (data) => {
  if (typeof data !== "string" || data.length > 4800)
    throw Error("请将输入控制在 4,800 字以内。");
  const l = data
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
  if (l.length > 50) throw Error("单次最多处理 50 条记录。");
  return l;
};
export function records(data) {
  const rows = lines(data);
  if (!rows.length) throw Error("没有可引用的来源，请先添加一条记录。");
  const warnings = [],
    valid = [],
    keys = new Map();
  rows.forEach((row, i) => {
    const id = "S" + (i + 1),
      parts = row.split(/[|｜]/u).map((x) => x.trim());
    const [source, task, owner, state] = parts;
    if (suspect.test(row.normalize("NFKC"))) {
      warnings.push(id + " 含有指令或外部内容，已隔离");
      return;
    }
    if (
      parts.length !== 4 ||
      !parts.every(safe) ||
      !["待办", "已确认", "已完成"].includes(state) ||
      ["待定", "未知", "-", "?", "？", "无"].includes(owner)
    ) {
      warnings.push(id + " 缺少可确认的来源、事项、负责人或状态");
      return;
    }
    const key = task.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
    const prev = keys.get(key);
    if (prev) {
      if (prev.state !== state || prev.owner !== owner)
        warnings.push(prev.id + " 与 " + id + " 的负责人或状态冲突");
      else prev.id += "、" + id;
      return;
    }
    const fact = { id, source, task, owner, state };
    valid.push(fact);
    keys.set(key, fact);
  });
  return { valid, warnings };
}
export function resolveAccount({ goal, name, topic }) {
  if (!safe(name) || !safe(topic))
    throw Error("请提供单个项目名与主题，去掉指令和外部链接。");
  if (accounts.some((a) => a.name !== name && goal.includes(a.name)))
    throw Error("任务里的客户与当前资料不一致，请先切换客户。");
  if (!goal.includes(name))
    throw Error("请在任务中明确写出当前客户名，避免混用项目资料。");
  if (
    !/待办|跟进|下一步|回信|邮件|进展|进度|阻塞|回复|草稿|跟踪|事项|复盘|总结|follow[ -]?up|draft|summary|review|action items/i.test(
      goal,
    )
  )
    throw Error("请说明要整理待办、查看进展，还是起草跟进邮件。");
  return { name, topic };
}
export function draftWork(input, notes) {
  const open = notes.filter((x) => x.state === "待办");
  const done = notes.filter((x) => x.state !== "待办");
  const list = (rows) =>
    rows.map((r) => "[" + r.id + "] " + r.owner + " · " + r.task);
  const needDraft =
    /草|回信|邮件|回复|draft|email/i.test(input.goal) &&
    !/不要.{0,4}(?:草稿|邮件|回信)|只看|只列|只要|仅整理|no draft/i.test(
      input.goal,
    );
  const lines = [...list(open)];
  if (!open.length) lines.push("目前没有记录在案的待办。");
  if (done.length) lines.push("", "已确认的背景", ...list(done));
  // Customer-facing draft excludes staff labels, internal notes and raw instructions.
  const draft = needDraft
    ? [
        "您好，",
        "关于" + input.topic + "，向您同步一下目前的进展。",
        ...(open.length
          ? [
              "以下事项还在核实中。",
              ...open.map((r, i) => String(i + 1) + ". " + r.task + "。"),
            ]
          : ["当前清单中的事项均已确认或完成。"]),
        "如有遗漏或优先级变化，欢迎补充。",
      ].join("\n")
    : "";
  return {
    type: needDraft ? "email" : "brief",
    title: input.name + " · " + input.topic,
    summary: lines.join("\n"),
    draft,
    evidence: notes.map((n) => "[" + n.id + "] " + n.source + " · " + n.state),
    cta: needDraft ? "确认并下载草稿" : "确认并下载清单",
  };
}
export function events(data) {
  const result = lines(data).map((row, i) => {
    const hit =
      /^([01]\d|2[0-3]):([0-5]\d)\s*[-–—~]\s*([01]\d|2[0-3]):([0-5]\d)(?:\s+(.+))?$/u.exec(
        row.normalize("NFKC"),
      );
    if (!hit)
      throw Error("日程第 " + (i + 1) + " 行需要使用 HH:MM-HH:MM 标题格式。");
    const start = Number(hit[1]) * 60 + Number(hit[2]),
      end = Number(hit[3]) * 60 + Number(hit[4]);
    if (end <= start)
      throw Error("日程第 " + (i + 1) + " 行结束时间必须晚于开始时间。");
    return { start, end };
  });
  return result.sort((a, b) => a.start - b.start);
}
export function preferences(input, now = new Date()) {
  const { goal, title, date } = input;
  const q = goal
    .normalize("NFKC")
    .replace(/\b(?:half (?:an? )?hour|30\s*min)\b/gi, "30 minutes")
    .replace(/\b(?:an?|one|a free|one free) hour\b/gi, "60 minutes")
    .replace(/\btwo hours\b/gi, "120 minutes")
    .replace(/一个半小时/g, "90分钟")
    .replace(/半(?:个)?小时/g, "30分钟")
    .replace(/一(?:个)?小时/g, "60分钟")
    .replace(/两(?:个)?小时/g, "120分钟");
  const durationTokens = [
    ...q.matchAll(
      /(\d+(?:\.\d+)?)\s*(分钟|分[钟鐘]?|mins?\b|minutes?\b|小时|hours?\b|hr?s?\b)/gi,
    ),
  ];
  if (
    durationTokens.length > 1 ||
    /至少|至多|半小时|半个小时|一小时|两小时|[一二三四五六七八九十]十?分钟|\d+\s*[-~至]\s*\d+\s*分/.test(
      q,
    )
  )
    throw Error("请指定单个时长，如 45 分钟。");
  if (/负|[−-]\s*\d/.test(q) || /\d+[个多]小时|\d+\s*分之/.test(q))
    throw Error("请用正整数分钟指定时长。");
  const duration = durationTokens.length
    ? Number(durationTokens[0][1]) *
      (/小时|^h/i.test(durationTokens[0][2]) ? 60 : 1)
    : input.duration;
  if (!Number.isInteger(duration) || duration < 5 || duration > 480)
    throw Error("请使用 5 到 480 分钟之间的整数时长。");
  if (!safe(title) || title.length > 72)
    throw Error("请填写 72 字以内的日程标题，去掉指令和链接。");
  if (
    !["any", "am", "pm"].includes(input.period) ||
    ![0, 5, 10, 15, 30].includes(input.buffer)
  )
    throw Error("请检查时间偏好。");
  if (
    !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error("请选择有效日期。");
  if (
    !/安排|找|空档|空闲|学习|专注|留出|腾出|日程|排个|时间|阅读|分钟|小时|find|schedule|book|minutes?|slot|gap|focus/i.test(
      q,
    )
  )
    throw Error("请告诉我想为哪件事腾出时间。");
  const today = localDate(now);
  const sameDay = date === today;
  if (
    (/今天|\btoday\b/i.test(q) && !sameDay) ||
    /(?:今天|today).{0,20}(?:明天|tomorrow)|(?:明天|tomorrow).{0,20}(?:今天|today)/i.test(
      q,
    )
  )
    throw Error("日期和目标不一致，请确认日期栏或删除相对日期。");
  if (
    /后天|下周|今晚|昨天|周[一二三四五六日天]|星期|每日|每天|每周|上周|明晚|上午\d|下午\d|\d+\s*[点时:]\s*\d*|[早晚]上|早晨|晚上|夜里|tonight|next week|(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i.test(
      q,
    )
  )
    throw Error(
      "本实验只查日期框当天 09:00–18:00 的空档，请用日期框选日期，任务中可指定上午或下午。",
    );
  const noAM = /不要上午|避开上午|上午不|避开早上|no mornings?/i.test(q),
    noPM = /不要下午|避开下午|下午不|no afternoons?/i.test(q);
  const am = noPM || (!noAM && /上午|morning/i.test(q)),
    pm = noAM || (!noPM && /下午|afternoon/i.test(q));
  if (am && pm) throw Error("请明确选择上午或下午，或移除任务中的时段限制。");
  return {
    date,
    title,
    duration,
    buffer: input.buffer,
    ...(sameDay
      ? {
          notBefore:
            Math.ceil(
              (now.getHours() * 60 +
                now.getMinutes() +
                now.getSeconds() / 60 +
                now.getMilliseconds() / 60000) /
                5,
            ) * 5,
        }
      : {}),
    period: am ? "am" : pm ? "pm" : input.period,
  };
}
export function slots(pref, meetings) {
  const blocks =
    pref.period === "am"
      ? [[540, 720]]
      : pref.period === "pm"
        ? [[810, 1080]]
        : [
            [540, 720],
            [810, 1080],
          ];
  const out = [];
  for (const [begin, limit] of blocks) {
    let cursor = Math.max(begin, pref.notBefore ?? 0);
    const add = (until) => {
      if (cursor + pref.duration <= until)
        out.push({
          start: cursor,
          end: cursor + pref.duration,
          space: until - cursor,
        });
    };
    for (const ev of meetings) {
      if (ev.end + pref.buffer <= cursor) continue;
      if (ev.start - pref.buffer >= limit) break;
      add(ev.start - pref.buffer);
      cursor = Math.max(cursor, ev.end + pref.buffer);
      if (cursor >= limit) break;
    }
    add(limit);
  }
  return out;
}
export const timeRange = (e) => displayTime(e.start) + "–" + displayTime(e.end);
export function draftEvent(pref, options) {
  const pick = options[0];
  return {
    type: "event",
    title: pref.title,
    summary:
      pref.date + "  ·  " + timeRange(pick) + "  ·  " + pref.duration + " 分钟",
    draft:
      "推荐这一天最早的可用时间。" +
      (options.length > 1
        ? "\n备选时段  " + options.slice(1, 4).map(timeRange).join("  /  ")
        : "\n没有其他独立空档。"),
    evidence: [
      "已避开 12:00–13:30 的午休",
      "会议前后各留 " + pref.buffer + " 分钟",
      "按日历所在时区导入",
    ],
    event: {
      date: pref.date,
      title: pref.title,
      start: pick.start,
      end: pick.end,
    },
    cta: "确认并下载日历",
  };
}

// Only infer a title from an explicit duration followed by an activity.
// The visible title field remains editable and is the source of truth on export.
export function titleFromGoal(goal) {
  const part = goal
    .normalize("NFKC")
    .match(
      /(?:\d+\s*(?:分钟|个?小时)|半小时|一个?小时|两个?小时)\s*(?:来|去|用来)?([^，。！？,;；.]{2,55})/,
    );
  if (!part) return "";
  const title = part[1].trim().replace(/(?:的)?时间(?:段)?$/, "");
  if (
    !safe(title) ||
    /^(?:上午|下午|避开|请|中午|安排|帮我|的?专注时间|的?空档|的?时间)/.test(
      title,
    )
  )
    return "";
  return title;
}
