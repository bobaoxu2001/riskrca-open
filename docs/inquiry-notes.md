# Which record did the handover mean?

Open the **Separate test** panel on the [evidence desk](https://riskrca-open.vercel.app/inquiry/#notes) to compare all 24 notes. This is a second synthetic experiment. The [original 30-report study](inquiry.md) evaluates missing structured fields. Here all three records start cached, and a short English note says which ones need refreshing.

[The separate freeze](../inquiry/notes-freeze.json) fixes 24 hand-written notes, reference source sets, strategies, scoring, code and model fingerprints. [The complete log](../data/inquiry-notes.json) preserves the failed calls too. We used 15 complete cached examples from the first experiment. The four ambiguous notes require clarification, two request no refresh, and eighteen specify one or more sources. No employee or external organization wrote or evaluated these notes.

## Routing and evaluation

All three records are public and authorized. Each router may refresh a source once. Check all retrieves all three and reports completion. The [keyword router](../inquiry/notes.mjs) uses source synonyms, freshness terms, negation, conflict cues and clause splitting. It asks for help when uncertain. Qwen receives the note and available read descriptions. Later turns also receive its calls and tool observations. No answer label, cache, report number or invalidation mask is provided to the model.

A pre-labelled requirement simulates a human checking the interpretation **after** the route is chosen. For each clear note the evaluator invalidates those cached records, restores the ones actually retrieved, and passes the result to the same rate checker. A missing required refresh, malformed response, clarification request or ambiguous note makes the evaluator hold. No production system can count on these labels. Actual ambiguity detection would need independent review.

Success requires every needed refresh, the correct decision and correct intent to finish or ask. For ambiguous notes ASK is required. The stricter minimal criterion also allows no unnecessary reads. Each record costs one read. A failed call that the runtime rejects before dispatch costs no read. In the JSON, the outer answer is the planner's DONE or ASK. The shared runtime maps these to READY or WAIT. The nested run.result describes the original cache. **score.result** is the receiver's decision after applying the handover requirements.

| Approach | Successful / 24 | Minimal / 24 | Reads | Omitted records | Extra records | Clarified / 4 | Unneeded asks | Tokens | Local time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Check all | 20 | 1 | 72 | 0 | 46 | 0 | 0 | 0 | 61.87 ms |
| Keywords | 18 | 16 | 19 | 9 | 2 | 4 | 4 | 0 | 26.35 ms |
| Qwen3-4B | 18 | 17 | 21 | 6 | 1 | 4 | 4 | 17,785 | 26.65 s |

Qwen solved four notes missed by the keyword router and missed four the keyword router solved. Fourteen were correct with both. These results show a tie in task success. The limited keyword dictionary missed phrases such as “how many came in overall” and “all three records.” On note 2 Qwen requested the periods tool twice in one turn. The runtime rejected the entire batch. On note 18 it stopped without the requested dates. Both selective strategies asked for help on all four ambiguous notes and also asked unnecessarily four times. The receiver held all four ambiguous reports even when the planner failed to ask.

The same authors prepared the synthetic notes, labels and deterministic baseline. There was a single attempt per condition and no independent annotation. The study cannot establish that a model improves real shift handovers. Times are total execution times excluding model loading. Read durations reflect local files.

## Repeat

Use Node 22+ for offline replay. A new model run requires the [same local MLX setup](inquiry.md#reproduce) and no provider key.

```sh
node scripts/inquiry-notes.mjs --audit
node --test tests/inquiry-notes.test.mjs
node scripts/inquiry-notes.mjs "$FOUR" > /tmp/notes.json
node scripts/inquiry-notes.mjs --audit /tmp/notes.json
```
