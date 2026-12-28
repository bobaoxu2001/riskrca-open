# When the planner stops too soon

[Try Shift 14](https://riskrca-open.vercel.app/relay/?case=14). Approve the review. The planner can finish while two revisions still need checking. The desk obtains the missing counts and policy and asks Second Look to recalculate. Start over with **Ask before extra reads** selected. Refresh only one field. The other revision is still missing, so no queue can be recommended. Download the record to compare the permissions and receipts across turns.

In [Shift 3](https://riskrca-open.vercel.app/relay/?case=3), the planner asks the operator a question. The version check cannot answer it on the operator's behalf. Choosing a field starts a new, limited read. In [Shift 10](https://riskrca-open.vercel.app/relay/?case=10), the requested record itself lacks evidence. An additional request cannot repair that.

## A separate test on 36 synthetic notes

The author saw the earlier [30-task comparison](relay-study.md) before designing the fix. This test uses 36 different notes, written by the author. The [design file](../data/guard-design.json) records the cases, scoring software and model weights by hash before the first inference run. The timestamps are local. No external party registered the test.

| Strategy | Complete | Correct decision | Unnecessary holds | Wrong releases | Evidence reads | Model-routed cases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Keywords | 23 | 26 | 10 | 0 | 28 | 0 |
| Keep keyword questions, otherwise check changed versions | 25 | 29 | 7 | 0 | 28 | 0 |
| Keywords plus missed revisions | 28 | 29 | 7 | 0 | 33 | 0 |
| Hybrid | 27 | 30 | 6 | 0 | 31 | 12 |
| Hybrid plus missed revisions | 32 | 33 | 3 | 0 | 36 | 12 |

**What changed?** The last two rows reuse the same planning decisions. The five extra reads changed three final decisions. Two more tasks had already stopped safely but lacked requested evidence. Comparing the two strategies with the revision check, routing 12 cases to Qwen3-4B added four completions at a cost of three additional evidence reads. These are paired differences on these notes only. The test does not measure operator time or estimate a deployment error rate.

A task is complete when the final recommendation or hold is correct, requested records were read and no stale fields remain. Ambiguous notes require a question before any read. A correct hold can therefore fail the full task. Each field read counts once. Receiver verification and transport calls are excluded. Model-routed cases count notes, not individual inference turns.

**Four failures remain.** Cases 2, 22 and 36 asked questions when a decision was possible. Case 26 needed clarification about dates but the planner read evidence before clarifying. It still withheld the recommendation. None of these mistakes can be fixed by automatically reading more after a question.

## Reproduce

Run `node scripts/guard-study.mjs` from the repository root with Node 22. It checks the design, replays the recorded decisions, scores every case and compares every row against the [saved trials](../data/guard-trials.json). No network or model is required. The [case generator](../scripts/guard-cases.mjs), [scorer](../relay/score.mjs) and [revision check](../relay/guard.mjs) are included. To run a fresh experiment in a disposable copy, move the previous trials out of that copy and use `node scripts/guard-study.mjs --run "$MODEL_DIR"` with the matching [local model setup](relay-study.md). Different hardware may produce different choices.

The website uses a separate 31-shift collection, with recorded choices by default and fresh reads after consent. [Browser tests](../tests/guard-browser.mjs) check scope, prior turns and failures on that collection. [Second Look uses a separate implementation](independent.md) for shift decisions. [A caller on another origin](shift-tool.md) can request one decision. The [participant exercise](field.md) measures a different question about transferring evidence. All sites and datasets here belong to this project.

[Fresh local inference in Chrome](guard-browser-live.json) covers five deployed shifts in seven turns. Run `node scripts/guard-live.mjs "$MODEL_DIR" --live` in the same MLX environment with Chrome and Playwright installed. The model acts on shifts 1, 3 and 20. The two manual follow-ups and the two keyword cases use no inference. The browser sends fresh website requests. No Otari call is part of this trace.
