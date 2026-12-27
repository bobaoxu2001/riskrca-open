import { decisionNumber } from './evidence.mjs';
import { interpolate, selectedSample } from './what-if.mjs';

const shapes = {
  nodes:'M12 7v4M5 16v-5h14v5M12 11v5M9 2h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM10 16h4v5h-4z',
  layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  up:'M6 18 18 6M6 6h12v12',arrow:'M3 12h18m-7-7 7 7-7 7',down:'m5 9 7 7 7-7',
  add:'M5 12h14M12 5v14',x:'m5 5 14 14M19 5 5 19',
  info:'M12 17v-6m0-4v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  help:'M12 17h.01M9 9a3 3 0 1 1 4 2.85Q12 12 12 14M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  play:'M6 4.5a1 1 0 0 1 1.6-.9l12 7.5q1.3.9 0 1.8l-12 7.5a1 1 0 0 1-1.6-.9z',
  save:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  verify:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
  split:'M4 4v5q0 3 3 3h10q3 0 3 3v5M4 20v-3q0-2 2-2M20 4v3q0 2-2 2M16 4h4v4m-4 12h4v-4',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16.5 7.5l-3 6-6 3 3-6z',
  check:'m5 12 4 4L19 6', pass:'m8 12 3 3 5-6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  light:'M9 21h6M10 18q0-2-2-4a7 7 0 1 1 8 0q-2 2-2 4z',
  replay:'M4 10a8 8 0 1 1 1.5 7M4 4v6h6'
};
export const icon = name => `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="${shapes[name]}"/></svg>`;
export const escape = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const number = v => v.toLocaleString('en-US');
export const fmt = v => Math.abs(v).toFixed(2).replace(/\.00$/,'');
export const signed = (v,threshold=0) => v == null ? '—' : (v>0?'+':v<0?'−':'')+decisionNumber(Math.abs(v),threshold).replace(/\.00$/,'');
const colors=['#a3e3be','#ffc988','#a4ccff','#dfb6f6','#f69f99','#9ededa','#ecde9b','#c5cfd6'];
const swatch = i => `<i class="swatch" style="--swatch:${colors[i]}"></i>`;

// The two endpoints are separate windows. Interpolated bands show proportions,
// not tracked individuals or measurements between the windows.
function ribbons(segments) {
  const svg=[], labels=[];
  let left=0, right=0;
  for(const [i,s] of segments.entries()){
    const w=s.baseline.weight*1.93, h=s.current.weight*1.93;
    const curve=(a,b)=>`M0 ${a} C262 ${a} 308 ${b} 570 ${b}`;
    const path=`${curve(left,right)} V${right+h} C308 ${right+h} 262 ${left+w} 0 ${left+w} Z`;
    svg.push(`<g><title>${escape(s.name)} · ${fmt(s.baseline.weight)}% to ${fmt(s.current.weight)}%</title>
      <path fill="${colors[i]}" d="${path}"/>
      <path fill="url(#grain)" d="${path}"/>
      <path stroke="${colors[i]}" stroke-width="8" d="M4 ${left}v${w}M566 ${right}v${h}"/></g>`);
    for(const [pos,y,v] of [['left',left+w/2,s.baseline.weight],['right',right+h/2,s.current.weight]]){
      labels.push(`<span class="weight" style="top:${y/2}%;${pos}:14px">${fmt(v)}%</span>`);
    }
    left+=w+7; right+=h+7;
  }
  return `<div class="stream"><svg viewBox="0 0 570 200" preserveAspectRatio="none" role="img" aria-label="Group shares from baseline to current">
    <defs><pattern id="grain" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".88" fill="#11392e" opacity=".2"/></pattern></defs>
    ${svg.join('')}</svg>${labels.join('')}</div>`;
}

function comparisons(data, view) {
  if(!data.complete) {
    return `<div class="compare partial">${[data.baseline,data.current].map((v,i)=>`<div><div class="row"><span>${v.date || (i?'Current':'Baseline')}</span><span>${v.rejected} of ${v.n}</span></div>
      <div class="rail" style="--swatch:${colors[i]}"><i style="width:${v.rate}%"></i></div></div>`).join('')}</div>`;
  }
  const key=view==='mix'?'weight':'rate';
  const max=key==='weight'?100:Math.max(1,...data.segments.flatMap(s=>[s.baseline.rate,s.current.rate]));
  return `<div class="compare">${data.segments.map((s,i)=>`<div style="--swatch:${colors[i]}">
    <div class="row">${swatch(i)}<span style="overflow-wrap:anywhere">${escape(s.name)}</span><span>${fmt(s.baseline[key])}% → ${fmt(s.current[key])}%</span></div>
    <div class="rail prior"><i style="width:${s.baseline[key]*100/max}%"></i></div>
    <div class="rail"><i style="width:${s.current[key]*100/max}%"></i></div></div>`).join('')}</div>`;
}

const byId=id=>document.getElementById(id);
function paintSlider(el,description){
  el.style.setProperty('--fill',(100*el.valueAsNumber/Math.max(1,Number(el.max)))+'%');
  el.setAttribute('aria-valuetext',description);
}

