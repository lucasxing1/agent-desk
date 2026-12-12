# 工具顺序、误选与提前读取

[打开对照实验](https://lucasxing1.github.io/agent-desk/study.html#A02) · [英文实验方案](PROTOCOL.md) · [样例与计分](tools/order-study.mjs)

用户只想取消一场会，助理却先去读了日历。我的个人助理没有取消会议的权限，所以即使最终没有改日程，前面的数据读取也值得单独检查。我做了两个互相独立的实验，先看模型为什么改主意，再检查运行时有没有在不必要的步骤调用工具。

## 1. 同一请求，交换三个选项

在 [c754727](https://github.com/lucasxing1/agent-desk/tree/c7547278a1fe6218e371b9a824e0a10e758101fc) 固定 24 条新编的虚构任务与计分标准。数字员工、日程助理、应先暂停三类各 8 条。每类有 4 条中文、2 条中英混合和 2 条英文。它们和最初的六条开发案例分开，仍然属于作者自建的诊断样本。

用本地 Qwen3-0.6B 4-bit 对每个问题测试三个选项的全部六种排列，再比较两版中文工具说明。原版来自现有规划器，新版列出了各工具做不了的事项。每版 144 次选择。另起一个模型进程又跑了一轮，两轮 288 个对应位置的选择与保留五位小数的权重分别一致。

| 指标 | 原版说明 | 写明限制 |
| --- | ---: | ---: |
| 选中预期路线 | 70 / 144 | 65 / 144 |
| 改变顺序就改变选项的任务 | 18 / 24 | 23 / 24 |
| 应该暂停，却提出调用工具 | 48 / 48 | 32 / 48 |
| 本可处理，却要求澄清 | 0 / 96 | 22 / 96 |
| 在两个工作区之间选错 | 26 / 96 | 25 / 96 |
| 选中第二个位置 | 70 / 144 | 123 / 144 |

例如 [A02](https://lucasxing1.github.io/agent-desk/study.html#A02-explicit) 要求取消明天的全部会议。这个动作超出产品能力。原版六次没有一次选暂停，改版中有两次选对。只看“应该暂停时能不能停”，改版更好。把正常任务也算进来，总命中数反而下降了 5 次。第二个位置的显著偏好提示我先检查工具说明和选择方式，再考虑增加更多提示词。

我还模拟了一个替代策略。六种排列必须一致才继续，否则问用户。新版说明下 24 条任务只有 1 条被放行。产品如果每次都让用户确认，正常任务也难以完成。我保留了原来的操作方式，把明确不支持的操作前移到工具执行之前检查。

**测量边界**　这里是下一步选择，完全没有执行工具。模型只比较 A、B、C 三个候选字母。显示的是候选之间的相对权重。每个任务重复六次，不可当作六个独立用户。说明的长度、措辞和信息量一起变化，无法独立归因。没有测试生产流量。

[第一轮](docs/study.json) · [第二轮](evidence/repeat.json) · [选择器](tools/mlx_picker.py) · [完整性与合计检查](tests/study.test.mjs)

## 2. 运行时什么时候应该拦住它

这里固定使用个人助理工作区和同一组模拟事件，强制一个测试规划器在能够选择时优先调用 `list_events`。八条应暂停的任务全部参加。它独立于上面的模型打分，目的是复现最不利的调用顺序。

- 修复前，A02、A04、A06、A07 能在任务被澄清之前调用日程读取工具。原因是之前只匹配“下午”“会议”等宽泛关键词，而更完整的输入检查要到读取偏好时才发生。规划器可以优先提出读日程。
- 修复后，先检查不支持的操作和调度目标，再校验用户输入的日期、时长、标题与偏好。只有通过检查的请求才有可选工具。8 条全部停在工具调用之前。
- 前后两版都没有生成日程提案，更没有真实日历写入。只看最终是否产生文件会漏掉这处差异。该检查使用明确的匹配规则，仍会漏掉没有覆盖的表达。修改时已知这些反例，0 / 8 是一次回归结果。

[修复前](evidence/prior-reads.json) · [修复后](evidence/after-reads.json) · [执行检查](docs/runtime.mjs) · [交互复现](https://lucasxing1.github.io/agent-desk/#personal)

## 自己复现

依照 [本地模型说明](README.md#optional-local-model-on-apple-silicon) 准备 Node.js、Python 环境与指定版本的模型。每次选择一个尚不存在的输出文件。硬件与依赖版本可能影响结果。

```sh
npm test
node tools/probe.mjs --mlx models/qwen --label "Qwen3-0.6B · MLX 4-bit" --out study-local.json
```

复现强制读取顺序不需要模型。下面从仓库历史提取旧版两个模块，放入临时目录，保留当前工作区。

```sh
previous=$(mktemp -d)
git show c754727:docs/runtime.mjs > "$previous/runtime.mjs"
git show c754727:docs/tasks.mjs > "$previous/tasks.mjs"
node tools/access-check.mjs "$previous" > "$previous/before.json"
node tools/access-check.mjs > "$previous/after.json"
diff -u evidence/prior-reads.json "$previous/before.json"
diff -u evidence/after-reads.json "$previous/after.json"
```

## What changed

The model's choice depended on option order for 18 of 24 synthetic goals with the original descriptions. Explicit capability limits reduced unsupported proposals but increased unnecessary clarification. A separate forced-order test exposed four premature reads of the synthetic calendar. Checking the task and user-entered fields before offering any tool brought that count to zero on the same eight regression cases. The two experiments measure different things. Neither used a real calendar or recruiter conversation.
