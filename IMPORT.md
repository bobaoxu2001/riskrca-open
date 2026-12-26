# Importing segment counts

Start with [the complete sample CSV](inputs-example.csv) in **Use my data**. The browser calculates locally. Keep personal names, advertiser identifiers and individual records out of the file. A saved report includes the group labels and counts.

## How to count the rows

Use one row per distinct group and the same categories in both windows. For each window, the ads column counts **classified ads only**. The rejected column is a subset of that count. The unknown column counts **additional selected ads without a known outcome**. An ad must appear only once per window.

```csv
segment,baseline_ads,baseline_rejected,current_ads,current_rejected,baseline_unknown,current_unknown,coverage
A,1000,50,1000,100,100,0,incomplete
B,1000,50,1000,100,100,0,incomplete
```

This [incomplete example](inputs-incomplete.csv) has 2,000 classified ads and 200 additional unknown outcomes at baseline. The known-only rate rises from 5% to 10%. If all unknowns were rejected, the change would be −3.64 percentage points. If none were rejected, it would be +5.45 points. The review holds the alert because even the direction is uncertain. These bounds cannot recover records missing from the export.

## Declare coverage

Use the same declaration on every row. It describes the entire comparison.

| Value | Meaning | Effect |
| --- | --- | --- |
| `complete` | You confirmed full collection and classification of the intended groups in both windows. | Enables alert checks. Positive unknown counts conflict with this declaration and are rejected. |
| `incomplete` | Some outcomes or records are missing. | Holds alerts. Enter known missing label counts if available. Use zero in both unknown columns if no missing labels were counted, even if pages are missing. |
| `unverified` | You have not checked coverage. | Holds alerts. Positive unknown counts give effective coverage of `incomplete`. |

The engine checks count consistency. It cannot establish source completeness, ensure categories do not overlap or audit how the data were collected. **A five-column file containing only the first five fields remains valid.** It defaults to `unverified` and shows a descriptive comparison. An explicit declaration can enable normal checks when collection and classification have been confirmed.

## File requirements

- Save a UTF-8 CSV of at most 32 KiB with exactly the eight-column header above or the [legacy five-column header](inputs-legacy.csv). LF, CRLF, an optional UTF-8 BOM and quoted cells are supported.
- Supply 2–8 distinct groups with labels of 1–48 characters. Use unsigned whole digits without leading zeros or separators. Each segment needs 1 to 1,000,000,000 classified ads per window. Rejections can range from 0 through the classified count. Additional unknown counts can range from 0 to 1,000,000,000 per segment and window.
- Leave out formulas, blank lines and embedded line breaks. Diagnostics count the header as line 1 and omit private input values.

## Run locally

Use Node.js 22 or later and pipe one CSV into standard input. The [command](scripts/compare.mjs) uses the same parser and evidence module as the browser. It needs no network, account or packages.

```sh
node scripts/compare.mjs --help
node scripts/compare.mjs < inputs-example.csv
node scripts/compare.mjs --threshold 7.5 < inputs-example.csv
node scripts/compare.mjs < inputs-offset.csv
node scripts/compare.mjs < inputs-incomplete.csv
node scripts/compare.mjs < inputs-legacy.csv
node scripts/compare.mjs --coverage complete < inputs-legacy.csv
```

The threshold is an absolute change of 0–10 percentage points, default 2. The complete sample yields `MIX_SHIFT` by default and `MONITOR` at 7.5. The [offset example](inputs-offset.csv) holds at 15% overall and flags both groups. The two legacy commands give the same +7 pp breakdown. Only the second enables alerts. The optional `--coverage` must agree with any declaration already in the file.

The browser API returns rows from `parseCounts(csvText)` or `await readCounts(file)`. Pass them directly to `investigate('custom', {rows, threshold: 2})`. For manually constructed rows, use the coverage option in [the engine example](EVIDENCE.md#reproduce-the-checks).

## Interpret the JSON

| Fields | Meaning |
| --- | --- |
| `baseline`, `current`, `segments` | Classified counts, known events, reported unknowns, rates and segment weights. Rates and weights are percentages. |
| `delta`, `mix`, `within`, `ci` | Classified-sample change, two contributions and descriptive 95% interval in percentage points. |
| `coverage`, `complete`, `bounds` | Effective coverage status, whether the coverage gate passed and the selected-sample limits when unknowns were counted. Null bounds mean no quantified unknowns. |
| `threshold`, `checks`, `material`, `verdict` | Decision threshold, five aggregate checks, aggregate alert flag and assessment. |
| `segmentReview` | Separate group checks, adjusted intervals, sample eligibility and flagged groups. Inspect this even when the total stays flat. |
| `action`, `production_action_authorized` | Suggested human review. Production authority is always false. |

Any valid calculation exits with code 0 and prints one JSON object on a single line. Insufficient evidence is a valid outcome. Invalid input or options return code 1, empty standard output and a diagnostic on standard error. The reader stops on the first byte above the input limit.

Run `node --test tests/import-counts.test.mjs tests/compare.test.mjs tests/coverage-v3.test.mjs` to verify parsing, command behavior, and agreement with the browser engine.
