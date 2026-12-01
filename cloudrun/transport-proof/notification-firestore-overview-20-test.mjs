import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createNotificationFirestoreOverview20} from './notification-firestore-overview-20.mjs';
import {notificationOwnerEnabled20,NOTIFICATION_CONTRACT_20} from './notification-firestore-runtime-20.js';
import {notificationOverview} from './notification-overview-20.mjs';

const project='audit-management-system-dev',readTime='2026-12-01T15:00:00.123456Z';
const resource='projects/'+project+'/databases/(default)/documents';
const collection=resource+'/ams_planning_20_dev_notifications/';
const policy={contract:NOTIFICATION_CONTRACT_20,version:1,environment:'DEV',mode:'TEST_TO_SELF',
 sendNotifications:true,testRecipient:'hidden-test@example.test',fromEmail:'hidden-from@example.test',
 replyTo:'hidden-reply@example.test',fromName:'Hidden Sender',rendererRules:{},scopeColors:{},
 timeZone:'Europe/Amsterdam',managerUid:'hidden-manager-uid',eventConfigs:{
  AUDIT_PLANNED_BY_MANAGER:{active:true,sendEmail:true,logOnly:false,consolidate:false,bufferMinutes:0,
   fromEmail:'hidden-from@example.test',fromName:'Hidden Sender',replyTo:'hidden-reply@example.test',
   templateFamily:'RICH_OPERATIONAL',templateKeyDefault:'AUDIT_PLANNED_BY_MANAGER'}}};
const receipt={provider:'RESEND',id:'11111111-2222-4333-8444-555555555555',statusCode:202};
function encode(value){
 if(typeof value==='string')return {stringValue:value};
 if(typeof value==='number')return {integerValue:String(value)};
 if(typeof value==='boolean')return {booleanValue:value};
 return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
}
const make=(i,state='QUEUED',extra={})=>({id:(extra.kind==='DIGEST'?'digest-':'')+i.toString(16).padStart(64,'0'),contract:NOTIFICATION_CONTRACT_20,
 kind:'EVENT',...(extra.kind==='DIGEST'?{dueAt:1796130060000+i}:{event:'AUDIT_PLANNED_BY_MANAGER'}),state,policyVersion:1,deliveryMode:'TEST_TO_SELF',createdAt:1796130000000+i,
 ...(state==='SENT'?{receipt,finishedAt:1796130100000+i,deliveryMode:'TEST_TO_SELF'}:{}),...extra});
