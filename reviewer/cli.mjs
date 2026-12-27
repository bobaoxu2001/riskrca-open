#!/usr/bin/env node
// Read one bounded packet. Default diagnostics contain no paths or group labels.
import {closeSync, openSync, readSync} from 'node:fs';
import {isatty} from 'node:tty';
import {LIMIT,parseClaim,verifyClaim} from './claim.mjs';

const usage = `second-look [--require-v2] [--correct] [FILE|-]
Check one UTF-8 claim, up to 32 KiB. Omit FILE to read standard input.
--require-v2  Reject legacy claims without assignments.
--correct     Print a verified replacement packet including the original counts
              and labels to stdout. Do not redirect over your input file.
Default output is a compact JSON report. No files are changed.
Exit 0 for a match or verified replacement, 1 for mismatch, 2 for input errors.
Source completeness and identity are always unverified. No policy changes.`;

function readText(path){
  const fd=path==='-'?0:openSync(path,'r');
  try {
    const data=Buffer.alloc(LIMIT+1);
    let offset=0;
    while(offset<data.length){
      const n=readSync(fd,data,offset,data.length-offset,null);
      if(!n) break;
      offset+=n;
    }
    if(offset>LIMIT)throw new RangeError();
    return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data.subarray(0,offset));
  }finally{if(fd!==0)closeSync(fd);}
}

function run(args){
  if(args.length===1&&['-h','--help'].includes(args[0])){console.log(usage); return 0;}
  const flags=new Set();
  let path;
  for(const token of args){
    if(['--require-v2','--correct'].includes(token)&&!flags.has(token)) flags.add(token);
    else if(!path&&token&&(token==='-'||!token.startsWith('-'))) path=token;
    else throw new Error(usage);
  }
  if((!path||path==='-')&&isatty(0)) throw new Error(usage);
  const options={requireV2:flags.has('--require-v2')};
  let text;
  try { text=readText(path||'-'); }
  catch { throw new Error('Read one UTF-8 file or stream up to 32 KiB.'); }
  const packet=parseClaim(text,options);
  const report=verifyClaim(packet,options);
  if(!report.valid)throw new Error(report.error);
  if(flags.has('--correct')){
    const replacement={...packet,claim:report.correction};
    if(!verifyClaim(replacement,options).ok)throw new Error('Correction did not verify.');
    console.log(JSON.stringify(replacement,null,2));
    return 0;
  }
  const {version,ok,source,arithmeticOK,decisionOK,assignmentOK,checks,correction}=report;
  console.log(JSON.stringify({version,ok,source,arithmeticOK,decisionOK,assignmentOK,
    ...(version===1?{limitation:'V1 has no assignment to verify.'}:{}),
    failed:checks.filter(c=>!c.pass).map(c=>c.id),expected:correction,production_action_authorized:false}));
  return ok?0:1;
}
try { process.exitCode=run(process.argv.slice(2)); }
catch(error){console.error(error.message);process.exitCode=2;}
