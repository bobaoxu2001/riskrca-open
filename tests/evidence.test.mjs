import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cases, decisionNumber, investigate } from '../evidence.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} differs from ${b}`);
const row = (name, n0, k0, n1, k1) =>
  ({ name, baseline: { n: n0, rejected: k0 }, current: { n: n1, rejected: k1 } });
const custom = (rows, threshold = 2) => investigate('custom', { rows, threshold, coverage:'complete' });
const reverse = rows => rows.map(({ name, baseline, current }) => ({ name, current: baseline, baseline: current }));

test('mix shift reproduces an aggregate reversal with opposite movement in both segments', () => {
  const result = investigate();
  assert.deepEqual(cases.map(s => s.id), ['mix', 'drift', 'partial', 'offset', 'public']);
  assert.deepEqual([result.baseline.rate, result.current.rate, result.delta], [9, 16, 7]);
  assert.deepEqual(result.segments.map(s => s.delta), [-1, -1]);
  assert.deepEqual(result.segments.map(s => s.current.weight), [40, 60]);
  assert.deepEqual([result.mix, result.within, result.verdict], [8, -1, 'MIX_SHIFT']);
  assert.deepEqual(result.ci.map(x => x.toFixed(2)), ['6.09', '7.91']);
  assert.ok(result.checks.every(check => check.pass));
  assert.equal(result.material, true);
  assert.equal(result.production_action_authorized, false);
});

test('rate drift attributes the increase to rates and prioritizes weighted impact', () => {
  const result = investigate('drift');
  assert.deepEqual([result.mix, result.within, result.delta], [0, 4, 4]);
  assert.deepEqual(result.segments.map(s => s.within), [2.4, 1.6]);
  assert.equal(result.verdict, 'RATE_SHIFT');
  assert.ok(result.action.includes('Established'));
  assert.deepEqual(result.ci.map(x => x.toFixed(2)), ['3.13', '4.87']);
  assert.equal(result.production_action_authorized, false);
});

test('prioritize only flagged groups moving in the direction of a material rate shift', () => {
  const drift = investigate('drift', { threshold: 4 });
  assert.equal(drift.verdict, 'RATE_SHIFT');
  assert.deepEqual(drift.segmentReview.items.map(g => g.flagged), [false, true]);
  assert.match(drift.action, /from New first/);
  const rows = [row('Sparse', 99, 10, 99, 90), row('Supported', 500, 100, 500, 150)];
  for (const input of [rows, reverse(rows), [...rows].reverse()]) {
    const d = custom(input);
    assert.equal(d.verdict, 'RATE_SHIFT');
    assert.equal(d.segmentReview.items.find(g => g.name === 'Sparse').sufficient, false);
    assert.match(d.action, /from Supported first/);
    assert.doesNotMatch(d.action, /Sparse/);
  }
});

test('no suitable flagged group means overall review, including a flag opposing the total', () => {
  const held = [row('Sparse', 50, 0, 50, 30), row('Large', 950, 300, 950, 320)];
  const opposite = [row('Sparse', 99, 1, 99, 98), row('Large', 500, 150, 500, 100)];
  assert.equal(custom(held).segmentReview.status, 'HELD');
  assert.deepEqual(custom(opposite).segmentReview.items.map(g => g.flagged), [false,true]);
  for (const rows of [held, opposite, reverse(opposite)]) {
    const d = custom(rows);
    assert.equal(d.verdict, 'RATE_SHIFT');
    assert.match(d.action, /overall rate change/);
    assert.doesNotMatch(d.action, /Sparse|Large/);
  }
});

test('anonymous labels preserve input order when two supported groups have the same impact',()=>{
  const names=['Zulu','Alpha'];
  const sameImpact=labels=>custom(labels.map(name=>row(name,500,100,500,200)));
  assert.match(sameImpact(names).action,/from Zulu first/);
  assert.match(sameImpact(['Group 1','Group 2']).action,/from Group 1 first/);
  assert.match(sameImpact([...names].reverse()).action,/from Alpha first/);
});

test('equal aggregate effects still require group evidence to name a review target', () => {
  const rows = [row('First',8000,800,4000,540),row('Second',2000,390,6000,1470)];
  const both = custom(rows), single = custom(rows,4), none = custom(rows,6);
  for (const d of [both,single,none]) {
    assert.deepEqual([d.verdict,d.mix,d.within], ['MIXED_SHIFT',4.1,4.1]);
    assert.match(d.action, /Check traffic allocation/);
  }
  assert.match(both.action, /from First first/);
  assert.deepEqual(single.segmentReview.items.map(g => g.flagged), [false,true]);
  assert.match(single.action, /from Second first/);
  assert.equal(none.segmentReview.status, 'CLEAR');
  assert.match(none.action, /overall rate change/);
});

