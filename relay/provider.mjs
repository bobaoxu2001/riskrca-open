// Opt-in only. The key lives in a closure and is sent only to the fixed router.
// No participant, receipt ID, browser history, network URL or user text reaches the model.
export function otari(key){
 if(!key?.trim())throw Error('Provide a dedicated key.');
 return async({messages,tools,signal})=>{
  const timeout=AbortSignal.timeout(45000);
  const r=await fetch('https://api.otari.ai/api/v1/chat/completions',{method:'POST',credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key.trim()},
    body:JSON.stringify({model:'alibaba/qwen3.8-flash',messages,temperature:0,max_tokens:512,stream:false,
      ...(tools.length?{tools,tool_choice:'auto'}:{})})});
  if(!r.ok)throw Error('Check provider availability.');
  const {choices}=await r.json(),choice=choices?.[0];
  if(!['tool_calls','stop'].includes(choice?.finish_reason))throw Error('No complete answer.');
  const msg=choice.message;
  const calls=(msg.tool_calls||[]).map(({type,function:f})=>{
    if(type!=='function')throw Error('Unknown action.');
    return {name:f.name,arguments:JSON.parse(f.arguments)};
  });
  return {calls,content:calls.length?'':msg.content,finish:'stop'};
 };
}