const at=(object,path)=>path.split('.').reduce((value,key)=>value?.[key],object);
function masked(object,paths){
 const result={};
 for(const path of paths){
  const keys=path.split('.'),value=at(object,path);
  if(value===undefined)continue;
  let node=result;
  for(const key of keys.slice(0,-1))node=node[key]??={};
  node[keys.at(-1)]=value;
 }
 return result;
}
function matches(record,where){
 if(!where)return true;
 if(where.compositeFilter)return where.compositeFilter.filters.every(f=>matches(record,f));
 const f=where.fieldFilter,value=at({payload:record},f.field.fieldPath);
 const expected=f.value.stringValue??Number(f.value.integerValue);
 return f.op==='EQUAL'?value===expected:typeof value==='number'&&value>expected;
}
function fixture(records=[],override=()=>undefined){
 const calls=[];
 const fetchImpl=async(url,options)=>{
  assert.ok(String(url).startsWith('https://firestore.googleapis.com/'),'zero Sheets/GAS/provider I/O');
  assert.equal(options.method,'POST');assert.equal(options.cache,'no-store');
  const body=JSON.parse(options.body),suffix=String(url).split('/documents')[1];calls.push({suffix,body});
  const replacement=override({suffix,body,records,calls});
  if(replacement!==undefined)return replacement;
  const response=data=>({ok:true,json:async()=>data});
  if(suffix===':runAggregationQuery'){
   const q=body.structuredAggregationQuery.structuredQuery;
   assert.deepEqual(q.from,[{collectionId:'ams_planning_20_dev_notifications'}]);
   assert.equal(q.limit,undefined,'counts are true aggregates, not capped scans');
   return response([{readTime,result:{aggregateFields:{count:{integerValue:String(records.filter(r=>matches(r,q.where)).length)}}}}]);
  }
  assert.equal(body.readTime,readTime,'every projection/policy read shares the aggregate snapshot');
  if(suffix===':batchGet'){
   assert.deepEqual(body.documents,[resource+'/ams_planning_20_dev_notification_policy/active']);
   assert.ok(Array.isArray(body.mask?.fieldPaths),'policy reads require an explicit fieldmask');
   const selected=masked({payload:policy},body.mask.fieldPaths);
   return response([{readTime,found:{name:body.documents[0],fields:{payload:encode(selected.payload)}}}]);
  }
  assert.equal(suffix,':runQuery');
  const q=body.structuredQuery;
  assert.ok(q.limit<=51);
  assert.deepEqual(q.orderBy,[{field:{fieldPath:'payload.createdAt'},direction:'DESCENDING'},{field:{fieldPath:'__name__'},direction:'DESCENDING'}]);
  for(const f of q.select.fields)
   assert.ok(!/^payload\.(?:payload|envelope|row|originalRecipient|auditorUid|reason)(?:\.|$)/.test(f.fieldPath),'only redacted scalar projection is fetched');
  let ordered=[...records].sort((a,b)=>b.createdAt-a.createdAt||b.id.localeCompare(a.id));
  if(q.startAt){
   assert.equal(q.startAt.before,false);
   const [time,name]=q.startAt.values;
   ordered=ordered.filter(r=>r.createdAt<Number(time.integerValue)||
    r.createdAt===Number(time.integerValue)&&collection+r.id<name.referenceValue);
  }
  const docs=ordered.slice(0,q.limit).map(record=>{
   const selected={};
   for(const {fieldPath} of q.select.fields){
    const path=fieldPath.split('.').slice(1),value=at(record,path.join('.'));
    if(value===undefined)continue;
    let node=selected;
    for(const segment of path.slice(0,-1))node=node[segment]??={};
    node[path.at(-1)]=value;
   }
   return {readTime,document:{name:collection+record.id,createTime:readTime,updateTime:readTime,fields:{payload:encode(selected)}}};
  });
  return response(docs.length?docs:[{readTime}]);
 };
 return {calls,read:createNotificationFirestoreOverview20({projectId:project,getToken:async()=>'fake-token',fetchImpl})};
}
const records=[make(1,'RECORDED'),make(2,'SENT'),make(3,'FAILED'),make(4,'UNCERTAIN'),make(5,'BUFFERED'),
 make(6,'SUPPRESSED'),make(7,'DISPATCHING'),make(8,'CLAIMED'),make(9),make(10,'SENT',{kind:'DIGEST'})];
{
 const f=fixture(records),first=await f.read({limit:3});
 assert.equal(first.authority,'FIRESTORE');assert.equal(first.readOnly,true);assert.equal(first.complete,true);
 assert.match(first.scope,/new committed intents only; legacy historical recovery not included/);
 assert.deepEqual(first.queue.kindCounts,{EVENT:9,DIGEST:1});
 assert.equal(first.historicalRecovery.failedCount,null);assert.equal(first.historicalRecovery.included,false);
 assert.equal(first.mutations.enabled,false);
 assert.deepEqual(first.queue.statusCounts,{QUEUED:1,CLAIMED:1,DISPATCHING:1,RECORDED:1,SUPPRESSED:1,BUFFERED:1,SENT:2,FAILED:1,UNCERTAIN:1,SUPERSEDED:0});
 assert.deepEqual(first.queue.recentEntries.map(e=>e.id),records.slice(-3).reverse().map(e=>e.id));
 assert.deepEqual(first.queue.recentEntries[0].receipt,{confirmed:true,provider:'RESEND',statusCode:202,deliveryMode:'TEST_TO_SELF'});
 const second=await f.read({limit:3,pageToken:first.queue.nextPageToken});
 assert.deepEqual(second.queue.recentEntries.map(e=>e.id),records.slice(4,7).reverse().map(e=>e.id));
 let token=second.queue.nextPageToken;const seen=[...first.queue.recentEntries,...second.queue.recentEntries];
 while(token){const next=await f.read({limit:3,pageToken:token});seen.push(...next.queue.recentEntries);token=next.queue.nextPageToken}
 assert.equal(new Set(seen.map(e=>e.id)).size,records.length);
 const text=JSON.stringify(first);
 for(const secret of ['hidden-test','hidden-from','hidden-reply','Hidden Sender','hidden-manager-uid','eventConfigs',receipt.id,'html','envelope','originalRecipient'])
  assert.equal(text.includes(secret),false,'no contact/body/provider ID leakage: '+secret);
 assert.ok(f.calls.every(c=>c.suffix===':runAggregationQuery'||c.body.readTime===readTime));
 const partial=fixture(records,({suffix})=>suffix===':runQuery'?{ok:true,json:async()=>[{readTime}]}:undefined);
 await assert.rejects(()=>partial.read({limit:3,pageToken:first.queue.nextPageToken}),/INCOMPLETE/,'partial continuation cannot masquerade as an empty last page');
}
{
 const empty=await fixture().read();
 assert.equal(empty.queue.total,0);assert.deepEqual(empty.queue.recentEntries,[]);
 assert.equal(empty.queue.statusCounts.FAILED,0);
 assert.equal(empty.historicalRecovery.failedCount,null,'zero NEW failures never claims historical recovery');
 const same=records.map(record=>({...record,createdAt:1796130000000}));
 const f=fixture(same),one=await f.read({limit:2}),two=await f.read({limit:2,pageToken:one.queue.nextPageToken});
 assert.equal(two.queue.recentEntries[0].id,same[7].id,'ID tie-break cursor is exclusive');
}
for(const options of [{limit:0},{limit:51},{limit:1.5},{pageToken:'bad!'},{pageToken:'a'.repeat(2049)},
 {pageToken:Buffer.from(JSON.stringify({id:'invalid',createdAt:1,readTime})).toString('base64url')}]){
 const f=fixture(records);await assert.rejects(()=>f.read(options),/PAGE_INVALID/);assert.equal(f.calls.length,0);
}
{
 const f=fixture(records),result=await f.read({limit:50});
 assert.equal(result.queue.recentEntries.length,10);
 assert.equal(f.calls.find(c=>c.suffix===':runQuery').body.structuredQuery.limit,51);
 const noTimestamp=make(1);delete noTimestamp.createdAt;
 const missing=fixture([noTimestamp]),incomplete=await missing.read();
 assert.equal(incomplete.complete,false);assert.equal(incomplete.error,'NOTIFICATION_RECENT_TIMESTAMP_INCOMPLETE');
 assert.equal(incomplete.queue.total,1);assert.equal(incomplete.queue.recentEntries,null);
 assert.ok(!missing.calls.some(c=>c.suffix===':runQuery'),'no invented historical timestamps');
 const many=fixture(Array.from({length:63},(_,i)=>make(i+1)));
 const bounded=await many.read({limit:50});
 assert.equal(bounded.queue.total,63);assert.equal(bounded.queue.recentEntries.length,50);
 const tail=await many.read({limit:50,pageToken:bounded.queue.nextPageToken});
 assert.equal(tail.queue.recentEntries.length,13);assert.equal(tail.queue.nextPageToken,null);
}
for(const bad of [
 make(1,'UNRECOGNIZED'),make(1,'QUEUED',{contract:'WRONG'}),make(1,'QUEUED',{kind:'UNKNOWN'}),
 make(1,'SENT',{receipt:{provider:'RESEND',statusCode:202}}),
 make(1,'SENT',{receipt:{...receipt,statusCode:409}}),
 make(1,'SENT',{deliveryMode:'LIVE'}),make(1,'SENT',{finishedAt:1}),
 make(1,'QUEUED',{deliveryMode:'LIVE'}),make(1,'QUEUED',{kind:'DIGEST',dueAt:1}),
 make(1,'QUEUED',{event:'contact@example.test'}),make(1,'RECORDED',{kind:'DIGEST'}),
 make(1,'SUPERSEDED'),make(1,'SUPERSEDED',{event:'CB_EXTENSION_APPLIED',receipt}),
 make(1,'QUEUED',{createdAt:Number.MAX_SAFE_INTEGER})
]){
 await assert.rejects(()=>fixture([bad]).read(),/INCOMPLETE/);
}
for(const failure of ['aggregate-missing','aggregate-bad-count','aggregate-time','policy-missing','policy-malformed','policy-event-configs-missing','projection-empty','projection-missing','projection-over-limit','projection-error','http']){
 const f=fixture(records,({suffix,body})=>{
  const ok=data=>({ok:true,json:async()=>data});
  if(failure==='http')return {ok:false,status:403,json:async()=>({private:'hidden'})};
  if(suffix===':runAggregationQuery'){
   if(failure==='aggregate-missing')return ok([]);
   if(failure==='aggregate-bad-count')return ok([{readTime,result:{aggregateFields:{count:{integerValue:'NaN'}}}}]);
   if(failure==='aggregate-time'&&body.readTime)return ok([{readTime:'2026-12-01T14:00:00Z',result:{aggregateFields:{count:{integerValue:'0'}}}}]);
  }
  if(suffix===':batchGet'){
   if(failure==='policy-missing')return ok([{readTime,missing:body.documents[0]}]);
   if(failure==='policy-malformed'||failure==='policy-event-configs-missing'){
    const invalid={...policy,...(failure==='policy-malformed'?{version:0}:{})};
    if(failure==='policy-event-configs-missing')delete invalid.eventConfigs;
    const selected=masked({payload:invalid},body.mask.fieldPaths);
    return ok([{readTime,found:{name:body.documents[0],fields:{payload:encode(selected.payload)}}}]);
   }
  }
  if(suffix===':runQuery'){
   if(failure==='projection-empty')return ok([]);
   if(failure==='projection-missing')return ok([{readTime}]);
   if(failure==='projection-error')return ok([{readTime,error:{message:'hidden'}}]);
   if(failure==='projection-over-limit')return ok(Array.from({length:52},()=>({readTime})));
  }
 });
 await assert.rejects(()=>f.read(),/INCOMPLETE|POLICY_REQUIRED|FIRESTORE_HTTP_403/,failure);
}

