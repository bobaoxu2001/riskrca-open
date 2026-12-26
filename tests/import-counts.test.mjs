import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCounts, readCounts } from '../import-counts.mjs';
import { investigate } from '../evidence.mjs';

const template = readFileSync(new URL('../inputs-example.csv', import.meta.url), 'utf8');
const header = 'segment,baseline_ads,baseline_rejected,current_ads,current_rejected';
const make = (...lines) => [header, ...lines].join('\n');
const valid = 'East,200,40,250,60';
const second = 'West,100,20,110,21';
const testBad = (record, hint = /^Error: Line 3 · /) =>
  assert.throws(() => parseCounts(make(valid, record)), hint);

test('example gives only aggregate inputs and reproduces the mix reversal', async () => {
  const rows = parseCounts(template);
  assert.deepEqual(rows, [
    { name: 'Established', baseline: { n: 8000, rejected: 400, unknown: 0 }, current: { n: 4000, rejected: 160, unknown: 0 }, coverage: 'complete' },
    { name: 'New', baseline: { n: 2000, rejected: 500, unknown: 0 }, current: { n: 6000, rejected: 1440, unknown: 0 }, coverage: 'complete' },
  ]);
  assert.deepEqual(await readCounts(new File([template], 'inputs-example.csv')), rows);
  const d = investigate('custom', { rows });
  assert.deepEqual([d.baseline.rate, d.current.rate, d.mix, d.within, d.delta], [9,16,8,-1,7]);
  assert.equal(d.production_action_authorized, false);
});

test('optional UTF-8 BOM, quoted cells, CRLF, blank-free EOF and Unicode labels', async () => {
  const text = '\uFEFF' + make('欧洲 & 北美,1,0,2,2', 'Café,1000000000,1000000000,1,0')
    .split('\n').map(s => s.split(',').map(v => '"' + v + '"').join(',')).join('\r\n');
  const rows = parseCounts(text);
  assert.equal(rows[0].name, '欧洲 & 北美');
  assert.deepEqual(rows[1].baseline, { n: 1_000_000_000, rejected: 1_000_000_000 });
  assert.deepEqual(await readCounts(new Blob([text + '\r\n'])), rows);
  assert.equal(investigate('custom', { rows }).verdict, 'INSUFFICIENT');
});

test('requires exact header order, spelling, delimiter and column count', () => {
  for (const changed of [header.toUpperCase(), header + ',account_id', header.replace('segment','segment '),
    header.replaceAll(',', ';'), header.replace('baseline_ads,baseline_rejected','baseline_rejected,baseline_ads'),
    header.replace('current_ads','baseline_ads'), '\uFEFF\uFEFF' + header, '']) {
    assert.throws(() => parseCounts([changed, valid, second].join('\n')), /^Error: Line 1 · /);
  }
  for (const record of [second + ',', second + ',123', 'West,1,0,12', 'West', 'West,1,0,,', ',,1,0,1'])
    testBad(record);
});

test('accepts 2–8 distinct rows and rejects extra, missing, blank or duplicate lines', () => {
  const eight = Array.from({length:8}, (_, i) => 'Region ' + i + ',50,1,60,2');
  assert.equal(parseCounts(make(...eight)).length, 8);
  assert.throws(() => parseCounts(make(...eight, valid)), /Line 10/);
  assert.throws(() => parseCounts(make(valid)), /Line 3/);
  assert.throws(() => parseCounts(header), /Line 2/);
  assert.throws(() => parseCounts(''), /Line 1/);
  assert.throws(() => parseCounts(make(valid, '', second)), /Line 3/);
  assert.throws(() => parseCounts(make(valid, second) + '\n\n'), /Line 4/);
  for (const label of ['east', 'ＥＡＳＴ', 'East  ']) testBad(label + ',100,2,100,3', /Line 3 .*unique/);
});

test('quoted commas stay inside a cell, bad quoting and embedded newlines fail on their own line', () => {
  testBad('"North, West",100,10,200,20', /Line 3 .*name/);
  testBad('"North ""side""",100,10,200,20', /Line 3 .*name/);
  testBad('West,"1,000",10,200,20', /Line 3 .*baseline_ads/);
  for (const row of ['"West,10,2,10,2', '"West"junk,10,2,10,2', 'We"st,10,2,10,2',
    '"West\nside",10,2,10,2', 'West,10,2,10,"2""', 'West,10,2,10,"2" ', '"'.repeat(30001)])
    testBad(row, /Line 3 .*quotes/);
});

test('rejects formulas, control characters, markup, invalid labels and normalization tricks', () => {
  for (const label of ['=1+2', ' -East', '+1', '@test', '＝1', '＋SUM(1)', '－1', '＠test', ' \t=1',
    'West\x00', 'West\r', 'West\u2028', '\uFEFFEast', 'West\u200b', 'West\u202e', '<b>East</b>',
    '&&&', '', ' ', 'A'.repeat(49)]) testBad('"' + label + '",100,2,100,3');
  for (const number of ['=1+2', '+6', '-0', '@2', ' ＝0']) testBad('West,100,"' + number + '",100,3');
});

test('digits only, bounds and per-window rejection limits with no implicit numeric conversion', () => {
  for (const bad of ['', ' 1', '1 ', '01','0.0','1e2','0x10','1_000','NaN','Infinity','１',
    '1000000001','9007199254740993']) {
    for (let col=1; col<=4; col++) {
      const cells = second.split(',');
      cells[col] = bad;
      testBad(cells.join(','));
    }
  }
  testBad('West,0,0,1,1', /Line 3 .*baseline_ads/);
  testBad('West,1,0,0,0', /Line 3 .*current_ads/);
  testBad('West,5,6,10,3', /Line 3 .*baseline_rejected/);
  testBad('West,10,3,5,6', /Line 3 .*current_rejected/);
});

test('file size checked before reads, with UTF-8 byte limits and invalid data rejected', async () => {
  let opened = false;
  await assert.rejects(readCounts({ size:32769, arrayBuffer(){ opened=true; } }), /32 KiB/);
  assert.equal(opened, false);
  await assert.rejects(readCounts({ size:1, arrayBuffer:async()=>new ArrayBuffer(32769) }), /32 KiB/);
  assert.throws(() => parseCounts('界'.repeat(11000)), /32 KiB/);
  assert.throws(() => parseCounts(null), TypeError);
  await assert.rejects(readCounts(null), TypeError);
  await assert.rejects(readCounts(new Blob([make(valid)+'\n', Uint8Array.of(0xc3,0x28), ',50,2,80,9'])), /Line 3 .*UTF-8/);
  await assert.rejects(readCounts(new Blob([Uint8Array.of(0xff,0xfe,0x41,0)])), /Line 1 .*UTF-8/);
});

test('errors omit file names, private cell contents, counts and system messages', async () => {
  const secret = 'PrivateLabel93019';
  const safe = err => !/PrivateLabel93019|999888|private-path/.test(err.message);
  assert.throws(() => parseCounts(make(valid, secret + ',100,999888,100,0')), safe);
  assert.throws(() => parseCounts(make(valid, secret + '!,100,0,100,0')), safe);
  await assert.rejects(readCounts({ size:20, name:secret, async arrayBuffer() { throw Error('private-path'); } }), safe);
});
