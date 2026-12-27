// Shared by the two web UIs. A fragment is a portable, unsigned snapshot,
// never consent, proof of origin, a lookup key or a request to fetch data.
const publisher='https://riskrca-publisher.vercel.app';
const id=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}:\d{1,3}$/.test(value);
const fields=(value,names)=>!!value&&Object.keys(value).sort().join(' ')===names;
function snapshot({sample,mode,via,report:r,outerId}){
  if(!Number.isInteger(sample)||sample<1||sample>9999||typeof mode!=='string'||!/^[a-z]{1,20}$/.test(mode)||
     !['Compare','Second Look','RiskRCA chat'].includes(via)||
     !fields(r,'mode network origin packet requestId sample tool')||r.origin!==publisher||
     r.network!=='dispatch'||r.tool!=='website_fetch_report'||r.sample!==sample||r.mode!==mode||
     !id(r.requestId)||(outerId!==undefined&&(!id(outerId)||outerId===r.requestId))||
     r.packet?.schema!=='riskrca.claim.v2'||r.packet.production_action_authorized!==false||
     r.packet.rows?.length!==2||!r.packet.rows.every((row,i)=>row.name==='Queue '+(i+1)))return;
  return {via,report:r,...(outerId?{outerId}:{})};
}
export function detailURL(base,{sample,mode,via,report,outerId}){
  const url=new URL(base);
  url.search=new URLSearchParams({sample,mode});
  url.hash='';
  if(report){
    const linked=snapshot({sample,mode,via,report,outerId});
    if(!linked)throw Error('No matching public Dispatch receipt.');
    url.hash='receipt='+encodeURIComponent(JSON.stringify(linked));
  }
  return url.href;
}
export function readLink(url,modes,validate){
  if(!url.hash.startsWith('#receipt='))return null;
  const {searchParams:params}=url;
  const sample=+params.get('sample'),mode=params.get('mode');
  if(url.hash.length<8192&&modes.includes(mode)&&params.getAll('sample').length===1&&
      params.getAll('mode').length===1&&String(sample)===params.get('sample')){
    const data=JSON.parse(decodeURIComponent(url.hash.slice(9)));
    if(!fields(data,'report via')&&!fields(data,'outerId report via'))throw Error('Unexpected receipt fields.');
    const {via,report,outerId}=data;
    const link=snapshot({sample,mode,via,report,outerId});
    if(link&&validate(report.packet))return link;
  }
  throw Error('Invalid or mismatched Dispatch snapshot.');
}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export function changes(before,after){
  const changed=key=>JSON.stringify(canonical(before[key]))!==JSON.stringify(canonical(after[key]));
  return ['schema','rows','threshold','claim'].filter(changed).map(k=>({rows:'counts',claim:'proposal'})[k]||k);
}
export function saveJSON(value,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
const element=(tag,text,id)=>{
  const el=document.createElement(tag);el.textContent=text;if(id)el.id=id;return el;
};
const route=packet=>{
  const c=packet.claim;
  const groups=c.targets.map(i=>packet.rows[i-1].name).join(c.action==='REVIEW_SEGMENTS'?' + ':' → ');
  return c.action.replaceAll('_',' ').toLowerCase()+(groups?' · '+groups:' · no group assigned');
};
// Call only after validating the source V2 packet and rechecking the rebuilt
// V2 at the receiver's fixed cutoff. No persistent preference or write-back.
export function policyPanel(host,{original,local,source,receipt=null,confirmed}){
  if(!local||local.threshold!==4||original.threshold===4||
     original.schema!=='riskrca.claim.v2'||local.schema!==original.schema||
     original.production_action_authorized!==false||local.production_action_authorized!==false||
     changes(original,local).includes('counts'))throw Error('Cannot reconcile these packets.');
  const sender=original.threshold+' pp',receiver=local.threshold+' pp';
  const panel=element('div','','policyReview');
  panel.dataset.state='pending';
  const title=element('strong','Preview only · policy conflict');
  const summary=element('p','Sender at '+sender+' proposed '+route(original)+'. Local review at '+receiver+' would '+route(local)+'.');
  const label=element('label','');
  const accept=element('input','','acceptPolicy');accept.type='checkbox';
  label.append(accept,' Use '+receiver+' for this local copy only. This does not confirm sender agreement.');
  const confirm=element('button','Confirm local rule','confirmPolicy');
  confirm.type='button';confirm.disabled=true;
  accept.onchange=()=>{confirm.disabled=!accept.checked;};
  confirm.onclick=event=>{
    if(!event.isTrusted||!panel.isConnected||!accept.checked||confirm.disabled||panel.dataset.state!=='pending')return;
    const record={schema:'riskrca.policy-review.v1',source,receipt,original,local,
      sender_threshold_pp:original.threshold,receiver_threshold_pp:local.threshold,
      decision:'local_copy_only',confirmed_at:new Date().toISOString(),publisher_confirmed:false,
      production_action_authorized:false};
    panel.dataset.state='confirmed';
    title.textContent='Local rule confirmed · '+receiver;
    const note=element('p','The original still conflicts with your policy. No agreement or change was sent to the publisher.');
    const copy=element('button','Save local V2 copy ↓','localCopy');
    const save=element('button','Save review record ↓','policyRecord');
    copy.type=save.type='button';
    copy.onclick=()=>saveJSON(record.local,'local-4pp');
    save.onclick=()=>saveJSON(record,'policy-review');
    panel.replaceChildren(title,summary,note,copy,save);
    confirmed?.();
    copy.focus({preventScroll:true});
  };
  panel.append(title,summary,label,confirm);
  host.replaceChildren(panel);
}
