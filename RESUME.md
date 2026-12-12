# 暂停后，已经找好的空档还算数吗？

[打开交互演示](https://lucasxing1.github.io/agent-desk/resume.html) · [状态和确认](docs/resume-core.mjs) · [浏览器存储](docs/resume-store.mjs) · [测试](tests/resume.test.mjs)

助理想帮你给明天留出 45 分钟学习时间。10:00 是一个好建议，但你一直没有点确认。中间有同事约了一个临时会。恢复任务时，个人助理应该记住你想做的事，重新检查哪些时间可用。

## 自己试一次

1. 保留默认 45 分钟和零间隔。看到 10:00–10:45 后点「暂存这次任务」。刷新页面，检查是否还能看到原计划。
2. 选择临时会议占用原时段，再点「恢复任务并重新检查」。检查新旧时间轴，推荐开始时间应该变为 15:00。午休前和 13:30 开始的两个空档各只有半小时。
3. 改成「新增全天培训」，再恢复。没有可选时间，页面不会提供下载。
4. 选择「日程保持不变」，再次恢复。10:00 再次可用，仍要你亲自确认。确认后只会请求下载一份本地 `focus.ics`。不连接任何日历服务。

如果希望测试并发，请在同一浏览器内打开第二个标签页。让它也恢复同一任务，再回到第一个页面点击旧确认。旧页面应该提示重新读取，无法生成第二份日程。

## 状态机

| 从哪里开始 | 用户操作 | 做了哪些检查 | 结果 |
| --- | --- | --- | --- |
| 初始预览 | 暂存 | 限定枚举值，检查存储位为空 | 记录任务参数，版本 0 |
| 暂存 | 重新打开 | 验证结构、版本、有效期和本地日期 | 展示原计划，无法直接导出 |
| 等待恢复 | 选择场景并恢复 | 重新运行工具，再以旧版本为条件提交新版本 | 提供新建议或解释为何没有空档 |
| 等待确认 | 改变情景 | 放弃内存中的旧提案 | 需要重新检查 |
| 等待确认 | 确认 | 核实对象、有效期、版本与存储位置，先消费暂存，再生成文件 | 只请求一次本地下载 |
| 任意暂存状态 | 清除 | 只清除当前看到的版本 | 回到初始预览 |

每次重新规划都调用[同一套工具](docs/runtime.mjs)。新增占用从旧提案的实际起止时间计算，日程变化和空档都由程序处理。重新读取、检查与提案的时间轴可以修改输入后复现。

## 我怎样处理三个容易混淆的问题

**偏好与任务。** 主工作区允许用户保存常用时段和会议间隔。恢复实验另用一个单独的 IndexedDB 记录，只存一个虚构任务的日期、时长、间隔、版本、随机编号和保存时间。任意目标、会议文本、日历标题、旧提案、执行许可都不写入。无法访问持久存储时页面会注明只在当前页有效。

**任务与许可。** 暂存可以跨刷新恢复。授权仅存在当次页面的内存中，和那一份新的、待本人确认的提案绑定。恢复时重新走完只读步骤。即使日程完全没有变化，也必须重新确认。时间上限为 20 分钟，遇到本地午夜、时间回拨或过期会拒绝恢复。过期数据留待手动清除，没有后台删除或自动运行。

**界面与执行。** 页面禁按钮能避免误触。防止两个标签页同时消费同一个版本，依靠的是在 IndexedDB 的一次读写事务中比较并替换该记录。下载前先消费当前版本，浏览器中断下载时可能拿不到文件，用户要重新开始。跨设备、跨浏览器、设备时钟不可信和外部服务写入需要在可信服务端另行设计。

## 测试方法

```sh
node --test tests/resume.test.mjs
npm test
```

自动测试将三种时长、三种间隔、三种变化交叉成 27 组。还检查伪造快照、过期和跨日、并发恢复、重复确认、存储故障与更新后旧提案失效。单元测试使用内存存储。另用浏览器验证了 IndexedDB 刷新保留、实测两个标签页先后恢复、旧页被拒绝、清除后不再恢复。这些都是虚构场景。

## 参考与取舍

[LangGraph 的中断与恢复](https://docs.langchain.com/oss/python/langgraph/interrupts)说明了如何把人工确认放入可恢复流程，包括重新执行时应怎样看待副作用。这里用原生 JavaScript 实现小规模本地实验，只允许从演示任务的固定输入重新计算。没有引入工作流框架，没有真实日历授权，也没有在此案例中接入语言模型。

## English summary

[Try the interruption demo](https://lucasxing1.github.io/agent-desk/resume.html?lang=en). Save a synthetic focus task, refresh the page, then add a conflicting meeting. The runtime recomputes available slots from the changed calendar. A saved task never carries an approval. The page uses an IndexedDB transaction to detect stale versions across tabs. One explicit review can request a single local calendar file. This is a single-browser demonstration with rules and fictional data.
