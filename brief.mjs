import { escape as esc, fmt, signed, number } from './charts.mjs';


// Explicit fields only. No assistant state, provider settings, file names, or
// simulated what-if values can become part of a reviewer's printed record.
export function brief(d, report, decision) {
  const pct=v=>fmt(v)+'%';
  const count=w=>number(w.rejected)+' / '+number(w.n);
  const cell=w=>`<td>${pct(w.rate)} <small>${count(w)}</small></td>`;
  const split=`<table><thead><tr><th>Segment</th><th>Baseline</th><th>Current</th><th>Mix (pp)</th><th>Rates (pp)</th></tr></thead><tbody>${
    d.segments.map(s=>`<tr><td>${esc(s.name)}</td>${cell(s.baseline)}${cell(s.current)}<td>${signed(s.mix)}</td><td>${signed(s.within)}</td></tr>`).join('')
  }<tr><td>Total</td>${cell(d.baseline)}${cell(d.current)}<td>${signed(d.mix)}</td><td>${signed(d.within)}</td></tr></tbody></table>`;
  const windows=[d.baseline,d.current];
  const incomplete=()=>`<table><thead><tr><th>Window</th><th>Classified</th><th>Rejected</th><th>Unknown</th><th>Known rate</th></tr></thead><tbody>${
    windows.map((w,i)=>`<tr><td>${esc(w.date || (i?'Current':'Baseline'))}</td><td>${number(w.n)}</td><td>${number(w.rejected)}</td><td>${w.unknown}</td><td>${pct(w.rate)}</td></tr>`).join('')
  }</tbody></table><p>${d.bounds?'The selected-sample change falls between '+signed(d.bounds[0])+' and '+signed(d.bounds[1])+' pp. ':''}Coverage is incomplete or unconfirmed. Attribution is withheld.</p>`;
  const provenance=d.id==='partial'?'Frozen France sample from the Commercial Content API. Pagination stopped early.':
    d.id==='public'?'NYC Open Data erm2-nwe9 · HPD heat and hot water requests in the Bronx and Brooklyn, Jan 13–19 vs Jan 20–26, 2025. Counts show no same-day closure stamp, including one missing stamp.':
    d.id==='custom'?'Private counts. Coverage declared by user: '+d.coverage+'. Review confidentiality before sharing.':
    'Synthetic teaching case. All counts are illustrative.';
  const path=report?'Guided run · '+report.steps.length+' browser tool calls':'Local calculation';
  const note=decision?`<p><strong>${esc(decision.choice)}</strong> · ${esc(decision.reason)}</p><small>Recorded ${esc(decision.at)}</small>`:'<p>Pending human review.</p>';
  return `<div class="memo-line"><strong>RiskRCA</strong><span>${esc(d.title)} &nbsp; / &nbsp; ${esc(d.source)}</span></div>
    <h1>${esc(d.headline)}</h1><p>${esc(d.summary)}</p>
    <div class="memo-numbers">
    <div>Baseline<b>${pct(d.baseline.rate)}</b></div><div>Current<b>${pct(d.current.rate)}</b></div>
    <div>Change<b>${signed(d.delta,d.threshold)} pp</b></div><div>Alert threshold<b>${d.threshold} pp</b></div></div>
    <h2>${d.complete?'What changed':'Coverage limits'}</h2>
    ${d.complete?split:incomplete()}
    <h2>Evidence checks</h2><div class="memo-checks">${d.checks.map(check=>`<div><b>${check.pass?'Pass':'Hold'} · ${esc(check.label)}</b><span>${esc(check.detail)}</span></div>`).join('')}</div>
    ${d.segmentReview?.flagged?`<p><strong>Review separately</strong> · ${d.segmentReview.items.filter(s=>s.flagged).map(s=>esc(s.name)+' '+signed(s.delta,d.threshold)+' pp').join(' · ')}</p>`:''}
    <h2>Recommended next step</h2><p>${esc(d.action)}</p>
    <h2>Human decision</h2>${note}
    <div class="memo-end"><p>${provenance} The 95% interval assumes independent observations. Percentage point contributions are descriptive and may differ by rounding.</p>
    <strong>${path} · No enforcement authorized</strong></div>`;
}
