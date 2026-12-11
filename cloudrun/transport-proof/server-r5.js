import {observerReady20,createStaffObserverStore20} from './staff-observer-store-20.js';
import {operationalFirestoreOnly20} from './runtime-environment-20.mjs';
import http from 'node:http';
import {mountPlanningReadjustPanel20} from './planning-readjust-panel-20.js';
import {createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {createSessionRevocationStore} from './auth-session-revocation-20.js';
import {createFastOtpService,firestoreOtpEnabled} from './auth-fast-otp-20.mjs';
import {multiScopePlanningParity20} from './multi-scope-planning-parity-20.mjs';
import {classifyPlanningSaveResponse20,handlePlanningSaveResponse20} from './planning-save-response-20.js';

const PUBLIC_PORT=Number(process.env.PORT||8080);
const INNER_PORT=PUBLIC_PORT+1;
const BUILD='2026-10-04_PORTAL2_DIRECT_LOGIN_R60';
const GAS_WRITE_URL=process.env.AMS_GAS_WRITE_URL||process.env.GAS_DEV_WRITE_URL||'';
const WRITE_KEY=process.env.AMS_EXTERNAL_WRITE_BRIDGE_KEY||'';
const SESSION_SECRET=process.env.AMS_SESSION_SIGNING_SECRET||'';
const SESSION_COOKIE=process.env.AMS_RUNTIME_ENV==='PROD'?'ams_prod_session':'ams_dev_session';
const RUNTIME_ENV=clean(process.env.AMS_RUNTIME_ENV||process.env.AUDIT_RUNTIME_ENV||'').toUpperCase();
const OTP_ENABLED=RUNTIME_ENV==='DEV'||(RUNTIME_ENV==='PROD'&&process.env.AMS_PROD_AUTH_OTP_ENABLED==='true');
const AUTH_ORIGIN=process.env.AMS_ALLOWED_ORIGIN||process.env.DEV_ALLOWED_ORIGIN||'https://ams-transport-proof-510075419067.europe-west1.run.app';
const DEV_MANAGER_EMAIL=clean(process.env.AMS_DEV_MANAGER_EMAIL||'').toLowerCase();
const DEV_AUDITOR_EMAIL=clean(process.env.AMS_DEV_AUDITOR_EMAIL||'').toLowerCase();
const SESSION_TTL_SECONDS=30*24*60*60;
const MANAGER_HANDOFF_MAX_FUTURE_MS=90*1000;
const MANAGER_HANDOFF_CLOCK_SKEW_MS=10*1000;

process.env.PORT=String(INNER_PORT);
await import('./server-r4.js');
process.env.PORT=String(PUBLIC_PORT);

function clean(v){return String(v==null?'':v).trim();}
function b64url(buf){return Buffer.from(buf).toString('base64url');}
function safeEq(a,b){const x=Buffer.from(clean(a)),y=Buffer.from(clean(b));return x.length===y.length&&timingSafeEqual(x,y);}
function managerSessionPayload(email,role,exp){return['v1','MANAGER_SESSION',clean(email).toLowerCase(),clean(role),String(exp)].join('\n');}
function auditorPortalSessionPayload(email,role,exp){return['v1','AUDITOR_PORTAL_SESSION',clean(email).toLowerCase(),clean(role),String(exp)].join('\n');}
function auditorPlanningSessionPayload(email,role,auditId,exp){return['v1','AUDITOR_PLANNING_SESSION',clean(email).toLowerCase(),clean(role),clean(auditId),String(exp)].join('\n');}
function signManagerSessionHandoff(payload){return b64url(createHmac('sha256',WRITE_KEY).update(payload).digest());}
function signSession(payload){return createHmac('sha256',SESSION_SECRET).update(payload).digest('base64url');}
function sha256b64url(v){return createHash('sha256').update(String(v||''),'utf8').digest('base64url');}
function configMarker(){return sha256b64url(WRITE_KEY).slice(0,10);}
function planningOpenPayload(email,role,auditId,exp){return['v1',clean(email).toLowerCase(),clean(role),clean(auditId),String(exp)].join('\n');}
function planningCommitPayload(email,role,auditId,exp,planningPayloadJson){return['v2','PLANNING_COMMIT',clean(email).toLowerCase(),clean(role),clean(auditId),String(exp),sha256b64url(planningPayloadJson)].join('\n');}
function signPlanningCommit(payload){return b64url(createHmac('sha256',WRITE_KEY).update(payload).digest());}
function issueSession(identity,ttlSeconds=SESSION_TTL_SECONDS){
  if(SESSION_SECRET.length<32)throw new Error('SESSION_SECRET_NOT_CONFIGURED');
  const ttl=Math.max(300,Math.floor(Number(ttlSeconds)||SESSION_TTL_SECONDS)),now=Math.floor(Date.now()/1000);
  const payload=b64url(JSON.stringify({v:1,email:clean(identity.email).toLowerCase(),role:clean(identity.role),auditorUid:clean(identity.auditorUid),iat:now,exp:now+ttl}));
  return payload+'.'+signSession(payload);
}
function sessionCookie(token,maxAge=SESSION_TTL_SECONDS){return SESSION_COOKIE+'='+token+'; Max-Age='+Math.max(300,Math.floor(Number(maxAge)||SESSION_TTL_SECONDS))+'; Path=/; HttpOnly; Secure; SameSite=Lax';}

let revocationCloudToken={token:'',expires:0};
async function cloudRevocationAccess(){if(revocationCloudToken.token&&Date.now()<revocationCloudToken.expires-60000)return revocationCloudToken.token;const r=await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{headers:{'Metadata-Flavor':'Google'}});if(!r.ok)throw Error('REVOCATION_CREDENTIAL_'+r.status);const v=await r.json();revocationCloudToken={token:v.access_token||'',expires:Date.now()+(Number(v.expires_in)||300)*1000};return revocationCloudToken.token;}
function cloudRevocationStore(){return createSessionRevocationStore({projectId:AUTH_PROJECT,getAccessToken:cloudRevocationAccess});}
function rawSessionCookie(req){const raw=String(req.headers.cookie||'');for(const pair of raw.split(';')){const n=pair.trim();if(n.startsWith(SESSION_COOKIE+'='))return n.slice(SESSION_COOKIE.length+1);}return '';}
function decodeSignedExpiry(token){const parts=String(token||'').split('.');if(parts.length!==2||!safeEq(signSession(parts[0]),parts[1]))throw Error('REVOCATION_SESSION_INVALID');const obj=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));if(!Number.isSafeInteger(obj.exp)||obj.exp<=Math.floor(Date.now()/1000))throw Error('REVOCATION_SESSION_EXPIRED');return obj.exp;}
async function handleSecureLogout(req,res){if(!OTP_ENABLED||process.env.AMS_AUTH_LOGOUT_REVOCATION_ENABLED!=='true')return sendJson(res,503,{ok:false,error:'AUTH_REVOCATION_NOT_ENABLED'});const token=rawSessionCookie(req);if(token){const exp=decodeSignedExpiry(token);await cloudRevocationStore().revoke(token,exp);}res.writeHead(303,{'set-cookie':[clearSessionCookie(),'ams_auth_device=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'],'location':'/','cache-control':'no-store'});return res.end();}
function clearSessionCookie(){return SESSION_COOKIE+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax';}
function safeLoginDestination(raw,role){
  if(role==='Observer')return '/';
  const value=clean(raw);if(!value||value.length>500||!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return '/';
  let parsed;try{parsed=new URL(value,'https://ams.local');}catch{return '/';}
  if(parsed.origin!=='https://ams.local')return '/';
  if(parsed.pathname==='/'){
    const id=parsed.searchParams.get('auditId')||'',requested=String(parsed.searchParams.get('emailAction')||'').toUpperCase();
    if(!id&&String(parsed.searchParams.get('status')||'').toUpperCase()==='APPROVED'&&role==='Auditor')return '/?status=APPROVED';
    if(!id)return '/';
    if(!/^[\p{L}\p{N}_,.-]{1,120}$/u.test(id)||!['','ACCEPT','CANCEL','APPROVE'].includes(requested))return '/';
    if(requested==='APPROVE'&&role!=='Manager')return '/';
    if(['ACCEPT','CANCEL'].includes(requested)&&role!=='Auditor')return '/';
    return '/?auditId='+encodeURIComponent(id)+(requested?'&emailAction='+encodeURIComponent(requested):'');
  }
  if(parsed.pathname==='/email-action'){
    const id=parsed.searchParams.get('auditId')||'',action=String(parsed.searchParams.get('action')||'').toUpperCase();
    if(!/^[\p{L}\p{N}_,.-]{1,120}$/u.test(id)||!['ACCEPT','CANCEL'].includes(action)||role!=='Auditor')return '/';
    return '/email-action?auditId='+encodeURIComponent(id)+'&action='+encodeURIComponent(action);
  }
  if(parsed.pathname==='/planning'&&/^[\p{L}\p{N}_,.-]{1,120}$/u.test(parsed.searchParams.get('auditId')||'')&&['Manager','Auditor'].includes(role))return '/planning?auditId='+encodeURIComponent(parsed.searchParams.get('auditId'));
  return '/';
}
function cloudAuthLoginHtml(){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AMS — Secure login</title><style>*{box-sizing:border-box}body{font:15px system-ui,sans-serif;background:#f1f5f9;min-height:100vh;margin:0;display:grid;place-items:center;padding:18px}.panel{background:white;max-width:460px;width:100%;padding:28px;border-radius:16px;box-shadow:0 12px 40px #0f172a19}h1{font-size:23px;margin:0 0 8px}p{color:#475569}label{display:block;margin:18px 0 7px;font-weight:600}input{display:block;width:100%;padding:13px;border:1px solid #94a3b8;border-radius:8px;font-size:16px}button{padding:12px 18px;border:0;border-radius:8px;background:#1d4ed8;color:#fff;font-weight:700;cursor:pointer;margin-top:15px}button:disabled{opacity:.5}#message{min-height:24px}#otp{display:none}#shortcut{margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0}#shortcut button{background:#334155;margin-right:7px;font-size:13px}a{color:#1d4ed8}.compositionPanel20 input[type="radio"],.compositionPanel20 input[type="checkbox"]{width:16px;height:16px;flex:0 0 16px;margin:0;padding:0;accent-color:#2563eb}.compositionPanel20 select{width:100%}.compositionPanel20 .compositionModes20{grid-template-columns:1fr}.compositionPanel20 .compositionModes20 label{min-height:38px;box-sizing:border-box}.compositionPanel20 .compositionHead20 strong{font-size:14px}.compositionPanel20 .compositionTable20 th{color:#5d6877;font-weight:600}.compositionPanel20 .compositionTable20 td:last-child{text-align:right;white-space:nowrap}.compositionPanel20 .compositionScopeSelect20{display:block}.compositionPanel20 .compositionScopeSelect20 select{display:block;margin-top:5px}.compositionPanel20 .compositionWriterNotice20{font-size:12px}.compositionPanel20{margin:12px 0 16px;padding:12px;border:1px solid #cfd9e8;border-radius:9px;background:#f8fafc}.compositionHead20{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.compositionModes20{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:12px}.compositionModes20 label{display:flex;gap:6px;align-items:center;border:1px solid #d4deec;padding:9px;border-radius:6px;background:white;font-size:13px;cursor:pointer}.compositionModes20 label:has(input:checked){border-color:#3274cf;background:#e9f2ff}.compositionTable20{width:100%;border-collapse:collapse;font-size:12px}.compositionTable20 td,.compositionTable20 th{padding:6px 4px;text-align:left;border-bottom:1px solid #e3e8ef}.scopeComplete20{color:#17633d}.scopePending20{color:#914c08}.compositionHint20{margin:10px 0;line-height:1.45}.compositionBlock20{background:white;border:1px solid #dce4ef;padding:9px;border-radius:7px;margin:8px 0}.compositionBlock20>strong{display:block;font-size:12px}.compositionBlock20>.muted{font-size:11px}.compositionHoursGrid20{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}.compositionHoursGrid20 label{display:flex;align-items:center;gap:4px;font-size:12px}.compositionHoursGrid20 input{padding:5px;border-radius:5px;border:1px solid #c9d3df}.compositionScopeSelect20{display:flex;gap:10px;align-items:center;margin:10px 0;font-size:13px}.compositionScopeSelect20 select{flex:1;min-width:0}.compositionWriterNotice20{background:#fff6e7;border:1px solid #f2d7a8;border-radius:5px;padding:9px;font-size:12px;line-height:1.5;margin:10px 0 0}@media(max-width:520px){.compositionModes20{grid-template-columns:1fr}.compositionTable20{font-size:11px}}</style></head><body><main class="panel"><h1>Audit Management System</h1><p>Agri Quality Assurance · Secure portal access</p><p id="emailActionLoginNote" hidden>To accept the audit, first sign in with the code sent to your email. Select <strong>Remember me (14 days)</strong> to stay signed in on this device. After login you will return to the audit confirmation.</p><div id="start"><label for="email">Email address</label><input id="email" type="email" autocomplete="username" maxlength="254" required><button id="send">Send login code</button><label style="font-weight:400"><input style="display:inline;width:auto" id="remember" type="checkbox"> Remember me (14 days)</label></div><div id="otp"><p>Enter the six-digit email code (valid for 10 minutes).</p><label for="code">Login code</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"><button id="verify">Verify and log in</button> <button type="button" id="resend">Resend</button><p><a href="#" id="change">Change email</a></p></div><p id="message" role="status" aria-live="polite"></p><p id="countdown" aria-live="polite"></p><section id="shortcut"><b>DEV tester shortcuts</b><form method="post" action="/auth/dev-login"><input type="hidden" name="role" value="Manager"><button type="submit">Login as Manager</button></form><form method="post" action="/auth/dev-login"><input type="hidden" name="role" value="Auditor"><button type="submit">Login as Auditor</button></form></section></main><script>
(function(){const el=id=>document.getElementById(id);let busy=false,requestedEmail='',role='',lastSend=0;const loginNext=new URLSearchParams(location.search).get('next')||'';if(loginNext.startsWith('/email-action?'))el('emailActionLoginNote').hidden=false;const deviceKey='ams_auth20_browser_device';let deviceId=localStorage.getItem(deviceKey);if(!deviceId){deviceId=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem(deviceKey,deviceId);}function msg(t){el('message').textContent=t;}function updateCountdown(){const remaining=Math.max(0,45-Math.floor((Date.now()-lastSend)/1000));el('countdown').textContent=remaining?'Resend available in '+remaining+' seconds.':'';el('resend').disabled=busy||remaining>0;}setInterval(updateCountdown,1000);async function call(path,data){const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'});let body={};try{body=await r.json();}catch{}if(!r.ok||!body.ok)throw Error(body.error||'Login failed');return body;}async function send(){if(busy||Date.now()-lastSend<45000){msg('Wait before requesting another code.');return;}const email=el('email').value.trim().toLowerCase();if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)){msg('Enter a valid email address.');return;}busy=true;requestedEmail=email;role='';lastSend=Date.now();el('start').style.display='none';el('otp').style.display='block';el('send').disabled=true;el('resend').disabled=true;updateCountdown();msg('Requesting your code. You can enter it here as soon as it arrives.');try{const r=await call('/auth/otp/request',{email});if(requestedEmail===email){role=r.role||'';msg('Code requested. Check your email.');}}catch(e){if(requestedEmail===email)msg('Request could not be confirmed. If your code arrived, enter it here.');}finally{busy=false;el('send').disabled=false;updateCountdown();}}el('send').onclick=send;el('resend').onclick=send;el('change').onclick=e=>{e.preventDefault();requestedEmail='';role='';el('otp').style.display='none';el('start').style.display='block';el('code').value='';msg('');};el('code').addEventListener('input',()=>{el('code').value=el('code').value.replace(/[^0-9]/g,'').slice(0,6);});el('code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();el('verify').click();}});el('verify').onclick=async()=>{if(busy)return;const code=el('code').value.trim();if(!/^\\d{6}$/.test(code)||!requestedEmail){msg('Enter a valid six-digit code.');return;}busy=true;el('verify').disabled=true;try{const verified=await call('/auth/otp/verify',{email:requestedEmail,role,code,deviceId,remember:el('remember').checked,next:loginNext});location.assign(verified.destination||'/');}catch(e){msg(e.message);}finally{busy=false;el('verify').disabled=false;}};})();
</script></body></html>`;
}
const FAST_OTP_ENABLED=firestoreOtpEnabled({...process.env,AMS_RUNTIME_ENV:RUNTIME_ENV});
const AUTH_PROJECT=process.env.AMS_GCP_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||process.env.GCP_PROJECT||
 (RUNTIME_ENV==='DEV'?'audit-management-system-dev':'');
let fastOtpServiceInstance;
async function fastOtpLookup(email){
 let values;
 const production=RUNTIME_ENV==='PROD';
 const firestoreOnly=operationalFirestoreOnly20(process.env);
 if(production||firestoreOnly||process.env.AMS_DEV_FIRESTORE_AUDITOR_IDENTITY_READ_ENABLED==='true'){
  const store=createReferenceTablesFirestoreStore20({projectId:AUTH_PROJECT,getToken:cloudRevocationAccess,productionReadOnly:production});
  const roster=await store.readTable('auditors');
  if((production||firestoreOnly)&&(!roster||roster.meta.stale===true))throw Error('FAST_OTP_ROSTER_UNAVAILABLE');
  values=referenceMatrix20(roster);
 }else{
 const sheet=process.env.DEV_SSOT_SPREADSHEET_ID||'';
 if(!sheet)throw Error('FAST_OTP_SHEET_NOT_CONFIGURED');
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet)+'/values/'+encodeURIComponent('Auditors!A1:AZ1000');
 const r=await fetch(url,{headers:{authorization:'Bearer '+await cloudRevocationAccess()}});
 if(!r.ok)throw Error('FAST_OTP_SHEET_ACCESS_'+r.status);
  values=(await r.json()).values||[];
 }
 const h=values[0]||[];
 const idx=(names)=>h.findIndex(v=>names.includes(clean(v).toLowerCase().replace(/[- ]/g,'_')));
 const e=idx(['email','e_mail']),role=idx(['role']),active=idx(['active']),uid=idx(['auditor_uid']);
 if(e<0||role<0||(production&&active<0))throw Error('FAST_OTP_USER_SCHEMA_MISSING');
 const matches=values.slice(1).filter(row=>clean(row[e]).toLowerCase()===email);
 if(!matches.length&&observerReady20(process.env)){
  const observer=await createStaffObserverStore20({getToken:cloudRevocationAccess,production}).read(email);
  if(observer?.active)return {role:'Observer'};
 }
 if((production||firestoreOnly)&&matches.length!==1)return null;
 for(const row of matches){
  if(active>=0&&clean(row[active]).toUpperCase()!=='YES')return null;
  const r=clean(row[role]);if(!['Manager','Auditor'].includes(r))return null;
  const auditorUid=uid>=0?clean(row[uid]):'';
  if(production&&r==='Auditor'&&!auditorUid)return null;
  return{role:r,auditorUid};
 }
 return null;
}
async function fastOtpMail(email,code){
 const key=process.env.AMS_AUTH_RESEND_API_KEY||'';
 if(key.length<20)throw Error('FAST_OTP_MAIL_NOT_CONFIGURED');
 const textBody=['Agri Quality Assurance - Audit Management System','Secure portal access','','Your login code is: '+code,'','This code is valid for 10 minutes.','If you requested more than one code, use the most recent email.','','This is an automated security email for access to the Agri Quality Assurance Audit Management System.','If you did not request this code, you can ignore this email.','','Agri Quality Assurance'].join('\n');
 const htmlBody = [
      '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Secure login code for the Agri Quality Assurance Audit Management System.</div>',
      '<div style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">',
      '  <div style="max-width:560px;margin:0 auto;padding:24px;">',
      '    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;">',
      '      <div style="background:#0f172a;color:#ffffff;padding:18px 22px;">',
      '        <div style="font-size:17px;font-weight:700;line-height:1.25;">Agri Quality Assurance</div>',
      '        <div style="font-size:13px;color:#cbd5e1;margin-top:3px;">Audit Management System</div>',
      '      </div>',
      '      <div style="padding:22px;">',
      '        <p style="margin:0 0 12px 0;font-size:14px;line-height:1.5;">Use the following verification code to sign in:</p>',
      '        <div style="font-size:32px;font-weight:800;letter-spacing:7px;margin:18px 0;padding:16px 18px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:12px;text-align:center;color:#0f172a;">' + code + '</div>',
      '        <p style="margin:0 0 8px 0;font-size:14px;line-height:1.5;">This code is valid for <strong>' + 10 + ' minutes</strong>.</p>',
      '        <p style="margin:0 0 10px 0;font-size:13px;line-height:1.5;color:#64748b;">If you requested more than one code, use the most recent email. Older codes may stop working after newer requests.</p>',
      '        <p style="margin:0 0 16px 0;font-size:13px;line-height:1.5;color:#64748b;">This is an automated security email for access to the Agri Quality Assurance Audit Management System.</p>',
      '        <p style="margin:0;font-size:12px;line-height:1.5;color:#6b7280;">If you did not request this code, you can ignore this email.</p>',
      '      </div>',
      '    </div>',
      '    <div style="font-size:11px;color:#6b7280;text-align:center;margin-top:12px;">Agri Quality Assurance · Secure portal access</div>',
      '  </div>',
      '</div>'
    ].join("");
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({from:'Agri Quality Assurance <planning@agriqa.es>',to:[email],reply_to:'planning@agriqa.es',subject:'Agri Quality Assurance secure login code',text:textBody,html:htmlBody})});
 if(!response.ok){console.warn('AMS_AUTH_MAIL_ACCEPTANCE',JSON.stringify({ok:false,httpStatus:response.status,recipientRef:createHash('sha256').update(SESSION_SECRET+':mail:'+email).digest('hex').slice(0,16)}));throw Error('FAST_OTP_MAIL_PROVIDER_'+response.status);}
 const receipt=await response.json().catch(()=>({}));
 console.info('AMS_AUTH_MAIL_ACCEPTANCE',JSON.stringify({ok:true,httpStatus:response.status,providerId:clean(receipt.id).slice(0,128),recipientRef:createHash('sha256').update(SESSION_SECRET+':mail:'+email).digest('hex').slice(0,16)}));
}
function fastOtpService(){
 if(!fastOtpServiceInstance)fastOtpServiceInstance=createFastOtpService({projectId:AUTH_PROJECT,secret:SESSION_SECRET,getAccessToken:cloudRevocationAccess,lookupAccount:fastOtpLookup,sendEmail:fastOtpMail});
 return fastOtpServiceInstance;
}
async function cloudAuthGas(action,data){
  if(RUNTIME_ENV!=='DEV'||!OTP_ENABLED||!GAS_WRITE_URL||WRITE_KEY.length<32)throw Error('AUTH_BRIDGE_NOT_CONFIGURED');
  const url=new URL(GAS_WRITE_URL);url.searchParams.set('action',action);
  const started=Date.now(),controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);console.info('AMS_AUTH_BRIDGE_START',JSON.stringify({action}));
  try{const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,bridgeKey:WRITE_KEY}),redirect:'follow',signal:controller.signal});if(!res.ok)throw Error('AUTH_BRIDGE_HTTP_'+res.status);const json=await res.json();if(!json||typeof json.ok!=='boolean')throw Error('AUTH_BRIDGE_INVALID_REPLY');console.info('AMS_AUTH_BRIDGE_DONE',JSON.stringify({action,ms:Date.now()-started,ok:json.ok}));return json;}catch(error){console.error('AMS_AUTH_BRIDGE_FAILED',JSON.stringify({action,ms:Date.now()-started,kind:error?.name==='AbortError'?'TIMEOUT':clean(error?.message||'').slice(0,72)}));throw error;}finally{clearTimeout(timeout);}
}
async function cloudAuthRequest(req,res){
  if(!OTP_ENABLED)return sendJson(res,404,{ok:false,error:'NOT_FOUND'});
  if(req.headers.origin&&req.headers.origin!==AUTH_ORIGIN)return sendJson(res,403,{ok:false,error:'ORIGIN_FORBIDDEN'});
  const data=JSON.parse(await readRaw(req,2048));const email=clean(data.email).toLowerCase();if(email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return sendJson(res,400,{ok:false,error:'INVALID_EMAIL'});
  const response=FAST_OTP_ENABLED?await fastOtpService().requestCode(email):await cloudAuthGas('externalauthrequestcode',{email});return sendJson(res,response.ok?200:401,{ok:response.ok===true,role:response.role||'',error:response.error||'CODE_REQUEST_FAILED',retryAfterSeconds:response.retryAfterSeconds||0});
}
async function cloudAuthVerify(req,res){
  if(!OTP_ENABLED)return sendJson(res,404,{ok:false,error:'NOT_FOUND'});
  if(req.headers.origin&&req.headers.origin!==AUTH_ORIGIN)return sendJson(res,403,{ok:false,error:'ORIGIN_FORBIDDEN'});
  const body=JSON.parse(await readRaw(req,2048));const {email,role,code,deviceId}=body;const remember=body.remember===true;
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean(email))||!/^\d{6}$/.test(clean(code))||!/^[a-f0-9]{64}$/.test(clean(deviceId)))return sendJson(res,400,{ok:false,error:'INVALID_LOGIN_INPUT'});
  if(FAST_OTP_ENABLED){
    const start=Date.now(),identity=await fastOtpService().verifyCode(email,code);
    if(!identity.ok)return sendJson(res,401,{ok:false,error:identity.error||'INVALID_OR_EXPIRED_CODE'});
    const exchange=await fetch('http://127.0.0.1:'+INNER_PORT+'/api/v1/internal/fast-otp-session',{method:'POST',headers:{'content-type':'application/json','x-ams-internal-secret':SESSION_SECRET},body:JSON.stringify({...identity,remember,deviceId})});
    const result=await exchange.json(),cookie=exchange.headers.getSetCookie();
    if(RUNTIME_ENV==='DEV')console.info('AMS_AUTH_COOKIE_HANDOFF',JSON.stringify({names:cookie.map(v=>v.split('=')[0]),sizes:cookie.map(v=>v.length),maxAges:cookie.map(v=>v.match(/Max-Age=(\d+)/i)?.[1]||'missing')}));
    console.info('AMS_AUTH_FAST_SESSION_TIMING',JSON.stringify({totalMs:Date.now()-start,exchangeOk:exchange.ok&&result.ok===true}));
    if(!exchange.ok||!result.ok||cookie.length!==2)return sendJson(res,503,{ok:false,error:'FAST_OTP_SESSION_EXCHANGE_FAILED'});
    return sendJson(res,200,{ok:true,destination:safeLoginDestination(body.next,identity.role)},{'set-cookie':cookie});
  }
  const authStart=Date.now();
  const verified=await cloudAuthGas('externalauthverifycode',{email,role,code,deviceId,remember});
  const gasMs=Date.now()-authStart;
  if(!verified.ok||!verified.token)return sendJson(res,401,{ok:false,error:verified.error||'INVALID_OR_EXPIRED_CODE'});
  const exchanged=await fetch('http://127.0.0.1:'+INNER_PORT+'/api/v1/session/exchange',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token:verified.token,role:verified.role,deviceId,remember})});
  const result=await exchanged.json();const exchangeMs=Date.now()-authStart-gasMs;console.info('AMS_AUTH_SESSION_TIMING',JSON.stringify({gasMs,exchangeMs,totalMs:Date.now()-authStart,exchangeOk:exchanged.ok&&result.ok===true}));const cookie=exchanged.headers.get('set-cookie');if(!exchanged.ok||!result.ok||!cookie)return sendJson(res,401,{ok:false,error:result.error||'SESSION_EXCHANGE_FAILED'});
  res.setHeader('Server-Timing','gas_otp;dur='+gasMs+',session_exchange;dur='+exchangeMs);return sendJson(res,200,{ok:true,destination:safeLoginDestination(body.next,verified.role)}, {'set-cookie':cookie});
}

function portalLoginHtml(){
  const dev=RUNTIME_ENV==='DEV',managerReady=!!DEV_MANAGER_EMAIL,auditorReady=!!DEV_AUDITOR_EMAIL;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AMS - Login</title><style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:linear-gradient(135deg,#0f172a,#1f2937 55%,#334155);font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#111827;padding:24px}.card{width:min(520px,100%);background:white;border-radius:18px;padding:28px;box-shadow:0 24px 80px rgba(15,23,42,.35)}h1{margin:0 0 6px;font-size:24px}.sub{color:#64748b;font-size:13px;margin-bottom:22px}.env{display:inline-block;font-size:11px;font-weight:800;padding:3px 7px;border-radius:999px;background:#dbeafe;color:#1d4ed8;margin-bottom:18px}.actions{display:grid;gap:10px}.login{width:100%;padding:12px 14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;font-weight:750;font-size:15px;cursor:pointer}.login.primary{background:#2563eb;border-color:#2563eb;color:white}.login:disabled{opacity:.45;cursor:not-allowed}.note{margin-top:18px;color:#64748b;font-size:12px;line-height:1.45}.err{margin-top:14px;padding:10px;border-radius:8px;background:#fee2e2;color:#991b1b;font-size:12px}</style></head><body><main class="card"><div class="env">${dev?'DEV':'SECURE'}</div><h1>Audit Management System</h1><div class="sub">Agri Quality Assurance · Portal 2.0</div>${dev?`<div class="actions"><form method="post" action="/auth/dev-login"><input type="hidden" name="role" value="Manager"><button class="login primary" type="submit" ${managerReady?'':'disabled'}>Login as Manager</button></form><form method="post" action="/auth/dev-login"><input type="hidden" name="role" value="Auditor"><button class="login" type="submit" ${auditorReady?'':'disabled'}>Login as Auditor</button></form></div>${(!managerReady||!auditorReady)?'<div class="err">DEV login identities are not configured on this Cloud Run service.</div>':''}<div class="note">DEV shortcut login creates a short-lived Portal 2.0 session directly in Cloud Run. No Apps Script page is used.</div>`:`<div class="err">Production OTP login is not exposed on this DEV service.</div>`}</main></body></html>`;
}

function sendJson(res,status,body,headers={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(JSON.stringify(body));}
function sendHtml(res,status,body,headers={}){res.writeHead(status,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...headers});res.end(body);}
async function readRaw(req,max=32768){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>max)throw new Error('REQUEST_TOO_LARGE');}return raw;}
async function readForm(req){return new URLSearchParams(await readRaw(req,16384));}
function devIdentityForRole(role){
  const r=clean(role).toLowerCase();
  if(RUNTIME_ENV!=='DEV')return null;
  if(r==='manager'&&DEV_MANAGER_EMAIL)return{email:DEV_MANAGER_EMAIL,role:'Manager'};
  if(r==='auditor'&&DEV_AUDITOR_EMAIL)return{email:DEV_AUDITOR_EMAIL,role:'Auditor'};
  return null;
}
async function handleDevLogin(req,res){
  if(RUNTIME_ENV!=='DEV')return sendJson(res,404,{ok:false,error:'NOT_FOUND'});
  const form=await readForm(req),identity=devIdentityForRole(form.get('role'));
  if(!identity)return sendJson(res,403,{ok:false,error:'DEV_LOGIN_ROLE_NOT_CONFIGURED'});
  if(SESSION_SECRET.length<32)return sendJson(res,500,{ok:false,error:'SESSION_SECRET_NOT_CONFIGURED'});
  if(clean(identity.role).toLowerCase()==='auditor'&&process.env.AMS_AUDITOR_UID_LOGIN_ENABLED==='true'){
    const check=await fetch('http://127.0.0.1:'+INNER_PORT+'/api/v1/internal/dev-auditor-uid',{method:'POST',headers:{'content-type':'application/json','x-ams-internal-secret':SESSION_SECRET},body:JSON.stringify({email:identity.email})});
    let result={};try{result=await check.json();}catch{}
    if(!check.ok||!result.ok||!result.auditorUid)return sendJson(res,409,{ok:false,error:'DEV_AUDITOR_IDENTITY_NOT_CURRENT',reason:result.error||'UID_NOT_FOUND',configuredEmail:identity.email});
    identity.auditorUid=result.auditorUid;
    if(result.email)identity.email=result.email;
  }
  const devTtl=2*60*60,token=issueSession(identity,devTtl);
  res.writeHead(303,{'set-cookie':sessionCookie(token,devTtl),'location':'/','cache-control':'no-store','referrer-policy':'no-referrer'});
  return res.end();
}

