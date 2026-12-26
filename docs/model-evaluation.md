# A model can read the right evidence and describe it incorrectly

In one [recorded run](model-tool-first.json#L28-L187) the lead requested all four reads, and each agent obtained a successful result for `mix` at 2 pp. The model's answer included this sentence.

> The observed rate moved from 16 pp to 7 pp, meeting the 2 pp threshold.

A [separate repeat](model-repeat.json) returned the same four receipts and repeated that sentence. One word differed later in the answer. The [runtime generates a fresh request ID](../runtime/runner.js#L574) for every read. IDs can change token counts in later generations even at zero temperature.

The two rejection counts are 900 of 10,000 and 1,600 of 10,000. The levels are **9% and 16%**. The **difference** is **+7 percentage points**. The attribution receipt gives +8 pp from changing traffic weights and −1 pp from rates within groups. A reviewer who relied on the sentence would even get the direction wrong.

Check the [published inputs](../evidence.mjs), [calculation](../EVIDENCE.md) or [second site](https://riskrca-review.vercel.app/#case=mix&threshold=2). The log stores selected receipt fields. The counts above come from the public input table for this version of the graph.

## What was measured

The [Node harness](../scripts/model-run.mjs) loads the local copies of the manifest, resolved graph and registered website actions. The organizer's unmodified [agent runner](../runtime/runner.js) builds the system messages, discovers tools, dispatches calls, delegates and sends results back to the model. Every generation runs on an Apple Silicon Mac in a separate [MLX process](../scripts/model-worker.py). The process accepts the runtime's messages and tool schemas over standard input. It uses the model's own chat template and greedy decoding. No hosted model or paid provider is involved.

The experiments use a fresh chat for each fixed public question. The page selection starts at `mix`, 2 pp. No private data is loaded. View switches are denied. Token counts, tool calls, selected receipt fields, errors and the final answer are enough to inspect a run. The logs identify model weights by SHA-256. They omit account information, local paths, chat histories and hidden reasoning. The browser UI, hosted provider availability, optional Otari integration and competition judging require separate checks.

Two decoding modes are reported separately.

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

## Check the logs without a model

Run from the repository root with Node.js 22 or newer.

```sh
node scripts/model-audit.mjs docs/model-*.json
```

The [audit](../scripts/model-audit.mjs) compares each recorded source digest to the checkout. It recomputes expected values using this version of the publisher engine. This is a consistency check on stored observations. A JSON file cannot prove who generated it. The independent second-site arithmetic check serves a separate purpose.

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
node scripts/model-audit.mjs /tmp/four-mix.json /tmp/four-more.json
```

Generation can differ across machines, runtime versions and hardware load. The runner uses the reference 90-second deadline per question, a 512-token cap per generation and a 20-generation guard. Earlier exploratory files predate the additional public-data digest and explicit `toolFirst` field. Missing `toolFirst` means ordinary generation. Compare actual calls, case IDs and claims even if the program exits normally. A completed negative test is useful evidence.
