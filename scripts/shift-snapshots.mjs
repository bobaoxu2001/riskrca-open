// Materialize only the data each public action needs. No model answers or labels.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),cases=JSON.parse(await readFile(new URL('relay/cases.json',root)));
for(const {id,cache,versions,latest} of cases){
 for(const field of ['counts','periods','policy','review']){
   const role=['counts','periods'].includes(field)?'publisher':'reviewer';
   const dir=new URL(role+'/records/files/',root);
   const doc={id,field,series:'support-shift-8',version:field==='review'?versions:versions[field],
     value:field==='review'?{late:cache.late,...latest}:latest[field]};
   const file=new URL(id+'-'+field+'.json',dir);
   if(process.argv.includes('--write')){
     await mkdir(dir,{recursive:true});await writeFile(file,JSON.stringify(doc)+'\n');
   }
   assert.deepEqual(JSON.parse(await readFile(file)),doc);
 }
}
console.log('Versioned handover records checked for '+cases.length+' public samples.');
