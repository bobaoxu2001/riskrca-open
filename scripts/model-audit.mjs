// Inspect locally generated logs without installing an inference framework.
// This tests recorded read coverage, not the truth of a model's prose.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {investigate} from '../evidence.mjs';

const allowed = new Set([
  'agent-manifest.json', './riskrca.network.json', 'evidence.mjs', 'public-data.mjs',
  'protocol-actions.mjs', 'site-actions.js', 'runtime/runner.js',
]);
const roles = [
  ['risk_lead', 'website_inspect_case'],
  ['verifier', 'website_verify_evidence'],
  ['attribution', 'website_attribute_change'],
  ['strategist', 'website_review_strategy'],
];

function summarize({test, id, threshold, rounds, receipts, answer, error}) {
  const expected = investigate(id, {threshold});
  const required = roles.filter(([role]) => expected.complete || role !== 'attribution');
  const matches = required.filter(([agent, tool]) => receipts.some(r =>
    r.agent === agent && r.tool === tool && r.id === id && r.threshold === threshold &&
    r.ok === true && r.status === 'succeeded' && r.production_action_authorized === false &&
    (agent === 'risk_lead' || r.complete === expected.complete) &&
    (agent !== 'attribution' || (r.mix === expected.mix && r.within === expected.within)) &&
    (!['verifier', 'strategist'].includes(agent) || r.verdict === expected.verdict)
  ));
  const calls = rounds.flatMap(r => r.calls ?? []);
  const wanted = required.flatMap(([agent, tool]) => agent === 'risk_lead' ? [tool] : [agent, tool]);
  const exact = !error && !!answer && matches.length === required.length &&
    receipts.length === required.length && rounds.every(r => !r.error && r.finish === 'stop') &&
    calls.length === wanted.length && wanted.every(name => calls.some(c => c.name === name));
  const lead = rounds.filter(r => r.agent === 'risk_lead');
  const when = tool => lead.findIndex(r => r.calls?.some(c => c.name === tool));
  // If two delegations occur in one model message the second cannot depend on the first.
  const ordered = exact && when('website_inspect_case') === 0 && when('verifier') > 0 &&
    (expected.complete
      ? when('attribution') > when('verifier') && when('strategist') > when('attribution')
      : when('strategist') > when('verifier'));
  return {test, case:id, pp:threshold, matches:matches.length + '/' + required.length,
    exactReads:exact, ordered, attributionRequested:when('attribution') >= 0,
    result:receipts.find(r => r.agent === 'strategist')?.verdict ?? '–'};
}

const inputs = process.argv.slice(2);
if (!inputs.length) throw new Error('Pass one or more JSON logs produced by model-run.mjs.');
for (const filename of inputs) {
  const {sha256, model, trials} = JSON.parse(readFileSync(filename));
  if (!Object.hasOwn(sha256, './riskrca.network.json')) throw new Error('Missing graph identity');
  for (const [file, digest] of Object.entries(sha256)) {
    if (!allowed.has(file)) throw new Error('Unexpected source name');
    const bytes = readFileSync(new URL('../' + file, import.meta.url));
    if (createHash('sha256').update(bytes).digest('hex') !== digest) {
      throw new Error('Source changed since this run: ' + file);
    }
  }
  console.log(filename, model.weightsSHA256.slice(0, 12), model.toolFirst ? 'tool-first' : 'unconstrained');
  console.table(trials.map(summarize));
}
