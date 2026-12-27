# Install Second Look

Check a review packet in an offline Node.js process or a browser tab. The portable checker has no third-party dependencies, DOM access, storage, model calls or network requests. It can check arithmetic, a decision and the assigned groups. It cannot authenticate the counts or authorize an intervention.

## Install a local archive

Use Node.js 22 or newer. The scoped package name identifies this local archive. It is private and has no npm registry release. Save the archive in your project and run

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./riskrca-second-look-2.1.0.tgz
./node_modules/.bin/second-look --require-v2 ./node_modules/@riskrca/second-look/example.json
```

To build the same archive from the repository root, use `npm pack ./reviewer --offline --ignore-scripts`. The archive contains only the portable calculator, CLI, schemas, examples, documentation and license. From a checkout you can also run `node reviewer/cli.mjs --require-v2 reviewer/example.json` directly.

## Pin a receiving policy

When a caller requires a four-point threshold, set it independently. In 2.1 and later, a threshold mismatch exits 1. A correction requested in spite of that mismatch exits 2 with no output packet. A different threshold may be a legitimate business choice. Agree on it before assigning anyone. Without this flag, the portable CLI checks the policy stated in the file. The flag accepts a number between 0 and 10, with up to six decimal places.

```sh
./node_modules/.bin/second-look --require-v2 --expect-threshold=4 report.json
```

The [two-queue adapter](https://riskrca-open.vercel.app/adopt/) can create a new test file in your browser, without sending the counts anywhere. For an independent integration, download the module and create your own packet.

## Reproduce the wrong assignment

An overall increase of 4 percentage points meets the 4 pp threshold. Group 1 changed by 3 pp and Group 2 by 8 pp. The example assigns review to Group 1. All aggregate calculations and both group statuses are correct.

```sh
bin=./node_modules/.bin/second-look
example=./node_modules/@riskrca/second-look/wrong-target.json
"$bin" --require-v2 "$example"                 # exit 1, failed ["targets"]
"$bin" --require-v2 --correct "$example" | "$bin" --require-v2 -
```

The second check exits 0. The expected order is `[2]`. Use `--help` for usage.

- Each invocation accepts one file or stdin, at most 32 KiB of valid UTF-8. The default output summarizes failed checks and expected fields. It omits labels and raw counts.
- Exit 0 means the supplied fields match, or a replacement passed a second verification when `--correct` was requested. Exit 1 means at least one checked field conflicts with the counts. Exit 2 means an unsupported, unreadable, malformed or policy-ineligible input.
- `--correct` emits a new JSON packet to stdout. This includes the original labels and exact counts. Redirect to a fresh destination if appropriate. Never redirect over your input file. The command retains the file version and never invents historical group decisions.
- V1 has no assignment. For a workflow that depends on a checked target, require V2 explicitly. In compatibility mode inspect `version` and `assignmentOK`. A null assignment result means there was no assignment to check.

## Node and browser API

```js
import {parseClaim, verifyClaim} from '@riskrca/second-look'

export function check(text) {
  const packet = parseClaim(text, {requireV2: true})
  const result = verifyClaim(packet, {requireV2: true})
  return {
    verified: result.ok && result.assignmentOK === true,
    groupNumbers: result.computed?.targets,
    conflicts: result.checks.filter(c => !c.pass).map(c => c.id),
    source: result.source
  }
}
```

Handle parse errors before using a result. The numbers in `targets` refer to rows in this file, starting at 1. A different export can reorder those rows. Keep any mapping to real groups with the original owner.

For a plain browser, copy [claim.mjs](./claim.mjs) to your own site and replace the import with `from './claim.mjs'` in a module script. No bundler is required. Read a user-selected file in memory, check its byte size against the exported `LIMIT` before reading it, then decode it with `new TextDecoder('utf-8', {fatal: true, ignoreBOM: true})`. Do not forward file contents to analytics or logs. See the [format and examples](./CLAIMS.md).

A verified replacement describes a possible correction under the supplied assumptions. Preserve original evidence, confirm the coverage and threshold, and ask a reviewer before changing an assignment.
