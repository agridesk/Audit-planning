import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {notificationOverview} from './notification-overview-20.mjs';

const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
assert.match(server,/const queue=await readNotificationQueueForOverview\(queueName\)/);
const start=server.indexOf('async function readNotificationQueueForOverview(queueName){');
const end=server.indexOf('\nasync function notificationsManagerOverview',start);
assert.ok(start>=0&&end>start,'bounded queue reader is registered before the manager overview');
const helperSource=server.slice(start,end);
const headers=['TimestampCreated','Status','Type','Recipient','Audit ID','Company','Subject','Body','Attempts','LastError','PayloadHash','TimestampSent','Reserved'];

function createReader(rowCount,queueHeaders=headers){
 const calls=[];
 const reader=vm.runInNewContext('('+helperSource+')',{
  URL,fetch:async(url,options={})=>{
   assert.equal(options.method,undefined,'queue overview reads must use GET');
   const parsed=new URL(String(url)),ranges=parsed.searchParams.getAll('ranges');
   calls.push(...ranges);
   const valueRanges=ranges.map(range=>{
    if(range==="'Queue'!A1:M1")return {values:[queueHeaders]};
    const match=/^'Queue'!([A-Z]+)(\d+):\1(\d+)$/.exec(range);
    assert.ok(match,'unexpected queue range '+range);
    const column=match[1],first=Number(match[2]),last=Number(match[3]);
    if(first===last){
     const index=first-2;
     return {values:[[column==='J'?'delivery failure '+index:'']]};
    }
    if(rowCount===50000)return {values:Array.from({length:rowCount},()=>['x'])};
    const values=[];
    for(let index=first-2;index<Math.min(last-1,rowCount);index++){
     const value=column==='A'?'2026-12-01T00:00:00Z':
      column==='B'?(index%100===0?'FAILED':'SENT'):
      column==='C'?'EVENT_'+index:'';
     values.push([value]);
    }
    return {values};
   });
   return {ok:true,json:async()=>({valueRanges})};
  },
  spreadsheet:'test-spreadsheet',
  getToken:async()=>'service-token'
 });
 return {reader,calls};
}

const {reader,calls}=createReader(6000);
const queue=await reader('Queue');
const overview=notificationOverview({queue});
assert.equal(overview.queue.total,6000);
assert.equal(overview.queue.statusCounts.FAILED,60);
assert.equal(overview.queue.recentFailures.length,20);
assert.equal(overview.queue.recentFailures[0].errorCategory,'OTHER');
assert.equal(JSON.stringify(overview).includes('delivery failure 5900'),false,'raw queue errors must never be returned');
assert.ok(calls.every(range=>range==="'Queue'!A1:M1"||/^'Queue'![ABC]\d+:[ABC]\d+$/.test(range)||/^'Queue'!J\d+:J\d+$/.test(range)),
 'overview reads only header, status summary columns, and the latest failure details');

const optionalFields=createReader(10,['TimestampCreated','Status']);
const optionalQueue=await optionalFields.reader('Queue');
assert.equal(optionalQueue[1][0],'2026-12-01T00:00:00Z');
assert.equal(optionalQueue[1][1],'FAILED');
assert.equal(optionalQueue[1][2],'');
assert.equal(optionalQueue[1][3],'');

const capped=createReader(50000);
await assert.rejects(()=>capped.reader('Queue'),/NOTIFICATION_QUEUE_SOURCE_TRUNCATED/);
console.log('notifications-manager-overview-20: bounded queue read and truncation guard passed');
