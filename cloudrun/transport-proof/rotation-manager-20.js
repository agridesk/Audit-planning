const table=document.getElementById('rows');
const message=document.getElementById('message');
const search=document.getElementById('search');
let records=[];
const companyFilter=document.getElementById('companyFilter');
const auditorFilter=document.getElementById('auditorFilter');
const statusFilter=document.getElementById('statusFilter');
const scopeFilter=document.getElementById('scopeFilter');
const includeTestData=document.getElementById('includeTestData');
const testDataControl=document.getElementById('testDataControl');
const rotationStatuses={
 AT_LIMIT:{label:'Rotation limit reached',description:'The current auditor has reached the rotation limit for this company and scope.'},
 NEAR_LIMIT:{label:'1 audit remaining',description:'The current auditor can perform one more audit before reaching the rotation limit.'},
 AVAILABLE:{label:'Auditor can continue',description:'The current auditor is below the rotation limit for this company and scope.'},
 HISTORICAL:{label:'Previous auditor',description:'This auditor has completed earlier audits for this company and scope.'},
 REVIEW_REQUIRED:{label:'Review required',description:'Check the rotation history before assigning the auditor.'}
};
statusFilter.replaceChildren(new Option('All statuses',''),...Object.entries(rotationStatuses)
 .filter(([code])=>code!=='REVIEW_REQUIRED').map(([code,{label}])=>new Option(label,code)));
function populate(select,values){const selected=select.value;select.replaceChildren();const first=document.createElement('option');first.value='';first.textContent=select===scopeFilter?'All scopes':'All auditors';select.append(first);for(const v of [...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'}))){const o=document.createElement('option');o.value=v;o.textContent=v;select.append(o)}select.value=selected;}
function populateCompanies(){
 const selected=companyFilter.value;
 const companies=new Map();
 for(const {companyUid,company} of records){
  if(companyUid&&!companies.has(companyUid))companies.set(companyUid,company);
 }
 const sorted=[...companies].sort(([,a],[,b])=>a.localeCompare(b,'en',{sensitivity:'base'}));
 const options=[['','All companies'],...sorted].map(([value,label])=>{
  const option=document.createElement('option');
  option.value=value;option.textContent=label;
  return option;
 });
 companyFilter.replaceChildren(...options);
 companyFilter.value=companies.has(selected)?selected:'';
}
function render(){
 table.replaceChildren();
 const q=search.value.trim().toLowerCase();
 for(const item of records.filter(r=>(!companyFilter.value||r.companyUid===companyFilter.value)&&(!auditorFilter.value||r.auditorUid===auditorFilter.value)&&(!scopeFilter.value||r.slot===scopeFilter.value)&&(!statusFilter.value||r.status===statusFilter.value)&&[r.company,r.scope,r.auditor,r.auditorUid].join(' ').toLowerCase().includes(q))){
  const tr=document.createElement('tr');if(item.testData){tr.classList.add('test-data-row');tr.title='TEST DATA — excluded from normal rotation view';}
  for(const key of ['company','scope','auditor','years','consecutiveYears','maximum','status']){
   const td=document.createElement('td');
   if(key==='status'){
    const status=Object.hasOwn(rotationStatuses,item.status)?rotationStatuses[item.status]:null;
    const badge=document.createElement('span');
    badge.className=status?'status-'+item.status:'status-HISTORICAL';
    badge.style.cssText='display:inline-block;padding:3px 8px;border:1px solid currentColor;border-radius:6px;white-space:nowrap;font-size:12px;line-height:1.35';
    badge.textContent=status?.label||'Status unavailable';
    if(status)badge.title=status.description;
    td.append(badge);
   }else{
    td.textContent=key==='consecutiveYears'?(item.current?item.consecutiveYears+'/'+item.maximum:'—'):String(item[key]??'');
   }
   tr.append(td);
  }
  tr.style.cursor='pointer';if(!item.testData)tr.title='Click to view this auditor’s completed audits';tr.addEventListener('click',()=>showDetail(item));
  table.append(tr);
 }
}
function showDetail(item){
 const panel=document.getElementById('detail');panel.replaceChildren();panel.hidden=false;
 const title=document.createElement('h3');title.textContent=(item.testData?'TEST DATA · ':'')+item.company+' · '+item.scope+' · '+item.auditor+' ('+item.consecutiveYears+'/'+item.maximum+')';panel.append(title);
 const note=document.createElement('p');note.textContent=item.current?'Current auditor. Completed audits shown newest first.':'Previous auditor. Historical audit years do not represent the current rotation position.';panel.append(note);
 const list=document.createElement('ol');for(const event of item.history||[]){const line=document.createElement('li');line.textContent=event.date+' — '+event.auditor;list.append(line);}panel.append(list);
 const close=document.createElement('button');close.textContent='Close details';close.onclick=()=>{panel.hidden=true;};panel.append(close);
 panel.scrollIntoView({block:'nearest',behavior:'smooth'});
}
async function refresh(){
 message.textContent='Loading...';
 try{
  const response=await fetch('/api/v1/rotation'+(includeTestData.checked?'?includeTestData=1':''),{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const result=await response.json();
  if(result.success!==true)throw Error(result.error||'Rotation read failed');
  records=result.rows||[];
  if(records.some(item=>item.status==='REVIEW_REQUIRED')&&!Array.from(statusFilter.options).some(option=>option.value==='REVIEW_REQUIRED'))
   statusFilter.add(new Option(rotationStatuses.REVIEW_REQUIRED.label,'REVIEW_REQUIRED'));
  testDataControl.hidden=result.testDataAvailable!==true;
  if(!result.testDataAvailable)includeTestData.checked=false;
  const personal=result.role==='auditor';
  auditorFilter.closest('label').hidden=personal;
  if(personal){auditorFilter.value='';document.getElementById('rotationTitle').textContent='My Rotation Overview';}
  populate(scopeFilter,records.map(r=>r.slot));
  for(const option of scopeFilter.options){const item=records.find(r=>r.slot===option.value);if(item)option.textContent=item.scope;}
  populateCompanies();
  populate(auditorFilter,records.map(r=>r.auditorUid));
  for(const option of auditorFilter.options){const item=records.find(r=>r.auditorUid===option.value);if(item)option.textContent=item.auditor;}
  message.textContent=records.length+' auditor histories · read-only'+(result.includeTestData?' · TEST DATA INCLUDED':'');
  const issues=result.issues||[];
  const quality=document.getElementById('quality');quality.hidden=!issues.length;quality.textContent=issues.length?issues.length+' source records excluded: '+issues.map(x=>'row '+x.row+' ('+x.reason+')').join(', '):'';
  render();
 }catch(error){message.textContent='Unable to load rotation: '+error.message;}
}
document.getElementById('reload').addEventListener('click',refresh);
includeTestData.addEventListener('change',refresh);
search.addEventListener('input',render);
function resetFilters(){
 for(const filter of [companyFilter,auditorFilter,scopeFilter,statusFilter,search])filter.value='';
 render();
}
resetFilters();
window.addEventListener('pageshow',event=>{if(event.persisted)resetFilters();});
refresh();

for(const element of [companyFilter,auditorFilter,scopeFilter,statusFilter])element.addEventListener('change',render);
document.getElementById('resetFilters').addEventListener('click',resetFilters);
