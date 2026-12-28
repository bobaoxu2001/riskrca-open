const id=Number(new URLSearchParams(location.search).get('case'));
const kind=document.body.dataset.record;
const $=s=>document.getElementById(s);
function add(label,value){
  const key=document.createElement('dt'),text=document.createElement('dd');
  key.textContent=label;text.textContent=value;$('fields').append(key,text);
}
try{
  if(!Number.isInteger(id)||id<100||id>999)throw Error();
  const response=await fetch('./'+id+'.json',{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error();
  const r=await response.json();
  if(r.series!=='shift-field-9'||r.id!==id||r.record!==kind||r.revision!==2)throw Error();
  $('title').textContent='Shift '+id+' · Revision 2';
  if(kind==='totals'){add('Q1 recent tickets',r.q1);add('Q2 recent tickets',r.q2);}
  else{add('Recent days',r.days);add('Current policy',r.policy);}
  $('code').textContent=r.code;
}catch{$('title').textContent='No verified record. Return to the worksheet.'}
