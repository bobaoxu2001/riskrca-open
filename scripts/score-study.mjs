import {readFile} from 'node:fs/promises';
import {score} from '../study/tasks.mjs';
const filename=process.argv[2];
if(!filename)throw new Error('Pass a single exported result JSON file.');
const result=JSON.parse(await readFile(filename,'utf8'));
console.log(JSON.stringify(score(result),null,2));
