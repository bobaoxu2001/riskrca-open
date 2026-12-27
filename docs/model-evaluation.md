# A model can read the right evidence and describe it incorrectly

In one [recorded run](model-tool-first.json#L28-L187) the lead requested all four reads, and each agent obtained a successful result for `mix` at 2 pp. The model's answer included this sentence.

> The observed rate moved from 16 pp to 7 pp, meeting the 2 pp threshold.

A [separate repeat](model-repeat.json) returned the same four receipts and repeated that sentence. One word differed later in the answer. The [runtime generates a fresh request ID](../runtime/runner.js#L574) for every read. IDs can change token counts in later generations even at zero temperature.

The two rejection counts are 900 of 10,000 and 1,600 of 10,000. The levels are **9% and 16%**. The **difference** is **+7 percentage points**. The attribution receipt gives +8 pp from changing traffic weights and −1 pp from rates within groups. A reviewer who relied on the sentence would even get the direction wrong.

Check the [published inputs](../evidence.mjs), [calculation](../EVIDENCE.md) or [second site](https://riskrca-review.vercel.app/#case=mix&threshold=2). The log stores selected receipt fields. The counts above come from the public input table for this version of the graph.

## What was measured

The [Node harness](../scripts/model-run.mjs) loads the local copies of the manifest, resolved graph and registered website actions. The organizer's unmodified [agent runner](../runtime/runner.js) builds the system messages, discovers tools, dispatches calls, delegates and sends results back to the model. Every generation runs on an Apple Silicon Mac in a separate [MLX process](../scripts/model-worker.py). The process accepts the runtime's messages and tool schemas over standard input. It uses the model's own chat template and greedy decoding. No hosted model or paid provider is involved.

The experiments use a fresh chat for each fixed public question. The page selection starts at `mix`, 2 pp. No private data is loaded. View switches are denied. Token counts, tool calls, selected receipt fields, errors and the final answer are enough to inspect a run. The logs identify model weights by SHA-256. They omit account information, local paths, chat histories and hidden reasoning. The browser UI, hosted provider availability, optional Otari integration and competition judging require separate checks.

Two decoding modes are reported separately. The later staged experiments use ordinary decoding with a different choice of tools and extra instructions between turns.

- **Unconstrained** uses the template's normal assistant generation prompt. The model can answer immediately.
- **Tool-first** appends the literal opening delimiter `<tool_call>` and a newline to the first generation of each invoked agent. The decoder still generates each name and argument, may emit multiple calls, and may produce unusable output. The user prompt names the desired tools in several trials. This setup tests dispatch under an explicit request and a format constraint. It is separate from the website's rule-based Run agents button and from ordinary model chat.

## Results and failures

These are exploratory, intentionally varied questions. Repeated versions of a prompt are useful controls. The small sample does not estimate a population success rate.

| Local model and mode | Observation | Original run |
| --- | --- | --- |
| Qwen3-0.6B, unconstrained | A full investigation request stopped after the counts read. A general question elicited no calls. An explicit roster produced just three of four required reads. | [First request](model-control.json), [five wording variants](model-unconstrained.json) |
| Qwen3-0.6B, tool-first | The named mix question obtained all four reads. It gave the incorrect explanation quoted above. | [Six trials](model-tool-first.json) |
| Same model, same mode | The three-agent coverage question returned `INSUFFICIENT` for the partial sample. A conditional four-agent request still asked for attribution. The tool returned null contributions. | [Compare gate and namedPartial](model-tool-first.json) |
| Same model, same mode | Both drift questions obtained four matching reads. The strategy receipt changed from `RATE_SHIFT` at 2 pp to `MONITOR` at 5 pp for a +4 pp change. The summary at 5 pp mixed up the aggregate rates. | [Compare namedDrift2 and namedDrift5](model-tool-first.json) |
| Same model, request for an exact verdict code | In two trials the question concerned the partial or NYC sample, but the actual reads concerned mix. The other four stopped after one read. | [Six short-answer trials](model-compact.json) |
| Qwen2.5-3B-Instruct, MLX 4-bit, unconstrained | Five trials attempted nonexistent names such as `website_inspect1_case`. No successful website receipt was recorded. | [Five trials](model-3b.json) |

None of the four matching call sets in the first tool-first run establishes sequential reasoning. The model requested the reads and delegations together, before receiving the verifier's answer. In the three-agent example the question itself named the three agents to invoke. The tool's refusal to provide a breakdown on incomplete data is independent of the model's decision to ask.

## A larger model on the same graph

[Qwen3-4B-Instruct-2507, MLX 4-bit](model-4b.json) ran with ordinary generation. None of the five prompts specifies a tool name. In the first investigation it chose the counts read and all three specialist delegations. It correctly reported **9% → 16%**, a **+7 pp** change consisting of **+8 pp** from traffic mix and **−1 pp** from rates within segments.

There are three limits to that result. It requested the delegations together before seeing the coverage check. The attribution specialist hit the 512-token limit, so the audit records four matching reads but fails the stricter completion test. Finally, the lead suggested comparing urban and suburban traffic, time of day and seasonal patterns. Those are possible follow-up questions. The returned groups are Established and New, with no such breakdown.

| 4B question | Matching reads | What the answer and trace show |
| --- | --- | --- |
| Full mix investigation | 4 / 4 | Correct levels, delta and split. One specialist response reached the length cap. |
| Partial France sample | 3 / 3 required, plus one extra | The final answer correctly withheld attribution and flagged 11 unknown outcomes. It had already attempted an attribution read. The tool returned null contributions. |
| Drift at 2 pp | 4 / 4 | The total rose from 9% to 13%. The model correctly identified a +4 pp within-group shift and a review decision. This was the only 4B run to meet the exact read and completion checks. |
| Drift at 5 pp | 4 / 4 | It recognized the same +4 pp total as below threshold and called out the New group. Its table labeled weighted contributions of +2.4 and +1.6 pp as group changes. The actual group changes were +3 and +8 pp. One specialist response hit the cap. |
| General question about mix | 1 / 4 | The lead read the correct counts but stopped without consulting the specialists. It described the evidence as weak without reading the evidence checks. |

Across these five trials the model returned **17 successful website reads**. Sixteen of those matched the nineteen required case-specific reads. The extra attribution request on the partial sample counts as an error. None of these trials met the separate ordered-delegation test. This small comparison changed both model and question wording across some trials, so it cannot establish an accuracy ranking.

## Follow-up on the revised engine

[Five new runs](../data/model-sequence.json) used the same Qwen3-4B weights and unforced generation. Each prompt asked for one call at a time and named the tools. The model obtained the correct counts at the requested threshold in all five cases. It then stopped. None of the five answers had a verifier receipt. Asking for sequential calls in this way failed to deliver a full review. The questions and engine revision differ from the earlier experiments, so the groups cannot establish the effect of the prompt alone.

The NYC 311 answer first called +3.51 pp above a 3.75 pp threshold and later called it below. It also claimed there was no significant group change. The overall change is below the threshold. Brooklyn rose by 4.34 pp and passed the adjusted interval check. The [replay](https://riskrca-open.vercel.app/#nyc-replay) shows both excerpts and links to Second Look at 3.75 pp. The France answer incorrectly described a 0.74 pp absolute change as exceeding 2 pp. Incomplete coverage independently blocks attribution there.

In chat, a missing verifier read on a confirmed public case now offers a separate rule-based run. It checks the same example and threshold under a fresh runtime, leaving the original answer and its read record intact. A reviewer still has to compare the text. The interface does not automatically classify arbitrary prose as true or false.

## Paired investigations with a model

The optional **Run a staged investigation with your model** panel under Agent chat uses the same [collaboration adapter](../model-collaboration.mjs) as the offline tests. Open it to preview the initial question. Starting a run sends the chosen public example, model instructions and tool results to the selected provider. A full review can use 11 requests, which may incur charges. The investigation has its own history and trace. It cannot open a case, submit a decision, call a peer, send custom rows or borrow a previous chat. The separate **Run agents** button continues to use a deterministic policy without a provider.

We kept the five initial questions, model weights, graph, engine, registry and greedy decoding fixed. The questions already name the desired sequence. We changed how the application exposes tools and supplies context. The recorded rounds show both the functions offered in `available` and the model's generated choices in `calls`. Each provider request receives one additional instruction about its current task. There is no forced decoding prefix, generated tool choice on the model's behalf or automatic correction of a bad call. The reference runner dispatches accepted choices and returns fresh tool results. A failed check stops the review.

| Paired batch | Choices at each lead tool step | Ordered investigations | Matching reads |
| --- | --- | --- | --- |
| [Original question only](../data/model-sequence.json) | Standard graph tools | 0 / 5 | 5 / 19 |
| [Initial reminder](../data/model-first-staged.json) | One eligible tool | 4 / 5 | 18 / 19 |
| [Initial reminder with wider choice](../data/model-four-choice.json) | Four read-only options | 4 / 5 | 18 / 19 |
| [Explicit incomplete-coverage instruction](../data/model-one-choice.json) | One eligible tool | 5 / 5 | 19 / 19 |
| [Current panel](../data/model-collaboration.json) | Four read-only options | 5 / 5 | 19 / 19 |

The lead can request the counts read or any of three specialist delegations at each tool step in the current version. The software checks the expected order before dispatch. Each specialist receives one public read tool, and the read must specify the requested case and numeric threshold. Each agent has an answer step with no tools. The model generates the final text after receiving the strategy receipt's verdict, summary and action. The interface displays a separate result recomputed from the public counts. A model can still return incorrect prose.

The two initial versions both failed on France. Despite receiving the incomplete coverage result, the model requested attribution. In the first version it did so even though attribution was absent from the offered tools. Both versions rejected that call before dispatch. The revised reminder says to skip attribution and explicitly asks for the strategist on this branch. The revised summary instruction also asks for the verdict and human next step using the strategy result. In the revised one-choice trial the model still mistook the +8 pp mix component for the +7 pp total and described the NYC measure as a rejection rate. The NYC event is a missing same-day closure record.

The current four-choice run used **52 generations**. It got the mix change right (+7 pp from +8 and −1) and withheld attribution for France. Two statements still need care. The offset answer adds “not statistically significant beyond synthetic limits” without support. Both group intervals exclude zero after adjustment, despite a flat total. In NYC the model places “below the 3.75 pp threshold” immediately after Brooklyn’s +4.34 pp change. Only the overall +3.51 pp change is below that threshold. The panel shows each tool result and separately identifies flagged groups beside the unverified answer.

These are development cases used to refine the instructions. Five completed traces cannot establish reliability on new questions or prove that the answers are correct. The questions prescribe a workflow and the application enforces it. The local model runs measure whether a provider could produce the required handoffs, arguments and answers under those conditions. The [browser test](../tests/model-collaboration-browser.mjs) separately replays the recorded choices through a local stream and executes fresh tools. It does not call a hosted model.

## Check the logs without a model

Run from the repository root with Node.js 22 or newer.

```sh
node scripts/model-audit.mjs docs/model-*.json data/model-*.json
```

The [audit](../scripts/model-audit.mjs) checks recorded source digests before applying the [same rubric as the replay](../model-score.mjs). The earlier staged adapters are preserved as plain text for [one initial choice](model-first-staged.txt), [four initial choices](model-four-choice.txt) and [one revised choice](model-one-choice.txt). The first three logs (control, unconstrained and 3b) recorded six of seven digests. Only those exact files are accepted with six. The missing public input digest is checked against the archived release, which cannot establish its contents at trial time. For the 29 historical trials, the recorded engine matches [revision 51e8d88](https://github.com/bobaoxu2001/riskrca-open/tree/51e8d88e565dad870b114b5ed7ee3cf624cd8eed). For those trials the audit uses the [preserved engine and public inputs](recorded-v3/), along with the unchanged graph, registry and runner. The subsequent 25 trials use the [V4 input and engine snapshot](recorded-v4/). This preserves their original behavior before a tie-break change for equally weighted groups. New runs use the matching checkout. The website now filters group recommendations against the group screen. The original observations have not been relabeled as runs of the new version. This is a consistency check on stored observations. A JSON file cannot prove who generated it. The independent second-site arithmetic check serves a separate purpose.

- `matches` counts required successful, read-only tool receipts with matching case, threshold and relevant decision or contribution fields. Receipt order is when each agent next received a tool message. To see the model's call sequence, inspect `rounds`.
- `exactReads` also requires the expected agent delegations, no extra or duplicate calls, a completed generation and an answer. It does **not** grade that answer.
- `ordered` additionally requires distinct lead generations for inspection, verification, attribution when applicable, and recommendation. `result` is the observed strategy tool verdict, which may refer to a different example if the model chose the wrong arguments.

## Repeat the experiments locally

Use an Apple Silicon Mac with MLX support. The recorded environment used Python 3.12.14 and Node 22.22.0. Set up a separate environment if needed. Model setup requires internet access once. The experiment itself runs offline.

```sh
python3.12 -m venv /tmp/riskrca-mlx
. /tmp/riskrca-mlx/bin/activate
python -m pip install mlx==0.32.0 mlx-lm==0.28.3 transformers==5.15.0 tokenizers==0.22.2 huggingface-hub==1.27.0
export PYTHON="$(command -v python)"
export SMALL="$(hf download Qwen/Qwen3-0.6B --revision c1899de289a04d12100db370d81485cdf75e47ca)"
node scripts/model-run.mjs "$SMALL" mix > /tmp/control.json
node scripts/model-run.mjs "$SMALL" named team group route natural > /tmp/unconstrained.json
node scripts/model-run.mjs "$SMALL" --tool-first named gate namedDrift2 namedDrift5 namedPartial query > /tmp/tool-first.json
node scripts/model-run.mjs "$SMALL" --tool-first named > /tmp/repeat.json
node scripts/model-run.mjs "$SMALL" --tool-first codeMix codeDrift2 codeDrift5 codePartial codePublic codeOffset > /tmp/compact.json
node scripts/model-audit.mjs /tmp/control.json /tmp/unconstrained.json /tmp/tool-first.json /tmp/repeat.json /tmp/compact.json
```

[Qwen3-0.6B snapshot](https://huggingface.co/Qwen/Qwen3-0.6B/tree/c1899de289a04d12100db370d81485cdf75e47ca). For a research evaluation of the [MLX Qwen2.5-3B snapshot](https://huggingface.co/mlx-community/Qwen2.5-3B-Instruct-4bit/tree/4f83f8f146fdf28b512a06562b671d7af4fab457), review its [research license](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE). The repository ships no weights.

```sh
export THREE="$(hf download mlx-community/Qwen2.5-3B-Instruct-4bit --revision 4f83f8f146fdf28b512a06562b671d7af4fab457)"
node scripts/model-run.mjs "$THREE" mix partial drift2 drift5 natural > /tmp/three.json
node scripts/model-audit.mjs /tmp/three.json
```

For the [Qwen3-4B-Instruct-2507 MLX snapshot](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit/tree/50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b), two invocations used the same model and source digests. The [combined log](model-4b.json) concatenates their trial arrays in run order.

```sh
export FOUR="$(hf download mlx-community/Qwen3-4B-Instruct-2507-4bit --revision 50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b)"
node scripts/model-run.mjs "$FOUR" mix > /tmp/four-mix.json
node scripts/model-run.mjs "$FOUR" partial drift2 drift5 natural > /tmp/four-more.json
node scripts/model-run.mjs "$FOUR" sequenceMix sequencePartial sequenceDrift sequenceOffset sequencePublic > /tmp/sequence.json
node scripts/model-run.mjs "$FOUR" --collaborate sequenceMix sequencePartial sequenceDrift sequenceOffset sequencePublic > /tmp/collaboration.json
node scripts/model-audit.mjs /tmp/four-mix.json /tmp/four-more.json /tmp/sequence.json /tmp/collaboration.json
```

To replay an earlier staged variant, use a disposable copy of the repository. Copy the corresponding archived text file over `model-collaboration.mjs` in that copy and run the same `--collaborate` command. Each log records the adapter digest.

Generation can differ across machines, runtime versions and hardware load. The runner uses the reference 90-second deadline per question, a 512-token cap per generation and a 20-generation guard. Earlier exploratory files predate the additional public-data digest and explicit `toolFirst` field. Missing `toolFirst` means ordinary generation. Compare actual calls, case IDs and claims even if the program exits normally. A completed negative test is useful evidence.
