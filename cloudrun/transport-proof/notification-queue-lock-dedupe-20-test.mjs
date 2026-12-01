import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../NotificationBuilder.js', import.meta.url), 'utf8');
const start = src.indexOf('function NB_queueNotification_(');
const end = src.indexOf('\nfunction ', start + 10);
assert.ok(start > 0 && end > start, 'NB_queueNotification_ found');

function run({ lockThrows = false } = {}) {
  const log = [];
  const rows = [];
  const sh = { getName: () => 'Q' };
  const ctx = {
    Notification20_assertLegacyWriteAuthority_: () => {},
    LockService: { getScriptLock: () => {
      if (lockThrows) throw new Error('no lock');
      return { waitLock: () => log.push('lock'), releaseLock: () => log.push('unlock') };
    } },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({}), flush: () => log.push('flush') },
    Utilities: { formatDate: () => 'now' },
    NB_eventCode_: (e) => e,
    NB_getEventConfig_: () => ({ active: true, sendEmail: true, logOnly: false }),
    NB_buildPayloadForQueue_: (e, d) => d,
    NB_isDeferredExternalQueueEvent_: () => false,
    NB_buildNotification_: () => ({ subject: 's', body: 'b' }),
    NB_getQueueSheet_: () => sh,
    NB_getTz_: () => 'UTC',
    NB_hashQueueRow_: () => 'H1',
    NB_clean_: (v) => String(v ?? '').trim(),
    NB_recentQueueDuplicate_: () => {
      log.push('check');
      return rows.length ? { found: true, row: 2, status: 'PENDING', match: 'HASH' } : { found: false };
    },
    Date,
    JSON,
  };
  sh.appendRow = (r) => { log.push('append'); rows.push(r); };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end), ctx);
  const first = ctx.NB_queueNotification_('a@x', 'AUDIT_PLANNED_BY_MANAGER', { auditId: 'A1' });
  const second = ctx.NB_queueNotification_('a@x', 'AUDIT_PLANNED_BY_MANAGER', { auditId: 'A1' });
  return { log, rows, first, second };
}

const r = run();
assert.equal(r.rows.length, 1, 'only one row appended for identical hash');
assert.equal(r.second.reason, 'DUPLICATE_QUEUE_ROW');
assert.deepEqual(r.log, ['lock', 'check', 'append', 'flush', 'unlock', 'lock', 'check', 'unlock'],
  'duplicate check and append run inside the lock, lock always released');

const nolock = run({ lockThrows: true });
assert.equal(nolock.rows.length, 1, 'still dedupes when lock is unavailable');

// All loaded duplicate implementations must retain an ambiguous send, while
// still permitting a genuinely different notification hash for the same audit.
const extractDuplicate=source=>{
 const begin=source.indexOf('function NB_recentQueueDuplicate_(');
 const end=source.indexOf('\nfunction ',begin+10);
 assert.ok(begin>=0&&end>begin);
 return source.slice(begin,end);
};
for(const [file,fast] of [
 ['NotificationBuilder.js',true],['NotificationBuilder.js',false],
 ['zz_AMS01_NotificationQueueDuplicatePerfOverride.js',false],
 ['zz_AMS01_PlanQueueFirstPerfOverride.js',false]
]){
 const source=fs.readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 for(const status of ['DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED']){
  const row=Array(13).fill('');row[1]=status;row[10]='H1';
  const sheet={
   getLastRow:()=>2,getLastColumn:()=>13,
   getRange:(_r,c,_n,width)=>({
    getDisplayValues:()=>[row.slice(c-1,c-1+width)],
    getValues:()=>[row.slice(c-1,c-1+width)],
    createTextFinder:hash=>{
     if(!fast)throw Error('USE_BOUNDED_FALLBACK');
     return{matchEntireCell:()=>({findAll:()=>hash==='H1'?[{getRow:()=>2}]:[]})};
    }
   })
  };
  const runtime={NB_clean_:x=>String(x??'').trim(),cleanQueue_:x=>String(x??'').trim()};
  vm.runInNewContext(extractDuplicate(source),runtime);
  assert.equal(runtime.NB_recentQueueDuplicate_(sheet,'H1').found,true,file+' must block a duplicate of '+status);
  assert.equal(runtime.NB_recentQueueDuplicate_(sheet,'H2').found,false,'Different events remain independent');
 }
}

console.log('notification-queue-lock-dedupe-20-test OK');
