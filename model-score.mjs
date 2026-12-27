// Shared replay and CLI rubric. A complete trace does not validate generated prose.
const roles = [
  ['risk_lead', 'website_inspect_case'],
  ['verifier', 'website_verify_evidence'],
  ['attribution', 'website_attribute_change'],
  ['strategist', 'website_review_strategy'],
];

export function summarize(investigate, {test, id, threshold, rounds, receipts, answer, error}) {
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
