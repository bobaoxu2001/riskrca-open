import {readFileSync} from 'node:fs';
import {summarize} from '../trial/design.mjs';
const records=process.argv.slice(2).map(file=>{
 const b=readFileSync(file);
 if(b.length>2400)throw Error('Unexpected result file size');
 return JSON.parse(b.toString('utf8'));
});
console.log(JSON.stringify(summarize(records),null,2));