// Execute the actual manager function and route guard, not a parallel test-only router.
const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
const functionStart=server.indexOf('async function notificationsManagerOverview(req,res){');
const functionEnd=server.indexOf('\nasync function notificationGasCall',functionStart);
const routeStart=server.indexOf("  if(notificationFirestoreEnabled&&u.pathname.startsWith('/api/v1/notifications-manager-20/')");
const routeEnd=server.indexOf("  if(req.method==='GET'&&u.pathname==='/notifications-manager-20')",routeStart);
assert.ok(functionStart>0&&functionEnd>functionStart&&routeStart>0&&routeEnd>routeStart);
function response(){
 return {status:0,body:'',writeHead(status,headers){this.status=status;this.headers=headers},end(value=''){this.body=value}};
}
function route({enabled=true,actor={role:'manager'},read=fixture(records).read}={}){
 let legacyCalls=0,canonicalCalls=0;
 const context={
  URL,console:{error(){}},notificationFirestoreEnabled:enabled,notificationFirestoreOverviewReader:null,
  session:async()=>actor,project,getToken:async()=>{legacyCalls++;return 'fake'},
  createNotificationFirestoreOverview20:()=>async options=>{canonicalCalls++;return read(options)},
  runtime:{isDev:true,mode:'DEV'},spreadsheet:'fake',
  fetch:async()=>{legacyCalls++;return {ok:true,json:async()=>({values:[['KEY','DEV']]})}},
  readNotificationQueueForOverview:async()=>{legacyCalls++;return [['TimestampCreated','Status','Type','LastError'],['now','FAILED','LEGACY','']]},
  notificationOverview,
  buildCbNotificationOverview20:()=>({legacy:true})
 };
 // The legacy branch requires the existing template header even when no templates are configured.
 context.fetch=async url=>{
  legacyCalls++;
  return {ok:true,json:async()=>({values:String(url).includes('Notification_Templates')?
   [['TEMPLATE_KEY','SUBJECT_TEMPLATE','TEXT_BODY','ACTIVE']]:String(url).includes('Notification_Config')?
   [['EVENT_KEY','ACTIVE','SEND_EMAIL']]:[['KEY','DEV']]})};
 };
 vm.createContext(context);
 vm.runInContext(server.slice(functionStart,functionEnd)+
  '\nasync function dispatch(req,res){const u=new URL(req.url,"http://localhost");'+server.slice(routeStart,routeEnd)+
  '\nres.writeHead(404);res.end();}',context);
 return {async request(url='/api/v1/notifications-manager-20/overview',method='GET'){
  const res=response();await context.dispatch({url,method},res);return res;
 },calls:()=>({legacyCalls,canonicalCalls})};
}
for(const actor of [null,{role:'auditor'}]){
 const f=route({actor}),res=await f.request();
 assert.equal(res.status,actor?403:401);assert.deepEqual(f.calls(),{legacyCalls:0,canonicalCalls:0});
 const blocked=await f.request('/api/v1/notifications-manager-20/reset','POST');
 assert.equal(blocked.status,actor?403:401);assert.deepEqual(f.calls(),{legacyCalls:0,canonicalCalls:0});
}
for(const owner of [undefined,'','SHEETS']){
 const enabled=notificationOwnerEnabled20({AMS_DEV_NOTIFICATION_WRITE_AUTHORITY_20:owner},{});
 const f=route({enabled}),res=await f.request();
 assert.equal(res.status,200);assert.equal(JSON.parse(res.body).queue.statusCounts.FAILED,1);
 assert.ok(f.calls().legacyCalls>0,'flag-off actually delegates to the legacy Sheets function');
 assert.equal(f.calls().canonicalCalls,0);
}
{
 const f=route(),res=await f.request();
 assert.equal(res.status,200);assert.equal(JSON.parse(res.body).queue.total,10);
 assert.deepEqual(f.calls(),{legacyCalls:0,canonicalCalls:1});
 for(const path of ['rules','events','dev-mode','preview','send-test','digest-buffer','cb-settings','retry','reset','config','overview']){
  const blocked=await f.request('/api/v1/notifications-manager-20/'+path,'POST');
  assert.equal(blocked.status,409);
  assert.equal(JSON.parse(blocked.body).error,'NOTIFICATION_FIRESTORE_MANAGER_CONFIGURATION_NOT_MIGRATED');
 }
 assert.equal(f.calls().legacyCalls,0);
 for(const query of ['limit=51','limit=0','limit=1&limit=2','pageToken=a&pageToken=b']){
  const invalid=await f.request('/api/v1/notifications-manager-20/overview?'+query);
  assert.equal(invalid.status,400);
 }
 const broken=route({read:async()=>{throw Error('private actor@example.test')}});
 const fail=await broken.request();assert.equal(fail.status,503);
 const data=JSON.parse(fail.body);assert.equal(data.success,false);assert.equal(data.complete,false);
 assert.equal(data.queue,undefined);assert.ok(!fail.body.includes('actor@'));
 const forbidden=await route({read:async()=>{throw Error('NOTIFICATION_OVERVIEW_FIRESTORE_HTTP_403')}}).request();
 assert.equal(JSON.parse(forbidden.body).diagnostic,'NOTIFICATION_OVERVIEW_FIRESTORE_HTTP_403');
 const old=make(1);delete old.createdAt;
 const incomplete=await route({read:fixture([old]).read}).request();
 assert.equal(incomplete.status,409);assert.equal(JSON.parse(incomplete.body).success,false);
}

