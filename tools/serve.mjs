import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { run } from "../docs/runtime.mjs";
import { mlxPlanner, recorder } from "./planner.mjs";
const {
  values: { mlx },
} = parseArgs({ options: { mlx: { type: "string" } } });
const port = Number(process.env.PORT || 4793);
const hosts = ["127.0.0.1:" + port, "localhost:" + port];
const planner = mlx ? mlxPlanner(mlx) : null;
const types = {
  mjs: "text/javascript",
  css: "text/css",
  html: "text/html",
  json: "application/json",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  txt: "text/plain",
};
let busy = false;
createServer(async (req, res) => {
  const route = req.url.split("?")[0];
  const send = (code, text = "", type = "text/plain") =>
    res
      .writeHead(code, {
        "Content-Type": type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
      })
      .end(text);
  if (!hosts.includes(req.headers.host)) return send(403);
  if (route === "/model") {
    if (
      !planner ||
      req.method !== "POST" ||
      req.headers.origin !== "http://" + req.headers.host ||
      req.headers["content-type"] !== "application/json"
    )
      return send(403);
    if (busy) return send(409);
    busy = true;
    try {
      let s = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        s += chunk;
        if (s.length > 12000) return send(413);
      }
      const input = JSON.parse(s);
      const history = [];
      const choose = recorder(planner, history);
      const route = await choose({
        goal: input.goal,
        available: ["work", "personal", "ask_user"],
      });
      if (route === input.kind && ["work", "personal"].includes(route)) {
        const result = await run(input, { choose, source: "model" });
        if (result.status === "failed") return send(502);
      }
      return send(200, JSON.stringify({ history }), "application/json");
    } catch {
      return send(400);
    } finally {
      busy = false;
    }
  }
  const file = route === "/" ? "index.html" : route.slice(1);
  if (
    req.method !== "GET" ||
    !/^(?:assets\/)?[a-zA-Z0-9-]+\.(?:html|mjs|css|svg|woff2|txt|json)$/.test(
      file,
    )
  )
    return send(404);
  try {
    let body = await readFile(new URL("../docs/" + file, import.meta.url));
    if (planner && file === "index.html")
      body = body
        .toString()
        .replace('<html lang="zh-CN"', '<html lang="zh-CN" data-mlx="true"');
    return send(200, body, types[file.split(".").pop()]);
  } catch {
    return send(404);
  }
}).listen(port, "127.0.0.1", () =>
  console.log("http://127.0.0.1:" + port + (planner ? " · MLX enabled" : "")),
);
process.on("SIGTERM", () => {
  planner?.close();
  process.exit(0);
});
process.on("SIGINT", () => {
  planner?.close();
  process.exit(0);
});
