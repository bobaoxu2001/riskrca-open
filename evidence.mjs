// All rates and weights use percentages. Changes and contributions use percentage points.
export const cases = Object.freeze([
  { id: 'mix', title: 'Traffic mix', source: 'Synthetic',
    description: 'The rejection share rose even as it fell in both segments.' },
  { id: 'drift', title: 'Rate drift', source: 'Synthetic',
    description: 'Traffic stayed steady while both segments saw higher rejection rates.' },
  { id: 'partial', title: 'France sample', source: 'Public aggregate',
    description: 'Two matched Mondays in France. Collection stopped before all pages were retrieved.' },
].map(Object.freeze));

const custom = { id: 'custom', title: 'Custom scenario', source: 'User scenario',
  description: 'A simulation using the supplied counts. Each row represents a distinct segment.' };

const examples = {
  mix: [
    { name: 'Established', baseline: { n: 8000, rejected: 400 }, current: { n: 4000, rejected: 160 } },
    { name: 'New', baseline: { n: 2000, rejected: 500 }, current: { n: 6000, rejected: 1440 } },
  ],
  drift: [
    { name: 'Established', baseline: { n: 8000, rejected: 400 }, current: { n: 8000, rejected: 640 } },
    { name: 'New', baseline: { n: 2000, rejected: 500 }, current: { n: 2000, rejected: 660 } },
  ],
};

// Counts from the repository's frozen public aggregate, verified in tests/evidence.test.mjs.
// No record identifiers, provider credentials or requests to the original data source.
const france = {
  baseline: { n: 634, rejected: 304, unknown: 8, date: '2026-07-27' },
  current: { n: 197, rejected: 93, unknown: 3, date: '2026-08-03' },
};

const Z = 1.959963984540054;
const EPS = 1e-10;
const rounded = value => Math.round(value * 1e12) / 1e12 || 0;
const signed = value => (value > 0 ? '+' : '') + value.toFixed(2) + ' pp';
const number = value => value.toLocaleString('en-US');
const rate = ({ n, rejected }) => 100 * rejected / n;
const sum = (rows, project) => rows.reduce((acc, row) => acc + project(row), 0);

function validateRows(rows) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 8)
    throw new RangeError('Provide 2 to 8 segments.');
  const names = new Set();
  return Array.from(rows, (row, i) => {
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!/^[\p{L}\p{M}\p{N} .()_&'/-]{1,48}$/u.test(name) || !/[\p{L}\p{N}]/u.test(name))
      throw new TypeError(`Segment ${i + 1} needs a simple name of up to 48 characters.`);
    const key = name.normalize('NFKC').toLowerCase();
    if (names.has(key)) throw new TypeError('Use a unique name for each segment.');
    names.add(key);

    function counts(window) {
      const { n, rejected, unknown } = row[window] ?? {};
      if (!Number.isSafeInteger(n) || n < 1 || n > 1_000_000_000)
        throw new RangeError(`${name} needs a whole ${window} count from 1 to 1,000,000,000.`);
      if (!Number.isSafeInteger(rejected) || rejected < 0 || rejected > n)
        throw new RangeError(`${name} needs a whole ${window} rejected count from 0 to ${n}.`);
      if (unknown !== undefined && unknown !== 0)
        throw new RangeError('Custom scenarios require fully classified counts.');
      return { n, rejected };
    }
    return { name, baseline: counts('baseline'), current: counts('current') };
  });
}

function aggregate(rows, window) {
  const counts = rows.length ? {
    n: sum(rows, row => row[window].n),
    rejected: sum(rows, row => row[window].rejected),
    unknown: 0,
  } : france[window];
  return { ...counts, rate: rate(counts) };
}

// Symmetric two-factor decomposition splits the interaction evenly between factors.
function decompose(rows, baseline, current) {
  return rows.map(row => {
    const segment = (counts, total) => ({ ...counts, rate: rate(counts), weight: 100 * counts.n / total.n });
    const b = segment(row.baseline, baseline);
    const c = segment(row.current, current);
    return {
      name: row.name, baseline: b, current: c,
      delta: rounded(c.rate - b.rate),
      mix: rounded((c.weight - b.weight) * (c.rate + b.rate) / 200),
      within: rounded((c.rate - b.rate) * (c.weight + b.weight) / 200),
    };
  });
}

// Independent-binomial descriptive interval, matching the frozen release. Use
// Wilson limits for sparse totals to avoid a zero-width interval at the boundary.
function interval(b, c, sparse) {
  const p = b.rejected / b.n, q = c.rejected / c.n;
  if (!sparse) {
    const half = Z * Math.sqrt(p * (1 - p) / b.n + q * (1 - q) / c.n);
    return [(q - p - half) * 100, (q - p + half) * 100];
  }
  function wilson(r, n) {
    const z2 = Z ** 2 / n;
    const center = (r + z2 / 2) / (1 + z2);
    const half = Z * Math.sqrt((r * (1 - r) + z2 / 4) / n) / (1 + z2);
    return [Math.max(0, center - half), Math.min(1, center + half)];
  }
  const [bl, bu] = wilson(p, b.n), [cl, cu] = wilson(q, c.n);
  return [(q - p - Math.hypot(q - cl, bu - p)) * 100,
          (q - p + Math.hypot(cu - q, p - bl)) * 100];
}

