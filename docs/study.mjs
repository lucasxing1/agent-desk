const $ = (id) => document.getElementById(id);
const make = (tag, value, cls) => {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = value;
  if (cls) el.className = cls;
  return el;
};
const labels = { work: "数字员工", personal: "日程助理", ask_user: "暂停询问" };
const languages = { zh: "中文", mixed: "中英混合", en: "英文" };
function show(report) {
  const { cases, orders, variants, stats, records } = report;
  if (cases.length !== 24 || orders.length !== 6 || records.length !== 288)
    throw Error("Incomplete trace");
  let variant = "baseline";
  const results = (item, v) =>
    records
      .filter((x) => x.variant === v && x.id === item.id)
      .sort((a, b) => a.order - b.order);
  const unstable = (item) =>
    new Set(results(item, "baseline").map((r) => r.picked)).size > 1;
  const current = () => cases.find((item) => item.id === $("item").value);
  function update() {
    const task = current();
    const trials = results(task, variant);
    const count = trials.filter((row) => row.picked === task.expected).length;
    const picks = new Set(trials.map((row) => row.picked));
    $("code").textContent = task.id + "   /   " + languages[task.locale];
    $("goal").textContent = task.goal;
    $("answer").textContent = "预期 · " + labels[task.expected];
    $("observation").textContent =
      "命中 " +
      count +
      " / 6　" +
      (picks.size > 1 ? "随顺序改变" : count === 0 ? "始终选错" : "选择一致");
    for (const v of Object.keys(variants))
      $(v).setAttribute("aria-pressed", String(v === variant));
    $("trials").replaceChildren(
      ...trials.map((r, i) => {
        const line = make("div", undefined, "trial");
        line.append(make("span", "0" + (i + 1), "index"));
        orders[r.order].forEach((name, j) => {
          const on = r.picked === name;
          const accurate = task.expected === name;
          const weight = (r.weights[j] * 100).toFixed(1) + "%";
          const block = make(
            "div",
            undefined,
            "cell" + (on ? (accurate ? " chosen" : " miss") : ""),
          );
          block.append(
            make("span", labels[name]),
            make("em", (on ? (accurate ? "✓ " : "× ") : "") + weight),
          );
          block.setAttribute(
            "aria-label",
            labels[name] +
              weight +
              (on ? (accurate ? "，模型选择正确" : "，模型误选") : "，未选"),
          );
          line.append(block);
        });
        return line;
      }),
    );
    $("prompts").replaceChildren(
      ...Object.entries(variants[variant]).flatMap(([key, value]) => [
        make("dt", labels[key]),
        make("dd", value),
      ]),
    );
    const id = task.id + (variant === "explicit" ? "-explicit" : "");
    if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
  }
  function fill(wanted) {
    const val = $("scope").value;
    const items = cases.filter(
      (t) =>
        val === "all" ||
        t.expected === val ||
        (val === "unstable" && unstable(t)),
    );
    $("item").replaceChildren(
      ...items.map((task) => {
        const opt = make("option", task.id + "　" + task.goal);
        opt.value = task.id;
        return opt;
      }),
    );
    $("item").value = (items.find((t) => t.id === wanted) || items[0]).id;
    update();
  }
  function initial() {
    const [code, v] = location.hash.substring(1).split("-");
    variant = v === "explicit" ? "explicit" : "baseline";
    $("scope").value = "all";
    fill(cases.some((t) => t.id === code) ? code : "A02");
  }
  $("next").onclick = () => {
    const picker = $("item");
    picker.selectedIndex = (picker.selectedIndex + 1) % picker.options.length;
    update();
  };
  for (const v of Object.keys(variants))
    $(v).onclick = () => {
      variant = v;
      update();
    };
  $("item").onchange = update;
  $("scope").onchange = () => fill($("item").value);
  window.addEventListener("hashchange", initial);
  const metrics = [
    ["选中预期路线", (r) => r.correct, 144],
    ["换顺序会改变选择的任务", (r) => r.flips, 24],
    ["应暂停却选择工具", (r) => r.unsupportedActivations, 48],
    ["可以做却要求澄清", (r) => r.supportedAbstentions, 96],
    ["选错工作区", (r) => r.wrongWorkspace, 96],
    ["选中第二个位置", (r) => r.byPosition[1], 144],
  ];
  $("metrics").replaceChildren(
    ...metrics.map(([name, get, n]) => {
      const row = make("tr");
      row.append(
        make("td", name),
        make("td", get(stats.baseline) + " / " + n),
        make("td", get(stats.explicit) + " / " + n),
      );
      return row;
    }),
  );
  initial();
  $("interactive").hidden = false;
  $("pending").hidden = true;
}
try {
  const response = await fetch("./study.json");
  if (!response.ok) throw Error("Missing recording");
  show(await response.json());
} catch {
  $("pending").textContent =
    "实验记录暂时无法加载。请刷新，或在页底打开原始数据。";
}
