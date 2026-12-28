import {cp,mkdir,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
if(!process.argv[2])throw Error('Provide a standalone publisher output directory.');
const out=resolve(process.argv[2]);
if(out.startsWith(root)||root.startsWith(out+'/'))throw Error('Use a separate build folder.');
const files=['field','records','index.html','site-actions.js','page.mjs','dispatch.hocon','agent-manifest.json','dispatch.network.json',
  'agent-mcp.json','links.json','bridge','.well-known','vercel.json','page.css'];
const shared=['mark.svg','runtime','fonts','LICENSE','NOTICE'];
const allowed=new Set([...files,...shared,'.vercel','.gitignore']);
await mkdir(out,{recursive:true});
if((await readdir(out)).some(s=>!allowed.has(s)))throw Error('Choose a clean output directory.');
for(const f of [...files,...shared])await cp(resolve(root,files.includes(f)?'publisher':'.',f),resolve(out,f),{recursive:true,filter:path=>!path.endsWith('.DS_Store')});
console.log('Built the reference publisher at '+out);
await cp(resolve(root,'runtime'),resolve(out,'records/runtime'),{recursive:true,filter:file=>!file.endsWith('/.DS_Store')});
