# Check a local claim

[Check a file](https://riskrca-review.vercel.app/#local) accepts complete aggregate counts from any team. Choose a UTF-8 JSON file up to 32 KiB. The page reads it in memory. Importing, correcting and saving a claim require no network calls. Leaving file mode clears the current input and result. The separate **Public cases** mode requests published data only after consent.

[Try a wrong group](https://riskrca-review.vercel.app/#assignment) or open [the example packet](./wrong-target.json). The change, split, verdict, action and group statuses are all correct. The reported review order still sends the reviewer to Group 1. At the 4 pp threshold, Group 1 rose by 3 pp and Group 2 rose by 8 pp. Only Group 2 passes the group screen. The assignment fails one of eight checks.

A different [balanced error](./wrong-example.json) attributes a seven-point increase entirely to group rates. The [valid packet](./example.json) attributes +8 pp to mix and −1 pp to rates. **Use rebuilt values** replaces only the claim in memory and runs the checks again. **Save corrected JSON** writes a new file. The original stays on your device.

[Install the portable package](./INSTALL.md) · [V2 JSON Schema](./claim.schema.json) · [V1 archive schema](./claim.v1.schema.json)

## File contract

A packet declares complete counts for the same two to eight disjoint groups in each window. Exclude private details, notes, row identifiers and URLs. If outcomes are unknown or collection was incomplete, resolve those gaps before constructing this packet. The verifier cannot recover omitted records.

```json
{
  "schema": "riskrca.claim.v2",
  "threshold": 2,
  "rows": [
    {"name": "A", "baseline": {"n":1000,"rejected":50}, "current": {"n":1000,"rejected":250}},
    {"name": "B", "baseline": {"n":1000,"rejected":250}, "current": {"n":1000,"rejected":50}}
  ],
  "claim": {"delta":0,"mix":0,"within":0,"verdict":"MONITOR","action":"REVIEW_SEGMENTS",
            "targets":[1,2],"statuses":["REVIEW","REVIEW"]},
  "production_action_authorized": false
}
```

- Each window has two integers. `n` ranges from 1 through 1 billion. `rejected` counts occurrences of your chosen event, from zero through `n`. Both windows must use the same event definition.
- Use short, trimmed labels of up to 48 characters. Names must contain a letter or number and remain distinct after Unicode NFKC normalization and lowercasing. The schema checks length and excludes control characters. The verifier enforces the full Unicode rules, label uniqueness, count relationships and the absence of duplicate JSON keys. Labels may contain Unicode letters, combining marks and numbers, ordinary spaces, periods, parentheses, underscores, ampersands, apostrophes, slashes and hyphens.
- Express `threshold` (0–10), `delta` (current minus baseline), `mix` (composition) and `within` (group rates) in percentage points. Keep full precision. Comparisons use an absolute tolerance below 1e−9 pp. The file format permits up to 1e−11 pp beyond ±100 for a contribution summed from rounded segment values.
- V2 requires `verdict`, `action`, `targets` and `statuses`. The read-only flag is mandatory and must be false. Extra fields are rejected.
- `statuses` contains one code per row in file order. `HOLD` means the aggregate sample gate or group count gate failed. `REVIEW` requires eligible counts, a Bonferroni-adjusted interval excluding zero and an absolute rate shift at least as large as the threshold. Other eligible groups are `MONITOR`.
- `targets` contains distinct **one-based row numbers**. A rate or joint review lists eligible flagged groups moving in the direction of the aggregate, ordered by descending absolute weighted rate contribution. The first entry indicates priority. Ties within 1e−10 pp preserve row order, independent of any private labels. If no group qualifies, review the aggregate. A masked shift uses `REVIEW_SEGMENTS` with all flags in file order, including opposing changes. Other actions use an empty list. A group flag remains visible even if the primary action concerns mix.
- Row numbers refer only to this file. They are not stable across exports. Anonymous labels reduce disclosure, but exact counts may still be sensitive. The checker cannot confirm which real group a row represents, whether the threshold is appropriate or whether the counts came from an authorized source.

| Rebuilt verdict | Default action |
|---|---|
| MIX_SHIFT | CHECK_MIX |
| RATE_SHIFT | REVIEW_RATES |
| MIXED_SHIFT | REVIEW_BOTH |
| MONITOR | MONITOR |
| INSUFFICIENT | GATHER_DATA |

The [method](./METHOD.md) compares the two paths through group weights and rates. Absolute contributions within 1e−10 pp of each other count as a tie for a material shift. A flagged group with no overall alert changes the action to `REVIEW_SEGMENTS`. In the example above both groups move 20 points in opposite directions, so the total is flat and both groups warrant review.

## Legacy files

A [V1 packet](./legacy-example.json) can contain the verdict alone or a verdict and action code alongside its arithmetic. It cannot claim a review order or set of group statuses. A successful V1 result has `version: 1` and `assignmentOK: null`. Rebuilding historical counts may produce a proposed group screen, but that screen was never a claim by the sender. The correction preserves the original format. To require group checks use `{requireV2: true}` or the CLI flag `--require-v2`. Do not relabel a historical packet to suggest that group decisions were recorded.

## Validating the file structure

The schema uses JSON Schema Draft 2020-12. For example, a Python project with `jsonschema` installed can check the file structure locally.

```python
import json
from pathlib import Path
from jsonschema import Draft202012Validator

schema = json.loads(Path("claim.schema.json").read_text(encoding="utf-8"))
Draft202012Validator.check_schema(schema)
packet = json.loads(Path("example.json").read_text(encoding="utf-8-sig"))
Draft202012Validator(schema).validate(packet)
```

A schema pass checks the structure only. Pass the original text to `parseClaim` and then use `verifyClaim` for the complete verification. The arithmetic check cannot authenticate a source or interpret free-text explanations.

## Offline API

Download [claim.mjs](./claim.mjs) and keep it with your project. It has no dependencies or network, storage or DOM access. This Node example reads one bounded file. The same module works in a browser.

```js
import { readFile, stat } from 'node:fs/promises'
import { LIMIT, parseClaim, verifyClaim } from './claim.mjs'

const path = './example.json'
if ((await stat(path)).size > LIMIT) throw new RangeError('Packet too large')
const raw = new TextDecoder('utf-8', {fatal: true}).decode(await readFile(path))
const packet = parseClaim(raw)
const review = verifyClaim(packet, {requireV2: true})
if (review.valid && !review.ok) {
  const revised = {...packet, claim: review.correction}
  console.log(verifyClaim(revised).ok)
}
console.log(review.arithmeticOK, review.decisionOK, review.assignmentOK, review.source)
```

`parseClaim(text)` validates JSON text, rejects duplicate fields and throws on format errors. `verifyClaim(packet)` also checks the shape of an already parsed object. It returns `valid: false` and a safe error for malformed inputs. Use `parseClaim` for external JSON so duplicate keys and text length can be checked before verification. `rebuild(rows, threshold)` reconstructs the computation directly when no claim is available.

`balanced` asks only whether the stated contributions sum to the stated change. `arithmeticOK` additionally checks each value against the counts. `decisionOK` requires the verdict and each supplied decision field to match. V2 checks both `targets` and `statuses` and reports their joint result as `assignmentOK`. V1 leaves that value null. `ok` requires all checks for the file version to pass. A structurally valid packet includes `computed`, per-check outcomes and a replacement `correction` for the claim object.

Source status is always `unverified`. A consistent file can still omit observations, mislabel an event or describe a biased sample. Verify provenance and coverage separately. No policy intervention is authorized.
