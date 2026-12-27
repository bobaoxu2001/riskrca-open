import {readFile} from 'node:fs/promises';
import {summarize} from '../study/summary.mjs';
const files=process.argv.slice(2);
if(!files.length)throw Error('Pass the result files for one cohort only.');
const raw=await Promise.all(files.map(async path=>{
 const bytes=await readFile(path);
 if(bytes.length>3072)throw Error('Unexpected file size.');
 return JSON.parse(bytes.toString('utf8'));
}));
console.log(JSON.stringify(summarize(raw),null,2));
