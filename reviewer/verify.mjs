// Second Look has no dependencies on the peer. Pin only public input facts,
// then rebuild the reported quantities from counts in the returned messages.
import { rebuild } from './claim.mjs';
const examples = {
  mix: { title: 'Traffic mix', rows: { Established: [8000,400,4000,160], New: [2000,500,6000,1440] } },
  drift: { title: 'Rate drift', rows: { Established: [8000,400,8000,640], New: [2000,500,2000,660] } },
  offset: { title: 'Offsetting shifts', rows: { A: [1000,50,1000,250], B: [1000,250,1000,50] } },
  public: { title: 'NYC 311', rows: { Bronx: [4734,4004,7865,6869], Brooklyn: [2870,2544,5370,4993] } },
  partial: { title: 'France sample', windows: [[634,304,8,'2026-07-27'], [197,93,3,'2026-08-03']] },
};
const roles = [
  ['risk_lead', 'website_inspect_case', 'baseline current description examples'],
  ['verifier', 'website_verify_evidence', 'baseline current ci complete material checks verdict'],
  ['attribution', 'website_attribute_change', 'segments mix within complete summary'],
  ['strategist', 'website_review_strategy', 'verdict headline summary action material complete'],
];
const common = 'ok id threshold title source units delta production_action_authorized ';
const labels = ['Coverage', 'Sample size', '95% interval', 'Threshold', 'Reconciliation'];
const windows = ['baseline', 'current'];
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && !!v.trim();
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-9;
const round = n => Math.round(n * 1e12) / 1e12;
const signed = n => (n > 0 ? '+' : '') + n.toFixed(2) + ' pp';
const total = (items, f) => items.reduce((sum, item) => sum + f(item), 0);
const share = w => 100 * w.rejected / w.n;
const legacyIds = ['mix','drift','partial'];
const source = id => ['partial','public'].includes(id) ? 'Public aggregate' : 'Synthetic';
function fields(obj, names) {
  const keys = names.split(' ');
  return record(obj) && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

function invalid(detail) {
  return {ok:false, peerOK:false, computed:null, claim:null, production_action_authorized:false,
    checks:[{id:'route', label:'Tool order', pass:false, detail}]};
}

// Compare counts against an independent reference to catch even coordinated
// substitutions across the two windows and all four messages.
function checkInputs(ref, inspect, evidence, rows) {
  if (ref.rows) {
    if (!Array.isArray(rows) || rows.length !== 2 || new Set(rows.map(r => r?.name)).size !== 2) return false;
    for (const r of rows) {
      if (!fields(r, 'name baseline current delta mix within') || typeof r.name !== 'string' ||
          !Object.hasOwn(ref.rows, r.name)) return false;
      const counts = ref.rows[r.name];
      if (!windows.every((key,i) => fields(r[key], 'n rejected rate weight') &&
            r[key].n === counts[i*2] && r[key].rejected === counts[i*2+1])) return false;
    }
  }
  return windows.every((key,i) => {
    const [n,rejected,unknown,date] = ref.windows?.[i] ??
      [total(rows,r => r[key].n), total(rows,r => r[key].rejected), 0];
    return [inspect[key], evidence[key]].every(w => fields(w, date ? 'n rejected unknown date rate' : 'n rejected unknown rate') &&
      w.n === n && w.rejected === rejected && w.unknown === unknown && w.date === date && near(w.rate, share(w)));
  });
}

// Rebuild from counts alone, ignoring all reported shares and contributions.
function recompute(rows, threshold) {
  const counts = ({n,rejected}) => ({n,rejected});
  return rebuild(rows.map(({name,baseline,current}) => ({
    name,baseline:counts(baseline),current:counts(current),
  })), threshold);
}

function sameSegment(row, rebuilt) {
  return windows.every(key => near(row[key].rate,rebuilt[key].rate) &&
    near(row[key].weight,rebuilt[key].weight)) &&
    ['delta','mix','within'].every(k => near(row[k],rebuilt[k]));
}

// Use only the count-derived screen and effects from the two independent
// standardization paths. The original three-example policy had no group gate.
function ratePlan(id, {screen,segments,delta}, legacy) {
  const eligible = new Set(screen.filter(group => group.flagged).map(group => group.name));
  const ranked = segments.filter(row => (legacy || eligible.has(row.name)) &&
    Math.sign(row.within) === Math.sign(delta)).sort((a,b) => {
      const gap=Math.abs(b.within)-Math.abs(a.within);
      return Math.abs(gap)<=1e-10?0:gap;
    });
  if (id === 'public') {
    if (!ranked.length) return 'Review overall closure timestamps and request volumes before prioritizing a borough.';
    const where = ranked.length > 1 ? 'both boroughs' : ranked[0].name;
    return `Compare closure timestamps and request volumes in ${where} before changing staffing.`;
  }
  if (!ranked.length) return 'Review the overall rate change and gather more evidence before prioritizing any group.';
  return `Review matched examples from ${ranked[0].name} first. Check labels and policy history before proposing a change.`;
}

// The public tools currently return a sentence rather than an action code.
// Bind the exact recommendation to the independently calculated policy.
function recommendation(code,id,recomputed,legacy) {
  switch (code) {
    case 'GATHER_DATA': return 'Complete collection and resolve unknown outcomes before comparing the two windows.';
    case 'MONITOR': return 'Keep monitoring and repeat the comparison on the next matched window.';
    case 'REVIEW_SEGMENTS': return id === 'public' ? ratePlan(id,recomputed,legacy)
      : 'Review the flagged groups separately. Check labels and compare matched examples before changing policy.';
    case 'CHECK_MIX': return 'Check the change in traffic composition and track rates at fixed segment weights before adjusting policy.';
    case 'REVIEW_RATES': return ratePlan(id,recomputed,legacy);
    case 'REVIEW_BOTH': return 'Check traffic allocation. ' + ratePlan(id,recomputed,legacy);
    default: throw new TypeError('Unexpected public review policy.');
  }
}

// A caller can also supply the raw tool receipt. A conflicting second copy
// cannot stand in for the checked result. Ignore key order in JSON objects.
function sameResult(a,b) {
  if (a===b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length===b.length &&
    a.every((v,i)=>sameResult(v,b[i]));
  return record(a) && record(b) && Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(key=>Object.hasOwn(b,key)&&sameResult(a[key],b[key]));
}

function audit(steps, { id, threshold = 2, claim: submitted, allowLegacy = false }) {
  if (typeof id !== 'string' || !Object.hasOwn(examples, id) || !Number.isFinite(threshold) ||
      threshold < 0 || threshold > 10) return invalid('Choose a public example and a threshold from 0 to 10 pp.');
  const ref = examples[id], route = ref.rows ? roles : [roles[0], roles[1], roles[3]];
  if (!Array.isArray(steps) || steps.length !== route.length ||
      !route.every(([agent, tool, keys],i) => steps[i]?.agent === agent && steps[i]?.tool === tool &&
        fields(steps[i].result, common + keys) &&
        (!steps[i].receipt || !Object.hasOwn(steps[i].receipt,'result') ||
          sameResult(steps[i].result,steps[i].receipt.result)))) {
    return invalid('The returned tools, order or result fields differ from the expected review.');
  }
  const checks = [];
  function check(id, label, pass, yes, no) {
    checks.push({id, label, pass:pass === true, detail:pass === true ? yes : no});
  }
  check('route', 'Tool order', true, ref.rows ? 'Four expected reads arrived in order.' :
    'Three expected reads arrived. Incomplete coverage requires skipping attribution.');
  const results = steps.map(s => s.result);
  const [inspect, evidence] = results, strategy = results.at(-1), attribution = ref.rows ? results[2] : null;
  const rows = attribution ? attribution.segments : [];
  const catalog = inspect.examples;
  const legacy = Array.isArray(catalog) && catalog.length===legacyIds.length;
  // A missing pair of examples cannot silently turn off the current group gate.
  // Only an explicit, out-of-band request may examine the archived policy.
  const policy = legacy ? 'legacy-three-case' : 'current-five-case';
  const ids = legacy ? legacyIds : Object.keys(examples);
  const identity = (!legacy || allowLegacy === true) && ids.includes(id) &&
    results.every(r => r.ok === true && r.id === id && r.threshold === threshold &&
    r.title === ref.title && r.source === source(id) && r.units === 'Rates and weights in %, changes and threshold in pp') &&
    Array.isArray(catalog) && catalog.length === ids.length && ids.every(key =>
      catalog.some(item => fields(item, 'id title source') && item.id === key &&
        item.title === examples[key].title && item.source === source(key))) && text(inspect.description);
  check('identity', 'Case and units', identity,
    (legacy ? 'Historical policy only. No group assignment check. ' : '') + `${ref.title} at ${threshold} pp in every response.`,
    legacy && allowLegacy !== true ? 'The three-case archive cannot establish a current recommendation. Request a five-case response.' :
      'The case, threshold, source, units or success flag differs from the request.');
  const readOnly = steps.every(s => s.result.production_action_authorized === false &&
    (!Object.hasOwn(s, 'production_action_authorized') || s.production_action_authorized === false));
  check('authority', 'Read only', readOnly, 'Every result explicitly denies production authority.',
    'A response lacks the required restriction on production actions.');
  const inputsOK = checkInputs(ref, inspect, evidence, rows);
  const b = inspect.baseline, c = inspect.current;
  const delta = inputsOK ? round(share(c) - share(b)) : null;
  const countsOK = inputsOK && results.every(r => near(r.delta, delta));
  check('counts', 'Counts and shares', countsOK,
    countsOK ? `${share(b).toFixed(2)}% to ${share(c).toFixed(2)}% gives ${signed(delta)}.` : '',
    'Counts, dates, exclusions or reported changes disagree with the public example.');
  if (!inputsOK || !identity || !readOnly)
    return {ok:false, peerOK:false, policy, checks, computed:null, claim:null, production_action_authorized:false};

  // For all pinned inputs both outcomes occur at least ten times per
  // window. Use count-space binomial variance, expressed in squared pp.
  const variance = w => 10000 * w.rejected * (w.n - w.rejected) / w.n ** 3;
  const radius = 1.959963984540054 * Math.sqrt(variance(b) + variance(c));
  const ci = [delta - radius, delta + radius];
  const intervalOK = Array.isArray(evidence.ci) && evidence.ci.length === 2 &&
    ci.every((v,i) => near(evidence.ci[i], v));
  check('interval','95% interval',intervalOK,`Rebuilt from counts, ${ci[0].toFixed(2)} to ${ci[1].toFixed(2)} pp.`,
    'The reported 95% interval differs from the count-based calculation.');

  const complete = rows.length > 0 && b.unknown + c.unknown === 0;
  const rebuilt = complete ? recompute(rows,threshold) : null;
  const { mix, within, atOldWeights, atOldRates, screen, masked } = rebuilt ??
    { mix:null, within:null, atOldWeights:null, atOldRates:null, screen:[], masked:false };
  const splitOK = !complete || (rows.every((r,i) => sameSegment(r,rebuilt.segments[i])) && attribution.complete === true &&
    near(attribution.mix, mix) && near(attribution.within, within) && near(mix + within, delta));
  check('attribution','Mix and rates',splitOK,complete ?
    `Mix ${signed(mix)} and rates ${signed(within)} after averaging both paths.` :
    'Missing pages and unknown outcomes leave both contributions unavailable.',
    'The reported split or segment values disagree with the two paths.');

  const enough = rebuilt?.sufficient ??
    [b,c].every(w => w.n >= 100 && Math.min(w.rejected,w.n-w.rejected) >= 10);
  const gates = [complete, enough, ci[0] * ci[1] > 0, Math.abs(delta) >= threshold,
    complete && near(mix + within, delta)];
  const material = gates.every(Boolean);
  const verdict = rebuilt?.verdict ?? 'INSUFFICIENT';
  // Older three-case receipts predate the adjusted per-group screen.
  const action = legacy && masked ? 'MONITOR' : rebuilt?.action ?? 'GATHER_DATA';
  const expected = recommendation(action,id,rebuilt,legacy);
  const decisionOK = [evidence, strategy].every(r =>
    r.complete === complete && r.material === material && r.verdict === verdict) &&
    Array.isArray(evidence.checks) && evidence.checks.length === labels.length &&
    labels.every((label,i) => {
      const gate = evidence.checks[i];
      return fields(gate,'label pass detail') && gate.label === label && gate.pass === gates[i] && text(gate.detail);
    }) && strategy.action === expected && [strategy.headline, strategy.summary].every(text) &&
    (!attribution || strategy.summary === attribution.summary);
  check('decision','Decision and action', decisionOK, `${verdict} · ${action}. ${expected}`,
    strategy.action !== expected ? `The recommended action conflicts with the rebuilt policy. Expected ${action}. ${expected}` :
    'The evidence checks, handoff or decision contradict the review.');
  const peerOK = checks.every(c => c.pass);
  const computed = {baseline:share(b), current:share(c), delta, ci, mix, within, atOldWeights, atOldRates,
    complete, material, verdict, action, screen:legacy?[]:screen, masked:legacy?false:masked};
  let claim = null;
  if (submitted != null) {
    const numeric = fields(submitted, 'mix within') && Number.isFinite(submitted.mix) && Number.isFinite(submitted.within);
    const balanced = numeric && near(submitted.mix + submitted.within, delta);
    const pass = peerOK && complete && balanced && near(submitted.mix, mix) && near(submitted.within, within);
    claim = {pass, balanced, mix:numeric ? submitted.mix : null, within:numeric ? submitted.within : null};
    check('claim','Alternative claim',pass,'The proposed split matches both paths.',
      !peerOK ? 'Resolve the peer inconsistencies before testing a claim.' :
      !complete ? 'The sample cannot support a split.' : !numeric ? 'Provide two finite numeric contributions.' :
      balanced ? 'The total adds up, but the two contributions disagree with the segment counts.' :
      'The contributions do not sum to the observed change.');
  }
  return {ok:peerOK && (claim?.pass ?? true), peerOK, policy, checks, computed, claim, production_action_authorized:false};
}

/** Check the consistency of a public response. No caller identity or origin is authenticated. */
export function verify(steps, options = {}) {
  try {
    return audit(steps, options);
  } catch {
    return invalid('The response is malformed. No review can be established.');
  }
}
