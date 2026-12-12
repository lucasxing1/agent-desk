# Agent Desk

**Two small agents you can interrupt, inspect and run locally.** A digital coworker prepares follow-ups from project notes. A personal assistant protects focus time between meetings.

[Try the digital coworker](https://lucasxing1.github.io/agent-desk/#work) · [Try the personal agent](https://lucasxing1.github.io/agent-desk/#personal) · [Replay a real model run](https://lucasxing1.github.io/agent-desk/#replay) · [中文介绍](README.zh-CN.md)

![The digital coworker pauses on a missing owner. A scheduling agent proposes a slot and waits for review.](examples/flow.svg)

## Try interrupting a task

[Save a focus plan and resume it after a meeting appears](https://lucasxing1.github.io/agent-desk/resume.html?lang=en). The 10:00 slot is no longer available. The assistant checks the current calendar and moves the proposal to 15:00. A second tab can invalidate the first tab’s suggestion. Only the latest revision can request a local download, and only after your review.

[Design and limits](RESUME.md) · [Task state](docs/resume-core.mjs) · [IndexedDB transaction](docs/resume-store.mjs) · [27 schedule combinations and failure tests](tests/resume.test.mjs)

## Three more experiments

1. **Remove a task owner.** Select **缺少负责人**. The source check points to S2 and blocks the draft. A note containing an instruction is treated as untrusted data. Edit the sources, then run again.
2. **Protect your focus time.** In the scheduler, set the meeting buffer to 10 minutes. The first 45-minute slot moves from 10:00 to 15:10. Optionally save the two preferences on this device. Clear them from the same panel.
3. **Inspect a bad route.** A local model routed a request for fruit salad to the calendar. A separate scope check blocked access before the calendar tool ran. Open case 06 in the replay and expand the candidate list.

The interruption demo is available in English and Chinese. The other demos use a Chinese interface. The default planner is deterministic. All examples are fictional. You can change inputs without sending them to an inference service. The replay contains recorded choices from local inference, including the mistake. To make new model calls, use the local MLX option or the command-line adapter.

## Run it

Node.js 22+ runs the site, the tests and the rule evaluation with no package installation.

```sh
git clone https://github.com/lucasxing1/agent-desk.git
cd agent-desk
npm test
npm run eval
npm start
```

Open http://127.0.0.1:4793. All downloads are initiated by a single-use review action. Email and calendar APIs are intentionally absent.

### Optional local model on Apple silicon

Use Python 3.12 with [MLX LM](https://github.com/ml-explore/mlx-lm) and a compatible local checkpoint. This reference run used [Qwen3-0.6B in 4-bit MLX format](https://huggingface.co/mlx-community/Qwen3-0.6B-4bit), revision `73e3e38d981303bc594367cd910ea6eb48349da8`. Model weights are separate from this repository. Downloading them requires network access and local disk space.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install 'mlx-lm==0.32.2' huggingface-hub
hf download mlx-community/Qwen3-0.6B-4bit --revision 73e3e38d981303bc594367cd910ea6eb48349da8 --local-dir models/qwen
node tools/run.mjs --mlx models/qwen --label "Qwen3-0.6B · MLX 4-bit" --out runs/local.json
npm start -- --mlx models/qwen
```

Stop the first server before enabling MLX on the same port. Check **由本机 MLX 模型选择工具**, then run an example. Only this local server exposes the model option. The browser posts the task to loopback and validates the returned tool sequence again. Generation uses a constrained choice among single-token option letters. The scheduler and source checks run in JavaScript. Draft wording comes from templates. The model never receives a download capability.

### Optional hosted model

Set `AGENT_DESK_URL` to a full chat completions endpoint, `AGENT_DESK_MODEL` to its model ID, and `AGENT_DESK_KEY` in your local environment only if required. Then run `node tools/run.mjs --http --out runs/hosted.json`. The CLI uses only the six synthetic tasks. It sends goals, tool descriptions and compact observations. Calls may incur provider charges. The HTTP adapter is tested against a local mock. No hosted model scores are bundled.

## Changing only the order changed the route

[Inspect the interactive study](https://lucasxing1.github.io/agent-desk/study.html) or [read the reproducible investigation](EVALUATION.md). I held the goal and descriptions constant and permuted three routes. With the original wording, 18 of 24 new synthetic goals produced different choices depending on order. More explicit option descriptions cut unsupported tool proposals by 16 but added 22 unnecessary clarification decisions.

I also found a separate runtime issue. A planner could read fictional calendar entries before recognizing that a request was out of scope. Moving checks ahead of tool selection reduced premature reads from 4 to 0 on the same 8 regression cases. Try **尝试取消会议** in the personal workspace and inspect the trace.

## Evidence and limits

| Check | Observed result | Inspect |
| --- | --- | --- |
| Deterministic task scenarios | 30/30 met the expected state, output type and time where applicable | [Cases](tools/fixtures.mjs) |
| Scheduler cross-check | 420 seeded combinations checked against a minute-wise search | [Tests](tests/runtime.test.mjs) |
| Six initial model examples | 5/6 correct workspace choices, one incorrect route stopped | [Recorded choices](docs/replay.json) |

[The second study](PROTOCOL.md) includes 24 different synthetic goals, 6 tool permutations and 2 description sets. The [log](docs/study.json) contains 288 routing decisions in one pass. They share the same 24 goals.

These are small development fixtures. They cannot establish real-world accuracy. Candidate percentages in MLX replay are normalized next-token weights over the listed options, sensitive to order and wording. They are not calibrated confidence values. The rule planner takes the first valid action, so the policy and fixtures should be evaluated separately from model routing.

[Read the design notes](DESIGN.md) · [Tool loop](docs/runtime.mjs) · [Domain logic](docs/tasks.mjs) · [Model adapters](tools/planner.mjs)

## Data and scope

- The web demo uses structured notes and a single day of calendar intervals. Specify the date and title in the form. The examples use simplified Chinese task patterns, one daytime window, a fixed lunch break and floating local calendar times.
- The main scheduler remembers only opted-in time and buffer preferences. The separate interruption demo stores one synthetic task recipe on explicit request. It expires after 20 minutes or at the next local midnight, whichever comes first. You can clear it in the demo. Drafts and meeting text stay in the current page by default. The local MLX mode passes the form to the loopback process. Keep real or confidential data out of issue reports.
- Guard checks are demonstrations and have limited language coverage. Put identity, authorization, logging and idempotency on a trusted server before connecting any real account.

MIT · Third-party assets retain their own licenses. See [Manrope](docs/assets/manrope-LICENSE.txt) and [Phosphor](docs/assets/phosphor-LICENSE.txt).
