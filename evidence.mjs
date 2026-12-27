import { publicCase, publicRows } from './public-data.mjs';

// All rates and weights use percentages. Changes and contributions use percentage points.
export const cases = Object.freeze([
  { id: 'mix', title: 'Traffic mix', source: 'Synthetic',
    description: 'The rejection share rose even as it fell in both segments.' },
  { id: 'drift', title: 'Rate drift', source: 'Synthetic',
    description: 'Traffic stayed steady while both segments saw higher rejection rates.' },
  { id: 'partial', title: 'France sample', source: 'Public aggregate',
    description: 'Two matched Mondays in France. Collection stopped before all pages were retrieved.' },
  { id: 'offset', title: 'Offsetting shifts', source: 'Synthetic',
    description: 'The total stayed at 15% while two equal groups moved 20 points in opposite directions.' },
  publicCase,
].map(Object.freeze));

const custom = { id: 'custom', title: 'Custom scenario', source: 'User scenario',
  description: 'A simulation using the supplied counts. Each row represents a distinct segment.' };

const examples = {
  public: structuredClone(publicRows),
  mix: [
    { name: 'Established', baseline: { n: 8000, rejected: 400 }, current: { n: 4000, rejected: 160 } },
    { name: 'New', baseline: { n: 2000, rejected: 500 }, current: { n: 6000, rejected: 1440 } },
  ],
  drift: [
    { name: 'Established', baseline: { n: 8000, rejected: 400 }, current: { n: 8000, rejected: 640 } },
    { name: 'New', baseline: { n: 2000, rejected: 500 }, current: { n: 2000, rejected: 660 } },
  ],
  offset: [
    { name: 'A', baseline: { n: 1000, rejected: 50 }, current: { n: 1000, rejected: 250 } },
    { name: 'B', baseline: { n: 1000, rejected: 250 }, current: { n: 1000, rejected: 50 } },
  ],
};

// Counts from the repository's frozen public aggregate, verified in tests/evidence.test.mjs.
// No record identifiers, provider credentials or requests to the original data source.
const france = {
  baseline: { n: 634, rejected: 304, unknown: 8, date: '2026-07-27' },
  current: { n: 197, rejected: 93, unknown: 3, date: '2026-08-03' },
};

const Z = 1.959963984540054;
// Standard normal quantile at 1 - 0.05 / (2*k) for each supported family size.
const adjustedZ = [null, Z, 2.2414027276049464, 2.3939797998185104, 2.4977054744123737,
  2.5758293035489, 2.638257273476751, 2.690109527158866, 2.734368786533176];
const EPS = 1e-10;
const rounded = value => Math.round(value * 1e12) / 1e12 || 0;
const signed = (value, threshold = 0) => (value > 0 ? '+' : '') + decisionNumber(value, threshold) + ' pp';
const number = value => value.toLocaleString('en-US');
const rate = ({ n, rejected }) => 100 * rejected / n;
const sum = (rows, project) => rows.reduce((acc, row) => acc + project(row), 0);

// Retain the sign and the exact comparison with the evidence threshold.
// Formatting never feeds back into an alert or interval calculation.
export function decisionNumber(value, threshold = 0) {
  const side = n => Math.sign(Math.abs(n) - threshold);
  for (let places = 2; places <= 12; places++) {
    const label = value.toFixed(places);
    const shown = Number(label);
    if (Math.sign(shown) === Math.sign(value) && side(shown) === side(value)) return label;
  }
  return String(value);
}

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
      if (unknown !== undefined && (!Number.isSafeInteger(unknown) || unknown < 0 || unknown > 1_000_000_000))
        throw new RangeError('Unknown outcomes must be whole counts from 0 to 1,000,000,000.');
      return unknown === undefined ? { n, rejected } : { n, rejected, unknown };
    }
    return { name, baseline: counts('baseline'), current: counts('current') };
  });
}

