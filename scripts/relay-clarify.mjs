// Separate walkthrough only. The original ASK is kept in the main log.
import {readFileSync} from 'node:fs';
import {startMLX} from './mission-mlx.mjs';
import {plan} from '../relay/planning.mjs';
globalThis.fetch=()=>{throw new Error('Network disabled.');};
const id=1,note='Please refresh the ticket totals only.';
const read=name=>JSON.parse(readFileSync(new URL('../relay/records/'+name+'.json',import.meta.url)))[id];
const worker=await startMLX(process.argv[2]);
try{
  const model=await plan({arm:'model',note,read,generate:worker.generate});
  console.log(JSON.stringify({id,note,model},null,2));
}finally{worker.close();}
