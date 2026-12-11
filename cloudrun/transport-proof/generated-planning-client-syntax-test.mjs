import fs from 'node:fs';
import vm from 'node:vm';
import {multiScopePlanningParity20} from './multi-scope-planning-parity-20.mjs';
import {classifyPlanningSaveResponse20,handlePlanningSaveResponse20} from './planning-save-response-20.js';

const source=fs.readFileSync(new URL('./server-r5.js',import.meta.url),'utf8');
const start=source.indexOf('function planningHtml(auditId,identity){');
const end=source.indexOf('\nasync function handlePlanning(req,res,u)',start);
if(start<0||end<0)throw new Error('planningHtml function not found');

const fnSource=source.slice(start,end);
const sandbox={process:{env:{AMS_RUNTIME_ENV:'DEV',AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED:'true'}},clean:v=>String(v==null?'':v).trim(),multiScopePlanningParity20,classifyPlanningSaveResponse20,handlePlanningSaveResponse20};
vm.createContext(sandbox);
vm.runInContext(fnSource,sandbox,{filename:'planningHtml-extracted.js'});
const html=sandbox.planningHtml('AUD_TEST',{role:'Manager',email:'planning@agriqa.es'});
const match=html.match(/<script>([\s\S]*)<\/script><\/body><\/html>$/);
if(!match)throw new Error('generated planning client script not found');
new vm.Script(match[1],{filename:'generated-planning-client.js'});
console.log('generated-planning-client-syntax-test passed');
