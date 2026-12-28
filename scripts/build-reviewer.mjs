// Build only the caller, its local assets and the unmodified browser runtime.
import { cp, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
if (!process.argv[2]) throw new Error('Provide a separate output directory.');
const out=resolve(process.argv[2]);
if(out.startsWith(root) || root.startsWith(out+'/')) throw new Error('Stage the reviewer outside the source tree.');
await mkdir(out,{recursive:true});
const files=['field','records','request','index.html','review.css','review.mjs','lens.svg','peer.mjs','verify.mjs','claim.mjs','local.mjs',
  'claim.schema.json','claim.v1.schema.json','legacy-example.json','example.json','wrong-example.json',
  'wrong-target.json','INSTALL.md','CLAIMS.md','METHOD.md','PROTOCOL.md','vercel.json'];
const shared=['runtime','fonts','NOTICE','LICENSE'];
const allowed=new Set([...files,...shared,'exchange','.gitignore','.vercel']);
if((await readdir(out)).some(name=>!allowed.has(name))) throw new Error('Choose an empty output directory or a prior reviewer build.');
for (const name of [...files,...shared]){
  const from=resolve(root,files.includes(name)?'reviewer':'.',name);
  await cp(from,resolve(out,name),{recursive:true,filter:file=>!file.endsWith('/.DS_Store')});
}
// Only the public receipt link format is shared. No investigation or publisher code.
await mkdir(resolve(out,'exchange'),{recursive:true});
await cp(resolve(root,'exchange/receipt.mjs'),resolve(out,'exchange/receipt.mjs'));
console.log('Built Second Look in '+out);
await cp(resolve(root,'runtime'),resolve(out,'records/runtime'),{recursive:true,filter:file=>!file.endsWith('/.DS_Store')});
