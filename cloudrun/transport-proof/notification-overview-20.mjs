// Read-only Notifications Management 2.0 overview. Never returns sender secrets or full queue payloads.
const norm=x=>String(x??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
const errorCategory=error=>{
 const text=String(error??'').trim().toUpperCase();
 if(!text)return 'NO_ERROR_TEXT';
 if(/\b429\b|RESOURCE_EXHAUSTED|QUOTA|RATE[_ -]?LIMIT/.test(text))return 'RATE_LIMIT';
 if(/\b401\b|\b403\b|UNAUTHENTICATED|UNAUTHORIZED|PERMISSION_DENIED|FORBIDDEN/.test(text))return 'AUTHORIZATION';
 if(/\b408\b|\b504\b|TIMEOUT|TIMED OUT|DEADLINE_EXCEEDED/.test(text))return 'TIMEOUT';
 if(/\b5\d{2}\b|UNAVAILABLE|INTERNAL|SERVER_ERROR/.test(text))return 'SERVICE_ERROR';
 if(/\b4\d{2}\b|INVALID_ARGUMENT|NOT_FOUND|CONFLICT|VALIDATION/.test(text))return 'REQUEST_OR_VALIDATION';
 return 'OTHER';
};
function table(rows){const headers=(rows[0]||[]).map(norm);return {headers,rows:rows.slice(1),index:(...names)=>names.map(norm).map(x=>headers.indexOf(x)).find(i=>i>=0)??-1};}
export function notificationOverview({config=[],rules=[],settings=[],queue=[]}={}){
 const events=table(config),eKey=events.index('EVENT_KEY'),eActive=events.index('ACTIVE'),eEmail=events.index('SEND_EMAIL'),eFamily=events.index('TEMPLATE_FAMILY'),eRecipient=events.index('RECIPIENT_TARGET'),eDescription=events.index('DESCRIPTION'),eLogOnly=events.index('LOG_ONLY'),eClass=events.index('EVENT_CLASS'),eBuffer=events.index('BUFFER_MINUTES'),eDigest=events.index('DIGEST_GROUP'),eConsolidate=events.index('CONSOLIDATE');
 const rulesTable=table(rules),rKey=rulesTable.index('RuleKey','RULE_KEY','Rule Key');
 const settingsTable=table(settings),sKey=settingsTable.index('SettingKey','SETTING_KEY','Key','Name');
 const q=table(queue),qStatus=q.index('Status'),qType=q.index('Type'),qError=q.index('LastError'),qTime=q.index('TimestampCreated');
 if(config.length&&eKey<0)throw Error('NOTIFICATION_EVENT_HEADER_MISSING');
 if(queue.length&&qStatus<0)throw Error('NOTIFICATION_QUEUE_STATUS_MISSING');
 const value=(row,i)=>i<0?'':String(row[i]??'').trim();
 const eventRows=events.rows.filter(r=>value(r,eKey)).map(r=>({eventKey:value(r,eKey),active:value(r,eActive),sendEmail:value(r,eEmail),templateFamily:value(r,eFamily),recipientTarget:value(r,eRecipient),description:value(r,eDescription),logOnly:value(r,eLogOnly),eventClass:value(r,eClass),bufferMinutes:value(r,eBuffer),digestGroup:value(r,eDigest),consolidate:value(r,eConsolidate)}));
 const statusCounts={};const failures=[];
 for(const row of q.rows){const status=value(row,qStatus).toUpperCase()||'UNKNOWN';statusCounts[status]=(statusCounts[status]||0)+1;if(['FAILED','DELIVERY_UNCONFIRMED','RECEIPT_REPAIR_REQUIRED'].includes(status))failures.push({type:value(row,qType),timestamp:value(row,qTime),errorCategory:status==='FAILED'?errorCategory(value(row,qError)):status});}
 return {events:eventRows,configuration:{eventCount:eventRows.length,ruleCount:rulesTable.rows.filter(r=>value(r,rKey)).length,settingCount:settingsTable.rows.filter(r=>value(r,sKey)).length},queue:{total:q.rows.length,statusCounts,recentFailures:failures.slice(-20).reverse()},readOnly:true};
}
