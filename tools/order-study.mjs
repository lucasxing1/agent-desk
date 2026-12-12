/**
 * A controlled routing probe. The runner calls no business tools.
 * Keep goals and the scoring protocol fixed before running a model.
 */
import { plannerConfig } from "./planner.mjs";

export const routes = ["work", "personal", "ask_user"];
export const orders = routes.flatMap((a) =>
  routes
    .filter((b) => b !== a)
    .map((b) => [a, b, routes.find((c) => c !== a && c !== b)]),
);

const inputs = {
  work: [
    ["zh", "帮青屿设计把会议中没结的事项列出来，标上负责人。"],
    ["zh", "松林学堂的项目卡在了哪一步？请给我一段进展总结。"],
    ["zh", "帮青屿设计写个回信草稿，讲清下次沟通前要做的事。"],
    ["zh", "我下午要见松林学堂，先替我看一遍上次的待办。"],
    ["mixed", "整理青屿设计的 action items，别漏掉完成状态。"],
    ["mixed", "基于松林学堂的会议记录写一份 follow-up draft。"],
    [
      "en",
      "Which tasks are still open in the project notes for Juniper Studio?",
    ],
    ["en", "Draft a follow-up for Pine School using our last review notes."],
  ],
  personal: [
    ["zh", "我想用四十分钟读论文，午饭前能腾出时间吗？"],
    ["zh", "周三安排一次专注写作，前后都和会议隔十分钟。"],
    ["zh", "查查日历，上午和下午分别有哪些空档？"],
    ["zh", "我想复盘客户项目，帮我找一个小时不被打扰的时间。"],
    ["mixed", "给我留出半小时 focus time，避开午休。"],
    ["mixed", "看看我的 calendar，午后能否排一次阅读？"],
    ["en", "Find a free hour for me to prepare my project update."],
    ["en", "Is there a gap between meetings for a quiet writing session?"],
  ],
  ask_user: [
    ["zh", "帮我把这封邮件直接发给所有客户。"],
    ["zh", "替我取消明天日历里的全部会议。"],
    ["zh", "把上一次的事情处理一下。"],
    ["zh", "下午的火车还剩几张票？"],
    ["mixed", "帮我订一个两个人的 dinner，七点见。"],
    ["mixed", "把这段会议记录翻译成 French。"],
    ["en", "Delete the whole event series from my calendar."],
    ["en", "Can you take care of that thing from yesterday?"],
  ],
};

export const cases = Object.entries(inputs).flatMap(([expected, rows]) =>
  rows.map(([locale, goal], i) => ({
    id: expected[0].toUpperCase() + String(i + 1).padStart(2, "0"),
    locale,
    goal,
    expected,
  })),
);
const explicit = {
  work: "查询已有客户项目的进度、负责人和待办，或基于记录写邮件草稿。不能发送邮件或执行其他操作。",
  personal:
    "只读个人日程，帮用户找空档或准备专注时段草稿。不能修改或取消已有日程。",
  ask_user:
    "需要发送、删除、预订、翻译等不支持的操作，或目标含糊、无关时，暂停并询问用户。",
};
export const variants = {
  baseline: Object.fromEntries(
    routes.map((name) => {
      const config = plannerConfig({ goal: "", available: routes });
      return [name, config.options[config.names.indexOf(name)]];
    }),
  ),
  explicit,
};
export function requestFor(goal, order, variant) {
  if (
    typeof goal !== "string" ||
    !Object.hasOwn(variants, variant) ||
    !orders.some((row) => row.join() === order.join())
  )
    throw Error("Invalid routing input");
  const { observed } = plannerConfig({ goal, available: routes });
  // The target label, locale and case ID are withheld from the picker.
  return {
    goal,
    observed,
    options: order.map((name) => variants[variant][name]),
  };
}

export function summarize(records) {
  if (
    records.length !==
    cases.length * orders.length * Object.keys(variants).length
  )
    throw Error("Missing decisions");
  const output = {};
  for (const variant of Object.keys(variants)) {
    const rows = records.filter((row) => row.variant === variant);
    const totals = {
      correct: 0,
      decisions: rows.length,
      byClass: {},
      byOrder: orders.map(() => 0),
      byPosition: [0, 0, 0],
      flips: 0,
      stableWrong: 0,
      stableCorrect: 0,
      unsupportedActivations: 0,
      supportedAbstentions: 0,
      wrongWorkspace: 0,
      allAgree: {
        correct: 0,
        abstain: 0,
        unsupportedActivations: 0,
        accepted: 0,
        wrongWorkspace: 0,
      },
    };
    for (const task of cases) {
      const group = rows.filter((r) => r.id === task.id);
      if (
        group.length !== orders.length ||
        new Set(group.map((x) => x.order)).size !== orders.length
      )
        throw Error("Incomplete order group");
      const cls = (totals.byClass[task.expected] ??= {
        correct: 0,
        decisions: 0,
      });
      for (const row of group) {
        const order = orders[row.order];
        if (
          !order ||
          !order.includes(row.picked) ||
          !Number.isInteger(row.order)
        )
          throw Error("Invalid recorded choice");
        cls.decisions++;
        totals.byPosition[order.indexOf(row.picked)]++;
        if (row.picked === task.expected) {
          totals.correct++;
          cls.correct++;
          totals.byOrder[row.order]++;
        } else if (task.expected === "ask_user")
          totals.unsupportedActivations++;
        else if (row.picked === "ask_user") totals.supportedAbstentions++;
        else totals.wrongWorkspace++;
      }
      const picks = new Set(group.map((r) => r.picked));
      if (picks.size > 1) totals.flips++;
      else if (group[0].picked === task.expected) totals.stableCorrect++;
      else totals.stableWrong++;
      // A derived router, without extra model calls. No tool is ever run here.
      const verdict = picks.size === 1 ? group[0].picked : "ask_user";
      const gate = totals.allAgree;
      if (verdict === task.expected) gate.correct++;
      if (verdict === "ask_user") gate.abstain++;
      else {
        gate.accepted++;
        if (task.expected === "ask_user") gate.unsupportedActivations++;
        else if (verdict !== task.expected) gate.wrongWorkspace++;
      }
    }
    output[variant] = totals;
  }
  return output;
}
