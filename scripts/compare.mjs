#!/usr/bin/env node
import { readSync } from 'node:fs';
import { isatty } from 'node:tty';
import { parseCounts } from '../import-counts.mjs';
import { investigate } from '../evidence.mjs';

const help = `RiskRCA · Compare two windows of classified ad counts locally

  node scripts/compare.mjs [--threshold PP] [--coverage STATUS] < inputs-example.csv
  node scripts/compare.mjs --help

Read one UTF-8 CSV from stdin, up to 32 KiB and 2–8 segments.
Use the template header exactly.
segment,baseline_ads,baseline_rejected,current_ads,current_rejected,baseline_unknown,current_unknown,coverage

The threshold defaults to 2 percentage points and accepts decimals from 0 to 10.
The first five columns alone are accepted as legacy input. Coverage defaults
to unverified for those files. Use --coverage complete only after confirming
full collection and classification. Other choices are incomplete and unverified.
An option cannot contradict a declaration in the file. Unknowns are additional
to classified ads. See segmentReview for separately tested group changes.
Success writes one JSON object, including input counts and segment labels.
No network requests or production actions. See IMPORT.md for the output fields.
`;

function fail(message) {
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}

function compare(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) {
    process.stdout.write(help);
    return;
  }
  const options = new Map();
  for (let i = 0; i < args.length; i++) {
    const option = /^(--threshold|--coverage)(?:=(.*))?$/.exec(args[i]);
    if (!option || options.has(option[1]))
      return fail('Use --threshold PP, --coverage STATUS or --help. Read a single CSV from stdin.');
    const arg = option[2] ?? args[++i];
    if (!arg) return fail('Each option requires a value.');
    options.set(option[1], arg);
  }
  const value = options.get('--threshold') ?? '2';
  const coverage = options.get('--coverage');
  if (coverage !== undefined && !['complete','incomplete','unverified'].includes(coverage))
    return fail('Coverage must be complete, incomplete or unverified.');
  if (!/^(?:10(?:\.0+)?|[0-9](?:\.\d+)?|\.\d+)$/.test(value))
    return fail('Use a decimal threshold from 0 to 10 percentage points.');
  if (isatty(0)) return fail('Pipe a CSV into stdin or use --help.');

  // Stop after one excess byte, even when the producer keeps the pipe open.
  const input = Buffer.alloc(32 * 1024 + 1);
  let length = 0;
  while (length < input.length) {
    const n = readSync(0, input, length, input.length - length, null);
    if (!n) break;
    length += n;
  }
  if (length === input.length) return fail('CSV exceeds 32 KiB.');

  let rows;
  try {
    rows = parseCounts(input.toString('utf8', 0, length));
  } catch (error) {
    // Keep only the parser's line number, never private values or runtime messages.
    const line = /^Line (\d+) · /.exec(error.message)?.[1];
    return fail(`Invalid CSV${line ? ' on line ' + line : ''}. Check the template and IMPORT.md.`);
  }
  if (rows[0].coverage && coverage && rows[0].coverage !== coverage)
    return fail('The coverage option conflicts with the declaration in the CSV.');
  const result = investigate('custom', { rows, threshold: Number(value), coverage });
  process.stdout.write(JSON.stringify(result) + '\n');
}

try {
  compare(process.argv.slice(2));
} catch {
  fail('Could not read or compare the input. Check stdin and the CSV format.');
}
