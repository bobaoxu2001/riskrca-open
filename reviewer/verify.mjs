// Second Look has no dependencies on the peer. Pin only public input facts,
// then rebuild the reported quantities from counts in the returned messages.
const examples = {
  mix: { title: 'Traffic mix', rows: { Established: [8000,400,4000,160], New: [2000,500,6000,1440] } },
  drift: { title: 'Rate drift', rows: { Established: [8000,400,8000,640], New: [2000,500,2000,660] } },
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
const source = id => id === 'partial' ? 'Public aggregate' : 'Synthetic';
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

// Compute intermediate rates along both paths through the 2 x 2 table of
// traffic weights and rejection rates. Average each factor's two increments.
function standardize(rows, b, c) {
  let atOldWeights = 0, atOldRates = 0, valid = true;
  for (const row of rows) {
    const p = row.baseline, q = row.current;
    const left = p.n / b.n, right = q.n / c.n;
    const start = left * share(p), end = right * share(q);
    const ratesFirst = left * share(q), mixFirst = right * share(p);
    atOldWeights += ratesFirst;
    atOldRates += mixFirst;
    const within = ((ratesFirst - start) + (end - mixFirst)) / 2;
    valid &&= near(p.weight, left * 100) && near(q.weight, right * 100) &&
      near(p.rate, share(p)) && near(q.rate, share(q)) && near(row.delta, share(q) - share(p)) &&
      near(row.within, within) && near(row.mix, end - start - within);
  }
  const mix = ((atOldRates - share(b)) + (share(c) - atOldWeights)) / 2;
  return { valid, mix:round(mix), within:round(share(c) - share(b) - mix),
    atOldWeights:round(atOldWeights), atOldRates:round(atOldRates) };
}

function audit(steps, { id, threshold = 2, claim: submitted }) {
  if (typeof id !== 'string' || !Object.hasOwn(examples, id) || !Number.isFinite(threshold) ||
      threshold < 0 || threshold > 10) return invalid('Choose a public example and a threshold from 0 to 10 pp.');
  const ref = examples[id], route = ref.rows ? roles : [roles[0], roles[1], roles[3]];
  if (!Array.isArray(steps) || steps.length !== route.length ||
      !route.every(([agent, tool, keys],i) => steps[i]?.agent === agent && steps[i]?.tool === tool &&
        fields(steps[i].result, common + keys))) {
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
  const identity = results.every(r => r.ok === true && r.id === id && r.threshold === threshold &&
    r.title === ref.title && r.source === source(id) && r.units === 'Rates and weights in %, changes and threshold in pp') &&
    Array.isArray(catalog) && catalog.length === 3 && Object.keys(examples).every(key =>
      catalog.some(item => fields(item, 'id title source') && item.id === key &&
        item.title === examples[key].title && item.source === source(key))) && text(inspect.description);
  check('identity', 'Case and units', identity, `${ref.title} at ${threshold} pp in every response.`,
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
    return {ok:false, peerOK:false, checks, computed:null, claim:null, production_action_authorized:false};

  // For all three pinned inputs both outcomes occur at least ten times per
  // window. Use count-space binomial variance, expressed in squared pp.
  const variance = w => 10000 * w.rejected * (w.n - w.rejected) / w.n ** 3;
  const radius = 1.959963984540054 * Math.sqrt(variance(b) + variance(c));
  const ci = [delta - radius, delta + radius];
  const intervalOK = Array.isArray(evidence.ci) && evidence.ci.length === 2 &&
    ci.every((v,i) => near(evidence.ci[i], v));
  check('interval','95% interval',intervalOK,`Rebuilt from counts, ${ci[0].toFixed(2)} to ${ci[1].toFixed(2)} pp.`,
    'The reported 95% interval differs from the count-based calculation.');

  const complete = rows.length > 0 && b.unknown + c.unknown === 0;
  const { valid, mix, within, atOldWeights, atOldRates } = complete ? standardize(rows,b,c) :
    { valid:true, mix:null, within:null, atOldWeights:null, atOldRates:null };
  const splitOK = !complete || (valid && attribution.complete === true &&
    near(attribution.mix, mix) && near(attribution.within, within) && near(mix + within, delta));
  check('attribution','Mix and rates',splitOK,complete ?
    `Mix ${signed(mix)} and rates ${signed(within)} after averaging both paths.` :
    'Missing pages and unknown outcomes leave both contributions unavailable.',
    'The reported split or segment values disagree with the two paths.');

  const enough = [b,c].every(w => w.n >= 100 && Math.min(w.rejected,w.n-w.rejected) >= 10) &&
    rows.every(row => windows.every(key => row[key].n >= 30));
  const gates = [complete, enough, ci[0] * ci[1] > 0, Math.abs(delta) >= threshold,
    complete && near(mix + within, delta)];
  const material = gates.every(Boolean);
  const verdict = !complete || !enough ? 'INSUFFICIENT' : !material ? 'MONITOR' :
    Math.abs(mix) > Math.abs(within) ? 'MIX_SHIFT' : 'RATE_SHIFT';
  const decisionOK = [evidence, strategy].every(r =>
    r.complete === complete && r.material === material && r.verdict === verdict) &&
    Array.isArray(evidence.checks) && evidence.checks.length === labels.length &&
    labels.every((label,i) => {
      const gate = evidence.checks[i];
      return fields(gate,'label pass detail') && gate.label === label && gate.pass === gates[i] && text(gate.detail);
    }) && [strategy.action, strategy.headline, strategy.summary].every(text) &&
    (!attribution || strategy.summary === attribution.summary);
  check('decision','Decision', decisionOK, 'Coverage, sample size, uncertainty and threshold agree with the verdict.',
    'The evidence checks, handoff or decision contradict the review.');
  const peerOK = checks.every(c => c.pass);
  const computed = {baseline:share(b), current:share(c), delta, ci, mix, within, atOldWeights, atOldRates,
    complete, material, verdict};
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
  return {ok:peerOK && (claim?.pass ?? true), peerOK, checks, computed, claim, production_action_authorized:false};
}

/** Check the consistency of a public response. No caller identity or origin is authenticated. */
export function verify(steps, options = {}) {
  try {
    return audit(steps, options);
  } catch {
    return invalid('The response is malformed. No review can be established.');
  }
}
