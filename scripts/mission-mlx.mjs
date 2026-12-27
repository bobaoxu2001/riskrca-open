// A single offline MLX process. Never use a hosted provider or a browser key.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

export const weights='2a73c6c248601ab904e035548abd8e6abb65ea27dcb5f342fb0a8910eb44173f';
export async function startMLX(dir) {
  if(!dir||dir.startsWith('--'))throw new Error('Pass a local model directory.');
  const script=fileURLToPath(new URL('model-worker.py',import.meta.url));
  const processMLX=spawn(process.env.PYTHON||'python3',['-Bu',script,dir],{stdio:['pipe','pipe','inherit']});
  const line=createInterface({input:processMLX.stdout})[Symbol.asyncIterator]();
  const next=async()=>{
    const v=await line.next();
    if(v.done)throw new Error('MLX process stopped.');
    return JSON.parse(v.value);
  };
  const close=()=>processMLX.stdin.end();
  const model=await next();
  if(model.weightsSHA256!==weights||model.thinking||model.toolFirst||model.temperature!==0||model.maxTokens!==512){
    close();throw new Error('Unexpected local model or decoding mode.');
  }
  const generate=async({messages,tools})=>{
    processMLX.stdin.write(JSON.stringify({messages,tools})+'\n');
    return next();
  };
  return {model,generate,close};
}
