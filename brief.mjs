import { escape as esc, fmt, signed, number } from './charts.mjs';
import { selectedSample } from './what-if.mjs';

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
  const incomplete=()=>`<table><thead><tr><th>Selected date</th><th>Classified</th><th>Rejected</th><th>Unknown</th><th>Known rate</th></tr></thead><tbody>${
    windows.map(w=>`<tr><td>${esc(w.date)}</td><td>${number(w.n)}</td><td>${number(w.rejected)}</td><td>${w.unknown}</td><td>${pct(w.rate)}</td></tr>`).join('')
  }</tbody></table><p>Reassigning the unknown outcomes puts the selected-sample change between ${signed(selectedSample(d,d.baseline.unknown,0).difference)} and ${signed(selectedSample(d,0,d.current.unknown).difference)} pp. This range excludes the missing pages. Attribution is withheld.</p>`;
  const provenance=d.id==='partial'?'Frozen France sample from the Commercial Content API. Pagination stopped early.':
    d.id==='custom'?'User-supplied aggregates. Assumes distinct groups and full classification. Review confidentiality before sharing.':
    'Synthetic teaching case. All counts are illustrative.';
  const path=report?'Guided run · '+report.steps.length+' browser tool calls':'Local calculation';
  const note=decision?`<p><strong>${esc(decision.choice)}</strong> · ${esc(decision.reason)}</p><small>Recorded ${esc(decision.at)}</small>`:'<p>Pending human review.</p>';
  return `<div class="memo-line"><strong>RiskRCA</strong><span>${esc(d.title)} &nbsp; / &nbsp; ${esc(d.source)}</span></div>
    <h1>${esc(d.headline)}</h1><p>${esc(d.summary)}</p>
    <div class="memo-numbers">
    <div>Baseline<b>${pct(d.baseline.rate)}</b></div><div>Current<b>${pct(d.current.rate)}</b></div>
    <div>Change<b>${signed(d.delta)} pp</b></div><div>Alert threshold<b>${d.threshold} pp</b></div></div>
    <h2>${d.complete?'What changed':'Coverage limits'}</h2>
    ${d.complete?split:incomplete()}
    <h2>Evidence checks</h2><div class="memo-checks">${d.checks.map(check=>`<div><b>${check.pass?'Pass':'Hold'} · ${esc(check.label)}</b><span>${esc(check.detail)}</span></div>`).join('')}</div>
    <h2>Recommended next step</h2><p>${esc(d.action)}</p>
    <h2>Human decision</h2>${note}
    <div class="memo-end"><p>${provenance} The 95% interval assumes independent observations. Percentage point contributions are descriptive and may differ by rounding.</p>
    <strong>${path} · No enforcement authorized</strong></div>`;
}