test('near zero and threshold displays preserve the decision, including non-slider thresholds', () => {
  const equalGroups = (n, b, c) => ['East','West'].map(name => row(name,n,b,n,c));
  const near = custom(equalGroups(100000,25000,26999));
  assert.equal(near.verdict,'MONITOR');
  assert.match(near.checks[3].detail,/1\.999 pp falls below the 2 pp threshold/);
  const narrow = custom(equalGroups(105,17,25));
  assert.equal(narrow.material,true);
  assert.equal(narrow.segmentReview.status,'CLEAR');
  assert.match(narrow.action,/overall rate change/);
  assert.match(narrow.checks[2].detail,/^\[0\.003, 15\.24\] pp excludes zero/);
  assert.match(custom(equalGroups(105,25,17)).checks[2].detail,/, -0\.003\] pp excludes zero/);
  assert.equal(decisionNumber(0),'0.00');
  assert.equal(decisionNumber(3.513419,2),'3.51');
  for (const t of [0,1.99999,2,3.5]) {
    for (const x of [1e-15,-1e-15,1.99999,1.9999999,-2.00000001,t,t-1e-12,t+1e-12]) {
      const shown=Number(decisionNumber(x,t));
      assert.equal(Math.sign(shown),Math.sign(x));
      assert.equal(Math.sign(Math.abs(shown)-t),Math.sign(Math.abs(x)-t));
    }
  }
});

test('incomplete coverage blocks attribution even at zero threshold', () => {
  const result = investigate('partial', { threshold: 0 });
  assert.deepEqual([result.baseline.n, result.current.n], [634, 197]);
  assert.deepEqual([result.baseline.rejected, result.current.rejected], [304, 93]);
  assert.deepEqual([result.baseline.unknown, result.current.unknown], [8, 3]);
  close(result.delta, -0.7414049864689574);
  close(result.ci[0], -8.723868133647057);
  close(result.ci[1], 7.241058160709142);
  assert.deepEqual([result.complete, result.material, result.production_action_authorized], [false, false, false]);
  assert.deepEqual([result.mix, result.within, result.segments], [null, null, []]);
  assert.deepEqual(result.checks.map(c => c.pass), [false, true, false, true, false]);
  assert.equal(result.verdict, 'INSUFFICIENT');
});

const archive = new URL('../../frontend/data/public-rca-copilot.json', import.meta.url);
test('public aggregate matches the frozen RiskRCA evidence registry', {
  skip: !existsSync(archive) && 'Full RiskRCA archive needed for provenance comparison',
}, () => {
  const { evidence_registry: registry, source } = JSON.parse(readFileSync(archive, 'utf8'));
  assert.equal(source.plan_version, 'matched-monday-fr.v1');
  assert.equal(registry['data_health.gate'].flags.pagination_incomplete, true);
  const result = investigate('partial');
  for (const window of ['baseline', 'current']) {
    const rec = registry['metric.' + window], given = result[window];
    assert.equal(given.date, registry['metric.change'][window + '_window']);
    assert.equal(given.n, rec.denominator);
    assert.equal(given.rejected, rec.numerator);
    assert.equal(given.unknown, rec.unknown_classification_count);
    assert.equal(given.n + given.unknown, rec.selected_count);
    close(given.rate, rec.share_percent);
  }
  const ci = registry['metric.change'].delta_confidence_interval_95;
  close(result.ci[0], ci.lower_percentage_points);
  close(result.ci[1], ci.upper_percentage_points);
});

test('a changed threshold affects decisions, leaving the measurements intact', () => {
  const atLimit = investigate('mix', { threshold: 7 });
  const higher = investigate('mix', { threshold: 7.01 });
  assert.equal(atLimit.material, true);
  assert.equal(higher.material, false);
  assert.equal(higher.verdict, 'MONITOR');
  assert.deepEqual(atLimit.segments, higher.segments);
  assert.deepEqual(atLimit.ci, higher.ci);
  assert.equal(investigate('drift', { threshold: 10 }).material, false);
});