function verifyManagerSessionHandoff(form){
  if(WRITE_KEY.length<32)return{ok:false,error:'WRITE_BRIDGE_NOT_CONFIGURED'};
  const email=clean(form.get('email')).toLowerCase(),role=clean(form.get('role')),auditId=clean(form.get('auditId')),exp=Number(clean(form.get('exp'))),supplied=clean(form.get('signature'));
  if(!email||!role||!exp||!supplied)return{ok:false,error:'HANDOFF_REQUIRED_FIELDS_MISSING'};
  const roleKey=role.toLowerCase();if(roleKey!=='manager'&&roleKey!=='auditor')return{ok:false,error:'ROLE_FORBIDDEN'};
  const now=Date.now();
  if(exp<now-MANAGER_HANDOFF_CLOCK_SKEW_MS)return{ok:false,error:'HANDOFF_EXPIRED'};
  if(exp>now+MANAGER_HANDOFF_MAX_FUTURE_MS)return{ok:false,error:'HANDOFF_EXPIRY_INVALID'};
  const payload=roleKey==='manager'
    ? managerSessionPayload(email,'Manager',exp)
    : (auditId?auditorPlanningSessionPayload(email,'Auditor',auditId,exp):auditorPortalSessionPayload(email,'Auditor',exp));
  const expected=signManagerSessionHandoff(payload);
  if(!safeEq(supplied,expected))return{ok:false,error:'HANDOFF_SIGNATURE_INVALID'};
  if(roleKey==='manager')return{ok:true,email,role:'Manager',location:'/'};
  return auditId?{ok:true,email,role:'Auditor',auditId,location:'/planning?auditId='+encodeURIComponent(auditId)}:{ok:true,email,role:'Auditor',location:'/'};
}
async function handleManagerSessionHandoff(req,res){
  let form;try{form=await readForm(req);}catch(err){return sendJson(res,413,{ok:false,error:clean(err&&err.message||err)});}
  const verified=verifyManagerSessionHandoff(form);if(!verified.ok)return sendJson(res,401,verified);
  if(SESSION_SECRET.length<32)return sendJson(res,500,{ok:false,error:'SESSION_SECRET_NOT_CONFIGURED'});
  const handoffTtlSeconds=2*60*60;
  const token=issueSession(verified,handoffTtlSeconds);res.writeHead(303,{'set-cookie':sessionCookie(token,handoffTtlSeconds),'location':verified.location||'/','cache-control':'no-store','referrer-policy':'no-referrer'});return res.end();
}
async function sessionIdentity(req){
  const r=await fetch('http://127.0.0.1:'+INNER_PORT+'/api/v1/session',{method:'GET',headers:{cookie:clean(req.headers.cookie)},redirect:'manual'});
  let body={};try{body=await r.json();}catch{}
  if(!r.ok||!body||body.ok!==true||!body.identity){if(RUNTIME_ENV==='DEV')console.warn('AMS_AUTH_SESSION_GATE',JSON.stringify({innerStatus:r.status,sessionCookie:!!rawSessionCookie(req),deviceCookie:String(req.headers.cookie||'').includes('ams_auth_device=')}));return null;}return body.identity;
}
function validPlanningBody(body){
  const auditId=clean(body?.auditId),auditorEmail=clean(body?.auditorEmail).toLowerCase(),blocks=Array.isArray(body?.blocks)?body.blocks:[];
  if(!auditId||!auditorEmail||!blocks.length)return{ok:false,error:'PLANNING_REQUIRED_FIELDS_MISSING'};
  for(const b of blocks){
    const date=clean(b?.date),start=clean(b?.start),end=clean(b?.end);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(start)||!/^\d{2}:\d{2}$/.test(end)||end<=start)return{ok:false,error:'PLANNING_BLOCK_INVALID'};
  }
  return{ok:true,auditId,auditorEmail,blocks};
}
function planningCommitForm(identity,body){
  const chk=validPlanningBody(body);if(!chk.ok)return{ok:false,error:chk.error};
  if(!GAS_WRITE_URL||WRITE_KEY.length<32)return{ok:false,error:'WRITE_BRIDGE_NOT_CONFIGURED'};
  const planningPayloadJson=JSON.stringify({
    auditorEmail:chk.auditorEmail,auditorName:clean(body?.auditorName),
    ...(body?.auditorUid!==undefined?{auditorUid:clean(body.auditorUid)}:{}),
    ...(body?.sourceRevision!==undefined?{sourceRevision:clean(body.sourceRevision)}:{}),
    ...(body?.composition!==undefined?{composition:body.composition}:{}),
    ...(body?.visitAuditIds!==undefined?{visitAuditIds:body.visitAuditIds}:{}),
    ...(body?.visitMembers!==undefined?{visitMembers:body.visitMembers}:{}),
    ...(body?.scopeAllocations!==undefined?{scopeAllocations:body.scopeAllocations}:{}),
    blocks:chk.blocks.map(b=>({date:clean(b.date),start:clean(b.start),end:clean(b.end),
      ...(b?.executionType!==undefined||b?.workType!==undefined?{executionType:clean(b.executionType||b.workType)}:{}),
      execLoc:clean(b.execLoc||b.executionLocation||b.location||'HQ')||'HQ',slotComment:clean(b.slotComment||b.comment)})),
    comment:clean(body?.comment)
  });
  const email=clean(identity.email).toLowerCase(),role='Manager',exp=Date.now()+60000;
  const signature=signPlanningCommit(planningCommitPayload(email,role,chk.auditId,exp,planningPayloadJson));
  return{ok:true,action:GAS_WRITE_URL,fields:{action:'externalplanningworkspace',mode:'commit',email,role,auditId:chk.auditId,exp:String(exp),planningPayload:planningPayloadJson,signature}};
}
async function handlePlanningCommitHandoff(req,res){
  const identity=await sessionIdentity(req);if(!identity)return sendJson(res,401,{ok:false,error:'SESSION_REQUIRED'});
  if(!['manager','auditor'].includes(clean(identity.role).toLowerCase()))return sendJson(res,403,{ok:false,error:'ROLE_FORBIDDEN'});
  let body={};try{body=JSON.parse(await readRaw(req,65536)||'{}');}catch{return sendJson(res,400,{ok:false,error:'BAD_JSON'});}
  const chk=validPlanningBody(body);if(!chk.ok)return sendJson(res,400,{ok:false,error:chk.error});
  const started=Date.now();
  try{
    const r=await fetch('http://127.0.0.1:'+INNER_PORT+'/api/v1/planning/direct-commit',{method:'POST',headers:{'content-type':'application/json',cookie:SESSION_COOKIE+'='+issueSession(identity)},body:JSON.stringify(body)}),out=await r.json();
    if(!r.ok||!out||out.success!==true)return sendJson(res,r.status||409,{ok:false,error:out?.error||'DIRECT_COMMIT_BLOCKED',detail:out?.detail||out?.message||out?.error||'DIRECT_COMMIT_EMPTY',result:out||{success:false,error:'DIRECT_COMMIT_EMPTY'},bridgeRoundTripMs:Date.now()-started,configMarker:configMarker(),writeOwner:'CLOUD_RUN_DIRECT_SHEETS_MANAGER_PLAN'});
    return sendJson(res,200,{ok:true,result:out,gasRoundTripMs:0,verifyMs:0,bridgeRoundTripMs:Date.now()-started,configMarker:configMarker(),writeOwner:'CLOUD_RUN_DIRECT_SHEETS_MANAGER_PLAN'});
  }catch(err){return sendJson(res,502,{ok:false,error:'PLANNING_DIRECT_COMMIT_FAILED',detail:clean(err&&err.message||err),bridgeRoundTripMs:Date.now()-started});}
}
const ROTATION_CACHE_TTL_MS=5*60*1000;
const rotationReadCache=new Map(),rotationReadInflight=new Map();
function rotationCacheKey(auditId,auditorEmail){return clean(auditId)+'|'+clean(auditorEmail).toLowerCase()}
async function canonicalRotationReadUncached(identity,auditId,auditorEmail){const started=Date.now(),u=new URL('http://127.0.0.1:'+INNER_PORT+'/api/v1/planning/rotation-direct');u.searchParams.set('auditId',clean(auditId));u.searchParams.set('auditorEmail',clean(auditorEmail).toLowerCase());const r=await fetch(u,{method:'GET',headers:{cookie:SESSION_COOKIE+'='+issueSession(identity)},redirect:'manual'}),raw=await r.text();let out;try{out=JSON.parse(raw)}catch{throw new Error('ROTATION_DIRECT_NON_JSON_'+r.status)}if(!r.ok||out.success===false)throw new Error(out.detail||out.message||out.error||('ROTATION_DIRECT_HTTP_'+r.status));out.__bridgeTiming={fetchMs:Date.now()-started,bodyMs:0,totalMs:Date.now()-started};return out;}
async function canonicalRotationRead(identity,auditId,auditorEmail){
  const key=rotationCacheKey(auditId,auditorEmail),now=Date.now(),hit=rotationReadCache.get(key);
  if(hit&&hit.expiresAt>now)return {...hit.value,__rotationCache:'HIT'};
  if(hit)rotationReadCache.delete(key);
  if(rotationReadInflight.has(key))return rotationReadInflight.get(key);
  const pending=canonicalRotationReadUncached(identity,auditId,auditorEmail).then(out=>{
    if(out&&out.success!==false)rotationReadCache.set(key,{value:out,expiresAt:Date.now()+ROTATION_CACHE_TTL_MS});
    return {...out,__rotationCache:'MISS'};
  }).finally(()=>rotationReadInflight.delete(key));
  rotationReadInflight.set(key,pending);
  return pending;
}
async function handlePlanningRotation(req,res,u){const identity=await sessionIdentity(req);if(!identity)return sendJson(res,401,{ok:false,error:'SESSION_REQUIRED'});if(!['manager','auditor'].includes(clean(identity.role).toLowerCase()))return sendJson(res,403,{ok:false,error:'ROLE_FORBIDDEN'});const auditId=clean(u.searchParams.get('auditId')),auditorEmail=clean(u.searchParams.get('auditorEmail')).toLowerCase();if(!auditId||!auditorEmail)return sendJson(res,400,{ok:false,error:'ROTATION_REQUIRED_FIELDS_MISSING'});if(clean(identity.role).toLowerCase()==='auditor'&&auditorEmail!==clean(identity.email).toLowerCase())return sendJson(res,403,{ok:false,error:'AUDITOR_CANNOT_CHECK_OTHER_AUDITOR'});try{const out=await canonicalRotationRead(identity,auditId,auditorEmail);return sendJson(res,out&&out.success===false?409:200,out);}catch(err){return sendJson(res,500,{ok:false,error:'ROTATION_READ_BRIDGE_FAILED',detail:clean(err&&err.message||err)});}}
function planningHtml(auditId,identity){
  const batchDraft=arguments[2]===true;
  const readjust=arguments[3]===true;
  const id=JSON.stringify(clean(auditId)).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const actorRoleJson=JSON.stringify(clean(identity?.role||'Manager')),actorEmailJson=JSON.stringify(clean(identity?.email||'').toLowerCase());
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AMS - Planning 2.0</title><style>
  body{font-family:system-ui;margin:0;background:#f4f5f7;color:#111827}header{background:#111827;color:white;padding:14px 22px;display:flex;gap:14px;align-items:center}header button{background:white;border:0;border-radius:6px;padding:7px 10px;cursor:pointer}main{padding:20px;max-width:1400px;margin:auto}.muted{color:#6b7280;font-size:12px}.hero,.panel{background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;margin-bottom:12px}.hero{display:grid;grid-template-columns:2fr 1fr 1.4fr 1.4fr 1fr 1.2fr;gap:14px}.label{font-size:11px;text-transform:uppercase;color:#6b7280}.value{font-weight:650;margin-top:3px}.grid{display:grid;grid-template-columns:360px 1fr;gap:12px}.field{margin:10px 0}.field label{display:block;font-size:12px;font-weight:600;margin-bottom:5px}select,input,textarea{box-sizing:border-box;width:100%;padding:8px;border:1px solid #d1d5db;border-radius:6px;background:white}.row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.status{font-size:12px;margin:6px 0 12px}.warningBox{display:none;background:#fffbeb;color:#92400e;border:1px solid #fde68a;border-radius:7px;padding:8px 10px;margin:8px 0;font-size:12px}.err{color:#b91c1c}.ok{color:#166534}.warn{color:#92400e}.weekdays,.days{display:grid;grid-template-columns:repeat(7,minmax(100px,1fr));gap:6px}.weekdays{margin:10px 0 6px}.weekdayHead{text-align:center;font-size:12px;font-weight:700;color:#475569;padding:4px}.day.empty{visibility:hidden;cursor:default}.day{border:1px solid #e5e7eb;border-radius:7px;padding:8px;min-height:70px;background:#fff;cursor:pointer}.day.yes{background:#f0fdf4}.day.partial{background:#fffbeb}.day.no{background:#fff7ed}.day.selected,.day.yes.selected,.day.partial.selected,.day.no.selected{background:#bfdbfe!important;border:3px solid #1d4ed8!important;box-shadow:0 0 0 1px #fff inset!important}.day.selected .d{color:#1d4ed8;font-weight:800}.day .d{font-weight:650;font-size:12px}.day .s{font-size:11px;color:#6b7280;margin-top:4px}.pill{display:inline-block;padding:2px 6px;border-radius:999px;background:#fee2e2;font-size:11px;margin:2px}.slotList{margin:10px 0}.slotItem{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;border:1px solid #e5e7eb;border-radius:7px;padding:7px 9px;margin:5px 0;font-size:12px}.slotItem button{border:0;background:transparent;cursor:pointer}.actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}.primary{background:#2563eb;color:white;border:0;border-radius:7px;padding:9px 14px;cursor:pointer}.primary:disabled{opacity:.45;cursor:default}.secondary{background:white;border:1px solid #d1d5db;border-radius:7px;padding:9px 14px;cursor:pointer}.grid{grid-template-columns:minmax(480px,580px) minmax(0,1fr);align-items:start}.leftPanel{max-height:calc(100vh - 185px);overflow-y:auto;overflow-x:hidden;position:relative}.calendarPanel{max-height:calc(100vh - 185px);overflow:auto}.calendarToolbar{position:sticky;top:-14px;z-index:4;background:white;padding:14px 0 8px;border-bottom:1px solid #eef2f7}.actionsSticky{position:sticky;bottom:-14px;background:white;padding:10px 0 2px;margin-top:10px;border-top:1px solid #eef2f7;z-index:4}.compositionPanel20{margin-top:12px;padding:12px;border:1px solid #cbd5e1;border-radius:9px;background:#f8fafc}.compositionHead20{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:10px}.compositionModes20{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}.compositionModes20 label{display:flex;align-items:center;gap:8px;cursor:pointer;padding:10px;border:1px solid #cbd5e1;border-radius:7px;background:white;font-size:12px;min-width:0}.compositionModes20 label:has(input:checked){border-color:#2563eb;background:#eff6ff}.compositionPanel20 input[type="radio"]{width:auto;min-width:16px;flex:none;margin:0;accent-color:#2563eb}.compositionTable20{border-collapse:collapse;width:100%;font-size:12px;margin-bottom:12px}.compositionTable20 th,.compositionTable20 td{padding:7px 5px;border-bottom:1px solid #e2e8f0;text-align:left}.compositionTable20 th{color:#475569;font-size:11px}.compositionScopeSelect20{display:grid;gap:5px;font-weight:600;font-size:12px;margin:10px 0}.compositionHint20{line-height:1.5}.compositionWriterNotice20{color:#92400e;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:8px;font-size:12px}.compositionBlock20{margin:8px 0;padding:8px;border:1px solid #e2e8f0;border-radius:6px}.compositionHoursGrid20{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.compositionHoursGrid20 label{display:flex;align-items:center;gap:4px}.compositionHoursGrid20 input{width:72px}.legacySlotEditor{display:none}.slotsTitle{display:flex;align-items:center;justify-content:space-between;margin:12px 0 6px}.slotList{display:flex;flex-direction:column;gap:7px;margin:0}.slotItem{display:block;border:1px solid #dbe3ee;border-radius:8px;padding:8px;background:#fbfdff;font-size:12px}.slotTop{display:grid;grid-template-columns:80px 62px 62px 72px minmax(90px,1fr) 40px 20px 24px 20px;gap:4px;align-items:end;min-width:0}.slotTop>*{min-width:0}.slotTop input,.slotTop select{width:100%;min-width:0}.slotMeta{display:grid;grid-template-columns:58px minmax(0,1fr);gap:6px 8px;align-items:center;margin-top:6px;min-width:0}.slotItem input,.slotItem select{padding:6px;font-size:12px}.slotDate{font-weight:650;align-self:center}.slotHours{text-align:right;font-weight:700;align-self:center}.slotRemove{border:0;background:transparent;cursor:pointer;font-size:18px;line-height:1;padding:4px}.slotGps a{text-decoration:none;font-size:16px}.slotShort{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#64748b}.slotCommentInput{grid-column:1/-1}.slotColLabel{font-size:10px;color:#64748b;text-transform:uppercase;display:block;margin-bottom:2px}.emptySlots{padding:8px;color:#64748b;border:1px dashed #cbd5e1;border-radius:8px}.contextBody{white-space:pre-line}.devLogSession{margin:0 0 8px}@media(max-width:900px){.hero,.grid{grid-template-columns:1fr}.days{grid-template-columns:repeat(2,1fr)}.slotTop{grid-template-columns:80px 62px 62px 72px minmax(90px,1fr) 40px 20px 24px 20px}}
  .backToGrid{display:inline-flex;align-items:center;text-decoration:none;background:#fff;color:#215782;border:1px solid #b4c1d1;border-radius:6px;padding:7px 11px;font-weight:600;margin-bottom:10px}.backToGrid:hover{background:#eaf2ff}.backToGrid:focus-visible{outline:2px solid #2563eb;outline-offset:2px} .constraintsPanel20{margin:12px 0;border:1px solid #dbe3eb;border-radius:8px;padding:12px;background:#fff}
 .constraintsPanel20 h2{margin:0 0 8px;font-size:15px}
 .constraintsPanel20 section+section{border-top:1px solid #e6edf2;margin-top:8px;padding-top:8px}
 .constraintsPanel20 h3{margin:0 0 4px;font-size:13px}
 .constraintsPanel20 dl{display:grid;grid-template-columns:minmax(95px,1fr) minmax(0,2fr);gap:4px 10px;margin:0;font-size:12px}
 .constraintsPanel20 dt{font-weight:600}.constraintsPanel20 dd{margin:0;overflow-wrap:anywhere}
 .constraintsPanel20 .constraintBlock20{margin:0 0 10px;padding:8px;background:#fff1f2;color:#8f2332;border-radius:5px;font-size:13px}
  body.readjust20 #legacySlotEditor,body.readjust20 #companyPlanningSet,body.readjust20 #relatedAudits,
  body.readjust20 #compositionPanel20,body.readjust20 #visitCompositionLink,body.readjust20 #slotList,
  body.readjust20 #slotsTitle,body.readjust20 #saveBlockReason,body.readjust20 .actionsSticky,
  body.readjust20 #executionException,body.readjust20 #hoursSummary,body.readjust20 #offsiteSummary{display:none!important}
  #readjustPanel20 h2{margin:0 0 8px;font-size:16px} #readjustPanel20 form label{display:inline-block;margin-right:8px}
 </style></head><body><header><button class="backToGrid" id="backButton" onclick="if(window.opener&&!window.opener.closed)window.close();else location.href='/'">← Back to grid</button><strong>Planning 2.0</strong><span class="muted" style="color:#cbd5e1">scope planning</span></header><main>
  <div id="status" class="status">Loading planning data…</div>
  ${readjust?'<section class="panel" id="readjustPanel20"><h2>Readjust audit</h2><p>Change the start time or location. The auditor, dates, duration and audit status stay the same.</p><form></form><p role="status">Loading the current booking…</p></section>':''}
  <details id="devLogSession" class="devLogSession"><summary><strong>DEV log session</strong></summary><pre id="devLog" style="white-space:pre-wrap;font-size:12px;max-height:180px;overflow:auto;margin:8px 0 0;padding:8px;border:1px solid #ddd;border-radius:6px;background:#fafafa">Planning 2.0 DEV diagnostics active.</pre></details>
  <section class="hero"><div><div class="label">Company</div><div id="company" class="value">—</div><div id="geo" class="muted"></div></div><div><div class="label">Status</div><div id="auditStatus" class="value">—</div></div><div><div class="label">Planning window</div><div id="window" class="value">—</div><div id="preferredMonths" class="muted"></div></div><div><div class="label">Scopes</div><div id="scopes" class="value">—</div></div><div><div class="label">Required</div><div id="requiredHours" class="value">—</div><div id="plannedHours" class="muted"></div></div><div><div class="label">Preassigned</div><div id="preassigned" class="value">—</div></div></section>
  <div class="grid"><section class="panel leftPanel"><div class="field"><label>Auditor</label><select id="auditor"><option value="">Select auditor</option></select></div><div id="auditorMeta" class="muted" hidden></div><div id="rotationMeta" class="muted" hidden></div><div id="planningConstraints" class="constraintsPanel20" style="display:none"></div><details id="companyContextCard" class="contextCard"><summary>Company details</summary><div id="companyContext" class="muted contextBody"></div></details><div id="warnings" class="warningBox"></div><div id="relatedAudits" class="warningBox"></div><div id="companyPlanningSet" class="warningBox" style="display:none"></div><div class="legacySlotEditor"><div class="field"><label>Date</label><input id="date" type="date"></div><div class="row"><div class="field"><label>Start</label><input id="start" type="time" value="09:00" step="900" list="quarterHours"></div><div class="field"><label>End</label><input id="end" type="time" value="17:00" step="900" list="quarterHours"></div><div class="field"><label>Work type</label><select id="executionType"><option value="ONSITE">On-site</option><option value="OFFSITE">Off-site</option></select></div><div class="field"><label>Location</label><select id="location"><option value="HQ">HQ</option></select></div></div><div class="field"><label>Slot comment</label><textarea id="comment" rows="3"></textarea></div></div><div id="hoursSummary" class="muted" style="margin-top:8px"></div><div id="offsiteSummary" class="muted" style="margin-top:4px"></div><div id="executionException" class="warningBox" style="display:none"><label><input id="executionExceptionApproved" type="checkbox"> ECAS approval confirmed for planning after the execution deadline</label></div><div id="visitCompositionLink" class="compositionPanel20" aria-label="Multi-scope planning" style="display:none"></div><div class="slotsTitle"><strong>Planned slots</strong><span class="muted">Edit each block directly</span></div><div id="slotList" class="slotList"></div><div id="saveBlockReason" class="warningBox" role="status" hidden></div><div class="actions actionsSticky"><button class="secondary" onclick="if(window.opener&&!window.opener.closed)window.close();else location.href='/'">Cancel</button><button id="save" class="primary" disabled>Save planning</button></div></section>
  <datalist id="quarterHours"><option value="06:00"><option value="06:15"><option value="06:30"><option value="06:45"><option value="07:00"><option value="07:15"><option value="07:30"><option value="07:45"><option value="08:00"><option value="08:15"><option value="08:30"><option value="08:45"><option value="09:00"><option value="09:15"><option value="09:30"><option value="09:45"><option value="10:00"><option value="10:15"><option value="10:30"><option value="10:45"><option value="11:00"><option value="11:15"><option value="11:30"><option value="11:45"><option value="12:00"><option value="12:15"><option value="12:30"><option value="12:45"><option value="13:00"><option value="13:15"><option value="13:30"><option value="13:45"><option value="14:00"><option value="14:15"><option value="14:30"><option value="14:45"><option value="15:00"><option value="15:15"><option value="15:30"><option value="15:45"><option value="16:00"><option value="16:15"><option value="16:30"><option value="16:45"><option value="17:00"><option value="17:15"><option value="17:30"><option value="17:45"><option value="18:00"><option value="18:15"><option value="18:30"><option value="18:45"><option value="19:00"></datalist>
  <section class="panel calendarPanel"><div class="calendarToolbar"><div style="display:flex;justify-content:space-between;align-items:center"><strong>Availability</strong><span id="timing" class="muted"></span></div><div style="display:flex;justify-content:center;gap:8px;align-items:center;margin:8px 0"><button id="prevWindow" class="secondary" type="button">‹ Earlier</button><button id="todayWindow" class="secondary" type="button">Today</button><span id="windowLabel" class="muted"></span><button id="nextWindow" class="secondary" type="button">Later ›</button></div></div><div id="weekdays" class="weekdays"></div><div id="availability" class="days"></div></section></div>
  </main><script>(function(){const auditId=${id},actorRole=${actorRoleJson},actorEmail=${actorEmailJson},batchDraft=${JSON.stringify(batchDraft)};if(batchDraft)document.querySelector('#save').textContent='Add to batch';let model=null,draftBlocks=[],calendarAnchor='',saveCompleted=false,saveOutcomeBlocked20=false,visitAuditIds=new Set();let composition20=null,auditorUidMap20=new Map(),auditorUidContextState20=actorRole.toLowerCase()==='manager'?'PENDING':'READY',auditorUidContextPromise20=null;${multiScopePlanningParity20.toString()};${classifyPlanningSaveResponse20.toString()};${handlePlanningSaveResponse20.toString()};const CALENDAR_WINDOW_DAYS=70,CALENDAR_SHIFT_DAYS=28;const q=s=>document.querySelector(s);function devLog(event,data){const el=q('#devLog');if(!el)return;const ts=new Date().toLocaleTimeString();let detail='';try{detail=typeof data==='string'?data:JSON.stringify(data)}catch(e){detail=String(data)}el.textContent+='\\n'+ts+' '+event+(detail?' '+detail:'');el.scrollTop=el.scrollHeight}function txt(id,v){q(id).textContent=(v===undefined||v===null||v==='')?'—':String(v)}function setStatus(msg,cls){q('#status').textContent=msg;q('#status').className='status '+(cls||'')}function scopeBlockKey20(b){return String(b.date)+'|'+String(b.start)+'|'+String(b.end)}
 ${readjust?`document.body.classList.add('readjust20');
 document.getElementById('auditor').disabled=true;
 document.getElementById('availability').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();},true);
 document.getElementById('availability').addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 (${mountPlanningReadjustPanel20.toString()})(auditId,date=>{
  if(date){calendarAnchor=date;if(model)renderAvailability();}
 },()=>{
  void loadWorkspace20();
  if(window.opener&&!window.opener.closed)window.opener.postMessage({type:'AMS_PLANNING_SAVED',auditId,reloadGrid:true,
   commitStatus:'COMMITTED',projectionStatus:'PROJECTED'},location.origin);
 });`:''}
function isGroupedPlanning20(){return composition20?.mode==='GROUPED';}
function editingScopes20(){
 const c=composition20;
 return !c?[]:isGroupedPlanning20()?c.scopes.filter(o=>c.scopeGroups[c.groupIndex].obligationIds.includes(o.obligationId)):c.scopes;
}
function captureGroup20(){
 const c=composition20;
 if(!isGroupedPlanning20())return;
 const allocation=scopeAllocationDraft20(),auditorEmail=q('#auditor').value;
 c.groupDrafts[c.groupIndex]={obligationIds:c.scopeGroups[c.groupIndex].obligationIds,
  auditorUid:c.auditorIds.get(auditorEmail)||'',auditorEmail,
  blocks:draftBlocks.map(({_autoCombined20,...block})=>block),scopeAllocations:allocation?.allocations||[],
  executionExceptionApproved:q('#executionExceptionApproved').checked,
  manual:c.manual,ready:allocation?.ok===true&&scopeOffsiteValid20()};
}
function loadGroup20(index){
 const c=composition20,group=c.scopeGroups[index],saved=c.groupDrafts[index];
 c.groupIndex=index;c.selectedScope=group.obligationIds[0];c.manual=saved?.manual??null;
 draftBlocks=(saved?.blocks||[]).map(block=>({...block}));
 if(saved)q('#auditor').value=saved.auditorEmail;
 q('#executionExceptionApproved').checked=saved?.executionExceptionApproved===true;
 calendarAnchor='';q('#date').value='';q('#comment').value='';
 renderDraft();verifyScopeAuditor20();loadRotation();
}
function scopeAllocationDraft20(){
 if(!composition20?.scopes)return null;
 return multiScopePlanningParity20({scopes:editingScopes20(),blocks:draftBlocks,allocations:composition20.manual,allowSingleScope:isGroupedPlanning20()});
}
function compositionDate20(raw){
 const x=String(raw||'').trim(),eu=/^(\\d{2})[./-](\\d{2})[./-](\\d{4})$/.exec(x);
 const iso=eu?eu[3]+'-'+eu[2]+'-'+eu[1]:x;
 if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(iso))return '';
 const d=new Date(iso+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===iso?iso:'';
}
function saveActiveScopeDraft20(){
 if(composition20?.mode!=='SEPARATELY'||!composition20.selectedScope)return;
 composition20.separateDrafts.set(composition20.selectedScope,{
  blocks:draftBlocks.map(b=>({...b})),auditorEmail:q('#auditor').value
 });
}
function separateVisitsDraft20(){
 saveActiveScopeDraft20();
 return composition20.scopes.map(o=>({
  obligationId:o.obligationId,
  auditorEmail:composition20.separateDrafts.get(o.obligationId)?.auditorEmail||'',
  blocks:composition20.separateDrafts.get(o.obligationId)?.blocks||[]
 }));
}
function scopeOffsiteValid20(){
 if(!composition20?.scopes?.length)return true;
 if(composition20.mode==='TOGETHER'||isGroupedPlanning20()){
  const allocation=scopeAllocationDraft20();
  if(!allocation?.ok)return false;
  const offsite=new Set(draftBlocks.filter(b=>String(b.executionType||'ONSITE').toUpperCase()==='OFFSITE').map(scopeBlockKey20));
  if(draftBlocks.some(b=>offsite.has(scopeBlockKey20(b))&&String(b.execLoc||'').trim()))return false;
  return editingScopes20().every(scope=>{
   const minutes=allocation.allocations.filter(a=>a.obligationId===scope.obligationId&&offsite.has(a.blockId))
    .reduce((n,a)=>n+a.minutes,0);
   return minutes<=Math.round(Number(scope.maxOffsiteHours||0)*60);
  });
 }
 if(composition20.mode==='SEPARATELY')return separateVisitsDraft20().filter(v=>v.obligationId===composition20.selectedScope).every(v=>{
  const scope=composition20.scopes.find(x=>x.obligationId===v.obligationId);
  return (v.blocks||[]).filter(b=>String(b.executionType||'ONSITE').toUpperCase()==='OFFSITE')
   .reduce((n,b)=>n+hhmm(b.end)-hhmm(b.start),0)<=Math.round(Number(scope?.maxOffsiteHours||0)*60);
 });
 return false;
}
function scopePlanningValid20(){
 if(!composition20)return true;
 if(!composition20.scopes?.length||!composition20.sourceRevision)return false;
 const qualificationKey=[composition20.mode,composition20.selectedScope,String(q('#auditor').value||'').trim().toLowerCase(),composition20.sourceRevision].join('|');
 if(composition20.qualification?.key!==qualificationKey||composition20.qualification.ok!==true)return false;
 if(isGroupedPlanning20()){
  captureGroup20();
  const draft=composition20.groupDrafts[composition20.groupIndex];
  return composition20.writeGrouped&&draft?.ready&&Boolean(draft.auditorUid)&&draft.blocks.length>0;
 }
 if(composition20.mode==='TOGETHER')
  return composition20.writeTogether===true&&scopeAllocationDraft20()?.ok===true&&scopeOffsiteValid20();
 if(composition20.mode!=='SEPARATELY'||composition20.writeSeparate!==true||composition20.requiredTogetherPairs?.length>0)return false;
 const selected=separateVisitsDraft20().find(v=>v.obligationId===composition20.selectedScope);
 if(!selected)return false;
 const visits=[selected],locs=new Set((model?.data?.audit?.locations||[]).map(x=>String(x.code||x.name)));
 const auditors=new Map((model?.data?.audit?.candidateAuditors||[]).map(a=>[a.email,a]));
 const occupied=new Map();
 for(const visit of visits){
  const scope=composition20.scopes.find(x=>x.obligationId===visit.obligationId);
  const from=compositionDate20(scope.windowFrom),to=compositionDate20(scope.windowTo);
  if(!from||!to||from>to||![true,false].includes(scope.recurring)||scope.recurring===true&&!compositionDate20(scope.effectiveExpiry))return false;
  const auditor=auditors.get(visit.auditorEmail);
  if(!auditor||auditor.hardBlockQualification||auditor.ineligible||!visit.blocks.length)return false;
  const minutes=visit.blocks.reduce((n,b)=>n+hhmm(b.end)-hhmm(b.start),0);
  if(minutes!==Math.round(scope.requiredHours*60)||!scopeOffsiteValid20())return false;
  for(const b of visit.blocks){
   if(b.date<from||b.date>to||hhmm(b.start)<480||hhmm(b.end)>1080||
     hhmm(b.end)<=hhmm(b.start)||!['ONSITE','OFFSITE'].includes(String(b.executionType||'ONSITE'))||
     (String(b.executionType||'ONSITE')==='ONSITE'?!locs.has(String(b.execLoc)):String(b.execLoc||'').trim()!==''))return false;
   const key=visit.auditorEmail+'|'+b.date,prior=occupied.get(key)||[];
   if(prior.some(p=>hhmm(b.start)<hhmm(p.end)&&hhmm(p.start)<hhmm(b.end)))return false;
   prior.push(b);occupied.set(key,prior);
  }
 }
 return true;
}
async function verifyScopeAuditor20(){
 const c=composition20;
 if(!c?.scopes?.length)return;
 const email=String(q('#auditor').value||'').trim().toLowerCase(),
  key=[c.mode,c.selectedScope,email,c.sourceRevision].join('|'),
  uid=c.auditorIds?.get(email);
 c.qualification={key,ok:false,loading:Boolean(uid)};
 validate();
 if(!uid)return;
 try{
  const url='/api/v1/manager/model-c-visit-preview?auditId='+encodeURIComponent(auditId)+
   '&auditorUid='+encodeURIComponent(uid);
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
  const payload=await response.json();
  if(!response.ok||payload.sourceRevisionAtomic!==c.sourceRevision||payload.qualification?.checked!==true)
   throw Error('CANONICAL_AUDITOR_QUALIFICATION_NOT_VERIFIED');
  const qf=payload.qualification;
  const scope=c.scopes.find(x=>x.obligationId===c.selectedScope);
  const missing=new Set((qf.missingScopeCodes||[]).map(x=>String(x).toLowerCase()));
  const ok=c.mode==='GROUPED'?qf.active===true&&qf.role==='AUDITOR'&&editingScopes20().every(o=>!missing.has(String(o.scopeCode).toLowerCase())):
   c.mode==='TOGETHER'?qf.qualifiedForAllScopes===true:
   c.mode==='SEPARATELY'&&qf.active===true&&qf.role==='AUDITOR'&&
    !!scope&&!missing.has(String(scope.scopeCode).toLowerCase());
  if(composition20!==c||c.qualification?.key!==key||String(q('#auditor').value||'').trim().toLowerCase()!==email)return;
  c.qualification={key,ok,loading:false,missingScopeCodes:[...missing]};
  if(!ok)setStatus('Auditor is not canonically qualified for the selected Model C scope(s).','err');
 }catch(error){
  if(composition20!==c||c.qualification?.key!==key)return;
  c.qualification={key,ok:false,loading:false};
  setStatus('Canonical Model C auditor qualification could not be verified. Save is blocked.','err');
 }
 validate();
}
function switchScopeDraft20(obligationId){
 if(!composition20||composition20.mode!=='SEPARATELY'||!composition20.scopes.some(o=>o.obligationId===obligationId))return;
 saveActiveScopeDraft20();
 composition20.selectedScope=obligationId;
 const saved=composition20.separateDrafts.get(obligationId)||{blocks:[],auditorEmail:''};
 draftBlocks=saved.blocks.map(b=>({...b}));
 const email=saved.auditorEmail;
 q('#auditor').value=email&&[...q('#auditor').options].some(o=>o.value===email)?email:'';
 calendarAnchor='';q('#date').value='';q('#comment').value='';
 renderDraft();verifyScopeAuditor20();
}
function switchMode20(mode){
 if(!composition20||!['TOGETHER','SEPARATELY','GROUPED'].includes(mode)||composition20.mode===mode||mode==='SEPARATELY'&&composition20.requiredTogetherPairs?.length>0||mode==='TOGETHER'&&(composition20.scopes.length<2||composition20.partialLineage===true))return;
 if(mode==='GROUPED'&&!composition20.writeGrouped)return;
 if(isGroupedPlanning20())captureGroup20();
 else if(composition20.mode==='SEPARATELY')saveActiveScopeDraft20();
 else {composition20.togetherDraft=draftBlocks.map(b=>({...b}));composition20.togetherManual=composition20.manual?composition20.manual.map(a=>({...a})):null;composition20.togetherAuditorEmail=q('#auditor').value;}
 composition20.mode=mode;composition20.manual=mode==='TOGETHER'?(composition20.togetherManual?composition20.togetherManual.map(a=>({...a})):null):null;
 if(mode==='GROUPED'){loadGroup20(composition20.groupIndex);return;}
 if(mode==='SEPARATELY'){
  composition20.selectedScope=composition20.scopes[0].obligationId;
  const saved=composition20.separateDrafts.get(composition20.selectedScope)||{blocks:[],auditorEmail:q('#auditor').value};
  draftBlocks=saved.blocks.map(b=>({...b}));
  q('#auditor').value=saved.auditorEmail&&[...q('#auditor').options].some(o=>o.value===saved.auditorEmail)?saved.auditorEmail:'';
 }else {draftBlocks=composition20.togetherDraft.map(b=>({...b}));const email=composition20.togetherAuditorEmail;q('#auditor').value=email&&[...q('#auditor').options].some(o=>o.value===email)?email:'';}
 calendarAnchor='';q('#date').value='';q('#comment').value='';
 renderDraft();verifyScopeAuditor20();
}
function renderScopePlanning20(){
 const box=q('#visitCompositionLink');
 if(!composition20?.scopes?.length)return;
 const mode=composition20.mode,grouped=isGroupedPlanning20(),result=mode==='TOGETHER'||grouped?scopeAllocationDraft20():null;
 if(grouped)captureGroup20();
 const separate=mode==='SEPARATELY'?separateVisitsDraft20():[];
 const hour=n=>(n/60).toFixed(2)+' h';
 const rows=composition20.scopes.map(scope=>{
  const groupDraft=grouped?composition20.groupDrafts[composition20.scopeGroups.findIndex(g=>g.obligationIds.includes(scope.obligationId))]:null;
  const planned=grouped?(groupDraft?.scopeAllocations||[]).filter(a=>a.obligationId===scope.obligationId).reduce((n,a)=>n+a.minutes,0):mode==='TOGETHER'?(result?.scopes.find(x=>x.obligationId===scope.obligationId)?.plannedMinutes||0):
   (separate.find(v=>v.obligationId===scope.obligationId)?.blocks||[]).reduce((n,b)=>n+Math.max(0,hhmm(b.end)-hhmm(b.start)),0);
  const required=Math.round(scope.requiredHours*60),remaining=required-planned;
  return '<tr><td><strong>'+escHtml(scope.scopeCode)+'</strong></td><td>'+hour(required)+'</td><td>'+hour(planned)+'</td><td class="'+(remaining===0?'scopeComplete20':'scopePending20')+'">'+(remaining===0?'✓ Complete':hour(remaining)+' remaining')+'</td></tr>';
 }).join('');
 let controls='';
 if(mode==='TOGETHER'||grouped){
  controls='<p class="muted compositionHint20">Select days in the calendar. Hours are allocated automatically; adjust the scope hours below if needed.</p>';
  for(const block of draftBlocks){
   const id=scopeBlockKey20(block),duration=Math.max(0,hhmm(block.end)-hhmm(block.start));
   const plannedForBlock=result?.allocations.filter(x=>x.blockId===id).reduce((n,x)=>n+x.minutes,0)||0;
   controls+='<div class="compositionBlock20"><strong>'+escHtml(block.date)+' · '+escHtml(block.start)+'–'+escHtml(block.end)+'</strong><span class="muted">'+hour(duration)+' total</span>';
   controls+='<div class="compositionHoursGrid20">';
   for(const scope of editingScopes20()){
    const n=result?.allocations.find(a=>a.blockId===id&&a.obligationId===scope.obligationId)?.minutes||0;
    controls+='<label>'+escHtml(scope.scopeCode)+'<input aria-label="'+escHtml(scope.scopeCode)+' hours on '+escHtml(block.date)+'" class="scopeMinutes20" type="number" step="0.25" min="0" style="width:78px" value="'+(n/60).toFixed(2)+'" data-block="'+escHtml(id)+'" data-obligation="'+escHtml(scope.obligationId)+'"><span> h</span></label>';
   }
   controls+='</div><div class="muted">'+hour(plannedForBlock)+' allocated of '+hour(duration)+'</div></div>';
  }
 }else{
  const active=composition20.scopes.find(o=>o.obligationId===composition20.selectedScope);
  controls='<label class="compositionScopeSelect20">Plan scope <select id="compositionScope20">'+composition20.scopes.map(o=>
   '<option value="'+escHtml(o.obligationId)+'"'+(o.obligationId===composition20.selectedScope?' selected':'')+'>'+
   escHtml(o.scopeCode)+' · '+Number(o.requiredHours).toFixed(2)+' h</option>').join('')+'</select></label>'+
   '<p class="muted compositionHint20">Save only the selected scope. Other scopes remain Pending Planning and can be scheduled later, on different dates or with different auditors.</p>';
  if(active&&(!compositionDate20(active.windowFrom)||!compositionDate20(active.windowTo)||![true,false].includes(active.recurring)||active.recurring===true&&!compositionDate20(active.effectiveExpiry)))
   controls+='<p class="warningBox">The canonical Model C planning data for this scope is incomplete. Saving is blocked until verified.</p>';
 }
 if(grouped)controls='<label>Plan visit <select id="compositionGroup20">'+composition20.scopeGroups.map((group,index)=>
  '<option value="'+index+'"'+(index===composition20.groupIndex?' selected':'')+'>'+escHtml(group.scopeCodes.join(' + '))+'</option>').join('')+'</select></label>'+controls;
 if(!saveCompleted)q('#save').textContent=grouped?'Save this visit':mode==='SEPARATELY'?'Save selected scope':'Save combined visit';
 const writerEnabled=grouped?composition20.writeGrouped:mode==='TOGETHER'?composition20.writeTogether:composition20.writeSeparate;
 const totalRequired=composition20.scopes.reduce((n,o)=>n+Math.round(Number(o.requiredHours)*60),0);
 const totalPlanned=grouped?composition20.groupDrafts.filter(Boolean).flatMap(v=>v.blocks).reduce((n,b)=>n+Math.max(0,hhmm(b.end)-hhmm(b.start)),0):mode==='TOGETHER'?draftBlocks.reduce((n,b)=>n+Math.max(0,hhmm(b.end)-hhmm(b.start)),0):
  separate.reduce((n,v)=>n+v.blocks.reduce((m,b)=>m+Math.max(0,hhmm(b.end)-hhmm(b.start)),0),0);
 box.innerHTML='<div class="compositionHead20"><strong>Scope planning</strong><span class="muted">'+hour(totalPlanned)+' / '+hour(totalRequired)+'</span></div>'+
  '<div class="compositionModes20">'+(composition20.scopes.length>1&&!composition20.partialLineage?'<label><input type="radio" name="compositionMode20" value="TOGETHER"'+(mode==='TOGETHER'?' checked':'')+'> Together — one visit</label>':'')+
  (composition20.writeGrouped?'<label><input type="radio" name="compositionMode20" value="GROUPED"'+(grouped?' checked':'')+'> Separately — by scope group</label></div>':
  '<label><input type="radio" name="compositionMode20" value="SEPARATELY"'+(mode==='SEPARATELY'?' checked':'')+(composition20.requiredTogetherPairs?.length?' disabled title="Must_Audit_Together is YES in Config_Scope_Dependencies"':'')+'> Separately — one visit per scope</label></div>')+
  (composition20.requiredTogetherPairs?.length?'<p class="compositionWriterNotice20">Scopes must be audited together: '+escHtml(composition20.requiredTogetherPairs.map(r=>r.parentScopeCode+' + '+r.childScopeCode).join(', '))+' (Config_Scope_Dependencies: Must_Audit_Together = YES). Dependent scopes stay in one visit.</p>':'')+
  (composition20.addOnAssessments||[]).map(({scopeCode,decision})=>{
   const explanation={
    INITIAL_ADD_ON_WITH_VALID_PARENT:'Separate planning is possible. Save checks the parent certificate for the selected dates and locations.',
    FOLLOW_UP_REQUIRES_PARENT:'Plan together. A completed assessment was found in the audit history.',
    HISTORY_UNVERIFIED:'Confirm the first audit to check whether separate planning is possible.',
    PARENT_CERTIFICATE_UNVERIFIED:'Separate planning requires a parent certificate with a Valid until date covering the visit.',
    PARENT_REQUIRED:'Plan together under the configured scope rule.'
   }[decision];
   if(!explanation)return '';
   const evidenceLink=decision==='HISTORY_UNVERIFIED'&&Number.isSafeInteger(composition20.firstAddOnConfirmationRevision)?
    ' <button type="button" class="confirmFirstAddOn20" data-scope="'+escHtml(scopeCode)+'">Confirm first audit</button>':'';
   return '<p class="compositionWriterNotice20"><strong>'+escHtml(scopeCode)+'</strong> · '+escHtml(explanation)+evidenceLink+'</p>';
  }).join('')+
  '<table class="compositionTable20"><thead><tr><th>Scope</th><th>Required</th><th>Planned</th><th>Remaining</th></tr></thead><tbody>'+rows+'</tbody></table>'+
  controls+(writerEnabled?'':'<p class="compositionWriterNotice20">Saving is unavailable for this planning mode. You can review the proposed hours as a draft.</p>');
 box.querySelectorAll('[name="compositionMode20"]').forEach(input=>input.onchange=()=>switchMode20(input.value));
 bindFirstAddOnConfirmation20(box,composition20.firstAddOnConfirmationRevision);
 const groupSelector=box.querySelector('#compositionGroup20');
 if(groupSelector)groupSelector.onchange=()=>{captureGroup20();loadGroup20(Number(groupSelector.value));};
 const scopeSelector=box.querySelector('#compositionScope20');
 if(scopeSelector)scopeSelector.onchange=()=>switchScopeDraft20(scopeSelector.value);
 box.querySelectorAll('.scopeMinutes20').forEach(input=>input.onchange=()=>{
  const fields=[...box.querySelectorAll('.scopeMinutes20')];
  if(fields.some(field=>!Number.isFinite(Number(field.value))||Number(field.value)<0||Math.abs(Number(field.value)*4-Math.round(Number(field.value)*4))>0.000001)){
   setStatus('Enter hours in increments of 0.25 (15 minutes).','err');return;
  }
  const assignments=fields.map(field=>({
   blockId:field.dataset.block,obligationId:field.dataset.obligation,minutes:Math.round(Number(field.value)*60)
  })).filter(x=>x.minutes>0);
  composition20.manual=assignments;
  renderScopePlanning20();validate();
 });
}
async function loadAuditorUidContext20(){
 if(actorRole.toLowerCase()!=='manager')return{auditors:[]};
 if(!auditorUidContextPromise20){
  auditorUidContextPromise20=(async()=>{
   const response=await fetch('/api/v1/planning/visit-composition-editor-context',{credentials:'same-origin',cache:'no-store'}),
    data=await response.json();
   if(!response.ok||data?.success!==true||!Array.isArray(data.auditors))
    throw Error(data?.error||'Canonical auditor UID roster could not be verified');
   const byEmail=new Map(),seenIds=new Set();
   for(const auditor of data.auditors){
    const email=String(auditor.email||'').trim().toLowerCase(),uid=String(auditor.auditorId||'').trim();
    if(!email||!uid||byEmail.has(email)||seenIds.has(uid))
     throw Error('Canonical auditor UID roster is ambiguous');
    byEmail.set(email,uid);seenIds.add(uid);
   }
   auditorUidMap20=byEmail;
   for(const candidate of model?.data?.audit?.candidateAuditors||[])
    candidate.auditorId=byEmail.get(String(candidate.email||'').trim().toLowerCase())||'';
   auditorUidContextState20='READY';
   if(firestoreCalendar20)void loadRotation();
   return data;
  })().catch(error=>{
   auditorUidContextState20='FAILED';
   setStatus('Canonical auditor UID roster unavailable. Planning save is blocked. '+String(error?.message||error),'err');
   throw error;
  });
 }
 return auditorUidContextPromise20;
}
function bindFirstAddOnConfirmation20(box,revision){
 box.querySelectorAll('.confirmFirstAddOn20').forEach(button=>button.onclick=async()=>{
  if(!window.confirm('Confirm that this is the first '+button.dataset.scope+' audit for this company?'))return;
  button.disabled=true;
  try{
   const response=await fetch('/api/v1/manager/model-c-visit-preview?'+new URLSearchParams({auditId}),{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({scopeCode:button.dataset.scope,revision,confirmed:true})
   });
   if(!response.ok)throw Error('The confirmation could not be saved. Reopen the planning view and try again.');
   await loadScopePlanning20();
  }catch(error){setStatus(error.message,'err');button.disabled=false;}
 });
}
async function loadScopePlanning20(){
 const a=model?.data?.audit||{};
 const previous=String(a.planningJson||'').includes('"partialScopePlanning":true');
 const editorContextPromise=actorRole.toLowerCase()==='manager'?loadAuditorUidContext20():Promise.resolve(null);
 if(actorRole.toLowerCase()!=='manager'||((a.scopes||[]).length<2&&!previous)||
   String(a.status||'').toUpperCase().replace(/[\\s-]+/g,'_')!=='PENDING_PLANNING'){
  if(actorRole.toLowerCase()==='manager')editorContextPromise.then(()=>{renderAvailability();validate()}).catch(error=>{
   setStatus('Canonical auditor UID roster unavailable. Planning save is blocked. '+String(error?.message||error),'err');
   validate();
  });
  if(actorRole.toLowerCase()==='manager'&&firestoreCalendar20&&(a.scopes||[]).length===1&&
     String(a.status||'').toUpperCase().replace(/[\\s-]+/g,'_')==='PENDING_PLANNING'){
   const box=q('#visitCompositionLink');
   try{
    const response=await fetch('/api/v1/manager/model-c-visit-preview?'+new URLSearchParams({auditId}),
     {credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw Error('Add-on verification unavailable');
    const preview=await response.json(),assessment=preview.addOnAssessments?.[0];
    if(!assessment)return;
    box.style.display='block';
    const needsConfirmation=assessment.decision==='HISTORY_UNVERIFIED'&&Number.isSafeInteger(preview.firstAddOnConfirmationRevision);
    box.innerHTML=needsConfirmation?'<p>Separate planning requires confirmation that this is the first audit. <button type="button" class="confirmFirstAddOn20" data-scope="'+
     escHtml(assessment.scopeCode)+'">Confirm first audit</button></p>':{
      INITIAL_ADD_ON_WITH_VALID_PARENT:'First add-on confirmed. Save checks the parent certificate for the selected dates.',
      FOLLOW_UP_REQUIRES_PARENT:'An earlier completed audit was found. Plan together with the parent scope.',
      PARENT_CERTIFICATE_UNVERIFIED:'Separate planning requires a parent certificate with a Valid until date covering the visit.'
     }[assessment.decision]||'';
    bindFirstAddOnConfirmation20(box,preview.firstAddOnConfirmationRevision);
   }catch(error){setStatus(error.message,'err')}
  }
  return;
 }
 const box=q('#visitCompositionLink');box.style.display='block';box.textContent='Loading Model C scope hours…';composition20={mode:'LOADING'};validate();
 try{
  const [previewResponse,editorContext]=await Promise.all([
   fetch('/api/v1/manager/model-c-visit-preview?auditId='+encodeURIComponent(auditId),{credentials:'same-origin',cache:'no-store'}),
   editorContextPromise]);
  const previewData=await previewResponse.json();
  if(!previewResponse.ok)throw Error([previewData.error||'Model C read unavailable',previewData.diagnostic].filter(Boolean).join(' · '));
  const payload=[previewData,editorContext];
  const preview=payload[0],scopes=(preview.obligations||[]).map(o=>({...o,requiredHours:Number(o.requiredHours),maxOffsiteHours:o.maxOffsiteHours!==null&&o.maxOffsiteHours!==undefined?Number(o.maxOffsiteHours):0}));
  if(!Array.isArray(preview.requiredTogetherPairs)||typeof preview.separateAllowed!=='boolean')throw Error('Canonical scope dependencies could not be verified');
  if(!preview.sourceEvidenceReady||preview.source?.status!=='Pending Planning'||!preview.sourceRevisionAtomic||
   scopes.length<(previous?1:2)||scopes.some(o=>!o.obligationId||!o.scopeCode||!(o.requiredHours>0)))
   throw Error('Canonical obligation source incomplete');
  // The legacy candidate list filters for every audit scope. Model C
  // Separately needs the full roster, then canonical per-scope qualification.
  const knownEmails=new Set((a.candidateAuditors||[]).map(x=>String(x.email||'').trim().toLowerCase()));
  if(!Array.isArray(a.candidateAuditors))a.candidateAuditors=[];
  const auditorSelect=q('#auditor');
  for(const person of payload[1].auditors||[]){
   const email=String(person.email||'').trim().toLowerCase();
   if(!email||knownEmails.has(email)||!person.auditorId)continue;
   knownEmails.add(email);
   const candidate={email,auditorId:person.auditorId,name:person.name||email,blockedWeekdays:'',
    rotationState:'DEFERRED',hardBlockQualification:false,ineligible:false};
   a.candidateAuditors.push(candidate);
   const option=document.createElement('option');
   option.value=email;option.textContent=candidate.name;
   auditorSelect.appendChild(option);
  }
  composition20={scopes,requiredTogetherPairs:preview.requiredTogetherPairs,partialLineage:previous,mode:scopes.length===1||previous?'SEPARATELY':'TOGETHER',manual:null,sourceRevision:preview.sourceRevisionAtomic,
   writeTogether:payload[1].togetherWriteEnabled===true,writeSeparate:payload[1].separateWriteEnabled===true,
   writeGrouped:preview.groupedWriteEnabled===true&&Array.isArray(preview.scopeGroups)&&preview.scopeGroups.length>0&&(preview.scopeGroups.length>1||previous),
   scopeGroups:preview.scopeGroups||[],criticalPeriods:preview.criticalPeriods||[],addOnAssessments:preview.addOnAssessments||[],
   firstAddOnConfirmationRevision:preview.firstAddOnConfirmationRevision,groupIndex:0,groupDrafts:[],
   selectedScope:scopes[0].obligationId,separateDrafts:new Map(),togetherDraft:draftBlocks.map(b=>({...b})),
   auditorIds:new Map((payload[1].auditors||[]).map(x=>[String(x.email||'').trim().toLowerCase(),x.auditorId]))};
  if(previous&&composition20.writeGrouped){composition20.mode='GROUPED';loadGroup20(0);}
  else{renderDraft();verifyScopeAuditor20();loadRotation();}
 }catch(e){box.textContent='Scope planning blocked — Model C data could not be verified: '+String(e.message||e)+'. No planning changes have been saved.';setStatus('Scope planning unavailable. Canonical Model C verification failed; Save is blocked.','err');validate();}
}
function closePlanningEditor20(){
 setTimeout(()=>{if(window.opener&&!window.opener.closed){window.close();if(!window.closed)location.href='/'}else location.href='/'},120);
}
function notifyPlanningSaveParent20(receipt){
 if(!window.opener||window.opener.closed)return;
 const result=receipt.result||{},candidate=selectedCandidate()||{},projected=receipt.state==='PROJECTED';
 const message={type:actorRole.toLowerCase()==='auditor'?'PLANNING_SAVED_V5':'AMS_PLANNING_SAVED',
  auditId,newStatus:result.newStatus||(actorRole.toLowerCase()==='auditor'?'Pending Approval':'Approved'),
  commitStatus:receipt.commitStatus,projectionStatus:receipt.projectionStatus,reloadGrid:projected&&result.reloadGrid===true};
 if(projected&&!composition20){
  message.planningJson=result.planningJson||JSON.stringify({blocks:draftBlocks.slice(),
   formalHours:planningTarget(),totalPlannedHours:Math.round(plannedHours()*100)/100,
   auditorEmail:q('#auditor').value,auditorName:candidate.name||q('#auditor').selectedOptions[0]?.textContent||q('#auditor').value});
  message.datePlanned=draftBlocks[0]?.date||'';
  message.hoursPlanned=planningTarget();
  message.assignedTo=result.assignedTo||q('#auditor').value;
  message.assignedToDisplayName=candidate.name||q('#auditor').selectedOptions[0]?.textContent||q('#auditor').value;
  message.auditorEmail=q('#auditor').value;
  message.blocks=draftBlocks.slice();
 }
 try{window.opener.postMessage(message,actorRole.toLowerCase()==='auditor'?'*':location.origin)}
 catch(e){devLog('[SAVE_PARENT_NOTIFY_ERROR]',{auditId,detail:String(e?.message||e)})}
}
function planningSaveUi20(){
 return{
  setStatus:(message,cls)=>setStatus(message,cls),
  setSaveState:(disabled,label)=>{q('#save').disabled=disabled;if(label)q('#save').textContent=label},
  markCommitted:()=>{saveCompleted=true;saveOutcomeBlocked20=false},
  lockRetry:()=>{saveOutcomeBlocked20=true},
  projectedMessage:result=>'Saved · '+(result.newStatus||(actorRole.toLowerCase()==='auditor'?'Pending Approval':'Approved')),
  notifyParent:receipt=>notifyPlanningSaveParent20(receipt),
  closeEditor:()=>closePlanningEditor20(),
  reload:()=>setTimeout(()=>location.reload(),700)
 };
}
function handlePlanningSaveError20(e,saveStarted){
 const detail=String(e&&e.message||e);
 devLog('[SAVE_ERROR]',{auditId,clientMs:Math.round(performance.now()-saveStarted),detail});
 if(saveCompleted){
  q('#save').disabled=true;
  setStatus('Commit confirmed. Do not retry; returning to the grid.','warn');
  closePlanningEditor20();
  return;
 }
 if(detail.includes('PLANNING_ATOMIC_SOURCE_REVISION_CONFLICT')||detail.includes('PLANNING_SOURCE_REVISION_CONFLICT')){
  setStatus('Planning changed since this screen was opened. Reloading current planning…','warn');
  setTimeout(()=>location.reload(),700);
  return;
 }
 if(e instanceof TypeError||e instanceof SyntaxError){
  saveOutcomeBlocked20=true;
  q('#save').disabled=true;
  q('#save').textContent='Save status pending';
  setStatus('Save outcome could not be confirmed. Do not retry until the operation status is checked.','warn');
  return;
 }
 setStatus(detail,'err');
 validate();
}
async function saveScopePlanning20(){
 if(!composition20||!scopePlanningValid20())
  return setStatus('Canonical multi-scope planning is not ready to save.','err');
 let body,route;
 if(isGroupedPlanning20()){
  captureGroup20();
  body={auditId,sourceRevision:composition20.sourceRevision,visits:[(({manual,ready,auditorEmail,...visit})=>visit)(composition20.groupDrafts[composition20.groupIndex])]};
  route='/api/v1/planning/grouped-visit-save';
 }else if(composition20.mode==='TOGETHER'){
  const candidate=selectedCandidate()||{},allocation=scopeAllocationDraft20();
  if(!allocation?.ok||!q('#auditor').value)return setStatus('Complete every scope allocation and select an auditor.','err');
  body={auditId,composition:'TOGETHER',sourceRevision:composition20.sourceRevision,
   auditorUid:composition20.auditorIds.get(q('#auditor').value)||candidate.auditorId||'',auditorEmail:q('#auditor').value,auditorName:candidate.name||q('#auditor').value,
   blocks:draftBlocks.map(({_autoCombined20,...x})=>({...x})),scopeAllocations:allocation.allocations};
  route='/api/v1/planning/direct-commit';
 }else if(composition20.mode==='SEPARATELY'){
  const selected=separateVisitsDraft20().find(v=>v.obligationId===composition20.selectedScope);
  if(!selected)return setStatus('Select a scope to save.','err');
  body={auditId,composition:'SEPARATELY',sourceRevision:composition20.sourceRevision,
   visits:[{...selected,auditorUid:composition20.auditorIds.get(selected.auditorEmail)||auditorUidMap20.get(selected.auditorEmail)||'',blocks:selected.blocks.map(b=>({...b}))}]};
  route='/api/v1/planning/visit-composition-atomic';
 }else return setStatus('Unknown composition mode','err');
 if(!confirm('Commit '+(isGroupedPlanning20()?'the selected visit':composition20.mode==='TOGETHER'?'one combined Visit':'the selected scope only')+' with verified canonical scope hours?'))return;
 q('#save').disabled=true;setStatus('Committing canonical visit composition…','warn');
 const saveStarted=performance.now();
 try{
  const r=await fetch(route,{method:'POST',credentials:'same-origin',
   headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await r.json();
  handlePlanningSaveResponse20(r.ok,result,false,planningSaveUi20());
 }catch(e){handlePlanningSaveError20(e,saveStarted);}
}
function selectedCandidate(){const email=q('#auditor').value;return model?.data?.audit?.candidateAuditors?.find(x=>x.email===email)||null}function selectedDay(){const email=q('#auditor').value,date=q('#date').value;const rows=(((model?.data||{}).overlays||{}).availability||{}).byAuditorEmail?.[email]||[];return rows.find(r=>r.date===date)||null}function localToday(){const d=new Date(),y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return y+'-'+m+'-'+day}function weekday(iso){const n=new Date(iso+'T12:00:00').getDay();return['Su','Mo','Tu','We','Th','Fr','Sa'][n]}function criticalPeriodsForVisit20(){
 const c=composition20;
 if(!c||!c.criticalPeriods)return (model?.data?.criticalPeriods||[]).filter(rule=>
  !rule.auditId||rule.auditId===auditId||visitAuditIds.has(rule.auditId));
 const scopes=c.mode==='SEPARATELY'&&!isGroupedPlanning20()
  ?c.scopes.filter(scope=>scope.obligationId===c.selectedScope):editingScopes20();
 return (c.criticalPeriods||[]).filter(rule=>scopes.some(scope=>scope.scopeCode===rule.scopeCode));
}
function selectedVisitScopes20(){
 const a=model?.data?.audit||{},c=composition20;
 if(c?.scopes?.length){
  const scopes=c.mode==='SEPARATELY'&&!isGroupedPlanning20()
   ?c.scopes.filter(scope=>scope.obligationId===c.selectedScope):editingScopes20();
  return [...new Set(scopes.map(scope=>scope.scopeCode))];
 }
 const members=(a.companyPlanningSet||[]).filter(member=>visitAuditIds.has(member.auditId));
 return [...new Set(members.length?members.flatMap(member=>member.scopes||[]):a.scopes||[])];
}
function criticalPeriodDayAllowed20(day){
 return criticalPeriodsForVisit20().every(rule=>rule.required===false||rule.windows.some(window=>day>=window.from&&day<=window.through));
}
function criticalPeriodDayMessage20(day){
 const rule=criticalPeriodsForVisit20().find(item=>item.required!==false&&!item.windows.some(window=>day>=window.from&&day<=window.through));
 return rule?.periodName?'Outside '+rule.periodName:'Outside the critical period';
}
function auditDay20(value){
 const day=String(value??'').trim();
 return /^\\d{4}-\\d{2}-\\d{2}$/.test(day)&&new Date(day+'T00:00:00Z').toJSON()?.slice(0,10)===day?day:'';
}

function operationalDay20(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(new Date(now));
}

function lastBookedDay20(blocks=[],plannedDate=''){
 return [plannedDate,...blocks.map(block=>block?.date)].map(auditDay20).filter(Boolean).sort().at(-1)||'';
}

function planningRangeProblem20(fromValue,toValue,today){
 const from=auditDay20(fromValue),to=auditDay20(toValue);
 if(!from||!to)return 'A planning window is missing. Ask the manager to set the start and end dates.';
 if(to<from)return 'The planning window is invalid. Ask the manager to correct the dates.';
 if(to<today)return 'The planning window ended on '+to+'. Ask the manager to update it.';
 return '';
}

function updateDateRange20(from,through,fillEmpty=true){
 through.min=from.value||'';
 if(from.value&&((through.value&&through.value<from.value)||(!through.value&&fillEmpty)))through.value=from.value;
}

function updateTimeRange20(from,through,fillEmpty=true){
 const isTime=value=>/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(value);
 const start=from.value;
 if(!isTime(start)){
  if(through.type==='time'){through.removeAttribute('min');through.setCustomValidity('');}
  return;
 }
 const [hours,minutes]=start.split(':').map(Number);
 const nextQuarter=(Math.floor((hours*60+minutes)/15)+1)*15;
 const next=String(Math.floor(nextQuarter/60)).padStart(2,'0')+':'+String(nextQuarter%60).padStart(2,'0');
 if(through.tagName==='SELECT'){
  const options=Array.from(through.options);
  const originallyDisabled=new Set(options.filter(option=>option.disabled&&option.dataset.rangeExcluded20!=='true'));
  for(const option of options){
   const excluded=Boolean(option.value&&option.value<next);
   option.dataset.rangeExcluded20=String(excluded&&!originallyDisabled.has(option));
   option.disabled=excluded||originallyDisabled.has(option);
  }
  if((through.value&&through.value<next)||(!through.value&&fillEmpty)){
   through.value=options.find(option=>option.value&&!option.disabled&&option.value>=next)?.value||'';
  }
  return;
 }
 if(nextQuarter>=1440){
  through.removeAttribute('min');
  through.setCustomValidity('Choose a start time before 23:45 or use the next day.');
  through.value='';
  return;
 }
 through.min=next;
 through.setCustomValidity('');
 if((through.value&&through.value<next)||(!through.value&&fillEmpty))through.value=next;
}

function bindRange20(from,to,update){
 const sync=(fill)=>update(from,to,fill);
 from.addEventListener('change',()=>sync(true),true);
 if(from.type==='date')from.addEventListener('input',()=>sync(true),true);
 to.addEventListener('change',()=>sync(false),true);
 sync(false);
}


function toolkitBaseWindowWarning20(base){
 const audit=model?.data?.audit||{};
 const today=localToday();
 if(base.valid)return base.to<today?'The planning window ended on '+base.to+'. Ask the manager to update it.':'';
 const multiple=visitAuditIds.size>1||((composition20?.mode==='TOGETHER'||isGroupedPlanning20())&&editingScopes20().length>1);
 if(multiple)return 'The selected audits or scopes have no shared planning window. Ask the manager to review their dates.';
 if(audit.planningWindowFrom&&audit.planningWindowTo&&audit.planningWindowTo<audit.planningWindowFrom)
  return 'The planning window is invalid. Ask the manager to correct the dates.';
 return 'A planning window is missing or incomplete. Ask the manager to set the start and end dates.';
}
function selectedVisitWindow(){
 const base=baseVisitWindow20(),windowProblem=toolkitBaseWindowWarning20(base);
 if(windowProblem)return {...base,valid:false,windowProblem};
 const rules=criticalPeriodsForVisit20().filter(rule=>rule.required!==false);
 const blocked=rules.find(rule=>rule.reason);
 if(blocked)return {...base,valid:false,criticalReason:blocked.reason,criticalPeriodName:blocked.periodName,
  criticalScopeCode:blocked.scopeCode};
 if(!base.valid||!rules.length)return base;
 let windows=[{from:base.from,through:base.to}];
 for(const rule of rules){
  windows=windows.flatMap(window=>rule.windows.flatMap(period=>{
   const from=window.from>period.from?window.from:period.from;
   const through=window.through<period.through?window.through:period.through;
   return from<=through?[{from,through}]:[];
  }));
 }
 if(!windows.length){
  const outside=rules.filter(rule=>!rule.windows.some(period=>period.from<=base.to&&period.through>=base.from));
  const limiting=outside.length?outside:rules;
  return {...base,valid:false,criticalReason:'PLANNING_CRITICAL_PERIOD_NO_OVERLAP',
   criticalPeriodName:limiting.map(rule=>[rule.scopeCode,rule.periodName||'Critical period'].filter(Boolean).join(' · ')).join(' / ')};
 }
 return {...base,from:windows.map(period=>period.from).sort()[0],
  to:windows.map(period=>period.through).sort().at(-1),effectivePeriods:windows};
}
function criticalPlanningMessage20(window){
 const name=window.criticalPeriodName||'Critical period';
 const scope=window.criticalScopeCode?window.criticalScopeCode+' · ':'';
 const messages={
  PLANNING_CRITICAL_PERIOD_MISSING:scope+name+' is required. Set it in Companies → Planning.',
  PLANNING_CRITICAL_PERIOD_STAGE_UNVERIFIED:scope+'Audit history does not establish whether '+name+' applies.',
  PLANNING_CRITICAL_PERIOD_NO_OVERLAP:scope+name+' does not overlap the selected planning window.'
 };
 return messages[window.criticalReason]||'';
}
function baseVisitWindow20(){if((composition20?.mode==='TOGETHER'||isGroupedPlanning20())&&composition20.scopes?.length){const windows=editingScopes20().map(o=>({from:compositionDate20(o.windowFrom),to:compositionDate20(o.windowTo)}));if(windows.some(w=>!w.from||!w.to||w.from>w.to))return{from:'',to:'',valid:false};const from=windows.map(w=>w.from).sort().at(-1),to=windows.map(w=>w.to).sort()[0];return{from,to,valid:from<=to};}if(composition20?.mode==='SEPARATELY'){const o=composition20.scopes?.find(x=>x.obligationId===composition20.selectedScope),from=compositionDate20(o?.windowFrom),to=compositionDate20(o?.windowTo);return{from,to,valid:!!from&&!!to&&from<=to};}const a=model?.data?.audit||{},set=a.companyPlanningSet||[],chosen=set.filter(r=>visitAuditIds.has(r.auditId));const members=chosen.length?chosen:[a];const starts=members.map(r=>String(r.planningWindowFrom||'').trim()),ends=members.map(r=>String(r.planningWindowTo||'').trim());if(!firestoreCalendar20&&members.length===1&&!starts[0]&&!ends[0]){const period=model?.data?.period||{},from=String(period.from||'').trim(),to=String(period.to||'').trim();if(/^\\d{4}-\\d{2}-\\d{2}$/.test(from)&&/^\\d{4}-\\d{2}-\\d{2}$/.test(to))return{from,to,valid:from<=to,operationalFallback:true}}if(starts.some(x=>!/^\\d{4}-\\d{2}-\\d{2}$/.test(x))||ends.some(x=>!/^\\d{4}-\\d{2}-\\d{2}$/.test(x)))return{from:'',to:'',valid:false};const from=starts.sort().at(-1),to=ends.sort()[0];return{from,to,valid:from<=to}}
function selectedExecutionDeadline20(a){
 if(!isGroupedPlanning20())return a.mustCompleteBy||'';
 const byScope=a.executionDeadlineByScope||{};
 return editingScopes20().map(scope=>byScope[scope.scopeCode]).filter(Boolean).sort()[0]||'';
}
function effectiveMinPlanningDate20(){
 const a=model?.data?.audit||{};
 if(composition20?.mode!=='SEPARATELY')return String(a.minPlanningDate||'');
 const scope=composition20.scopes?.find(x=>x.obligationId===composition20.selectedScope);
 if(!scope)return String(a.minPlanningDate||'');
 if(!Array.isArray(a.minIntervalByScope)||(!a.minIntervalByScope.length&&a.minPlanningDate))return String(a.minPlanningDate||'');
 const normalize=x=>String(x||'').trim().toUpperCase().replace(/[\\s_-]+/g,'');
 const matched=(a.minIntervalByScope||[]).find(x=>normalize(x.scopeCode)===normalize(scope.scopeCode));
 return String(matched?.minPlanningDate||'');
}
const firestoreCalendar20=${JSON.stringify(
 process.env.AMS_RUNTIME_ENV==='PROD'&&process.env.AMS_PROD_FIRESTORE_ONLY==='true'||
 process.env.AMS_RUNTIME_ENV==='DEV'&&process.env.AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED==='true'
)};
const combinedVisitSave20=${JSON.stringify(process.env.AMS_RUNTIME_ENV==='PROD'&&process.env.AMS_PROD_FIRESTORE_ONLY==='true'&&process.env.AMS_PROD_COMBINED_VISIT_ENABLED==='true'||process.env.AMS_RUNTIME_ENV==='DEV'&&process.env.K_SERVICE==='ams-fase12-dev'&&process.env.AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED==='true'&&process.env.AMS_DEV_MODEL_C_VERIFIED_NATIVE_SAVE_ENABLED==='true'&&process.env.AMS_DEV_MODEL_C_NATIVE_PUBLICATION_ENABLED==='true'&&process.env.AMS_DEV_FIRESTORE_GROUPED_VISIT_SAVE_ENABLED==='true')};
const calendarRequests20=new Map(),calendarDays20=new Map();
function calendarOwner20(){return actorRole.toLowerCase()==='auditor'?'self':String(model?.data?.audit?.readjustAuditorUid||selectedCandidate()?.auditorId||selectedCandidate()?.auditorUid||'').trim();}
function verifiedCalendarDay20(date){return calendarDays20.get(calendarOwner20())?.get(date);}
function loadCalendarWindow20(box,from,to){
 const owner=calendarOwner20();
 if(!owner){box.textContent='Select an auditor with a verified Auditor UID.';return false;}
 const key=[owner,from,to].join('|'),state=calendarRequests20.get(key);
 if(state==='READY')return true;
 if(state==='FAILED'){
  const retry=document.createElement('button');retry.type='button';retry.textContent='Availability could not be verified. Retry';
  retry.onclick=()=>{calendarRequests20.delete(key);renderAvailability();};box.appendChild(retry);return false;
 }
 box.textContent='Loading Firestore availability…';
 if(state==='LOADING')return false;
 calendarRequests20.set(key,'LOADING');
 const query=new URLSearchParams({auditId,auditorUid:owner,from,to});
 fetch('/api/v1/planning/toolkit-availability?'+query,{credentials:'same-origin',cache:'no-store'}).then(async response=>{
  const data=await response.json();
  if(!response.ok||data.source!=='FIRESTORE'||!Array.isArray(data.days))throw Error('AVAILABILITY_UNVERIFIED');
  const days=calendarDays20.get(owner)||new Map();
  for(const day of data.days)days.set(day.date,day);
  calendarDays20.set(owner,days);
  calendarRequests20.set(key,'READY');
 }).catch(()=>calendarRequests20.set(key,'FAILED')).finally(()=>{renderAvailability();validate();});
 return false;
}
function renderAvailability(){const box=q('#availability'),heads=q('#weekdays'),a=model?.data?.audit||{},minExecutionDate=effectiveMinPlanningDate20(),email=q('#auditor').value,source=(((model?.data||{}).overlays||{}).availability||{}).byAuditorEmail?.[email]||[],reservations=(((model?.data||{}).overlays||{}).reservations||{}).byAuditorEmail?.[email]||[],today=localToday(),selectedWindow=selectedVisitWindow(),allowedFrom=selectedWindow.valid?(selectedWindow.from>today?selectedWindow.from:today):today,allowedTo=selectedWindow.valid?selectedWindow.to:'';if(!calendarAnchor||calendarAnchor<allowedFrom||calendarAnchor>allowedTo)calendarAnchor=allowedFrom;const from=calendarAnchor,to0=addDaysIso(from,CALENDAR_WINDOW_DAYS-1),to=to0<allowedTo?to0:allowedTo,byDate={},provisionalByDate={};for(const r of source)if(r.date>=from&&r.date<=to)byDate[r.date]=r;for(const p of reservations)for(const b of p.blocks||[]){if(b.date>=from&&b.date<=to)(provisionalByDate[b.date]??=[]).push({start:b.start,end:b.end,company:p.company||'Company not recorded',auditId:p.auditId,scopes:p.scopes||[]})}heads.innerHTML=['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>'<span>'+x+'</span>').join('');box.innerHTML='';txt('#windowLabel',from+' → '+to);q('#prevWindow').disabled=from<=allowedFrom;q('#nextWindow').disabled=to>=allowedTo;if(selectedWindow.windowProblem){
  box.innerHTML='<div class="warningBox" style="grid-column:1/-1;display:block">'+escHtml(selectedWindow.windowProblem)+'</div>';
  txt('#windowLabel','No eligible window');q('#prevWindow').disabled=true;q('#nextWindow').disabled=true;return;
 }if(selectedWindow.valid&&minExecutionDate&&minExecutionDate>selectedWindow.to){box.innerHTML='<div class="warningBox" style="grid-column:1/-1;display:block">'+escHtml('No selectable dates: the earliest permitted execution date '+minExecutionDate+' is later than the planning window end '+selectedWindow.to+'. The date or minimum-interval constraint must be corrected through the authorized workflow.')+'</div>';q('#prevWindow').disabled=true;q('#nextWindow').disabled=true;return;}if(selectedWindow.criticalReason){
 box.innerHTML='<div class="warningBox" style="grid-column:1/-1;display:block">'+escHtml(criticalPlanningMessage20(selectedWindow))+'</div>';
 txt('#windowLabel','No eligible window');q('#prevWindow').disabled=true;q('#nextWindow').disabled=true;return;
}if(from>to){box.innerHTML='<div class="warningBox" style="grid-column:1/-1;display:block">'+escHtml(selectedWindow.valid&&selectedWindow.to<today?'No planning days available: the planning window ended on '+selectedWindow.to+'. An authorized planning-window correction is required before scheduling.':'No planning days available: the selected scopes or audits have no valid overlapping planning window.')+'</div>';txt('#windowLabel',selectedWindow.valid?selectedWindow.from+' → '+selectedWindow.to:'No valid shared planning window');return;}if(firestoreCalendar20&&!loadCalendarWindow20(box,from,to))return;const first=new Date(from+'T12:00:00'),offset=(first.getDay()+6)%7;for(let i=0;i<offset;i++){const blank=document.createElement('div');blank.className='day blank';box.appendChild(blank)}let iso=from;while(iso<=to){const fallbackWeekend=[0,6].includes(new Date(iso+'T12:00:00').getDay()),r=(firestoreCalendar20?verifiedCalendarDay20(iso)||{date:iso,visualState:'HARD_BLOCKED',slots:[]}:byDate[iso])||{date:iso,state:fallbackWeekend?'NO':'YES',available:fallbackWeekend?'NO':'YES',visualState:fallbackWeekend?'SOFT_UNAVAILABLE':'AVAILABLE',slots:[]},d=document.createElement('div'),slotsArr=r.slots||[],provisionalSlots=provisionalByDate[iso]||[],auditSlots=slotsArr.filter(s=>s.kind==='audit'||s.auditRef),hasOccupancy=auditSlots.length>0,softUnavailable=r.visualState==='SOFT_UNAVAILABLE',hardUnavailable=r.visualState==='HARD_BLOCKED',hardTimedSlots=slotsArr.filter(s=>s.kind==='hard'&&s.start&&s.end),fullDayUnavailable=hardUnavailable&&(!hardTimedSlots.length||slotsArr.some(s=>s.kind==='hard'&&(!s.start||!s.end)));const selected=q('#auditor').options[q('#auditor').selectedIndex],blockedDays=String(selected?.dataset.blocked||'').split(/[,;\\s]+/).filter(Boolean),companyBlocked=String(model?.data?.audit?.companyContext?.blockedWeekdays||'').split(/[,;\\s]+/).filter(Boolean),wd=['Su','Mo','Tu','We','Th','Fr','Sa'][new Date(iso+'T12:00:00').getDay()],auditorSoft=softUnavailable||!firestoreCalendar20&&blockedDays.includes(wd),companySoft=companyBlocked.includes(wd),defaultSoft=auditorSoft||companySoft,softDay=defaultSoft&&!hasOccupancy,hasProvisional=provisionalSlots.length>0,beforeMinimum=!!(minExecutionDate&&iso<minExecutionDate),outsideCritical=!criticalPeriodDayAllowed20(iso),visualState=fullDayUnavailable?'no':(hasOccupancy||softDay||hasProvisional||hardTimedSlots.length)?'partial':'yes';d.className='day '+(beforeMinimum||outsideCritical?'no':visualState)+(draftBlocks.some(b=>b.date===iso)?' selected':'');const auditPills=auditSlots.map(s=>{const label=((s.start&&s.end)?s.start+'–'+s.end:'')+' · '+(s.company||'Company not recorded'),tip=[(s.scopes||[]).join(', '),s.status].filter(Boolean).join(' · ');return '<span class="pill"'+(tip?' title="'+escHtml(tip)+'"':'')+'>'+escHtml(label)+'</span>'}).join(''),provisionalPills=provisionalSlots.map(s=>{const label='Provisional · '+(((s.start&&s.end)?s.start+'–'+s.end:'')+' · '+(s.company||'Company not recorded')),tip=(s.scopes||[]).join(', ');return '<span class="pill"'+(tip?' title="'+escHtml(tip)+'"':'')+'>'+escHtml(label)+'</span>'}).join(''),dayLabel=outsideCritical?criticalPeriodDayMessage20(iso):beforeMinimum?'Minimum interval: earliest '+minExecutionDate:fullDayUnavailable?'Unavailable':hardTimedSlots.length&&!hasOccupancy?'Partly unavailable':softDay?(auditorSoft&&companySoft?'Auditor + company less available':companySoft?'Company less available':'Auditor less available'):hasProvisional&&!hasOccupancy?'Provisional':'';d.innerHTML='<div class="d">'+iso+'</div>'+(dayLabel?'<div class="s">'+escHtml(dayLabel)+'</div>':'')+auditPills+provisionalPills;d.onclick=function(){toggleCalendarDay(r.date,beforeMinimum||outsideCritical?'no':visualState);};box.appendChild(d);const x=new Date(iso+'T12:00:00');x.setDate(x.getDate()+1);iso=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}}function addDaysIso(iso,n){const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}function snapQuarter(v){const n=hhmm(v);if(!n)return v;const t=Math.round(n/15)*15;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')}function normalizeQuarterTime(v){const s=String(v||'').trim(),m=s.match(/^(\d{1,2}):(\d{2})$/);if(!m)return'';const h=Number(m[1]),min=Number(m[2]);if(h<0||h>23||![0,15,30,45].includes(min))return'';return String(h).padStart(2,'0')+':'+String(min).padStart(2,'0')}function quarterTimeOptions(selected){let out='';for(let h=0;h<24;h++)for(const m of [0,15,30,45]){const v=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');out+='<option value="'+v+'"'+(v===selected?' selected':'')+'>'+v+'</option>'}return out}function hhmm(v){const m=String(v||'').match(/^(\\d{2}):(\\d{2})$/);return m?(Number(m[1])*60+Number(m[2])):0}function blockHours(b){const start=hhmm(b?.start),end=hhmm(b?.end);return end>start?(end-start)/60:0}function currentBlock(){const executionType=q('#executionType').value==='OFFSITE'?'OFFSITE':'ONSITE';return{date:q('#date').value,start:q('#start').value,end:q('#end').value,executionType,execLoc:executionType==='OFFSITE'?'':(q('#location').value||'HQ'),slotComment:q('#comment').value||''}}function plannedHours(){return draftBlocks.reduce((n,b)=>n+blockHours(b),0)}function plannedOffsiteHours(){return draftBlocks.filter(b=>String(b.executionType||'ONSITE').toUpperCase()==='OFFSITE').reduce((n,b)=>n+blockHours(b),0)}function planningTarget(){if(isGroupedPlanning20()&&visitAuditIds.size===1)return editingScopes20().reduce((sum,scope)=>sum+Number(scope.requiredHours||0),0);const a=model?.data?.audit||{},set=a.companyPlanningSet||[],chosen=set.filter(r=>visitAuditIds.has(r.auditId)),combined=chosen.reduce((n,r)=>n+Number(r.formalHours||r.requiredHours||0),0),scopeSum=(composition20?.scopes||[]).reduce((n,r)=>n+Number(r.requiredHours||0),0),n=Number(chosen.length>1?combined:composition20?.mode==='SEPARATELY'?composition20.scopes?.find(x=>x.obligationId===composition20.selectedScope)?.requiredHours:composition20?.mode==='TOGETHER'?scopeSum:(combined||a.formalHours||a.requiredHours||0));return Number.isFinite(n)&&n>=0?n:0}function maxOffsiteHours(){if(isGroupedPlanning20())return editingScopes20().reduce((sum,scope)=>sum+Number(scope.maxOffsiteHours||0),0);if(composition20?.scopes?.length){if(composition20.mode==='TOGETHER')return composition20.scopes.reduce((n,x)=>n+Number(x.maxOffsiteHours||0),0);if(composition20.mode==='SEPARATELY')return Number(composition20.scopes.find(x=>x.obligationId===composition20.selectedScope)?.maxOffsiteHours||0);}const a=model?.data?.audit||{},n=Number(a.maxOffsiteHours||0);return Number.isFinite(n)&&n>0?n:0}function syncExecutionTypeUi(){const off=q('#executionType').value==='OFFSITE';q('#location').disabled=off;if(off)q('#location').value=q('#location').options[0]?.value||'HQ'}function companyTimeWindow(){const raw=String(model?.data?.audit?.companyContext?.preferredTimeWindow||''),m=raw.match(/(\\d{1,2}:\\d{2})\\s*[-–—]\\s*(\\d{1,2}:\\d{2})/);return m?[hhmm(m[1].padStart(5,'0')),hhmm(m[2].padStart(5,'0'))]:null}function renderPlanningConstraints(){
 const a=model?.data?.audit||{},c=selectedCandidate()||{},company=a.companyContext||{};
 const base=baseVisitWindow20(),window=selectedVisitWindow(),minimum=effectiveMinPlanningDate20();
 const critical=criticalPlanningMessage20(window),today=localToday();
 const blocking=window.windowProblem||critical||(!base.valid?'Selected scopes or audits have no shared planning window.':
  base.to<today?'The planning window ended on '+base.to+'.':
  window.valid&&minimum&&minimum>window.to?'The earliest execution date '+minimum+' is after the planning window end '+window.to+'.':'');
 const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const ranges=windows=>windows.map(period=>period.from+' → '+period.through).join(', ');
 const soft=value=>value?'Soft · '+value:'None recorded';
 const row=(label,value)=>'<dt>'+escHtml(label)+'</dt><dd>'+escHtml(value)+'</dd>';
 const section=(title,rows)=>'<section><h3>'+escHtml(title)+'</h3><dl>'+rows.join('')+'</dl></section>';
 const qualification=composition20?.qualification;
 const missingScopes=(editingScopes20()||[]).filter(scope=>qualification?.missingScopeCodes?.includes(scope.scopeCode.toLowerCase()))
  .map(scope=>scope.scopeCode);
 const qualified=missingScopes.length?'Hard · not qualified for '+missingScopes.join(', '):
  c.hardBlockQualification||c.ineligible?'Hard · selected auditor is not eligible':
  qualification?.loading?'Checking selected scopes…':qualification?.ok===false?'Hard · qualification not confirmed for the selected scopes':
  q('#auditor').value?'Eligible for the selected visit':'Select an auditor';
 const rotationDetail=q('#rotationMeta')?.textContent||'Select an auditor';
 const rotation=['ROTATION_LIMIT','CHECK_FAILED'].includes(c.rotationState)?'Hard · '+rotationDetail:
  c.rotationState==='NEAR_ROTATION_LIMIT'?'Soft · '+rotationDetail:rotationDetail;
 const scopes=criticalPeriodsForVisit20();
 const scopeRows=scopes.flatMap(rule=>{
  const stage={INITIAL:'First audit',FOLLOW_UP:'Follow-up audits',ALL:'First and follow-up audits'}[rule.appliesTo];
  const configured=[String(rule.annualMonths||'').split(',').map(value=>months[Number(value)-1]).filter(Boolean).join(', '),
   ranges(rule.exactPeriods||[])].filter(Boolean).join(' · ');
  const label=[rule.scopeCode,rule.periodName||'Critical period'].join(' · ');
  const state=rule.required===false?'Not applicable to this audit':rule.reason==='PLANNING_CRITICAL_PERIOD_MISSING'?'Hard · period missing':
   rule.reason==='PLANNING_CRITICAL_PERIOD_STAGE_UNVERIFIED'?'Hard · audit stage unverified':
   rule.reason==='PLANNING_CRITICAL_PERIOD_NO_OVERLAP'?'Hard · no dates in the planning window':'Hard · dates must be inside this period';
  return [row(label,[stage,configured,state].filter(Boolean).join(' · '))];
 });
 const box=q('#planningConstraints');
 box.innerHTML='<h2>Planning constraints</h2>'+
  (blocking?'<p class="constraintBlock20" role="status"><strong>Planning blocked</strong><br>'+escHtml(blocking)+'</p>':'')+
  section('Audit window',[
   row('Original window',base.valid?base.from+' → '+base.to:(window.windowProblem||'No planning window')),
   ...(minimum?[row('Earliest execution','Hard · '+minimum+' (minimum interval)')]:[]),
   ...(selectedExecutionDeadline20(a)?[row('Execution deadline',selectedExecutionDeadline20(a)+' · ECAS approval required after this date')]:[]),
   row('Effective window',window.valid?(window.effectivePeriods?ranges(window.effectivePeriods):window.from+' → '+window.to):'No eligible window')
  ])+
  section('Scope rules',scopeRows.length?scopeRows:[row('Critical periods','No active rules for these scopes')])+
  section('Company',[
   row('Preferred months',soft(a.preferredAuditMonths)),row('Less available weekdays',soft(company.blockedWeekdays)),
   row('Preferred hours',soft(company.preferredTimeWindow))
  ])+
  section('Auditor',[
   row('Qualification',visitAuditIds.size>1?'Primary audit only · '+qualified:qualified),row('Rotation',visitAuditIds.size>1?'Primary audit only · '+rotation:rotation),row('Less available weekdays',soft(c.blockedWeekdays)),
   row('Hard availability','Blocked days and times are marked in the calendar')
  ]);
 box.style.display=model?'block':'none';
 q('#date').disabled=Boolean(critical);
 q('#date').title=critical;
}
function warningMessages(){const out=[],a=model?.data?.audit||{},c=selectedCandidate()||{},hours=plannedHours(),email=q('#auditor').value,rows=(((model?.data||{}).overlays||{}).availability||{}).byAuditorEmail?.[email]||[];if(c.rotationWarning)out.push(c.rotationWarning);const tw=companyTimeWindow();for(const b of draftBlocks){if(tw&&(hhmm(b.start)<tw[0]||hhmm(b.end)>tw[1]))out.push('Selected hours fall outside company preferred time window '+String(a.companyContext?.preferredTimeWindow||'')+'.');}for(const b of draftBlocks){const day=firestoreCalendar20?verifiedCalendarDay20(b.date):rows.find(r=>r.date===b.date);const wdIndex=new Date(b.date+'T12:00:00').getDay(),fallbackWeekend=!day&&(wdIndex===0||wdIndex===6),auditorBlocked=String(c.blockedWeekdays||'').split(/[,;\\s]+/).filter(Boolean).includes(['Su','Mo','Tu','We','Th','Fr','Sa'][wdIndex]);if((day&&day.visualState==='SOFT_UNAVAILABLE')||!firestoreCalendar20&&(fallbackWeekend||auditorBlocked))out.push('Auditor has a soft availability warning on '+b.date+'.');if(provisionalConflicts(b).length&&actorRole.toLowerCase()!=='auditor')out.push('Selected time overlaps provisional planning on '+b.date+' — Manager soft reserve.');const ccDays=String(a.companyContext?.blockedWeekdays||'').split(/[,;\\s]+/).filter(Boolean),wd=['Su','Mo','Tu','We','Th','Fr','Sa'][new Date(b.date+'T12:00:00').getDay()];if(ccDays.includes(wd))out.push('Company is less available on '+wd+' ('+b.date+') — soft warning only.');}const executionDeadline=selectedExecutionDeadline20(a);if(executionDeadline&&executionDeadline<localToday())out.push('Execution deadline '+executionDeadline+' has passed — audit is overdue and remains plannable.');if(executionDeadline){for(const b of draftBlocks)if(b.date>executionDeadline)out.push('Execution deadline '+executionDeadline+' is exceeded — audit remains plannable but is overdue.');}const target=planningTarget(),offsite=plannedOffsiteHours(),maxOff=maxOffsiteHours(),policy=a.offsitePolicy||{};if(target>0&&hours>target+0.001)out.push('Planned total is '+hours.toFixed(2)+' h; required formal duration is '+target.toFixed(2)+' h.');if(offsite>maxOff+0.001)out.push('Off-site total '+offsite.toFixed(2)+' h exceeds the scope maximum '+maxOff.toFixed(2)+' h.');if(offsite>0&&policy.requiresScopeAllocation&&!['TOGETHER','SEPARATELY','GROUPED'].includes(composition20?.mode))out.push('Off-site planning for a multi-scope Visit requires explicit scope allocation first.');return [...new Set(out)]}function renderWarnings(){const box=q('#warnings'),w=warningMessages();box.textContent=w.join(' ');box.style.display=w.length?'block':'none'}function renderDraft(){renderSlots();renderAvailability();renderPlanningConstraints();if(composition20?.scopes?.length)renderScopePlanning20();validate()}
function escHtml(v){return String(v==null?'':v).replace(/[&<>"']/g,function(ch){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]})}
function locationFor(code){const a=model?.data?.audit||{},k=String(code||'').trim();return(a.locations||[]).find(x=>String(x.code||x.name||'').trim()===k)||null}
function locationOptionMarkup(selected){const a=model?.data?.audit||{},rows=a.locations||[];if(!rows.length)return'<option value="HQ">HQ</option>';return rows.map(x=>{const code=String(x.code||x.name||'HQ'),label=code+(x.name&&x.name!==code?' — '+x.name:'');return'<option value="'+escHtml(code)+'"'+(code===selected?' selected':'')+'>'+escHtml(label)+'</option>'}).join('')}
function gpsHref(gps){const g=String(gps||'').trim();if(!g)return'';return/^https?:\\/\\//i.test(g)?g:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(g)}
function slotUpdate(i,patch){const before=draftBlocks[i];if(!before)return;const next={...before,...patch},start=hhmm(next.start),end=hhmm(next.end);if(Object.keys(patch).some(key=>next[key]!==before[key]))delete next._autoCombined20;if(!start||end<=start){setStatus('End time must be after start time.','err');renderSlots();return}const overlap=draftBlocks.some((x,j)=>j!==i&&overlaps(x,next));if(overlap){setStatus('This slot overlaps another slot in the draft.','err');renderSlots();return}if(externalConflicts(next).length||(actorRole.toLowerCase()==='auditor'&&provisionalConflicts(next).length)){setStatus('This slot overlaps committed occupancy or a provisional reservation and cannot be used.','err');renderSlots();return}draftBlocks[i]=next;draftBlocks.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start));q('#date').value=next.date;q('#start').value=next.start;q('#end').value=next.end;q('#executionType').value=String(next.executionType||'ONSITE').toUpperCase()==='OFFSITE'?'OFFSITE':'ONSITE';if(next.execLoc&&[...q('#location').options].some(o=>o.value===next.execLoc))q('#location').value=next.execLoc;q('#comment').value=next.slotComment||'';syncExecutionTypeUi();renderDraft();setStatus('Slot updated.','ok')}
function renderSlots(){const box=q('#slotList');box.innerHTML='';if(!draftBlocks.length){box.innerHTML='<div class="emptySlots">Click a selectable calendar day to create a planning block.</div>';return}const a=model?.data?.audit||{},maxOff=maxOffsiteHours(),multi=!!a.offsitePolicy?.requiresScopeAllocation&&!['TOGETHER','SEPARATELY','GROUPED'].includes(composition20?.mode);draftBlocks.forEach((b,i)=>{const off=String(b.executionType||'ONSITE').toUpperCase()==='OFFSITE',loc=off?null:locationFor(b.execLoc||'HQ'),row=document.createElement('div');row.className='slotItem';const gps=loc&&loc.gps?'<a href="'+escHtml(gpsHref(loc.gps))+'" target="_blank" rel="noopener" title="Open selected location in Maps" aria-label="Open selected location in Maps">📍</a>':'-';const workOptions='<option value="ONSITE"'+(!off?' selected':'')+'>On-site</option><option value="OFFSITE"'+(off?' selected':'')+((!(maxOff>0)||multi)?' disabled':'')+'>Off-site</option>';row.innerHTML='<div class="slotTop"><div><span class="slotColLabel">Date</span><div class="slotDate">'+escHtml(b.date)+'</div></div><div><span class="slotColLabel">Start</span><select data-start>'+quarterTimeOptions(b.start)+'</select></div><div><span class="slotColLabel">End</span><select data-end>'+quarterTimeOptions(b.end)+'</select></div><div class="slotWork"><span class="slotColLabel">Work type</span><select data-work>'+workOptions+'</select></div><div class="slotLocation"><span class="slotColLabel">Location</span><select data-location'+(off?' disabled':'')+'>'+(off?'<option value="" selected>—</option>':locationOptionMarkup(b.execLoc||'HQ'))+'</select></div><div><span class="slotColLabel">Hours</span><div class="slotHours">'+blockHours(b).toFixed(2)+'</div></div><button type="button" class="slotRemove" data-addblock aria-label="Add another block on this day" title="Add another block on this day">+</button><button type="button" class="slotRemove" data-edit aria-label="Edit slot" title="Edit slot">✎</button><button type="button" class="slotRemove" data-remove aria-label="Remove slot">×</button></div><div class="slotMeta"><div class="slotGps"><span class="slotColLabel">GPS</span>'+gps+'</div><div class="slotShort" title="'+escHtml(loc&&loc.comment||'')+'"><span class="slotColLabel">Short comment</span>'+escHtml(loc&&loc.comment||'-')+'</div><input class="slotCommentInput" data-comment type="text" value="'+escHtml(b.slotComment||'')+'" placeholder="Slot comment — audit/block specific"></div>';const startEl=row.querySelector('[data-start]'),endEl=row.querySelector('[data-end]'),workEl=row.querySelector('[data-work]'),locEl=row.querySelector('[data-location]'),commentEl=row.querySelector('[data-comment]');bindRange20(startEl,endEl,updateTimeRange20);startEl.onchange=()=>slotUpdate(i,{start:startEl.value,end:endEl.value});endEl.onchange=()=>slotUpdate(i,{end:endEl.value});workEl.onchange=()=>{const executionType=workEl.value==='OFFSITE'?'OFFSITE':'ONSITE';slotUpdate(i,{executionType,execLoc:executionType==='OFFSITE'?'':(b.execLoc||q('#location').options[0]?.value||'HQ')})};locEl.onchange=()=>slotUpdate(i,{execLoc:locEl.value||'HQ'});commentEl.onchange=()=>slotUpdate(i,{slotComment:commentEl.value||''});row.querySelector('[data-addblock]').onclick=()=>addBlockSameDay(i);row.querySelector('[data-edit]').onclick=()=>{startEl.focus();try{if(typeof startEl.showPicker==='function')startEl.showPicker()}catch(e){}};row.querySelector('[data-remove]').onclick=()=>{draftBlocks.splice(i,1);if(q('#date').value===b.date){q('#date').value='';q('#comment').value=''}renderDraft();setStatus('Day removed from planning.','ok')};box.appendChild(row)});if(composition20?.scopes)renderScopePlanning20()}
function addBlockSameDay(i){
  const base=draftBlocks[i];if(!base)return;
  const target=planningTarget(),remaining=Math.max(0,target-plannedHours());
  if(target>0&&remaining<=0.001)return setStatus('Required hours are already fully planned.','err');
  const duration=target>0?Math.min(remaining,8):8;let startMin=hhmm(base.end)||540;
  for(let guard=0;guard<96;guard++){
    const endMin=startMin+Math.round(duration*60);
    if(endMin>23*60+45)return setStatus('No valid same-day quarter-hour block fits the remaining hours on this day.','err');
    const b={date:base.date,start:String(Math.floor(startMin/60)).padStart(2,'0')+':'+String(startMin%60).padStart(2,'0'),end:String(Math.floor(endMin/60)).padStart(2,'0')+':'+String(endMin%60).padStart(2,'0'),executionType:String(base.executionType||'ONSITE').toUpperCase()==='OFFSITE'?'OFFSITE':'ONSITE',execLoc:String(base.executionType||'ONSITE').toUpperCase()==='OFFSITE'?'':(base.execLoc||'HQ'),slotComment:''};
    const local=draftBlocks.filter((x,j)=>j!==i&&overlaps(x,b)),external=externalConflicts(b),provisional=actorRole.toLowerCase()==='auditor'?provisionalConflicts(b).flatMap(p=>(p.blocks||[]).filter(x=>x.date===b.date&&hhmm(b.start)<hhmm(x.end)&&hhmm(x.start)<hhmm(b.end))):[];
    if(!local.length&&!external.length&&!provisional.length){draftBlocks.push(b);draftBlocks.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start));q('#date').value=b.date;q('#start').value=b.start;q('#end').value=b.end;q('#comment').value='';renderDraft();setStatus('Additional block added on '+b.date+'.','ok');validate();return}
    const ends=[...local,...external,...provisional].map(x=>hhmm(x.end)).filter(Number.isFinite),next=ends.length?Math.max(...ends):0;
    if(!(next>startMin))break;startMin=next;
  }
  setStatus('No non-overlapping same-day block could be found.','err');
}
function syncVisibleSlotEditors(){const rows=[...document.querySelectorAll('#slotList .slotItem')];rows.forEach((row,i)=>{const b=draftBlocks[i];if(!b)return;const start=row.querySelector('[data-start]'),end=row.querySelector('[data-end]'),work=row.querySelector('[data-work]'),loc=row.querySelector('[data-location]'),comment=row.querySelector('[data-comment]');if(start)b.start=start.value||b.start;if(end)b.end=end.value||b.end;b.executionType=work&&work.value==='OFFSITE'?'OFFSITE':'ONSITE';b.execLoc=b.executionType==='OFFSITE'?'':(loc?loc.value:b.execLoc||'HQ');b.slotComment=comment?String(comment.value||'').trim():String(b.slotComment||'').trim()});draftBlocks.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start))}
function overlaps(a,b){return a.date===b.date&&hhmm(a.start)<hhmm(b.end)&&hhmm(b.start)<hhmm(a.end)}function externalConflicts(b){const email=q('#auditor').value,rows=(((model?.data||{}).overlays||{}).availability||{}).byAuditorEmail?.[email]||[],day=firestoreCalendar20?verifiedCalendarDay20(b.date):rows.find(r=>r.date===b.date);return(day?.slots||[]).filter(s=>{if(!s.start||!s.end||s.kind==='soft')return false;return hhmm(b.start)<hhmm(s.end)&&hhmm(s.start)<hhmm(b.end)})}function provisionalConflicts(b){const email=q('#auditor').value,rows=(((model?.data||{}).overlays||{}).reservations||{}).byAuditorEmail?.[email]||[],out=[];for(const p of rows)for(const x of p.blocks||[]){if(x.date===b.date&&hhmm(b.start)<hhmm(x.end)&&hhmm(x.start)<hhmm(b.end))out.push(p)}return out}function syncActiveSlotDetails(){const date=q('#date').value,i=draftBlocks.findIndex(b=>b.date===date);if(i<0)return;const b=currentBlock(),start=hhmm(b.start),end=hhmm(b.end);if(!start||end<=start)return;const conflicts=externalConflicts(b);if(conflicts.length||(actorRole.toLowerCase()==='auditor'&&provisionalConflicts(b).length))return;draftBlocks[i]=b;draftBlocks.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start));renderDraft();}function toggleCalendarDay(date,visualState){const existing=draftBlocks.some(b=>b.date===date),minExecutionDate=effectiveMinPlanningDate20();if(!existing&&minExecutionDate&&date<minExecutionDate){setStatus('Minimum audit interval: planning cannot start before '+minExecutionDate+'.','err');return}if(existing){draftBlocks=draftBlocks.filter(b=>b.date!==date);if(q('#date').value===date){q('#date').value='';q('#comment').value=''}renderDraft();setStatus('Day removed from planning.','ok');validate();return}const critical=criticalPlanningMessage20(selectedVisitWindow());if(critical){setStatus(critical,'err');return}if(!criticalPeriodDayAllowed20(date)){setStatus(criticalPeriodDayMessage20(date),'err');return}if(new Set(draftBlocks.map(b=>b.date)).size>=5){setStatus('Maximum 5 planning days.','err');return}const target=planningTarget();let remaining=Math.max(0,target-plannedHours()),splitPrior=null;if(target>0&&remaining<=0.001){const prior=composition20?.mode==='TOGETHER'&&draftBlocks.length===1?draftBlocks[0]:null;if(prior?._autoCombined20&&blockHours(prior)>8&&blockHours(prior)<=10&&target===blockHours(prior)){splitPrior=prior;remaining=target-8}else{setStatus('Required hours are already fully planned.','err');return}}if(visualState==='no'){setStatus('This day is hard unavailable and cannot be selected.','err');return}q('#date').value=date;const duration=target>0?Math.min(remaining,composition20?.mode==='TOGETHER'&&remaining<=10?10:8):8;let startMin=540,b={date,start:'09:00',end:'',executionType:'ONSITE',execLoc:q('#location').value||'HQ',slotComment:''};for(let guard=0;guard<96;guard++){const endMin=startMin+Math.round(duration*60);if(endMin>23*60+45){setStatus('No valid same-day quarter-hour slot fits the remaining hours on this day.','err');renderAvailability();return}b.start=String(Math.floor(startMin/60)).padStart(2,'0')+':'+String(startMin%60).padStart(2,'0');b.end=String(Math.floor(endMin/60)).padStart(2,'0')+':'+String(endMin%60).padStart(2,'0');const conflicts=externalConflicts(b),provisional=actorRole.toLowerCase()==='auditor'?provisionalConflicts(b).flatMap(p=>(p.blocks||[]).filter(x=>x.date===b.date&&hhmm(b.start)<hhmm(x.end)&&hhmm(x.start)<hhmm(b.end))):[];if(!conflicts.length&&!provisional.length)break;const next=Math.max(...[...conflicts,...provisional].map(x=>hhmm(x.end)).filter(Number.isFinite));if(!(next>startMin)){setStatus('No non-overlapping default slot could be found on this day.','err');renderAvailability();return}startMin=next}if(externalConflicts(b).length||(actorRole.toLowerCase()==='auditor'&&provisionalConflicts(b).length)){setStatus('No non-overlapping default slot could be found on this day.','err');renderAvailability();return}q('#start').value=b.start;q('#end').value=b.end;if(splitPrior){const t=hhmm(splitPrior.start)+480;splitPrior.end=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');delete splitPrior._autoCombined20}if(composition20?.mode==='TOGETHER'&&draftBlocks.length===0&&duration>8)b._autoCombined20=true;draftBlocks.push(b);draftBlocks.sort((x,y)=>x.date.localeCompare(y.date)||x.start.localeCompare(y.start));q('#comment').value='';renderDraft();setStatus('Day added to planning.','ok');validate()}function renderVisitComposition(){const set=model?.data?.audit?.companyPlanningSet||[],chosen=set.filter(r=>visitAuditIds.has(r.auditId));const labels=chosen.map(r=>(r.scopes||[]).join(', ')||'Scopes not recorded');const box=q('#companyPlanningSet');if(chosen.length>1){let note=box.querySelector('.visitCompositionNote');if(!note){note=document.createElement('div');note.className='visitCompositionNote';note.style.marginTop='8px';box.appendChild(note)}note.textContent=(combinedVisitSave20?'Combined visit: ':'Combined visit preview: ')+labels.join(' + ')}else{const note=box.querySelector('.visitCompositionNote');if(note)note.remove()}}function draftBlocksStructurallyValid(){const locs=new Set((model?.data?.audit?.locations||[]).map(x=>String(x.code||x.name||'').trim()).filter(Boolean));return draftBlocks.every(b=>{const start=hhmm(b.start),end=hhmm(b.end),type=String(b.executionType||'ONSITE').toUpperCase();if(!b.date||!start||end<=start)return false;if(type==='OFFSITE')return !String(b.execLoc||'').trim();return locs.has(String(b.execLoc||'').trim())})}
function hardDraftAvailabilityErrors(){const out=[],email=q('#auditor').value,rows=(((model?.data||{}).overlays||{}).availability||{}).byAuditorEmail?.[email]||[];for(const b of draftBlocks){const day=firestoreCalendar20?verifiedCalendarDay20(b.date):rows.find(r=>r.date===b.date);if(firestoreCalendar20&&!day)out.push('Availability has not been verified for '+b.date+'.');if(day?.visualState==='HARD_BLOCKED'&&((day?.slots||[]).some(s=>s.kind==='hard'&&(!s.start||!s.end))||!((day?.slots||[]).some(s=>s.kind==='hard'&&s.start&&s.end))))out.push('Auditor is unavailable on '+b.date+'.');if(externalConflicts(b).length)out.push('Selected time overlaps committed occupancy or a hard unavailability interval on '+b.date+'.');if(actorRole.toLowerCase()==='auditor'&&provisionalConflicts(b).length)out.push('Selected time overlaps provisional planning on '+b.date+' — Auditor self-planning is blocked.');}for(let i=0;i<draftBlocks.length;i++)for(let j=i+1;j<draftBlocks.length;j++)if(overlaps(draftBlocks[i],draftBlocks[j]))out.push('Planning blocks overlap on '+draftBlocks[i].date+'.');return[...new Set(out)]}
function validate(){const current=currentBlock(),start=hhmm(current.start),end=hhmm(current.end),hours=plannedHours(),target=planningTarget(),remaining=target-hours,offsite=plannedOffsiteHours(),maxOff=maxOffsiteHours(),policy=model?.data?.audit?.offsitePolicy||{};txt('#plannedHours',hours?hours.toFixed(2)+' h planned':'—');txt('#hoursSummary','Required '+target.toFixed(2)+' h · Planned '+hours.toFixed(2)+' h · Remaining '+remaining.toFixed(2)+' h');txt('#offsiteSummary',maxOff>0?'Off-site '+offsite.toFixed(2)+' h · Max '+maxOff.toFixed(2)+' h':(offsite>0?'Off-site not allowed for this scope':'No off-site allowance'));txt('#scopes',selectedVisitScopes20().join(', '));txt('#requiredHours',target?target.toFixed(2)+' h':'—');const a=model?.data?.audit||{},d=current.date,today=localToday(),selectedWindow=selectedVisitWindow(),inWindow=!d||(selectedWindow.valid&&d>=today&&d>=selectedWindow.from&&d<=selectedWindow.to&&criticalPeriodDayAllowed20(d));if(isGroupedPlanning20())txt('#window',selectedWindow.valid?[selectedWindow.from,selectedWindow.to].join(' → '):'No valid shared planning window');const executionDeadline=selectedExecutionDeadline20(a),overdueExecution=!!(executionDeadline&&draftBlocks.some(b=>b.date>executionDeadline)),exceptionBox=q('#executionException');exceptionBox.style.display=overdueExecution?'block':'none';if(!overdueExecution)q('#executionExceptionApproved').checked=false;const executionApproved=!overdueExecution||q('#executionExceptionApproved').checked,currentValid=!!(d&&start&&end>start&&inWindow),windowValid=selectedWindow.valid&&draftBlocks.every(b=>b.date>=selectedWindow.from&&b.date<=selectedWindow.to&&criticalPeriodDayAllowed20(b.date)),minExecutionDate=effectiveMinPlanningDate20(),minIntervalValid=draftBlocks.every(b=>!minExecutionDate||b.date>=minExecutionDate),candidate=selectedCandidate()||{},hardQualified=!(candidate.hardBlockQualification||candidate.ineligible),rotationValid=!!candidate.rotationState&&!['DEFERRED','LOADING','CHECK_FAILED','ROTATION_LIMIT'].includes(candidate.rotationState)&&!candidate.rotationCheckFailed,hoursComplete=target<=0||(visitAuditIds.size>1||composition20?.scopes?.length?Math.round(hours*60)===Math.round(target*60):Math.abs(Math.round(hours*60)-Math.round(target*60))<=15),offsiteValid=offsite<=maxOff+0.001&&!(offsite>0&&policy.requiresScopeAllocation&&!['TOGETHER','SEPARATELY','GROUPED'].includes(composition20?.mode)),hardAvailabilityErrors=hardDraftAvailabilityErrors(),blocksValid=draftBlocksStructurallyValid(),ok=model&&q('#auditor').value&&(actorRole.toLowerCase()!=='manager'||(auditorUidContextState20==='READY'&&!!candidate.auditorId))&&hardQualified&&rotationValid&&draftBlocks.length>0&&blocksValid&&windowValid&&minIntervalValid&&hoursComplete&&offsiteValid&&executionApproved&&!hardAvailabilityErrors.length&&!saveCompleted&&!saveOutcomeBlocked20&&(visitAuditIds.size>1||scopePlanningValid20());const combinedPreview=visitAuditIds.size>1&&!combinedVisitSave20;q('#save').disabled=!ok||combinedPreview;const saveReason=q('#saveBlockReason');saveReason.textContent=criticalPlanningMessage20(selectedWindow)||(combinedPreview?'This is a combined visit preview. Saving these separate audit records as one visit is not available.':'')||(overdueExecution&&!executionApproved?'A planned slot is after the execution deadline '+executionDeadline+'. Choose dates on or before that deadline, or confirm that ECAS has approved the exception.':'');saveReason.style.display=saveReason.textContent?'block':'none';q('#save').title=(!minIntervalValid&&minExecutionDate?'Minimum audit interval: not before '+minExecutionDate+'. ':'')+(hardAvailabilityErrors.join(' ')||'');renderPlanningConstraints();renderWarnings();return !q('#save').disabled}
  async function save(){syncVisibleSlotEditors();if(!validate())return;if(visitAuditIds.size>1&&!combinedVisitSave20)return;if(composition20&&visitAuditIds.size<2){if(batchDraft)return setStatus('Use the scope composition workflow for this audit.','err');return saveScopePlanning20();}const warnings=warningMessages();if(warnings.length&&!confirm(warnings.join('\\n')+'\\n\\nThese are soft warnings. Continue?'))return;const c=selectedCandidate()||{};if(c.hardBlockQualification||c.ineligible)return setStatus(c.ineligibleReason||'Selected auditor is not qualified for the required scopes.','err');const a=model?.data?.audit||{},body={auditId,sourceRevision:a.sourceRevision||'',auditorUid:actorRole.toLowerCase()==='manager'?c.auditorId:undefined,auditorEmail:q('#auditor').value,auditorName:c.name||q('#auditor').value,blocks:draftBlocks.slice(),visitAuditIds:[...visitAuditIds],visitMembers:[...visitAuditIds].map(id=>{const x=(a.companyPlanningSet||[]).find(r=>r.auditId===id);return{auditId:id,sourceRevision:x&&x.sourceRevision||''}}),executionExceptionApproved:!!q('#executionExceptionApproved').checked};if(batchDraft){if(!window.opener||window.opener.closed||!body.sourceRevision||body.visitAuditIds.length||body.visitMembers.length)return setStatus('This draft cannot be added to the batch.','err');delete body.visitAuditIds;delete body.visitMembers;window.opener.postMessage({type:'AMS_DEV_BATCH_DRAFT',body},location.origin);window.close();return;}q('#save').disabled=true;setStatus('Saving planning…','warn');const saveStarted=performance.now();try{const r=await fetch('/api/v1/planning/commit-handoff',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),x=await r.json(),receipt=handlePlanningSaveResponse20(r.ok,x,true,planningSaveUi20()),result=receipt.result||{};devLog('[SAVE_RESULT]',{auditId:auditId,state:receipt.state,commitStatus:receipt.commitStatus,projectionStatus:receipt.projectionStatus,totalMs:result.totalMs||0,bridgeMs:result.bridgeMs||0,gasRoundTripMs:x.gasRoundTripMs||0,bridgeRoundTripMs:x.bridgeRoundTripMs||0,verifyMs:result.verifyMs||0,saveMs:Math.round(performance.now()-saveStarted),debugTiming:result.debugTiming||null,sideEffectQueue:result.sideEffectQueue||null});if(result.sideEffectQueue&&result.sideEffectQueue.success===false)devLog('[SAVE_SIDE_EFFECT_WARNING]',{auditId:auditId,detail:result.sideEffectQueue.error||'Notification Queue append failed'});}catch(e){handlePlanningSaveError20(e,saveStarted);}}
  function loadWorkspace20(){return fetch('/api/v1/planning/workspace?auditId='+encodeURIComponent(auditId),{credentials:'same-origin',cache:'no-store'}).then(async r=>{const x=await r.json();if(!r.ok||x.ok===false)throw new Error(x.detail||x.error||'Planning read failed');model=x;draftBlocks=[];calendarRequests20.clear();calendarDays20.clear();const a=x.data?.audit||{};
 if(document.body.classList.contains('readjust20')){
  const current=await fetch('/api/v1/manager/readjust-time?'+new URLSearchParams({auditId}),{cache:'no-store'});
  if(current.ok){
   const booking=await current.json();
   a.status=booking.status||a.status;
   a.assignedTo=booking.assignedTo||a.assignedTo;
   a.planningJson=booking.planningJson||a.planningJson;
   if(booking.assignedTo&&booking.auditorUid){
    const sameAuditor=c=>String(c.email||'').trim().toLowerCase()===booking.assignedTo.toLowerCase();
    if(!(a.candidateAuditors||[]).some(sameAuditor))
     a.candidateAuditors=[...(a.candidateAuditors||[]),{email:booking.assignedTo,name:booking.assignedName||booking.assignedTo}];
    const candidate=a.candidateAuditors.find(sameAuditor);
    candidate.auditorId=booking.auditorUid;
    a.readjustAuditorUid=booking.auditorUid;
   }
  }
 }
 txt('#company',a.company);txt('#geo',[a.region,a.country].filter(Boolean).join(' · '));txt('#auditStatus',document.body.classList.contains('readjust20')?({Approved:'Pending acceptance',Accepted:'Ready'}[a.status]||a.status):a.status);const today=localToday(),effectiveFrom=a.planningWindowFrom&&a.planningWindowFrom>today?a.planningWindowFrom:today;txt('#window',a.planningWindowFrom&&a.planningWindowTo&&a.planningWindowFrom<=a.planningWindowTo?(a.planningWindowTo<today?a.planningWindowFrom+' → '+a.planningWindowTo+' · Expired':[effectiveFrom,a.planningWindowTo].filter(Boolean).join(' → ')):(a.mustCompleteBy?'Must be completed by '+a.mustCompleteBy:'—'));txt('#preferredMonths',a.preferredAuditMonths?'Preferred: '+a.preferredAuditMonths:'');txt('#scopes',(a.scopes||[]).join(', '));void loadScopePlanning20();const target=Number(a.formalHours??a.requiredHours??0);txt('#requiredHours',target?target.toFixed(2)+' h':'—');if(target){const s=hhmm(q('#start').value)||540,d=Math.min(target,8),t=s+Math.round(d*60);q('#end').value=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')}txt('#preassigned',a.preassignedAuditorDisplayName||a.preassignedAuditor||'—');const planningSet=Array.isArray(a.companyPlanningSet)?a.companyPlanningSet:[],planningSetBox=q('#companyPlanningSet'),relatedBox=q('#relatedAudits');relatedBox.style.display='none';if(planningSet.length>1){planningSetBox.style.display='block';visitAuditIds=new Set(planningSet.filter(r=>r.isPrimary).map(r=>r.auditId));planningSetBox.innerHTML='<strong>Company planning · this visit</strong><br>'+planningSet.map(r=>{const label=(r.scopes||[]).join(', ')||'Scopes not recorded',period=r.planningWindowFrom&&r.planningWindowTo?r.planningWindowFrom+' → '+r.planningWindowTo:r.mustCompleteBy?'Deadline '+r.mustCompleteBy:'No canonical window',state=r.plannedDates&&r.plannedDates.length?'Planned '+r.plannedDates.join(', '):r.planningState==='LIFECYCLE_PLANNED'?'Planned':'Unplanned',hours='Required '+Number(r.formalHours||r.requiredHours||0).toFixed(2)+' h',primary=planningSet.find(x=>x.isPrimary)||a,from=[primary.planningWindowFrom,r.planningWindowFrom].map(x=>String(x||'').trim()),to=[primary.planningWindowTo,r.planningWindowTo].map(x=>String(x||'').trim()),canonical=from.every(x=>/^\\d{4}-\\d{2}-\\d{2}$/.test(x))&&to.every(x=>/^\\d{4}-\\d{2}-\\d{2}$/.test(x)),overlap=canonical&&from.sort().at(-1)<=to.sort()[0],earlyWarning=r.isPrimary||r.planningState!=='UNPLANNED'?'':!canonical?'Cannot combine: canonical planning window missing; deadline alone is insufficient. Plan separately.':!overlap?'Cannot combine: planning windows do not overlap. Plan separately.':'',control=r.isPrimary?'<input type="checkbox" checked disabled>':r.planningState!=='UNPLANNED'?'<input type="checkbox" disabled>':earlyWarning?'<input type="checkbox" disabled title="'+escHtml(earlyWarning)+'">':'<input type="checkbox" data-visit-audit="'+escHtml(r.auditId)+'">';return '<div style="margin-top:6px">'+control+' <strong>'+escHtml(label)+'</strong> · '+hours+' · '+escHtml(period)+' · '+escHtml(state)+(r.isPrimary?' · Primary':'')+(earlyWarning?'<div class="muted" style="color:#92400e;margin:4px 0 4px 24px">⚠ '+escHtml(earlyWarning)+'</div>':'')+'</div>'}).join('');planningSetBox.querySelectorAll('[data-visit-audit]').forEach(el=>el.addEventListener('change',()=>{const auditId=el.dataset.visitAudit;if(el.checked)visitAuditIds.add(auditId);else visitAuditIds.delete(auditId);const visitWindow=selectedVisitWindow();if(!visitWindow.valid&&!visitWindow.criticalReason){visitAuditIds.delete(auditId);el.checked=false;let notice=planningSetBox.querySelector('.visitWindowConflict20');if(!notice){notice=document.createElement('div');notice.className='visitWindowConflict20';notice.style.cssText='margin-top:8px;padding:8px;border:1px solid #c77c19;border-radius:4px;color:#92400e';planningSetBox.appendChild(notice)}notice.textContent='Cannot combine these audits: the planning windows do not overlap, or one audit lacks a valid planning window. Plan the second audit separately; its deadline is not an authorization to bypass the planning window.';setStatus('Combined planning blocked: no shared valid planning window. The original calendar remains available.','err');}else{const notice=planningSetBox.querySelector('.visitWindowConflict20');if(notice)notice.remove()}renderVisitComposition();renderPlanningConstraints();const effectiveWindow=selectedVisitWindow();q('#date').min=effectiveWindow.valid?effectiveWindow.from:'';q('#date').max=effectiveWindow.valid?effectiveWindow.to:'';renderAvailability();validate()}));renderVisitComposition()}else planningSetBox.style.display='none';const minDate=effectiveFrom;q('#date').min=minDate;q('#date').max=a.planningWindowTo||'';const loc=q('#location');loc.innerHTML='';for(const x of a.locations||[]){const o=document.createElement('option');o.value=x.code||x.name||'HQ';o.textContent=(x.code||'HQ')+(x.name&&x.name!==x.code?' · '+x.name:'');loc.appendChild(o)}if(!loc.options.length){const o=document.createElement('option');o.value='HQ';o.textContent='HQ';loc.appendChild(o)}const offsiteOption=[...q('#executionType').options].find(o=>o.value==='OFFSITE');if(offsiteOption){offsiteOption.disabled=!(Number(a.maxOffsiteHours||0)>0)||!!a.offsitePolicy?.requiresScopeAllocation;offsiteOption.textContent=a.offsitePolicy?.requiresScopeAllocation?'Off-site · scope allocation required':(Number(a.maxOffsiteHours||0)>0?'Off-site · max '+Number(a.maxOffsiteHours||0).toFixed(2)+' h':'Off-site · not allowed')}syncExecutionTypeUi();const sel=q('#auditor');sel.length=1;sel.selectedIndex=0;for(const c of a.candidateAuditors||[]){if(actorRole.toLowerCase()==='manager'&&auditorUidContextState20==='READY')c.auditorId=auditorUidMap20.get(String(c.email||'').trim().toLowerCase())||'';const o=document.createElement('option');o.value=c.email;o.textContent=(c.name||c.email)+(c.isPreassigned?' · preassigned':'');o.dataset.blocked=c.blockedWeekdays||'';sel.appendChild(o)}if(a.candidateAuditors?.length){const savedAuditor=String(a.assignedTo||'').trim().toLowerCase(),savedCandidate=savedAuditor&&a.candidateAuditors.find(c=>String(c.email||'').trim().toLowerCase()===savedAuditor),initialCandidate=savedCandidate||(document.body.classList.contains('readjust20')?{email:''}:a.candidateAuditors[0]);sel.value=initialCandidate.email;txt('#auditorMeta',initialCandidate.blockedWeekdays?'Default less available: '+initialCandidate.blockedWeekdays:'');renderPlanningConstraints();if(a.actorMode==='AUDITOR'){sel.disabled=true;txt('#auditorMeta',(initialCandidate.name||initialCandidate.email)+' · fixed for Auditor self-planning'+(initialCandidate.blockedWeekdays?' · Default less available: '+initialCandidate.blockedWeekdays:''));}}try{const savedPlanning=typeof a.planningJson==='string'?JSON.parse(a.planningJson||'{}'):(a.planningJson||{}),savedBlocks=Array.isArray(savedPlanning)?savedPlanning:(Array.isArray(savedPlanning.blocks)?savedPlanning.blocks:[]);if(savedBlocks.length){draftBlocks=savedBlocks.map(b=>({date:String(b.date||'').slice(0,10),start:String(b.start||''),end:String(b.end||''),executionType:String(b.executionType||b.workType||'ONSITE').toUpperCase()==='OFFSITE'?'OFFSITE':'ONSITE',execLoc:String(b.execLoc||b.executionLocation||b.location||'HQ')||'HQ',slotComment:String(b.slotComment||b.comment||'')})).filter(b=>b.date&&b.start&&b.end);const first=draftBlocks[0];if(first){q('#date').value=first.date;q('#start').value=first.start;q('#end').value=first.end;q('#executionType').value=first.executionType||'ONSITE';if(first.execLoc&&[...q('#location').options].some(o=>o.value===first.execLoc))q('#location').value=first.execLoc;q('#comment').value=first.slotComment||'';syncExecutionTypeUi()}renderDraft();devLog('[PLANNING_HYDRATE]',{auditId:auditId,blocks:draftBlocks.length,auditorEmail:q('#auditor').value});}}catch(e){devLog('[PLANNING_HYDRATE_ERROR]',{auditId:auditId,detail:String(e&&e.message||e)})}const cc=a.companyContext||{},locSummary=(a.locations||[]).map(x=>[x.code,x.name,x.gps,x.comment].filter(Boolean).join(' · ')).join(' | '),ctxLines=[];if(cc.number||cc.group)ctxLines.push([cc.number?'No. '+cc.number:'',cc.group?'Group '+cc.group:''].filter(Boolean).join(' · '));if(cc.contactName||cc.contactPhone||cc.contactEmail)ctxLines.push('Contact: '+[cc.contactName,cc.contactPhone,cc.contactEmail].filter(Boolean).join(' · '));if(cc.timeZone)ctxLines.push('Time zone: '+cc.timeZone);if(cc.blockedWeekdays)ctxLines.push('Company less available: '+cc.blockedWeekdays);if(cc.preferredTimeWindow)ctxLines.push('Preferred hours: '+cc.preferredTimeWindow);if(locSummary)ctxLines.push('Locations: '+locSummary);if(cc.comments)ctxLines.push('General comments: '+cc.comments);if(cc.auditorComments)ctxLines.push('Company auditor comments: '+cc.auditorComments);if(a.managerCommentLast)ctxLines.push('Audit/visit manager note: '+a.managerCommentLast);if(a.auditorCommentLast)ctxLines.push('Audit/visit auditor note: '+a.auditorCommentLast);txt('#companyContext',ctxLines.join('\\n'));q('#timing').textContent=(x.timing?.totalMs||0)+' ms server';setStatus('Ready','ok');renderAvailability();validate();loadRotation();}).catch(e=>setStatus(e.message,'err'));}void loadWorkspace20();async function loadRotation(){const email=q('#auditor').value;if(!email){txt('#rotationMeta','');return}const candidate=selectedCandidate(),nativeRotation=firestoreCalendar20,auditorUid=String(candidate?.auditorId||candidate?.auditorUid||'').trim();if(nativeRotation&&!auditorUid&&actorRole.toLowerCase()==='manager'){txt('#rotationMeta','Rotation: loading auditor identity…');return;}if(candidate){candidate.rotationState='LOADING';candidate.rotationCheckFailed=false}txt('#rotationMeta','Rotation: loading…');validate();const rotationStarted=performance.now();try{const r=await fetch(nativeRotation?'/api/v1/planning/toolkit-rotation?'+new URLSearchParams({auditId,auditorUid}):'/api/v1/planning/rotation?auditId='+encodeURIComponent(auditId)+'&auditorEmail='+encodeURIComponent(email),{credentials:'same-origin',cache:'no-store'}),x=await r.json();if(q('#auditor').value!==email)return;const rotationClientMs=Math.round(performance.now()-rotationStarted);const rotationPerf={auditId:auditId,auditorEmail:email,clientMs:rotationClientMs,readOwner:x.__rotationReadOwner||'',cloudRunCache:x.__rotationCache||'',readServerMs:x.__serverMs||null,bridgeTiming:x.__bridgeTiming||null};console.info('[ROTATION_PERF]',rotationPerf);devLog('[ROTATION_PERF]',rotationPerf);if(!r.ok||x.success===false)throw new Error(x.message||x.error||'Rotation read failed');const a=x.auditor||{},parts=[];const rs=a.rotationByScope||{};for(const sc of Object.keys(rs)){const m=rs[sc]||{};parts.push(sc+': '+Number(m.performedCount||0)+'/'+(m.maxAllowed==null?'—':Number(m.maxAllowed))+(m.atLimit?' limit reached':m.nearLimit?' near limit':''))}if(!Object.keys(rs).length&&a.maxAllowed!=null)parts.push('Rotation '+Number(a.performedCount||0)+' / '+Number(a.maxAllowed));if(a.hardBlockQualification)parts.push('NOT QUALIFIED');txt('#rotationMeta',parts.join(' · ')||'Rotation: OK');const candidate=selectedCandidate();if(candidate){candidate.rotationState=a.hardBlockQualification?'HARD_QUALIFICATION':a.softBlockRotation?'ROTATION_LIMIT':a.nearRotationLimit?'NEAR_ROTATION_LIMIT':'OK';candidate.rotationWarning=a.softBlockRotation?'Rotation limit reached for one or more required scopes. Planning is blocked unless a governed +1 exception is explicitly available and approved.':a.nearRotationLimit?'Auditor is near the rotation limit.':null;candidate.performedCount=a.performedCount;candidate.maxAllowed=a.maxAllowed;candidate.rotationCheckFailed=false}renderWarnings();validate()}catch(e){const candidate=selectedCandidate(),detail=String(e&&e.message||e||'Rotation read failed');if(candidate){candidate.rotationState='CHECK_FAILED';candidate.rotationWarning='Rotation check temporarily unavailable: '+detail;candidate.rotationCheckFailed=true}txt('#rotationMeta','Rotation check temporarily unavailable · '+detail);devLog('[ROTATION_ERROR]',{auditId:auditId,auditorEmail:email,detail:detail,clientMs:Math.round(performance.now()-rotationStarted)});renderWarnings();validate()}}q('#prevWindow').addEventListener('click',()=>{const a=model?.data?.audit||{},today=localToday(),window=selectedVisitWindow(),min=window.valid&&window.from>today?window.from:today;calendarAnchor=addDaysIso(calendarAnchor,-CALENDAR_SHIFT_DAYS);if(calendarAnchor<min)calendarAnchor=min;renderAvailability()});q('#nextWindow').addEventListener('click',()=>{const a=model?.data?.audit||{},window=selectedVisitWindow(),max=window.valid?window.to:calendarAnchor;calendarAnchor=addDaysIso(calendarAnchor,CALENDAR_SHIFT_DAYS);if(calendarAnchor>max)calendarAnchor=max;renderAvailability()});q('#todayWindow').addEventListener('click',()=>{const a=model?.data?.audit||{},today=localToday(),window=selectedVisitWindow(),min=window.valid&&window.from>today?window.from:today,max=window.valid?window.to:min;calendarAnchor=today<min?min:today>max?max:today;renderAvailability()});q('#auditor').addEventListener('change',function(){const o=this.options[this.selectedIndex];txt('#auditorMeta',o?.dataset.blocked?'Default less available: '+o.dataset.blocked:'');renderPlanningConstraints();renderAvailability();validate();loadRotation();verifyScopeAuditor20()});for(const id of ['#start','#end'])q(id).addEventListener('input',function(){this.value=snapQuarter(this.value)});q('#date').addEventListener('change',function(){const b=draftBlocks.find(x=>x.date===this.value);if(b){q('#start').value=b.start;q('#end').value=b.end;q('#executionType').value=String(b.executionType||'ONSITE').toUpperCase()==='OFFSITE'?'OFFSITE':'ONSITE';if(b.execLoc&&[...q('#location').options].some(o=>o.value===b.execLoc))q('#location').value=b.execLoc;q('#comment').value=b.slotComment||'';syncExecutionTypeUi()}renderAvailability();validate()});bindRange20(q('#start'),q('#end'),updateTimeRange20);q('#start').addEventListener('change',()=>{syncActiveSlotDetails();validate()});q('#executionType').addEventListener('change',()=>{syncExecutionTypeUi();syncActiveSlotDetails();validate()});for(const id of ['#end','#location','#comment'])q(id).addEventListener('change',()=>{syncActiveSlotDetails();validate()});q('#save').addEventListener('click',save);q('#executionExceptionApproved').addEventListener('change',validate);})();</script></body></html>`;
}
async function handlePlanning(req,res,u){
  const identity=await sessionIdentity(req);if(!identity){const next=safeLoginDestination(u.pathname+u.search,'Manager');res.writeHead(303,{'location':'/?next='+encodeURIComponent(next),'cache-control':'no-store'});return res.end();}if(!['manager','auditor'].includes(clean(identity.role).toLowerCase()))return sendJson(res,403,{ok:false,error:'ROLE_FORBIDDEN'});
  const auditId=clean(u.searchParams.get('auditId'));if(!auditId)return sendJson(res,400,{ok:false,error:'AUDIT_ID_REQUIRED'});const batchDraft=u.searchParams.get('batchDraft')==='1';
  const readjust=u.searchParams.get('mode')==='readjust';
  const productionFirestore=RUNTIME_ENV==='PROD'&&process.env.AMS_PROD_FIRESTORE_ONLY==='true';
  const manager=clean(identity.role).toLowerCase()==='manager';
  const readjustEnabled=productionFirestore?process.env.AMS_PROD_NATIVE_READJUST_ENABLED==='true':
   RUNTIME_ENV==='DEV'&&process.env.AMS_DEV_NATIVE_READJUST_ENABLED==='true';
  if(readjust&&(batchDraft||!readjustEnabled||!manager))
   return sendJson(res,403,{ok:false,error:'MANAGER_READJUST_REQUIRED'});
  if(readjust)return sendHtml(res,200,planningHtml(auditId,identity,false,true));
  const batchEnabled=productionFirestore||RUNTIME_ENV==='DEV'&&process.env.AMS_DEV_FIRESTORE_ATOMIC_PLANNING_ENABLED==='true';
  if(batchDraft&&(!manager||!batchEnabled))return sendJson(res,403,{ok:false,error:'MANAGER_BATCH_REQUIRED'});
  if(batchDraft)return sendHtml(res,200,planningHtml(auditId,identity,true));
  return sendHtml(res,200,planningHtml(auditId,identity));
}
function proxy(req,res){
  const options={hostname:'127.0.0.1',port:INNER_PORT,path:req.url,method:req.method,headers:{...req.headers,host:'127.0.0.1:'+INNER_PORT}};
  const p=http.request(options,inner=>{const headers={...inner.headers};res.writeHead(inner.statusCode||502,headers);inner.pipe(res);});p.on('error',err=>sendJson(res,502,{ok:false,error:'INNER_PROXY_FAILED',detail:clean(err&&err.message||err)}));req.pipe(p);
}
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/'&&req.method==='GET'){
    const identity=await sessionIdentity(req);
    if(!identity){
      if((u.searchParams.has('auditId')||u.searchParams.get('status')==='APPROVED')&&!u.searchParams.has('next')){
        const role=String(u.searchParams.get('emailAction')||'').toUpperCase()==='APPROVE'?'Manager':'Auditor';
        const dest=safeLoginDestination(u.pathname+u.search,role);
        if(dest!=='/'){res.writeHead(303,{'location':'/?next='+encodeURIComponent(dest),'cache-control':'no-store'});return res.end();}
      }
      return sendHtml(res,200,RUNTIME_ENV==='DEV'?cloudAuthLoginHtml():(OTP_ENABLED?cloudAuthLoginHtml().replace(/<section id="shortcut">[\s\S]*?<\/section>/,''):portalLoginHtml()));
    }
    const destination=safeLoginDestination(u.searchParams.get('next'),identity.role);if(destination!=='/'){res.writeHead(303,{'location':destination,'cache-control':'no-store'});return res.end();}
    return proxy(req,res);
  }
  if(u.pathname==='/auth/otp/request'&&req.method==='POST'){try{return await cloudAuthRequest(req,res);}catch(err){const detail=clean(err&&err.message||'');const reason=detail==='AUTH_BRIDGE_INVALID_REPLY'?'AUTH_BRIDGE_INVALID_REPLY':detail.startsWith('AUTH_BRIDGE_HTTP_')?'AUTH_BRIDGE_HTTP_ERROR':err&&err.name==='TimeoutError'?'AUTH_BRIDGE_TIMEOUT':'AUTH_BRIDGE_REQUEST_FAILED';return sendJson(res,503,{ok:false,error:reason});}}
  if(u.pathname==='/auth/otp/verify'&&req.method==='POST'){try{return await cloudAuthVerify(req,res);}catch(err){const message=clean(err?.message||'');const category=message==='AUTH_BRIDGE_NOT_CONFIGURED'?'AUTH_BRIDGE_NOT_CONFIGURED':message==='AUTH_BRIDGE_INVALID_REPLY'?'AUTH_BRIDGE_INVALID_REPLY':message.startsWith('AUTH_BRIDGE_HTTP_')?'AUTH_BRIDGE_HTTP_ERROR':err?.name==='AbortError'?'AUTH_BRIDGE_TIMEOUT':message.includes('fetch failed')?'AUTH_BACKEND_NETWORK_FAILED':'AUTH_EXCHANGE_OR_BACKEND_FAILED';console.error('AMS_AUTH_OTP_VERIFY_FAILURE',category,JSON.stringify({name:clean(err?.name),message:message.slice(0,160)}));return sendJson(res,503,{ok:false,error:category});}}
  if(u.pathname==='/auth/dev-login'&&req.method==='POST'){try{return await handleDevLogin(req,res);}catch(err){return sendJson(res,500,{ok:false,error:'DEV_LOGIN_FAILED',detail:clean(err&&err.message||err)});}}
  if(u.pathname==='/auth/logout'&&req.method==='POST'){try{return await handleSecureLogout(req,res);}catch{return sendJson(res,503,{ok:false,error:'AUTH_REVOCATION_UNAVAILABLE'});}}

  if(u.pathname==='/auth/signed-handoff'&&req.method==='POST'){try{return await handleManagerSessionHandoff(req,res);}catch(err){return sendJson(res,500,{ok:false,error:'MANAGER_SESSION_HANDOFF_FAILED',detail:clean(err&&err.message||err)});}}
  // Legacy email links are navigation-only: GET must never commit ACCEPT.
  if(u.pathname==='/email-action'&&req.method==='GET'){
    const id=clean(u.searchParams.get('auditId'));
    const safeId=/^[\p{L}\p{N}_,.-]{1,120}$/u.test(id);
    const action=clean(u.searchParams.get('action')).toUpperCase();
    const query=new URLSearchParams({auditId:id});
    if(['ACCEPT','CANCEL','APPROVE'].includes(action))query.set('emailAction',action);
    const dest=safeId?'/?'+query:'/';
    res.writeHead(303,{'location':dest,'cache-control':'no-store'});
    return res.end();
  }
  if(u.pathname==='/planning'&&req.method==='GET'){try{return await handlePlanning(req,res,u);}catch(err){return sendJson(res,500,{ok:false,error:'PLANNING_2_0_OPEN_FAILED',detail:clean(err&&err.message||err)});}}
  if(u.pathname==='/api/v1/planning/rotation'&&req.method==='GET'){return handlePlanningRotation(req,res,u);}
  if(u.pathname==='/api/v1/planning/commit-handoff'&&req.method==='POST'){return handlePlanningCommitHandoff(req,res);}
  if(u.pathname==='/health'&&req.method==='GET'){try{const r=await fetch('http://127.0.0.1:'+INNER_PORT+'/health',{redirect:'manual'});const inner=await r.json();return sendJson(res,r.status,{...inner,build:BUILD,innerBuild:inner.build||'',planningSurface:'EXTERNAL_FOCUSED_2_0',planningReadOwner:'CLOUD_RUN_FOCUSED_READ',planningWriteOwner:'CLOUD_RUN_DIRECT_SHEETS_MANAGER_PLAN',managerSessionHandoff:'SIGNED_POST_GAS_CANONICAL_AUTH',portalLoginOwner:'CLOUD_RUN_DIRECT',runtimeEnv:RUNTIME_ENV,devDirectLogin:RUNTIME_ENV==='DEV',handoffKeyConfigured:WRITE_KEY.length>=32,gasWriteUrlConfigured:!!GAS_WRITE_URL,sessionSecretConfigured:SESSION_SECRET.length>=32});}catch(err){return sendJson(res,500,{ok:false,error:'INNER_HEALTH_FAILED',build:BUILD,detail:clean(err&&err.message||err)});}}
  return proxy(req,res);
}).listen(PUBLIC_PORT,'0.0.0.0');
import {createReferenceTablesFirestoreStore20,referenceMatrix20} from './reference-tables-firestore-20.js';
