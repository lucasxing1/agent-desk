// Exercise the same module both languages use, with browser storage unavailable.
// The core tests cover the persisted case and competing revisions separately.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(
  new URL("../docs/resume.html", import.meta.url),
  "utf8",
);
function mockPage() {
  function control() {
    return {
      hidden: false,
      textContent: "",
      style: {},
      children: [],
      append(...elements) {
        this.children.push(...elements);
      },
      replaceChildren(...elements) {
        this.children = elements;
      },
      setAttribute(name, value) {
        this[name] = value;
      },
    };
  }
  const ids = new Map(
    [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, control()]),
  );
  const get = (id) => {
    assert.ok(ids.has(id), id + " is missing in resume.html");
    return ids.get(id);
  };
  get("duration").value = "45";
  get("buffer").value = "0";
  globalThis.document = {
    createElement: control,
    documentElement: { lang: "zh-CN" },
    getElementById: get,
    querySelectorAll: () => [],
  };
  globalThis.addEventListener = () => {};
  globalThis.matchMedia = () => ({ matches: false });
  return get;
}
for (const english of [true, false]) {
  test(
    "walkthrough " +
      (english ? "en" : "zh") +
      " recomputes and withdraws consent on a changed scenario",
    async () => {
      globalThis.location = {
        href: "http://localhost/resume.html" + (english ? "?lang=en" : ""),
      };
      const get = mockPage();
      await import("../docs/resume.mjs?interface=" + (english ? "en" : "zh"));
      assert.equal(document.documentElement.lang, english ? "en" : "zh-CN");
      assert.equal(get("slot").textContent, "10:00–10:45");
      assert.match(
        get("persistence").textContent,
        english ? /unavailable/ : /无法使用/,
      );
      await get("pause").onclick();
      assert.equal(get("approve").hidden, true);
      assert.equal(get("change").value, "collision");
      await get("resume").onclick();
      assert.equal(get("slot").textContent, "15:00–15:45");
      assert.equal(get("approve").hidden, false);
      assert.match(
        get("explain").textContent,
        english ? /meeting took/ : /临时会议/,
      );
      assert.match(get("explain").textContent, /10:00–10:45/);
      get("change").value = "full";
      await get("change").onchange();
      assert.equal(get("approve").hidden, true);
      await get("resume").onclick();
      assert.match(
        get("explain").textContent,
        english ? /No continuous slot/ : /找不到/,
      );
      assert.equal(get("approve").hidden, true);
      assert.equal(get("steps").children.length, 4);
      if (english)
        for (const line of get("steps").children.flatMap((row) => row.children))
          assert.doesNotMatch(line.textContent, /[\u3400-\u9fff]/);
      get("change").value = "same";
      await get("change").onchange();
      await get("resume").onclick();
      assert.equal(get("slot").textContent, "10:00–10:45");
      assert.match(
        get("explain").textContent,
        english ? /unchanged/ : /没有变化/,
      );
      await get("discard").onclick();
      assert.equal(get("approve").hidden, true);
      assert.match(get("notice").textContent, english ? /Cleared/ : /已清除/);
    },
  );
}