test('custom rows handle offsetting rates, negative shifts and tied contributions', () => {
  const rows = [row('A', 5000, 500, 5000, 1000), row('B', 5000, 500, 5000, 450)];
  const result = custom(rows);
  assert.equal(result.verdict, 'RATE_SHIFT');
  assert.equal(result.within, 4.5);
  assert.ok(result.summary.includes('opposite directions'));
  assert.equal(custom(reverse(rows)).within, -4.5);
  const tie = custom([row('A', 8000, 800, 4000, 560), row('B', 2000, 400, 6000, 1440)]);
  assert.deepEqual([tie.mix, tie.within, tie.verdict], [4, 4, 'MIXED_SHIFT']);
});

test('low sample size, sparse outcomes and imprecise comparisons do not trigger alerts', () => {
  const tiny = custom([row('A', 49, 10, 49, 22), row('B', 50, 10, 50, 21)]);
  assert.equal(tiny.verdict, 'INSUFFICIENT');
  const sparse = custom([row('A', 500, 0, 500, 0), row('B', 500, 0, 500, 0)], 0);
  assert.ok(sparse.ci[0] < 0 && sparse.ci[1] > 0);
  assert.equal(sparse.verdict, 'INSUFFICIENT');
  const rare = custom([row('A', 5, 3, 5000, 4500), row('B', 5000, 150, 5000, 4500)]);
  assert.equal(rare.verdict, 'INSUFFICIENT');
  const noisy = custom([row('A', 50, 25, 50, 27), row('B', 50, 25, 50, 28)]);
  assert.equal(noisy.delta, 5);
  assert.equal(noisy.verdict, 'MONITOR');
  for (const result of [tiny, sparse, rare, noisy]) {
    assert.ok(!result.material);
    assert.equal(result.production_action_authorized, false);
  }
});

test('bad counts, labels, inputs and scenario overrides are rejected', () => {
  const good = row('A', 100, 3, 100, 5);
  for (const threshold of [-1, 11, '2', NaN, Infinity, false, null])
    assert.throws(() => investigate('mix', { threshold }), RangeError);
  for (const id of ['constructor', 'missing', '__proto__', null])
    assert.throws(() => investigate(id), RangeError);
  assert.throws(() => investigate('partial', { rows: [good, good] }), TypeError);
  for (const rows of [null, undefined, [good], Array(9), [good, { ...good, name: ' a ' }],
    [good, { ...good, name: '<svg/>' }], [good, { ...good, name: ' ' }], Array(2)])
    assert.throws(() => custom(rows));
  for (const [n, rejected] of [[0, 0], [-1, 0], [3, 4], [3, 2.1], [3, -1], [null, 0],
    [1000000001, 1], [4.2, 2], [4, '2'], [NaN, 1], [Infinity, 1], [3, true]])
    assert.throws(() => custom([good, row('B', n, rejected, 100, 5)]), RangeError);
  const other = row('B', 100, 12, 100, 8);
  other.current.unknown = 1;
  assert.throws(() => custom([good, other]), RangeError);
});

test('results are isolated across runs and from user inputs', () => {
  const original = investigate('mix');
  const rows = structuredClone(original.segments);
  const result = custom(rows);
  rows[0].baseline.n = 1;
  original.segments[0].baseline.n = 2;
  assert.equal(result.segments[0].baseline.n, 8000);
  assert.equal(investigate().segments[0].baseline.n, 8000);
  assert.throws(() => { cases[0].source = 'Other'; }, TypeError);
});

test('decomposition reconciles, reverses signs and ignores row order for 350 seeded scenarios', () => {
  let seed = 203101;
  function draw(maximum) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * (maximum + 1) / 2 ** 32);
  }
  for (let i = 0; i < 350; i++) {
    const rows = Array.from({ length: i % 7 + 2 }, (_, j) => {
      const b = draw(10000) + 1, c = draw(10000) + 1;
      return row('Segment ' + j, b, draw(b), c, draw(c));
    });
    const forward = custom(rows), backward = custom(reverse(rows)), reordered = custom([...rows].reverse());
    close(forward.mix + forward.within, forward.current.rate - forward.baseline.rate);
    for (const key of ['delta', 'mix', 'within']) {
      close(forward[key], -backward[key]);
      close(forward[key], reordered[key]);
    }
    close(forward.ci[0], -backward.ci[1]);
    close(forward.ci[1], -backward.ci[0]);
    assert.equal(forward.material, backward.material);
    assert.equal(forward.material, forward.checks.every(c => c.pass));
    assert.equal(forward.production_action_authorized, false);
    for (const s of forward.segments)
      close(s.mix + s.within, 100 * (s.current.rejected / forward.current.n - s.baseline.rejected / forward.baseline.n));
  }
});
