#!/usr/bin/env node
import { readSync } from 'node:fs';
import { isatty } from 'node:tty';
import { parseCounts } from '../import-counts.mjs';
import { investigate } from '../evidence.mjs';

const help = `RiskRCA · Compare two windows of classified ad counts locally

  node scripts/compare.mjs [--threshold PP] < inputs-example.csv
  node scripts/compare.mjs --help

Read one UTF-8 CSV from stdin, up to 32 KiB and 2–8 segments.
Use the template header exactly.
segment,baseline_ads,baseline_rejected,current_ads,current_rejected

The threshold defaults to 2 percentage points and accepts decimals from 0 to 10.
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
  if (args.length === 1 && args[0].startsWith('--threshold='))
    args = ['--threshold', args[0].slice('--threshold='.length)];
  if (args.length && (args.length !== 2 || args[0] !== '--threshold'))
    return fail('Use --threshold PP or --help. Read a single CSV from stdin.');
  const value = args[1] ?? '2';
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
  const result = investigate('custom', { rows, threshold: Number(value) });
  process.stdout.write(JSON.stringify(result) + '\n');
}

try {
  compare(process.argv.slice(2));
} catch {
  fail('Could not read or compare the input. Check stdin and the CSV format.');
}
