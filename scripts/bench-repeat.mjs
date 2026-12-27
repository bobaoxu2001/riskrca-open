// Stage the original inputs next to the unmodified runner without overwriting a
// working checkout. --check verifies the stage and does not start an MLX model.
import {cpSync,mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const [arg]=process.argv.slice(2);
if(!arg||arg.startsWith('--')&&arg!=='--check')throw new Error('Pass --check or the local MLX model directory.');
const stage=mkdtempSync(join(tmpdir(),'decision-lab-'));
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
try {
  for(const dir of ['scripts','bench'])mkdirSync(join(stage,dir));
  for(const file of ['runtime','bench/cards.mjs','bench/freeze.json','bench/probe.mjs','scripts/bench-run.mjs','scripts/model-worker.py']){
    cpSync(join(root,file),join(stage,file),{recursive:true});
  }
  for(const file of ['evidence.mjs','public-data.mjs'])cpSync(join(root,'docs/recorded-v4',file),join(stage,file));
  const lock=join(stage,'bench/freeze.json');
  if(digest(lock)!=='4fa27c35dc3b82114c8e61a1c08e92d83aa21ce1db94c48daa2aa46a5e04e490')throw new Error('Unexpected design.');
  for(const [name,sha] of Object.entries(JSON.parse(readFileSync(lock)).design.sha256)) {
    if(digest(join(stage,name))!==sha)throw new Error('Staged source mismatch: '+name);
  }
  if(arg==='--check')console.log('Frozen source snapshot verified.');
  else {
    const run=spawnSync(process.execPath,[join(stage,'scripts/bench-run.mjs'),resolve(arg)],{stdio:'inherit'});
    if(run.error)throw run.error;
    process.exitCode=run.status??1;
  }
} finally {rmSync(stage,{recursive:true,force:true});}
