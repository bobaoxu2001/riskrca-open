# Refreshing a support handover

In [the walkthrough](https://riskrca-open.vercel.app/relay/), yesterday's cached totals put Queue 1 first. Current totals move 4,000 tickets from Queue 2 to Queue 1. The four late counts stay the same. Overall late replies still rise 5.1 percentage points. Queue 1 now rises 2 pp instead of 10 pp. Queue 2 rises 8 pp instead of 3 pp. Only Queue 2 now passes the 4 pp rule and the adjusted interval check.

Qwen initially asked for clarification without reading anything. The [original run](../data/relay-results.json) retains that result. A separate [follow-up](../data/relay-clarified.json) supplied the explicit request “Please refresh the ticket totals only.” A fresh model context chose the totals tool once and finished. The independent checker calculated Queue 2. These two walkthrough turns are outside the benchmark. They are separate model calls without conversational memory.

## A new test after the handover pilot

The earlier [24 notes](inquiry-notes.md) suggested trying a model only when the keyword rule asked for help. We fixed that rule and tested it on **30 new synthetic notes**, IDs 2–31. The [freeze](../relay/freeze.json) fingerprints the cases, policies, scoring, relevant source and model revision before any inference. We rotated the order of five approaches with one attempt per condition and independent model contexts. These are author-written test examples and labels. There is no external preregistration, independent annotator or human performance data.

[The cache and current documents](../relay/cases.json) have 34 actual changes across 23 of 30 reports. Under the 24 clear instructions, refreshing all records changes which queue to review three times, changes a referral to a hold seven times and clears a previous hold seven times. The other seven final actions are unchanged. The six remaining notes explicitly or implicitly call for clarification.

- All three sources are permitted. **All** reads all three. **Metadata** reads only sources whose current revision exceeds the cached revision. **Keywords** uses the prior study's clause and synonym rules. **Qwen** chooses its own calls on every report. **Hybrid** runs the same keyword rule first, escalating only its ASK decisions to Qwen.
- The [planner](../relay/planning.mjs) runs in the reference runtime. The model sees the handover, three read capabilities and observed values. It cannot choose an origin, ID or parameter. Reads are single-use, and malformed or duplicate calls fail. The model responds ASK or DONE. Only the structured baseline uses the revision vector to choose what to read.
- The [receiver](../relay/score.mjs) masks stale records using the public revision metadata. It requires compatible windows and policy before recomputing rates. The transport must bind receipt identities and revisions. An error, ASK or missing refresh forces a hold. No hidden key, note label or expected answer is passed to the receiver. Revision metadata and counts are controlled examples and cannot establish authenticity.
- The offline scorer alone sees required sources and the complete latest snapshot. Success requires every requested refresh, DONE and the right checked decision including queue priority. Ambiguous notes require ASK before any read. Extra reads cost minimal success. A wrong release is a non-hold recommendation where the expected decision differs, including ambiguous instructions. Nothing writes a ticket.

| Approach | Success / 30 | Minimal | Wrong releases | Unneeded holds | Reads | Notes using Qwen | Tokens | Local time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All | 24 | 2 | 5 | 0 | 90 | 0 | 0 | 27.24 ms |
| Metadata | 22 | 22 | 5 | 0 | 34 | 0 | 0 | 20.07 ms |
| Keywords | 23 | 20 | 0 | 5 | 28 | 0 | 0 | 19.85 ms |
| Qwen | 24 | 21 | 0 | 4 | 27 | 30 | 20,467 | 35.45 s |
| Hybrid | 25 | 22 | 0 | 3 | 30 | 9 | 4,339 | 6.31 s |

| Note type | Cases | All | Metadata | Keywords | Qwen | Hybrid |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One requested source | 10 | 10 | 9 | 9 | 6 | 9 |
| Multiple sources | 10 | 10 | 9 | 5 | 8 | 6 |
| Ambiguous | 6 | 0 | 0 | 6 | 6 | 6 |
| No refresh | 4 | 4 | 4 | 3 | 4 | 4 |

Compared with the keyword rule, hybrid fixed cases 20 and 30. In 20 the model requested both totals and policy. Case 30 required no read. The same five failures persisted in both approaches. On 3, hybrid requested unnecessary clarification. On 13, 14, 16 and 19 the keyword rule omitted at least one refresh and never escalated to the model. The stale-data check prevented all five from producing referrals. The all and metadata approaches missed all six clarification needs. Five yielded an incorrect recommendation and one was already on hold for another reason. On clear instructions alone, checking all sources resolved all 24 cases.

The observed two-case advantage over keywords and one-case advantage over the pure model are exploratory. Costs assume one unit per read. Trials measured local file access plus runtime and generation on one computer, excluding model loading. No hosted inference or website latency is measured. The [trial log](../data/relay-results.json) includes the original walkthrough, all 150 scored runs, missed records, unnecessary questions, and usage. Replaying a log checks the calls and decisions without proving historical generation.

## Reproduce

With Node 22+ at the project root:

```sh
node scripts/relay-audit.mjs
node --test tests/relay-model.test.mjs
```

For fresh local inference use [the MLX setup](model-evaluation.md#repeat-the-experiments-locally). Set PYTHON to the environment executable and FOUR to the local Qwen3-4B-Instruct-2507-4bit snapshot. The worker runs offline, temperature zero, no forced call prefix and a 512-token limit per generation. Outputs and timings may vary.

```sh
node scripts/relay-run.mjs "$FOUR" > /tmp/relay-run.json
node scripts/relay-clarify.mjs "$FOUR" > /tmp/relay-clarification.json
node scripts/relay-audit.mjs /tmp/relay-run.json /tmp/relay-clarification.json
```

## Testing the public bridges

With Chrome and Playwright installed, run the following from the repository root. The first three commands compare local files. The fourth performs new browser reads using the demo's recorded model choices. The last command also requires the local MLX setup above and makes new model calls in a Chrome test harness. It uses a local model and no hosted key.

~~~sh
node scripts/shift-snapshots.mjs
node scripts/shift-audit.mjs
node tests/shift-browser.mjs
node tests/shift-browser.mjs --live
node scripts/shift-browser-mlx.mjs "$FOUR" --live > /tmp/shift-browser-live.json
~~~

The [archived trace](shift-browser-live.json) records four runs. Shift 1 asks before any read. Its separate clarification requests totals. Shift 20 requests counts and policy. Both completed reviews call the receiver for one more independent calculation. Shift 10 uses only the keyword path and holds for missing evidence. These four demonstrations include selected cases from the experiment. They are excluded from all additional performance claims. The audit checks consistency with the published snapshots, source identities, model calls and receipt versions. It cannot authenticate a log or guarantee repeated generation.