function declaredCoverage(rows, override) {
  const declared = rows[0].coverage;
  if (rows.some(row => row.coverage !== declared))
    throw new TypeError('All rows must use the same coverage declaration.');
  if (declared !== undefined && override !== undefined && declared !== override)
    throw new TypeError('The coverage option conflicts with the supplied rows.');
  const status = override !== undefined ? override : declared === undefined ? 'unverified' : declared;
  if (!['complete', 'unverified', 'incomplete'].includes(status))
    throw new TypeError('Coverage must be complete, incomplete or unverified.');
  if (rows.some(row => row.baseline.unknown > 0 || row.current.unknown > 0)) {
    if (status === 'complete') throw new RangeError('Complete coverage conflicts with unknown outcomes.');
    return 'incomplete';
  }
  return status;
}

// Unknown outcomes are additional selected observations. These sharp limits
// cover every allocation of known missing labels, never uncollected records.
function selectedBounds(b, c) {
  if (b.unknown + c.unknown === 0) return null;
  const low = w => 100 * w.rejected / (w.n + w.unknown);
  const high = w => 100 * (w.rejected + w.unknown) / (w.n + w.unknown);
  return [low(c) - high(b), high(c) - low(b)];
}

function aggregate(rows, window) {
  const counts = rows.length ? {
    n: sum(rows, row => row[window].n),
    rejected: sum(rows, row => row[window].rejected),
    unknown: sum(rows, row => row[window].unknown ?? 0),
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
function interval(b, c, sparse, z = Z) {
  const p = b.rejected / b.n, q = c.rejected / c.n;
  if (!sparse) {
    const half = z * Math.sqrt(p * (1 - p) / b.n + q * (1 - q) / c.n);
    return [(q - p - half) * 100, (q - p + half) * 100];
  }
  function wilson(r, n) {
    const z2 = z ** 2 / n;
    const center = (r + z2 / 2) / (1 + z2);
    const half = z * Math.sqrt((r * (1 - r) + z2 / 4) / n) / (1 + z2);
    return [Math.max(0, center - half), Math.min(1, center + half)];
  }
  const [bl, bu] = wilson(p, b.n), [cl, cu] = wilson(q, c.n);
  return [(q - p - Math.hypot(q - cl, bu - p)) * 100,
          (q - p + Math.hypot(cu - q, p - bl)) * 100];
}

const smallCell = w => Math.min(w.rejected, w.n - w.rejected) < 10;
const excludesZero = ci => ci[0] > 0 || ci[1] < 0;

function cityAction(groups) {
  const place = groups.length === 1 ? groups[0].name : 'both boroughs';
  return `Compare closure timestamps and request volumes in ${place} before changing staffing.`;
}

function screenSegments({ id, segments, threshold, complete, sufficient, material }) {
  // Count the full prespecified family, even if a small group is later held.
  const comparisons = segments.length;
  const items = segments.map(({ name, baseline, current, delta }) => {
    const sparse = smallCell(baseline) || smallCell(current);
    const eligible = !sparse && Math.min(baseline.n, current.n) >= 100;
    const ci = interval(baseline, current, sparse, adjustedZ[comparisons]);
    const flagged = complete && sufficient && eligible && excludesZero(ci) && Math.abs(delta) >= threshold;
    return { name, delta, ci, sufficient: eligible, flagged };
  });
  const alerts = items.filter(s => s.flagged);
  const flagged = alerts.length > 0;
  const held = !complete || !sufficient || !comparisons || items.some(s => !s.sufficient);
  return {
    status: flagged ? 'REVIEW' : held ? 'HELD' : 'CLEAR',
    flagged, masked: flagged && !material,
    method: 'Bonferroni', alpha: 0.05, comparisons, items,
    action: flagged && id === 'public' ? cityAction(alerts)
      : flagged ? 'Review the flagged groups separately. Check labels and compare matched examples before changing policy.'
      : held ? 'Resolve coverage and sample gaps before comparing groups.' : 'No separate group review triggered.',
  };
}

// A large contribution describes arithmetic impact. A named review additionally
// needs independent group evidence in the same direction as the total.
function rateAction(id, segments, segmentReview, delta) {
  const candidates = segments.filter((s, i) => segmentReview.items[i].flagged && s.within * delta > 0);
  if (id === 'public') return candidates.length ? cityAction(candidates)
    : 'Review overall closure timestamps and request volumes before prioritizing a borough.';
  if (!candidates.length)
    return 'Review the overall rate change and gather more evidence before prioritizing any group.';
  // Stable input order preserves equal-priority choices when labels are removed.
  const leading = candidates.reduce((a,b) => Math.abs(b.within)-Math.abs(a.within) > EPS ? b : a);
  return `Review matched examples from ${leading.name} first. Check labels and policy history before proposing a change.`;
}

function assess({ id, coverage, sufficient, precise, large, delta, threshold, mix, within, segments, segmentReview }) {
  if (id === 'partial') return {
    verdict: 'INSUFFICIENT', headline: 'Attribution is blocked',
    summary: 'Collection stopped early and 11 outcomes were unknown. The observed change cannot establish a market trend.',
    action: 'Complete collection and resolve unknown outcomes before comparing the two windows.',
  };
  if (coverage === 'unverified') return {
    verdict: 'INSUFFICIENT', headline: 'Coverage is unverified',
    summary: 'The breakdown describes only the classified counts supplied. Missing records could change the result.',
    action: 'Confirm that both windows include every eligible observation and outcome before recommending a change.',
  };
  if (coverage === 'incomplete') return {
    verdict: 'INSUFFICIENT', headline: 'Coverage is incomplete',
    summary: 'The breakdown describes classified observations only. Hold the alert until the missing data are resolved.',
    action: 'Reconcile the missing records and outcomes before recommending a change.',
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
  const totals = id === 'public'
    ? `Request mix contributed ${signed(mix)} and changes within boroughs contributed ${signed(within)}. Figures are rounded separately.`
    : `Traffic mix contributed ${signed(mix)} and within-segment changes contributed ${signed(within)}.`;
  const rateReview = rateAction(id, segments, segmentReview, delta);
  if (Math.abs(Math.abs(mix) - Math.abs(within)) <= EPS) return {
    verdict: 'MIXED_SHIFT', headline: 'Both factors contributed equally',
    summary: totals, action: 'Check traffic allocation. ' + rateReview,
  };
  if (Math.abs(mix) > Math.abs(within)) return {
    verdict: 'MIX_SHIFT', headline: 'Traffic mix explains most of the change',
    summary: opposite
      ? `Every segment’s rejection rate ${rising ? 'fell' : 'rose'}, yet the overall share ${rising ? 'rose' : 'fell'}. ${totals}`
      : totals,
    action: 'Check the change in traffic composition and track rates at fixed segment weights before adjusting policy.',
  };
  if (id === 'public') return {
    verdict: 'RATE_SHIFT', headline: segments.every(s => s.delta > 0)
      ? 'The share with no recorded same-day closure rose in both boroughs'
      : 'The share with no recorded same-day closure changed within boroughs',
    summary: totals,
    action: rateReview,
  };
  return {
    verdict: 'RATE_SHIFT', headline: 'Rates shifted within segments',
    summary: differentDirections ? `Segment rates moved in opposite directions. ${totals}` : totals,
    action: rateReview,
  };
}

/** Analyze a published case, or simulate two windows with caller-supplied segment counts. */
export function investigate(id = 'mix', { threshold = 2, rows, coverage: declared } = {}) {
  const meta = id === 'custom' ? custom : cases.find(entry => entry.id === id);
  if (!meta) throw new RangeError('Unknown case.');
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 10)
    throw new RangeError('The alert threshold must be a number from 0 to 10 pp.');
  if (id !== 'custom' && (rows !== undefined || declared !== undefined))
    throw new TypeError('Use a custom scenario to supply counts or coverage.');
  const input = id === 'custom' ? validateRows(rows) : examples[id] ?? [];
  const coverage = id === 'custom' ? declaredCoverage(rows, declared) :
    id === 'partial' ? 'incomplete' : 'complete';
  const complete = coverage === 'complete';
  const baseline = aggregate(input, 'baseline'), current = aggregate(input, 'current');
  const bounds = selectedBounds(baseline, current);
  const delta = rounded(current.rate - baseline.rate);
  const segments = decompose(input, baseline, current);
  // A supplied table supports descriptive arithmetic even when its coverage
  // is unknown. The separate coverage gate still blocks attribution and alerts.
  const mix = segments.length ? rounded(sum(segments, s => s.mix)) : null;
  const within = segments.length ? rounded(sum(segments, s => s.within)) : null;
  const reconciled = segments.length > 0 && Math.abs(delta - mix - within) < EPS;
  if (segments.length && !reconciled) throw new Error('Contributions do not reconcile to the observed change.');

  const sparse = smallCell(baseline) || smallCell(current);
  const sufficient = !sparse && baseline.n >= 100 && current.n >= 100 &&
    segments.every(s => Math.min(s.baseline.n, s.current.n) >= 30);
  const ci = interval(baseline, current, sparse);
  const precise = excludesZero(ci);
  const large = Math.abs(delta) >= threshold;
  const checks = [
    { label: 'Coverage', pass: complete, detail: id === 'partial'
      ? 'Pagination incomplete. Excluded 8 unknown outcomes at baseline and 3 in the current window.'
      : id !== 'custom' ? 'All supplied outcomes are classified in both windows.'
      : complete ? 'The caller declared both windows complete. Source coverage cannot be independently checked.'
      : coverage === 'unverified' ? 'Coverage has not been confirmed. This calculation uses classified observations only.'
      : bounds ? `Excluded ${number(baseline.unknown)} baseline and ${number(current.unknown)} current unknown outcomes.`
      : 'Collection is incomplete. The number of missing records is unknown.' },
    { label: 'Sample size', pass: sufficient, detail: sufficient
      ? `${number(baseline.n)} and ${number(current.n)} classified observations meet the minimum counts.`
      : 'Each window needs 100 observations, at least 10 of each outcome and 30 observations per segment.' },
    { label: '95% interval', pass: precise,
      detail: `[${decisionNumber(ci[0])}, ${decisionNumber(ci[1])}] pp ${precise ? 'excludes' : 'includes'} zero.` },
    { label: 'Threshold', pass: large,
      detail: `Absolute change of ${decisionNumber(Math.abs(delta), threshold)} pp ${large ? 'meets' : 'falls below'} the ${threshold} pp threshold.` },
    { label: 'Reconciliation', pass: reconciled, detail: reconciled
      ? `Mix (${signed(mix)}) and rates (${signed(within)}) sum to ${signed(delta, threshold)} before rounding.`
      : 'No complete segment breakdown is available.' },
  ];
  const material = checks.every(check => check.pass);
  const segmentReview = screenSegments({ id, segments, threshold, complete, sufficient, material });
  const assessment = assess({ id, coverage, sufficient, precise, large, delta, threshold, mix, within, segments, segmentReview });
  if (segmentReview.masked) {
    assessment.headline = id === 'offset' ? 'A flat total hides two opposing shifts' :
      'The total did not trigger an alert. Check individual groups.';
    assessment.summary = 'After adjusting for multiple comparisons, review ' +
      segmentReview.items.filter(s => s.flagged).map(s => s.name + ' (' + signed(s.delta, threshold) + ')').join(', ') + '.';
    assessment.action = segmentReview.action;
  }
  return {
    ...meta, baseline, current, delta, ci, threshold, segments, mix, within,
    coverage, complete, bounds, material, checks, segmentReview, ...assessment,
    production_action_authorized: false,
  };
}
