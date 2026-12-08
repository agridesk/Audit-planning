import assert from 'node:assert/strict';
import {createPlanningSchedulerOidcVerifier} from './planning-scheduler-oidc-20.mjs';

const serviceEmail='planning-outbox@example.iam.gserviceaccount.com';
const audience='https://ams-fase12-dev.example.run.app';
const now=Date.now();
const valid={aud:audience,email:serviceEmail,email_verified:'true',iss:'https://accounts.google.com',
 exp:String(Math.floor(now/1000)+60),sub:'123456789'};
const verifier=createPlanningSchedulerOidcVerifier({serviceEmail,audience,now:()=>now,
 fetchImpl:async url=>({ok:url.includes('tokeninfo'),json:async()=>valid})});
assert.equal(await verifier.verify('Bearer authorized-token'),true);
assert.equal(await verifier.verify(''),false);

for(const claims of [
 {...valid,email:'other@example.iam.gserviceaccount.com'},
 {...valid,aud:'https://wrong.example'},
 {...valid,email_verified:'false'},
 {...valid,iss:'https://attacker.example'},
 {...valid,exp:String(Math.floor(now/1000)-1)},
 {...valid,sub:''}
]){
 const isolated=createPlanningSchedulerOidcVerifier({serviceEmail,audience,now:()=>now,
  fetchImpl:async()=>({ok:true,json:async()=>claims})});
 assert.equal(await isolated.verify('Bearer token'),false);
}
assert.throws(()=>createPlanningSchedulerOidcVerifier({serviceEmail,audience:'http://not-tls'}),/PLANNING_SCHEDULER_CONFIG/);
console.log('Planning scheduler OIDC identity verification: PASS');
