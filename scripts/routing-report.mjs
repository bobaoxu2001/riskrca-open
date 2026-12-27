import {readFileSync} from 'node:fs';
import {routingReport} from '../trial/report.mjs';
const files=process.argv.slice(2);
if(!files.length){
 console.error('Select the complete, consenting participant files. No results generated.');
 process.exitCode=1;
}else{
 try{
   const records=files.map(file=>{
     const raw=readFileSync(file);
     if(raw.length>2400)throw Error();
     return JSON.parse(raw.toString('utf8'));
   });
   console.log(routingReport(records));
 }catch{
   console.error('Check for missing, invalid or duplicate records. No results generated.');
   process.exitCode=1;
 }
}
