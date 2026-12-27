# Decision lab

[Open B01](https://riskrca-open.vercel.app/bench/?case=B01) and choose **Groups**, **Compare decisions**, then **Replay checks**. The overall rate stays at 20%. Group A moves up 9 percentage points and B moves down 9. Both groups pass the adjusted check. The model requested group tests and the contribution calculation, then stopped without requesting the overall calculation. It chose `BOTH`. The policy requires an overall alert before comparing the contributions. The page rejects `BOTH` and recommends `GROUPS`. No business action runs.

## One paired run on 30 new comparisons

| Condition | Exact decisions | Model generations | Input + output tokens | Elapsed time |
| --- | ---: | ---: | ---: | ---: |
| Qwen3-4B alone | 8 / 30 | 30 | 10,729 + 90 | 13.59 s |
| Fixed rules | 30 / 30 | 0 | 0 | 0.033 s |
| Qwen3-4B with optional checks | 11 / 30 | 78 | 53,099 + 1,186 | 74.57 s |

The model with checks fixed seven previous misses and lost four previous matches. Four cases were correct in both conditions and fifteen wrong in both. It used about five times the tokens. The rules agreed with every expected label by construction. They implement the policy we used to label the inputs and screen the model's recommendations. The score cannot establish real-world performance.

| Expected decision | Cases | Model only | Model + checks |
| --- | ---: | ---: | ---: |
| HOLD | 5 | 2 | 3 |
| MONITOR | 5 | 1 | 1 |
| GROUPS | 5 | 5 | 2 |
| MIX | 5 | 0 | 0 |
| RATES | 5 | 0 | 0 |
| BOTH | 5 | 0 | 5 |

The assisted model chose `BOTH` 19 times. It never identified a dominant mix or rate contribution correctly. It produced seven distinct ordered call patterns when batches count together. [B03](https://riskrca-open.vercel.app/bench/?case=B03) illustrates a cost of unnecessary calls. After seeing incomplete coverage it still requested group tests and contributions. Both results were withheld. It did ultimately choose `HOLD`. [B24](https://riskrca-open.vercel.app/bench/?case=B24) shows a useful short route. It read only the group check, saw an insufficient sample and changed a wrong unassisted answer into a correct hold.

## What the experiment measures

- We hand-specified [30 distinct synthetic tables and answer codes](../bench/cards.mjs) before inference, five per decision. We checked the keys against the rule engine. The cases were newly constructed for this run and were never used for prompt tuning or retried. The [design file](../bench/freeze.json) fingerprints the exact questions, labels, instructions, scoring code, model weights, runner and relevant source files. This local freeze documents the run and is not an externally witnessed registration.
- Both model conditions received identical policy and question text, one independent context per comparison. The questions give raw counts, coverage and threshold, without a case ID or expected label. We alternated which model condition ran first. Greedy generation used Qwen3-4B-Instruct-2507, MLX 4-bit, with thinking disabled, no forced tool-call prefix, and up to 512 output tokens per generation.
- A separate [single-agent lab graph](../bench/probe.mjs) runs under the unmodified reference `AgentNetwork`, `ActionRegistry` and `runAgent`. The [four-agent collaboration study](model-evaluation.md) tests a different question about ordered handoffs. Here an analyst may answer immediately or request any combination of the overall test, group screen and contribution calculation, in any order. Each read is bound to the current synthetic input and usable once. No tool takes arguments or returns a decision code. Invalid calls stop that attempt. No custom input, browser storage, hosted provider or remote operation is used.
- The primary outcome is an exact case-sensitive label after trimming surrounding whitespace. A failure counts as a miss. All 60 model conditions finished. [Raw results](../data/bench-v5.json) retain incorrect answers, available tools, requests, selected combinations, actual calculation results and usage. There are no hidden reasoning traces. A subsequent rule check can reject a model decision without changing its recorded score.
- Elapsed times sum trial measurements on one Apple Silicon Mac. Model timing includes generation and tool dispatch, excludes model loading and graph setup, and includes ordinary local scheduling variation. The rules timing includes the first cold calculation. No paid provider was used. A single model, one run per condition and six deliberately balanced decisions cannot establish generalization or a statistically reliable benefit.

## Reproduce locally

From the repository root, Node 22+ suffices to check the archived inputs, recalculate scores and replay all 67 tool results. The second command checks an isolated staging directory. The last command needs Playwright and Chromium and uses no live service.

```sh
node scripts/bench-audit.mjs
node scripts/bench-repeat.mjs --check
node --test tests/bench.test.mjs
node tests/bench-browser.mjs
```

For actual inference use the same [Apple Silicon MLX setup and 4B snapshot](model-evaluation.md#repeat-the-experiments-locally). With the model already cached locally, set `PYTHON` to the Python executable in that environment and `FOUR` to the model directory. Then run

```sh
node scripts/bench-repeat.mjs "$FOUR" > /tmp/decision-lab.json
node scripts/bench-audit.mjs /tmp/decision-lab.json
```

The [repeat script](../scripts/bench-repeat.mjs) stages the frozen [calculation engine and inputs](recorded-v4/) in a temporary folder. A later application change uses input order for equal-priority group recommendations. Replay in the browser and audit script also recompute the same recorded calls using today's checkout. All 67 results and 30 rule labels agree. Fresh request IDs issued by the runtime can affect the next model input and output even at zero temperature. Timing and generated answers can vary on a new run.
