import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probeAvailabilityAccess20} from './ams-dev-availability-access-probe.mjs';

function fake({impersonationStatus=200,changed=false}={}){
 const calls=[];let versions=0;
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes('generateAccessToken'))return {ok:impersonationStatus===200,status:impersonationStatus,json:async()=>({accessToken:'runtime-token'})};
  if(url.includes('drive/v3'))return {ok:true,json:async()=>({version:String(changed?++versions:1)})};
  if(url.includes('sheets.googleapis.com'))return {ok:true,json:async()=>({values:[['header']]})};
  return {ok:true,json:async()=>[{readTime:'2026-12-02T10:00:00.000000Z'}]};
 };
 return {calls,fetchImpl};
}
test('uses runtime identity and pins the second Firestore query within the Drive bracket',async()=>{
 const f=fake();
 const result=await probeAvailabilityAccess20({accessToken:'preflight-token',spreadsheetId:'sheet-id',fetchImpl:f.fetchImpl});
 assert.equal(result.firestorePinnedQuery,true);
 assert.equal(f.calls.length,7);
 assert.match(f.calls[1].url,/drive\/v3/);
 assert.match(f.calls[1].url,/supportsAllDrives=true/);
 assert.match(f.calls[6].url,/drive\/v3/);
 assert.equal(f.calls.slice(1).every(x=>x.options.headers.authorization==='Bearer runtime-token'),true);
 assert.equal(JSON.parse(f.calls[5].options.body).readTime,'2026-12-02T10:00:00.000000Z');
});
test('fails closed without using the preflight identity when impersonation fails',async()=>{
 const f=fake({impersonationStatus:403});
 await assert.rejects(probeAvailabilityAccess20({accessToken:'preflight-token',spreadsheetId:'sheet-id',fetchImpl:f.fetchImpl}),/RUNTIME_IMPERSONATION_HTTP_403/);
 assert.equal(f.calls.length,1);
});
test('rejects a changed workbook version',async()=>{
 const f=fake({changed:true});
 await assert.rejects(probeAvailabilityAccess20({accessToken:'preflight-token',spreadsheetId:'sheet-id',fetchImpl:f.fetchImpl}),
  error=>error.failures.some(x=>x.code==='DRIVE_VERSION_CHANGED'));
});
test('rejects a Firestore snapshot time differing by a microsecond',async()=>{
 const f=fake();
 const fetchImpl=async(url,options)=>{
  const response=await f.fetchImpl(url,options);
  if(url.includes('runQuery')&&JSON.parse(options.body).readTime)
   return {ok:true,json:async()=>[{readTime:'2026-12-02T10:00:00.000001Z'}]};
  return response;
 };
 await assert.rejects(probeAvailabilityAccess20({accessToken:'preflight-token',spreadsheetId:'sheet-id',fetchImpl}),
  error=>error.failures.some(x=>x.code==='FIRESTORE_READ_TIME_MISMATCH'));
});
test('reports Drive failure while still checking Sheets and Firestore with the runtime token',async()=>{
 const f=fake();
 const fetchImpl=async(url,options)=>{
  const response=await f.fetchImpl(url,options);
  return url.includes('drive/v3')?{ok:false,status:404}:response;
 };
 await assert.rejects(probeAvailabilityAccess20({accessToken:'preflight-token',spreadsheetId:'sheet-id',fetchImpl}),
  error=>error.failures.filter(x=>x.code==='DRIVE_METADATA_HTTP_404').length===2);
 assert.equal(f.calls.filter(x=>x.url.includes('sheets.googleapis.com')).length,2);
 assert.equal(f.calls.filter(x=>x.url.includes('runQuery')).length,2);
});
