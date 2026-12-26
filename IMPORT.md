# Importing segment counts

Start with [the sample CSV](inputs-example.csv) in **Use my data**. The browser reads the selected file locally. A calculation requires only two periods of aggregate counts. Keep names of people, advertiser IDs and individual ad records out of the file.

## Before calculating

- Save a UTF-8 CSV file of at most 32 KiB. The first row must match the template exactly. Both LF and CRLF work, as do an optional UTF-8 BOM and quoted cells.
- Use 2–8 distinct segments. Each row should represent the same group in both periods. Check that the groups do not overlap and that their totals cover all classified observations. The importer cannot verify these assumptions.
- Use short labels of 1–48 characters. Use unsigned whole numbers without leading zeros or separators. Each period needs 1 to 1,000,000,000 classified ads per segment. Rejections can range from zero to that segment's total.
- Leave out formulas, extra columns, blank lines and embedded line breaks. A line number in an error counts the header as line 1.

## Check the sample

Calculate the template locally. Both groups improve by one percentage point, yet the overall rejection rate rises from 9% to 16%. The mix contributes +8 pp and the within-group effect contributes −1 pp. A change to the file that makes rejections exceed the ad total on its third line should produce a line 3 error without displaying that row.

Run `node --test tests/import-counts.test.mjs` from this directory to check the parser independently.

## Compare counts from a pipeline

Run the [Node.js command](scripts/compare.mjs) from this directory with Node.js 22 or later. It uses the same CSV parser and arithmetic as the browser. It requires no packages, credentials or network connection.

```sh
node scripts/compare.mjs --help
node scripts/compare.mjs < inputs-example.csv
node scripts/compare.mjs --threshold 7.5 < inputs-example.csv
```

Pipe a single CSV into standard input, using the format above. The optional `--threshold` is an absolute change in percentage points from 0 to 10, inclusive. The default is 2. The sample yields `MIX_SHIFT` at the default threshold and `MONITOR` at 7.5. The measured change stays at +7 pp.

On success the command exits with code 0 and prints one JSON object on a single line. A valid comparison with insufficient evidence also exits with code 0. Inspect the result before deciding whether to investigate further.

| Fields | Meaning |
| --- | --- |
| `baseline`, `current`, `segments` | Counts, rates and segment weights. Rates and weights are percentages. |
| `delta`, `mix`, `within`, `ci` | Net change, two contributions and descriptive 95% interval in percentage points. |
| `threshold`, `checks`, `material`, `verdict` | Decision threshold, individual checks, alert flag and assessment. |
| `action`, `production_action_authorized` | Suggested review and a flag that is always false. No action is executed. |

Successful output contains the input segment labels and aggregate counts. Store it only where those data belong. Invalid input or options return exit code 1 with empty standard output and a short diagnostic on standard error. The reader stops as soon as it sees the first byte over 32 KiB. Diagnostics omit supplied labels, counts and arguments.

Run `node --test tests/compare.test.mjs` to verify the command, including parity with the browser engine.
