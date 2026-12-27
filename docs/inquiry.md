# Which evidence is missing?

[Open the evidence desk](https://riskrca-open.vercel.app/inquiry/?case=25). A shift lead knows how many support tickets received late replies. Can the team compare two queues yet? Try requesting only the records you need. The three approaches on the page each start again from the original brief.

- [Report 25](https://riskrca-open.vercel.app/inquiry/?case=25) lacks all three records. **Replay Qwen** requests the policy, the periods and the totals on three consecutive turns. Both rates clear the threshold. Queue 1 rose 8 percentage points (pp), Queue 2 rose 4 pp and their weights are equal. The independent check prioritizes Queue 1.
- [Report 11](https://riskrca-open.vercel.app/inquiry/?case=11) covers 28 days on one side and 21 on the other. Qwen requests periods and policy together, then answers WAIT. The checker holds the referral because the windows are incompatible.
- [Report 28](https://riskrca-open.vercel.app/inquiry/?case=28) shows a false READY. Qwen refreshed the policy and the periods but omitted ticket totals. The receiver holds. Click **Read totals** to resolve the missing denominators and see the correct monitoring decision. [Report 1](https://riskrca-open.vercel.app/inquiry/?case=1) shows the other kind of failure. The model stopped with WAIT even though the totals could be retrieved.

The page uses recorded model choices. Each tool fetches a separate public, synthetic document from this site. **Replay Qwen** loads the archived log to get its calls and check the new receipts against them. The checker uses the opening brief and the actual fetched values. A mismatch, failed read or cancellation discards the in-progress run. **Reset** returns to the brief. There is no ticket write, model key, user data or live inference on this page.

## Frozen comparison

We prepared 30 new synthetic briefs and [90 documents](../inquiry/evidence/) with a ticket total record, an observation period record and a policy record for each case. [The design](../inquiry/freeze.json) locks the documents, model prompt, keys, strategy order, model weights and code fingerprints before generation. It is a local record without external preregistration. [The raw log](../data/inquiry-results.json) includes all attempts and the unsuccessful ones. A [separate handover experiment](inquiry-notes.md) uses short English notes to invalidate cached evidence.

A model input contains the late counts in queue order, any supplied totals, window lengths and policy version. An absent record appears as null. No ID, expected result, hidden source availability or scenario name reaches the model. One coordinator runs through the reference AgentNetwork, ActionRegistry and runAgent. The [three fixed read capabilities](../inquiry/agent.mjs) take no parameters. Each may be used once. The caller binds the report. A tool can report that the document is unavailable. Published records are synthetic and do not establish the authenticity of external data.

All approaches use [the same receiver](../inquiry/review.mjs). It checks for two complete 28-day windows, policy S4 and all denominators, then calls the [independent rate checker](../exchange/validator.mjs) at 4 pp. It prioritizes eligible queues by contribution and uses adjusted group intervals. Neither a READY answer nor an answer key affects the decision. An unavailable record, shorter window or obsolete rule justifies a hold. Simply failing to fetch a missing record leaves the investigation unresolved. This distinction prevents a guessed HOLD from receiving credit.

| Strategy | Verified / 30 | Complete | Justified holds | Unresolved | Reads | Input + output tokens | Trial time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Check all | 30 | 15 | 15 | 0 | 90 | 0 | 80.35 ms |
| Simple branch | 30 | 15 | 15 | 0 | 41 | 0 | 26.02 ms |
| Qwen3-4B | 28 | 13 | 15 | 2 | 69 | 47,904 + 1,164 | 67.28 s |

- Check all reads every source. The simple branch reuses supplied values, checking missing totals, periods and policy in that order and stopping at a documented blocker. Qwen can stop, choose either order or batch requests. It gets the tool results before its next turn. The runtime refuses extra arguments, repeated requests and unknown operations.
- A verified decision requires documented status and exact agreement on the action and every ordered target. Five deliberately constructed rate patterns have analytical labels. The fifteen blocked reports cover unavailable documents, shortened coverage and out-of-date policy. All complete reports in this sample have ample counts. Missing information can never be treated as zero.
- The model made 85 generations. It reread 27 records already present in the briefs. It saved 21 reads against checking everything but spent 28 more than the simple branch and missed two recoverable cases. All 15 required holds were documented, and the receiver blocked the one false READY. The model supplied no rate calculations.
- This is one run on designed examples. We rotated strategy order by report and kept independent contexts. Tool reads in the experiment open local JSON files. The browser independently retrieves those documents over HTTP. Times sum individual local trials including graph execution and exclude model loading. The results do not measure network performance, employee outcomes or real-world generalization.

## Reproduce

From the repository root, use Node 22+ for the offline audit and tests. The final command uses Playwright, Chrome and locally served browser routes. Omit the flag for Playwright Chromium.

```sh
node scripts/inquiry-audit.mjs
node scripts/inquiry-run.mjs --controls
node --test tests/inquiry-*.test.mjs
node tests/inquiry-browser.mjs --chrome
```

For a new inference run, use the [Apple Silicon MLX environment](model-evaluation.md#repeat-the-experiments-locally). Set PYTHON to that environment's Python executable and FOUR to the local Qwen3-4B-Instruct-2507-4bit snapshot. The worker disables network access, uses greedy sampling without thinking or a forced tool prefix, and caps each generation at 512 tokens. It makes no paid requests.

```sh
node scripts/inquiry-run.mjs "$FOUR" > /tmp/records.json
node scripts/inquiry-audit.mjs /tmp/records.json
```

Replaying recorded choices verifies files, scores, evidence and runtime behavior. A fresh inference run can differ. The log does not independently authenticate past inference.
