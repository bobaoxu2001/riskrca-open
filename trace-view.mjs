// Scores a pair of saved model runs. No prompts or credentials leave the browser.
import {investigate} from './evidence.mjs';
import {escape as esc, signed, fmt} from './charts.mjs';
import {summarize} from './model-score.mjs';

const trials=['mix','partial','drift','offset','public'];
export function compareRuns(before,after){
  const sameModel=before.model.weightsSHA256 && before.model.weightsSHA256===after.model.weightsSHA256;
  if(!sameModel||before.model.toolFirst||after.model.toolFirst||!after.model.collaboration||
      !before.sha256['evidence.mjs']||!before.sha256['./riskrca.network.json']||before.trials.length!==trials.length||after.trials.length!==trials.length||
      Object.keys(before.sha256).some(k=>before.sha256[k]!==after.sha256[k]))throw new Error('Mismatched trial sources');
  return trials.map(id=>{
    const a=before.trials.find(t=>t.id===id), b=after.trials.find(t=>t.id===id);
    if(!a||!b||a.prompt!==b.prompt||a.threshold!==b.threshold)throw new Error('Mismatched trial inputs');
    const d=investigate(id,{threshold:a.threshold});
    const changes=d.complete?`Mix ${signed(d.mix)} pp · Within ${signed(d.within)} pp`:'Attribution withheld';
    const reference=`${fmt(d.baseline.rate)}% → ${fmt(d.current.rate)}% · Total ${signed(d.delta,d.threshold)} pp · ${changes} · ${d.verdict}`;
    const flagged=d.segmentReview.items.filter(group=>group.flagged).map(g=>g.name+' '+signed(g.delta,d.threshold)+' pp');
    const note=id==='public'?'Only the overall change falls below 3.75 pp. Brooklyn is above it.':
      id==='offset'?'Both groups passed their adjusted interval checks. The model’s qualification about significance is unsupported.':'';
    return {id,title:d.title,threshold:d.threshold,complete:d.complete,reference,action:d.action,note,
      groups:flagged.length?'Groups for review · '+flagged.join(', '):'',
      left:summarize(investigate,a),right:summarize(investigate,b),before:a,after:b};
  });
}

const logPaths=['./data/model-sequence.json','./data/model-collaboration.json'];
const read=async path=>{
  const r=await fetch(new URL(path,import.meta.url),{credentials:'omit',mode:'same-origin'});
  if(!r.ok)throw new Error('Missing recorded trials');
  return r.json();
};

const names={risk_lead:'Lead',verifier:'Verifier',attribution:'Analyst',strategist:'Strategist'};
function detail(t){
  const calls=t.rounds.flatMap(r=>r.calls.map(c=>`<li>${names[r.agent]||'Agent'} → <code>${esc(c.name)}</code>${r.available?' · '+r.available.length+' offered':''}</li>`));
  return `<ol>${calls.join('')}</ol><p>${esc(t.answer||t.error||'No final response')}</p>`;
}
export async function mountTraces(panel){
  const [before,after]=await Promise.all(logPaths.map(read));
  const pairs=compareRuns(before,after);
  const leadCalls=after.trials.flatMap(t=>t.rounds.filter(r=>r.agent==='risk_lead'&&r.calls.length));
  const choiceSet=['website_inspect_case','verifier','attribution','strategist'];
  const multiple=leadCalls.length>0&&leadCalls.every(r=>r.available?.length===4&&choiceSet.every(v=>r.available.includes(v)));
  const mode=multiple?'Checked handoffs':'Staged calls';
  const method=multiple?'The lead chooses among four tools. Each result must match the case and threshold before the next handoff. Incomplete coverage blocks attribution.':
    'Each stage offers one tool. The model generates the call and arguments. The next stage waits for a matching result. Incomplete coverage blocks attribution.';
  if(!panel.isConnected)return;
  const count=key=>pairs.filter(p=>p[key].ordered).length;
  const outcome=score=>`<span class="trace-score ${score.ordered?'done':''}">${score.matches} reads${score.ordered?' ✓':''}</span>`;
  panel.innerHTML=`<p>Recorded Qwen3-4B runs · Same five questions, model weights and public counts</p>
    <div class="trace-total">
      <div><small>Prompt alone</small><b>${count('left')} / ${pairs.length}</b></div>
      <span aria-hidden="true">→</span>
      <div><small>${mode}</small><b>${count('right')} / ${pairs.length}</b></div>
      <strong>Completed in order</strong>
    </div>
    <p>${method}</p>
    <div class="trace-list">
    <div class="trace-grid"><span>Open a case</span><span>Prompt alone</span><span>${mode}</span></div>
    ${pairs.map(p=>`<details><summary class="trace-grid">
      <span>${esc(p.title)} <small>${p.threshold} pp</small></span>${outcome(p.left)}${outcome(p.right)}</summary>
      <div class="trace-text"><aside><strong>Recomputed from public counts</strong><p>${esc(p.reference)}</p>${p.groups?`<p>${esc(p.groups)}</p>`:''}${esc(p.action)}${p.note?`<p>Reading note · ${esc(p.note)}</p>`:''}</aside><strong>Question</strong><p>${esc(p.before.prompt)}</p>
      <strong>Prompt alone · unverified answer</strong>${detail(p.before)}
      <strong>${mode} · unverified answer</strong>${detail(p.after)}</div>
    </details>`).join('')}</div>
    <p>✓ Required calls completed in sequence. This measures tool use. A reviewer still needs to check each answer.</p>
    <div class="toolbox"><a download href="${logPaths[0]}">Original runs ↓</a><a download href="${logPaths[1]}">Checked runs ↓</a>
    <a href="https://github.com/bobaoxu2001/riskrca-open/blob/main/docs/model-evaluation.md" target="_blank" rel="noopener">Method ↗</a></div>`;
}
