import { investigate } from './evidence.mjs';

const LIMIT = 32 * 1024;
const HEADERS = ['segment', 'baseline_ads', 'baseline_rejected', 'current_ads', 'current_rejected'];
const TOO_LARGE = 'Choose a CSV file no larger than 32 KiB.';
const badLine = (line, message) => { throw new Error(`Line ${line} · ${message}`); };

// One physical line per segment. A quoted comma stays in its cell, so it cannot
// move counts between columns. The evidence contract rejects punctuation in counts.
function fields(line, number) {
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
  if (values.length !== HEADERS.length)
    badLine(number, 'Use exactly five comma-separated columns, with no extra fields.');
  return values;
}

function counts(values, start, line) {
  const [n, rejected] = [start, start + 1].map(col => {
    if (!/^(0|[1-9][0-9]{0,9})$/.test(values[col]))
      badLine(line, `Use whole digits in ${HEADERS[col]} with no spaces, separators or leading zeros.`);
    return Number(values[col]);
  });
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
  if (HEADERS.some((expected, i) => header[i] !== expected))
    badLine(1, 'Use the exact column names and order in the CSV template.');
  if (lines.length > 9) badLine(10, 'Use at most eight segments and remove extra rows.');
  const seen = new Set();
  const rows = lines.slice(1).map((line, i) => {
    const number = i + 2;
    const values = fields(line, number);
    const name = values[0].trim();
    if (!/^[\p{L}\p{M}\p{N} .()_&'/-]{1,48}$/u.test(name) || !/[\p{L}\p{N}]/u.test(name))
      badLine(number, 'Use a simple segment name of 1–48 characters including a letter or digit.');
    const key = name.normalize('NFKC').toLowerCase();
    if (seen.has(key)) badLine(number, 'Give each segment a unique name.');
    seen.add(key);
    return { name, baseline: counts(values, 1, number), current: counts(values, 3, number) };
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
