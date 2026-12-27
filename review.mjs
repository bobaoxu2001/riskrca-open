import {claimFor} from './claim-export.mjs';
import {escape as esc, signed, icon} from './charts.mjs';
const el=id=>document.getElementById(id);
const localReview='https://riskrca-review.vercel.app/#local';
const source='https://data.nyc.gov/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9';
const link=(url,text)=>`<a href="${esc(url)}" rel="noreferrer" target="_blank">${esc(text)} ${icon('up')}</a>`;
function download(d){
  const file=new Blob([JSON.stringify(claimFor(d),null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(file);
  a.download='RiskRCA-'+d.id+'.claim.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
export function metric(d) {
  if(d.id==='public')return 'The share of HPD heat and hot water requests with no closure recorded on their filing date in New York local time. One request has no closure stamp at all. A later closure does not tell us how long a repair took.';
  if(d.id==='custom')return 'Each rate divides observed rejections by classified ads. Additional unknowns enter the sensitivity range only. An asserted coverage status cannot establish that the underlying collection was complete.';
  return 'The rejection rate divides observed rejections by classified ads. An outcome alone cannot establish misconduct.';
}
export function surface(d, show){
  const isCity=d.id==='public';
  const local=d.id==='custom';
  el('domain').textContent=isCity?'NYC 311':'Ad integrity';
  el('metric').textContent=isCity?'No same-day closure recorded':'Ad rejection rate';
  const context=el('context');
  context.hidden=!isCity;
  context.innerHTML=isCity?`<span><b>20,839 heat and hot water requests</b> · Bronx &amp; Brooklyn · Jan 13–19 vs Jan 20–26, 2025</span>
    <button id="sources" class="plain">Check source ${icon('up')}</button>`:'';
  if(isCity)el('sources').onclick=async()=>{
    show('How we counted 20,839 requests',`<p>${metric(d)}</p>
      <div class="sourceTable"><table aria-label="NYC 311 requests by week and closure timestamp"><thead><tr><th>Week of</th><th>Requests</th><th>Same day</th><th>Later</th><th>No stamp</th></tr></thead><tbody>
      <tr><td>Jan 13</td><td>7,604</td><td>1,056</td><td>6,548</td><td>0</td></tr>
      <tr><td>Jan 20</td><td>13,235</td><td>1,373</td><td>11,861</td><td>1</td></tr></tbody></table></div>
      <h3>Does one missing stamp matter?</h3>
      <p>Counting it as a same-day close would change the increase from +3.513 to +3.506 percentage points. Both estimates round to +3.51. Neither identifies a cause.</p>
      <p>These are two selected weeks in January 2025, not a citywide estimate. The second includes a holiday. Filing hour, weather, reporting patterns and repeated calls can shift the rate. Compare matched days and check timestamps before acting.</p>
      <h3>Reproduce the snapshot</h3>
      <p>NYC Open Data · 311 Service Requests · erm2-nwe9 · retrieved Dec 26, 2026 UTC. For each borough, one query counts later timestamps and another counts same-day closures and distinct requests.</p>
      <div class="toolbox">${link(source,'Dataset')} ${link('./sources/nyc-311.json','Frozen counts & queries')}</div>
      <div id="sourceLinks" class="toolbox"></div>`,true);
    const mount=el('sourceLinks');
    try{
      const {weeks}=await (await fetch('./sources/nyc-311.json')).json();
      mount.innerHTML=weeks.map(w=>link('https://data.cityofnewyork.us/resource/erm2-nwe9.json?'+new URLSearchParams(w.checkQuery),'Live query · '+w.start)).join('');
    }catch{mount.textContent='The live query links could not be loaded. The frozen counts are in the source repository.';}
  };
  const r=d.segmentReview;
  const target=el('groupCheck');
  target.hidden=!d.segments.length;
  target.innerHTML=target.hidden?'':`<section class="panel groupPanel">
    <div class="row"><h3>${r.masked?'What the total missed':isCity?'Borough checks':'Group checks'}</h3>
    <span class="tag ${r.flagged?'warn':''}">${r.flagged?'Review '+r.items.filter(s=>s.flagged).length+' of '+r.comparisons:r.status==='HELD'?'On hold':'No group alert'}</span></div>
    <div class="groupRows">${r.items.map(s=>`<div class="groupItem">
      <b>${esc(s.name)}</b><strong>${signed(s.delta,d.threshold)} pp</strong>
      <span>${signed(s.ci[0])} to ${signed(s.ci[1])}</span>
      <em class="${s.flagged?'flag':''}">${s.flagged?'Review':!s.sufficient||!d.complete?'Hold':'Monitor'}</em></div>`).join('')}</div>
    <details><summary>Why check groups separately?</summary>
    <p>Opposing changes can cancel out. Each group needs enough observations, a change at least as large as the threshold and an interval excluding zero. Intervals in pp use a Bonferroni adjustment across ${r.comparisons} groups at a combined 5% level. They assume independent observations. Source gaps block review alerts.</p></details></section>`;
  const handoff=el('handoff');
  handoff.innerHTML=`<div class="reviewBox"><div><p class="eyebrow">Second Look · Independent check</p>
    <h3>${d.complete?'Could another site reproduce this finding?':'This comparison needs more evidence'}</h3>
    <p>${d.complete?local?'Save a file with anonymous group labels, exact counts and the numeric claim. It excludes review notes. Only open it in a verifier you trust.':'Download a portable claim or connect to the public example. A separate calculation checks the result against the counts.':'No complete claim to export. The verifier can still check why a public case was stopped.'}</p></div>
    <div class="handoffLinks">${d.complete?`<button id="claimDownload" class="secondary">Save claim ${icon('save')}</button>`:''}${link(localReview,'Check a file')}</div></div>`;
  if(d.complete)el('claimDownload').onclick=()=>download(d);
}
