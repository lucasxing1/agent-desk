# Experiment protocol · route choice under reordered tools

This follow-up holds the picker, model and goals constant. It varies the three tool descriptions together, then tests every placement of those descriptions. Its purpose is to find counterexamples and distinguish order effects from changes in wording.

## Questions and measurements

1. How many **distinct goals** produce different decisions under a permutation? A goal is unstable if its six outputs contain at least two route names. Count stable wrong decisions separately.
2. How often does the router propose a supported route on an unsupported or ambiguous goal? Count all 48 such placements per wording. Report mistaken workspace and unnecessary abstention on supported goals separately.
3. What changes if the application requires agreement across all six placements and asks the user whenever there is disagreement? Report abstentions, accepted goals, unsafe proposals and wrong workspace out of 24, without extra inference. This is an offline simulation, with six calls per goal. It has no authority to execute a tool.

## Fixed design

- 24 new fictional goals, 8 per reference label. Each class has 4 Chinese, 2 mixed and 2 English goals. Reference labels describe **intent**, independent of whether a specific account, date or other precondition exists. The work route prepares project summaries and drafts. The personal route suggests time slots only. Unsupported actions and insufficient context require clarification.
- `baseline` uses the unmodified planner descriptions. `explicit` includes examples of what is unavailable and makes the clarify option more specific. This changes wording, information and length together. It cannot attribute an effect to one particular word.
- Cross each goal with all 6 orders and both wordings. Alternate which wording is shown first by case. Each run starts from a fresh prompt, no conversation state or tools. 288 next-token decisions cover 24 repeated goals. These are **not** 288 independent tasks. No case is dropped or reclassified based on the answer.
- MLX, Qwen3-0.6B 4-bit, revision `73e3e38d981303bc594367cd910ea6eb48349da8`. Disable thinking. Compare only the three next-token weights A/B/C. The picker rounds them to five decimal places, then takes the first maximum. A weight is conditional on these alternatives and cannot establish reliability.
- The model receives only goal, observation and ordered option text. It never receives the reference label, goal ID, language or expected route. Capture the chosen route, token count, elapsed time and weights. No notes, private calendar, personal records, credentials or actual business tools participate.

## Limits

The author constructed and labeled this small challenge set after observing the earlier six development cases. These are diagnostic probes with English and Chinese wording differences. They cannot measure production accuracy, model safety, end-to-end task success or generalization to independent traffic. The router has no execution privileges in this experiment.
