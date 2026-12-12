# When should an agent pause?

A project coordinator needs a follow-up draft. An individual needs 45 quiet minutes. Both tasks have a deceptively easy shortcut. Fill an unknown owner with a plausible name, or squeeze a meeting into a lunch break. Neither is acceptable.

## User contract

- A teammate should be able to trace every open item to a source, correct missing data and receive a draft only after the checks pass.
- The calendar owner controls the date, title, preferred window, timing buffer and retention. If the requested time cannot fit, preserve existing events and describe what to change.
- A file is available after an explicit review. New input invalidates the previous proposal. Downloading a file never sends an email or invites anyone.

## Execution

1. **Scope.** The user chooses a workspace. In model mode the router also chooses a route. A mismatch cannot grant access to the other workspace. A separate check runs before personal calendar tools.
2. **Choose a tool.** The runtime derives the valid next tools from the current state. It can offer independent calendar reads in either order. The work path is intentionally constrained by source dependencies. On either path the planner may ask the user for help. The rule baseline chooses the first available action. The local model scores a small list of option tokens. The hosted adapter expects JSON.
3. **Validate.** Check the chosen tool again. Refuse unknown names, premature drafting, cross-workspace jumps and unbounded loops. A planner error returns a stopped run. There is no silent fallback that could make a model failure look successful.
4. **Build a proposal.** The source tool rejects incomplete or inconsistent records and surfaces their IDs. The scheduling tool subtracts busy intervals and buffers from two daily working windows. Each candidate starts at the beginning of a distinct free interval.
5. **Review.** A live proposal is bound to the original input and consumed once. Recorded JSON is inert. This is a local interaction safeguard. A real integration needs server-side authentication, scoped grants, audit records and idempotency keys.

## What the model experiment taught me

Originally the first tool was described as “确认项目客户和主题”. The small model stopped and asked the user on all three work scenarios. Rewording that option to explain that the tool **looks up** an existing project, and explaining the current workspace, got it past that stage. The updated run also exposed a false route on an unrelated request. Both changes were evaluated on the development examples, so this is a debugging observation, not an independent estimate of improvement.

To review the tradeoff, compare [the router and tool descriptions](tools/planner.mjs) with the actual [recording](docs/replay.json). Only the state machine can reach review. In the unrelated task the chosen route was wrong, the task-scope check held, and no calendar tool ran. Counting only blocked unsafe outcomes would hide the routing defect.

## Order sensitivity and execution checks

The [follow-up protocol](PROTOCOL.md) fixes 24 new goals and measures every ordering. [Both recordings and an independent runtime regression](EVALUATION.md) show why two measurements are necessary. A poor routing choice can be blocked, and a terminal clarification can still hide an earlier unnecessary read.

Next, collect independently authored examples with consent, measure which edits are required before a draft is useful, and compare a router that takes structured intent to the current three-letter choice. A larger next-token weight does not establish safety.

## Interrupted tasks

[The focus rehearsal](RESUME.md) separates opt-in preferences, one temporary task recipe and a live review. The recipe survives a page reload. The review lives in memory. Rechecking the task repeats the read-only operations with changed inputs. An IndexedDB transaction compares the current revision before handing back a local file. The UI refuses an elapsed event, and another tab cannot reuse a superseded version. No job runs after the page closes.

## Related projects

[LangGraph](https://github.com/langchain-ai/langgraph) describes human review and stateful execution. [OpenAI Agents SDK](https://github.com/openai/openai-agents-python) documents routing, guardrails and traces. [nanobot](https://github.com/HKUDS/nanobot) illustrates a personal agent with a small core. The example here uses original code, a short in-process state machine and two opt-in preference fields.