const html=readFileSync(new URL('./notification-manager-20.html',import.meta.url),'utf8');
class Element{
 constructor(tag='div',text=''){this.tag=tag;this.textContent=text;this.children=[];this.handlers={};this.hiddenClasses=new Set();this.disabled=false;
  this.classList={add:x=>this.hiddenClasses.add(x),remove:x=>this.hiddenClasses.delete(x),toggle:(x,yes)=>yes?this.hiddenClasses.add(x):this.hiddenClasses.delete(x)}}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node)}}
 prepend(...nodes){for(const node of [...nodes].reverse()){node.parent=this;this.children.unshift(node)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this)}
 setAttribute(){}
 addEventListener(name,fn){this.handlers[name]=fn}
 querySelectorAll(query){assert.equal(query,'.cards');return this.children.filter(x=>x.className==='cards')}
}
async function browser(data,status=200){
 const elements=new Map(),tabs=Array.from({length:7},()=>new Element('button'));
 const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
 const document={getElementById:$,createElement:tag=>new Element(tag),querySelectorAll:query=>{assert.equal(query,'[data-tab]');return tabs}};
 const calls=[];
 vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1],{document,URL,Date,console,
  fetch:async url=>{calls.push(url);return {ok:status===200,status,json:async()=>data}}});
 await new Promise(resolve=>setImmediate(resolve));
 return {$,tabs,calls};
}
{
 const data={success:true,...await fixture(records).read({limit:3})},b=await browser(data);
 const notice=b.$('authorityScope').textContent;
 assert.match(notice,/Authority: Firestore/);assert.match(notice,/new committed intents only; legacy historical recovery not included/);
 assert.match(notice,/unknown \/ still open/);assert.match(notice,/TEST_TO_SELF, not delivery to original recipients/);
 assert.equal(b.tabs.every(tab=>tab.hiddenClasses.has('hidden')),true,'no legacy configuration controls exposed');
 assert.equal(b.$('canonicalRows').children.length,3);assert.equal(b.$('nextCanonicalPage').disabled,false);
 assert.match(b.$('canonicalRows').children[0].children.at(-1).textContent,/DEV test receipt/);
 b.$('nextCanonicalPage').handlers.click();await new Promise(resolve=>setImmediate(resolve));
 assert.ok(b.calls[1].includes('?pageToken='));
}
{
 const old=make(1);delete old.createdAt;
 const data={success:false,...await fixture([old]).read()},b=await browser(data,409);
 assert.match(b.$('canonicalCoverage').textContent,/Incomplete/);
 assert.match(b.$('status').textContent,/failed \/ incomplete/);
 assert.equal(b.$('canonicalRows').children.length,0);assert.equal(b.$('nextCanonicalPage').disabled,true);
 data.readOnly=false;
 await b.$('refresh').handlers.click();
 assert.equal(b.$('canonicalRecords').hiddenClasses.has('hidden'),true,'a later failed refresh cannot keep stale incomplete counts on screen');
}
{
 const cb=[make(1,'SUPERSEDED',{event:'CB_EXTENSION_APPLIED'}),make(2,'SUPERSEDED',{kind:'DIGEST'})];
 const data={success:true,...await fixture(cb).read()},b=await browser(data);
 assert.equal(data.queue.statusCounts.SUPERSEDED,2);
 assert.ok(cb.every(record=>record.auditorUid===undefined),'Canonical CB events do not need an invented auditor');
 assert.match(b.$('canonicalCoverage').textContent,/SUPERSEDED means replaced before dispatch, not sent or awaiting retry/);
 assert.ok(b.$('canonicalRows').children.every(row=>row.children.at(-1).textContent==='Not sent (superseded)'));
 assert.equal(data.historicalRecovery.included,false);
}
assert.ok(readFileSync(new URL('./Dockerfile',import.meta.url),'utf8').includes('COPY notification-firestore-overview-20.mjs ./'));
console.log('Firestore notification overview: aggregate snapshot, redacted bounded paging, malformed/partial failures, real manager route/auth/legacy delegation, mutation fences and actual UI passed');