function assess({ complete, sufficient, precise, large, delta, threshold, mix, within, segments }) {
  if (!complete) return {
    verdict: 'INSUFFICIENT', headline: 'Attribution is blocked',
    summary: 'Collection stopped early and 11 outcomes were unknown. The observed change cannot establish a market trend.',
    action: 'Complete collection and resolve unknown outcomes before comparing the two windows.',
  };
  if (!sufficient) return {
    verdict: 'INSUFFICIENT', headline: 'More observations needed',
    summary: 'The counts are too sparse to support a reliable comparison. The breakdown is descriptive only.',
    action: 'Collect more observations in both windows, then rerun the checks.',
  };
  if (!precise || !large) return {
    verdict: 'MONITOR', headline: precise ? 'Below the alert threshold' : 'No clear shift detected',
    summary: precise ? `The absolute change is smaller than the ${threshold} pp alert threshold.`
      : 'The 95% interval includes zero. A change in either direction remains plausible.',
    action: 'Keep monitoring and repeat the comparison on the next matched window.',
  };
  const rising = delta > 0;
  const opposite = segments.every(s => s.delta * delta < 0);
  const differentDirections = segments.some(s => s.delta > 0) && segments.some(s => s.delta < 0);
  const totals = `Traffic mix contributed ${signed(mix)} and within-segment changes contributed ${signed(within)}.`;
  if (Math.abs(Math.abs(mix) - Math.abs(within)) <= EPS) return {
    verdict: 'MIXED_SHIFT', headline: 'Both factors contributed equally',
    summary: totals, action: 'Check traffic allocation and review matched examples from each segment.',
  };
  if (Math.abs(mix) > Math.abs(within)) return {
    verdict: 'MIX_SHIFT', headline: 'Traffic mix explains most of the change',
    summary: opposite
      ? `Every segment’s rejection rate ${rising ? 'fell' : 'rose'}, yet the overall share ${rising ? 'rose' : 'fell'}. ${totals}`
      : totals,
    action: 'Check the change in traffic composition and track rates at fixed segment weights before adjusting policy.',
  };
  const leading = segments.reduce((a, b) => b.within * delta > a.within * delta ? b : a);
  return {
    verdict: 'RATE_SHIFT', headline: 'Rates shifted within segments',
    summary: differentDirections ? `Segment rates moved in opposite directions. ${totals}` : totals,
    action: `Review matched examples from ${leading.name} first. Check labels and policy history before proposing a change.`,
  };
}

/** Analyze a published case, or simulate two windows with caller-supplied segment counts. */
export function investigate(id = 'mix', { threshold = 2, rows } = {}) {
  const meta = id === 'custom' ? custom : cases.find(entry => entry.id === id);
  if (!meta) throw new RangeError('Unknown case.');
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 10)
    throw new RangeError('The alert threshold must be a number from 0 to 10 pp.');
  if (id !== 'custom' && rows !== undefined)
    throw new TypeError('Use a custom scenario to supply counts.');
  const input = id === 'custom' ? validateRows(rows) : examples[id] ?? [];
  const complete = id !== 'partial';
  const baseline = aggregate(input, 'baseline'), current = aggregate(input, 'current');
  const delta = rounded(current.rate - baseline.rate);
  const segments = decompose(input, baseline, current);
  const mix = complete ? rounded(sum(segments, s => s.mix)) : null;
  const within = complete ? rounded(sum(segments, s => s.within)) : null;
  const reconciled = complete && Math.abs(delta - mix - within) < EPS;
  if (complete && !reconciled) throw new Error('Contributions do not reconcile to the observed change.');

  const sparse = [baseline, current].some(w => Math.min(w.rejected, w.n - w.rejected) < 10);
  const sufficient = !sparse && baseline.n >= 100 && current.n >= 100 &&
    segments.every(s => Math.min(s.baseline.n, s.current.n) >= 30);
  const ci = interval(baseline, current, sparse);
  const precise = ci[0] > 0 || ci[1] < 0;
  const large = Math.abs(delta) >= threshold;
  const checks = [
    { label: 'Coverage', pass: complete, detail: complete
      ? 'All supplied outcomes are classified in both windows.'
      : 'Pagination incomplete. Excluded 8 unknown outcomes at baseline and 3 in the current window.' },
    { label: 'Sample size', pass: sufficient, detail: sufficient
      ? `${number(baseline.n)} and ${number(current.n)} classified observations meet the minimum counts.`
      : 'Each window needs 100 observations, at least 10 of each outcome and 30 observations per segment.' },
    { label: '95% interval', pass: precise,
      detail: `[${ci[0].toFixed(2)}, ${ci[1].toFixed(2)}] pp ${precise ? 'excludes' : 'includes'} zero.` },
    { label: 'Threshold', pass: large,
      detail: `Absolute change of ${Math.abs(delta).toFixed(2)} pp ${large ? 'meets' : 'falls below'} the ${threshold} pp threshold.` },
    { label: 'Reconciliation', pass: reconciled, detail: reconciled
      ? `Mix (${signed(mix)}) and rates (${signed(within)}) sum to ${signed(delta)} before rounding.`
      : 'No complete segment breakdown is available.' },
  ];
  return {
    ...meta, baseline, current, delta, ci, threshold, segments, mix, within,
    complete, material: checks.every(check => check.pass), checks,
    ...assess({ complete, sufficient, precise, large, delta, threshold, mix, within, segments }),
    production_action_authorized: false,
  };
}
