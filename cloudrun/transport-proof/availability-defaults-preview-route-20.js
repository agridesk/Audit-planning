/** DEV-only read-only migration diagnostics. Current sources have no complete
 * cross-writer fence/version contract; never infer one from flags or read hashes. */
import {planAvailabilityDefaultsMigration20} from './availability-defaults-migration-preview-20.js';
import {prepareAvailabilityDefaultsCapture20} from './availability-defaults-capture-20.js';

const names=['availability','roster','planning','targets'];
const maxItems={availability:1999,roster:499,planning:2000,targets:2000};
const jsonHeaders={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
function send(res,status,body){res.writeHead(status,jsonHeaders);res.end(JSON.stringify(body));}

export function createAvailabilityDefaultsPreviewRoute20({isDev,projectId,env={},resolveIdentity,readAvailability,readRoster,readSheets,readFirestoreSnapshot,now=()=>new Date()}={}){
 const enabled=isDev===true&&projectId==='audit-management-system-dev'&&env.K_SERVICE==='ams-fase12-dev'&&
  env.AMS_DEV_AVAILABILITY_MIGRATION_PREVIEW_ENABLED==='true';
 const readers={availability:readAvailability,roster:readRoster};
 if(enabled&&(typeof resolveIdentity!=='function'||typeof now!=='function'||typeof readFirestoreSnapshot!=='function'||
    (typeof readSheets!=='function'&&(typeof readAvailability!=='function'||typeof readRoster!=='function'))))
  throw Error('AVAILABILITY_PREVIEW_CONFIGURATION_INVALID');
 return async function(req,res){
  if(!enabled){send(res,404,{error:'AVAILABILITY_PREVIEW_DISABLED'});return;}
  if(req.method!=='GET'){send(res,405,{error:'METHOD_NOT_ALLOWED'});return;}
  if(new URL(req.url||'/','http://localhost').search){send(res,400,{error:'AVAILABILITY_PREVIEW_PARAMETERS_NOT_ALLOWED'});return;}
  const actor=await resolveIdentity(req);
  if(!actor||actor.role!=='manager'||!actor.auditorId){send(res,actor?403:401,{error:'MANAGER_SESSION_REQUIRED'});return;}
  const sheets=typeof readSheets==='function'?Promise.resolve().then(()=>readSheets()):null;
  const firestore=Promise.resolve().then(()=>readFirestoreSnapshot());
  const captures=await Promise.all(names.map(async name=>{
   try{
    const isFirestore=name==='planning'||name==='targets';
    const snapshot=isFirestore?await firestore:null;
    const source=isFirestore?snapshot?.[name]:sheets?(await sheets)?.[name]:await readers[name]();
    const keys=['items','captureId','complete','stale','versionBefore','versionAfter','rowCount'];
    if(!source||typeof source!=='object'||Array.isArray(source)||Object.keys(source).length!==keys.length||
       keys.some(k=>!Object.hasOwn(source,k))||!Array.isArray(source.items)||
       isFirestore&&(typeof snapshot.readTime!=='string'||!snapshot.readTime||
        source.versionBefore!==snapshot.readTime||source.versionAfter!==snapshot.readTime)||
       source.items.length>maxItems[name]||Buffer.byteLength(JSON.stringify(source),'utf8')>2*1024*1024)
     return {invalid:true,source:name};
    return {source};
   }catch(error){
    console.error('[AVAILABILITY_PREVIEW_CAPTURE]',name+'_READ_FAILED');
    return {readFailed:true,source:name};
   }
  }));
  const failed=captures.filter(x=>x.readFailed);
  if(failed.length){
   send(res,503,{readOnly:true,blocked:true,writeApplied:false,documents:[],
    issues:failed.map(x=>({code:'SOURCE_READ_FAILED',source:x.source}))});return;
  }
  const invalid=captures.filter(x=>x.invalid);
  if(invalid.length){
   send(res,409,{readOnly:true,blocked:true,writeApplied:false,documents:[],
    issues:invalid.map(x=>({code:'SOURCE_CAPTURE_INCOMPLETE',source:x.source}))});return;
  }
  const {sources,sharedId,issues}=prepareAvailabilityDefaultsCapture20(Object.fromEntries(names.map((name,i)=>[name,captures[i].source])));
  const plan=planAvailabilityDefaultsMigration20({capture:{id:sharedId,writerFenceVerified:false},...sources,epoch:'',now:now().toISOString()});
  if(!plan.blocked||plan.documents.length)throw Error('AVAILABILITY_PREVIEW_UNVERIFIED_RESULT');
  const plannerIssues=new Map();
  for(const item of plan.issues){
   if(item.code==='CAPTURE_OR_CONFIG_UNVERIFIED'||item.code==='SOURCE_SNAPSHOT_INVALID')continue;
   const code=item.code;
   if(typeof code!=='string'||!/^[A-Z0-9_]+$/.test(code))throw Error('AVAILABILITY_PREVIEW_DIAGNOSTIC_INVALID');
   plannerIssues.set(code,(plannerIssues.get(code)||0)+1);
  }
  // Return only aggregate diagnostics; source records, identifiers and digest stay private.
  send(res,409,{readOnly:true,blocked:true,writeApplied:false,classificationAvailable:false,documents:[],
   normalizedCounts:Object.fromEntries(names.map(name=>[name,sources[name].rowCount])),
   unverifiedClassificationCounts:plan.counts,
   issues:[{code:'WRITER_FENCE_AND_CAPTURE_VERSIONS_UNVERIFIED'},...plan.issues.filter(x=>x.code==='SOURCE_SNAPSHOT_INVALID').map(x=>({code:x.code,source:x.source})),...issues,
    ...[...plannerIssues].map(([code,count])=>({code,count,stage:'planner'}))]});
 };
}
