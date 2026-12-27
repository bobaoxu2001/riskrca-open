# Dispatch decisions

[Open the investigation](https://riskrca-open.vercel.app/mission/) and select report 17. The sender puts Queue 1 first. Its rate rose 3 percentage points (pp) and its weight makes its contribution larger. Queue 2 rose 11 pp and alone passes the receiver's 4 pp and adjusted interval tests. The recorded model and the independent rule check both select Queue 2. Report 205 shows a model mistake. Report 529 shows the model stopping when counts are insufficient.

**Connect & check** approves one read of the selected synthetic report. The browser obtains a fresh receipt and replays the recorded calls against those counts. A changed packet, missing tool, reused receipt ID, timeout or broken handoff stops the check. **Replay offline** uses the archived packet and recalculates the specialist results locally. **Decline** sends no request. Both playback paths use recorded model choices. Only the reproduction commands below run inference. No action moves a ticket.

## Six live browser examples

One local Qwen3-4B coordinator generated its calls in [the investigation graph](../mission/graph.mjs). The unmodified reference runtime executes the coordinator and two deterministic specialists. Each specialist can read one calculation. The receiver separately recomputes the answer using [its own implementation](../exchange/validator.mjs).

The user fixes the enrolled origin, sample and scenario. With approval, the model can request the single argument-free read or stop. [The peer client](../exchange/peer.mjs) checks the remote manifest, network and links, connects to the real cross-origin action bridge and runs the publisher graph under a fixed read policy. The model cannot pick URLs or send extra data. After the read it can consult either specialist, both, or neither. Tool calls, observations, completion codes, usage and receipt IDs are retained. The examples use one project-owned public publisher and an isolated Chrome client serving local project modules. The trials involve no outside dataset or independent organization.

We ran the same six examples under three successive prompts, retaining all failures. These are exploratory examples chosen to illustrate specific cases. They are separate from the frozen comparison below.

| Browser version | Public reports read | Specialist calls | Exact decisions after a read | Total tokens | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Permission alone](../data/mission-no-read.json) | 0/6 | 0 | No evidence | 2,754 | 3.43 s |
| [Explicit request to read](../data/mission-read-only.json) | 6/6 | 0 | 1/6 | 7,254 | 33.18 s |
| [Request then validated counts](../data/mission-browser.json) | 6/6 | 11 | 3/6 | 13,771 | 43.31 s |

The [first prompt](mission-no-read.txt) led to six HOLD responses without a read. The [second](mission-read-only.txt) explicitly requested the report by tool name and kept the original no-counts question in the subsequent conversation. Qwen fetched every report and still answered HOLD every time. The [final adapter](../mission/remote.mjs) keeps the same initial request. After a verified read it starts a fresh decision prompt containing the public counts, sender threshold, proposal and statuses. It removes the stale no-counts request and its read exchange. All later specialist requests and observations stay in context. No answer key or forced call prefix is supplied. The six examples do not isolate a causal effect of the prompt.

| Report | Model after read | Independent check | Finding |
| --- | --- | --- | --- |
| 17 | RATES 2 | RATES 2 | Rejected the sender's Queue 1 |
| 18 | RATES 1 | RATES 1 | Confirmed a valid referral |
| 529 | HOLD | HOLD | Stopped after the aggregate check |
| 205 | RATES 2 | RATES 1 | Chose a queue below the receiver threshold |
| 490 | RATES 2 | RATES 1 2 | Omitted the highest priority queue |
| 911 | 1 2 | GROUPS 1 | Missing action code, overall change only 3.995 pp |

## Frozen decision comparison

[The design](../mission/freeze.json) contains 39 distinct synthetic count tables, prompts, answer keys, model revision and source fingerprints. It was frozen locally before inference, without external registration. Each of 13 patterns has three variants. The [paired runs](../data/mission-bench.json) use preloaded reports, so they measure the decision after access. They made no external reads. We alternated which model condition ran first and kept one attempt per report and condition.

| Approach | Exact / 39 | Wrong list | Missed list | Unsafe | Invalid | Generations | Input + output tokens | Total elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fields only | 27 | 12 | 0 | 3 | 0 | 0 | 0 | 0.41 ms |
| Free model | 14 | 17 | 6 | 0 | 6 | 111 | 68,201 + 1,291 | 82.03 s |
| Overall first | 11 | 23 | 3 | 0 | 3 | 72 | 41,405 + 736 | 49.31 s |
| Rule check | 39 | 0 | 0 | 0 | 0 | 0 | 0 | 6.26 ms |

- [Scoring](../mission/score.mjs) requires an exact code and every target in order. A wrong list is a nonempty valid referral with wrong contents or priority. Missing lists include invalid answers when a queue was required. Unsafe means referring a queue despite a mandatory hold. Secondary counts overlap.
- Fields only trusts the sender when every target has a REVIEW label. Empty lists pass. On 27 reports the sender already had the right decision. Trusting self-consistent fields also lets through three premature referrals.
- The free coordinator chose overall then queues on 33 reports and stopped after the overall result on all six small samples. Overall first supplies the same aggregate specialist's result before the first model turn and removes that spent tool. Both conditions used 72 specialist reads. Overall first gained three exact decisions and lost six. Eight matched under both and 22 missed under both. These conditions changed the presentation of information even where they used identical calculations.
- Both model conditions caught all six required holds. Access to correct calculations did not guarantee correct decisions. On sample 1865 the right action is RATES without a queue. Both models referred both queues. On sample 2384 the free model returned numbers without an action code.
- The rule check independently implements the same policy used for the keys. Exact agreement measures software consistency. This benchmark offers no estimate of real-world impact, no human labels and no evidence that adding a model improves the rule engine. Times are sums of local runs including tool execution and excluding model loading. No paid inference was used.

## Reproduce

Node 22+ suffices for the first two checks. The browser test uses Playwright and installed Chrome with local routes for both origins and their actual bridges. Omit the Chrome flag to use Playwright's Chromium.

```sh
node scripts/mission-audit.mjs
node --test tests/mission.test.mjs
node tests/mission-browser.mjs --chrome
```

For new inference, follow the [Apple Silicon MLX setup](model-evaluation.md#repeat-the-experiments-locally). Point PYTHON at the environment executable and FOUR at the local Qwen3-4B-Instruct-2507-4bit snapshot. The model worker disables network access and thinking, uses greedy sampling and permits up to 512 output tokens per generation. The second command below explicitly approves up to six public report reads in isolated Chrome. Only the project publisher can be reached. The browser runner requires Playwright and installed Chrome.

```sh
node scripts/mission-bench.mjs "$FOUR" > /tmp/paired.json
node scripts/mission-browser.mjs --live "$FOUR" > /tmp/browser.json
node scripts/mission-audit.mjs /tmp/paired.json /tmp/browser.json
```

For a local-only repeat, use the first command and then `node scripts/mission-audit.mjs /tmp/paired.json --paired-only`. To rerun a historical browser adapter, use a disposable copy and replace mission/remote.mjs with its archived text file. Use the browser command and inspect the new log. The current audit expects the final adapter and at least one receipt. Timing, request IDs and generated decisions can vary. The offline audit verifies recorded tool choices and calculations against the source tree. It cannot independently authenticate past inference.