function simulate(d){
  const {mix} = interpolate(d,0);
  const subject = mix?'mix':'rates';
  const civic = d.id==='public';
  const metric=civic?'Simulated share':'Simulated rejection rate';
  const label = mix?(civic?'Vary borough shares':'Shift from baseline traffic shares to current shares'):'Shift from baseline rejection rates to current rates';
  byId('chartTitle').textContent=civic?'Vary request mix':mix?'Vary traffic mix':'Vary group rates';
  byId('plot').innerHTML=`<div class="scenario">
    <div class="scenario-stat">
      <output id="whatif-rate" for="whatif-slider" aria-label="${metric}"></output>
      <div><strong>${metric}</strong><span id="whatif-delta"></span></div>
    </div>
    <div class="scenario-values">${d.segments.map((s,i)=>`<span class="legend-item">${swatch(i)}<span>${escape(s.name)}</span> <b></b></span>`).join('')}</div>
    <div>
      <input id="whatif-slider" type="range" min="0" max="100" step="1" value="0" aria-label="${label}" aria-describedby="legend">
      <div class="scenario-axis" aria-hidden="true"><span>Baseline ${subject}</span><b id="whatif-progress"></b><span>Current ${subject}</span></div>
    </div>
  </div>`;
  byId('legend').innerHTML=`<div class="scenario-note">${civic?'Keep the current closure rates fixed. Slide to change the share of requests from each borough.':mix?
    'Hold each group’s current rejection rate fixed. Slide to change the traffic mix.':
    'Traffic shares stayed the same. Slide to change each group’s rejection rate.'}</div>`;
  const slider=byId('whatif-slider');
  const labels=document.querySelectorAll('#plot .scenario-values b');
  const update=()=>{
    const position=slider.valueAsNumber;
    const {rate,difference,values}=interpolate(d,position);
    byId('whatif-rate').textContent=fmt(rate)+'%';
    const gap = Math.abs(difference)<.005?'Under 0.01':fmt(difference);
    byId('whatif-delta').textContent=Math.abs(difference)<1e-10?
      `Matches the observed ${fmt(d.current.rate)}%.`:
      `${gap} pp ${difference<0?'below':'above'} the observed ${fmt(d.current.rate)}%`;
    labels.forEach((el,i)=>el.textContent=fmt(values[i])+'%');
    byId('whatif-progress').textContent=position+'%';
    paintSlider(slider,`${position}% of the way to the current ${subject}. ${metric} ${fmt(rate)}%.`);
  };
  slider.oninput=update;
  update();
}

function showBounds(d,interactive){
  const low=selectedSample(d,d.baseline.unknown,0).difference;
  const high=selectedSample(d,0,d.current.unknown).difference;
  const total=d.baseline.unknown+d.current.unknown;
  byId('legend').innerHTML=`<div class="scenario-note">With ${total} unknown outcomes, the selected sample’s rate change could span
    <b>${signed(low)} to ${signed(high)} pp</b>.${low<0&&high>0?' The sign could flip.':''}
    ${d.id==='partial'?'Missing pages leave the full change unknown.':'This range covers the supplied counts only.'}</div>`;
  byId('chartTitle').textContent=interactive?'Unknown outcomes':'Classified sample';
  if(!interactive){
    byId('plot').innerHTML=comparisons(d,'mix');
    return;
  }
  const windows=['baseline','current'];
  byId('plot').innerHTML=`<div class="scenario">
    <div class="scenario-stat">
      <output id="whatif-delta" for="whatif-baseline whatif-current" aria-label="Selected sample change"></output>
      <div><strong>Selected sample change</strong><span id="whatif-rate"></span></div>
    </div>
    <div>How many unknown outcomes count as rejections?
    ${windows.map((key,i)=>`<div class="scenario-range">
      <label for="whatif-${key}">${i?'Current':'Baseline'}</label>
      <input type="range" id="whatif-${key}" min="0" max="${d[key].unknown}" value="${i?0:d[key].unknown}" aria-label="${key} unknown ads assumed rejected" aria-describedby="legend">
      <span></span>
    </div>`).join('')}</div>
  </div>`;
  const ranges=windows.map(k=>byId('whatif-'+k));
  const update=()=>{
    const values=ranges.map(el=>el.valueAsNumber);
    const result=selectedSample(d,...values);
    byId('whatif-delta').textContent=signed(result.difference)+' pp';
    byId('whatif-rate').textContent=fmt(result.baseline)+'% → '+fmt(result.current)+'%';
    ranges.forEach(el=>{
      const value=`${el.value} of ${el.max}`;
      paintSlider(el,value+' unknown ads assumed rejected');
      el.nextElementSibling.textContent=value;
    });
  };
  ranges.forEach(el=>el.oninput=update);
  update();
}

export function draw(d,view){
  const tabs=byId('tabs');
  const hasBounds=!d.complete && !!d.bounds;
  if(!d.complete&&(view==='rates'||(!hasBounds && view==='whatif')))view='mix';
  tabs.querySelector('[data-view="whatif"]').hidden=!d.complete&&!hasBounds;
  tabs.querySelector('[data-view="mix"]').textContent=d.complete?'Mix':'Sample';
  tabs.querySelector('[data-view="rates"]').hidden=!d.complete;
  tabs.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed', b.dataset.view===view));
  if(!d.complete&&!hasBounds){
    byId('chartTitle').textContent='Classified sample';
    byId('plot').innerHTML=comparisons(d,'mix');
    byId('legend').textContent='Coverage is uncertain. Confirm the source before attributing this change.';
    return;
  }
  if(!d.complete)return showBounds(d,view==='whatif');
  if(view==='whatif')return simulate(d);
  const flows=view==='mix' && d.segments.length===2 && d.segments.every(s=>Math.min(s.current.weight,s.baseline.weight)>=15);
  byId('chartTitle').textContent=d.id==='public'?(view==='mix'?'Request share':'By borough'):view==='mix'?'Traffic share':'Rejection rate by segment';
  byId('plot').innerHTML=flows?ribbons(d.segments):comparisons(d,view);
  byId('legend').innerHTML=flows?d.segments.map((s,i)=>`<span class="legend-item">${swatch(i)}${escape(s.name)}${['drift','mix'].includes(d.id)?' advertisers':''}</span>`).join(''):
    'Top bar · Baseline &nbsp; / &nbsp; Bottom bar · Current';
}
