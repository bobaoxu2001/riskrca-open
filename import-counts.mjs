import { investigate } from './evidence.mjs';

const LIMIT = 32 * 1024;
const LEGACY = ['segment', 'baseline_ads', 'baseline_rejected', 'current_ads', 'current_rejected'];
const HEADERS = [...LEGACY, 'baseline_unknown', 'current_unknown', 'coverage'];
const TOO_LARGE = 'Choose a CSV file no larger than 32 KiB.';
const badLine = (line, message) => { throw new Error(`Line ${line} · ${message}`); };

// One physical line per segment. A quoted comma stays in its cell, so it cannot
// move counts between columns. The evidence contract rejects punctuation in counts.
function fields(line, number, expected) {
  if (line.includes('\uFFFD')) badLine(number, 'Save the file as UTF-8 and try again.');
  if (/[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/u.test(line))
    badLine(number, 'Remove control characters and use LF or CRLF line endings.');
  if (!line.trim()) badLine(number, 'Remove empty lines.');
  const cell = /("(?:[^"]|"")*"|[^",]*)(,|$)/uy;
  const values = [];
  while (true) {
    const part = cell.exec(line);
    if (!part) badLine(number, 'Check the quotes. Each segment must fit on one line.');
    const raw = part[1];
    const value = raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw;
    if (/^[=+@-]/u.test(value.normalize('NFKC').trimStart()))
      badLine(number, 'Remove formulas and leading signs. Use plain names and unsigned counts.');
    values.push(value);
    if (!part[2] || values.length > HEADERS.length) break;
  }
  if (expected && values.length !== expected)
    badLine(number, `Use exactly ${expected} comma-separated columns to match the header.`);
  return values;
}

function integer(values, col, line) {
  if (!/^(0|[1-9][0-9]{0,9})$/.test(values[col]))
    badLine(line, `Use whole digits in ${HEADERS[col]} with no spaces, separators or leading zeros.`);
  return Number(values[col]);
}

function counts(values, start, line) {
  const n = integer(values, start, line), rejected = integer(values, start + 1, line);
  if (n < 1 || n > 1_000_000_000)
    badLine(line, `${HEADERS[start]} must be between 1 and 1,000,000,000.`);
  if (rejected > n)
    badLine(line, `${HEADERS[start + 1]} cannot exceed ${HEADERS[start]}.`);
  return { n, rejected };
}

export function parseCounts(text) {
  if (typeof text !== 'string') throw new TypeError('Provide UTF-8 CSV text.');
  if (text.length > LIMIT || new TextEncoder().encode(text).length > LIMIT)
    throw new RangeError(TOO_LARGE);
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  if (!lines.length) badLine(1, 'Start with the header row from the CSV template.');
  const header = fields(lines[0], 1);
  if (![LEGACY,HEADERS].some(form => form.length === header.length && form.every((v,i) => header[i] === v)))
    badLine(1, 'Use the exact column names and order in the CSV template.');
  if (lines.length > 9) badLine(10, 'Use at most eight segments and remove extra rows.');
  const seen = new Set();
  let declaration;
  const rows = lines.slice(1).map((line, i) => {
    const number = i + 2;
    const values = fields(line, number, header.length);
    const name = values[0].trim();
    if (!/^[\p{L}\p{M}\p{N} .()_&'/-]{1,48}$/u.test(name) || !/[\p{L}\p{N}]/u.test(name))
      badLine(number, 'Use a simple segment name of 1–48 characters including a letter or digit.');
    const key = name.normalize('NFKC').toLowerCase();
    if (seen.has(key)) badLine(number, 'Give each segment a unique name.');
    seen.add(key);
    const row = { name, baseline: counts(values, 1, number), current: counts(values, 3, number) };
    if (header.length === HEADERS.length) {
      row.baseline.unknown = integer(values, 5, number);
      row.current.unknown = integer(values, 6, number);
      if (Math.max(row.baseline.unknown, row.current.unknown) > 1_000_000_000)
        badLine(number, 'Unknown outcomes cannot exceed 1,000,000,000 per group and window.');
      row.coverage = values[7];
      if (!['complete','incomplete','unverified'].includes(row.coverage))
        badLine(number, 'Use complete, incomplete or unverified for coverage.');
      if (row.coverage === 'complete' && (row.baseline.unknown || row.current.unknown))
        badLine(number, 'Complete coverage conflicts with unknown outcomes.');
      if (declaration !== undefined && declaration !== row.coverage)
        badLine(number, 'Use the same coverage declaration for all rows.');
      declaration = row.coverage;
    }
    return row;
  });
  if (rows.length < 2) badLine(rows.length + 2, 'Include at least two segments.');
  try {
    investigate('custom', { rows });
  } catch {
    // Never propagate engine messages containing user-supplied labels or counts.
    throw new Error('The aggregate counts could not be reconciled. Check both windows.');
  }
  return rows;
}

export async function readCounts(file) {
  if (!file || !Number.isSafeInteger(file.size) || file.size < 0 || typeof file.arrayBuffer !== 'function')
    throw new TypeError('Choose a UTF-8 CSV file.');
  if (file.size > LIMIT) throw new RangeError(TOO_LARGE);
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error('Could not read the file. Select the CSV again.');
  }
  if (bytes.byteLength > LIMIT) throw new RangeError(TOO_LARGE);
  // Preserve BOM for parseCounts. Invalid UTF-8 is flagged at the offending
  // line by fields(), including replacement characters in names and headers.
  return parseCounts(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes));
}
