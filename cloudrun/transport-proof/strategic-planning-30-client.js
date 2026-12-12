const form=document.querySelector('#period');
const statusLine=document.querySelector('#status');
const results=document.querySelector('#results');
const inputs=form.elements;
inputs.year.value=new Date().getFullYear();
function configurePeriod(){
 for(const [name,mode] of [['year','CALENDAR_YEAR'],['from','CUSTOM'],['through','CUSTOM']]){
  const enabled=inputs.mode.value===mode;
  document.querySelector('#'+name+'-field').hidden=!enabled;
  inputs[name].disabled=!enabled;
  inputs[name].required=enabled;
 }
}
function section(title,description,entries){
 const block=document.createElement('section');
 const heading=document.createElement('h2');
 heading.textContent=title;
 const intro=document.createElement('p');
 intro.textContent=description;
 block.append(heading,intro);
 if(entries.length){
  const list=document.createElement('ul');
  for(const entry of entries){
   const item=document.createElement('li');
   item.textContent=entry;
   list.append(item);
  }
  block.append(list);
 }
 results.append(block);
}
async function load(){
 const button=form.querySelector('button');
 button.disabled=true;
 statusLine.textContent='Loading Firestore data…';
 results.replaceChildren();
 try{
  const response=await fetch('/api/v1/manager/strategic-planning?'+new URLSearchParams(new FormData(form)));
  const report=await response.json();
  if(!response.ok)throw Error(report.error);
  const {period,demand,identity,capacity,risk,clientReport}=report;
  statusLine.textContent=period.from+' to '+period.through;
  const count=kind=>demand.obligations.filter(row=>row.kind===kind&&row.bucket!=='OUTSIDE_PERIOD').length;
  section('Audit Demand',count('CONFIRMED')+' confirmed obligations · '+count('POTENTIAL')+' potential recurring obligations.',
   demand.obligations.filter(row=>row.bucket!=='OUTSIDE_PERIOD').map(row=>
    [row.bucket,row.kind,row.companyUid,row.scopeCode,row.formalHours===null?'Hours unknown':row.formalHours+' h'].join(' · ')));
  section('Auditor Capacity','Booked time is available. Commitment, availability and eligible headroom are unverified.',
   capacity.auditors.map(row=>row.auditorId+' · '+row.assignedMinutes/60+' h booked'));
  section('Risk Radar',risk.overdue.length+' overdue · '+risk.issues.length+' source or model issues.',
   risk.issues.map(row=>[row.code,row.id,row.companyUid,row.scopeCode].filter(Boolean).join(' · ')));
  section('Client Capacity Report','Confirmed demand by attributable client. Eligible capacity and shortfalls are unknown.',
   clientReport.clients.map(row=>[row.clientCode??'Client unknown',row.visits+' visits',row.obligations+' obligations',
    row.knownFormalVisitHours+' known hours',row.unknownFormalVisits+' visits with unknown hours'].join(' · ')));
  section('Audit identity',identity.review+' to review · '+identity.ready+' with a derivable identity.',
   identity.rows.filter(row=>row.disposition==='REVIEW').map(row=>[row.code,row.auditId,row.obligationId].filter(Boolean).join(' · ')));
 }catch(error){
  statusLine.textContent='Unable to load strategic planning. '+error.message;
 }finally{button.disabled=false;}
}
inputs.mode.addEventListener('change',configurePeriod);
form.addEventListener('submit',event=>{event.preventDefault();void load();});
configurePeriod();
void load();
