function openGridDialog20({title,message,inputLabel,externalReasonLabel,confirmLabel}){
  return new Promise(resolve=>{
   const dialog=document.createElement('dialog');
   dialog.className='company-create-dialog';
   dialog.setAttribute('aria-label',title);
   const form=document.createElement('form');
   form.method='dialog';
   const heading=document.createElement('h2');
   heading.textContent=title;
   const description=document.createElement('p');
   description.textContent=message;
   form.append(heading,description);
   let input,externalReason;
   if(inputLabel){
    const label=document.createElement('label');
    input=document.createElement('input');
    input.type='text';
    input.required=true;
    input.maxLength=4000;
    label.append(inputLabel,input);
    form.append(label);
   }
   if(input&&externalReasonLabel){
    const label=document.createElement('label');
    externalReason=document.createElement('input');
    externalReason.type='text';
    externalReason.required=true;
    externalReason.maxLength=2000;
    let edited=false;
    input.addEventListener('input',()=>{
     if(!edited){
      externalReason.value=input.value;
      externalReason.setCustomValidity('');
     }
    });
    externalReason.addEventListener('input',()=>{
     edited=true;
     externalReason.setCustomValidity('');
    });
    label.append(externalReasonLabel,externalReason);
    form.append(label);
   }
   const controls=document.createElement('div');
   controls.className='company-create-actions';
   const confirm=document.createElement('button');
   confirm.type='submit';
   confirm.className='primary';
   confirm.textContent=confirmLabel;
   const back=document.createElement('button');
   back.type='button';
   back.textContent='Go back';
   back.onclick=()=>dialog.close();
   controls.append(confirm,back);
   form.append(controls);
   dialog.append(form);
   let result=input?null:false;
   form.onsubmit=event=>{
    event.preventDefault();
    const value=input?input.value.trim():true;
    if(!value){input.focus();return;}
    if(externalReason){
     const external=externalReason.value.trim();
     if(!external||external.length>2000){
      externalReason.setCustomValidity(!external?'Enter a reason for ECAS.':'Use at most 2,000 characters for the ECAS reason.');
      externalReason.reportValidity();
      return;
     }
     result={reason:value,externalReason:external};
    }else result=value;
    dialog.close();
   };
   dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
   document.body.append(dialog);
   dialog.showModal();
  });
}

function auditDay20(value){
 const day=String(value??'').trim();
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&new Date(day+'T00:00:00Z').toJSON()?.slice(0,10)===day?day:'';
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
 const isTime=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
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


(function(){
"use strict";
var all=[];
var currentView="open";
var openCounts={total:0,pendingPlanning:0,pendingApproval:0,approved:0,accepted:0};
var busyAudits=new Set();
var enrichmentSeq=0;
var completeDialogAuditId="";
var realizedDialogAuditId="";
var gridSelected=new Set();
var gridVisibleIds=[];
var relay={frame:null,nonce:'',source:null,origin:'',ready:false,error:'',initPromise:null,readyResolver:null,pending:new Map(),seq:0};
var actorRole="Manager";

function esc(v){var d=document.createElement("div");d.textContent=v==null?"":v;return d.innerHTML}
function selectionIds(){return Array.from(gridSelected)}
function selectionClear(){gridSelected.clear();updateSelectionUi()}
function selectionToggle(id,on){id=String(id||"").trim();if(!id)return;if(on)gridSelected.add(id);else gridSelected.delete(id);updateSelectionUi()}
function selectionSelectVisible(on){gridVisibleIds.forEach(function(id){if(on)gridSelected.add(id);else gridSelected.delete(id)});updateSelectionUi()}
var swap20EligibleAuditIds=null,swap20EligibleAt=0,swap20EligibleLoading=false,swap20EligibleError="",swap20CanonicalGasMode=false;
var swap20IsolatedPreviewBlocked20=false;
var productionFirestoreOnly20=false;
function swap20LoadEligibleAuditIds(){
 if(!devPlanningPortal20||swap20IsolatedPreviewBlocked20||swap20EligibleLoading||(swap20EligibleAt&&Date.now()-swap20EligibleAt<60000))return;
 if(String(actorRole).toLowerCase()!=="manager")return;
 swap20EligibleLoading=true;
 fetch("/api/v1/manager/swap20/eligible",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"})
 .then(function(r){return r.json().then(function(v){if(r.status===423&&v.code==="AMS_EXT_PREVIEW_READ_ONLY"){swap20IsolatedPreviewBlocked20=true;throw Error(v.code);}if(v.code==="SWAP_DIRECT_SELECTION_DISABLED"){swap20CanonicalGasMode=true;return [];}if(!r.ok||v.ok!==true||!Array.isArray(v.auditIds))throw Error("SWAP_ELIGIBILITY_UNAVAILABLE");swap20CanonicalGasMode=false;return v.auditIds;})})
 .then(function(ids){swap20EligibleAuditIds=new Set(ids);swap20EligibleAt=Date.now();swap20EligibleError="";})
 .catch(function(error){swap20EligibleAuditIds=null;swap20EligibleAt=Date.now();swap20EligibleError=String(error&&error.message||"SWAP_ELIGIBILITY_UNAVAILABLE");})
 .finally(function(){swap20EligibleLoading=false;updateSelectionUi();});
}
var swap20PairDiagnosis20={key:"",status:"",at:0,loading:false};
function swap20Message(data,selected,operation,status){
 var messages={
  AUDIT_MISSING:"This audit could not be found. Refresh the grid and select the audits again.",
  AUDIT_PENDING_WRITE:"A planning update is still in progress.",
  AUDIT_NOT_ACCEPTED:"The audit must have status Ready before its date can be exchanged.",
  AUDIT_SCHEDULE_MISSING:"The audit has no assigned auditor or saved appointment.",
  AUDIT_SCHEDULE_IN_PAST:"The appointment is already in the past.",
  AUDIT_RESERVATIONS_MISSING:"The saved appointment has no verified calendar booking.",
  SWAP_CANONICAL_FENCE_REQUIRED:"AMS could not verify that both appointments are safe to change. The exchange is blocked.",
  SWAP_BLOCK_COUNTS_DIFFER:"The two audits have a different number of booked time blocks. A date exchange requires the same number of blocks.",
  SWAP_DURATION_DIFFERENCE_EXCEEDS_TWO_HOURS:"The audits differ in total planned duration by more than two hours.",
  SWAP_DATES_UNCHANGED:"Both audits would keep their current dates.",
  SWAP_OUTSIDE_PLANNING_WINDOW:"A proposed date falls outside the audit's planning window.",
  SWAP_DATE_ADJUSTMENT_ALREADY_PENDING:"There is already a date change pending for this audit.",
  SWAP_AUDITOR_OR_SCHEDULE_UNVERIFIED:"AMS could not verify the assigned auditor or the appointment.",
  SWAP_VISIT_REQUIREMENTS_UNMET:"The proposed appointment does not meet the audit's planning requirements.",
  SWAP_AUDITOR_UNAVAILABLE:"The assigned auditor is unavailable for the proposed appointment.",
  SWAP_PRIOR_ECAS_CONFIRMATION_UNVERIFIED:"AMS could not verify the existing ECAS confirmation.",
  SWAP_SCOPE_CONTEXT_MISSING:"AMS could not verify the scopes linked to the audit.",
  SWAP_SLOT_CONFLICT:"The proposed time overlaps with another booking.",
  SWAP_CANONICAL_AUDIT_CHANGED:"An audit changed after the proposal was prepared. Refresh the grid and preview the exchange again.",
  SWAP_RESERVATIONS_CHANGED:"The existing calendar booking changed. Refresh the grid before proposing another exchange.",
  SWAP_CONFIRMATION_REQUIRED:"The assigned auditor or auditors still need to confirm the proposal.",
  SWAP_PROPOSAL_MISSING:"This date change request could not be found.",
  SWAP_MANAGER_REQUIRED:"Only the manager who submitted the proposal can apply it.",
  SWAP_PRODUCTION_DISABLED:"Date exchange is currently unavailable.",
  SWAP_PROPOSE_FAILED:"AMS could not confirm that the proposal was saved.",
  SWAP_PLANNING_COMMIT_UNCERTAIN:"AMS could not confirm whether the dates were updated. Check Audit date changes before trying again.",
  SWAP_COMMIT_NOT_CONFIRMED:"AMS could not confirm whether the dates were updated. Check Audit date changes before trying again."
 };
 function label(id){
  var row=(selected||[]).find(function(item){return String(item.auditId)===id;});
  return row?.company||"Selected audit";
 }
 if(data?.conflicts?.length)return data.conflicts.map(function(conflict){
  return label(conflict.targetAuditId)+" overlaps with "+(conflict.company||"another audit")+
   " on "+conflict.date+" from "+conflict.start+" to "+conflict.end+".";
 }).join(" ");
 if(data?.issues?.length)return data.issues.map(function(issue){
  var proposed=issue.dates?.length?" (proposed: "+issue.dates.join(", ")+")":"";
  return label(issue.auditId)+proposed+": "+(messages[issue.code]||"AMS could not verify the saved planning or calendar booking.");
 }).join(" ");
 if(data?.reason&&!/^[A-Z_0-9]+(?:\s*\|\s*[A-Z_0-9]+)*$/.test(data.reason))return String(data.reason);
 var code=data?.code||data?.error||data?.reason;
 if(messages[code])return messages[code];
 if(status===401)return "Your session has expired. Sign in again to check the date exchange.";
 if(status===403)return "This session is not authorised to perform the date exchange.";
 if(operation==="commit"||operation==="propose"||operation==="withdraw"||operation==="respond")
  return "AMS could not confirm the change. Check Audit date changes before trying again.";
 return "AMS could not check the date exchange. Refresh the grid and try again.";
}
function swap20DiagnoseSelection20(chosen){
 if(swap20IsolatedPreviewBlocked20||!Array.isArray(chosen)||chosen.length!==2)return;
 var pair={auditA:String(chosen[0].auditId),auditB:String(chosen[1].auditId)},key=[pair.auditA,pair.auditB].sort().join("|");
 if(swap20PairDiagnosis20.loading||(swap20PairDiagnosis20.key===key&&Date.now()-swap20PairDiagnosis20.at<60000))return;
 swap20PairDiagnosis20={key:key,status:"Checking canonical Firestore documents...",at:Date.now(),loading:true};
 fetch("/api/v1/manager/swap20/diagnose",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(pair)})
 .then(async function(r){
  var v=await r.json().catch(function(){return null;});
  if(!r.ok||v?.ok!==true)throw Error(swap20Message(v,chosen,"diagnose",r.status));
  return v;
 })
 .then(function(result){
  if(result.eligible===true){
   swap20PairDiagnosis20.eligible=true;
   swap20PairDiagnosis20.status="";
   return;
  }
  if(result.reason||result.code||result.issues||result.conflicts){
   swap20PairDiagnosis20.status=swap20Message(result,chosen,"diagnose");return;
  }
  function label(value,kind){if(value&&value.state==="MISSING")return kind+" missing: "+(value.auditIds||[]).map(function(id){var row=chosen.find(function(x){return String(x.auditId)===id;});return row?String(row.company||id):id;}).join(", ");return value&&value.state==="PRESENT"?"":kind+" unverified ("+String(value&&value.code||"UNKNOWN")+")";}
  var issues=[label(result.audits,"Audit"),label(result.availability,"Reservation")].filter(Boolean);
  if(result.index&&result.index.state==="VALID"){var missingIndex=(result.index.auditIds||[]).filter(function(item){return item.present!==true;}).map(function(item){var row=chosen.find(function(x){return String(x.auditId)===item.auditId;});return row?String(row.company||item.auditId):item.auditId;});if(missingIndex.length)issues.push("Index missing: "+missingIndex.join(", "));}
  else issues.push("Index unverified ("+String(result.index&&result.index.code||"UNKNOWN")+")");
  swap20PairDiagnosis20.status=issues.length?issues.join(" | "):"Both canonical document pairs exist; verify index coverage and eligibility.";
 })
 .catch(function(error){swap20PairDiagnosis20.status=String(error&&error.message||"SWAP diagnosis unavailable.");})
 .finally(function(){swap20PairDiagnosis20.loading=false;swap20PairDiagnosis20.at=Date.now();updateSelectionUi();});
}
var swap20PreviewPrefetch={key:"",at:0,promise:null};
function swap20WarmPreview(rows){
 if(!Array.isArray(rows)||rows.length!==2)return;
 var pair={auditA:String(rows[0].auditId),auditB:String(rows[1].auditId)},key=[pair.auditA,pair.auditB].join("|");
 if(swap20PreviewPrefetch.key===key&&Date.now()-swap20PreviewPrefetch.at<60000)return;
 var request=fetch("/api/v1/manager/swap20/preview",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(pair)}).then(function(r){return r.json().then(function(j){if(!r.ok||j.ok!==true)throw Error(String(j.code||j.error||"SWAP_PREVIEW_FAILED"));return j;})});
 swap20PreviewPrefetch={key:key,at:Date.now(),promise:request};
 request.catch(function(){/* Preview button can retry the canonical read on demand. */});
}
var devPlanningPortal20=location.hostname==="ams-fase12-dev-zwtcar7xpa-ew.a.run.app";
if(devPlanningPortal20)document.getElementById("selectionConcept").hidden=true;
if(devPlanningPortal20)document.querySelector('[data-scope-tab="constraints"]').hidden=false;
function scopeConstraintEditor20(kind,entity){
  const editor=document.createElement('section');
  editor.className='scope-config';
  const make=(tag,label)=>{const node=document.createElement(tag);if(label)node.textContent=label;return node};
  const stages={INITIAL:'First audit',FOLLOW_UP:'Follow-up audits',ALL:'First and follow-up audits'};
  const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const titles={policy:'Add-on planning rules',certificate:'Parent certificates',history:'Realized audit history coverage',
   criticalPolicy:'Critical period rule',criticalPeriod:'One-time critical periods',criticalMonths:'Annual critical months'};
  const title=make('h3',titles[kind]),status=make('p','Loading…'),form=make('form');
  const list=make('div'),heading=make('div'),add=make('button',{
   policy:'Add rule',certificate:'Add certificate',history:'Add history record',criticalPolicy:'Add rule',criticalPeriod:'Add period',criticalMonths:'Add months'
  }[kind]);
  heading.className='scope-config-head';
  add.type='button';add.className='scope-config-action';add.disabled=true;
  heading.append(title,add);
  form.hidden=true;form.className='scope-config-form';
  status.setAttribute('role','status');
  editor.append(heading,list,status,form);
  const endpoint='/api/v1/manager/scope-constraints?'+new URLSearchParams({kind,entity});
  const fields={
   policy:[['parents','Eligible parent scopes','text','Parent_ScopeCodes_JSON'],['from','Effective from','date','Effective_From'],
    ['through','Effective through (optional)','date','Effective_Through'],['allowSeparate','Allow first assessment separately with a valid parent certificate','checkbox','Allow_Initial_Separate'],
    ['active','Active rule','checkbox','Active']],
   certificate:[['scope','Certificate scope','scope','ScopeCode'],
    ['through','Confirmed certificate expiry','date','Valid_Through'],['companyWide','Covers the whole company','checkbox','Company_Wide'],
    ['locations','Location codes, separated by commas','text','Location_Codes_JSON'],['status','Certificate status','status','Status']],
   history:[['scope','Scope','scope','ScopeCode'],['through','History complete through','date','Complete_Through'],
    ['verified','Historical coverage verified','checkbox','Verified']],
   criticalPolicy:[['stage','Applies to','stage','Audit_Stage'],['active','Active rule','checkbox','Active'],
    ['periodName','Period name (optional)','text','Period_Name']],
   criticalMonths:[['scope','Scope','scope','ScopeCode']],
   criticalPeriod:[['scope','Scope','scope','ScopeCode'],['from','From','date','Period_From'],
    ['through','Through','date','Period_Through']]
  }[kind].concat(['policy','history'].includes(kind)?[['reference',{policy:'Scheme rule reference',history:'Source of historical coverage'}[kind],'text','Source_Reference']]:[]);
  function draw(data){
   form.replaceChildren();list.replaceChildren();form.hidden=true;add.disabled=kind==='criticalPolicy'&&data.rows.length>0;
   let recordId='';
   const idKey={policy:'Rule_ID',certificate:'Evidence_ID',history:'Coverage_ID',criticalPolicy:'Rule_ID',criticalPeriod:'Period_ID',criticalMonths:'Period_ID'}[kind];
   const name=code=>data.scopes.find(scope=>scope.code===code)?.name||code;
   const periodScopeLabel=code=>{
    const scope=data.scopes.find(item=>item.code===code);
    return [scope?.name||code,scope?.periodName].filter(Boolean).join(' · ');
   };
   const listValue=value=>JSON.parse(value||'[]');
   const displayDate=value=>value?value.split('-').reverse().join('–'):'';
   if(!data.rows.length)list.append(make('p',{policy:'No add-on rules configured.',certificate:'No parent certificates recorded.',history:'No historical coverage recorded.',
    criticalPolicy:'No critical period rule configured.',criticalPeriod:'No one-time periods recorded.',criticalMonths:'No annual months recorded.'}[kind]));
   for(const row of data.rows){
    const item=make('div'),description=make('div'),edit=make('button','Edit');
    item.className='scope-config-record';edit.type='button';edit.className='scope-config-action';
    const label=kind==='policy'?listValue(row.Parent_ScopeCodes_JSON).map(name).join(' / '):name(row.ScopeCode);
    const detail=kind==='policy'?[row.Active==='YES'?'Active':'Inactive',
     row.Allow_Initial_Separate==='YES'?'First assessment may be separate':'Always plan together',
     [displayDate(row.Effective_From),displayDate(row.Effective_Through)||'Open-ended'].join(' to ')]:
     kind==='certificate'?[row.Status==='VALID'?'Valid':'Revoked',
      [displayDate(row.Valid_From),displayDate(row.Valid_Through)].join(' to '),
      row.Company_Wide==='YES'?'Whole company':listValue(row.Location_Codes_JSON).join(', ')]:
      kind==='criticalPolicy'?[row.Period_Name,stages[row.Audit_Stage],row.Active==='YES'?'Active':'Inactive'].filter(Boolean):
      kind==='criticalPeriod'?[row.Period_From+' → '+row.Period_Through]:
      kind==='criticalMonths'?[String(row.Months||'').split(',').map(value=>monthNames[Number(value)-1]).filter(Boolean).join(', ')||'No months selected']:
      [row.Verified==='YES'?'Verified':'Unverified','Through '+displayDate(row.Complete_Through)];
    const periodName=['criticalMonths','criticalPeriod'].includes(kind)?
     data.scopes.find(scope=>scope.code===row.ScopeCode)?.periodName:'';
    const recordTitle=make('div');
    recordTitle.style.cssText='display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 16px';
    recordTitle.append(make('strong',label));
    if(periodName)recordTitle.append(make('span',periodName));
    description.append(recordTitle,make('p',detail.join(' · ')));
    if(row.Source_Reference&&kind!=='certificate')description.append(make('small',row.Source_Reference));
    edit.onclick=()=>open(row);
    item.append(description,edit);list.append(item);
   }
   const formTitle=make('h4'),grid=make('div'),actions=make('div');
   grid.className='scope-config-fields';actions.className='scope-config-actions';
   form.append(formTitle,grid,actions);
   const inputs={};
   for(const [key,label,type] of fields){
    const line=make('div'),caption=make('label',label);
    line.className=type==='checkbox'?'scope-config-check':'scope-config-field';
    if(['reference','parents'].includes(key))line.classList.add('scope-config-wide');
    const input=make(['scope','status','stage'].includes(type)?'select':'input');
    input.name=key;
    if(key==='periodName'){input.maxLength=80;input.placeholder='e.g. Harvest period';}
    if(type==='scope'){
     input.add(new Option('Select scope',''));input.required=true;
     data.scopes.forEach(scope=>input.add(new Option(periodScopeLabel(scope.code),scope.code)));
    }
    else if(type==='status')for(const option of ['VALID','REVOKED'])input.add(new Option(option,option));
    else if(type==='stage')for(const [value,label] of Object.entries(stages))input.add(new Option(label,value));
    else input.type=type;
    if(key==='reference'||key==='from'||key==='through'&&kind!=='policy')input.required=true;
    if(type==='checkbox')caption.prepend(input);else caption.append(input);
    line.append(caption);grid.append(line);
    inputs[key]=input;
   }
   if(inputs.from?.type==='date'&&inputs.through?.type==='date')bindRange20(inputs.from,inputs.through,updateDateRange20);
   if(kind==='policy'){
    const choices=make('div');choices.className='scope-config-options';
    data.scopes.filter(scope=>scope.code!==entity).forEach(scope=>{
     const option=make('label',scope.name||scope.code),box=make('input');
     box.type='checkbox';box.value=scope.code;option.prepend(box);choices.append(option);
    });
    inputs.parents.replaceWith(choices);
    inputs.parents=choices;
   }
   let monthBoxes=[];
   if(kind==='criticalMonths'){
    const monthBox=make('fieldset'),choices=make('div');
    choices.style.cssText='display:grid;grid-template-columns:repeat(6,minmax(55px,1fr));gap:7px;max-width:550px';
    monthBoxes=monthNames.map(month=>{
     const label=make('label',month),box=make('input');
     box.type='checkbox';label.prepend(box);choices.append(label);return box;
    });
    monthBox.className='scope-config-wide';
    monthBox.append(make('legend','Repeats every year'),choices);
    grid.append(monthBox);
   }
   const save=make('button',{policy:'Save rule',certificate:'Save certificate',history:'Save history coverage',
    criticalPolicy:'Save rule',criticalPeriod:'Save period',criticalMonths:'Save months'}[kind]);
   const cancel=make('button','Cancel');cancel.type='button';save.type='submit';save.className='scope-config-primary';
   cancel.className='scope-config-action';actions.append(save,cancel);
   function showLocations(){
    if(kind!=='certificate')return;
    inputs.locations.closest('.scope-config-field').hidden=inputs.companyWide.checked;
    inputs.locations.required=!inputs.companyWide.checked;
   }
   if(kind==='certificate')inputs.companyWide.onchange=showLocations;
   function open(row){
    recordId=row?.[idKey]||'';
    status.textContent='';form.hidden=false;formTitle.textContent=row?'Edit record':add.textContent;
    for(const [key,,type,column] of fields){
     const value=row?.[column]??'',input=inputs[key];
     if(type==='checkbox')input.checked=value==='YES'||!row&&kind==='criticalPolicy'&&key==='active';
     else if(key==='parents'){
      const selected=new Set(JSON.parse(value||'[]'));
      for(const option of input.querySelectorAll('input'))option.checked=selected.has(option.value);
     }else if(column.endsWith('_JSON'))input.value=JSON.parse(value||'[]').join(', ');
     else input.value=value||(type==='status'?'VALID':type==='stage'?'INITIAL':'');
    }
    showLocations();
    if(inputs.from?.type==='date'&&inputs.through?.type==='date')inputs.through.min=inputs.from.value||'';
    if(kind==='criticalMonths'){
     const selected=new Set(String(row?.Months||'').split(',').map(Number));
     monthBoxes.forEach((box,index)=>{box.checked=selected.has(index+1)});
    }
    form.scrollIntoView({block:'nearest'});
   }
   add.onclick=()=>open();
   cancel.onclick=()=>{form.hidden=true;status.textContent='';};
   form.onsubmit=async event=>{
    event.preventDefault();save.disabled=true;status.textContent='Saving…';
    const payload={id:recordId,revision:data.revision};
    for(const [key,,type] of fields)
     payload[key]=key==='parents'?Array.from(inputs.parents.querySelectorAll('input:checked'),option=>option.value).join(','):
      type==='checkbox'?inputs[key].checked:inputs[key].value;
    if(kind==='certificate'&&payload.companyWide)payload.locations='';
    if(kind==='criticalMonths')payload.months=monthBoxes.flatMap((box,index)=>box.checked?[index+1]:[]);
    try{
     const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
     const result=await response.json();
     if(!response.ok||!result.ok)throw Error(result.error||'Save failed');
     draw(result);status.textContent='Saved in Firestore';
    }catch(error){
     status.textContent=({
      DEV_CUTOVER_WRITES_FROZEN:'Saving is blocked on this DEV version. Open the regular DEV link and try again.',
      CERTIFICATE_EVIDENCE_INVALID:'Check the confirmed expiry date and the selected locations.',
      SCOPE_CONSTRAINT_STALE_REVISION:'Another change was saved. Reopen this panel before trying again.',
      ADD_ON_POLICY_DATES_OVERLAP:'An active rule already covers these dates.',
      ADD_ON_POLICY_INVALID:'Select at least one parent scope and check the effective dates.'
     })[error.message]||error.message;
    }finally{save.disabled=false;}
   };
  }
  fetch(endpoint,{credentials:'same-origin',cache:'no-store'}).then(async response=>{
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.error||'Read failed');
   status.textContent='';draw(data);
  }).catch(error=>{status.textContent=error.message;});
  return editor;
}
function transferCandidatesUrl20(auditId,auditor){
  var source=(devPlanningPortal20||productionFirestoreOnly20)?{fromUid:auditor.auditorUid||""}:{fromEmail:auditor.email};
  return "/api/v1/manager/auditor-management/audit/transfer-candidates?"+new URLSearchParams(Object.assign({auditId:auditId},source));
}
function transferRequest20(item,auditor,choice,candidates,reason){
  var body={auditId:item.auditId,expectedStatus:item.status,acknowledgeDateRestriction:true,reason:reason};
  if(!devPlanningPortal20&&!productionFirestoreOnly20)return Object.assign(body,{fromEmail:auditor.email,toEmail:choice});
  var target=candidates?.eligible?.find(function(entry){return entry.email===choice;});
  if(!auditor.auditorUid||!target?.auditorUid||!candidates.sourceRevision)throw Error("TRANSFER_UID_OR_REVISION_MISSING");
  return Object.assign(body,{fromUid:auditor.auditorUid,toUid:target.auditorUid,expectedRevision:candidates.sourceRevision,
   bookingMode:String(candidates.status).toLowerCase()==='pending planning'?'REPLAN':'KEEP'});
}
async function submitTransfer20(body){
  const send=()=>fetch('/api/v1/manager/auditor-management/audit/transfer',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const response=await send();
  if(response.status!==409||body.bookingMode!=='KEEP'||productionFirestoreOnly20)return response;
  const result=await response.clone().json().catch(()=>({}));
  const reason=String(result.error||'');
  if(reason==='LIFECYCLE_NATIVE_CANCEL_TRANSFER_BOOKING_UNVERIFIED')throw Error('The saved appointment has no verifiable time blocks or reservations. The audit was not transferred.');
  if(!/^(TRANSFER_BOOKING_DATE_RESTRICTED|AVAILABILITY_HARD_BLOCK_|PLANNING_SLOT_ALREADY_CLAIMED)/.test(reason))return response;
  const explanation=reason.startsWith('AVAILABILITY_HARD_BLOCK_')?'The new auditor is unavailable for one or more booked slots.':
   reason==='PLANNING_SLOT_ALREADY_CLAIMED'?'The new auditor already has an audit in a booked slot.':
   'The current dates do not meet the new auditor’s planning constraints.';
  if(!await openGridDialog20({title:'Transfer and replan',
   message:explanation,confirmLabel:'Transfer to Pending Planning'}))return response;
  body.bookingMode='REPLAN';
  return send();
}
function updateSelectionUi(){
  gridVisibleIds=Array.from(document.querySelectorAll('#rows tr[data-audit-id]')).map(function(tr){return String(tr.getAttribute('data-audit-id')||'')}).filter(Boolean);
  document.querySelectorAll(".grid-select-row").forEach(function(cb){cb.checked=gridSelected.has(String(cb.getAttribute("data-audit-id")||""))});
  var head=document.getElementById("gridSelectAll"),visible=gridVisibleIds.filter(function(id){return gridSelected.has(id)}).length;
  if(head){head.checked=gridVisibleIds.length>0&&visible===gridVisibleIds.length;head.indeterminate=visible>0&&visible<gridVisibleIds.length}
  var n=gridSelected.size,bar=document.getElementById("selectionBar"),lab=document.getElementById("selectionCount"),batch=document.getElementById("selectionBatch"),concept=document.getElementById("selectionConcept");
  if(lab)lab.textContent=n+" selected";if(bar)bar.classList.toggle("visible",n>0);
  var auditorMode=String(actorRole).toLowerCase()==="auditor";
  var auditorSwap=document.getElementById("auditorSwapInbox20");if(auditorSwap)auditorSwap.hidden=!auditorMode;
  var managerSwap=document.getElementById("managerSwapInbox20");if(managerSwap)managerSwap.hidden=auditorMode;
  if(batch)batch.style.display=currentView==="open"&&!auditorMode?"":"none";
  if(concept)concept.style.display=currentView==="open"&&!auditorMode&&!devPlanningPortal20?"":"none";
  var swap=document.getElementById("selectionSwap20");
  if(swap){
    var chosen=selectionRows(),accepted=chosen.length===2&&chosen.every(function(r){return String(r.statusKey||"").toUpperCase()==="ACCEPTED"});
    if(!auditorMode&&currentView==="open"&&n>0)swap20LoadEligibleAuditIds();
    var pairKey=accepted?[String(chosen[0].auditId),String(chosen[1].auditId)].sort().join("|"):"";
    var eligible=accepted&&(productionFirestoreOnly20
     ?swap20PairDiagnosis20.key===pairKey&&swap20PairDiagnosis20.eligible===true
     :swap20CanonicalGasMode||(swap20EligibleAuditIds!==null&&chosen.every(function(r){return swap20EligibleAuditIds.has(String(r.auditId))})));
    swap.hidden=swap20IsolatedPreviewBlocked20||auditorMode||currentView!=="open"||n===0;
    swap.disabled=!accepted||(!productionFirestoreOnly20&&!eligible);
    if(productionFirestoreOnly20)swap.textContent="Preview date exchange";
    if(eligible&&!auditorMode&&currentView==="open")swap20WarmPreview(chosen);
    if(accepted&&(productionFirestoreOnly20||!eligible&&!swap20EligibleLoading&&!swap20CanonicalGasMode))swap20DiagnoseSelection20(chosen);
     var excluded=accepted&&swap20EligibleAuditIds?chosen.filter(function(r){return !swap20EligibleAuditIds.has(String(r.auditId));}).map(function(r){return String(r.company||r.auditId);}):[];
    swap.title=!accepted?"Select exactly two Ready audits":eligible||productionFirestoreOnly20?"Preview exchange of two Ready audit dates":swap20EligibleError?"Firestore SWAP eligibility check failed: "+swap20EligibleError:swap20EligibleAuditIds===null?"Verifying Firestore SWAP availability":"Not migrated to Firestore SWAP: "+excluded.join(", ");
    var notice=document.getElementById("swap20SelectionEligibilityNotice");
    if(!notice){notice=document.createElement("span");notice.id="swap20SelectionEligibilityNotice";notice.setAttribute("role","status");notice.style.cssText="margin-left:12px;font-size:12px;color:#a34813";swap.insertAdjacentElement("afterend",notice);}
    notice.textContent=swap20IsolatedPreviewBlocked20?"SWAP is not available in this isolated DEV preview.":accepted&&!eligible?(swap20PairDiagnosis20.status&&swap20PairDiagnosis20.key===[String(chosen[0].auditId),String(chosen[1].auditId)].sort().join("|")?swap20PairDiagnosis20.status:swap20EligibleError?"SWAP eligibility check failed ("+swap20EligibleError+").":swap20EligibleAuditIds===null?"Checking Firestore SWAP eligibility...":"SWAP unavailable: "+excluded.join(" / ")+" not migrated to Firestore."): "";
  }
  var bulkAccept=document.getElementById("selectionAcceptAuditor");if(bulkAccept){var elig=selectionRows().filter(function(r){return r.statusKey==="APPROVED"&&(r.allowedActions||[]).includes("ACCEPT")});bulkAccept.hidden=!(auditorMode&&currentView==="open"&&elig.length>0);bulkAccept.textContent="Accept selected ("+elig.length+")";bulkAccept.disabled=bulkAcceptRunning20;}
}
function bindSelectionControls(root){
  (root||document).querySelectorAll(".grid-select-row").forEach(function(cb){cb.addEventListener("change",function(){selectionToggle(cb.getAttribute("data-audit-id"),!!cb.checked)})});
  var h=document.getElementById("gridSelectAll");if(h)h.onchange=function(){selectionSelectVisible(!!h.checked)};
  updateSelectionUi();
}
function selectionRows(){var by={};all.forEach(function(r){if(r&&r.auditId)by[r.auditId]=r});return selectionIds().map(function(id){return by[id]}).filter(Boolean)}
var bulkAcceptRunning20=false;
async function acceptSelectedAudits20(){
 if(bulkAcceptRunning20||String(actorRole).toLowerCase()!=="auditor"||currentView!=="open")return;
 var selected=selectionRows().filter(function(r){return r.statusKey==="APPROVED"&&(r.allowedActions||[]).includes("ACCEPT")});
 if(!selected.length)return;
 if(!await openGridDialog20({title:'Accept selected audits',
  message:selected.length+' selected. Each audit will be verified separately.',confirmLabel:'Accept audits'}))return;
 bulkAcceptRunning20=true;updateSelectionUi();
 var ok=0,fail=0,firstError="",started=performance.now();
 for(var i=0;i<selected.length;i++){
   var audit=selected[i],id=audit.auditId;
   document.getElementById("status").textContent="Accepting "+(i+1)+"/"+selected.length+": "+audit.company;
   if(busyAudits.has(id)){fail++;continue}
   busyAudits.add(id);
   try{
     var response=await runActionViaCloudRun(id,"accept",{expectedRevision:audit.sourceRevision});
     var result=response.result||{};
     patchActionLikeV1(id,"accept","",result,{startedAt:performance.now(),patchMs:0});
     gridSelected.delete(id);ok++;
   }catch(err){fail++;if(!firstError)firstError=String(err.message||err)}
   finally{busyAudits.delete(id)}
 }
 bulkAcceptRunning20=false;updateSelectionUi();
 document.getElementById("status").textContent="Bulk ACCEPT: "+ok+" accepted, "+fail+" failed · "+Math.round(performance.now()-started)+" ms"+(firstError?" · First error: "+firstError:"");
}
function exportTargetRows20(){if(gridSelected.size)return selectionRows();var by=new Map(all.map(function(r){return [String(r.auditId||''),r]}));return gridVisibleIds.map(function(id){return by.get(String(id))}).filter(Boolean)}
function selectionExportHeaders(){return currentView==="completed"?["Company","Region","Scopes","Audit date","Auditor","Hours planned","Hours dedicated","Completed date","Status"]:["Company","Locations","Region","GPS / Map","Scopes","Status","Valid until","Planning window","Self planning","Date planned","To be planned","Hours planned","Auditor","Alert"]}
function selectionExportRows(){return exportTargetRows20().map(function(r){if(currentView==="completed")return[r.company,r.region,r.scopesText,r.executedOn,r.auditorDisplayName||r.auditorName||r.auditor,r.hoursPlanned,r.hoursDedicated,r.completedDate,r.status||"Completed"];var windowText=r.planningWindowText||([r.planningWindowFrom,r.planningWindowTo].filter(Boolean).join(" → "));return[r.company,locationText(r),r.region,(function(){var g=gpsValue(r);return g?(/^https?:\/\//i.test(g)?g:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(g)):""})(),r.scopesText,displayStatus(r.status),compactDate(effectiveExpiry(r)),windowText,r.allowSelfPlanning===true||/^(true|yes|1)$/i.test(String(r.allowSelfPlanning||""))?"Yes":"No",compactDate(r.datePlanned),r.requiredHours,r.hoursPlanned,r.assignedToDisplayName||r.auditorDisplayName||r.assignedTo||r.auditor,r.preassignmentConflict?eligibilityConflictText(r):(r.latestComment?((r.latestCommentTimestamp?String(r.latestCommentTimestamp)+" · ":"")+latestCommentText(r)):"")]})}
function selectionExcelSafeCell(v){var s=String(v==null?"":v);return /^[\s\u0000-\u001f]*[=+@]/.test(s)||/^[\s\u0000-\u001f]*-[^0-9.]/.test(s)?"\u0027"+s:s}
function selectionExportMeta(){var label=document.getElementById("identity"),actor=label?String(label.textContent||"").trim():"";return {title:currentView==="completed"?"Completed audits":"Audit planning overview",actor:actor,date:new Date().toLocaleString("en-GB"),count:exportTargetRows20().length}}
function selectionExcel(){
  var headers=selectionExportHeaders(),rows=selectionExportRows(),meta=selectionExportMeta();if(!rows.length)return;
  var table="<table><thead><tr>"+headers.map(function(h){return"<th>"+esc(h)+"</th>"}).join("")+"</tr></thead><tbody>"+rows.map(function(r){return"<tr>"+r.map(function(v,i){if(headers[i]==="GPS / Map"&&/^https:\/\//i.test(String(v||""))){return"<td><a href=\""+esc(v)+"\">Open map</a></td>"}return"<td>"+esc(selectionExcelSafeCell(v))+"</td>"}).join("")+"</tr>"}).join("")+"</tbody></table>";
  var blob=new Blob(["\ufeff<html><meta charset=utf-8><style>body{font-family:Arial}h2{color:#17365d;margin-bottom:4px}.meta{color:#536579;font-size:10pt;margin-bottom:12px}table{border-collapse:collapse;font-family:Arial;font-size:10pt}th{background:#17365d;color:white}th,td{border:1px solid #cbd5e1;padding:5px}tr:nth-child(even){background:#f1f5f9}.footer{font-size:9pt;color:#536579;margin-top:12px}</style><h2>AgriQA | "+esc(meta.title)+"</h2><div class=meta>"+esc(meta.actor)+" | "+esc(meta.date)+" | "+meta.count+" audits</div>"+table+"<div class=footer>AgriQA - Audit Management System | "+esc(meta.date)+"</div></html>"],{type:"application/vnd.ms-excel;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(String(actorRole).toLowerCase()==="auditor"?"Auditor":"Manager")+"_selected_"+(currentView==="completed"?"completed":"open")+"_audits.xls";a.click();setTimeout(function(){URL.revokeObjectURL(url)},1000)
}
function selectionPdf(){
  var allHeaders=selectionExportHeaders(),allRows=selectionExportRows(),meta=selectionExportMeta();if(!allRows.length)return;
  var wanted=currentView==="completed"?["Company","Region","Scopes","Audit date","Auditor","Hours planned","Hours dedicated","Completed date","Status"]:["Company","Locations","Region","GPS / Map","Scopes","Status","Valid until","Planning window","Date planned","To be planned","Hours planned","Auditor","Alert"];
  var indices=wanted.map(function(h){return allHeaders.indexOf(h)}).filter(function(i){return i>=0}),headers=indices.map(function(i){return allHeaders[i]}),rows=allRows.map(function(r){return indices.map(function(i){return r[i]})});
  var w=window.open("","_blank");if(!w)return;
  var html="<!doctype html><html><head><meta charset=utf-8><title>"+esc(meta.title)+"</title><style>@page{size:A3 landscape;margin:12mm}body{font-family:Arial,sans-serif;color:#172033;font-size:9px}header{border-bottom:2px solid #17365d;padding-bottom:8px;margin-bottom:12px}h1{font-size:19px;color:#17365d;margin:0 0 5px}.meta{font-size:10px;color:#536579}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}tr{break-inside:avoid}th{background:#17365d;color:white}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f1f5f9}footer{margin-top:12px;border-top:1px solid #cbd5e1;padding-top:5px;font-size:9px;color:#536579}</style></head><body><header><h1>AgriQA | "+esc(meta.title)+"</h1><div class=meta>"+esc(meta.actor)+" | "+esc(meta.date)+" | "+meta.count+" audits</div></header><table><thead><tr>"+headers.map(function(h){return"<th>"+esc(h)+"</th>"}).join("")+"</tr></thead><tbody>"+rows.map(function(r){return"<tr>"+r.map(function(v,i){if(headers[i]==="GPS / Map"&&v){var href=String(v);return"<td><a href=\""+esc(href)+"\" target=\"_blank\" rel=\"noopener\">Open map</a></td>"}return"<td>"+esc(v==null?"":v)+"</td>"}).join("")+"</tr>"}).join("")+"</tbody></table><footer>AgriQA - Audit Management System | "+esc(meta.date)+"</footer></body></html>";
  w.document.write(html);w.document.close();setTimeout(function(){w.focus();w.print()},150)
}
function openDevMultiple20(){
  const rows=selectionRows();
  if(rows.length<2||rows.length>8||rows.some(row=>row.statusKey!=='PENDING_PLANNING'||!Array.isArray(row.scopes)||row.scopes.length!==1)){
    window.alert('Select two to eight pending audits with one scope each.');
    return;
  }
  if(document.getElementById('devMultiple20'))return;
  const dialog=document.createElement('dialog');
  dialog.id='devMultiple20';
  const heading=document.createElement('h2');
  heading.textContent='Plan multiple audits';
  const list=document.createElement('ul');
  const status=document.createElement('p');
  status.setAttribute('role','status');
  const save=document.createElement('button');
  save.textContent='Save selected plans';
  save.disabled=true;
  const close=document.createElement('button');
  close.textContent='Close';
  const drafts=new Map(), children=new Map();
  let busy=false;
  function receive(event){
    const body=event.data?.body;
    const child=children.get(body?.auditId);
    if(event.origin!==location.origin||event.source!==child?.window||event.data?.type!=='AMS_DEV_BATCH_DRAFT'||busy)return;
    drafts.set(body.auditId,body);
    child.button.textContent='Replace draft';
    save.disabled=drafts.size!==rows.length;
    status.textContent=drafts.size+' of '+rows.length+' drafts ready.';
  }
  for(const row of rows){
    const item=document.createElement('li'),label=document.createElement('span'),button=document.createElement('button');
    label.textContent=(row.company||row.auditId)+' ';
    button.textContent='Prepare draft';
    button.onclick=function(){
      const url='/planning?batchDraft=1&auditId='+encodeURIComponent(row.auditId);
      const child=window.open(url,'_blank');
      if(child)children.set(row.auditId,{window:child,button});
      else status.textContent='Allow pop-ups to open the planning editor.';
    };
    item.append(label,button);list.append(item);
  }
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{
    window.removeEventListener('message',receive);
    for(const child of children.values())if(!child.window.closed)child.window.close();
    dialog.remove();
  });
  close.onclick=()=>dialog.close();
  save.onclick=async function(){
    if(busy||drafts.size!==rows.length)return;
    busy=true;save.disabled=true;close.disabled=true;
    list.querySelectorAll('button').forEach(button=>{button.disabled=true;});
    status.textContent='Saving plans in selection order…';
    try{
      const response=await fetch('/api/v1/planning/batch-commit',{
        method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
        body:JSON.stringify({items:rows.map(row=>drafts.get(row.auditId))})
      });
      const result=await response.json();
      if(!response.ok||!Array.isArray(result.outcomes))throw Error(result.error||'Batch response unavailable');
      status.textContent=result.outcomes.map(outcome=>{
        const row=rows.find(item=>item.auditId===outcome.auditId);
        return (row?.company||outcome.auditId)+': '+({PROJECTED:'Saved',STOPPED:'Stopped — check audit status',NOT_ATTEMPTED:'Not attempted'}[outcome.state]||'Check audit status');
      }).join(' · ');
    }catch(error){status.textContent=(error.message||'Save outcome unavailable')+'. Refresh the grid before trying again.';}
    finally{busy=false;close.disabled=false;loadOpen();}
  };
  dialog.append(heading,list,status,save,close);
  document.body.append(dialog);
  window.addEventListener('message',receive);
  dialog.showModal();
}

function submitSelectionHandoff(mode){
  if(mode!=="batch"&&mode!=="concept"){window.alert("Unsupported selection action");return}
  var ids=selectionIds();if(!ids.length)return;
  // Reserve the destination within the original user gesture, before async fetch.
  // This prevents popup blockers from silently discarding the planning handoff.
  var target="ams_selection_handoff_"+Date.now(),win=window.open("about:blank",target);
  if(!win){window.alert("Allow pop-ups for AMS to open the selected audits in the Planning Toolkit.");return}
  try{win.document.title="Preparing Planning Toolkit…";win.document.body.textContent="Preparing the selected audits…"}catch(e){}
  fetch("/api/v1/manager/selection-handoff",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({auditIds:ids,mode:mode}),signal:AbortSignal.timeout(20000)})
    .then(function(r){return r.json().then(function(x){if(!r.ok||x.success===false)throw new Error(x.error||"Selection handoff failed");return x})})
    .then(function(x){
      if(!x||typeof x.url!=="string"||!/^https:\/\//i.test(x.url))throw new Error("Invalid toolkit destination");
      var form=document.createElement("form");form.method="POST";form.action=x.url;form.target=target;
      Object.keys(x.fields||{}).forEach(function(k){var i=document.createElement("input");i.type="hidden";i.name=k;i.value=String(x.fields[k]||"");form.appendChild(i)});
      document.body.appendChild(form);try{form.submit()}finally{form.remove()}
    })
    .catch(function(e){try{win.close()}catch(_){}window.alert("Selection action failed: "+e.message)})
}

function text(v){return v==null||v===""?"-":String(v)}
function displayStatus(v){var s=String(v==null?"":v).trim().toLowerCase();return s==="approved"?"Pending acceptance":s==="accepted"?"Ready":text(v)}
function hoursClass(expected,actual){var e=Number(expected),a=Number(actual);if(!isFinite(e)||!isFinite(a))return "";if(Math.abs(a-e)<0.001)return "hours-match";return a<e?"hours-under":"hours-over"}
function hoursPlannedCell(r){return esc(text(r.hoursPlanned))}
function planningBlocks(r){var raw=r&&r.planningJson,j=raw;if(!raw)return[];if(typeof raw==="string"){try{j=JSON.parse(raw)}catch(e){return[]}}var a=Array.isArray(j)?j:(j&&Array.isArray(j.blocks)?j.blocks:[]);return a.filter(function(b){return b&&b.date&&b.start&&b.end}).map(function(b){return{date:String(b.date).slice(0,10),start:String(b.start),end:String(b.end),slotComment:String(b.slotComment||b.comment||"").trim(),executionType:String(b.executionType||b.workType||"ONSITE").toUpperCase(),execLoc:String(b.execLoc||b.executionLocation||b.location||"").trim()}})}
function plannedDateCell(r){var bs=planningBlocks(r),first=bs.length?bs[0].date:String(r.datePlanned||"");if(!first)return esc(text(""));var tip=bs.map(function(b){var line=b.date+" "+b.start+"–"+b.end;if(b.slotComment)line+=" · "+b.slotComment;return line}).join("\n"),multi=bs.length>1?' <span class="multi-day-icon"'+(tip?' title="'+esc(tip)+'"':'')+' aria-label="Multi-day audit">▦</span>':'';return"<span class=\"planned-date\""+(tip?" title=\""+esc(tip)+"\"":"")+">"+esc(first)+"</span>"+multi}
function bucketKey(statusKey){return statusKey==="PENDING_PLANNING"?"pendingPlanning":statusKey==="PENDING_APPROVAL"?"pendingApproval":statusKey==="APPROVED"?"approved":statusKey==="ACCEPTED"?"accepted":""}
function expectedStatus(action){return action==="cancel"?"PENDING_PLANNING":action==="reject"?"REJECTED":action==="approve"?"ACCEPTED":""}
function latestCommentText(r){if(!r.latestComment)return "";var actor=r.latestCommentActor||"",action=r.latestCommentAction||"";return (actor?actor+(action?" · "+action:"")+": ":"")+r.latestComment}
function compactDate(v){var s=String(v==null?"":v).trim(),m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[3]+"-"+m[2]+"-"+m[1]:s}
function effectiveExpiry(r){return r.effectiveExpiry||r.expiryEffective||(extensionAppliedState(r)?r.expiryZ:r.expiryY)||r.expirationDate||r.expiry||""}
function locationText(r){var x=r.locationsToPlan||r.locs||r.locations||r.locationCount||r.location||r.companyLocation||"";if(Array.isArray(x))return x.map(function(z){return typeof z==="string"?z:(z&&z.label)||""}).filter(Boolean).join(", ");if(typeof x==="object"&&x){if(Array.isArray(x.locations))return x.locations.map(function(z){return z.label||z.location||z.name||""}).filter(Boolean).join(", ");return x.label||x.location||x.name||""}return String(x||"")}
function gpsValue(r){var lat=r.lat!=null?r.lat:r.latitude,lon=r.lon!=null?r.lon:(r.lng!=null?r.lng:r.longitude);if(lat!==undefined&&lat!==null&&String(lat).trim()!==""&&lon!==undefined&&lon!==null&&String(lon).trim()!=="")return String(lat)+","+String(lon);var g=r.gps||r.gpsData||r.coordinates||"";if(typeof g==="object"&&g){if(g.lat!=null&&g.lng!=null)return String(g.lat)+","+String(g.lng);if(g.lat!=null&&g.lon!=null)return String(g.lat)+","+String(g.lon);if(g.latitude!=null&&g.longitude!=null)return String(g.latitude)+","+String(g.longitude);if(g.url)return String(g.url)}return String(g||"").trim()}
function mapCell(r){var g=gpsValue(r);if(!g)return "<td class=\"map-cell muted\">-</td>";var href=/^https?:\/\//i.test(g)?g:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(g);return "<td class=\"map-cell\"><a class=\"map-link\" href=\""+esc(href)+"\" target=\"_blank\" rel=\"noopener\" title=\"Open headquarters in Google Maps\" aria-label=\"Open headquarters in Google Maps\">Map</a></td>"}
function planning2Cell(r){var bits=["<a class=\"workspace-link\" target=\"_blank\" rel=\"opener\" href=\"/planning?auditId="+encodeURIComponent(r.auditId||"")+"\" title=\"Open this audit in Single Planning 2.0\">Open</a>"];if(r.conceptMonth)bits.push("<span class=\"planning-chip concept\" title=\"Concept only — not committed\">Concept "+esc(r.conceptMonth)+"</span>");var p=Number(r.provisionalReservationCount||0),c=Number(r.confirmedReservationCount||0);if(p>0)bits.push("<span class=\"planning-chip provisional\" title=\"Provisional workload — not committed planning\">Provisional"+(p>1?" ×"+p:"")+"</span>");if(c>0)bits.push("<span class=\"planning-chip reservation\" title=\"Reservation context — separate from committed planning\">Reserved"+(c>1?" ×"+c:"")+"</span>");return bits.join(" ")}
function eligibilityConflictText(r){var reason=String(r.eligibilityConflictReason||""),to=String(r.planningWindowTo||"").slice(0,10),today=new Date().toISOString().slice(0,10);if(to&&to<today)return "Planning window expired · ended "+compactDate(to);if(reason.indexOf("MINIMUM_INTERVAL_OUTSIDE_PLANNING_WINDOW")>=0)return "No valid execution date in this planning window · minimum interval";if(reason.indexOf("AUDITOR_NOT_HARD_QUALIFIED")>=0)return "Auditor is not currently qualified for this audit";if(reason.indexOf("AUDITOR_EXCLUDED_FOR_COMPANY")>=0)return "Auditor is excluded for this company";if(reason.indexOf("ROTATION")>=0)return "Rotation restriction blocks this auditor";return reason||"Preassigned auditor is not eligible to plan this audit."}
const auditAlertLabels20=new Map([['CANCEL','Cancelled'],['REJECT','Rejected'],['TRANSFER','Transferred'],
 ['SWAP','Date exchanged'],['READJUST','Readjusted']]);
const adjustmentAlertLabels20={AWAITING_ACCEPTANCE:'Pending adjustment',DECLINED:'Adjustment declined',ECAS_PENDING:'ECAS update pending'};
function alertCell(r){
 const items=[];
 const adjustmentLabel=adjustmentAlertLabels20[r.readyAdjustment?.state];
 if(adjustmentLabel){
  items.push(`<button type="button" class="planning-chip alert-info" style="white-space:normal" data-audit-alert="${esc(r.auditId)}" data-ready-adjustment>${adjustmentLabel}</button>`);
 }
 if(r.preassignmentConflict){
  const conflict=esc(eligibilityConflictText(r));
  items.push(`<span class="alert-icon alert-critical" title="${conflict}" aria-label="${conflict}" tabindex="0">!</span>`);
 }
 if(r.latestComment){
  const action=String(r.latestCommentAction||'').toUpperCase();
  const label=auditAlertLabels20.get(action)||'Comment';
  const title=esc([r.latestCommentTimestamp,latestCommentText(r)].filter(Boolean).join(' · '));
  const style=action==='REJECT'?'alert-critical':'alert-info';
  items.push(`<button type="button" class="planning-chip ${style}" data-audit-alert="${esc(r.auditId)}" title="${title}">${label}</button>`);
 }
 return `<td class="alert-cell">${items.join(' ')}</td>`;
}
document.addEventListener('click',function(event){
 const button=event.target.closest('button[data-audit-alert]');
 if(!button)return;
 const row=all.find(audit=>String(audit.auditId)===button.dataset.auditAlert);
 const adjustment=button.hasAttribute('data-ready-adjustment')?row?.readyAdjustment:null;
 if(!adjustment&&!row?.latestComment)return;
 const dialog=document.createElement('dialog');
 const title=document.createElement('h2'),meta=document.createElement('p'),reason=document.createElement('p'),close=document.createElement('button');
 title.id='auditAlertTitle20';
 title.textContent=[button.textContent,row.company].filter(Boolean).join(' · ');
 dialog.setAttribute('aria-labelledby',title.id);
 meta.textContent=adjustment?(row.assignedToDisplayName||row.auditorDisplayName||''):
  [row.latestCommentActor,row.latestCommentTimestamp].filter(Boolean).join(' · ');
 reason.textContent=adjustment?[
  'Current appointment · '+adjustment.currentDates.join(', '),
  'Proposed appointment · '+adjustment.proposedDates.join(', '),
  adjustment.proposedScopes.length?'Proposed scopes · '+adjustment.proposedScopes.join(', '):''
 ].filter(Boolean).join('\n'):row.latestComment;
 reason.style.whiteSpace='pre-wrap';
 close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();
 dialog.append(title,meta,reason,close);
 if(adjustment?.state==='AWAITING_ACCEPTANCE'&&!isManagerGrid20()){
  const feedback=document.createElement('p');feedback.setAttribute('role','status');dialog.append(feedback);
  const choices=['accept','decline'].map(intent=>{
   const action=document.createElement('button');action.type='button';action.textContent=intent==='accept'?'Accept new date':'Decline new date';
   action.addEventListener('click',async()=>{
    choices.forEach(button=>{button.disabled=true;});
    try{
     const response=await fetch('/api/v1/planning/ready-date-adjustment',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({intent,auditId:row.auditId,proposalId:adjustment.proposalId})});
     const result=await response.json();if(!response.ok)throw Error(result.error||'The response could not be saved.');
     feedback.textContent=intent==='accept'?'New date saved.':'Proposal declined. The current appointment remains in effect.';loadOpen();
    }catch(error){feedback.textContent=error.message;choices.forEach(button=>{button.disabled=false;});}
   });
   return action;
  });
  dialog.append(...choices);
 }
 document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.showModal();
});
function renderCards(){var c=openCounts||{},auditor=String(actorRole).toLowerCase()==="auditor",statuses=["PENDING_PLANNING","PENDING_APPROVAL","APPROVED","ACCEPTED"];var holder=document.getElementById("cards");holder.innerHTML=[["Pending planning",c.pendingPlanning],["Pending approval",c.pendingApproval],["Pending acceptance",c.approved],["Ready",c.accepted]].map(function(z,i){var active=auditor&&auditorCardStatusFilter20===statuses[i];return "<div class=card data-card-status='"+statuses[i]+"'"+(auditor?" role='button' tabindex='0' aria-pressed='"+(active?"true":"false")+"' title='Click to filter; click again to show all audits' style='cursor:pointer;"+(active?"outline:2px solid #2563eb;":"")+"'":"")+"><div>"+z[0]+"</div><div class=n>"+(z[1]||0)+"</div></div>"}).join("");if(auditor)holder.querySelectorAll("[data-card-status]").forEach(function(el){var click=function(){auditorCardFilterSet20(el.getAttribute("data-card-status"))};el.addEventListener("click",click);el.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();click()}})})}
function adjustCounters(beforeKey,afterKey){if(beforeKey===afterKey)return;var b=bucketKey(beforeKey),a=bucketKey(afterKey);if(b)openCounts[b]=Math.max(0,Number(openCounts[b]||0)-1);if(a)openCounts[a]=Number(openCounts[a]||0)+1;if(b&&!a)openCounts.total=Math.max(0,Number(openCounts.total||0)-1);if(!b&&a)openCounts.total=Number(openCounts.total||0)+1;renderCards()}

// Grid 4 UI-only column controls. No writes, no new API calls.
var grid4State={open:{filters:{},sorts:[]},completed:{filters:{},sorts:[]}};
function isManagerGrid20(){return String(actorRole).toLowerCase()==="manager"}
function preassignmentCell20(row){
 var label=esc(text(row.preassignedAuditorDisplayName));
 if(row.statusKey!=="PENDING_PLANNING")return label;
 return '<button type="button" class="edit-preassignment20" aria-label="Change preassigned auditor" data-audit-id="'+esc(row.auditId)+'">'+(row.preassignedAuditorDisplayName?label:"Select auditor")+'</button>';
}
async function editPreassignment20(button){
 var auditId=button.dataset.auditId,endpoint="/api/v1/manager/audit-preassignment";
 async function request(url,options){
  var response=await fetch(url,{credentials:"same-origin",cache:"no-store",...options});
  var result=await response.json();
  if(!response.ok)throw Error(response.status===409?"Audit changed. Refresh and retry.":result.error||"Preassignment unavailable");
  return result;
 }
 button.disabled=true;
 try{
  var state=await request(endpoint+"?"+new URLSearchParams({auditId:auditId}));
  var select=document.createElement("select"),cell=button.parentElement;
  if(!cell)return;
  select.setAttribute("aria-label","Preassigned auditor");
  select.add(new Option("No preassignment",""));
  state.options.sort(function(a,b){return a.displayName.localeCompare(b.displayName)}).forEach(function(auditor){
   select.add(new Option(auditor.displayName,auditor.auditorUid));
  });
  if(state.auditorUid&&!state.options.some(function(auditor){return auditor.auditorUid===state.auditorUid}))
   select.add(new Option("Current auditor (inactive)",state.auditorUid));
  select.value=state.auditorUid;
  cell.replaceChildren(select);
  select.focus();
  select.addEventListener("change",async function(){
   select.disabled=true;
   try{
    var chosen=await request(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({auditId:auditId,auditorUid:select.value,expectedRevision:state.revision})});
    var row=all.find(function(item){return item.auditId===auditId});
    if(row)row.preassignedAuditorDisplayName=chosen.displayName;
    button.textContent=chosen.displayName||"Select auditor";
    button.removeAttribute("title");
   }catch(error){
    button.textContent="Retry preassignment";
    button.title=error.message;
    var status=document.getElementById("status");
    if(status){status.className="err";status.textContent="Preassignment failed: "+error.message}
   }finally{
    cell.replaceChildren(button);
    button.focus();
   }
  });
  select.addEventListener("blur",function(){if(!select.disabled&&select.isConnected)cell.replaceChildren(button)});
 }catch(error){
  button.textContent="Retry preassignment";
  button.title=error.message;
 }finally{button.disabled=false}
}
function grid4Columns(){return currentView==="completed"?[
["company","Company","text"],["region","Region","text"],["scopesText","Scopes","text"],["executedOn","Audit date","date"],["auditor","Auditor","text"],["hoursPlanned","Hours planned","number"],["hoursDedicated","Hours dedicated","number"],["completedDate","Completed date","date"],["status",isManagerGrid20()?"Certificate":"Status","text"]
]:[
["company","Company","text"],["locations","Locations","text"],["region","Region","text"],["gps","GPS / Map","text"],["scopesText","Scopes","text"],["status","Status","text"],["expirationDate","Valid until","date"],["planningWindowFrom","Planning window","date"],["allowSelfPlanning","Self planning","text"],...(isManagerGrid20()?[["preassignedAuditorDisplayName","Preassigned auditor","text"]]:[]),["datePlanned","Date planned","date"],["requiredHours","To be planned","number"],["hoursPlanned","Hours planned","number"],["assignedTo","Auditor","text"],["alert","Alert","text"]
]}
function grid4Cell(row,key){if(key==="locations")return locationText(row);if(key==="gps")return gpsValue(row);if(key==="scopesText")return row.scopesText||"";if(key==="datePlanned"){var blocks=planningBlocks(row);return blocks.length?blocks[0].date:row.datePlanned||""}if(key==="status")return currentView==="completed"?certificateFollowupStatusText20(row):displayStatus(row.status);if(key==="expirationDate")return effectiveExpiry(row);if(key==="planningWindowFrom")return row.planningWindowFrom||"";if(key==="allowSelfPlanning")return row.allowSelfPlanning===true||/^(true|yes|1)$/i.test(String(row.allowSelfPlanning||""))?"Yes":"No";if(key==="auditor")return row.auditorDisplayName||row.auditorName||row.auditor||"";if(key==="assignedTo")return row.assignedToDisplayName||row.auditorDisplayName||row.assignedTo||row.auditor||"";if(key==="alert")return [adjustmentAlertLabels20[row.readyAdjustment?.state],row.preassignmentConflict?eligibilityConflictText(row):row.latestComment].filter(Boolean).join(" ");return row[key]??""}
function grid4Apply(rows){var state=grid4State[currentView],cols=grid4Columns(),types={};cols.forEach(function(c){types[c[0]]=c[2]});var result=rows.filter(function(row){return Object.keys(state.filters).every(function(key){var term=String(state.filters[key]||"").trim().toLowerCase(),raw=grid4Cell(row,key),value=String(raw??"").toLowerCase();if(!term)return true;if(types[key]==="text"&&term.includes("|"))return term.split("|").some(function(part){return part.trim()&&value.includes(part.trim())});if(types[key]==="number"){var n=String(raw??"").trim()===""?NaN:Number(String(raw).replace(",",".")),match=term.match(/^(>=|<=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/);if(match){var v=Number(match[2].replace(",","."));return Number.isFinite(n)&&({">":n>v,"<":n<v,">=":n>=v,"<=":n<=v,"=":n===v})[match[1]]}}if(types[key]==="date"&&/^\d{4}-\d{2}-\d{2}$/.test(term)){var dates=value.match(/\d{4}-\d{2}-\d{2}/g)||[];return dates.includes(term)}return value.includes(term)})});if(!state.sorts.length)return result;return result.map(function(row,i){return{row:row,i:i}}).sort(function(a,b){for(var spec of state.sorts){var va=grid4Cell(a.row,spec.key),vb=grid4Cell(b.row,spec.key),na=String(va??"").trim(),nb=String(vb??"").trim(),type=types[spec.key];if(!na||!nb){if(!na&&!nb)continue;return na? -1:1}var c=type==="number"?(Number.isFinite(Number(na.replace(",",".")))&&Number.isFinite(Number(nb.replace(",",".")))?Number(na.replace(",","."))-Number(nb.replace(",",".")):na.localeCompare(nb,undefined,{sensitivity:"base"})):na.localeCompare(nb,undefined,{numeric:type==="date",sensitivity:"base"});if(Number.isFinite(c)&&c)return spec.dir==="desc"?-Math.sign(c):Math.sign(c)}return a.i-b.i}).map(function(x){return x.row})}
function grid4AttachControls(h){if(!h)return;var cols=grid4Columns(),state=grid4State[currentView],head=h.querySelector("tr");if(!head)return;var ths=Array.from(head.querySelectorAll("th"));cols.forEach(function(c,i){var th=ths[i+1];if(!th)return;if(c[2]==="number")th.classList.add("audit-hours20");if(c[0]==="scopesText")th.classList.add("scopes-head");if(c[0]==="status")th.classList.add("status-head");if(c[0]==="gps"){th.classList.add("map-head");th.title="Open location in Google Maps from the audit row";th.setAttribute("aria-sort","none");return}th.style.cursor="pointer";th.title=c[0]==="expirationDate"?"Valid up to and including this date. Includes an applied extension.":"Click to sort; Shift+click for multi-column sorting";var sort=state.sorts.find(function(x){return x.key===c[0]});th.setAttribute("aria-sort",sort?(sort.dir==="asc"?"ascending":"descending"):"none");if(sort){var mark=document.createElement("span");mark.textContent=sort.dir==="asc"?" ▲":" ▼";mark.className="grid4-sort-indicator";th.appendChild(mark)}th.addEventListener("click",function(e){if(e.target.closest("input"))return;var existing=state.sorts.find(function(x){return x.key===c[0]}),next=existing?(existing.dir==="asc"?"desc":null):"asc";if(!e.shiftKey)state.sorts=[];else state.sorts=state.sorts.filter(function(x){return x.key!==c[0]});if(next)state.sorts.push({key:c[0],dir:next});filter()})});var line=document.createElement("tr"),empty=document.createElement("th");line.appendChild(empty);cols.forEach(function(c){var th=document.createElement("th");if(c[0]==="gps"){th.className="map-filter-spacer";delete state.filters.gps;line.appendChild(th);return}var input=document.createElement("input");input.type="search";input.value=state.filters[c[0]]||"";input.placeholder=c[2]==="number"?"e.g. >=8":c[2]==="date"?"YYYY-MM-DD":"Filter (A|B)";input.setAttribute("aria-label","Filter "+c[1]);input.style.cssText="box-sizing:border-box;width:100%;min-width:65px;max-width:170px;font-size:11px;padding:4px;border:1px solid #cbd5e1;border-radius:4px";input.addEventListener("click",function(e){e.stopPropagation()});input.addEventListener("input",function(){var position=input.selectionStart||0;state.filters[c[0]]=input.value;filter();for(var selectedId of Array.from(gridSelected)){if(gridVisibleIds.indexOf(selectedId)<0)gridSelected.delete(selectedId)}updateSelectionUi();var renewed=h.querySelectorAll("tr")[1]?.children[cols.findIndex(function(x){return x[0]===c[0]})+1]?.querySelector("input");if(renewed){renewed.focus();renewed.setSelectionRange(position,position)}});if(c[0]==="expirationDate")th.classList.add("expiry-filter");th.appendChild(input);line.appendChild(th)});line.appendChild(document.createElement("th"));h.appendChild(line)}

function renderHead(){var h=document.getElementById("gridHead");if(!h)return;var sel="<th class=\"select-head\"><input id=\"gridSelectAll\" type=\"checkbox\" aria-label=\"Select all visible\"></th>";var table=h.closest("table");table?.classList.toggle("completed-grid20",currentView==="completed"&&isManagerGrid20());table?.classList.toggle("audit-open-grid20",currentView!=="completed");if(currentView==="completed")h.innerHTML="<tr>"+sel+grid4Columns().map(function(col){return "<th>"+esc(col[1])+"</th>"}).join("")+"<th>Actions</th></tr>";else h.innerHTML="<tr>"+sel+"<th>Company</th><th class=\"locations-head\">Locations</th><th class=\"region-head\">Region</th><th class=\"map-head\">GPS / Map</th><th>Scopes</th><th>Status</th><th class=\"expiry-head\">Valid until</th><th class=\"window-head\">Planning window</th><th class=\"self-head\">Self planning</th>"+(isManagerGrid20()?"<th>Preassigned auditor</th>":"")+"<th>Date planned</th><th class=\"required-head\">To be planned</th><th>Hours planned</th><th class=\"auditor-head\">Auditor</th><th class=\"alert-head\">Alert</th><th>Actions</th></tr>";grid4AttachControls(h)}
function isAbcScope20(code){return String(code??'').trim().toUpperCase()==='MPS-ABC'}
function extensionControls(r){if(String(actorRole).toLowerCase()==="auditor"||r.statusKey!=='PENDING_PLANNING')return "";var multi=Array.isArray(r.scopes)&&r.scopes.length>1,applied=Array.isArray(r.extendedScopeCodes)?r.extendedScopeCodes.length>0:extensionAppliedState(r),months=Number(r.extensionMonths||r.extMonths||0);if(multi&&r.extDossierAvailable===false)return "";if(!multi&&r.extDirectActionAvailable===false)return "";if(!multi&&!applied&&(isAbcScope20(r.scopes?.[0])||!(months>0)))return "";var label=multi?'Extensions':applied?'↶':'+';return ' <button type="button" class="ext-act '+(multi?'ext-manage':'ext-single')+'" data-audit-id="'+esc(r.auditId)+'" title="'+(multi?'Open per-scope extensions':'Apply or undo the single audit scope directly')+'" aria-label="'+(multi?'Manage extensions for this audit':'Apply or undo extension for this audit')+'">'+label+'</button>'}
async function runSingleScopeExtension20(button){
 var auditId=String(button.dataset.auditId||''),row=all.find(function(x){return String(x.auditId)===auditId});
 if(!row||row.statusKey!=='PENDING_PLANNING'||busyAudits.has(auditId))return;
 busyAudits.add(auditId);button.disabled=true;var commandSent=false,verified=false,started=Date.now(),sourceMs=null,commandMs=null;
 try{
  var uid=String(row.companyUid||row.companyUID||'').trim();
  if(!uid){
   var companyReply=await fetch('/api/v1/manager/company-management',{credentials:'same-origin'}),companyData=await companyReply.json();
   if(!companyReply.ok||!companyData.ok)throw Error('Company identity unavailable');
   var named=(companyData.companies||[]).filter(function(x){return String(x.name||'').trim().toLowerCase()===String(row.company||'').trim().toLowerCase()});
   if(named.length!==1||!named[0].companyUid)throw Error('Company identity is not unique; no extension performed');
   uid=String(named[0].companyUid);
  }
  var response=await fetch('/api/v1/manager/company-management/extension-obligations?companyUid='+encodeURIComponent(uid)+'&auditId='+encodeURIComponent(auditId),{credentials:'same-origin'}),data=await response.json();
  if(!response.ok||!data.ok||!Array.isArray(data.records))throw Error(data.error||'Scope obligations unavailable');
  var linked=data.records.filter(function(x){return Array.isArray(x.auditIds)&&x.auditIds.includes(auditId)});
  if(linked.length!==1)throw Error('Audit must have exactly one verified linked scope; no extension performed');
  var obligation=linked[0],command=obligation.extensionApplied===true?'undo':'apply';
  if(!['FIRESTORE_VERIFIED','DEV_MODEL_C_DIRECT'].includes(data.mode)||(command==='apply'?obligation.canApply!==true:obligation.canUndo!==true)){
   var failedGates=data.diagnostics&&data.diagnostics.directWriterGates?Object.entries(data.diagnostics.directWriterGates).filter(function(k){return k[1]!==true}).map(function(k){return k[0]}):[];
   var reason=obligation.ineligibleReason;
   if(reason==='EXT_SCOPE_POLICY_MISSING'||reason==='EXT_SNAPSHOT_DATE_INVALID'){
    reason='This scope needs a verified certificate expiry date and extension rule.';
   }
   throw Error(reason||('EXT/Undo is not yet authorized: '+(failedGates.length?'DEV gates: '+failedGates.join(', '):'Model C migration and writer verification required')));
  }
  if(obligation.auditId!==auditId||!Number.isSafeInteger(obligation.revision)||(command==='undo'&&!obligation.extensionTransactionId&&data.mode!=='DEV_MODEL_C_DIRECT'))throw Error('Verified scope revision or provenance missing');
  if(!window.crypto||typeof window.crypto.randomUUID!=='function')throw Error('Secure request ID unavailable');
  var body={command:command,auditId:auditId,companyUid:uid,obligationId:obligation.obligationId,expectedRevision:obligation.revision,requestId:window.crypto.randomUUID()};
  if(command==='undo')body.extensionTransactionId=obligation.extensionTransactionId;
  sourceMs=Date.now()-started;var writeStarted=Date.now();
  commandSent=true;
  var write=await fetch('/api/v1/manager/extension-obligation-command',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  var receipt=await write.json().catch(function(){return null});
  commandMs=Date.now()-writeStarted;
  if(!write.ok||!receipt||receipt.success!==true||!receipt.operationId)throw Error(receipt?.error||'Scope change not confirmed; do not retry before reconciliation');
  if(receipt.direct===true&&receipt.projection==='PROJECTED'){
   verified=true;
   var patch=Object.assign({},receipt.patch||{});
   patch.effectiveExpiry=patch.expiryZ;
   patch.planningWindowText=patch.planningWindowFrom&&patch.planningWindowTo?patch.planningWindowFrom+' → '+patch.planningWindowTo:'Separate planning required';
   patch.planningWindow=patch.planningWindowText;
   patch.extApplied=patch.extensionApplied;
   patch.sourceRevision=patch.sourceRevision||'';
   mergeRowInPlace(auditId,patch);(Array.isArray(patch.scopeChanges)?patch.scopeChanges:[{scopeCode:obligation.scopeCode,extensionApplied:command==='apply'}]).forEach(function(change){updateExtendedScopeCodes20(auditId,change.scopeCode,change.extensionApplied===true)});
   document.getElementById('status').textContent='EXT '+(command==='undo'?'undone':'applied')+' · '+String(obligation.scopeCode||'');
   return;
  }
  var projection=await fetch('/api/v1/manager/extension-reconcile-projection',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId:receipt.operationId})});
  var projected=await projection.json().catch(function(){return null});
  if(!projection.ok||projected?.state!=='PROJECTED'){
   window.alert('Firestore change committed. Sheets projection not confirmed. Do not retry; operation: '+receipt.operationId);
   return;
  }
  verified=true;
  mergeRowInPlace(auditId,{extensionApplied:command==='apply',extApplied:command==='apply'});updateExtendedScopeCodes20(auditId,obligation.scopeCode,command==='apply');
  document.getElementById('status').textContent='EXT '+(command==='undo'?'undone':'applied')+' · projection confirmed · '+((Date.now()-started)/1000).toFixed(1)+' s';
 }catch(e){window.alert((commandSent?'EXT/Undo outcome not confirmed. Do not retry until reconciled: ':'EXT/Undo not performed: ')+String(e.message||e))}
 finally{console.info('[AMS_EXT_CLIENT_TIMING]',JSON.stringify({entry:'single',command:command,sourceMs:sourceMs,commandMs:commandMs,totalMs:Date.now()-started,projected:verified}));busyAudits.delete(auditId);button.disabled=false}
}
const compactGridScopes20 = new Map([
 ['MPS-ABC','ABC'], ['MPS-GAP','GAP'], ['MPS-SQ','SQ'], ['MPS-COMPACT','Compact'],
 ['FLORIMARK_TRACE','Fl. Tracecert'], ['FLORIMARK TRACECERT','Fl. Tracecert'],
 ['FLORIMARK_GTP','Fl. GTP'], ['FLORIMARK GTP','Fl. GTP']
]);
function grid4ScopeBadges(r){
 var raw=String(r.scopesText||"").trim()?String(r.scopesText).split(","):(Array.isArray(r.scopes)?r.scopes:[]);
 var lookup=r.scopeStyles&&typeof r.scopeStyles==="object"?r.scopeStyles:{};
 var extended=new Set(Array.isArray(r.extendedScopeCodes)?r.extendedScopeCodes.map(function(s){return String(s).trim().toUpperCase()}):[]);
 return raw.map(function(item){
  var code=String(typeof item==="string"?item:(item.scopeCode||item.displayName||item.slotKey||"")).trim();
  if(!code)return"";
  var meta=lookup[code]||{},bg=/^#[0-9a-f]{6}$/i.test(String(meta.Color||""))?meta.Color:"#f1f5f9",fg=/^#[0-9a-f]{6}$/i.test(String(meta.TextColor||""))?meta.TextColor:"#334155";
  var applied=extended.has(code.toUpperCase()),marker=applied?'<span aria-hidden="true" class="grid4-ext-dot" style="position:absolute;top:-4px;right:-4px;width:11px;height:11px;line-height:11px;text-align:center;font-size:8px;font-weight:800;border-radius:50%;background:#15803d;color:#fff;border:1px solid #fff;box-sizing:content-box">E</span>':'';
  var shortLabel=compactGridScopes20.get(code.toUpperCase());
  var title=shortLabel||applied?' title="'+esc(code+(applied?' — Extension applied':''))+'"':'';
  var label=shortLabel?'<span class="scope-full20">'+esc(code)+'</span><span class="scope-short20" aria-hidden="true">'+esc(shortLabel)+'</span>':esc(code);
  return '<span class="grid4-scope-badge"'+title+(shortLabel?' tabindex="0"':'')+' style="position:relative;display:inline-block;background:'+bg+';color:'+fg+'">'+label+marker+'</span>';
 }).join(" ")||esc(text(r.scopesText))
}
function updateExtendedScopeCodes20(auditId,scopeCode,applied){
 var row=all.find(function(x){return String(x.auditId)===String(auditId)});
 if(!row||!scopeCode)return;
 var codes=new Set(Array.isArray(row.extendedScopeCodes)?row.extendedScopeCodes.map(function(x){return String(x).trim().toUpperCase()}):[]);
 var aliasMap=row.extScopeAliases&&typeof row.extScopeAliases==='object'?row.extScopeAliases:{};
 var aliases=Array.isArray(aliasMap[scopeCode])?aliasMap[scopeCode]:[scopeCode];
 aliases.forEach(function(alias){var k=String(alias||'').trim().toUpperCase();if(!k)return;if(applied)codes.add(k);else codes.delete(k)});
 mergeRowInPlace(auditId,{extendedScopeCodes:Array.from(codes)});
}
function lastGridAuditDay20(row){
 const planned=Array.isArray(row.plannedDates)?row.plannedDates.map(date=>({date})):[];
 return lastBookedDay20(planningBlocks(row).concat(planned),row.datePlanned);
}
function auditGridActionBlock20(row,action){
 if(!(row.allowedActions||[]).includes(action))return '';
 const today=operationalDay20();
 if(action==='COMPLETE'){
  const lastDay=lastGridAuditDay20(row);
  return lastDay>today?'Complete available from '+lastDay+'.':'';
 }
 if(action==='PLAN'&&String(actorRole).toLowerCase()==='auditor'){
  return planningRangeProblem20(row.planningWindowFrom,row.planningWindowTo,today);
 }
 return '';
}
function renderAuditActions20(row){
 const allowed=row.allowedActions||[];
 const auditor=String(actorRole).toLowerCase()==='auditor';
 const primary=auditor?[['PLAN','Plan'],['ACCEPT','Accept'],['COMPLETE','Complete']]:
  [['PLAN','Plan'],['APPROVE','Approve'],['ACCEPT','Accept'],['COMPLETE','Complete']];
 function button(action,label){
  return '<button type="button" class="act" data-audit-id="'+esc(row.auditId)+'" data-action="'+action+'">'+label+'</button>';
 }
 const main=primary.filter(([action])=>allowed.includes(action)&&!auditGridActionBlock20(row,action)).map(([action,label])=>button(action.toLowerCase(),label)).join('');
 const readjust=showReadjustTimeAction20(row)?button('readjust-time','Readjust'):'';
 const exit=(allowed.includes('CANCEL')?button('cancel','Cancel'):'')+
  (!auditor&&allowed.includes('REJECT')?button('reject','Reject'):'');
 const blocked=auditGridActionBlock20(row,'PLAN')||auditGridActionBlock20(row,'COMPLETE');
 const continuing=main+readjust+extensionControls(row);
 return (continuing?'<span class="audit-action-group20">'+continuing+'</span>':'')+
  (exit?'<span class="audit-action-group20 audit-close-actions20">'+exit+'</span>':'')+
  (blocked?'<div class="muted">'+esc(blocked)+'</div>':'');
}
function renderOpenRow(r){var actions=renderAuditActions20(r),formalClass=hoursClass(r.requiredHours,r.hoursPlanned),loc=locationText(r),self=r.allowSelfPlanning===true||/^(true|yes|1)$/i.test(String(r.allowSelfPlanning||""))?"Yes":"No",windowText=r.planningWindowText||([r.planningWindowFrom,r.planningWindowTo].filter(Boolean).join(" → "));if(String(actorRole).toLowerCase()==='manager'&&r.statusKey==='PENDING_PLANNING')self='<button type="button" class="self-planning-toggle20" data-audit-id="'+esc(r.auditId)+'" data-next="'+(self==='Yes'?'false':'true')+'" title="Change self planning permission">'+self+'</button>';return "<tr data-audit-id=\""+esc(r.auditId)+"\"><td class=\"select-cell\"><input type=\"checkbox\" class=\"grid-select-row\" data-audit-id=\""+esc(r.auditId)+"\" "+(gridSelected.has(String(r.auditId||""))?"checked":"")+"></td><td class=\"company-cell\">"+esc(text(r.company))+"</td><td class=\"locations-cell\" title=\""+esc(loc)+"\">"+esc(text(loc))+"</td><td class=\"region-cell\">"+esc(text(r.region))+"</td>"+mapCell(r)+"<td class=\"scopes-cell\">"+grid4ScopeBadges(r)+"</td><td class=\"status-cell\">"+esc(displayStatus(r.status))+"</td><td class=\"expiry-cell\">"+esc(text(compactDate(effectiveExpiry(r))))+"</td><td class=\"window-cell\"><span>"+esc(text(windowText))+"</span></td><td class=\"self-cell\">"+self+"</td>"+(isManagerGrid20()?"<td>"+preassignmentCell20(r)+"</td>":"")+"<td>"+plannedDateCell(r)+"</td><td class=\"required-cell audit-hours20\">"+esc(text(r.requiredHours))+"</td><td class=\"audit-hours20 "+formalClass+"\">"+hoursPlannedCell(r)+"</td><td class=\"auditor-cell\">"+esc(text(r.assignedToDisplayName||r.auditorDisplayName||r.assignedTo||r.auditor))+"</td>"+alertCell(r)+"<td class=\"actions-cell\">"+actions+"</td></tr>"}
function renderOpen(rows){return rows.map(renderOpenRow).join("")}
function completedAuditDateCell20(r){var recorded=String(r.executedOn||"").trim(),blocks=planningBlocks(r),days=blocks.map(function(b){return b.date+" "+b.start+"–"+b.end}).filter(Boolean);if(!recorded&&days.length)recorded=blocks[0].date;if(!recorded)return esc(text(""));var tip=r.auditDateNeedsReview?'Historical planned date is after completion. Verify the execution date.':r.auditDateImported?'Historical planned date':days.join('\n'),extra=days.length>1?' <span class="multi-day-icon" title="'+esc(tip)+'" aria-label="All audit days">▦</span>':'';return '<span class="planned-date"'+(tip?' title="'+esc(tip)+'"':'')+'>'+esc(recorded)+'</span>'+extra}
function renderCompleted(rows){return rows.map(function(r){var action=String(actorRole).toLowerCase()==="auditor"?"<span class=\"muted\">—</span>":"<button class=\"realized-act\" data-audit-id=\""+esc(r.auditId)+"\">Edit realized hours</button>";return "<tr data-audit-id=\""+esc(r.auditId)+"\"><td class=\"select-cell\"><input type=\"checkbox\" class=\"grid-select-row\" data-audit-id=\""+esc(r.auditId)+"\" "+(gridSelected.has(String(r.auditId||""))?"checked":"")+"></td><td>"+esc(text(r.company))+"</td><td>"+esc(text(r.region))+"</td><td class=\"scopes-cell\">"+grid4ScopeBadges(r)+"</td><td class=\"audit-date-cell\">"+completedAuditDateCell20(r)+"</td><td>"+esc(text(r.auditorDisplayName||r.auditorName||r.auditor))+"</td><td class=\"audit-hours20\">"+esc(text(r.hoursPlanned))+"</td><td class=\"audit-hours20\">"+esc(text(r.hoursDedicated))+"</td><td>"+esc(text(r.completedDate))+"</td>"+"<td>"+certificateFollowupStatus20(r)+certificateFollowupActions20(r)+"</td><td>"+action+"</td></tr>"}).join("")}
function certificateFollowupActions20(row){
 if(!isManagerGrid20())return '';
 if(row.certificateFollowup?.state!=='PENDING'&&
    (row.certificateFollowup||!row.certificateFollowupCandidates?.length))return '';
 var id=esc(row.auditId);
 return ' <button type="button" data-certificate-command="confirm" data-audit-id="'+id+'">Update</button>';
}
function certificateFollowupStatusText20(row){
 const state=row.certificateFollowup;
 if(state?.state==='REJECTED'||state?.state==='CLOSED')return 'Closed';
 if(state?.state==='PENDING')return state.overdue?'Certificate date overdue':'Awaiting certificate date';
 if(state?.state==='CONFIRMED')return Object.keys(state.closedScopes||{}).length?'Partly closed':'Recorded';
 return isManagerGrid20()?'':(row.status||'Completed');
}
function certificateFollowupStatus20(row){
 var status=esc(certificateFollowupStatusText20(row));
 return row.certificateFollowup?.state==='PENDING'&&row.certificateFollowup.overdue?'<strong style="color:#b91c1c">'+status+'</strong>':status;
}
async function saveCertificateFollowup20(auditId,command,details){
 var status=document.getElementById('status');
 var response=await fetch('/api/v1/manager/certificate-followup',{method:'POST',credentials:'same-origin',
  headers:{'content-type':'application/json'},body:JSON.stringify({auditId,command,...details})});
 var result=await response.json();
 if(!response.ok||!result.ok)throw Error(result.error||'CERTIFICATE_FOLLOWUP_SAVE_FAILED');
 await loadCompleted();
 var message=result.state==='PENDING'?'Saved. This audit still has outstanding certificate follow-up.':
  result.state==='CLOSED'?'Saved. Certificate follow-up closed.':'Saved. Certificate follow-up recorded.';
 status.textContent=message;
 return message;
}
function openCertificateDecision20(row){
 var historical=!row.certificateFollowup;
 var scopes=historical?row.certificateFollowupCandidates:row.certificateFollowup.pendingScopes;
 if(!scopes?.length)return;
 var dialog=document.createElement('dialog'),form=document.createElement('form');
 dialog.style.cssText='width:min(510px,calc(100% - 32px));border:1px solid #cbd5e1;border-radius:10px;padding:20px';
 form.method='dialog';
 function el(tag,text){var node=document.createElement(tag);if(text)node.textContent=text;return node}
 function field(text,input){var label=el('label',text);label.style.cssText='display:grid;gap:4px;margin:8px 0';label.append(input);return label}
 form.append(el('h2','Certificate follow-up'),el('p',row.company));
 function dateField(){
  var input=el('input');
  input.type='text';input.placeholder='yyyy-mm-dd';input.title='Use yyyy-mm-dd.';
  input.pattern='[0-9]{4}-[0-9]{2}-[0-9]{2}';input.maxLength=10;
  return input;
 }
 var pairs=row.certificateSharedExpiryPairs||[],orderedScopes=[],visited=new Set();
 function appendScope(scope){
  if(visited.has(scope))return;
  visited.add(scope);
  pairs.forEach(function(pair){
   if(pair.childScopeCode===scope&&scopes.includes(pair.parentScopeCode))appendScope(pair.parentScopeCode);
  });
  orderedScopes.push(scope);
 }
 scopes.forEach(appendScope);
 var fields=orderedScopes.map(function(scope){
  var section=el('fieldset'),choice=el('select'),firstDate=dateField(),reason=el('input');
  section.append(el('legend',scope));
  section.style.cssText='border:1px solid #cbd5e1;margin:8px 0;padding:8px';
  var options=[['','Still awaiting certificate']];
  options.push(['date','Record first certification date'],['closed','Close scope without certificate']);
  options.forEach(function(option){var node=el('option',option[1]);node.value=option[0];choice.append(node)});
  if(scopes.length===1)choice.value='date';
  var existingFirstDate=row.certificateFirstDates?.[scope];
  reason.maxLength=1000;
  firstDate.readOnly=Boolean(existingFirstDate);firstDate.value=existingFirstDate||'';
  var first=field(existingFirstDate?'First certification date (on file)':'First certification date',firstDate),why=field('Reason',reason);
  first.title=existingFirstDate?'Already recorded in Companies → Scopes.':'Enter only if you know the original first certification date for this scope.';
  section.append(field('Decision',choice),first,why);form.append(section);
  function update(){
   first.hidden=choice.value!=='date';why.hidden=choice.value!=='closed';
   first.style.display=first.hidden?'none':'grid';why.style.display=why.hidden?'none':'grid';
   firstDate.required=!first.hidden;reason.required=!why.hidden;
  }
  choice.onchange=update;
  return {scope:scope,section:section,choice:choice,firstDate:firstDate,reason:reason,update:update};
 });
 fields.forEach(function(item){item.update()});
 fields.forEach(function(parent){
  var childCodes=pairs.filter(function(pair){return pair.parentScopeCode===parent.scope})
   .map(function(pair){return pair.childScopeCode});
  var children=fields.filter(function(item){return childCodes.includes(item.scope)});
  if(!children.length)return;
  var copy=el('button','Copy decision to '+children.map(function(item){return item.scope}).join(', '));
  copy.type='button';
  copy.onclick=function(){
   children.forEach(function(child){
    child.choice.value=parent.choice.value;
    child.reason.value=parent.reason.value;
    if(parent.choice.value==='date'&&!child.firstDate.readOnly&&!child.firstDate.value)child.firstDate.value=parent.firstDate.value;
    child.update()
   })
  };
  parent.section.append(copy)
 });
 var feedback=el('p');feedback.setAttribute('role','status');
 var save=el('button','Save'),cancel=el('button','Cancel');
 save.value='save';cancel.type='button';cancel.onclick=function(){dialog.close()};
 form.append(feedback,save,cancel);dialog.append(form);document.body.append(dialog);
 var payload;
 form.onsubmit=async function(event){
  event.preventDefault();
  if(save.disabled)return;
  var selected=fields.filter(function(item){return item.choice.value});
  if(!selected.length){
   dialog.close();return;
  }
  payload={firstCertificationDates:Object.fromEntries(selected.filter(function(item){return item.choice.value==='date'&&item.firstDate.value}).map(function(item){return [item.scope,item.firstDate.value]})),
   closedScopes:Object.fromEntries(selected.filter(function(item){return item.choice.value==='closed'}).map(function(item){return [item.scope,item.reason.value.trim()]}))};
  if(historical)payload.scopeCodes=selected.map(function(item){return item.scope});
  save.disabled=cancel.disabled=true;feedback.textContent='Saving…';
  try{
   var message=await saveCertificateFollowup20(row.auditId,historical?'start':'confirm',payload);
   window.dispatchEvent(new CustomEvent('ams:refresh-certificate-company',{detail:row.certificateCompanyUid}));
   feedback.textContent=message;feedback.style.color='#166534';
   cancel.textContent='Close';cancel.disabled=false;
  }catch(error){
   feedback.textContent='Save failed · '+error.message;feedback.style.color='#b91c1c';
   save.disabled=cancel.disabled=false;
  }
 };
 dialog.addEventListener('cancel',function(event){if(cancel.disabled)event.preventDefault()});
 dialog.addEventListener('close',function(){dialog.remove()},{once:true});
 dialog.showModal();
}
function bindCompletedButtons(root){
 (root||document).querySelectorAll(".realized-act").forEach(function(button){button.addEventListener("click",function(){openRealizedDialog(button.getAttribute("data-audit-id"))})});
 (root||document).querySelectorAll('[data-certificate-command]').forEach(function(button){button.onclick=function(){
  var row=all.find(function(item){return item.auditId===button.dataset.auditId});
  if(row)window.dispatchEvent(new CustomEvent('ams:open-certificate-company',{detail:row}));
 }});
}
async function showScopePreview20(button){
 var auditId=button.getAttribute('data-audit-id');button.disabled=true;
 try{
  var response=await fetch('/api/v1/manager/model-c-visit-preview?auditId='+encodeURIComponent(auditId),{credentials:'same-origin'});
  var data=await response.json();if(!response.ok||!Array.isArray(data.obligations))throw Error(data.error||'Scope details unavailable');
  var lines=data.obligations.map(function(o){return [o.scopeCode,'Required: '+(o.requiredHours||'unknown')+' h','Planned: not allocated','Expiry: '+(o.effectiveExpiry||'unknown'),'Window: '+(o.windowFrom||'?')+' to '+(o.windowTo||'?')].join(' | ')});
   var evidence=data.sourceEvidenceReady?'Source row and scope hours checked (not commit-ready)':'Source row/scope hours incomplete';
   var missing=Array.isArray(data.missingRequiredHours)&&data.missingRequiredHours.length?'\\nMissing required hours for: '+data.missingRequiredHours.join(', '):'';
   window.alert('Model C scopes for '+auditId+' (read-only)\\n'+lines.join('\\n')+'\\n'+evidence+missing+'\\nTogether/separately planning is not yet enabled.');
 }catch(e){window.alert('Scope preview failed: '+e.message)}finally{button.disabled=false}
}
function gridActionError20(result,status){
 var error=Error(result?.error||result?.code||'GRID_ACTION_FAILED');
 error.writeOutcome=result?.writeOutcome||([401,403].includes(status)?'NOT_COMMITTED':'UNKNOWN');
 error.reference=result?.reference;
 return error;
}
function gridActionErrorText20(error){
 if(error.message==='LIFECYCLE_NATIVE_CANCEL_EXTERNAL_REASON_REQUIRED')
  return 'The appointment was not cancelled. Enter a reason for ECAS and try again.';
 if(String(error.message).includes('MODEL_C_NATIVE_COMPLETE_FUTURE_EXECUTION_DATE'))return 'Complete is available once the final audit day has arrived.';
 if(error.message==='MODEL_C_NATIVE_COMPLETE_AUDIT_NOT_ACTIONABLE')
  return 'Audit could not be completed. Refresh the grid and check its current status before trying again.';
 var outcome=error.writeOutcome==='NOT_COMMITTED'?'Change rejected before saving':
  error.writeOutcome==='PROJECTED'?'Saved and synchronized; response interrupted':
  error.writeOutcome==='COMMITTED'?'Saved; synchronization unconfirmed':'Save outcome unconfirmed; do not retry';
 return outcome+' · '+String(error.message||'GRID_ACTION_FAILED')+(error.reference?' · Reference: '+error.reference:'');
}
async function toggleSelfPlanning20(button){
 var auditId=String(button.getAttribute('data-audit-id')||''),row=all.find(function(r){return String(r.auditId)===auditId});
 if(!row||busyAudits.has(auditId))return;
 var started=performance.now(),writeSent=false,keepBlocked=false,committedReceipt=null;
 busyAudits.add(auditId);button.disabled=true;
 try{
  // The write checks both the revision and the previous value against the source.
  // A partial row patch without a revision needs a fresh read first.
  var current=row;
  if(!current.sourceRevision){
   var query=new URLSearchParams({auditId:auditId,sourceRow:String(row.sourceRow||'')});
   var freshResponse=await fetch('/api/v1/manager/self-planning-state?'+query,{credentials:'same-origin',cache:'no-store'});
   current=await freshResponse.json();
   if(!freshResponse.ok||current.success!==true||current.auditId!==auditId)
    throw Error(current.error||current.message||'Fresh audit state unavailable');
  }
  if(current.statusKey!=='PENDING_PLANNING')throw Error('Audit is no longer Pending Planning');
  if(!current.sourceRevision)throw Error('Canonical source revision missing; self planning was not changed');
  var expected=/^(true|yes|1)$/i.test(String(current.allowSelfPlanning||''));
  var next=button.getAttribute('data-next')==='true';
  if(expected===next){
   mergeRowInPlace(auditId,{allowSelfPlanning:current.allowSelfPlanning,sourceRevision:current.sourceRevision});
   return;
  }
  var requestId=crypto.randomUUID();
  writeSent=true;
  var response=await fetch('/api/v1/manager/self-planning-direct',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json',accept:'application/x-ndjson'},body:JSON.stringify({auditId:auditId,expectedRevision:current.sourceRevision,expectedAllowSelfPlanning:expected,allowSelfPlanning:next,requestId:requestId})});
  function showValue(receipt){
   mergeRowInPlace(auditId,{allowSelfPlanning:receipt.allowSelfPlanning,sourceRevision:receipt.sourceRevision});
   requestAnimationFrame(function(){requestAnimationFrame(function(){
    console.info('[AMS_GRID_CONFIRMATION_TIMING]',{auditId:auditId,action:next?'self-planning-yes':'self-planning-no',
     clickToVisibleMs:Math.round(performance.now()-started)});
   });});
  }
  var result=await readGridActionResult20(response,auditId,'SELF_PLANNING',function(receipt){
   if(receipt.allowSelfPlanning!==next||!receipt.sourceRevision)throw Error('SELF_PLANNING_RECEIPT_INVALID');
   committedReceipt=receipt;
   document.getElementById('status').textContent=(row.company||auditId)+' · Saved, synchronizing…';
   showValue(receipt);
  });
  if(result.success!==true)throw gridActionError20(result,response.status);
  if(committedReceipt)document.getElementById('status').textContent=(row.company||auditId)+' · Self planning synchronized';
  else showValue(result);
 }catch(e){
  if(committedReceipt){
   e.writeOutcome=e.writeOutcome==='PROJECTED'?'PROJECTED':'COMMITTED';
   e.reference=e.reference||committedReceipt.operationId;
  }else if(!writeSent)e.writeOutcome='NOT_COMMITTED';
  keepBlocked=writeSent&&e.writeOutcome!=='NOT_COMMITTED';
  document.getElementById('status').textContent=gridActionErrorText20(e);
 }
 finally{if(!keepBlocked){busyAudits.delete(auditId);button.disabled=false}}
}
function bindActionButtons(root){(root||document).querySelectorAll(".ext-manage").forEach(function(button){button.addEventListener("click",function(){var row=all.find(function(x){return String(x.auditId)===String(button.dataset.auditId)});if(!row){window.alert('Selected audit not found. Reload the audit grid.');return}window.dispatchEvent(new CustomEvent("ams:open-company-scopes",{detail:{companyUid:row.companyUid||row.companyUID||"",companyName:row.company||"",auditId:row.auditId||""}}))})});(root||document).querySelectorAll(".ext-single").forEach(function(button){button.addEventListener("click",function(){runSingleScopeExtension20(button)})});(root||document).querySelectorAll(".scope-preview20").forEach(function(button){button.addEventListener("click",function(){showScopePreview20(button)})});(root||document).querySelectorAll(".edit-preassignment20").forEach(function(button){button.addEventListener("click",function(){editPreassignment20(button)})});(root||document).querySelectorAll(".self-planning-toggle20").forEach(function(button){button.addEventListener("click",function(){toggleSelfPlanning20(button)})});(root||document).querySelectorAll(".act").forEach(function(button){button.addEventListener("click",function(){runAction(button)})});}
function diagnoseGridOverflow(){
  if(window.innerWidth>1500)return;
  var wrap=document.querySelector('.table-wrap'),table=wrap&&wrap.querySelector('table');
  if(!wrap||!table)return;
  var viewport=document.documentElement.clientWidth;
  var nodes=[document.body,document.querySelector('main'),wrap,table].filter(Boolean);
  var offenders=nodes.filter(function(el){return el.getBoundingClientRect().right>viewport+2||el.scrollWidth>el.clientWidth+2}).map(function(el){return {element:el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.trim().replace(/\s+/g,'.'):''),clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,right:Math.round(el.getBoundingClientRect().right)}});
  if(offenders.length)console.warn('[GRID_2_RESPONSIVE_OVERFLOW]',{viewport:viewport,actor:actorRole,offenders:offenders});
}
function render(rows){renderHead();gridVisibleIds=(rows||[]).map(function(r){return String(r.auditId||"")}).filter(Boolean);var body=document.getElementById("rows");if(!rows.length){body.innerHTML="<tr><td class=\"empty\" colspan=\""+(currentView==="completed"?String(grid4Columns().length+2):"16")+"\">No audits found</td></tr>";bindSelectionControls(body);return}body.innerHTML=currentView==="completed"?renderCompleted(rows):renderOpen(rows);if(currentView==="open")bindActionButtons(body);else bindCompletedButtons(body);bindSelectionControls(body);swap20PaintManagerGridAlerts();requestAnimationFrame(diagnoseGridOverflow)}
function replaceVisibleRow(auditId,row){if(currentView==="open"&&(grid4State.open.sorts.length||Object.values(grid4State.open.filters).some(function(v){return String(v||"").trim()}))){filter();return}var tr=document.querySelector('tr[data-audit-id="'+CSS.escape(auditId)+'"]');if(!tr)return;tr.outerHTML=renderOpenRow(row);var fresh=document.querySelector('tr[data-audit-id="'+CSS.escape(auditId)+'"]');if(fresh){bindActionButtons(fresh);bindSelectionControls(fresh)}}
function mergeRowInPlace(auditId,patch){var idx=all.findIndex(function(r){return r.auditId===auditId});if(idx<0)return null;all[idx]=Object.assign({},all[idx],patch);replaceVisibleRow(auditId,all[idx]);return all[idx]}
function patchRowInPlace(auditId,patch,perf){var idx=all.findIndex(function(r){return r.auditId===auditId});if(idx<0)throw new Error("Audit row not found locally");var before=all[idx],after=Object.assign({},before,patch),beforeKey=before.statusKey,scrollX=window.scrollX,scrollY=window.scrollY,t=performance.now();all[idx]=after;replaceVisibleRow(auditId,after);adjustCounters(beforeKey,after.statusKey);window.scrollTo(scrollX,scrollY);perf.patchMs=Math.round(performance.now()-t);perf.totalMs=Math.round(performance.now()-perf.startedAt);var timing="request "+perf.writeMs+" · GAS HTTP "+perf.gasHttpMs;if(perf.statusTotalMs!=null)timing+=" · status "+perf.statusTotalMs+" [load "+perf.statusLoadMs+" / core "+perf.statusCoreMs+" / notify "+perf.statusNotifyMs+"]";timing+=" · reread "+perf.rereadMs+" · patch "+perf.patchMs+(perf.canonicalRecovery?" · canonical recovery":"")+" · direct-gas-action";document.getElementById("status").textContent=Number(openCounts.total||all.length)+" open audits · action "+perf.totalMs+" ms ("+timing+")";console.info("[MANAGER_ACTION_TIMING]",perf)}
function rereadAudit(auditId,sourceRow){var url="/api/v1/manager/audit?auditId="+encodeURIComponent(auditId)+(sourceRow?"&sourceRow="+encodeURIComponent(sourceRow):"");return fetch(url,{credentials:'same-origin'}).then(function(r){return r.json().then(function(x){if(!r.ok||x.success===false)throw new Error(x.error||x.message||'Canonical reread failed');return x})})}
function rereadEnrichedAudit(auditId){return fetch('/api/v1/manager/open-enrichment',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({auditIds:[auditId]})}).then(function(r){return r.json().then(function(x){if(!r.ok||x.success===false)throw new Error(x.error||x.message||'Canonical enriched reread failed');var row=x&&Array.isArray(x.rows)?x.rows[0]:null;if(!row)throw new Error('CANONICAL_ENRICHED_ROW_MISSING');return row})})}
function resetRelayWorker(){
  if(relay.frame&&relay.frame.parentNode)relay.frame.parentNode.removeChild(relay.frame);
  relay.frame=null;relay.nonce='';relay.source=null;relay.origin='';relay.ready=false;relay.error='';relay.initPromise=null;relay.readyResolver=null;
}
function initRelay(){
  if(relay.ready&&relay.source&&relay.nonce)return Promise.resolve(true);
  if(relay.initPromise)return relay.initPromise;
  relay.error='';
  relay.initPromise=fetch('/api/v1/manager/action-relay-url',{credentials:'same-origin'})
    .then(function(r){return r.json().then(function(x){if(!r.ok||x.success===false)throw new Error(x.error||x.detail||'Relay URL failed');return x})})
    .then(function(x){
      relay.nonce=String(x.nonce||'');
      if(!relay.nonce)throw new Error('ACTION_RELAY_NONCE_MISSING');
      return new Promise(function(resolve,reject){
        var f=document.createElement('iframe'),settled=false,timer=setTimeout(function(){
          if(settled)return;settled=true;relay.error='ACTION_RELAY_READY_TIMEOUT';reject(new Error(relay.error))
        },45000);
        relay.frame=f;
        relay.readyResolver=function(ok,error){
          if(settled)return;
          settled=true;clearTimeout(timer);
          if(ok)resolve(true);else reject(new Error(error||'ACTION_RELAY_INIT_FAILED'))
        };
        f.src=x.url;f.style.cssText='position:absolute;width:1px;height:1px;border:0;left:-9999px;top:-9999px';f.setAttribute('aria-hidden','true');
        document.body.appendChild(f)
      })
    })
    .catch(function(e){relay.error=String(e&&e.message?e.message:e);relay.initPromise=null;throw e});
  return relay.initPromise
}
window.addEventListener('message',function(ev){
  var msg=ev.data||{};
  var planningSaved=msg.type==='AMS_PLANNING_SAVED'||msg.type==='PLANNING_SAVED_V5';
  if(planningSaved&&ev.origin!==location.origin)return;
  if(planningSaved&&msg.reloadGrid===true&&msg.commitStatus==='COMMITTED'&&msg.projectionStatus==='PROJECTED'){loadOpen();return;}
  if((msg.type==='AMS_PLANNING_SAVED'||msg.type==='PLANNING_SAVED_V5')&&msg.auditId){if(msg.commitStatus==='COMMITTED'&&msg.projectionStatus&&msg.projectionStatus!=='PROJECTED'){document.getElementById('status').textContent=msg.projectionStatus==='RECOVERY_REQUIRED'?'Planning committed to Firestore; projection recovery is required. Do not retry.':'Planning committed to Firestore; Google Sheets projection is pending. Do not retry.';return;}var auditId=String(msg.auditId||''),sx=window.scrollX,sy=window.scrollY,before=all.find(function(x){return x.auditId===auditId});if(!before)return;var beforeKey=before.statusKey,status=String(msg.newStatus||(String(actorRole).toLowerCase()==='auditor'?'Pending Approval':'Approved')),statusKey=status.toUpperCase().replace(/[\s-]+/g,'_'),patch={status:status,statusKey:statusKey,allowedActions:String(actorRole).toLowerCase()==='auditor'?[]:(statusKey==='APPROVED'?['ACCEPT','CANCEL','REJECT']:before.allowedActions),planningJson:msg.planningJson||before.planningJson,datePlanned:msg.datePlanned||before.datePlanned,hoursPlanned:msg.hoursPlanned,plannedHours:msg.hoursPlanned,assignedTo:msg.assignedTo||msg.auditorEmail||before.assignedTo,assignedToEmail:msg.assignedTo||msg.auditorEmail||before.assignedToEmail,assignedToDisplayName:msg.assignedToDisplayName||before.assignedToDisplayName,auditorDisplayName:msg.assignedToDisplayName||before.auditorDisplayName};mergeRowInPlace(auditId,patch);if(beforeKey&&statusKey&&beforeKey!==statusKey)adjustCounters(beforeKey,statusKey);window.scrollTo(sx,sy);document.getElementById('status').textContent=Number(openCounts.total||all.length)+' open audits · planning updated';if(String(actorRole).toLowerCase()!=='auditor')rereadAudit(auditId,before.sourceRow).then(function(row){if(!row||row.success===false)return;var keep=all.find(function(x){return x.auditId===auditId})||{};if(!row.planningJson&&keep.planningJson)row.planningJson=keep.planningJson;if(!row.datePlanned&&keep.datePlanned)row.datePlanned=keep.datePlanned;if((row.hoursPlanned===''||row.hoursPlanned==null)&&keep.hoursPlanned!=='')row.hoursPlanned=keep.hoursPlanned;mergeRowInPlace(auditId,row);window.scrollTo(sx,sy)}).catch(function(e){console.warn('[PLANNING_BACKGROUND_REREAD]',e)});return;}
  if(String(msg.nonce||'')!==String(relay.nonce||''))return;
  if(msg.type==='AMS_MANAGER_ACTION_RELAY_READY'){
    relay.ready=msg.success!==false;relay.error=relay.ready?'':String(msg.error||'ACTION_RELAY_INIT_FAILED');
    if(relay.ready){relay.source=ev.source;relay.origin=ev.origin;relay.initPromise=Promise.resolve(true)}
    if(relay.readyResolver){var fn=relay.readyResolver;relay.readyResolver=null;fn(relay.ready,relay.error)}
    return
  }
  if(msg.type!=='AMS_MANAGER_ACTION_RESULT')return;
  if(!relay.source||ev.source!==relay.source)return;
  var p=relay.pending.get(String(msg.requestId||''));if(!p)return;
  relay.pending.delete(String(msg.requestId||''));clearTimeout(p.timer);
  if(msg.success===false)p.reject(new Error(msg.error||msg.result&&msg.result.message||'Action failed'));
  else p.resolve({result:msg.result||{},relayElapsedMs:Number(msg.relayElapsedMs)||0,trace:msg.trace||{}})
});
function runActionViaWarmWorker(auditId,action,options){
  return initRelay().then(function(){
    if(!relay.ready||!relay.source||!relay.origin)throw new Error('ACTION_RELAY_NOT_READY');
    return new Promise(function(resolve,reject){
      var id='r'+Date.now()+'_'+(++relay.seq),timer=setTimeout(function(){relay.pending.delete(id);reject(new Error('ACTION_RELAY_TIMEOUT'))},30000);
      var clientSentAt=Date.now();
      relay.pending.set(id,{resolve:resolve,reject:reject,timer:timer,clientSentAt:clientSentAt});
      relay.source.postMessage({type:'AMS_MANAGER_ACTION',nonce:relay.nonce,requestId:id,auditId:auditId,action:action,options:options||{},clientSentAt:clientSentAt},relay.origin)
    })
  })
}
async function runRealizedHoursDirect(auditId,hoursDedicated,onCommitted){
  var started=performance.now(),row=all.find(function(r){return r.auditId===auditId});
  var response=await fetch('/api/v1/manager/realized-hours-direct',{method:'POST',credentials:'same-origin',
    headers:{'content-type':'application/json',accept:'application/x-ndjson'},
    body:JSON.stringify({auditId:auditId,hoursDedicated:hoursDedicated,expectedHoursDedicated:row?.hoursDedicated,requestId:crypto.randomUUID()})});
  var result=await readGridActionResult20(response,auditId,'REALIZED_HOURS',onCommitted);
  return {result:result,relayElapsedMs:Math.round(performance.now()-started)};
}
async function runActionViaCloudRun(auditId,action,options,onCommitted){
  var started=performance.now();
  var endpoint=String(actorRole).toLowerCase()==='auditor'?'/api/v1/auditor/action':'/api/v1/manager/action';
  var headers={'content-type':'application/json'};
  if(onCommitted)headers.accept='application/x-ndjson';
  var response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:headers,
    body:JSON.stringify({auditId:auditId,action:action,options:options||{}})});
  var result=await readGridActionResult20(response,auditId,action.toUpperCase(),onCommitted);
  return {result:result,relayElapsedMs:Math.round(performance.now()-started),trace:{requestId:'cr'+Date.now()}};
}
async function readGridActionResult20(response,auditId,expectedAction,onCommitted){
  var result;
  if(response.ok&&response.headers?.get('content-type')?.startsWith('application/x-ndjson')){
    var reader=response.body.getReader(),decoder=new TextDecoder(),buffer='';
    try{
      while(true){
        var chunk=await reader.read();
        if(chunk.done)break;
        buffer+=decoder.decode(chunk.value,{stream:true});
        var lines=buffer.split('\n');
        buffer=lines.pop();
        for(var line of lines){
          if(!line)continue;
          var frame=JSON.parse(line);
          if(frame.type==='COMMITTED'&&frame.auditId===auditId&&frame.action===expectedAction)onCommitted(frame);
          if(frame.type==='PROJECTED')result=frame.result;
          if(frame.type==='SYNC_UNCONFIRMED')throw gridActionError20({...frame,error:frame.error||'LIFECYCLE_SYNC_UNCONFIRMED'});
        }
      }
    }finally{reader.releaseLock();}
    if(result?.success!==true||result.auditId!==auditId||result.action!==expectedAction)throw Error('LIFECYCLE_SYNC_UNCONFIRMED');
  }else{
    result=await response.json();
    if(!response.ok||result.success===false)throw gridActionError20(result,response.status);
  }
  return result;
}

function removeCompletedRowInPlace(auditId,perf){
  var idx=all.findIndex(function(r){return r.auditId===auditId});if(idx<0)return;
  var before=all[idx],beforeKey=before.statusKey,scrollX=window.scrollX,scrollY=window.scrollY,t=performance.now();
  all.splice(idx,1);gridSelected.delete(auditId);
  var tr=document.querySelector('tr[data-audit-id="'+CSS.escape(auditId)+'"]');if(tr)tr.remove();
  adjustCounters(beforeKey,'COMPLETED');window.scrollTo(scrollX,scrollY);
  perf.patchMs=Math.round(performance.now()-t);perf.totalMs=Math.round(performance.now()-perf.startedAt)
}
function removeRejectedRowInPlace(auditId,perf){
  var idx=all.findIndex(function(r){return r.auditId===auditId});if(idx<0)return;
  var before=all[idx],beforeKey=before.statusKey,scrollX=window.scrollX,scrollY=window.scrollY,t=performance.now();
  all.splice(idx,1);gridSelected.delete(auditId);
  var tr=document.querySelector('tr[data-audit-id="'+CSS.escape(auditId)+'"]');if(tr)tr.remove();
  adjustCounters(beforeKey,'REJECTED');updateSelectionUi();window.scrollTo(scrollX,scrollY);
  perf.patchMs=Math.round(performance.now()-t);perf.totalMs=Math.round(performance.now()-perf.startedAt)
}
function patchActionLikeV1(auditId,action,reason,result,perf){
  if(action==='complete'){
    var beforeIdx=all.findIndex(function(r){return r.auditId===auditId}),before=beforeIdx>=0?all[beforeIdx]:null,scrollX=window.scrollX,scrollY=window.scrollY,t=performance.now();
    if(beforeIdx>=0)all.splice(beforeIdx,1);gridSelected.delete(auditId);
    var tr=document.querySelector('tr[data-audit-id="'+CSS.escape(auditId)+'"]');if(tr)tr.remove();
    var successors=result&&Array.isArray(result.successorRows)?result.successorRows.filter(Boolean):[];
    successors.forEach(function(row){
      if(!row||!row.auditId||all.some(function(x){return x.auditId===row.auditId}))return;
      all.push(row)
    });
    if(before)adjustCounters(before.statusKey,'COMPLETED');
    successors.forEach(function(row){if(row&&row.statusKey==='PENDING_PLANNING'){openCounts.total=Number(openCounts.total||0)+1;openCounts.pendingPlanning=Number(openCounts.pendingPlanning||0)+1}});
    renderCards();
    if(currentView==='open'&&successors.length){
      var body=document.getElementById('rows');
      successors.forEach(function(row){
        if(!row||!row.auditId)return;
        var wrap=document.createElement('tbody');wrap.innerHTML=renderOpenRow(row);var fresh=wrap.firstElementChild;
        if(fresh){body.appendChild(fresh);bindActionButtons(fresh);bindSelectionControls(fresh)}
      })
    }
    updateSelectionUi();window.scrollTo(scrollX,scrollY);
    perf.patchMs=Math.round(performance.now()-t);perf.totalMs=Math.round(performance.now()-perf.startedAt);return
  }
  if(action==='reject'){removeRejectedRowInPlace(auditId,perf);return}
  var idx=all.findIndex(function(r){return r.auditId===auditId});if(idx<0)throw new Error('Audit row not found locally');
  var before=all[idx],after=Object.assign({},before),beforeKey=before.statusKey,scrollX=window.scrollX,scrollY=window.scrollY,t=performance.now();
  if(action==='approve'){
    after.status='Accepted';after.statusKey='ACCEPTED';after.allowedActions=['COMPLETE','CANCEL','REJECT']
  }else if(action==='accept'){
    after.status='Accepted';after.statusKey='ACCEPTED';after.allowedActions=['COMPLETE','CANCEL','REJECT']
  }else if(action==='cancel'){
    after.status='Pending Planning';after.statusKey='PENDING_PLANNING';after.allowedActions=['PLAN','REJECT'];
    after.auditor='';after.assigned='';after.assignedTo='';after.assignedToEmail='';after.datePlanned='';
    after.hoursPlanned='';after.plannedHours='';after.planningJson='';after.planningSummary=null;after.plannedDates=[];after.plannedTooltip='';
    var cancelledByAuditor=String(actorRole).toLowerCase()==='auditor';
    if(cancelledByAuditor){after.auditorComment=reason;after.auditorDecision='CANCEL'}
    else{after.managerComment=reason;after.managerDecision='CANCEL'}
    after.latestComment=reason;after.latestCommentActor=cancelledByAuditor?'Auditor':'Manager';after.latestCommentAction='CANCEL'
  }
  if(result&&result.sourceRevision)after.sourceRevision=result.sourceRevision;
  all[idx]=after;replaceVisibleRow(auditId,after);adjustCounters(beforeKey,after.statusKey);window.scrollTo(scrollX,scrollY);
  perf.patchMs=Math.round(performance.now()-t);perf.totalMs=Math.round(performance.now()-perf.startedAt)
}
async function openRejectDialog20(button){
 var audit=all.find(function(row){return row.auditId===button.getAttribute('data-audit-id')});
 var ecasReason=null;
 var dialog=document.createElement('dialog'),form=document.createElement('form');
 dialog.className='company-create-dialog reject-dialog';
 dialog.setAttribute('aria-label','Reject audit');
 form.method='dialog';
 function element(tag,label){
  var node=document.createElement(tag);if(label)node.textContent=label;return node
 }
 function labelled(label,control){
  var field=element('label',label);if(control.type==='checkbox')field.className='reject-checkbox';field.append(control);return field
 }
 var choice=element('select'),comment=element('textarea'),message=element('p');
 comment.required=true;comment.maxLength=4000;comment.rows=4;
 message.setAttribute('role','status');
 var submit=element('button','Reject audit'),cancel=element('button','Cancel');
 submit.value='reject';submit.className='primary';cancel.type='button';cancel.onclick=function(){dialog.close()};
 var management=element('details'),manageChoice=element('select'),label=element('input'),active=element('input'),save=element('button','Save reason');
 label.maxLength=120;active.type='checkbox';active.checked=true;save.type='button';
 management.append(element('summary','Manage rejection reasons'),labelled('Reason',manageChoice),
  labelled('Label',label),labelled('Available for new rejections',active),save);
 var catalog={revision:null,reasons:[]};
 function option(text,value){var node=element('option',text);node.value=value;return node}
 function renderCatalog(){
  var before=choice.value;
  choice.replaceChildren(option('Free-text reason',''));
  manageChoice.replaceChildren(option('New reason',''));
  catalog.reasons.forEach(function(reason){
   if(reason.active)choice.append(option(reason.label,reason.code));
   manageChoice.append(option(reason.label+(reason.active?'':' (inactive)'),reason.code));
  });
  if(Array.from(choice.options).some(function(item){return item.value===before}))choice.value=before;
  manageChoice.onchange();
 }
 manageChoice.onchange=function(){
  var reason=catalog.reasons.find(function(item){return item.code===manageChoice.value});
  label.value=reason?.label||'';active.checked=reason?.active??true;
 };
 async function request(body){
  var response=await fetch('/api/v1/manager/rejection-reasons',{credentials:'same-origin',...(body?{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  }:{})});
  var result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'REASON_CATALOG_UNAVAILABLE');
  return result
 }
 save.onclick=async function(){
  var name=label.value.trim();
  if(!name){message.textContent='Enter a reason label.';return}
  var code=manageChoice.value||'REASON_'+crypto.randomUUID().replaceAll('-','').toUpperCase();
  save.disabled=true;
  try{
   catalog=await request({code:code,label:name,active:active.checked,revision:catalog.revision});
   renderCatalog();message.textContent='Reason saved.'
  }catch(error){message.textContent='Reason could not be saved · '+error.message}
  finally{save.disabled=false}
 };
 form.append(element('h2','Reject audit'),labelled('Reason category (optional)',choice),labelled('Explanation',comment));
 if(audit?.ecasRejectAvailable){
  ecasReason=element('textarea');ecasReason.required=true;ecasReason.maxLength=2000;ecasReason.rows=3;
  form.append(labelled('Reason for ECAS',ecasReason));
 }
 var actions=element('div');actions.className='company-create-actions';actions.append(submit,cancel);
 form.append(actions,management,message);
 dialog.append(form);document.body.append(dialog);renderCatalog();
 form.onsubmit=function(){if(!comment.value.trim()){comment.setCustomValidity('Enter an explanation.');comment.reportValidity();return false}};
 comment.oninput=function(){comment.setCustomValidity('')};
 dialog.addEventListener('close',function(){
  var accepted=dialog.returnValue==='reject',reason=comment.value.trim(),reasonCode=choice.value;
  dialog.remove();
  if(accepted&&reason)runAction(button,{reason:reason,reasonCode:reasonCode,externalReason:ecasReason?.value.trim()});
 },{once:true});
 dialog.showModal();
 try{catalog=await request();if(dialog.open)renderCatalog()}
 catch{if(dialog.open){management.hidden=true;message.textContent='Categories are unavailable. You can enter a free-text reason.'}}
}
let readjustTimeToday20='';
function showReadjustTimeAction20(row){
 const blocks=planningBlocks(row);
 return Boolean(readjustTimeToday20&&isManagerGrid20()&&['PENDING_APPROVAL','APPROVED','ACCEPTED'].includes(row.statusKey)&&
  blocks.length&&blocks.every(block=>block.date>=readjustTimeToday20));
}
const readjustTimePath20='/api/v1/manager/readjust-time';
async function openReadjustTime20(row){
 const dialog=document.createElement('dialog'),heading=document.createElement('h2'),form=document.createElement('form');
 const status=document.createElement('p'),close=document.createElement('button'),toolkit=document.createElement('a');
 heading.textContent='Readjust · '+row.company;dialog.setAttribute('aria-label',heading.textContent);
 status.setAttribute('role','status');status.textContent='Loading booking…';
 toolkit.href='/planning?'+new URLSearchParams({auditId:row.auditId,mode:'readjust'});
 toolkit.target='_blank';toolkit.rel='opener';toolkit.textContent='Open Planning Toolkit';
 close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();
 dialog.append(heading,form,status,toolkit,document.createTextNode(' '),close);document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 try{
  const {mountPlanningReadjustPanel20}=await import('/planning-readjust-panel-20.js');
  if(dialog.isConnected)await mountPlanningReadjustPanel20(row.auditId,()=>{},loadOpen,dialog);
 }catch(error){status.textContent='Readjust could not be loaded. Refresh the grid and try again.';}
}
async function runAction(button,rejection){
  var auditId=button.getAttribute("data-audit-id"),action=button.getAttribute("data-action"),row=all.find(function(r){return r.auditId===auditId});
  if(busyAudits.has(auditId))return;
  if(action==='readjust-time'&&row){void openReadjustTime20(row);return;}
  if(action==="plan"){var w=window.open("/planning?auditId="+encodeURIComponent(auditId),"amsPlanning_"+auditId,"popup=yes,width=1500,height=920,resizable=yes,scrollbars=yes");if(!w)window.location.href="/planning?auditId="+encodeURIComponent(auditId);return}
  if(action==="complete"&&!button.getAttribute("data-complete-hours")){openCompleteDialog(auditId);return}
  var managerAccept=action==="accept"&&String(actorRole).toLowerCase()==="manager";
  if(managerAccept&&!await openGridDialog20({title:'Accept on behalf of the auditor',
   message:'Has the assigned auditor confirmed this appointment outside AMS?',confirmLabel:'Accept appointment'}))return;
  if(action==="reject"&&!rejection){openRejectDialog20(button);return}
  var reason=rejection?.reason||"",externalReason=rejection?.externalReason;
  if(action==="cancel"){
    const answer=await openGridDialog20({title:'Cancel appointment',message:row?.company||auditId,
     inputLabel:'Internal reason',externalReasonLabel:isManagerGrid20()&&row?.ecasCancelAvailable?'External reason (ECAS)':undefined,
     confirmLabel:'Cancel appointment'});
    if(answer===null)return;
    reason=typeof answer==='string'?answer:answer.reason;
    externalReason=answer.externalReason;
  }
  if(busyAudits.has(auditId))return;
  busyAudits.add(auditId);
  var tr=button.closest("tr");if(tr)tr.querySelectorAll(".act,.ext-act").forEach(function(b){b.disabled=true});
  var perf={auditId:auditId,action:action,startedAt:performance.now(),workerMs:0,gasMs:null,patchMs:0},wt=performance.now(),options={reason:reason,comment:reason,rowIndex:row&&row.sourceRow,expectedRevision:row&&row.sourceRevision};
  if(rejection?.reasonCode)options.reasonCode=rejection.reasonCode;
  if(externalReason)options.externalReason=externalReason;
  if(managerAccept)options.confirmedOnBehalf=true;
  if(action==="complete")options.hoursDedicated=Number(button.getAttribute("data-complete-hours"));
  if(action==="complete"&&button.dataset.executedThrough)options.executedThrough=button.dataset.executedThrough;
  var committedReceipt=null,keepBlocked=false;
  function showCommitted(receipt){
    committedReceipt=receipt;
    var status=document.getElementById('status');
    var name=row?.company||auditId;
    var statusLabel=displayStatus(receipt.status==='PENDING_PLANNING'?'Pending Planning':receipt.status==='PENDING_APPROVAL'?'Pending Approval':receipt.status==='COMPLETED'?'Completed':receipt.status==='REJECTED'?'Rejected':receipt.status);
    status.textContent=name+' · '+statusLabel+' · Saved, synchronizing…';
    if(tr?.cells[6])tr.cells[6].textContent=statusLabel+' · Synchronizing…';
    requestAnimationFrame(function(){requestAnimationFrame(function(){
      if(!status.isConnected)return;
      console.info('[AMS_GRID_CONFIRMATION_TIMING]',{auditId:auditId,action:action,
        operationId:receipt.operationId,clickToVisibleMs:Math.round(performance.now()-perf.startedAt)});
    });});
  }
  var actionPromise=(action==='approve'||action==='accept'||action==='cancel'||action==='reject'||action==='complete')?runActionViaCloudRun(auditId,action,options,showCommitted):runActionViaWarmWorker(auditId,action,options);
  actionPromise
    .then(function(x){
      perf.workerMs=Math.round(performance.now()-wt);
      var wr=x.result||{},gas=Number(wr&&wr.perf&&wr.perf.managerActionAdapterMs),trace=x.trace||{},nowEpoch=Date.now();
      if(isFinite(gas))perf.gasMs=Math.round(gas);
      if(wr&&(wr.owner==='CLOUD_RUN_DIRECT_MANAGER_APPROVE'||wr.owner==='CLOUD_RUN_DIRECT_MANAGER_ACCEPT_ON_BEHALF'||wr.owner==='CLOUD_RUN_DIRECT_MANAGER_CANCEL'||wr.owner==='CLOUD_RUN_DIRECT_MANAGER_REJECT'||(wr.owner==='CLOUD_RUN_DIRECT_MANAGER_COMPLETE'||wr.owner==='CLOUD_RUN_DIRECT_AUDITOR_COMPLETE')))perf.cloudRunMs=Number(wr.totalMs)||null;
      perf.traceId=String(trace.requestId||wr&&wr.perf&&wr.perf.requestId||'');
      perf.browserToWorkerMs=(trace.workerReceivedAt&&trace.clientSentAt)?Math.max(0,Number(trace.workerReceivedAt)-Number(trace.clientSentAt)):null;
      perf.workerPreRpcMs=(trace.rpcStartedAt&&trace.workerReceivedAt)?Math.max(0,Number(trace.rpcStartedAt)-Number(trace.workerReceivedAt)):null;
      perf.workerRpcWallMs=(trace.rpcEndedAt&&trace.rpcStartedAt)?Math.max(0,Number(trace.rpcEndedAt)-Number(trace.rpcStartedAt)):Number(x.relayElapsedMs)||null;
      perf.workerToBrowserMs=trace.replyAt?Math.max(0,nowEpoch-Number(trace.replyAt)):null;
      patchActionLikeV1(auditId,action,reason,wr,perf);
      if(action==='accept'&&button.getAttribute('data-email-confirm')==='true'){document.getElementById('emailActionPrompt20')?.remove();try{var cleanUrl=new URL(window.location.href);cleanUrl.searchParams.delete('emailAction');cleanUrl.searchParams.delete('auditId');history.replaceState(null,'',cleanUrl.pathname+cleanUrl.search)}catch(e){}}
      var st=wr&&wr.statusPerf||{},core=wr&&wr.actionPerf||{};
      perf.statusPerf=st;perf.actionPerf=core;perf.atomicTiming=wr&&wr.timings;
      var doneLabel={approve:'Approved',accept:'Accepted',cancel:'Returned to Pending Planning',reject:'Rejected',complete:'Completed'}[action]||'Saved';
      document.getElementById('status').textContent=doneLabel+' · '+(row?.company||auditId);
      console.info("[MANAGER_ACTION_TIMING]",perf)
    })
    .catch(function(e){
      if(committedReceipt){
        keepBlocked=true;
        var message=(row?.company||auditId)+' · Saved. Synchronization could not be confirmed. Reference: '+committedReceipt.operationId;
        document.getElementById('status').textContent=message;
        if(tr?.cells[6])tr.cells[6].textContent=tr.cells[6].textContent.replace(/Synchronizing.+$/,'Sync unconfirmed');
        return;
      }
      keepBlocked=e.writeOutcome!=='NOT_COMMITTED';
      document.getElementById('status').textContent=gridActionErrorText20(e);
      if(!keepBlocked&&tr)tr.querySelectorAll(".act,.ext-act").forEach(function(b){b.disabled=false});
      if(String(e&&e.message||'').indexOf('ACTION_RELAY')>=0)resetRelayWorker()
    })
    .finally(function(){if(!keepBlocked)busyAudits.delete(auditId);try{button.removeAttribute("data-complete-hours")}catch(e){}})
}
function quarterHourValue(v){var n=Number(v),q=Math.round(n*4)/4;return n>0&&isFinite(n)&&Math.abs(q-n)<1e-9?q:null}
function showModal(id,on){var el=document.getElementById(id);if(el)el.classList.toggle("open",!!on)}
function openCompleteDialog(auditId){var row=all.find(function(r){return r.auditId===auditId});if(!row||row.statusKey!=="ACCEPTED")return;if(auditGridActionBlock20(row,'COMPLETE'))return;completeDialogAuditId=auditId;document.getElementById("completeMsg").textContent="Complete "+text(row.company)+".";var n=Number(row.hoursPlanned);document.getElementById("completeHours").value=isFinite(n)&&n>0?n.toFixed(2):"";var endDate=document.getElementById('completeExecutedThrough');endDate.max=operationalDay20();endDate.value=lastGridAuditDay20(row);showModal("completeModal",true);setTimeout(function(){document.getElementById("completeHours").focus()},0)}
function closeCompleteDialog(){completeDialogAuditId="";showModal("completeModal",false)}
function openRealizedDialog(auditId){var row=all.find(function(r){return r.auditId===auditId});if(!row)return;realizedDialogAuditId=auditId;document.getElementById("realizedMsg").textContent="Correct Hours dedicated for "+text(row.company)+".";var n=Number(row.hoursDedicated);document.getElementById("realizedHours").value=isFinite(n)&&n>0?n.toFixed(2):"";showModal("realizedModal",true);setTimeout(function(){document.getElementById("realizedHours").focus()},0)}
function closeRealizedDialog(){realizedDialogAuditId="";showModal("realizedModal",false)}
document.getElementById("completeCancel").onclick=closeCompleteDialog;
document.getElementById("completeConfirm").onclick=function(){const endDate=document.getElementById('completeExecutedThrough');if(!endDate.reportValidity()||auditDay20(endDate.value)>operationalDay20())return;var id=completeDialogAuditId,q=quarterHourValue(document.getElementById("completeHours").value);if(q==null){window.alert("Hours dedicated must be > 0 in steps of 0.25.");return}var button=document.querySelector('.act[data-audit-id="'+CSS.escape(id)+'"][data-action="complete"]');if(!button)return;button.setAttribute("data-complete-hours",String(q));button.dataset.executedThrough=document.getElementById("completeExecutedThrough").value;closeCompleteDialog();runAction(button)};
document.getElementById("realizedCancel").onclick=closeRealizedDialog;
document.getElementById("realizedConfirm").onclick=async function(){
 var id=realizedDialogAuditId,q=quarterHourValue(document.getElementById("realizedHours").value);
 if(q==null){window.alert("Hours dedicated must be > 0 in steps of 0.25.");return}
 if(busyAudits.has(id))return;
 var started=performance.now(),status=document.getElementById("status"),receipt=null,blocked=false;
 busyAudits.add(id);showModal("realizedModal",false);
 status.textContent="Working · correcting realized hours…";
 function showValue(saved){
  if(saved.auditId!==id||saved.newHoursDedicated!==q)throw Error("REALIZED_HOURS_COMMIT_NOT_CONFIRMED");
  var idx=all.findIndex(function(r){return r.auditId===id});
  if(idx>=0){
   all[idx]=Object.assign({},all[idx],{hoursDedicated:q});
   var tr=document.querySelector('tr[data-audit-id="'+CSS.escape(id)+'"]');
   if(tr){
    var fragment=document.createElement("tbody");fragment.innerHTML=renderCompleted([all[idx]]);
    var fresh=fragment.firstElementChild;
    if(fresh){tr.replaceWith(fresh);bindCompletedButtons(fresh)}
   }
  }
  requestAnimationFrame(function(){requestAnimationFrame(function(){
   console.info("[AMS_GRID_CONFIRMATION_TIMING]",{auditId:id,action:"realized-hours",clickToVisibleMs:Math.round(performance.now()-started)});
  });});
 }
 try{
  var x=await runRealizedHoursDirect(id,q,function(saved){
   receipt=saved;status.textContent="Hours saved, synchronizing…";showValue(saved);
  });
  if(x.result?.success!==true)throw Error("REALIZED_HOURS_COMMIT_NOT_CONFIRMED");
  if(!receipt)showValue(x.result);
  status.textContent=x.result.changed===false?"Hours unchanged":"Realized hours saved and synchronized";
  console.info("[REALIZED_HOURS_PERF]",{relayMs:x.relayElapsedMs});
 }catch(error){
  if(receipt){error.writeOutcome="COMMITTED";error.reference=receipt.operationId}
  if(error.message==="DEV_CUTOVER_WRITES_FROZEN")error.writeOutcome="NOT_COMMITTED";
  if(error.message==="STALE_REALIZED_HOURS")error.message="Hours were changed. Refresh the completed audits before trying again.";
  status.textContent=gridActionErrorText20(error);
  blocked=error.writeOutcome!=="NOT_COMMITTED";
 }finally{
  if(!blocked)busyAudits.delete(id);
  realizedDialogAuditId="";
 }
};

function extensionAppliedState(r){return !!(r&&(r.extensionApplied===true||r.extApplied===true||String(r.extensionApplied||r.extApplied||'').toLowerCase()==='yes'))}
function searchable(r){if(currentView==="completed")return[r.auditId,r.company,r.region,r.scopesText,r.status,r.auditor,r.executedOn,r.completedDate,r.hoursPlanned,r.hoursDedicated].join(" ").toLowerCase();return[r.auditId,r.company,locationText(r),r.region,r.scopesText,r.status,r.assignedTo,r.planningWindowText,r.requiredHours,r.hoursPlanned,r.datePlanned,effectiveExpiry(r),r.conceptMonth,r.hasProvisionalPlanning?"provisional":"",r.latestComment].join(" ").toLowerCase()}
var auditorCardStatusFilter20="";
function filter(){
 var z=document.getElementById("q").value.toLowerCase().trim();
 var status=String(actorRole).toLowerCase()==="auditor"?auditorCardStatusFilter20:"";
 var rows=all.filter(function(r){
  var key=String(r.statusKey||r.status||"").trim().toUpperCase().replace(/\s+/g,"_");
  var certificateFilter=currentView==='completed'&&document.getElementById('certificateFollowupFilter20').getAttribute('aria-pressed')==='true';
  return (!certificateFilter||r.certificateFollowup?.state==='PENDING'&&r.certificateFollowup.overdue)&&
   (!status||(key===status&&(status!=="APPROVED"||(r.allowedActions||[]).includes("ACCEPT"))))&&(!z||searchable(r).indexOf(z)>=0);
 });
 render(grid4Apply(rows));
}
function auditorCardFilterSet20(status){
 if(String(actorRole).toLowerCase()!=="auditor")return;
 auditorCardStatusFilter20=auditorCardStatusFilter20===status?"":status;
 try{var url=new URL(window.location.href);url.searchParams.delete("status");if(auditorCardStatusFilter20)url.searchParams.set("status",auditorCardStatusFilter20);window.history.replaceState(null,"",url.pathname+url.search+url.hash)}catch(e){}
 renderCards();filter();
}
function focusEmailAudit20(){
 var params;try{params=new URLSearchParams(window.location.search)}catch(e){return}
 var requested=params.get('auditId')||'',requestedAction=String(params.get('emailAction')||'').toUpperCase();
 if(String(params.get('status')||'').toUpperCase()==='APPROVED' && String(actorRole).toLowerCase()==='auditor'){
  var sel=document.getElementById('auditorStatusFilter20');if(sel)sel.value='APPROVED';
  auditorCardStatusFilter20='APPROVED';renderCards();
  var pending=all.filter(function(r){return String(r.statusKey||r.status||'').trim().toUpperCase()==='APPROVED' && (r.allowedActions||[]).includes('ACCEPT')});
  var qAll=document.getElementById('q');if(qAll)qAll.value='';
  render(pending);
  document.getElementById('status').textContent=pending.length+' audits pending your acceptance';
  return;
 }
 if(!requested||requested.length>256)return;
 var match=all.find(function(r){return String(r.auditId||'')===requested});
 if(!match){document.getElementById('status').textContent='Email audit not available for this account or current status';return}
 var q=document.getElementById('q');if(q)q.value='';
 render([match]);
 var status=document.getElementById('status');status.textContent='Audit from email · '+requested;
 document.getElementById('emailActionPrompt20')?.remove();
 if(!requestedAction)return;
 var possible=String(actorRole).toLowerCase()==='auditor'?['ACCEPT','CANCEL']:['APPROVE'];
 if(!possible.includes(requestedAction)||!(match.allowedActions||[]).includes(requestedAction)){
  status.textContent='Email action unavailable for this audit or logged-in role. No status was changed.';
  return;
 }
 var banner=document.createElement('div');banner.id='emailActionPrompt20';banner.style.cssText='padding:12px;margin:10px 0;border:1px solid #b8c9e8;border-radius:8px;background:#f8fafc';
 var message=document.createElement('span');message.textContent='Email action: '+requestedAction+' · '+String(match.company||requested)+'. Review the audit and confirm below. ';
 var button=document.createElement('button');button.type='button';button.className='act';button.textContent='Confirm '+requestedAction;
 button.setAttribute('data-audit-id',requested);button.setAttribute('data-action',requestedAction.toLowerCase());
 button.setAttribute('data-email-confirm','true');
 button.addEventListener('click',function(){button.disabled=true;message.textContent='Processing '+requestedAction+'…';runAction(button)});
 banner.appendChild(message);banner.appendChild(button);
 status.parentNode.insertBefore(banner,status.nextSibling);
}

var certificateFollowupFilter20=document.getElementById('certificateFollowupFilter20');
var openCertificateFollowup20=document.getElementById('openCertificateFollowup20');
function paintCertificateAlert20(button,pending,overdue){
 button.textContent='Certificate dates overdue · '+overdue+(pending>overdue?' · '+(pending-overdue)+' awaiting':'');
 button.style.color=overdue?'#991b1b':'';
 button.style.background=overdue?'#fee2e2':'';
}
function setCertificateFollowupFilter20(pressed){
 certificateFollowupFilter20.setAttribute('aria-pressed',String(pressed));
 certificateFollowupFilter20.style.fontWeight=pressed?'700':'';
}
certificateFollowupFilter20.onclick=function(){
 setCertificateFollowupFilter20(certificateFollowupFilter20.getAttribute('aria-pressed')!=='true');
 filter();
};
openCertificateFollowup20.onclick=function(){
 document.getElementById('q').value='';
 grid4State.completed.filters={};
 setCertificateFollowupFilter20(true);
 loadCompleted();
};
async function loadCertificateFollowupSummary20(seq){
 if(!isManagerGrid20())return;
 try{
  var response=await fetch('/api/v1/manager/certificate-followup/summary',{credentials:'same-origin'});
  var data=await response.json();
  if(!response.ok||!data.ok||!Number.isSafeInteger(data.pending)||!Number.isSafeInteger(data.overdue))throw Error('CERTIFICATE_SUMMARY_UNAVAILABLE');
  if(seq!==enrichmentSeq||currentView!=='open')return;
  paintCertificateAlert20(openCertificateFollowup20,data.pending,data.overdue);
 }catch{
  if(seq!==enrichmentSeq||currentView!=='open')return;
  openCertificateFollowup20.textContent='Certificate follow-up · count unavailable';
  openCertificateFollowup20.style.color=openCertificateFollowup20.style.background='';
 }
}
function setTabs(){document.getElementById("activeAuditActions20").hidden=currentView!=="open";document.getElementById("completedView").setAttribute("aria-pressed",String(currentView==="completed"));document.getElementById("openView").setAttribute("aria-pressed",String(currentView==="open"));certificateFollowupFilter20.hidden=currentView!=='completed'||!isManagerGrid20();openCertificateFollowup20.hidden=currentView!=='open'||!isManagerGrid20()}
function loadSwap20CanonicalGridDates(seq,role){
 if(seq!==enrichmentSeq||currentView!=="open"||!['manager','auditor'].includes(role))return Promise.resolve();
 return fetch(role==="auditor"?"/api/v1/auditor/swap20/canonical-grid-dates":"/api/v1/manager/swap20/canonical-grid-dates",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"})
 .then(function(r){return r.text().then(function(raw){var x;try{x=JSON.parse(raw)}catch{throw Error(r.status===403&&raw.trim()==="ORIGIN_REJECTED"?"SWAP_CANONICAL_GRID_ORIGIN_REJECTED":"SWAP_CANONICAL_GRID_HTTP_"+r.status)}if(r.status===423&&x.code==="AMS_EXT_PREVIEW_READ_ONLY")throw Error("AMS_EXT_PREVIEW_READ_ONLY");if(!r.ok||x.ok!==true||!Array.isArray(x.rows))throw Error([x.code,x.error].find(function(value){return typeof value==="string"&&/^[A-Z][A-Z0-9_]{0,99}$/.test(value);})||"SWAP_CANONICAL_GRID_UNAVAILABLE");return x;})})
 .then(function(result){
  if(seq!==enrichmentSeq||currentView!=="open")return;
  var by=new Map(result.rows.map(function(x){return [String(x.auditId),x];}));
  all.forEach(function(row){
   var canonical=by.get(String(row.auditId||""));if(!canonical)return;
   var blocks=canonical.plannedBlocks;
   if(!Array.isArray(blocks)||!blocks.length||blocks.some(function(b){return !b.date||!b.start||!b.end;}))throw Error("SWAP_CANONICAL_GRID_INVALID_BLOCKS");
   var prior=row.planningJson;
   var original=typeof prior==="string"?JSON.parse(prior||"{}"):Object.assign({},prior||{});
   original.blocks=blocks.map(function(b){return Object.assign({},b);});
   row.planningJson=JSON.stringify(original);
   row.datePlanned=blocks[0].date;
   row.swap20CanonicalRevision=canonical.revision;
  });
  filter();
  var st=document.getElementById("status");if(st&&st.textContent.startsWith(all.length+" open audits ·"))st.textContent=all.length+" open audits";
 }).catch(function(e){console.warn("[SWAP_CANONICAL_GRID_READ]",e);var st=document.getElementById("status");if(st&&seq===enrichmentSeq){var message=String(e.message||"UNKNOWN"),isolated=message==="AMS_EXT_PREVIEW_READ_ONLY",disabled=message==="SWAP_DIRECT_GRID_DISABLED"||isolated;if(isolated){swap20IsolatedPreviewBlocked20=true;updateSelectionUi();}st.className=disabled?"":"err";st.textContent=all.length+" open audits · "+(isolated?"Isolated DEV preview: SWAP disabled; original planning dates displayed":disabled?"Firestore SWAP overlay inactive; Sheets dates displayed":"Firestore SWAP date overlay unavailable: "+message);}});
}
function loadOpenEnrichment(seq){if(String(actorRole).toLowerCase()==="auditor")return Promise.resolve();var ids=all.map(function(r){return r.auditId}).filter(Boolean),sx=window.scrollX,sy=window.scrollY;if(!ids.length)return Promise.resolve();var started=performance.now();return fetch('/api/v1/manager/open-enrichment',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({auditIds:ids})}).then(function(r){return r.json().then(function(x){if(!r.ok||x.success===false)throw new Error(x.error||x.message||'Open audit enrichment failed');return x})}).then(function(x){if(seq!==enrichmentSeq||currentView!=="open")return;var by={};(x.rows||[]).forEach(function(r){if(r&&r.auditId)by[r.auditId]=r});all.forEach(function(r,i){if(by[r.auditId]){var p=Object.assign({},by[r.auditId]);delete p.locationsToPlan;delete p.locs;delete p.locations;delete p.locationCount;delete p.gps;delete p.gpsData;delete p.coordinates;all[i]=Object.assign({},r,p)}});filter();window.scrollTo(sx,sy);var ms=Math.round(performance.now()-started);document.getElementById("status").textContent=all.length+" open audits · decision-ready "+ms+" ms enrichment"}).catch(function(e){if(seq!==enrichmentSeq)return;console.warn('[OPEN_AUDITS_ENRICHMENT]',e);document.getElementById("status").textContent=all.length+" open audits · base loaded; enrichment unavailable"})}
function loadOpen(){
 if(currentView!=="open")selectionClear();
 currentView="open";lastPassiveRefreshAt=Date.now();var seq=++enrichmentSeq;
 return fetch("/api/v1/manager/open",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(x){
  if(seq!==enrichmentSeq||currentView!=="open")return;
  if(!x.success)throw new Error([x.error,x.detail].filter(Boolean).join(": ")||x.message||"Read failed");
  const role=String(x.actorRole||actorRole).toLowerCase();
  all=x.rows.slice();openCounts=Object.assign({total:all.length,pendingPlanning:0,pendingApproval:0,approved:0,accepted:0},x.counts||{});
  var identity=document.getElementById("identity"),displayName=String(x.actorDisplayName||"").trim();
  if(identity&&displayName)identity.textContent=displayName+" · "+actorRole;
  document.getElementById("status").className="";document.getElementById("status").textContent=all.length+" open audits · "+x.serverMs+" ms base";
  renderCards();setTabs();filter();focusEmailAudit20();loadCertificateFollowupSummary20(seq);
  if((devPlanningPortal20||productionFirestoreOnly20)&&role==='manager')fetch(readjustTimePath20,{cache:'no-store'}).then(async response=>{
   const data=response.ok?await response.json():null;
   if(seq===enrichmentSeq&&currentView==='open'&&readjustTimeToday20!==(data?.today||'')){
    readjustTimeToday20=data?.today||'';filter();
   }
  }).catch(()=>{});
  const enrichment=role==='manager'?loadOpenEnrichment(seq):Promise.resolve();
  return x.swapDateOverlayAvailable===true
   ?enrichment.then(function(){return loadSwap20CanonicalGridDates(seq,role)})
   :enrichment;
 }).catch(fail);
}
function loadCompleted(){if(currentView!=="completed")selectionClear();currentView="completed";++enrichmentSeq;return fetch("/api/v1/manager/archived",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(a){if(a.success===false)throw new Error(a.error||a.message||"Read failed");all=(a.rows||[]).slice();var pendingCertificates=all.filter(function(row){return row.certificateFollowup?.state==='PENDING'});paintCertificateAlert20(certificateFollowupFilter20,pendingCertificates.length,pendingCertificates.filter(function(row){return row.certificateFollowup.overdue}).length);document.getElementById("status").className="";document.getElementById("status").textContent=all.length+" completed audits · "+a.serverMs+" ms server";document.getElementById("cards").innerHTML="";setTabs();filter()}).catch(fail)}
function fail(e){var z=document.getElementById("status");z.className="err";z.textContent=e.message}
function applyActorUi(){var isAud=String(actorRole).toLowerCase()==="auditor",title=document.getElementById("portalTitle"),batch=document.getElementById("selectionBatch"),concept=document.getElementById("selectionConcept");document.body.classList.toggle("actor-auditor",isAud);document.body.classList.toggle("actor-manager",!isAud);if(title)title.textContent=isAud?"Auditor · Audit Grid 2.0":"Manager · Audit Grid 2.0";if(batch)batch.style.display=isAud?"none":batch.style.display;if(concept)concept.style.display=isAud?"none":concept.style.display;var availability=document.getElementById("availabilityManager20");if(availability)availability.href=isAud?"/my-availability-20":"/availability-manager-20";}
var passiveRefreshBusy=false,lastPassiveRefreshAt=Date.now();
function passiveRefreshOpen(){
  if(currentView!=="open"||passiveRefreshBusy||document.visibilityState==="hidden"||document.getElementById("auditGridWorkspace20").hidden)return Promise.resolve();
  var now=Date.now();if(now-lastPassiveRefreshAt<30000)return Promise.resolve();
  passiveRefreshBusy=true;lastPassiveRefreshAt=now;
  var sx=window.scrollX,sy=window.scrollY,q=document.getElementById("q").value;
  return loadOpen().then(function(){
    document.getElementById("q").value=q;filter();window.scrollTo(sx,sy);
  }).finally(function(){passiveRefreshBusy=false});
}
window.addEventListener("focus",function(){passiveRefreshOpen()});
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")passiveRefreshOpen()});
document.getElementById("selectionAcceptAuditor").onclick=acceptSelectedAudits20;
document.getElementById("clearColumnFilters").addEventListener("click",function(){grid4State[currentView]={filters:{},sorts:[]};filter()});document.getElementById("q").addEventListener("input",filter);document.getElementById("reset").onclick=function(){document.getElementById("q").value="";grid4State[currentView]={filters:{},sorts:[]};filter()};document.getElementById("openView").onclick=loadOpen;document.getElementById("completedView").onclick=loadCompleted;
document.getElementById("selectionSwap20").onclick=async function(){
  if(String(actorRole).toLowerCase()!=="manager"||currentView!=="open")return;
  var selected=selectionRows();
  if(selected.length!==2||gridSelected.size!==2||selected.some(function(r){return String(r.statusKey||"").toUpperCase()!=="ACCEPTED"})){
    document.getElementById("status").textContent="Select exactly two accepted audits to propose a date exchange.";return;
  }
  var canPreview=productionFirestoreOnly20||swap20CanonicalGasMode||
   (swap20EligibleAuditIds!==null&&selected.every(function(row){return swap20EligibleAuditIds.has(String(row.auditId))}));
  if(!canPreview){
    document.getElementById("status").textContent="Selected audit is not in the canonical Firestore SWAP dataset.";return;
  }
  var pair={auditA:String(selected[0].auditId),auditB:String(selected[1].auditId)};
  var panel=document.getElementById("swap20PreviewDialog");
  if(!panel){
    panel=document.createElement("dialog");panel.id="swap20PreviewDialog";
    panel.setAttribute("aria-labelledby","swap20DialogTitle");
    panel.style.cssText="width:min(720px,96vw);max-height:90vh;overflow:auto;border:1px solid #cbd5e1;border-radius:10px;padding:22px;color:#172033";
    panel.innerHTML='<h2 id="swap20DialogTitle">Preview audit date exchange</h2>'+
      '<p id="swap20Explanation">Checking the planned audit dates...</p>'+
      '<div id="swap20PreviewContent"></div>'+
      '<div id="swap20ReasonForm" hidden style="margin:14px 0">'+
      '<label for="swap20InternalReason" style="display:block">Internal reason for date change *</label>'+
      '<textarea id="swap20InternalReason" rows="2" maxlength="500" style="width:100%;margin:5px 0 12px"></textarea>'+
      '<label for="swap20EcasComment" style="display:block">Explanation for audit participants *</label>'+
      '<textarea id="swap20EcasComment" rows="2" maxlength="1000" style="width:100%;margin:5px 0 12px"></textarea></div>'+
      '<p id="swap20Feedback" role="status" aria-live="polite"></p>'+
      '<div style="display:flex;flex-wrap:wrap;gap:8px">'+
      '<button type="button" id="swap20CreateProposal" hidden>Submit date change request</button>'+
      '<button type="button" id="swap20RefreshStatus" hidden style="display:none">Refresh request status</button>'+
      '<button type="button" id="swap20Apply" hidden>Apply date exchange</button>'+
      '<button type="button" id="swap20Withdraw" hidden>Withdraw request</button>'+
      '<button type="button" id="swap20Close">Close</button></div>';
    document.body.appendChild(panel);
    panel.querySelector("#swap20Close").onclick=function(){panel.close()};
  }
  var content=panel.querySelector("#swap20PreviewContent"),explain=panel.querySelector("#swap20Explanation");
  var form=panel.querySelector("#swap20ReasonForm"),feedback=panel.querySelector("#swap20Feedback");
  var create=panel.querySelector("#swap20CreateProposal"),refresh=panel.querySelector("#swap20RefreshStatus"),apply=panel.querySelector("#swap20Apply"),withdraw=panel.querySelector("#swap20Withdraw");
  var internal=panel.querySelector("#swap20InternalReason"),ecas=panel.querySelector("#swap20EcasComment");
  var requestId="SWAP20_"+(window.crypto&&window.crypto.randomUUID?window.crypto.randomUUID().replace(/-/g,""):String(Date.now())+"_"+Math.random().toString(36).slice(2));
  var submitted=false,busy=false,preview=null;
  content.replaceChildren();explain.textContent="Checking the planned audit dates...";
  feedback.textContent="";form.hidden=true;create.hidden=true;refresh.hidden=true;apply.hidden=true;withdraw.hidden=true;
  internal.value="";ecas.value="";internal.disabled=false;ecas.disabled=false;create.disabled=false;refresh.disabled=false;apply.disabled=false;withdraw.disabled=false;
  async function swapRequest(operation,body){
    var response=await fetch("/api/v1/manager/swap20/"+operation,{
      method:"POST",credentials:"same-origin",
      headers:{"content-type":"application/json"},body:JSON.stringify(body)
    });
    var data=await response.json().catch(function(){return {ok:false,error:"INVALID_SWAP_API_RESPONSE"}});
    if(!response.ok||data.ok!==true)throw Error(swap20Message(data,selected,operation,response.status));
    return data;
  }
  function showSchedules(data){
    if(!data.beforeA||!data.beforeB)return;
    var labels=new Map(selected.map(function(row){return [String(row.auditId),String(row.company||row.auditId)]}));
    var selectedById=new Map(selected.map(function(row){return [String(row.auditId),row]}));
    var table=document.createElement("table");
    table.style.cssText="width:100%;margin:12px 0;text-align:left";
    var heading=table.createTHead().insertRow();
    ["Audit","Before","After"].forEach(function(label){
      var th=document.createElement("th");th.scope="col";th.textContent=label;heading.append(th);
    });
    var body=table.createTBody();
    [[data.beforeA,data.afterA],[data.beforeB,data.afterB]].forEach(function(entry){
      var before=entry[0], row=body.insertRow(), audit=document.createElement("th");
      audit.scope="row";audit.style.verticalAlign="top";audit.textContent=labels.get(before.auditId)||before.auditId;
      var selectedRow=selectedById.get(before.auditId);
      var auditor=selectedRow?.assignedToDisplayName||selectedRow?.auditorDisplayName||selectedRow?.auditorName||selectedRow?.assignedTo;
      if(auditor){
        var name=document.createElement("div");name.style.fontWeight="normal";name.textContent=auditor;audit.append(name);
      }
      row.append(audit);
      [before.blocks,entry[1]].forEach(function(blocks){
        var cell=row.insertCell();
        cell.style.verticalAlign="top";
        (blocks||[]).forEach(function(block){
          var time=document.createElement("div");time.style.whiteSpace="nowrap";
          time.textContent=block.date+" "+block.start+"–"+block.end;
          cell.append(time);
        });
      });
    });
    content.append(table);
    if(!data.conflicts?.length)return;
    var title=document.createElement("h3"),list=document.createElement("ul");
    title.textContent="Booking conflicts";
    data.conflicts.forEach(function(conflict){
      var item=document.createElement("li");
      item.textContent=(labels.get(conflict.targetAuditId)||conflict.targetAuditId)+" overlaps with "+
        (conflict.company||conflict.auditId)+" on "+conflict.date+" from "+conflict.start+" to "+conflict.end+".";
      list.append(item);
    });
    content.append(title,list);
  }
  function showStatus(data){
    var status=String(data.status||"unknown"),applied=status==="APPLIED"||data.committed===true;
    var labels={AWAITING_ACKNOWLEDGEMENT:"Awaiting auditor confirmation",ESCALATED:"Auditor confirmation overdue",CONFIRMED:"Confirmed by auditor; ready for manager review",DECLINED:"Declined by auditor",WITHDRAWN:"Withdrawn",APPLIED:"Date exchange completed"};
    var canApply=!applied&&status==="CONFIRMED";
    apply.hidden=!canApply;
    if(applied){refresh.hidden=true;withdraw.hidden=true;apply.hidden=true;}
    var count=data.requiredCount!=null?" ("+String(data.acknowledgedCount||0)+" of "+String(data.requiredCount)+" auditors confirmed).":".";
    feedback.textContent=applied?"The date exchange has been applied. "+(data.notificationQueued?"Participant notification has been queued.":"Participant notification is pending."):
      "Date change request received. "+(labels[status]||"Check the request status")+count+" The audit dates have not been changed.";
  }
  if(typeof panel.showModal==="function"){if(!panel.open)panel.showModal();}else panel.setAttribute("open","");
  try{
    var prefetchKey=[pair.auditA,pair.auditB].join("|");
    preview=swap20PreviewPrefetch.key===prefetchKey&&Date.now()-swap20PreviewPrefetch.at<60000?await swap20PreviewPrefetch.promise.catch(function(){return swapRequest("preview",pair);}):await swapRequest("preview",pair);
    showSchedules(preview);
    if(!preview.eligible){explain.textContent=swap20Message(preview.conflicts?.length?{reason:preview.reason}:preview,selected,"preview");return;}
    explain.textContent=preview.requiresAcknowledgement?
      "The proposed audit dates will change. The assigned auditor(s) must confirm before the change is applied.":
      "Only the audit times will change; auditor confirmation is not required.";
    form.hidden=false;create.hidden=false;
    feedback.textContent="This is a preview. Submitting a request does not change the audit planning or notify audit participants.";
  }catch(error){
    explain.textContent="The audit date exchange cannot be previewed.";
    feedback.textContent=String(error.message||error);
    return;
  }
  create.onclick=async function(){
    if(busy||submitted)return;
    if(!String(internal.value||"").trim()||!String(ecas.value||"").trim()){
      feedback.textContent="Enter both an internal reason and an explanation for audit participants.";return;
    }
    busy=true;create.disabled=true;feedback.textContent="Submitting date change request...";
    try{
      var saved=await swapRequest("propose",Object.assign({},pair,{
        operationId:requestId,internalReason:internal.value,ecasComment:ecas.value
      }));
      submitted=true;internal.disabled=true;ecas.disabled=true;create.hidden=true;
      refresh.hidden=false;withdraw.hidden=false;
      showStatus(saved);
    }catch(error){
      var original=String(error&&error.message||error||"SWAP_PROPOSE_FAILED");
      feedback.textContent="Proposal not confirmed: "+original+". Checking whether this request was already saved...";
      try{
        var persisted=await swapRequest("status",{operationId:requestId});
        if(persisted&&persisted.ok===true){
          submitted=true;internal.disabled=true;ecas.disabled=true;create.hidden=true;
          refresh.hidden=false;withdraw.hidden=false;showStatus(persisted);
        }else{feedback.textContent="Proposal failed: "+original;create.disabled=false;}
      }catch(checkError){
        feedback.textContent="Proposal failed: "+original+". Persistence not confirmed ("+String(checkError&&checkError.message||checkError)+"). Do not resubmit until verified.";
        create.disabled=true;
      }
    }
    finally{busy=false;}
  };
  refresh.onclick=async function(){
    if(busy||!submitted)return;
    busy=true;refresh.disabled=true;
    try{showStatus(await swapRequest("status",{operationId:requestId}));}
    catch(error){feedback.textContent=String(error.message||error);}
    finally{busy=false;refresh.disabled=false;}
  };
  apply.onclick=async function(){
    if(busy||!submitted||apply.hidden)return;
    busy=true;apply.disabled=true;feedback.textContent="Verifying and committing the paired SWAP...";
    try{
      var outcome=await swapRequest("commit",{operationId:requestId});
      if(outcome.committed!==true)throw Error(swap20Message({code:"SWAP_COMMIT_NOT_CONFIRMED"},selected,"commit"));
      showStatus(outcome);
      selectionClear();
      await loadOpen();
      setTimeout(function(){try{panel.close()}catch(_){}},1800);
    }catch(error){feedback.textContent="SWAP not confirmed: "+String(error.message||error);}
    finally{busy=false;apply.disabled=true;}
  };
  withdraw.onclick=async function(){
    if(busy||!submitted||!window.confirm("Withdraw this audit date change request? Ready audits will remain unchanged."))return;
    busy=true;withdraw.disabled=true;
    try{
      var result=await swapRequest("withdraw",{operationId:requestId});
      feedback.textContent="Date change request withdrawn. The audit dates have not been changed.";
      refresh.hidden=true;withdraw.hidden=true;apply.hidden=true;
      setTimeout(function(){try{panel.close()}catch(_){}},1800);
    }catch(error){feedback.textContent=String(error.message||error);withdraw.disabled=false;}
    finally{busy=false;}
  };
};
// Auditor-only SWAP acknowledgement inbox. Never relies on browser-provided UID.
// Role-scoped SWAP attention is outstanding work, never a browser-only unread counter.
// The role's pending SWAP list starts loading during portal login,
 // concurrently with grid data. Opening the dialog shares the in-flight request.
var swap20ListCache={manager:null,auditor:null};
var swap20ListPending={manager:null,auditor:null};
var swap20ListGeneration={manager:0,auditor:0};
function swap20InvalidateBrowserLists(){
  ["manager","auditor"].forEach(function(role){
    swap20ListGeneration[role]++;
    swap20ListCache[role]=null;
    swap20ListPending[role]=null;
  });
}
async function swap20GridRequest(role,operation,body){
  if(operation==="list"){
    var cached=swap20ListCache[role];
    if(cached&&Date.now()-cached.at<12000)return cached.data;
    if(swap20ListPending[role])return swap20ListPending[role];
    var generation=swap20ListGeneration[role];
    var inflight=swap20GridFetch(role,operation,body).then(function(data){
      if(swap20ListGeneration[role]===generation)swap20ListCache[role]={at:Date.now(),data:data};
      return data;
    }).finally(function(){
      if(swap20ListPending[role]===inflight)swap20ListPending[role]=null;
    });
    swap20ListPending[role]=inflight;return inflight;
  }
  var mutation=["propose","withdraw","commit","respond"].includes(operation);
  if(mutation)swap20InvalidateBrowserLists();
  try{
    return await swap20GridFetch(role,operation,body);
  }finally{
    if(mutation)swap20InvalidateBrowserLists();
  }
}
async function swap20GridFetch(role,operation,body){
  var started=performance.now();
  var endpoint="/api/v1/"+role+"/swap20/"+operation;
  var attempts=operation==="list"?2:1;
  for(var attempt=0;attempt<attempts;attempt++){
    var response;
    try{
      response=await fetch(endpoint,{
        method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
        body:JSON.stringify(body||{})});
    }catch(error){
      console.warn("[SWAP20_CLIENT_TRANSPORT]",JSON.stringify({role:role,operation:operation,attempt:attempt+1,code:String(error&&error.name||"NETWORK_ERROR")}));
      if(attempt+1<attempts)continue;
      throw Error(swap20Message(null,[],operation));
    }
    var raw=await response.text();
    var data;
    try{data=JSON.parse(raw);}catch(error){
      var kind=/^\\s*</.test(raw)?"HTML":raw.trim()?"NON_JSON":"EMPTY";
      console.warn("[SWAP20_CLIENT_RESPONSE]",JSON.stringify({role:role,operation:operation,httpStatus:response.status,contentType:response.headers.get("content-type")||"",kind:kind,attempt:attempt+1}));
      if(attempt+1<attempts&&[502,503,504].includes(response.status))continue;
      throw Error(swap20Message(null,[],operation,response.status));
    }
    console.info("[SWAP20_CLIENT_PERF]",JSON.stringify({role:role,operation:operation,ms:Math.round(performance.now()-started),httpStatus:response.status,ok:response.ok&&data.ok===true,attempts:attempt+1}));
    if(!response.ok||data.ok!==true){
      if(attempt+1<attempts&&[502,503,504].includes(response.status))continue;
      throw Error(swap20Message(data,[],operation,response.status));
    }
    return data;
  }
  throw Error("AMS could not load date change requests. Refresh the list and try again.");
}
// Manager grid SWAP attention is derived from the role-authorized canonical inbox.
var swap20ManagerGridCases=new Map();
var swap20PairDisplayNumbers=new Map();
function swap20PairKey(p){
 var a=String(p.auditA||'').trim(),b=String(p.auditB||'').trim();
 return a&&b&&a!==b?[a,b].sort().join('|'):'';
}
function swap20AssignPairNumbers(items){
 var keys=[...new Set((Array.isArray(items)?items:[]).map(swap20PairKey).filter(Boolean))].sort();
 keys.forEach(function(k){if(!swap20PairDisplayNumbers.has(k))swap20PairDisplayNumbers.set(k,swap20PairDisplayNumbers.size+1)});
}
function swap20PaintManagerGridAlerts(){
  document.querySelectorAll('#rows tr[data-audit-id]').forEach(function(tr){
    var id=String(tr.getAttribute('data-audit-id')||'');
    var existing=tr.querySelector('.swap20-grid-alert');
    if(existing)existing.remove();
    var cases=swap20ManagerGridCases.get(id)||[];
    if(!cases.length)return;
    var target=tr.querySelector('td.alerts-cell, td.alert-cell')||tr.querySelector('td.company-cell')||tr.querySelector('td');
    if(!target)return;
    var alert=document.createElement('button');
    alert.type='button';alert.className='swap20-grid-alert';
    var seenPairs=new Set();
    var pairs=cases.filter(function(p){var key=swap20PairKey(p);if(!key||seenPairs.has(key))return false;seenPairs.add(key);return true});
    function pairNo(p){return p.pairNo||swap20PairDisplayNumbers.get(swap20PairKey(p))}
    pairs.sort(function(a,b){return Number(pairNo(b))-Number(pairNo(a))});
    pairs=pairs.slice(0,1);
    var allApplied=pairs.every(function(p){return String(p.status||'').toUpperCase()==='APPLIED'});
    alert.textContent=pairs.map(function(p){return '⇄ '+pairNo(p)}).join(', ');
    alert.title=pairs.map(function(p){
      var first=all.find(function(r){return String(r.auditId)===String(p.auditA)})||{};
      var second=all.find(function(r){return String(r.auditId)===String(p.auditB)})||{};
      return '⇄ '+pairNo(p)+' · '+String(first.company||'Company not in current grid')+' ↔ '+String(second.company||'Company not in current grid')+' · '+String(p.status||'');
    }).join('; ');
    alert.setAttribute('aria-label','Open SWAP case for this audit');
    alert.style.cssText='margin-left:6px;white-space:nowrap;display:inline-block;padding:2px 6px;    border:1px solid '+(allApplied?'#94a3b8':'#b91c1c')+';border-radius:5px;background:'+(allApplied?'#f1f5f9':'#fee2e2')+';color:'+(allApplied?'#475569':'#991b1b')+';font-size:11px;font-weight:700;cursor:pointer';
        alert.onclick=function(){document.getElementById(String(actorRole).toLowerCase()==='manager'?'managerSwapInbox20':'auditorSwapInbox20')?.click()};
    target.appendChild(alert);
  });
}
function swap20SetManagerGridCases(items,markers){
  var next=new Map();
  if(Array.isArray(markers)){
    markers.forEach(function(p){
      [p.auditA,p.auditB].forEach(function(id){
        id=String(id||'').trim();if(!id)return;
        if(!next.has(id))next.set(id,[]);
        next.get(id).push(p);
      });
    });
    swap20ManagerGridCases=next;
    swap20PaintManagerGridAlerts();
    return;
  }
  (Array.isArray(items)?items:[]).forEach(function(p){
    if(!['AWAITING_ACKNOWLEDGEMENT','ESCALATED','CONFIRMED','DECLINED'].includes(String(p.status||'').toUpperCase()))return;
    [p.auditA,p.auditB].forEach(function(id){
      id=String(id||'').trim();if(!id)return;
      if(!next.has(id))next.set(id,[]);
      next.get(id).push(p);
    });
  });
  swap20AssignPairNumbers((Array.isArray(items)?items:[]).filter(function(p){return ['AWAITING_ACKNOWLEDGEMENT','ESCALATED','CONFIRMED','DECLINED'].includes(String(p.status||'').toUpperCase())}));
  swap20ManagerGridCases=next;
  swap20PaintManagerGridAlerts();
}
function swap20BadgeUpdate(role,count){
  var badge=document.getElementById(role==="manager"?"managerSwapBadge20":"auditorSwapBadge20");
  if(!badge)return;
  count=Number(count)||0;badge.hidden=count<=0;badge.textContent=count>99?"99+":String(count);
  badge.style.cssText="display:"+(count>0?"inline-flex":"none")+";align-items:center;justify-content:center;margin-left:4px;min-width:19px;height:19px;border-radius:12px;padding:0 5px;background:#dc2626;color:#fff;font-weight:700;font-size:11px";
}
var swap20CommitAttempted20=new Set();
var swap20CommitConfirmed20=new Set();
var swap20AttentionPending=null;
async function swap20RefreshAttention(){
  if(!devPlanningPortal20||swap20AttentionPending)return swap20AttentionPending;
  var pending=swap20RefreshAttentionOnce();
  swap20AttentionPending=pending;
  try{return await pending;}finally{if(swap20AttentionPending===pending)swap20AttentionPending=null;}
}
async function swap20RefreshAttentionOnce(){
  var role=String(actorRole).toLowerCase();
  if(!["manager","auditor"].includes(role))return;
  try{
    // Badge polling must not reuse the inbox's local 12-second snapshot.
    var result=await swap20GridFetch(role,"list",{});
    var items=Array.isArray(result.items)?result.items:[];
    if(role==="manager"||Array.isArray(result.pairMarkers))swap20SetManagerGridCases(items,result.pairMarkers);
    var count=role==="manager"?items.filter(function(p){return ["AWAITING_ACKNOWLEDGEMENT","ESCALATED","CONFIRMED","DECLINED"].includes(p.status);}).length:
      items.filter(function(p){return !p.acknowledged;}).length;
    // The server's total may include records beyond the paginated inbox.
    swap20BadgeUpdate(role,Math.max(count,Number(result.attentionCount)||0));
  }catch(error){console.warn("[SWAP20_ATTENTION_UNAVAILABLE]",String(error.message||error));}
}
document.getElementById("managerSwapInbox20").onclick=async function(){
  if(!devPlanningPortal20){
    document.getElementById('status').textContent='Audit date change requests are currently unavailable in production.';
    return;
  }
  if(String(actorRole).toLowerCase()!=="manager")return;
  var panel=document.getElementById("managerSwap20InboxDialog");
  if(!panel){
    panel=document.createElement("dialog");panel.id="managerSwap20InboxDialog";
    panel.setAttribute("aria-labelledby","managerSwap20InboxTitle");
    panel.style.cssText="width:min(790px,96vw);max-height:90vh;overflow:auto;border:1px solid #cbd5e1;border-radius:10px;padding:20px";
    panel.innerHTML='<h2 id="managerSwap20InboxTitle">Audit date change requests</h2>'+
      '<p id="managerSwap20Status" role="status" aria-live="polite"></p><div id="managerSwap20Items"></div>'+
      '<div style="display:flex;gap:8px;margin-top:12px"><button type="button" id="managerSwap20Reload">Refresh</button>'+
      '<button type="button" id="managerSwap20Close">Close</button></div>';
    document.body.appendChild(panel);
    panel.querySelector("#managerSwap20Close").onclick=function(){panel.close()};
  }
  var status=panel.querySelector("#managerSwap20Status"),items=panel.querySelector("#managerSwap20Items");
  function blocks(v){return (Array.isArray(v)?v:[]).map(function(b){return String(b.date||"")+" "+String(b.start||"")+"–"+String(b.end||"")}).join("; ");}
  async function reload(){
    status.textContent="Loading audit date change requests...";items.replaceChildren();
    try{
      var result=await swap20GridRequest("manager","list",{});
      var proposals=(Array.isArray(result.items)?result.items:[]).filter(function(p){return !swap20CommitConfirmed20.has(String(p.operationId||''))});
      swap20SetManagerGridCases(proposals,result.pairMarkers);
      swap20BadgeUpdate("manager",result.attentionCount||0);
      var managerActions=proposals.filter(function(p){return p.status==="CONFIRMED"&&p.commitEnabled!==false;}).length;
      status.textContent=proposals.length+" open date change request(s); "+managerActions+" ready for manager action.";
      proposals.forEach(function(p){
        var card=document.createElement("section");card.style.cssText="border:1px solid #cbd5e1;border-radius:9px;margin:10px 0;padding:12px";
        function info(title,value){
          var line=document.createElement("p");line.style.margin="6px 0";
          var bold=document.createElement("strong");bold.textContent=title+" ";
          line.append(bold,document.createTextNode(String(value||"")));card.appendChild(line);
        }
        info("Status:",({AWAITING_ACKNOWLEDGEMENT:"Awaiting auditor confirmation",ESCALATED:"Auditor confirmation overdue",CONFIRMED:"Confirmed by auditor; awaiting manager action",DECLINED:"Declined by auditor",APPLIED:"Applied",WITHDRAWN:"Withdrawn"})[p.status]||"Status unavailable");
        var aRow=all.find(function(r){return r.auditId===p.auditA});info("Audit A:",String(aRow?.company||"Audit")+" → "+blocks(p.blocksA));if(aRow)info("Assigned auditor:",aRow.assignedToDisplayName||aRow.auditorName||aRow.assignedTo||"Not assigned");
        var bRow=all.find(function(r){return r.auditId===p.auditB});info("Audit B:",String(bRow?.company||"Audit")+" → "+blocks(p.blocksB));if(bRow)info("Assigned auditor:",bRow.assignedToDisplayName||bRow.auditorName||bRow.assignedTo||"Not assigned");
        info("Operation ID:",p.operationId);info("Auditor confirmations:",String(p.acknowledgedCount||0)+" / "+String(p.requiredCount||0));
        info("Internal reason:",p.internalReason);info("Reason for ECAS:",p.ecasComment);
        if(p.status==="CONFIRMED"){
          var inspect=document.createElement("button");inspect.type="button";inspect.textContent="Inspect journal (read-only)";inspect.style.marginLeft="8px";inspect.onclick=async function(){inspect.disabled=true;try{var v=await swap20GridRequest("manager","status",{operationId:p.operationId});status.textContent="Canonical: "+String(v.status||"UNKNOWN")+" | Journal: "+String(v.journalStage||"UNAVAILABLE (GAS bridge not updated)")+" | Sequence: "+String(v.journalSequence??"unavailable")+" | Manual review: "+String(v.journalRequiresManualReview==null?"unknown":v.journalRequiresManualReview===true)+" | Commit enabled: "+String(v.commitEnabled===true);}catch(e){status.textContent="Journal inspection failed: "+String(e&&e.message||e).slice(0,120);}finally{inspect.disabled=false;}};
          var apply=document.createElement("button");apply.type="button";apply.textContent="Apply date exchange";
          apply.style.marginLeft="8px";
          if(swap20CommitAttempted20.has(String(p.operationId))){apply.disabled=true;apply.title="Previous commit outcome uncertain. Inspect canonical journal; do not retry in this session.";}

          apply.onclick=async function(){
            apply.disabled=true;
            if(swap20CommitAttempted20.has(String(p.operationId))){status.textContent="A commit was already attempted in this session. Inspect the canonical journal before any further action.";return;}
            try{
              var precheck=await swap20GridRequest("manager","status",{operationId:p.operationId});
              if(precheck.status!=="CONFIRMED"||precheck.journalRequiresManualReview!==false||String(precheck.journalStage||"")!=="NOT_STARTED"||precheck.commitEnabled!==true){
                status.textContent="Date exchange blocked: canonical "+String(precheck.status||"UNKNOWN")+", journal "+String(precheck.journalStage||"UNKNOWN")+", manual review "+String(precheck.journalRequiresManualReview)+". Do not retry.";
                return;
              }
            }catch(precheckError){status.textContent="Date exchange blocked: read-only journal verification failed ("+String(precheckError&&precheckError.message||precheckError).slice(0,100)+").";return;}
            finally{apply.disabled=false;}
            swap20CommitAttempted20.add(String(p.operationId));
            apply.disabled=true;status.textContent="Applying confirmed audit date exchange...";
            var committed=false,commitProblem="",commitPerformance=null;
            try{
              var outcome=await swap20GridRequest("manager","commit",{operationId:p.operationId});
              if(outcome.committed!==true)throw Error("SWAP_COMMIT_NOT_CONFIRMED");
              committed=true;
              if(outcome.performanceMs&&Number.isFinite(outcome.performanceMs.total))commitPerformance=outcome.performanceMs;
            }catch(e){
              commitProblem=String(e&&e.message||e||"SWAP_REQUEST_FAILED").slice(0,120);
              console.error("[SWAP20_MANAGER_COMMIT_UNCERTAIN]",{operationId:p.operationId,code:commitProblem});
              // Read-only recovery: a successful write must never be retried on a transport error.
              try{
                var verified=await swap20GridRequest("manager","status",{operationId:p.operationId});
                if(verified.status==="APPLIED"||verified.committed===true)committed=true;
                if(!committed&&String(verified.journalStage||"").toUpperCase()==="COMMITTED"){
                  status.textContent="SWAP journal is COMMITTED, but the request status has not caught up. Check the two audit dates; do not retry.";
                }else if(!committed){
                  status.textContent="SWAP outcome not confirmed ("+commitProblem+"). Canonical request: "+String(verified.status||"UNKNOWN")+", journal: "+String(verified.journalStage||"UNKNOWN")+". Do not retry until reconciled.";
                }
              }catch(verifyError){
                status.textContent="SWAP outcome uncertain ("+commitProblem+"). Read-only verification failed: "+String(verifyError&&verifyError.message||verifyError).slice(0,80)+". Do not retry.";
              }
            }
            if(committed){
              swap20CommitConfirmed20.add(String(p.operationId));
              status.textContent="Date exchange committed. Refreshing the overview…";
              selectionClear();
              // A failed view refresh is not a failed SWAP; never resend the commit.
              var refreshProblems=[];
              try{if(await reload()!==true)refreshProblems.push('request list');}catch(refreshError){refreshProblems.push("request list");console.warn("[SWAP20_POST_COMMIT_LIST_REFRESH]",String(refreshError&&refreshError.message||refreshError))}
              try{await loadOpen();}catch(gridError){refreshProblems.push("audit grid");console.warn("[SWAP20_POST_COMMIT_GRID_REFRESH]",String(gridError&&gridError.message||gridError))}
              status.textContent=refreshProblems.length
                ?"Date exchange committed. Refresh unavailable ("+refreshProblems.join(", ")+"); reload the overview. Do not repeat the exchange."
                :"Date exchange committed. The audit grid has been refreshed.";
              if(!refreshProblems.length)setTimeout(function(){try{panel.close()}catch(_){}},1800);
              if(commitPerformance){
                var metrics=["total","availabilityWrite","canonicalWrite","verification"].map(function(k){return k+"="+String(commitPerformance[k]??"?")+"ms";});
                var swapLiveStatus=document.getElementById("status");
                if(swapLiveStatus)swapLiveStatus.textContent="SWAP DEV timings: "+metrics.join(", ")+ ".";
              }
              swap20RefreshAttention().catch(function(){});
            }
            apply.disabled=true;apply.title="Commit attempted. Check the canonical status before any further action.";
          };
          card.appendChild(apply);
        }
        if(["AWAITING_ACKNOWLEDGEMENT","ESCALATED","CONFIRMED"].includes(p.status)){
          var withdraw=document.createElement("button");withdraw.type="button";withdraw.textContent="Withdraw";
          withdraw.style.marginLeft="8px";
          withdraw.onclick=async function(){
            if(!window.confirm("Withdraw this audit date change request?"))return;
            withdraw.disabled=true;
            try{await swap20GridRequest("manager","withdraw",{operationId:p.operationId});await reload();}
            catch(e){var failure=String(e&&e.message||e);status.textContent="Withdraw response uncertain ("+failure+"). Checking canonical request; do not retry.";try{var check=await swap20GridRequest("manager","status",{operationId:p.operationId});if(check.status==="WITHDRAWN"){status.textContent="Withdrawal confirmed in canonical request. Refreshing list.";await reload();}else{status.textContent="Withdraw not confirmed. Canonical status: "+String(check.status||"UNKNOWN")+". Do not retry until checked.";}}catch(checkError){status.textContent="Withdraw outcome unknown; read-only verification failed ("+String(checkError&&checkError.message||checkError)+"). Do not retry.";}}
          };
          card.appendChild(withdraw);
        }
        items.appendChild(card);
      });
    return true;
    }catch(error){status.textContent=String(error.message||error);return false;}
  }
  panel.querySelector("#managerSwap20Reload").onclick=function(){swap20InvalidateBrowserLists();reload();};
  if(typeof panel.showModal==="function"){if(!panel.open)panel.showModal();}else panel.setAttribute("open","");
  await reload();
};
document.getElementById("auditorSwapInbox20").onclick=async function(){
  if(!devPlanningPortal20){
    document.getElementById('status').textContent='Audit date change requests are currently unavailable in production.';
    return;
  }
  if(String(actorRole).toLowerCase()!=="auditor")return;
  var panel=document.getElementById("auditorSwap20InboxDialog");
  if(!panel){
    panel=document.createElement("dialog");panel.id="auditorSwap20InboxDialog";
    panel.setAttribute("aria-labelledby","auditorSwap20InboxTitle");
    panel.style.cssText="width:min(680px,95vw);max-height:90vh;overflow:auto;border:1px solid #cbd5e1;border-radius:10px;padding:20px";
    panel.innerHTML='<h2 id="auditorSwap20InboxTitle">Audit date changes</h2>'+
      '<p id="auditorSwap20Status" role="status" aria-live="polite"></p>'+
      '<div id="auditorSwap20Items"></div>'+
      '<div style="display:flex;gap:8px;margin-top:12px">'+
      '<button type="button" id="auditorSwap20Reload">Refresh</button>'+
      '<button type="button" id="auditorSwap20Close">Close</button></div>';
    document.body.appendChild(panel);
    panel.querySelector("#auditorSwap20Close").onclick=function(){panel.close()};
  }
  var message=panel.querySelector("#auditorSwap20Status"),items=panel.querySelector("#auditorSwap20Items");
  async function request(operation,payload){
    var response=await fetch("/api/v1/auditor/swap20/"+operation,{
      method:"POST",credentials:"same-origin",
      headers:{"content-type":"application/json"},body:JSON.stringify(payload||{})
    });
    var data=await response.json().catch(function(){return {ok:false,error:"SWAP_RESPONSE_UNAVAILABLE"}});
    if(!response.ok||data.ok!==true)throw Error(swap20Message(data,[],operation,response.status));
    return data;
  }
  function schedule(blocks){
    return (Array.isArray(blocks)?blocks:[]).map(function(b){
      return String(b.date||"")+" "+String(b.start||"")+"–"+String(b.end||"");
    }).join("; ");
  }
  async function reload(){
    message.textContent="Loading assigned Audit date changes...";items.replaceChildren();
    try{
      var result=await swap20GridRequest("auditor","list",{});
      var data=Array.isArray(result.items)?result.items:[];
      message.textContent=data.length?data.length+" date change request(s) awaiting your review.":"No date change requests awaiting your review.";
      data.forEach(function(item){
        var card=document.createElement("section");
        card.style.cssText="border:1px solid #cbd5e1;padding:12px;border-radius:8px;margin:9px 0";
        function info(title,value){
          var p=document.createElement("p");p.style.margin="6px 0";
          var b=document.createElement("strong");b.textContent=title+" ";
          p.append(b,document.createTextNode(value));card.appendChild(p);
        }
        
        info("Status:",({AWAITING_ACKNOWLEDGEMENT:"Awaiting your confirmation",ESCALATED:"Your confirmation is overdue",CONFIRMED:"Confirmed",DECLINED:"Declined",APPLIED:"Date exchange completed"})[item.status]||"Pending review");
        function auditSchedule(label,auditId,before,after){
          var row=all.find(function(r){return r.auditId===auditId});
          info(label,String(row?.company||"Audit"));
          if(row)info("Assigned auditor:",String(row.assignedToDisplayName||row.auditorName||row.assignedTo||"Not assigned"));
          info("Current planned date:",schedule(before)||"Schedule unavailable");
          info("Proposed new date:",schedule(after)||"Schedule unavailable");
        }
        auditSchedule("Audit A:",item.auditA,item.beforeA,item.afterA);
        auditSchedule("Audit B:",item.auditB,item.beforeB,item.afterB);
        info("Internal reason:",String(item.internalReason||""));
        if(item.acknowledged){
          info("Your response:","Acknowledged; awaiting any remaining auditor");
        }else{
          var ack=document.createElement("button"),decline=document.createElement("button");
          ack.type="button";ack.textContent="Confirm date change";
          decline.type="button";decline.textContent="Decline";
          decline.style.marginLeft="8px";
          async function respond(decision){
            if(decision==="DECLINE"&&!window.confirm("Decline this audit date change request?"))return;
            ack.disabled=true;decline.disabled=true;
            message.textContent="Saving auditor response...";
            try{
              var outcome=await swap20GridRequest("auditor","respond",{operationId:item.operationId,decision:decision});
              message.textContent="Response saved: "+String(outcome.status||"");
              swap20RefreshAttention();
              await reload();
              if(!items.childElementCount)setTimeout(function(){try{panel.close()}catch(_){}},1800);
            }catch(error){
              message.textContent="Your response could not be confirmed. Refresh the request before trying again.";
              ack.disabled=false;decline.disabled=false;
            }
          }
          ack.onclick=function(){respond("ACKNOWLEDGE")};
          decline.onclick=function(){respond("DECLINE")};
          card.append(ack,decline);
        }
        items.appendChild(card);
      });
    }catch(error){message.textContent="The latest requests could not be loaded. Please refresh.";}
  }
  panel.querySelector("#auditorSwap20Reload").onclick=function(){swap20InvalidateBrowserLists();reload();};
  if(typeof panel.showModal==="function"){if(!panel.open)panel.showModal();}else panel.setAttribute("open","");
  await reload();
};
document.getElementById("selectionClear").onclick=selectionClear;
document.getElementById("selectionBatch").onclick=function(){
 if(devPlanningPortal20||productionFirestoreOnly20)openDevMultiple20();
 else submitSelectionHandoff("batch");
};
if(!devPlanningPortal20)document.getElementById("selectionConcept").onclick=function(){submitSelectionHandoff("concept")};
document.getElementById("selectionExport").onclick=function(){var f=document.getElementById("selectionExportFormat").value;f==="pdf"?selectionPdf():selectionExcel()};
document.getElementById("gridExportVisible20").onclick=function(){document.getElementById("gridExportFormat20").value==="pdf"?selectionPdf():selectionExcel()};
// Legacy overview Planning Workspace control removed; use audit-specific or batch planning.
(function(){
var button=document.getElementById('scopeManagement20'),panel=document.getElementById('scopeManagement20Panel'),close=document.getElementById('scopeManagement20Close'),body=document.getElementById('scopeManagement20Rows'),status=document.getElementById('scopeManagement20Status'),search=document.getElementById('scopeManagement20Search'),filter=document.getElementById('scopeManagement20Filter'),dossier=document.getElementById('scopeManagement20Dossier'),details=document.getElementById('scopeManagement20Details'),records=[],certificationBodies=[],selected=null,tab='general',pendingEdits=[];
function el(tag,value){var x=document.createElement(tag);x.textContent=value==null?'':String(value);return x}
function scopeSavedValueMatches(field,stored,requested){
 var actual=String(stored??'').trim(),wanted=String(requested??'').trim();
 if(['Active','Archived','Rotation_Applies','Rotation_Plus_One_Permitted'].includes(field)){
  var normalize=function(v){var x=String(v).toUpperCase();return ['TRUE','YES','1'].includes(x)?'TRUE':['FALSE','NO','0'].includes(x)?'FALSE':'INVALID'};
  return normalize(actual)===normalize(wanted)&&normalize(actual)!=='INVALID';
 }
 if(['Rotation_Normal_Maximum','Max number audits','Min_Interval_Months','Max_Offsite_Hours','Planning from','Planning to','Extension','SortOrder'].includes(field)&&wanted!==''&&actual!==''){
  return Number.isFinite(Number(actual))&&Number(actual)===Number(wanted);
 }
 return actual===wanted;
}
function showDetails(){if(!selected)return;pendingEdits=[];dossier.hidden=false;document.getElementById('scopeManagement20Name').textContent=selected.displayName+' ('+selected.scopeCode+')';var p=selected.policy||{},fields=[];
if(tab==='constraints'){details.replaceChildren(scopeConstraintEditor20('criticalPolicy',selected.scopeCode),scopeConstraintEditor20('policy',selected.scopeCode));return;}
if(tab==='general')fields=[['Scope name',selected.displayName],['Scope code',selected.scopeCode],['Certification Body',selected.certificationBodyName||selected.certificationBodyId||'Not assigned'],['CB notification email',selected.certificationBodyNotificationEmail||'Not configured'],['CB external notifications',selected.certificationBodyNotificationReady?'Enabled':'Disabled'],['Slot',selected.slotKey],['Active',selected.active],['Archived',selected.archived],['Color',p.Color],['Text color',p.TextColor],['Sort order',p.SortOrder]];
if(tab==='versions')fields=[];
if(tab==='rules')fields=[['Rotation limit',selected.rotationLimit],['Rotation applies',p.Rotation_Applies],['Plus-one permitted',p.Rotation_Plus_One_Permitted],['Minimum interval',selected.minimumIntervalMonths],['Max off-site hours',p.Max_Offsite_Hours],['Planning from',selected.planningFrom],['Planning to',selected.planningTo],['Recurring',p.Recurring],['Cycle',p['Obligation cycle']],['Complete by',p['Complete by']]];
if(tab==='sources')fields=[['Extension',p.Extension],['Provisioning source',p['Provisioning source']],['Trigger source',p['Trigger source']],['Source service',p['Source service']]];
details.replaceChildren();
if(tab==='versions'){
var checkStorage=el('button','Check storage');checkStorage.type='button';checkStorage.onclick=async function(){
versionInfo.textContent='Checking version storage…';
try{var response=await fetch('/api/v1/manager/scopes/version-status',{credentials:'same-origin'}),result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'STATUS_UNAVAILABLE');versionInfo.textContent='ScopeVersions storage: '+result.storage;if(result.initialized)showDetails()}catch(e){versionInfo.textContent='Storage check failed: '+e.message}
};
var checkCell=el('dd','');checkCell.appendChild(checkStorage);
var bootstrap=el('button','Initialize hours history');bootstrap.type='button';bootstrap.style.marginBottom='10px';
bootstrap.onclick=async function(){
if(!confirm('Register the current configuration of all scopes as CURRENT V1? Existing audit hours will not change.'))return;
var reason=prompt('Reason for V1 initialization:','Initial AMS 2.0 version registration');if(!reason||!reason.trim())return;
bootstrap.disabled=true;try{
var response=await fetch('/api/v1/manager/scopes/bootstrap-v1',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'INITIALIZE_CURRENT_V1',reason:reason})});
var result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'INITIALIZATION_FAILED');
status.textContent='Initialized '+result.count+' current V1 versions; existing audits unchanged'+(result.skipped?.length?' · Not initialized (hours missing): '+result.skipped.map(function(x){return x.scopeCode}).join(', '):'');bootstrap.hidden=true;showDetails();
}catch(e){versionInfo.textContent='Initialization failed: '+e.message;status.textContent='V1 initialization blocked: '+e.message}finally{bootstrap.disabled=false}
};
var bootstrapCell=el('dd','');bootstrapCell.appendChild(bootstrap);
var versionInfo=el('dd','Loading version history…');versionInfo.style.whiteSpace='pre-wrap';versionInfo.style.gridColumn='1 / -1';details.appendChild(versionInfo);
var code=selected.scopeCode;
fetch('/api/v1/manager/scopes/versions',{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(result){
if(!result.ok)throw Error((result.error||'VERSION_STORAGE_NOT_READY')+(result.detail?' — '+result.detail:''));bootstrap.hidden=true;checkStorage.hidden=true;
var versions=result.versions.filter(function(v){return v.ScopeCode===code});
versionInfo.replaceChildren();
var schemeRow=el('div','');schemeRow.style.margin='0 0 16px';var schemeLabel=el('label','Official scheme version: '),schemeInput=document.createElement('input');schemeInput.type='text';schemeInput.placeholder='e.g. V12 / V16';schemeInput.style.width='100px';schemeInput.setAttribute('aria-label','Official scheme version');schemeRow.appendChild(schemeLabel);schemeRow.appendChild(schemeInput);
var saveScheme=el('button','Save scheme version');saveScheme.type='button';saveScheme.style.marginLeft='8px';schemeRow.appendChild(saveScheme);versionInfo.appendChild(schemeRow);
var schemeExpected='';
fetch('/api/v1/manager/scopes/scheme-version?scopeCode='+encodeURIComponent(code),{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(data){if(!data.ok)throw Error(data.error||'SCHEME_VERSION_UNAVAILABLE');schemeExpected=data.version||'';schemeInput.value=schemeExpected}).catch(function(e){saveScheme.disabled=true;status.textContent='Scheme version unavailable: '+e.message});
saveScheme.onclick=async function(){
 var value=schemeInput.value.trim().toUpperCase();if(!/^V[1-9][0-9]*$/.test(value)){status.textContent='Enter version as V12 or V16';return}
 var reason='Manager updated official scheme version';
 saveScheme.disabled=true;
 try{
 var pre=await fetch('/api/v1/manager/scopes/impact?scopeCode='+encodeURIComponent(code)+'&field=Default_hours',{credentials:'same-origin'}),impact=await pre.json();
 if(!pre.ok||!impact.ok)throw Error(impact.error||'IMPACT_UNAVAILABLE');
 
 var response=await fetch('/api/v1/manager/scopes/scheme-version',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scopeCode:code,version:value,expected:schemeExpected,reason:reason,impactConfirmed:true})}),result=await response.json();
 if(!response.ok||!result.ok)throw Error(result.error||'SCHEME_VERSION_SAVE_FAILED');
 schemeExpected=result.version;status.textContent='Official scheme version '+result.version+' saved for '+code;
 }catch(e){status.textContent='Scheme version save blocked: '+e.message}finally{saveScheme.disabled=false}
};
var current=versions.find(function(v){return v.Status==='CURRENT'});
if(current||!versions.length){
 var edit=el('div','');edit.style.margin='0 0 14px';var hoursLabel=el('label','Hours to be planned: ');edit.appendChild(hoursLabel);var hoursInput=document.createElement('input');hoursInput.type='number';hoursInput.min='0';hoursInput.max='1000';hoursInput.step='0.01';hoursInput.value=current?String(current.Hours_to_plan):'';hoursInput.style.width='90px';hoursInput.setAttribute('aria-label','New hours to be planned');
 var saveHours=el('button',current?'Save hours revision':'Initialize hours history');saveHours.type='button';saveHours.style.marginLeft='8px';
 saveHours.onclick=async function(){
 
 var reason=prompt('Reason for changing hours to be planned:');if(!reason||!reason.trim())return;
 var impact;try{var impactResponse=await fetch('/api/v1/manager/scopes/impact?scopeCode='+encodeURIComponent(code)+'&field=Default_hours',{credentials:'same-origin'});impact=await impactResponse.json()}catch(e){versionInfo.textContent+='\nImpact validation unavailable: '+e.message;return}
 if(!impactResponse.ok||!impact.ok){versionInfo.textContent+='\nImpact validation failed; hours not changed';return}
 if(!confirm('Activate new scope hours version? '+impact.openAudits+' open audits linked ('+impact.accepted+' accepted). Existing audit hours remain unchanged.'))return;
 saveHours.disabled=true;
 try{var response=await fetch('/api/v1/manager/scopes/hours-version',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scopeCode:code,expectedVersion:current?current.VersionId:'UNINITIALIZED',hours:hoursInput.value,reason:reason,impactConfirmed:true})}),result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'HOURS_VERSION_SAVE_FAILED');
 status.textContent=result.unchanged?'Hours unchanged':'Activated '+result.versionId+' for '+code;
 await load();selected=records.find(function(r){return r.scopeCode===code})||selected;showDetails();
 }catch(e){versionInfo.textContent+='\nSave failed: '+e.message}finally{saveHours.disabled=false}
 };
 edit.appendChild(hoursInput);edit.appendChild(saveHours);versionInfo.appendChild(edit);
}
var history=document.createElement('details');history.style.marginTop='8px';var summary=document.createElement('summary');summary.textContent='Hours revision history ('+versions.length+')';history.appendChild(summary);var historyText=el('div',versions.length?versions.map(function(v){return v.VersionId+' · '+v.Status+' · '+v.Hours_to_plan+' hours'}).join('\n'):'No hours revisions registered');historyText.style.whiteSpace='pre-wrap';historyText.style.padding='8px 0 0 14px';history.appendChild(historyText);versionInfo.appendChild(history);
}).catch(function(e){versionInfo.textContent='Version management not initialized: '+e.message+'\nHours editing remains disabled until V1 registration is verified.'});
}
fields.forEach(function(f){
 details.appendChild(el('dt',f[0]));
 var dd=el('dd',''),cosmeticMap={'Scope name':'DisplayName','Color':'Color','Text color':'TextColor','Sort order':'SortOrder'},field=cosmeticMap[f[0]];
 var policyMap={'Rotation limit':'Rotation_Normal_Maximum','Rotation applies':'Rotation_Applies','Plus-one permitted':'Rotation_Plus_One_Permitted','Minimum interval':'Min_Interval_Months','Max off-site hours':'Max_Offsite_Hours','Planning from':'Planning from','Planning to':'Planning to','Active':'Active','Archived':'Archived','Extension':'Extension','Recurring':'Recurring','Cycle':'Obligation cycle','Complete by':'Complete by','Provisioning source':'Provisioning source','Trigger source':'Trigger source','Source service':'Source service'};
 var policyField=policyMap[f[0]],canPolicy=(tab==='rules'||tab==='sources')&&!!policyField||tab==='general'&&['Active','Archived'].includes(f[0]);
 if(tab==='general'&&f[0]==='Certification Body'){
  var cbSelect=document.createElement('select'),currentCb=String(selected.certificationBodyId||'').toUpperCase();
  var options=certificationBodies.filter(function(cb){return cb.active||cb.certificationBodyId===currentCb});
  if(!options.some(function(cb){return cb.certificationBodyId===currentCb})){var empty=document.createElement('option');empty.value=currentCb;empty.textContent=currentCb||'Not assigned';cbSelect.appendChild(empty)}
  options.forEach(function(cb){var option=document.createElement('option');option.value=cb.certificationBodyId;option.textContent=cb.displayName+' ('+cb.certificationBodyId+')'+(cb.active?'':' — inactive');option.disabled=!cb.active;cbSelect.appendChild(option)});
  cbSelect.value=currentCb;cbSelect.style.maxWidth='300px';cbSelect.setAttribute('aria-label','Certification Body');
  cbSelect.title='Changes are blocked if this scope is linked to companies, obligations or audits';
  dd.appendChild(cbSelect);pendingEdits.push({field:'Certification_Body_ID',kind:'cb',input:cbSelect,initial:currentCb});
 }else if(canPolicy||field&&field!=='Color'&&field!=='TextColor'){
  var input=document.createElement(policyField==='Recurring'?'select':'input');
  if(policyField==='Recurring'){['YES','NO'].forEach(function(v){var option=document.createElement('option');option.value=v;option.textContent=v;input.appendChild(option)})}
  var initial=canPolicy?String(selected.policy[policyField]??''):String(selected.policy[field]??'');
  if(canPolicy&&['Active','Archived','Rotation_Applies','Rotation_Plus_One_Permitted'].includes(policyField)){initial=['TRUE','YES','1'].includes(initial.trim().toUpperCase())?'TRUE':'FALSE';input=document.createElement('select');['TRUE','FALSE'].forEach(function(v){var option=document.createElement('option');option.value=v;option.textContent=v==='TRUE'?'Yes':'No';input.appendChild(option)})}
  input.value=initial;input.style.maxWidth='200px';input.setAttribute('aria-label',f[0]);dd.appendChild(input);
  pendingEdits.push({field:canPolicy?policyField:field,kind:canPolicy?'policy':'cosmetic',input:input,initial:initial});
 }else{var val=f[1]==null?'':String(f[1]);dd.textContent=field==='Color'||field==='TextColor'?'Edit in scope overview':val||'Not configured';if(!val)dd.style.opacity='0.65'}
 details.appendChild(dd);
});
if(tab!=='versions'){
 var actions=el('div','');actions.style.gridColumn='1 / -1';actions.style.margin='12px 0';
 var saveAll=el('button','Save all');saveAll.type='button';saveAll.style.padding='7px 16px';
 var saved=el('span','');saved.setAttribute('role','status');saved.style.marginLeft='12px';
 actions.appendChild(saveAll);actions.appendChild(saved);details.appendChild(actions);
 saveAll.onclick=async function(){
  var changes=pendingEdits.filter(function(e){return e.input.value.trim()!==e.initial});var completed=0;
  if(!changes.length){saved.textContent='No changes';return}
  var scopeCode=selected.scopeCode;
  var reason='Manager Scope Management tab update';
  var impacts=[];
  try{
   for(var j=0;j<changes.length;j++){var e=changes[j];if(e.kind!=='policy')continue;
    var pre=await fetch('/api/v1/manager/scopes/impact?scopeCode='+encodeURIComponent(scopeCode)+'&field='+encodeURIComponent(e.field),{credentials:'same-origin'}),impact=await pre.json();
    if(!pre.ok||!impact.ok)throw Error(impact.error||'IMPACT_UNAVAILABLE');
    var currentValue=String(impact.current??'').trim().toUpperCase(),initialValue=String(e.initial??'').trim().toUpperCase();
    if(['Active','Archived','Rotation_Applies','Rotation_Plus_One_Permitted'].includes(e.field)){currentValue=['YES','TRUE','1'].includes(currentValue)?'TRUE':['NO','FALSE','0'].includes(currentValue)?'FALSE':currentValue;}
    if(currentValue!==initialValue)throw Error('STALE_SCOPE_POLICY: '+e.field);
    impacts.push({field:e.field,impact:impact});
   }
   
   saveAll.disabled=true;saved.textContent='Saving…';
   for(var k=0;k<changes.length;k++){
    var item=changes[k],isPolicy=item.kind==='policy',isCb=item.kind==='cb',
      payload=isCb?{scopeCode:scopeCode,expected:item.initial,certificationBodyId:item.input.value.trim(),confirmation:'CHANGE_UNUSED_SCOPE_CB'}:
      isPolicy?{scopeCode:scopeCode,field:item.field,expected:impacts.find(function(x){return x.field===item.field}).impact.current,value:item.input.value.trim(),reason:reason,impactConfirmed:true}:
      {scopeCode:scopeCode,field:item.field,expected:item.initial,value:item.input.value.trim()};
    var endpoint=isCb?'/api/v1/manager/scopes/certification-body':isPolicy?'/api/v1/manager/scopes/policy':'/api/v1/manager/scopes/cosmetic';
    var response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),result=await response.json();
    if(!response.ok||!result.ok)throw Error(item.field+': '+(result.error||'SAVE_FAILED'));
    item.initial=item.input.value.trim();completed++;
   }
   await load();selected=records.find(function(r){return r.scopeCode===scopeCode})||null;
   if(!selected)throw Error('SCOPE_SAVE_READBACK_MISSING');
   for(var n=0;n<changes.length;n++){var check=changes[n];if(!scopeSavedValueMatches(check.field,selected.policy[check.field],check.input.value))throw Error('SCOPE_SAVE_READBACK_MISMATCH: '+check.field);}
   showDetails();
   status.textContent='All changes saved · '+scopeCode;saved.textContent='All changes saved';
  }catch(e){saved.textContent='Save incomplete ('+completed+'/'+changes.length+'): '+e.message;status.textContent=saved.textContent}
  finally{saveAll.disabled=false}
 };
}
}
async function saveInline(r,field,value,control){
control.disabled=true;
try{
var response=await fetch('/api/v1/manager/scopes/cosmetic',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scopeCode:r.scopeCode,field:field,expected:String(r.policy[field]??''),value:value})});
var result=await response.json();
if(!response.ok||!result.ok)throw Error(result.error||'SAVE_FAILED');
status.textContent='Saved '+field+' for '+r.scopeCode;
await load();
var verified=records.find(function(x){return x.scopeCode===r.scopeCode});
if(!verified||!scopeSavedValueMatches(field,verified.policy[field],value))throw Error('SCOPE_SAVE_READBACK_MISMATCH: '+field);
if(selected&&selected.scopeCode===r.scopeCode){selected=verified;showDetails()}
}catch(e){status.textContent='Save blocked: '+e.message;control.value=String(r.policy[field]??'')}
finally{control.disabled=false}
}
function editableCell(tr,r,field,value,type){
var td=el('td',''),input=document.createElement('input');
input.type=type||'text';input.value=value==null?'':String(value);input.style.width=field==='DisplayName'?'155px':'65px';input.style.boxSizing='border-box';input.setAttribute('aria-label',field+' for '+r.scopeCode);
input.title='Edit and leave the field to save';
if(field==='Color'||field==='TextColor'){
var picker=document.createElement('input');picker.type='color';picker.value=/^#[0-9a-f]{6}$/i.test(input.value)?input.value:'#ffffff';picker.style.width='28px';picker.style.height='24px';picker.style.verticalAlign='middle';picker.title='Choose '+field;picker.addEventListener('input',function(){input.value=picker.value;var badge=tr.querySelector('[data-scope-preview]');if(badge)badge.style[field==='Color'?'backgroundColor':'color']=picker.value});picker.addEventListener('change',function(){input.dispatchEvent(new Event('change',{bubbles:true}))});td.appendChild(picker);
input.addEventListener('input',function(){if(/^#[0-9a-f]{6}$/i.test(input.value)){picker.value=input.value;var badge=tr.querySelector('[data-scope-preview]');if(badge)badge.style[field==='Color'?'backgroundColor':'color']=input.value}});
}
var original=input.value;
async function commit(){if(input.disabled||input.value===original)return;await saveInline(r,field,input.value,input)}
input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();input.blur()}if(e.key==='Escape'){input.value=original;input.blur()}});
input.addEventListener('change',commit);td.appendChild(input);tr.appendChild(td);
}
function render(){body.replaceChildren();var q=search.value.trim().toLowerCase(),f=filter.value;
records.filter(function(r){return (r.scopeCode+' '+r.displayName).toLowerCase().includes(q)&&(f==='all'||f==='active'&&r.active&&!r.archived||f==='archived'&&r.archived)}).sort(function(a,b){return Number(a.policy.SortOrder||0)-Number(b.policy.SortOrder||0)||a.displayName.localeCompare(b.displayName)}).forEach(function(r){
var tr=el('tr',''),td=el('td',''),b=el('button','Details');b.type='button';b.onclick=function(){selected=r;tab='general';showDetails()};td.appendChild(b);tr.appendChild(td);
editableCell(tr,r,'DisplayName',r.displayName,'text');
[r.active?'Yes':'No',r.currentVersion||'—',r.hoursToPlan,r.rotationLimit,r.minimumIntervalMonths,(r.planningFrom||'—')+' / '+(r.planningTo||'—')].forEach(function(v){tr.appendChild(el('td',v))});
editableCell(tr,r,'Color',r.policy.Color,'text');editableCell(tr,r,'TextColor',r.policy.TextColor,'text');
var preview=el('td',''),swatch=el('span',r.scopeCode);swatch.dataset.scopePreview='1';swatch.style.backgroundColor=String(r.policy.Color||'#ffffff');swatch.style.color=String(r.policy.TextColor||'#000000');swatch.style.padding='4px 7px';swatch.style.borderRadius='5px';swatch.style.fontWeight='600';preview.appendChild(swatch);tr.appendChild(preview);editableCell(tr,r,'SortOrder',r.policy.SortOrder,'number');body.appendChild(tr)})}
var addScope=el('button','+ Add scope');addScope.type='button';addScope.style.marginLeft='10px';addScope.onclick=async function(){
 var scopeCode=prompt('New ScopeCode (stable identity, e.g. MPS-NEW):');if(!scopeCode)return;
 var displayName=prompt('Display name for '+scopeCode+':');if(!displayName)return;
 var availableBodies=certificationBodies.filter(function(cb){return cb.active});if(!availableBodies.length){status.textContent='No active Certification Body is registered. Create a CB before adding scopes.';return}
 var cbChoice=prompt('Certification Body ID for '+scopeCode+' (registered: '+availableBodies.map(function(x){return x.certificationBodyId}).join(', ')+'):',availableBodies.length===1?availableBodies[0].certificationBodyId:'');if(!cbChoice)return;
 var certificationBodyId=String(cbChoice).trim().toUpperCase();if(!availableBodies.some(function(x){return x.certificationBodyId===certificationBodyId})){status.textContent='Certification Body is not registered or inactive';return}
 var reason=prompt('Reason for adding this scope:');if(!reason||!reason.trim())return;
 if(!confirm('Create '+scopeCode+' as INACTIVE? Configure hours, scheme version, rules and qualifications before activation. Existing audits remain unchanged.'))return;
 addScope.disabled=true;
 try{var response=await fetch('/api/v1/manager/scopes/create',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scopeCode:scopeCode,displayName:displayName,certificationBodyId:certificationBodyId,reason:reason,confirmation:'CREATE_INACTIVE_SCOPE'})}),result=await response.json();
 if(!response.ok||!result.ok)throw Error(result.error||'SCOPE_CREATE_FAILED');
 await load();selected=records.find(function(r){return r.scopeCode===result.scopeCode})||null;tab='general';showDetails();status.textContent='Created '+result.scopeCode+' in '+result.slotKey+' (INACTIVE). Configure before activation.';
 }catch(e){status.textContent='Add scope blocked: '+e.message}finally{addScope.disabled=false}
};
status.parentNode.insertBefore(addScope,status.nextSibling);
async function load(){status.textContent='Loading scopes…';try{var response=await fetch('/api/v1/manager/scopes',{credentials:'same-origin'}),result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'SCOPE_READ_FAILED');records=result.rows||[];certificationBodies=result.certificationBodies||[];status.textContent=records.length+' scopes · '+certificationBodies.length+' Certification Bodies · material changes protected';render()}catch(e){status.textContent='Scope catalog unavailable: '+e.message;throw e}}
button.hidden=String(actorRole).toLowerCase()!=='manager';button.onclick=function(){if(String(actorRole).toLowerCase()!=='manager')return;panel.hidden=false;load().catch(function(e){status.textContent='Scope catalog unavailable: '+e.message})};
close.onclick=function(){var dirty=pendingEdits.some(function(e){return String(e.input.value).trim()!==String(e.initial).trim()});if(dirty&&!window.confirm('Discard unsaved scope changes?'))return;pendingEdits=[];panel.hidden=true;extensionTargetAuditId20='';extensionTargetCompanyUid20=''};search.oninput=render;filter.onchange=render;document.querySelectorAll('[data-scope-tab]').forEach(function(b){b.onclick=function(){tab=b.dataset.scopeTab;showDetails()}});
})();
(function(){
var open=document.getElementById('companyManagement20'),panel=document.getElementById('companyManagement20Panel'),close=document.getElementById('companyManagement20Close'),search=document.getElementById('companyManagement20Search'),filter=document.getElementById('companyManagement20Filter'),status=document.getElementById('companyManagement20Status'),rows=document.getElementById('companyManagement20Rows'),dossier=document.getElementById('companyManagement20Dossier'),name=document.getElementById('companyManagement20Name'),details=document.getElementById('companyManagement20Details');
var companies=[],selected=null,tab='company',pending={},busy=false,companyCatalog=[],activeAuditors=[],saveError='',extensionTargetAuditId20='',extensionTargetCompanyUid20='';
var incompleteAuditDrafts=new Set();
var addCompany=document.getElementById('companyManagement20Add');
var companyDirectoryTable=document.getElementById('companyManagement20Table');
var companyDirectoryColumns=[
 ['Company','28%'],['Company number','12%'],['Scopes on record','32%'],
 ['Region / country','16%'],['Locations','6%'],['Status','6%']
];
var directoryHeaders=companyDirectoryTable.tHead.rows[0],directoryColumns=companyDirectoryTable.querySelector('colgroup');
directoryHeaders.replaceChildren();
directoryColumns.replaceChildren();
companyDirectoryColumns.forEach(function(entry){
 var heading=el('th',entry[0]),column=el('col');
 heading.scope='col';
 column.style.width=entry[1];
 directoryHeaders.append(heading);directoryColumns.append(column);
});
search.placeholder='Search company, number, region, country or scope…';
addCompany.onclick=function(){
 if(!isManagerGrid20()||busy)return;
 if(Object.keys(pending).length&&!window.confirm('Discard unsaved company changes?'))return;
 const dialog=document.createElement('dialog'),form=document.createElement('form'),title=document.createElement('h2');
 dialog.className='company-create-dialog';title.textContent='Add company';form.append(title);
 const fields={};
 for(const [key,labelText] of [['name','Company name'],['number','Company number (optional)'],['region','Region (optional)'],['country','Country (optional)']]){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=labelText;input.maxLength=200;input.required=key==='name';
  fields[key]=input;label.append(input);form.append(label);
 }
 const actions=document.createElement('div'),save=document.createElement('button'),cancel=document.createElement('button'),feedback=document.createElement('p');
 save.type='submit';save.textContent='Create company';cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
 actions.className='company-create-actions';save.className='primary';
 feedback.setAttribute('role','status');actions.append(save,cancel);form.append(actions,feedback);dialog.append(form);document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.addEventListener('cancel',event=>{if(save.disabled)event.preventDefault();});
 form.onsubmit=async event=>{
  event.preventDefault();save.disabled=true;cancel.disabled=true;
  let created;
  try{
   const data=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
   const response=await fetch('/api/v1/manager/company-management/create',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   if(!response.ok||!result.ok)throw Error(result.error||'Company could not be created.');
   created=result;
   pending={};tab='company';search.value=data.name;filter.value='all';
   await load(created.companyUid);
   dialog.close();status.textContent='Company created.';
  }catch(error){
   if(created){dialog.close();status.textContent='Company created. Reopen Companies to load the dossier.';}
   else{feedback.textContent=error.message;save.disabled=false;cancel.disabled=false;}
  }
 };
 dialog.showModal();
};
function extCompanyFocus20(){var focused=!!extensionTargetAuditId20;close.hidden=!focused;addCompany.hidden=focused||!isManagerGrid20()||!(devPlanningPortal20||productionFirestoreOnly20);panel.classList.toggle('ams-ext-focus20',focused);for(var node of [search.parentElement,document.getElementById('companyManagement20Table').parentElement]){if(node)node.style.display=focused?'none':''}var heading=panel.querySelector('h2');if(heading)heading.textContent=focused?'Audit extensions':'Companies';}
function el(tag,value){var n=document.createElement(tag);if(value!==undefined)n.textContent=String(value??'');return n}
function line(label,control){var wrap=el('div');wrap.style.cssText='display:grid;grid-template-columns:minmax(160px,230px) minmax(250px,1fr);gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid #f1f5f9';var title=el('label',label);wrap.append(title,control);details.appendChild(wrap);return wrap}
function plain(label,value){line(label,el('span',value||'—'))}
function field(label,key,value,kind){var input=el(kind==='multiline'?'textarea':'input');if(kind==='multiline')input.rows=3;else input.type=kind==='email'?'email':'text';input.value=String(value??'');input.style.cssText='width:100%;max-width:650px;padding:7px;border:1px solid #cbd5e1;border-radius:5px;box-sizing:border-box';input.dataset.companyField=key;input.oninput=function(){if(input.disabled)return;if(input.value===String(value??''))delete pending[key];else pending[key]={expected:String(value??''),value:input.value};refreshSave()};line(label,input)}
function languageField(label,key,value){var input=el('select');var languages=[['','— Select language —'],['EN','EN · English'],['SP','SP · Español'],['PT','PT · Português'],['NL','NL · Nederlands'],['FR','FR · Français']];if(value&&!languages.some(function(x){return x[0]===String(value)}))languages.push([String(value),String(value)+' · Existing value']);languages.forEach(function(item){var option=el('option',item[1]);option.value=item[0];input.appendChild(option)});input.value=String(value||'');input.style.cssText='width:100%;max-width:650px;padding:7px;border:1px solid #cbd5e1;border-radius:5px;box-sizing:border-box';input.dataset.companyField=key;input.title='Language code: EN English, SP Spanish, PT Portuguese, NL Dutch, FR French';input.onchange=function(){if(input.disabled)return;if(input.value===String(value||''))delete pending[key];else pending[key]={expected:String(value||''),value:input.value};refreshSave()};line(label,input)}
function selectField(label,key,value){var input=el('select');['Yes','No'].forEach(function(v){var o=el('option',v);o.value=v;input.appendChild(o)});input.value=/^(yes|true|1)$/i.test(String(value))?'Yes':'No';var initial=input.value;input.onchange=function(){if(input.value===initial)delete pending[key];else pending[key]={expected:String(value??''),value:input.value};refreshSave()};line(label,input)}
function gpsLink(gps){var raw=String(gps||'').trim(),link=el('a','Open in Google Maps ↗');link.href=/^https:\/\/(www\.)?(google\.[^/]+\/maps|maps\.google\.[^/]+\/)/i.test(raw)?raw:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(raw);link.target='_blank';link.rel='noopener noreferrer';return raw?link:el('span','No GPS')}
var googleMapLoader=null;
var companyMapsAuthFailed=false;
var companyMapFallbacks=new Map();
const companyMapsPreference20=window.AmsMapPreference20??(()=>{
 const key='ams20_google_maps_choice';
 let choice;
 try{choice=sessionStorage.getItem(key);}catch{}
 return {
  allowed:()=>choice==='allow',
  declined:()=>choice==='decline',
  set(allowed){
   choice=allowed?'allow':'decline';
   try{sessionStorage.setItem(key,choice);}catch{}
  }
 };
})();
window.gm_authFailure=function(){
 companyMapsAuthFailed=true;
 companyMapFallbacks.forEach(function(showFallback){showFallback()});
 companyMapFallbacks.clear();
};
function loadCompanyGoogleMaps(){if(window.google&&google.maps)return Promise.resolve(true);if(googleMapLoader)return googleMapLoader;googleMapLoader=fetch('/api/v1/manager/maps-config',{credentials:'same-origin'}).then(function(r){if(!r.ok)throw Error('MAP_CONFIG_UNAVAILABLE');return r.json()}).then(function(cfg){if(!cfg.configured||!cfg.apiKey)return false;return new Promise(function(resolve,reject){var sc=document.createElement('script');sc.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(cfg.apiKey)+'&loading=async';sc.async=true;sc.onload=function(){var attempts=0;function waitForMaps(){if(window.google&&google.maps&&google.maps.Map&&google.maps.Marker)return resolve(true);if(++attempts>30)return reject(Error('MAPS_API_NOT_READY'));requestAnimationFrame(waitForMaps)}waitForMaps()};sc.onerror=function(){reject(Error('GOOGLE_MAPS_LOAD_FAILED'))};document.head.appendChild(sc)})}).catch(function(){return false});return googleMapLoader}
function companyMultiLocationMap(node,locations,selectedCode){var points=(locations||[]).filter(function(x){return x.active}).map(function(x){var m=/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(x.gps||''));if(!m)return null;var lat=Number(m[1]),lng=Number(m[2]);if(Math.abs(lat)>90||Math.abs(lng)>180)return null;return{lat,lng,name:x.name||x.code||'Location',code:x.code,hq:!!x.hq}}).filter(Boolean);
 companyMapFallbacks.forEach(function(_,canvas){if(!canvas.isConnected||node.contains(canvas))companyMapFallbacks.delete(canvas)});
 node.replaceChildren();if(!points.length){node.appendChild(el('span','No active locations with GPS coordinates'));return}
 const allowed=companyMapsPreference20.allowed();
 const preference=el('section');
 preference.setAttribute('aria-label','Google Maps preference');
 preference.style.cssText='padding:12px;margin:0 0 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f4f8fc';
 const choiceText=el('p',allowed?'Google Maps is enabled for this browser session.':
  companyMapsPreference20.declined()?'Google Maps is off. You can enable it here at any time.':
   'Allow Google Maps to show an interactive map. Google may use cookies. The location links above work with either choice.');
 choiceText.style.margin='0 0 8px';
 const actions=el('div');
 actions.style.cssText='display:flex;flex-wrap:wrap;gap:8px';
 function choiceButton(label,value){
  const button=el('button',label);
  button.type='button';
  button.style.cssText='padding:7px 12px;border:1px solid #b9c9dc;border-radius:6px;background:#fff;color:#16395f;cursor:pointer;font:inherit';
  button.onclick=function(){
   companyMapsPreference20.set(value);
   companyMultiLocationMap(node,locations,selectedCode);
   node.querySelector('button')?.focus();
  };
  return button;
 }
 if(!allowed)actions.append(choiceButton('Allow Google Maps',true));
 if(allowed||!companyMapsPreference20.declined())
  actions.append(choiceButton(allowed?'Turn off Google Maps':'Decline Google Maps',false));
 preference.append(choiceText,actions);
 node.append(preference);
 if(!allowed)return;
 const surface=el('div');
 surface.style.minHeight='320px';
 node.append(surface);
 var selected=points.find(function(p){return p.code===selectedCode})||points.find(function(p){return p.hq})||points[0];
 var placeholder=el('div','Loading Google Maps…');placeholder.style.cssText='padding:14px;color:#64748b;font-size:12px';surface.appendChild(placeholder);
 function showEmbeddedMap(){
  if(!surface.isConnected||!companyMapsPreference20.allowed()||!mapCanvas.isConnected&&surface.firstChild!==placeholder)return;
  var frame=el('iframe');frame.title='Google Maps';frame.loading='lazy';
  frame.style.cssText='display:block;width:100%;height:100%;min-height:320px;border:0';
  const displayPoint=point=>{
   frame.src='https://maps.google.com/maps?q='+encodeURIComponent(point.lat+','+point.lng)+'&z=10&output=embed';
  };
  displayPoint(selected);
  surface.replaceChildren();
  if(points.length>1){
   const label=el('label','Location on map ');
   const select=el('select');
   for(const [index,point] of points.entries()){
    const option=el('option',point.name);
    option.value=String(index);
    select.append(option);
   }
   select.value=String(points.indexOf(selected));
   select.onchange=()=>displayPoint(points[Number(select.value)]);
   label.append(select);
   surface.append(label);
  }
  surface.append(frame);
 }
 var mapCanvas=el('div');mapCanvas.style.cssText='width:100%;height:100%;min-height:320px';
 loadCompanyGoogleMaps().then(function(ready){if(!surface.isConnected||surface.firstChild!==placeholder||!companyMapsPreference20.allowed())return;
 if(!ready||companyMapsAuthFailed){showEmbeddedMap();return}
 surface.replaceChildren(mapCanvas);
 companyMapFallbacks.set(mapCanvas,showEmbeddedMap);
 var map=new google.maps.Map(mapCanvas,{center:{lat:selected.lat,lng:selected.lng},zoom:10,gestureHandling:'cooperative',mapTypeControl:false,streetViewControl:false});
 var bounds=new google.maps.LatLngBounds();points.forEach(function(p){var marker=new google.maps.Marker({map,position:{lat:p.lat,lng:p.lng},title:(p.hq?'HQ · ':'')+p.name,label:p.code===selectedCode?'●':p.hq?'H':undefined});bounds.extend(marker.getPosition())});if(points.length>1)map.fitBounds(bounds,42)
 }).catch(function(error){console.warn('[COMPANY_MAP_RENDER]',error);showEmbeddedMap()});
}
function companyMap(){var holder=el('div');holder.style.cssText='min-width:0;width:100%;height:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box;display:flex;flex-direction:column;align-self:stretch';var title=el('strong','Locations · Maps');title.style.cssText='font-size:13px;line-height:18px';holder.appendChild(title);var locations=(selected.locations||[]).filter(function(x){return x.active});if(!locations.length){holder.appendChild(el('p','No active locations. Add or activate locations in the Locations tab.'));details.appendChild(holder);return}var list=el('div');list.style.cssText='display:grid;gap:8px;margin:10px 0';locations.forEach(function(x){var item=el('div');item.style.cssText='display:flex;gap:12px;align-items:center;justify-content:space-between;padding:7px;border:1px solid #e2e8f0;border-radius:5px';var text=el('span',(x.hq?'📍 HQ · ':'📍 ')+(x.name||x.code));item.appendChild(text);var address=[x.address,x.postalCode,x.city,x.country].filter(Boolean).join(', '),gps=x.gps||address;if(gps)item.appendChild(gpsLink(gps));else item.appendChild(el('span','Location missing'));list.appendChild(item)});holder.appendChild(list);
var mapArea=el('div');mapArea.style.cssText='width:100%;flex:1 1 auto;min-height:380px;height:100%;border-radius:6px;overflow:hidden';holder.appendChild(mapArea);(document.getElementById('companyManagement20MapColumn')||details).appendChild(holder);requestAnimationFrame(function(){companyMultiLocationMap(mapArea,locations,locations.find(function(x){return x.hq})?.code)})}
function saveBar(){var bar=el('div');bar.style.cssText='display:flex;align-items:center;gap:12px;margin:14px 0';var discard=el('button','Discard changes');discard.id='companyManagement20Discard';discard.type='button';discard.onclick=function(){pending={};saveError='';renderDossier()};var save=el('button','Save all');save.type='button';save.style.cssText='background:#2563eb;color:white;border:0;border-radius:6px;padding:9px 17px';save.onclick=saveAll;save.id='companyManagement20Save';var msg=el('span','All changes saved');msg.id='companyManagement20SaveStatus';bar.append(save,discard,msg);details.prepend(bar);refreshSave()}
function refreshSave(){
 var count=Object.keys(pending).length,waiting=incompleteAuditDrafts.size>0;
 var btn=document.getElementById('companyManagement20Save'),msg=document.getElementById('companyManagement20SaveStatus');
 if(btn)btn.disabled=busy||waiting||!count;
 var discard=document.getElementById('companyManagement20Discard');
 if(discard&&discard.textContent==='Discard changes')discard.disabled=busy||!count&&!waiting;
 if(msg){
  msg.style.color=saveError?'#b91c1c':'';
  msg.textContent=busy?'Saving…':saveError||(waiting?'Choose an audit and complete its planning window.':count?count+' unsaved changes':'All changes saved')
 }
}
function companyStatusField20(){
 if(!isManagerGrid20()){plain('Status',selected.status);return}
 const original=selected.status;
 const control=el('select');
 control.setAttribute('aria-label','Company status');
 for(const value of ['Active','Inactive']){
  const option=el('option',value);option.value=value;control.append(option);
 }
 const normalized=['Active','Inactive'].find(value=>value.toLowerCase()===String(original||'').trim().toLowerCase());
 if(!normalized){
  const placeholder=el('option',original||'Select status');placeholder.value='';placeholder.disabled=true;
  control.prepend(placeholder);
 }
 control.value=normalized||'';
 control.onchange=function(){
  if(control.value===normalized)delete pending.Status;
  else pending.Status={expected:original,value:control.value};
  refreshSave();
 };
 line('Status',control);
}
function certificationDateCell(scope){
 var initial=scope.firstCertificationDate||'',cell=el('td');
 if(!isManagerGrid20()||scope.unassigned){
  cell.textContent=initial;return cell;
 }
 var key='certification:'+scope.scopeCode,input=el('input');
 input.type='text';input.placeholder='yyyy-mm-dd';input.maxLength=10;
 input.style.width='110px';input.setAttribute('aria-label','First certification date for '+scope.scopeCode);
 input.value=pending[key]?.date??initial;
 input.oninput=function(){
  var date=input.value.trim();
  if(date===initial)delete pending[key];
  else pending[key]={scopeCode:scope.scopeCode,expected:initial,date:date};
  refreshSave();
 };
 cell.append(input);return cell;
}
async function saveAll(){if(!selected||busy||incompleteAuditDrafts.size||!Object.keys(pending).length)return;if(String(actorRole).toLowerCase()==='auditor'){var auditorAllowed=new Set(['Contactperson ','Contactperson e-mail','Contactperson phone','Auditor comments','Preferred_Audit_Months','Audit planning limitations - days','Audit planning limitations - hours']);var notAllowed=Object.keys(pending).filter(function(k){return !auditorAllowed.has(k)});if(notAllowed.length){saveError='These changes require a Manager: '+notAllowed.join(', ');refreshSave();return}}saveError='';busy=true;refreshSave();var total=0;
async function post(path,data){var response=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),result=await response.json();if(!response.ok||!result.ok)throw Error((result.error||'SAVE_FAILED')+(result.field?' · '+result.field:'')+(result.scopeCode?' · '+result.scopeCode:'')+(result.detail?' · '+result.detail:''));return result}
try{
 var uid=selected.companyUid,savedAudits=new Map();
 for(var key of Object.keys(pending).filter(function(k){return k.startsWith('assign:')})){
  var item=pending[key],result=await post('/api/v1/manager/company-management/scopes/assign',{companyUid:uid,...item});
  if(result.auditId)savedAudits.set(item.scopeCode,item.destination==='NEW'?'Audit created':'Added to audit');
  total+=1;delete pending[key]
 }
 var scopeChanges=Object.keys(pending).filter(function(k){return k.startsWith('scope:')}).map(function(k){return pending[k]});
 if(scopeChanges.length){var sd=await post('/api/v1/manager/company-management/scopes/save',{companyUid:uid,changes:scopeChanges});total+=sd.updated;scopeChanges.forEach(function(x){delete pending['scope:'+x.scopeCode]})}
 for(var key of Object.keys(pending).filter(function(k){return k.startsWith('hours:')})){var item=pending[key],hd=await post('/api/v1/manager/company-management/scopes/hours',{companyUid:uid,scopeCode:item.scopeCode,hours:item.hours,expected:item.expected});total+=hd.updated;delete pending[key]}
 var companyChanges=Object.fromEntries(Object.entries(pending).filter(function(pair){return !pair[0].includes(':')}));
 for(var key of Object.keys(pending).filter(function(k){return k.startsWith('certification:')})){
  var certification=await post('/api/v1/manager/company-management/scopes/certification',{companyUid:uid,...pending[key]});
  total+=certification.updated;delete pending[key];
 }
 if(Object.keys(companyChanges).length){var cd=await post(String(actorRole).toLowerCase()==='auditor'?'/api/v1/auditor/company-management/save':'/api/v1/manager/company-management/save',{companyUid:uid,changes:companyChanges});total+=cd.updated;Object.keys(companyChanges).forEach(function(k){delete pending[k]})}
 if(savedAudits.size&&currentView==='open')await loadOpen();
 await load(uid,savedAudits);saveError='';status.textContent='Saved '+total+' changes';
}catch(e){var explanation={
 'ADD_ON_HISTORY_UNVERIFIED':'FireStore audit history cannot confirm this is the first assessment.',
 'ADD_ON_PARENT_CERTIFICATE_UNVERIFIED':'The planning window has no eligible date with a verified parent certificate.',
 'ADD_ON_FOLLOW_UP_REQUIRES_PARENT':'A completed add-on assessment exists. Add this audit to its parent visit.',
 'ADD_ON_PARENT_REQUIRED':'The current scope rule requires a joint parent visit.'
 };saveError='Save blocked: '+(explanation[e.message]||e.message);status.textContent=saveError}finally{busy=false;refreshSave()}
}
function renderDossier(savedAudits){if(!selected)return;if(String(actorRole).toLowerCase()==='auditor'&&tab==='governance')tab='company';document.querySelectorAll('[data-company-tab="governance"]').forEach(function(b){b.hidden=String(actorRole).toLowerCase()==='auditor'});if(Object.keys(pending).length){status.textContent='Save changes before navigating';return}dossier.hidden=false;name.textContent=selected.name;details.replaceChildren();pending={};
incompleteAuditDrafts.clear();
if(tab==='company'){var layout=el('div');layout.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:12px;align-items:stretch';var fields=el('div');fields.id='companyManagement20Fields';var mapColumn=el('div');mapColumn.id='companyManagement20MapColumn';mapColumn.style.cssText='min-width:0;display:flex;align-self:stretch';layout.append(fields,mapColumn);details.appendChild(layout);var originalDetails=details;details=fields;plain('Company',selected.name);companyStatusField20();field('Company number','Number',selected.companyNumber);field('Group','Group',selected.companyGroup);field('Region','Region',selected.region);field('Country','Country',selected.country);field('Contact person','Contactperson ',selected.contactPerson);field('Contact email','Contactperson e-mail',selected.contactEmail,'email');field('Contact phone','Contactperson phone',selected.contactPhone);languageField('Communication language',' Language communication',selected.communicationLanguage);field('Time zone','Time zone',selected.timeZone);field('Manager email','Manager_Email',selected.managerEmail,'email');field('General comments','Comments',selected.generalComments,'multiline');field('Auditor comments','Auditor comments',selected.auditorComments||'','multiline');details=originalDetails;companyMap()}
if(tab==='scopes'){
 if(!extensionTargetAuditId20){
 var assigned=selected.scopes.filter(function(x){return x.active});
 if(Array.isArray(selected.auditScopeHistory)){
  const known=companyScopesOnRecord(selected);
  const summary=el('section');
  summary.setAttribute('aria-label','Scopes on record');
  summary.style.cssText='padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;margin:0 0 12px';
  const summaryHeading=el('h4','Scopes on record');summaryHeading.style.margin='0 0 6px';
  summary.append(summaryHeading);
  if(known.size){
   const entries=el('ul');entries.style.cssText='margin:0;padding-left:22px';
   for(const [code,sources] of [...known].sort(([a],[b])=>a.localeCompare(b))){
    const item=el('li');item.append(el('strong',code),' · '+sources.join(', '));entries.append(item);
   }
   summary.append(entries);
  }else summary.append(el('span','No registered scopes or audit records for this company.'));
  details.append(summary);
 }else if(productionFirestoreOnly20){
  plain('Scopes on record','Audit scope history is temporarily unavailable.');
 }
 plain(productionFirestoreOnly20?'Registered active scopes':'Assigned active scopes',assigned.length+' of '+companyCatalog.length+' available');
 var toolbar=el('div');toolbar.style.cssText='display:flex;gap:10px;align-items:center;margin:10px 0';var showInactive=el('button','Show inactive company scopes');showInactive.type='button';toolbar.appendChild(showInactive);var addLabel=el('label','Add scope '),addSelect=el('select'),emptyScope=el('option','Select available scope…');emptyScope.value='';addSelect.appendChild(emptyScope);companyCatalog.filter(function(c){return c.active&&!c.archived&&!selected.scopes.some(function(x){return x.scopeCode===c.scopeCode})}).sort(function(a,b){return a.displayName.localeCompare(b.displayName)}).forEach(function(c){var o=el('option',c.displayName||c.scopeCode);o.value=c.scopeCode;addSelect.appendChild(o)});addSelect.onchange=function(){var code=addSelect.value;addSelect.value='';if(code){
  if(draftScopeCode&&draftScopeCode!==code)incompleteAuditDrafts.delete(draftScopeCode);
  draftScopeCode=code;draw(showInactive.dataset.expanded==='yes')
 }};addLabel.appendChild(addSelect);toolbar.appendChild(addLabel);details.appendChild(toolbar);
 var draftScopeCode='';
 addLabel.hidden=!isManagerGrid20();
 function auditScopeCodes(row){
  var values=row.scopesText?String(row.scopesText).split(','):Array.isArray(row.scopes)?row.scopes:[];
  return values.map(function(item){return String(typeof item==='string'?item:item.scopeCode||item.displayName||'').trim()}).filter(Boolean)
 }
 function addAuditControls(cell,scopeCode,open,hoursInput){
  if(!isManagerGrid20())return;
  var saved=savedAudits?.get(scopeCode);
  if(saved){cell.append(' · ',el('span',saved));return}
  var sameCompany=all.filter(function(row){return (row.companyUid||row.companyUID)===selected.companyUid&&row.auditId});
  if(sameCompany.some(function(row){return auditScopeCodes(row).some(function(code){return code.toUpperCase()===scopeCode.toUpperCase()})})){
   cell.append(' · Audit already in grid');return
  }
  var button=el('button','Add to audit');button.type='button';cell.append(' ',button);
  button.onclick=function(){
   button.hidden=true;
   var form=el('div');form.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px';
   var current=pending['assign:'+scopeCode],destination=el('select'),from=el('input'),through=el('input');
   var bodyChoice=productionFirestoreOnly20?el('select'):null;
   var bodyLabel=bodyChoice?el('label','Certification body '):null;
   if(bodyChoice){
    bodyChoice.append(new Option('Use registered certification body',''));
    bodyLabel.append(bodyChoice);
    fetch('/api/v1/manager/scopes',{credentials:'same-origin',cache:'no-store'}).then(async function(response){
     const result=await response.json();
     if(!response.ok||!result.ok)throw Error('SCOPE_CERTIFICATION_BODIES_UNAVAILABLE');
     for(const body of result.certificationBodies||[]){
      if(body.active)bodyChoice.append(new Option(body.displayName||body.certificationBodyId,body.certificationBodyId));
     }
     if(current?.certificationBodyId)bodyChoice.value=current.certificationBodyId;
     updateDraft()
    }).catch(function(error){
     console.warn('[AMS_COMPANY_SCOPE_CB]',error);
     bodyChoice.options[0].textContent='Certification bodies could not be loaded';
    });
    bodyChoice.onchange=updateDraft;
   }
   from.type=through.type='date';
   bindRange20(from,through,updateDateRange20);
   destination.setAttribute('aria-label','Audit destination for '+scopeCode);
   var placeholder=el('option','Choose audit destination');placeholder.value='';destination.appendChild(placeholder);
   var add=el('option','Create new audit');add.value='NEW';destination.appendChild(add);
   sameCompany.filter(function(row){return row.statusKey==='PENDING_PLANNING'}).forEach(function(row){
    var title=auditScopeCodes(row).join(' + ')||row.auditId;
    var option=el('option','Add to '+title+' · '+(row.planningWindowFrom||'')+' → '+(row.planningWindowTo||''));
    option.value='EXISTING:'+row.auditId;
    option.dataset.from=row.planningWindowFrom||'';option.dataset.through=row.planningWindowTo||'';
    destination.appendChild(option)
   });
   var fromLabel=el('label','From '),throughLabel=el('label','Through ');
   fromLabel.appendChild(from);throughLabel.appendChild(through);
   if(current){destination.value=current.destination==='NEW'?'NEW':'EXISTING:'+current.sourceAuditId;from.value=current.windowFrom;through.value=current.windowThrough}
   var dismiss=el('button','Cancel');
   dismiss.type='button';
   dismiss.onclick=function(){
    delete pending['assign:'+scopeCode];incompleteAuditDrafts.delete(scopeCode);
    if(hoursInput){draftScopeCode='';draw(showInactive.dataset.expanded==='yes')}
    else{form.remove();button.hidden=false}
    refreshSave()
   };
   function updateDraft(){
    var target=destination.value,newAudit=target==='NEW',source=newAudit?'':target.slice('EXISTING:'.length);
    if(!target||!from.value||!through.value||from.value>through.value||hoursInput&&!hoursInput.validity.valid){
     delete pending['assign:'+scopeCode];incompleteAuditDrafts.add(scopeCode);refreshSave();return
    }
    pending['assign:'+scopeCode]={scopeCode:scopeCode,destination:newAudit?'NEW':'EXISTING',
     sourceAuditId:source,windowFrom:from.value,windowThrough:through.value,
     ...(hoursInput?.value?{customHours:hoursInput.value}:{}),
     ...(bodyChoice?.value?{certificationBodyId:bodyChoice.value}:{})};
    incompleteAuditDrafts.delete(scopeCode);refreshSave()
   }
   destination.onchange=function(){
    var option=destination.selectedOptions[0];
    var start=option?.dataset.from||'';
    if(destination.value==='NEW'){
     var today=new Date();
     start=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
    }
    from.value=start;through.value=option?.dataset.through||'';
    updateDateRange20(from,through,destination.value==='NEW');
    updateDraft()
   };
   from.oninput=through.oninput=updateDraft;
   from.onchange=through.onchange=updateDraft;
   if(hoursInput)hoursInput.addEventListener('input',updateDraft);
   through.min=from.value||'';
   form.append(destination,fromLabel,throughLabel);
   if(bodyLabel)form.append(bodyLabel);
   form.append(dismiss);cell.appendChild(form);updateDraft()
  };
  if(open||pending['assign:'+scopeCode])button.click()
 }
 var tbl=el('table');tbl.style.minWidth='700px';var head=el('thead'),hr=el('tr');['Scope','Active','Default hours','Custom hours','Effective hours','Version','First certification date'].forEach(function(v){hr.appendChild(el('th',v))});head.appendChild(hr);tbl.appendChild(head);var body=el('tbody');tbl.appendChild(body);details.appendChild(tbl);
 function draw(includeInactive){body.replaceChildren();var list=selected.scopes.filter(function(x){return x.active||pending['assign:'+x.scopeCode]||pending['scope:'+x.scopeCode]?.active==='Yes'||includeInactive}).filter(function(x){return x.active||x.unassigned||companyCatalog.some(function(y){return y.scopeCode===x.scopeCode})});list.forEach(function(x){var tr=el('tr');tr.appendChild(el('td',x.scopeCode));var active=el('td'),selector=el('select');['Yes','No'].forEach(function(v){var option=el('option',v);option.value=v;selector.appendChild(option)});selector.value=pending['assign:'+x.scopeCode]||pending['scope:'+x.scopeCode]?(pending['assign:'+x.scopeCode]?'Yes':pending['scope:'+x.scopeCode].active):(x.active?'Yes':'No');selector.disabled=!x.unassigned&&!companyCatalog.some(function(c){return c.scopeCode===x.scopeCode&&c.active&&!c.archived});selector.onchange=function(){var value=selector.value;if(x.unassigned){if(value==='Yes')pending['assign:'+x.scopeCode]={scopeCode:x.scopeCode};else delete pending['assign:'+x.scopeCode]}else if(value===(x.active?'Yes':'No'))delete pending['scope:'+x.scopeCode];else pending['scope:'+x.scopeCode]={scopeCode:x.scopeCode,expected:x.active?'Yes':'No',active:value};if(value==='No')delete pending['hours:'+x.scopeCode];if(hoursInput){hoursInput.disabled=value!=='Yes';if(value==='No')hoursInput.value=x.hoursSource==='SCOPE_DEFAULT'?'':String(x.companyHours||'')}refreshSave()};active.appendChild(selector);tr.appendChild(active);tr.appendChild(el('td',x.defaultHours||'—'));var custom=el('td'),hoursInput=el('input');hoursInput.type='number';hoursInput.min='0.25';hoursInput.max='200';hoursInput.step='0.25';hoursInput.placeholder='Default';hoursInput.style.cssText='width:95px;padding:5px';hoursInput.value=pending['hours:'+x.scopeCode]?pending['hours:'+x.scopeCode].hours:(x.hoursSource==='SCOPE_DEFAULT'?'':x.companyHours||'');hoursInput.disabled=selector.value!=='Yes';hoursInput.title='Optional: leave blank to use the current scope default (unless a governed legacy override exists)';hoursInput.oninput=function(){var value=hoursInput.value,initial=x.hoursSource==='SCOPE_DEFAULT'?'':String(x.companyHours||'');if(value===initial)delete pending['hours:'+x.scopeCode];else if(value===''||Number(value)>=0.25&&Number(value)<=200&&Math.round(Number(value)*4)===Number(value)*4)pending['hours:'+x.scopeCode]={scopeCode:x.scopeCode,hours:value,expected:initial};else {status.textContent='Custom hours must be between 0.25 and 200';delete pending['hours:'+x.scopeCode]}refreshSave()};custom.appendChild(hoursInput);tr.appendChild(custom);tr.appendChild(el('td',pending['hours:'+x.scopeCode]?(pending['hours:'+x.scopeCode].hours||x.defaultHours||'—'):(x.companyHours||x.defaultHours||'—')));var version=el('td',x.currentVersion||'—');if(x.active)addAuditControls(version,x.scopeCode,false);tr.appendChild(version);tr.appendChild(certificationDateCell(x));body.appendChild(tr)});if(draftScopeCode){var draft=el('tr'),scope=companyCatalog.find(function(item){return item.scopeCode===draftScopeCode});var draftHours=el('input'),customCell=el('td'),effectiveCell=el('td');
 draftHours.type='number';draftHours.min='0.25';draftHours.max='200';draftHours.step='0.25';
 draftHours.placeholder='Default';draftHours.style.width='95px';
 draftHours.setAttribute('aria-label','Custom hours for '+draftScopeCode);
 draftHours.value=pending['assign:'+draftScopeCode]?.customHours??'';
 function updateEffectiveHours(){
  effectiveCell.textContent=draftHours.validity.valid&&draftHours.value?draftHours.value:scope?.defaultHours||'—';
  if(!draftHours.validity.valid)draftHours.reportValidity();
 }
 draftHours.addEventListener('input',updateEffectiveHours);updateEffectiveHours();
 customCell.append(draftHours);
 draft.append(el('td',draftScopeCode),el('td','New'),el('td',scope?.defaultHours||'—'),customCell,effectiveCell);
 var action=el('td',scope?.currentVersion||'—');addAuditControls(action,draftScopeCode,true,draftHours);draft.append(action,el('td'));body.appendChild(draft)}if(!list.length&&!draftScopeCode){var tr=el('tr'),td=el('td',includeInactive?'No company scope registrations':'No active company scope registrations');td.colSpan=7;tr.appendChild(td);body.appendChild(tr)}}
 draw(false);showInactive.onclick=function(){var expanded=showInactive.dataset.expanded!=='yes';showInactive.dataset.expanded=expanded?'yes':'no';showInactive.textContent=expanded?'Hide inactive company scopes':'Show inactive company scopes';incompleteAuditDrafts.clear();draw(expanded);refreshSave()};
 }
 var extSection=el('section');extSection.dataset.extensionAuditScopes='yes';extSection.style.cssText='margin-top:8px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;scroll-margin-top:10px';
 extSection.hidden=productionFirestoreOnly20&&!isManagerGrid20();
 var extHeading=el('h3','Audit obligations — extensions');extSection.appendChild(extHeading);
 var extContent=el('div','Loading scope obligations…');extSection.appendChild(extContent);details.appendChild(extSection);
 var extSelectedUid=selected.companyUid,extTargetAuditId=extensionTargetAuditId20,extBusy=false;
 function extCurrent(){return selected&&selected.companyUid===extSelectedUid&&tab==='scopes'&&extContent.isConnected}
 async function extPost(url,body){
  var response=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  var data=await response.json().catch(function(){return null});
  if(!response.ok||!data||data.ok===false)throw Error((data&&data.error)||'HTTP '+response.status);
  return data;
 }
 async function extAction(o,command,button){
  if(extBusy||!extCurrent()||!o||!o.auditId||!o.obligationId||!Number.isSafeInteger(o.revision)||!(command==='apply'?o.canApply:o.canUndo))return;
  if(!window.crypto||typeof window.crypto.randomUUID!=='function'){extContent.textContent='Secure request IDs unavailable. No change performed.';return}
  var requestId=window.crypto.randomUUID();extBusy=true;
  // Only the selected scope changes visually; other scope buttons retain their normal appearance.
  var tr=button&&button.closest('tr'),extensionCell=tr&&tr.cells[3];
  var oldCellText=extensionCell&&extensionCell.textContent,oldButtonText=button&&button.textContent;
  var predictedApplied=command==='apply';
  if(extensionCell){extensionCell.textContent=predictedApplied?'Applied':'Not applied';extensionCell.style.fontWeight='650'}
  if(button){button.textContent=(predictedApplied?'Undo':'EXT')+' · saving…';button.disabled=true;button.setAttribute('aria-busy','true')}
  var info=extContent.querySelector('[data-ext-feedback]');if(info)info.textContent='Updating '+String(o.scopeCode||'scope')+'…';
  var committed=false,verified=false,started=Date.now(),commandMs=null,refreshMs=null;
  try{
   var body={command:command,auditId:o.auditId,companyUid:extSelectedUid,obligationId:o.obligationId,expectedRevision:o.revision,requestId:requestId};
   if(command==='undo')body.extensionTransactionId=o.extensionTransactionId;
   var receipt=await extPost('/api/v1/manager/extension-obligation-command',body);committed=true;
   commandMs=Date.now()-started;
   if(!receipt.operationId)throw Error('EXT_OPERATION_RECEIPT_MISSING');
   if(receipt.direct===true&&receipt.projection==='PROJECTED'){
    verified=true;
    var patch=Object.assign({},receipt.patch||{});
    patch.effectiveExpiry=patch.expiryZ;
    patch.extApplied=patch.extensionApplied;
    patch.planningWindowText=patch.planningWindowFrom&&patch.planningWindowTo?patch.planningWindowFrom+' → '+patch.planningWindowTo:'Separate planning required';
    patch.planningWindow=patch.planningWindowText;
    mergeRowInPlace(o.auditId,patch);(Array.isArray(patch.scopeChanges)?patch.scopeChanges:[{scopeCode:o.scopeCode,extensionApplied:predictedApplied}]).forEach(function(change){updateExtendedScopeCodes20(o.auditId,change.scopeCode,change.extensionApplied===true)});
    if(extCurrent()){var refreshStarted=Date.now();await loadExtObligations();refreshMs=Date.now()-refreshStarted;}
   }else{
    if(info)info.textContent='Committed to Firestore; verifying Sheets projection…';
    var projected=await extPost('/api/v1/manager/extension-reconcile-projection',{operationId:receipt.operationId});
    if(projected.state!=='PROJECTED')throw Error('EXT_PROJECTION_NOT_CONFIRMED');
    verified=true;
    if(extCurrent()){var refreshStarted=Date.now();await loadExtObligations();refreshMs=Date.now()-refreshStarted;}
   }
   if(extCurrent()){var feedback=extContent.querySelector('[data-ext-feedback]');if(feedback)feedback.textContent='EXT '+(command==='undo'?'undone':'applied')+' · verified · '+((Date.now()-started)/1000).toFixed(1)+' s';}
  }catch(e){
   if(extCurrent()){
    if(!committed&&extensionCell){extensionCell.textContent=oldCellText;extensionCell.style.fontWeight=''}
    if(button&&button.isConnected){button.textContent=committed?'Pending verification':oldButtonText;button.disabled=committed;button.removeAttribute('aria-busy')}
    var feedback=extContent.querySelector('[data-ext-feedback]')||el('p');feedback.dataset.extFeedback='yes';
    feedback.textContent=(committed?'Scope commit succeeded; projection requires recovery. Do not resubmit. ':'No scope change confirmed. ')+String(e.message||e);
    extContent.prepend(feedback);
   }
  }finally{
   console.info('[AMS_EXT_CLIENT_TIMING]',JSON.stringify({entry:'dossier',command:command,commandMs:commandMs,refreshMs:refreshMs,totalMs:Date.now()-started,projected:verified}));
   extBusy=false;
   if(button&&button.isConnected)button.removeAttribute('aria-busy');
  }
 }
 function showExtObligations(data){
 if(!extCurrent())return;
 extContent.replaceChildren();
 if(!data.ok||!Array.isArray(data.records)){extContent.textContent='Scope obligations unavailable';return}
 var allowed=['FIRESTORE_VERIFIED','DEV_MODEL_C_DIRECT'].includes(data.mode);
 var info=el('p',allowed?(productionFirestoreOnly20?'Scope-specific EXT/Undo is available for eligible obligations.':'Scope-specific EXT/Undo available in DEV.'):'EXT/Undo currently unavailable for this audit.');
 info.dataset.extFeedback='yes';info.style.cssText='font-size:13px;margin:4px 0 10px;color:'+(allowed?'#166534':'#92400e');extContent.appendChild(info);
 if(!allowed&&data.diagnostics&&data.diagnostics.directWriterGates){
  var failing=Object.entries(data.diagnostics.directWriterGates).filter(function(entry){return entry[1]!==true}).map(function(entry){return entry[0]});
  if(failing.length){
   var diagnostic=el('p','DEV configuration gates blocking EXT: '+failing.join(', '));
   diagnostic.style.cssText='font-size:11px;color:#92400e;margin:0 0 10px 0;overflow-wrap:anywhere';
   extContent.appendChild(diagnostic);
  }
 }
 var visibleRecords=extTargetAuditId?data.records.filter(function(o){return (o.auditIds||[]).includes(extTargetAuditId)}):data.records;
 if(!visibleRecords.length){extContent.appendChild(el('p',extTargetAuditId?'No scope obligations linked to the selected audit.':'No obligations found'));return}
 var outer=el('div');outer.style.cssText='overflow-x:auto;width:100%;max-width:1100px';
 var table=el('table');table.className='ams-ext-obligations20';table.style.cssText='width:100%;max-width:1100px;min-width:0;table-layout:fixed;border-collapse:collapse;font-size:13px';
 var headings=[['Scope','17%'],['Effective expiry','16%'],['Planning window','25%'],['Extension','15%'],['Audit status','15%'],['Actions','12%']];
 var head=el('tr');headings.forEach(function(k){var th=el('th',k[0]);th.style.cssText='text-align:left;padding:8px 9px;border-bottom:2px solid #cbd5e1;width:'+k[1];head.appendChild(th)});table.appendChild(head);
 visibleRecords.forEach(function(o){
  var tr=el('tr');var statuses=(o.auditStatuses||[]).filter(function(x){return !extTargetAuditId||x.auditId===extTargetAuditId}).map(function(x){return /^accepted$/i.test(String(x.status||'').trim())?'Ready':x.status}).join(', ')||'Not linked';
  var cols=[o.scopeCode,o.effectiveExpiry||(o.auditExpiry?'Audit: '+o.auditExpiry+' · scope unverified':'—'),(o.windowFrom||'—')+' – '+(o.windowTo||'—'),o.extensionApplied?'Applied':'Not applied',statuses];
  cols.forEach(function(v,i){var td=el('td',String(v||'—'));td.style.cssText='padding:9px;border-bottom:1px solid #e2e8f0;overflow-wrap:anywhere;white-space:normal;vertical-align:middle';if(i===0){td.style.fontWeight='650';td.title='Obligation '+String(o.obligationId||'')}tr.appendChild(td)});
  var actions=el('td');actions.style.cssText='padding:9px;border-bottom:1px solid #e2e8f0;vertical-align:middle;white-space:nowrap';
  var command=o.canUndo===true?'undo':'apply',eligible=command==='undo'?o.canUndo===true:o.canApply===true,canShow=o.extensionApplied||Number(o.extensionMonths)>0||!!o.auditExpiry&&!o.effectiveExpiry;
  if(command==='apply'&&(isAbcScope20(o.scopeCode)||(o.affectedScopes||[]).some(isAbcScope20)||o.ineligibleReason==='EXT_SCOPE_NOT_EXTENDABLE')){eligible=false;canShow=false}
  if(eligible){var group=(o.affectedScopes||[]).length>1;var button=el('button',group?(command==='undo'?'Undo group':'EXT group'):(command==='undo'?'Undo':'EXT'));button.type='button';button.title=(command==='undo'?'Undo extension for ':'Apply extension for ')+(group?o.affectedScopes.join(' + '):o.scopeCode);button.onclick=function(){extAction(o,command,button)};actions.appendChild(button)}
  else if(canShow){var button=el('button',o.extensionApplied?'Undo':'EXT');button.type='button';button.disabled=true;button.title=o.ineligibleReason||(allowed?'Scope action is ineligible; check status, provenance and revision':'Unavailable until verified Model C migration and writer fencing');button.setAttribute('aria-label',(o.extensionApplied?'Undo':'EXT')+' unavailable: '+button.title);actions.appendChild(button)}
  else actions.textContent='—';
  tr.appendChild(actions);table.appendChild(tr);
 });
 outer.appendChild(table);extContent.appendChild(outer);
}
async function loadExtObligations(){
  if(!extCurrent())return;
  var response=await fetch('/api/v1/manager/company-management/extension-obligations?companyUid='+encodeURIComponent(extSelectedUid)+(extTargetAuditId?'&auditId='+encodeURIComponent(extTargetAuditId):''),{credentials:'same-origin'});
  if(!response.ok)throw Error('HTTP '+response.status);
  var data=await response.json();
  showExtObligations(data);
 }
 if(!extSection.hidden)loadExtObligations().catch(function(){if(extCurrent())extContent.textContent='Extension obligations could not be loaded; no changes were made.'});
 if(!extensionTargetAuditId20){var note=el('p','Activate a scope and enter optional custom hours in one Save all. Without an override the current scope default applies. Existing legacy overrides require governed cutover before removal.');note.style.color='#64748b';details.appendChild(note);}
}
if(tab==='locations'){
 var loc=JSON.parse(selected.locationsRaw||'[]').map(function(x){return Object.assign({},x,{name:x.name===undefined?x.label||'':x.name,active:x.active!==false&&x.active!=='false',hq:x.hq===true||x.isHQ===true||String(x.code).toUpperCase()==='HQ'&&x.active!==false})});
 var initial=selected.locationsRaw||'[]',selectedIndex=0;
 var wrap=el('div');wrap.style.cssText='display:grid;grid-template-columns:minmax(190px,240px) minmax(300px,480px) minmax(260px,1fr);gap:12px;align-items:start;font-size:12px;line-height:1.35;max-width:1250px';var side=el('div'),editor=el('div'),mapPanel=el('div');editor.style.cssText='max-width:650px;min-width:0';mapPanel.style.cssText='min-width:0;position:relative';wrap.append(side,editor,mapPanel);details.appendChild(wrap);
 function changed(){if(String(actorRole).toLowerCase()==='auditor')return;var value=JSON.stringify(loc);if(value===initial)delete pending.Locations_JSON;else pending.Locations_JSON={expected:selected.locationsRaw||'',value:value};refreshSave()}
 var overviewNode=el('div');overviewNode.style.cssText='width:100%;height:300px;border:1px solid #cbd5e1;border-radius:6px';var overviewTitle=el('strong','All active company locations');overviewTitle.style.cssText='display:block;font-size:13px;margin:2px 0 8px';var mapsLink=el('a','Open locations in Google Maps ↗');mapsLink.target='_blank';mapsLink.rel='noopener noreferrer';mapsLink.style.cssText='display:block;margin-top:7px;font-size:12px';mapPanel.append(overviewTitle,overviewNode,mapsLink);
 function refreshOverview(){var pts=loc.filter(function(x){return x.active&&x.gps});mapsLink.hidden=!pts.length;mapsLink.href=pts.length?'https://www.google.com/maps/dir/'+pts.map(function(x){return encodeURIComponent(x.gps)}).join('/')+'/':'https://www.google.com/maps';companyMultiLocationMap(overviewNode,loc,loc[selectedIndex]?.code)}
 function renderLocation(){
 side.replaceChildren();editor.replaceChildren();var title=el('strong','Locations · '+loc.filter(function(y){return y.active}).length+' active');title.style.cssText='display:block;font-size:13px;margin:0 0 7px';side.appendChild(title);
 loc.forEach(function(x,i){var btn=el('button');btn.type='button';btn.style.cssText='display:block;width:100%;text-align:left;margin:4px 0;padding:7px 9px;font-size:12px;border:1px solid '+(i===selectedIndex?'#2563eb':'#cbd5e1')+';border-radius:6px;background:'+(i===selectedIndex?'#eff6ff':'white');var nm=el('strong',(x.hq?'⌂ ':'')+(x.name||x.code||'Unnamed'));nm.style.cssText='display:block;font-size:12px';btn.appendChild(nm);var sub=el('span',[x.city||x.address||x.gps||'No address',x.active?'Active':'Inactive'].join(' · '));sub.style.cssText='display:block;color:#64748b;font-size:11px;margin-top:2px;white-space:normal';btn.appendChild(sub);btn.onclick=function(){selectedIndex=i;renderLocation()};side.appendChild(btn);});
 var x=loc[selectedIndex];if(!x){editor.appendChild(el('p','No locations configured.'));return}
 var header=el('h4',(x.hq?'HQ · ':'')+(x.name||x.code));header.style.cssText='font-size:13px;margin:3px 0 8px';editor.appendChild(header);
 function locField(label,key){var row=el('div');row.style.cssText='display:grid;grid-template-columns:minmax(115px,145px) minmax(0,1fr);gap:8px;align-items:center;padding:3px 0;border-bottom:1px solid #f1f5f9';var caption=el('label',label),input=el('input');input.type='text';input.value=String(x[key]||'');input.disabled=String(actorRole).toLowerCase()==='auditor';input.style.cssText='padding:5px 7px;font-size:13px;border:1px solid #cbd5e1;border-radius:5px;width:100%;box-sizing:border-box';input.oninput=function(){if(String(actorRole).toLowerCase()==='auditor')return;x[key]=input.value;changed();if(['gps','address','postalCode','city','country'].includes(key)){map.replaceChildren(gpsLink(x.gps||[x.address,x.postalCode,x.city,x.country].filter(Boolean).join(', ')))}};row.append(caption,input);editor.appendChild(row);if(key==='gps')input.onchange=refreshOverview;return input}
 locField('Location name','name');plainLocation('Code',x.code);
 function plainLocation(label,value){var row=el('div');row.style.cssText='display:grid;grid-template-columns:minmax(115px,145px) minmax(0,1fr);gap:8px;padding:4px 0;font-size:13px';row.append(el('strong',label),el('span',value||'—'));editor.appendChild(row)}
 locField('Address','address');locField('Postal code','postalCode');locField('City','city');locField('Country','country');var gpsInput=locField('GPS / Google Maps URL','gps');
 var map=el('div');map.style.margin='5px 0';map.appendChild(gpsLink(x.gps||[x.address,x.postalCode,x.city,x.country].filter(Boolean).join(', ')));editor.appendChild(map);
 gpsInput.setAttribute('aria-label','GPS / Google Maps URL');gpsInput.title='Enter coordinates (latitude, longitude) or a Google Maps URL';
 var activeRow=el('div');activeRow.style.cssText='display:flex;gap:12px;align-items:center;margin:8px 0';activeRow.appendChild(el('strong','Active'));var active=el('select');['Yes','No'].forEach(function(v){var o=el('option',v);o.value=v;active.appendChild(o)});active.value=x.active?'Yes':'No';active.disabled=String(actorRole).toLowerCase()==='auditor';active.onchange=function(){if(String(actorRole).toLowerCase()==='auditor')return;x.active=active.value==='Yes';changed();refreshOverview()};activeRow.appendChild(active);
 var hq=el('button',x.hq?'HQ ✓':'Set as HQ');hq.type='button';hq.disabled=String(actorRole).toLowerCase()==='auditor';hq.onclick=function(){if(String(actorRole).toLowerCase()==='auditor')return;loc.forEach(function(y){y.hq=false;y.isHQ=false});x.hq=true;x.active=true;changed();renderLocation()};activeRow.appendChild(hq);editor.appendChild(activeRow);
 var comment=locField('Location comment','comment');comment.title='Optional internal location note';refreshOverview();
 }
 renderLocation();
}
if(tab==='planning'){
 if(devPlanningPortal20&&String(actorRole).toLowerCase()==='manager'){
  details.append(scopeConstraintEditor20('criticalMonths',selected.companyUid),scopeConstraintEditor20('criticalPeriod',selected.companyUid));
 }
 var monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],original=selected.preferredAuditMonths||'',current=new Set(original.split(',').map(function(x){return x.trim()}).filter(Boolean));
 var monthBox=el('div');monthBox.style.cssText='display:grid;grid-template-columns:repeat(6,minmax(55px,1fr));gap:7px;max-width:550px';
 monthNames.forEach(function(m){var label=el('label'),cb=el('input');cb.type='checkbox';cb.checked=current.has(m);cb.onchange=function(){if(cb.disabled)return;if(cb.checked)current.add(m);else current.delete(m);var value=monthNames.filter(function(n){return current.has(n)}).join(',');if(value===original)delete pending.Preferred_Audit_Months;else pending.Preferred_Audit_Months={expected:original,value:value};refreshSave()};label.append(cb,document.createTextNode(' '+m));monthBox.appendChild(label)});line('Preferred audit months',monthBox);
 var dayCodes=['Mo','Tu','We','Th','Fr','Sa','Su'],dayOriginal=selected.planningLimitationsDays||'',daysSelected=new Set(dayOriginal.split(',').map(function(x){return x.trim()}).filter(Boolean)),dayBox=el('div');dayBox.style.cssText='display:flex;flex-wrap:wrap;gap:12px';
 dayCodes.forEach(function(day){var label=el('label'),check=el('input');check.type='checkbox';check.checked=daysSelected.has(day);check.onchange=function(){if(check.checked)daysSelected.add(day);else daysSelected.delete(day);var value=dayCodes.filter(function(x){return daysSelected.has(x)}).join(', ');if(value===dayOriginal)delete pending['Audit planning limitations - days'];else pending['Audit planning limitations - days']={expected:dayOriginal,value:value};refreshSave()};label.append(check,document.createTextNode(' '+day));dayBox.appendChild(label)});var rowDays=line('Unavailable weekdays ⓘ',dayBox);rowDays.title='Tick weekdays on which the company CANNOT receive audits.';rowDays.querySelector('label').title=rowDays.title;
 var hoursOriginal=selected.planningLimitationsHours||'',hoursWrap=el('div');hoursWrap.style.cssText='display:flex;gap:7px;align-items:center;flex-wrap:wrap';
 var match=/^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(hoursOriginal),start=el('select'),end=el('select');
 var slots=[];for(var minute=480;minute<=1080;minute+=15)slots.push(String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0'));
 function options(input,values,existing){input.replaceChildren();var blank=el('option','—');blank.value='';input.appendChild(blank);values.forEach(function(v){var o=el('option',v);o.value=v;input.appendChild(o)});if(existing&&!values.includes(existing)){var legacy=el('option',existing+' (existing)');legacy.value=existing;input.appendChild(legacy)}input.style.cssText='padding:6px;font-size:13px;max-width:110px'}
 options(start,slots.slice(0,-1),match&&match[1]);start.value=match?match[1]:'';
 function endOptions(previousEnd){
  var minimum=start.value;
  var available=slots.filter(function(value){return !minimum||value>minimum});
  var validPreviousEnd=previousEnd&&(!minimum||previousEnd>minimum)?previousEnd:'';
  options(end,available,validPreviousEnd);
  end.value=validPreviousEnd||(minimum?available[0]||'':'');
 }
 endOptions(match?match[2]:'');
 function hoursChanged(){var value=start.value&&end.value?start.value+'-'+end.value:'';if(start.value&&!end.value||!start.value&&end.value||start.value&&end.value&&start.value>=end.value){hoursError.textContent='Select valid start and end times';delete pending['Audit planning limitations - hours'];refreshSave();return}hoursError.textContent='';if(value===hoursOriginal)delete pending['Audit planning limitations - hours'];else pending['Audit planning limitations - hours']={expected:hoursOriginal,value:value};refreshSave()}
 start.onchange=function(){endOptions(end.value);hoursChanged()};end.onchange=hoursChanged;
 var hoursError=el('span');hoursError.style.color='#b91c1c';hoursWrap.append(start,document.createTextNode('to'),end,hoursError);
 var rowHours=line('Available audit hours ⓘ',hoursWrap);rowHours.title='Select the hours in which the company CAN receive audits. End time is always later than start time.';rowHours.querySelector('label').title=rowHours.title;
}
if(tab==='governance'){
 plain('Data quality',selected.warnings.length?selected.warnings.join(', '):'No location warnings');
 var rawExclusions=selected.auditorExclusions||'',chosen=new Set();
 try{var parsed=JSON.parse(rawExclusions||'[]');(Array.isArray(parsed)?parsed:parsed.exclusions||parsed.items||[]).forEach(function(v){var email=typeof v==='string'?v:v&&(v.auditorEmail||v.email||v.auditor||v.userEmail);if(email)chosen.add(String(email).toLowerCase())})}catch(e){rawExclusions.split(/[;,|\\n]/).forEach(function(v){if(v.trim().includes('@'))chosen.add(v.trim().toLowerCase())})}
 var holder=el('div');holder.style.cssText='display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:13px';
 var known=new Set(activeAuditors.map(function(a){return a.email}));
 activeAuditors.forEach(function(a){var label=el('label'),cb=el('input');cb.type='checkbox';cb.checked=chosen.has(a.email);cb.onchange=function(){if(cb.checked)chosen.add(a.email);else chosen.delete(a.email);var value=JSON.stringify(Array.from(chosen).sort());if(value===rawExclusions||(!chosen.size&&!rawExclusions))delete pending.Auditor_Exclusions;else pending.Auditor_Exclusions={expected:rawExclusions,value:value};refreshSave()};label.append(cb,document.createTextNode(' '+a.name));label.title=a.email;holder.appendChild(label)});
 var unknown=Array.from(chosen).filter(function(email){return !known.has(email)});if(unknown.length){var note=el('span','Existing exclusions not in active list: '+unknown.join(', '));note.style.color='#b45309';holder.appendChild(note)}
 if(!activeAuditors.length)holder.appendChild(el('span','No active auditors available'));
 holder.title='Selected auditors cannot be assigned to new audits at this company. Existing historical assignments are unchanged.';
 var exclusionRow=line('Auditor exclusions ⓘ',holder);var exclusionLabel=exclusionRow.querySelector('label');exclusionLabel.title=holder.title;exclusionLabel.style.cursor='help';var exclusionIcon=el('span','ⓘ');exclusionIcon.title=holder.title;exclusionIcon.setAttribute('aria-label',holder.title);exclusionIcon.style.cssText='cursor:help;margin-left:4px';exclusionLabel.textContent='Auditor exclusions';exclusionLabel.appendChild(exclusionIcon);
 plain('Pending changes','Governed auditor proposals are not yet connected');
}
if(!extensionTargetAuditId20)saveBar();if(String(actorRole).toLowerCase()==='auditor'){
 const writable=new Set(['Contactperson ','Contactperson e-mail','Contactperson phone','Auditor comments']);
 details.querySelectorAll('input,textarea,select').forEach(function(control){
   var field=control.dataset.companyField;
   control.disabled=tab==='company'?!writable.has(field):tab==='planning'?!((control.type==='checkbox'&&(['Mo','Tu','We','Th','Fr','Sa','Su','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].some(function(day){return (control.parentElement?.textContent||'').trim()===day})))||(control===start||control===end)):true;
 });
 details.querySelectorAll('button').forEach(function(control){if(control.textContent==='Set as HQ'||control.textContent==='HQ ✓'||control.textContent==='Show inactive company scopes'||control.textContent==='Hide inactive company scopes'||control.textContent==='Add scope')control.disabled=true});
 var st=document.getElementById('companyManagement20SaveStatus');if(st)st.textContent=tab==='company'?'Contact details and Auditor comments save directly':tab==='planning'?'Unavailable weekdays and available hours save directly':'Read-only · structural updates require Manager approval';var saveControl=document.getElementById('companyManagement20Save'),discardControl=document.getElementById('companyManagement20Discard');if(saveControl)saveControl.hidden=tab!=='company'&&tab!=='planning';if(discardControl)discardControl.hidden=tab!=='company'&&tab!=='planning';
}}
function companyScopesOnRecord(company){
 const scopes=new Map(company.scopes.filter(scope=>scope.active).map(({scopeCode})=>[scopeCode,['Registered assignment']]));
 for(const {scopeCode,openAudit,completedAudit} of company.auditScopeHistory??[]){
  if(!scopeCode||(!openAudit&&!completedAudit))continue;
  const sources=scopes.get(scopeCode)??[];
  if(openAudit)sources.push('Open audit');
  if(completedAudit)sources.push('Completed audit');
  scopes.set(scopeCode,sources);
 }
 return scopes;
}
function render(){
 const query=extensionTargetCompanyUid20?'':search.value.trim().toLowerCase();
 const mode=extensionTargetCompanyUid20?'all':filter.value;
 const labels=new Map(companyCatalog.map(scope=>[scope.scopeCode,scope.displayName||scope.scopeCode]));
 const result=document.createDocumentFragment();
 let shown=0;
 for(const company of companies){
  if(extensionTargetCompanyUid20&&company.companyUid!==extensionTargetCompanyUid20)continue;
  if(mode==='active'&&company.status.toLowerCase()!=='active'||mode==='attention'&&!company.warnings.length)continue;
  const scopes=[...companyScopesOnRecord(company)].sort(([a],[b])=>a.localeCompare(b));
  if(query&&![company.name,company.companyNumber,company.region,company.country,
    ...scopes.flatMap(([code])=>[code,labels.get(code)])].join(' ').toLowerCase().includes(query))continue;

  const row=el('tr'),nameCell=el('td'),button=el('button',company.name);
  button.type='button';
  button.className='company-name-link';
  button.onclick=function(){
   if(Object.keys(pending).length){status.textContent='Save changes before switching company';return}
   selected=company;tab='company';renderDossier();dossier.scrollIntoView({block:'nearest',behavior:'smooth'});
  };
  nameCell.append(button);
  if(company.warnings.length){
   const indicator=el('span',' ⚠');
   indicator.title=company.warnings.join(', ');
   indicator.style.color='#b45309';
   nameCell.append(indicator);
  }
  const scopeCell=el('td');
  const current=[],past=[];
  for(const [code,sources] of scopes){
   const label=el('span',labels.get(code)||code);
   label.title=sources.join(', ');
   (sources.length===1&&sources[0]==='Completed audit'?past:current).push(label);
  }
  const appendScopes=(container,items)=>items.forEach((item,index)=>container.append(index?', ':'',item));
  appendScopes(scopeCell,current);
  if(past.length){
   const history=el('div','Past audits: ');
   history.style.color='#475569';
   appendScopes(history,past);
   scopeCell.append(history);
  }
  if(!scopes.length){
   scopeCell.textContent='—';
   if(productionFirestoreOnly20&&!Array.isArray(company.auditScopeHistory))scopeCell.title='Audit scope history is temporarily unavailable';
  }
  const locality=[...new Set([company.region,company.country].filter(Boolean))].join(' · ');
  const locations=el('td',company.activeLocationCount),state=el('td',company.status);
  locations.style.textAlign=state.style.textAlign='center';
  row.append(nameCell,el('td',company.companyNumber||'—'),scopeCell,el('td',locality||'—'),locations,state);
  result.append(row);
  shown++;
 }
 rows.replaceChildren(result);
 status.textContent=extensionTargetCompanyUid20?'':shown+' / '+companies.length+' companies';
}
async function load(uid,savedAudits){var response=await fetch(String(actorRole).toLowerCase()==='auditor'?'/api/v1/auditor/company-management':'/api/v1/manager/company-management',{credentials:'same-origin'}),result=await response.json();if(!response.ok||!result.ok)throw Error(result.detail||result.error||'COMPANY_READ_FAILED');companies=result.companies||[];companyCatalog=result.scopeCatalog||[];activeAuditors=result.activeAuditors||[];if(uid){selected=companies.find(function(x){return x.companyUid===uid})||null;if(selected)renderDossier(savedAudits)}render()}
open.onclick=function(){if(!['manager','auditor'].includes(String(actorRole).toLowerCase()))return;extensionTargetCompanyUid20='';extensionTargetAuditId20='';extCompanyFocus20();document.getElementById('scopeManagement20Panel').hidden=true;panel.hidden=false;load().catch(function(e){status.textContent=e.message})};
window.addEventListener('ams:open-planning-evidence',async function(event){
 if(!devPlanningPortal20||String(actorRole).toLowerCase()!=='manager')return;
 panel.hidden=false;tab='planning';
 try{
  await load(event.detail);
  if(!selected){status.textContent='Company not found';return;}
  dossier.scrollIntoView({block:'start'});
 }catch(error){status.textContent=error.message;}
});
window.addEventListener('ams:open-certificate-company',async function(event){
 var row=event.detail,uid=row.certificateCompanyUid;
 if(!isManagerGrid20())return;
 panel.hidden=false;
 if(Object.keys(pending).length){status.textContent='Save Company changes before switching company';return}
 if(!uid){status.textContent='The selected audit has no verified company identity.';return}
 extensionTargetAuditId20='';extensionTargetCompanyUid20='';extCompanyFocus20();
 document.getElementById('scopeManagement20Panel').hidden=true;
 try{
  await load();
  var matches=companies.filter(function(company){return company.companyUid===uid});
  if(matches.length!==1)throw Error('Company not found');
  selected=matches[0];tab='scopes';renderDossier();
  dossier.scrollIntoView({block:'start'});
  openCertificateDecision20(row);
 }catch(error){status.textContent=error.message}
});
window.addEventListener('ams:refresh-certificate-company',function(event){
 if(!panel.hidden&&selected?.companyUid===event.detail)
  load(event.detail).catch(function(error){status.textContent=error.message});
});
window.addEventListener('ams:open-company-scopes',async function(event){
 if(String(actorRole).toLowerCase()!=='manager')return;
 var d=event.detail||{},uid=String(d.companyUid||'').trim(),companyName=String(d.companyName||'').trim(),auditId=String(d.auditId||'').trim();
 if(!auditId||!uid){panel.hidden=false;status.textContent='Extensions requires the selected audit and canonical Company UID. No scope actions were opened.';return}
 if(Object.keys(pending).length){status.textContent='Save Company changes before opening another company';panel.hidden=false;return}
 document.getElementById('scopeManagement20Panel').hidden=true;panel.hidden=false;selected=null;tab='scopes';extensionTargetCompanyUid20='';extensionTargetAuditId20=auditId;extCompanyFocus20();
 status.textContent='Opening extensions…';
 try{
  await load();
  var matches=companies.filter(function(c){return String(c.companyUid||'').trim()===uid});
  if(matches.length!==1||!String(matches[0].companyUid||'').trim()){status.textContent='The audit company cannot be resolved uniquely. No scope actions were opened.';return}
  extensionTargetCompanyUid20=String(matches[0].companyUid).trim();
  selected=matches[0];render();renderDossier();
  var extensions=details.querySelector('[data-extension-audit-scopes]');
  (panel.querySelector('h2')||extensions||dossier).scrollIntoView({block:'start',behavior:'auto'});
 }catch(e){status.textContent='Company scopes unavailable: '+e.message}
});close.onclick=function(){if(Object.keys(pending).length){status.textContent='Save changes before closing';return}panel.hidden=true;extensionTargetAuditId20='';extensionTargetCompanyUid20='';extCompanyFocus20()};search.oninput=render;filter.onchange=render;document.querySelectorAll('[data-company-tab]').forEach(function(b){b.onclick=function(){if(String(actorRole).toLowerCase()==='auditor'&&b.dataset.companyTab==='governance')return;if(Object.keys(pending).length){status.textContent='Save changes before switching tab';return}tab=b.dataset.companyTab;renderDossier()}});
})();

(function(){
const trigger=document.getElementById('auditorManagement20'),panel=document.getElementById('auditorManagement20Panel'),close=document.getElementById('auditorManagement20Close'),search=document.getElementById('auditorManagement20Search'),filter=document.getElementById('auditorManagement20Filter'),rows=document.getElementById('auditorManagement20Rows'),status=document.getElementById('auditorManagement20Status'),dossier=document.getElementById('auditorManagement20Dossier');
let auditors=[],scopeCatalog=[],hasUnsavedAuditorChanges=()=>false;
async function auditorJson(response){const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{throw Error(response.status===429||/rate exceeded/i.test(raw)?'SERVICE_RATE_LIMITED_RETRY':'SERVICE_NON_JSON_RESPONSE_'+response.status)}return data}
function el(tag,content){const node=document.createElement(tag);if(content!==undefined)node.textContent=String(content);return node}
function auditorAuditLabel(item){const company=String(item.company||item.companyName||'Company unavailable');const scope=Array.isArray(item.scopes)?item.scopes.join(', '):String(item.scopeCode||item.scope||'Scope unavailable');return company+' · '+scope}
function auditorExclusionReason(reason){const labels={AUDITOR_NOT_HARD_QUALIFIED:'Not qualified for the required scope',AUDITOR_EXCLUDED_FOR_COMPANY:'Excluded for this company',AUDITOR_INACTIVE:'Auditor inactive',AUDITOR_NOT_ACTIVE:'Auditor inactive',ROTATION_CONFLICT:'Rotation restriction',AUDITOR_ROTATION_CONFLICT:'Rotation restriction',AUDITOR_UNAVAILABLE:'Unavailable on planned date',AUDITOR_NOT_AVAILABLE:'Unavailable on planned date'};return labels[String(reason)]||String(reason).replaceAll('_',' ').toLowerCase()}
function auditorExcludedSummary(items){return(items||[]).map(x=>x.name+': '+(x.reasons||[]).map(reason=>reason==='AUDITOR_NOT_HARD_QUALIFIED'&&x.missingScopes?.length?'Missing qualification: '+x.missingScopes.join(', '):auditorExclusionReason(reason)).join('; ')).join('\n')}
function showAuditor(a,initialPage='Profile'){
 if(hasUnsavedAuditorChanges()&&!window.confirm('Discard unsaved auditor profile changes?'))return;
 dossier.hidden=false;dossier.replaceChildren();dossier.appendChild(el('h3',a.name)); let pending={},currentPage='Profile',saving=false;hasUnsavedAuditorChanges=()=>Object.keys(pending).length>0||saving;
 const actions=el('div'),save=el('button','Save all'),discard=el('button','Discard changes'),feedback=el('span','All changes saved');
 actions.style.cssText='display:flex;align-items:center;gap:10px;margin:10px 0';feedback.setAttribute('role','status');save.type='button';discard.type='button';actions.append(save,discard,feedback);
 const tabs=el('div');tabs.style.cssText='display:flex;gap:8px;margin:12px 0';
 const content=el('div');dossier.append(tabs,actions,content);const transferSection=el('div');transferSection.style.cssText='margin-top:18px;border-top:1px solid #ddd;padding-top:12px';content.after(transferSection);transferSection.hidden=true;if(a.qualificationConflictCount){const transfers=el('details');transfers.style.cssText='padding:8px 0';const summary=el('summary','⚠ '+a.qualificationConflictCount+' qualification conflict(s) · Review and transfer audits');summary.style.cssText='cursor:pointer;font-weight:600;color:#b91c1c;padding:8px 0';transfers.appendChild(summary);transfers.appendChild(el('p','Choose a qualified colleague per audit. Availability is not confirmed.'));(a.qualificationConflicts||[]).forEach(item=>{if(!item.auditId)return;const line=el('div');line.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:7px 0';const auditLabel=el('span','Loading company and scope… · '+item.status);line.appendChild(auditLabel);const choice=el('select');choice.appendChild(new Option('Select qualified colleague',''));choice.disabled=true;let transferCandidates;fetch(transferCandidatesUrl20(item.auditId,a),{credentials:'same-origin'}).then(async response=>{const data=await auditorJson(response);if(!response.ok||!data.ok)throw Error(data.error||'CANDIDATE_CHECK_FAILED');transferCandidates=data;auditLabel.textContent=data.company+' · '+data.scopes.join(', ')+' · '+item.status;choice.replaceChildren(new Option(data.eligible.length?'Select eligible colleague':'No eligible colleagues',''));data.eligible.forEach(x=>choice.appendChild(new Option(x.name+' ('+x.email+')'+(x.planningWarnings?.length?' ⚠ date restriction':''),x.email)));const warning=el('span');warning.style.cssText='color:#b45309;font-size:12px';line.appendChild(warning);const updateWarning=()=>{const selected=data.eligible.find(x=>x.email===choice.value);warning.textContent=selected?.planningWarnings?.length?'⚠ Audit date invalid: not before '+selected.planningWarnings.map(x=>x.replace('MIN_INTERVAL_HARD_BLOCK_','')).join(', ')+'. Transfer allowed after explicit confirmation; audit date must be corrected before approval.':'';transfer.disabled=!selected};choice.onchange=updateWarning;choice.disabled=!data.eligible.length;transfer.disabled=true;choice.title=auditorExcludedSummary(data.excluded);const excluded=(data.excluded||[]).filter(x=>x.name==='David Pastor'||x.email==='david@agriqa.es');if(excluded.length){const reason=el('span','David Pastor unavailable: '+auditorExcludedSummary(excluded));reason.style.cssText='color:#b91c1c;font-size:12px';line.appendChild(reason)}}).catch(e=>{auditLabel.textContent='Candidate check unavailable: '+e.message;choice.disabled=true;transfer.disabled=true});line.appendChild(choice);const transfer=el('button','Transfer → Pending Planning');transfer.type='button';transfer.disabled=true;line.appendChild(transfer);transfer.onclick=async()=>{if(!choice.value)return;if(!window.confirm('Transfer '+auditorAuditLabel(item)+' to '+choice.value+'? Existing bookings are kept when the new auditor can take the booked slots.'))return;transfer.disabled=true;try{const response=await submitTransfer20(transferRequest20(item,a,choice.value,transferCandidates,'Qualification conflict reassignment'));const result=await auditorJson(response);if(!response.ok||!result.ok){if(result.error==='TRANSFER_STALE_STATUS'){const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),fresh=await auditorJson(rr);if(rr.ok&&fresh.ok){auditors=fresh.rows||[];scopeCatalog=fresh.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications')}throw Error('Audit status changed to '+(result.current||'another status')+'. List refreshed; review before retrying.')}throw Error(result.error||'TRANSFER_FAILED')}const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),data=await auditorJson(rr);if(!rr.ok||!data.ok)throw Error('TRANSFER_REFRESH_FAILED');auditors=data.rows||[];scopeCatalog=data.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');const st=document.querySelector('#auditorManagement20Dossier [role=status]');if(st)st.textContent='Transferred · Pending Planning · availability unverified'}catch(e){transfer.disabled=false;window.alert('Transfer not confirmed: '+e.message)}};transfers.appendChild(line)});transferSection.appendChild(transfers)}
 function refresh(){save.disabled=saving||!Object.keys(pending).length;discard.disabled=saving||!Object.keys(pending).length;if(!saving)feedback.textContent=Object.keys(pending).length?Object.keys(pending).length+' unsaved changes':'All changes saved'}
 function stage(key,original,value){if(value===String(original??''))delete pending[key];else pending[key]={expected:String(original??''),value};refresh()}
 function row(label,value){const line=el('div');line.style.cssText='display:grid;grid-template-columns:minmax(140px,220px) minmax(240px,1fr);gap:12px;padding:7px 0;border-bottom:1px solid #edf0f4';line.append(el('strong',label),el('span',value||'—'));content.appendChild(line)}
 function editable(label,key,value){const line=el('div'),input=el('input');line.style.cssText='display:grid;grid-template-columns:minmax(140px,220px) minmax(240px,1fr);gap:12px;padding:7px 0;border-bottom:1px solid #edf0f4';input.value=String(value??'');input.setAttribute('aria-label',label);input.style.cssText='padding:6px;max-width:620px;width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:5px';input.oninput=()=>stage(key,value,input.value);line.append(el('strong',label),input);content.appendChild(line)}
 const pages=staffReadOnly?['Profile','Availability Defaults','History']:['Profile','Qualifications','Availability Defaults','History'];
 function draw(page){currentPage=page;content.replaceChildren();transferSection.hidden=page!=='Qualifications';Array.from(tabs.children).forEach(x=>x.setAttribute('aria-pressed',String(x.textContent===page)));
  if(page==='Profile'&&staffReadOnly){
   row('E-mail',a.email);
   row('Role',a.role);
   row('Status',a.active?'Active':'Inactive');
   editable('Area','Area',a.area);
   editable('Telephone','Mobile telephone',a.phone);
  }else if(page==='Profile'){
 const identityNote=el('p','Identity and status changes are Manager-governed; linked audits are checked before saving.');content.appendChild(identityNote);
 const identity=el('div');identity.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0';const nameInput=el('input'),emailInput=el('input');nameInput.value=a.name;emailInput.type='email';emailInput.value=a.email;nameInput.placeholder='Auditor name';emailInput.placeholder='E-mail';identity.append(nameInput,emailInput);const updateIdentity=el('button','Save identity');updateIdentity.type='button';identity.appendChild(updateIdentity);content.appendChild(identity);
 const identityMessage=el('p');identityMessage.setAttribute('role','status');content.appendChild(identityMessage);const emailPolicy=el('p','Auditor_UID and historical email versions are managed in DEV.');emailPolicy.style.cssText='font-size:12px;color:inherit';content.appendChild(emailPolicy);
 updateIdentity.onclick=async()=>{if(emailInput.value.trim().toLowerCase()===a.email.trim().toLowerCase()&&nameInput.value===a.name){identityMessage.textContent='No identity changes to save';return}if(!window.confirm('Request auditor identity change? Historical references and access credentials will be checked.'))return;updateIdentity.disabled=true;try{const resp=await fetch('/api/v1/manager/auditor-management/identity/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,name:a.name,newEmail:emailInput.value,newName:nameInput.value})}),result=await auditorJson(resp);if(!resp.ok||!result.ok){if(result.error==='AUDITOR_EMAIL_CHANGE_WRITE_DISABLED')throw Error('Email transition validated; controlled DEV activation is still pending. No changes saved.');if(result.error==='AUDITOR_UID_IDENTITY_NOT_READY')throw Error('UID identity readiness checks failed. No changes saved.');if(result.error==='AUDITOR_EMAIL_TRANSITION_REJECTED')throw Error('Email transition rejected: '+(result.reason||'identity conflict')+'. No changes saved.');if(result.error==='AUDITOR_NAME_REKEY_REQUIRES_REFERENCE_MIGRATION')throw Error('Name change requires a controlled migration of linked audit references. No changes were saved.');throw Error(result.error||'IDENTITY_SAVE_FAILED')}identityMessage.textContent='Identity saved';await load();const current=auditors.find(x=>x.email===result.newEmail)||a;showAuditor(current)}catch(e){identityMessage.textContent='Identity not saved: '+e.message;updateIdentity.disabled=false}};
 const activeRow=el('div');activeRow.style.cssText='margin:12px 0';activeRow.appendChild(el('strong','Active: '));const toggle=el('input');toggle.type='checkbox';toggle.checked=a.active;activeRow.appendChild(toggle);activeRow.appendChild(el('span',' '+(a.active?'Active':'Inactive')));const activeNote=el('span');activeNote.style.marginLeft='12px';activeRow.appendChild(activeNote);content.appendChild(activeRow);
 toggle.onchange=async()=>{
 const desired=toggle.checked;if(!window.confirm((desired?'Activate':'Inactivate')+' '+a.name+'?')){toggle.checked=a.active;return}toggle.disabled=true;
 async function apply(confirmedAuditIds){const resp=await fetch('/api/v1/manager/staff',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({command:'active',email:a.email,expected:a.active,active:desired,confirmedAuditIds})});return{res:resp,data:await auditorJson(resp)}}
 try{let result=await apply(undefined);
 if(result.data.error==='AUDITOR_INACTIVATION_REQUIRES_CONFIRMATION'){
  const affected=result.data.impacted||[];const detail=affected.map(x=>auditorAuditLabel(x)+' · '+x.status).join('\n');
  if(!window.confirm(affected.length+' assigned/preassigned audits will need attention:\n'+detail+'\n\nInactivate this auditor and retain existing assignments with conflict alerts?')){toggle.checked=a.active;toggle.disabled=false;return}
  result=await apply(affected.map(x=>x.auditId))
 }
 if(!result.res.ok||!result.data.ok)throw Error(result.data.error||'SAVE_FAILED');
 await load();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');
 }catch(e){toggle.checked=a.active;toggle.disabled=false;activeNote.textContent='Not saved: '+e.message}
};
 const roleLine=el('div');roleLine.style.cssText='display:flex;align-items:center;gap:10px;margin:8px 0';roleLine.appendChild(el('strong','Role'));const roleSelect=el('select');['Auditor','Manager'].forEach(v=>{const o=el('option',v);o.value=v;roleSelect.appendChild(o)});roleSelect.value=a.role;roleLine.appendChild(roleSelect);const roleSave=el('button','Change role');roleSave.type='button';roleLine.appendChild(roleSave);const roleMessage=el('span');roleLine.appendChild(roleMessage);content.appendChild(roleLine);
 roleSave.onclick=async()=>{if(roleSelect.value===a.role)return;if(!window.confirm('Change role for '+a.name+'? Open audit assignments and privileged access will be checked.'))return;roleSave.disabled=true;try{const resp=await fetch('/api/v1/manager/auditor-management/role/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,expected:a.role,role:roleSelect.value})}),result=await auditorJson(resp);if(!resp.ok||!result.ok){if(result.error==='ROLE_CHANGE_REQUIRES_ASSIGNMENT_REVIEW'){roleMessage.textContent='Role unchanged · '+(result.impactedAuditIds||[]).length+' open assignments must be resolved first. Review Qualifications → Transfer audits. Manager role also requires separate authorization.';roleMessage.style.color='#b91c1c';roleSelect.value=a.role;roleSave.disabled=false;return}if(result.error==='MANAGER_ROLE_GRANT_REQUIRES_SEPARATE_AUTHORIZATION'){roleMessage.textContent='Role unchanged · granting Manager access requires separate authorization.';roleMessage.style.color='#b91c1c';roleSelect.value=a.role;roleSave.disabled=false;return}throw Error(result.error||'ROLE_SAVE_FAILED')}await load();showAuditor(auditors.find(x=>x.email===a.email)||a)}catch(e){roleSelect.value=a.role;roleMessage.textContent='Not saved: '+e.message;roleSave.disabled=false}};editable('Area','Area',a.area);editable('Time zone','Default time zone',a.timezone);editable('Home base','Default departure from',a.homeBase);editable('Telephone','Mobile telephone',a.phone);row('Future audits',a.futureAudits)}
  else if(page==='Qualifications'){content.appendChild(el('p','Toggle a qualification to review assignment impact and confirm. Removing a qualification requires review of affected audits. Existing assignments remain visible for correction.'));scopeCatalog.forEach(sc=>{const label=el('label');label.style.cssText='display:block;padding:5px 0';const check=el('input');check.type='checkbox';check.checked=a.qualifications.includes(sc.code);check.onchange=async()=>{const original=a.qualifications.includes(sc.code),desired=check.checked;const priorPanel=label.nextElementSibling;if(priorPanel&&priorPanel.classList.contains('auditor-impact-result'))priorPanel.remove();check.disabled=true;let impact=null;try{if(desired&&!original){if(!window.confirm('Add qualification '+sc.code+' for '+a.name+'?')){check.checked=original;return}const sr=await fetch('/api/v1/manager/auditor-management/qualification/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,expected:false,qualified:true})});const saved=await auditorJson(sr);if(!sr.ok||!saved.ok)throw Error(saved.error||'QUALIFICATION_SAVE_FAILED');const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),list=await auditorJson(rr);if(!rr.ok||!list.ok)throw Error('SAVED_REFRESH_FAILED');auditors=list.rows||[];scopeCatalog=list.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');feedback.textContent='Qualification added';return}const res=await fetch('/api/v1/manager/auditor-management/qualification-impact?email='+encodeURIComponent(a.email)+'&scopeCode='+encodeURIComponent(sc.code),{credentials:'same-origin'});impact=await auditorJson(res);if(!res.ok||!impact.ok)throw Error(impact.error||'IMPACT_FAILED');if(!desired&&original&&impact.impactedCount){check.checked=original;feedback.textContent='Existing audits must be transferred first. Open Impact for the transfer controls, or schedule a future withdrawal.';preview.click();return}if(!desired&&original){var impactedIds=(impact.impacted||[]).map(x=>x.auditId);var summary=(impact.impacted||[]).map(x=>[auditorAuditLabel(x),displayStatus(x.status),x.datePlanned||'No date',x.assigned?'Assigned':'Preassigned'].join(' · ')).join('\n');var accepted=Number(impact.acceptedCount||0);var question='Remove qualification '+sc.code+' for '+a.name+'?\n\n'+impact.impactedCount+' affected open audits'+(accepted?'\nWARNING: '+accepted+' READY AUDITS':'')+'\n\n'+summary+'\n\nExisting assignments will be preserved; new assignments will be blocked.';if(!window.confirm(question)){check.checked=original;return}const response=await fetch('/api/v1/manager/auditor-management/qualification/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,expected:true,qualified:false,confirmedAuditIds:impactedIds})});const result=await auditorJson(response);if(!response.ok||!result.ok)throw Error((result.error||'QUALIFICATION_REMOVAL_FAILED')+(result.error==='QUALIFICATION_IMPACT_APPROVAL_REQUIRED'?' · impact changed, review again':''));const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),list=await auditorJson(rr);if(!rr.ok||!list.ok)throw Error('SAVED_REFRESH_FAILED');auditors=list.rows||[];scopeCatalog=list.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');const notice=document.querySelector('#auditorManagement20Dossier [role=status]');if(notice)notice.textContent='Qualification removed · '+impactedIds.length+' affected audits · use Transfer for each audit below';return}if(impact.impactedCount){var resultNode=label.nextElementSibling;if(!resultNode||!resultNode.classList.contains('auditor-impact-result')){resultNode=el('div');resultNode.className='auditor-impact-result';resultNode.style.cssText='margin:5px 0 12px 18px';label.after(resultNode)}resultNode.replaceChildren();preview.textContent='Hide impact';resultNode.appendChild(el('strong',impact.impactedCount+' existing audit assignments · review before qualification withdrawal'));(impact.impacted||[]).forEach(item=>{var line=el('div',[item.company,displayStatus(item.status),item.datePlanned||'No date',item.assigned?'Assigned':'Preassigned'].join(' · '));line.style.padding='4px 0';resultNode.appendChild(line)});const existing=(a.withdrawals||[]).find(x=>x.scopeCode===sc.code);if(existing){resultNode.appendChild(el('p','Withdrawal already scheduled for '+existing.effectiveDate+' · '+(existing.grandfatheredAuditIds||[]).length+' existing audits preserved'))}else{const controls=el('div');controls.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px';controls.appendChild(el('span','Withdraw qualification effective:'));const dateInput=el('input');dateInput.type='date';dateInput.min=new Date(Date.now()+86400000).toISOString().slice(0,10);dateInput.value=dateInput.min;controls.appendChild(dateInput);const proceed=el('button','Preserve listed audits & schedule withdrawal');proceed.type='button';proceed.onclick=async()=>{if(!dateInput.value||dateInput.value<dateInput.min){feedback.textContent='Choose a valid future effective date';return}if(!window.confirm('Withdraw '+sc.code+' from '+dateInput.value+'? Preserve exactly '+impact.impacted.length+' listed audits; block new assignments from that date.'))return;proceed.disabled=true;try{const response=await fetch('/api/v1/manager/auditor-management/qualification/withdraw',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,effectiveDate:dateInput.value,grandfatheredAuditIds:(impact.impacted||[]).map(x=>x.auditId)})}),answer=await auditorJson(response);if(!response.ok||!answer.ok)throw Error(answer.error||'WITHDRAWAL_FAILED');const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),list=await auditorJson(rr);if(!rr.ok||!list.ok)throw Error('SAVED_REFRESH_FAILED');auditors=list.rows||[];scopeCatalog=list.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');feedback.textContent='Withdrawal scheduled'}catch(e){feedback.textContent='Withdrawal not confirmed: '+e.message;proceed.disabled=false}};proceed.disabled=!impact.withdrawalWriteEnabled;controls.appendChild(proceed);resultNode.appendChild(controls);if(!impact.withdrawalWriteEnabled)resultNode.appendChild(el('p','Save unavailable: DEV Apps Script eligibility guard must be deployed and verified before withdrawal scheduling can be enabled.'))}feedback.textContent='Qualification unchanged · affected audits shown below';check.checked=original;return}if(!window.confirm((desired?'Add':'Remove')+' qualification '+sc.code+' for '+a.name+'? No assigned audits were found.')){check.checked=original;return}const saveResponse=await fetch('/api/v1/manager/auditor-management/qualification/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,expected:original,qualified:desired})});const saveResult=await auditorJson(saveResponse);if(!saveResponse.ok||!saveResult.ok)throw Error(saveResult.error+(saveResult.affected?' · '+saveResult.affected+' audits':''));const listResponse=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),listData=await auditorJson(listResponse);if(!listResponse.ok||!listData.ok)throw Error('SAVE_SUCCEEDED_REFRESH_FAILED');auditors=listData.rows||[];scopeCatalog=listData.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');feedback.textContent='Qualification saved';}catch(error){check.checked=original;feedback.textContent='Qualification not saved: '+error.message}finally{check.disabled=false}};label.append(check,document.createTextNode(' '+(sc.name||sc.code)));const scheduled=(a.withdrawals||[]).find(w=>w.scopeCode===sc.code);if(scheduled){const dateNote=el('span',' · withdrawal '+scheduled.effectiveDate);dateNote.style.cssText='color:#b45309;margin-left:8px';dateNote.title=(scheduled.grandfatheredAuditIds||[]).length+' existing audits preserved';label.appendChild(dateNote);const cancel=el('button','Cancel withdrawal');cancel.type='button';cancel.style.marginLeft='10px';cancel.onclick=async()=>{if(!confirm('Cancel withdrawal '+sc.code+' effective '+scheduled.effectiveDate+'?'))return;cancel.disabled=true;try{const response=await fetch('/api/v1/manager/auditor-management/qualification/withdraw/cancel',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,expectedEffectiveDate:scheduled.effectiveDate})});const result=await auditorJson(response);if(!response.ok||!result.ok)throw Error(result.error||'CANCELLATION_FAILED');await load();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications')}catch(e){feedback.textContent='Cancellation failed: '+e.message;cancel.disabled=false}};label.appendChild(cancel)}const preview=el('button','Impact');preview.type='button';preview.style.marginLeft='15px';preview.onclick=async()=>{
 var existingPanel=label.nextElementSibling;if(existingPanel&&existingPanel.classList.contains('auditor-impact-result')){existingPanel.remove();preview.textContent='Impact';return}preview.textContent='Hide impact';
 var out=label.nextElementSibling;if(!out||!out.classList.contains('auditor-impact-result')){out=el('div');out.className='auditor-impact-result';out.style.cssText='margin:5px 0 12px 18px';label.after(out)}out.textContent='Loading qualification impact…';
 try{const res=await fetch('/api/v1/manager/auditor-management/qualification-impact?email='+encodeURIComponent(a.email)+'&scopeCode='+encodeURIComponent(sc.code),{credentials:'same-origin'}),data=await auditorJson(res);
 if(!res.ok||!data.ok)throw Error(data.error||'IMPACT_READ_FAILED');
 out.replaceChildren();const title=el('strong',data.impactedCount+' open assigned/preassigned audits affected · '+data.acceptedCount+' Ready');if(data.acceptedCount)title.style.color='#b91c1c';out.appendChild(title);if(data.unresolvedAuditIds?.length)out.appendChild(el('p','Impact is incomplete. Auditor ownership could not be verified for '+data.unresolvedAuditIds.length+' audit(s). Qualification withdrawal is unavailable until these records are corrected.'));
 (data.impacted||[]).forEach(item=>{const line=el('div',[item.company,displayStatus(item.status),item.datePlanned||'Date not set',item.assigned?'Assigned':'Preassigned'].join(' · '));line.style.padding='3px 0';out.appendChild(line);if(item.auditId){const transferRow=el('div');transferRow.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0 12px 12px';const choice=el('select');choice.appendChild(new Option('Checking eligible colleagues…',''));choice.disabled=true;const transfer=el('button','Transfer → Pending Planning');transfer.type='button';transfer.disabled=true;const note=el('span');note.style.cssText='font-size:13px;color:inherit;white-space:pre-line;line-height:1.5;max-width:700px';transferRow.append(choice,transfer,note);out.appendChild(transferRow);let eligible=[],transferCandidates;fetch(transferCandidatesUrl20(item.auditId,a),{credentials:'same-origin'}).then(async response=>{const data=await auditorJson(response);if(!response.ok||!data.ok)throw Error(data.error||'CANDIDATE_CHECK_FAILED');transferCandidates=data;eligible=data.eligible||[];line.textContent=[data.company,(data.scopes||[]).join(', '),displayStatus(item.status),item.datePlanned||'Date not set',item.assigned?'Assigned':'Preassigned'].join(' · ');choice.replaceChildren(new Option(eligible.length?'Select qualified colleague':'No eligible colleagues',''));eligible.forEach(x=>choice.appendChild(new Option(x.name+' ('+x.email+')',x.email)));choice.disabled=!eligible.length;if(!item.datePlanned){note.textContent='No audit date set: eligibility must be rechecked when the audit is scheduled.'}if(!eligible.length){const excluded=data.excluded||[];note.textContent=excluded.length?'No eligible colleagues:\n'+auditorExcludedSummary(excluded):'No other active qualified auditors found';note.style.cssText='display:block;flex-basis:100%;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;max-width:none'}choice.onchange=()=>{transfer.disabled=!choice.value;const selected=eligible.find(x=>x.email===choice.value);note.textContent=selected?.planningWarnings?.length?'Date restriction: review required before approval':(!item.datePlanned&&selected?'Eligibility provisional — recheck when audit date is set':'')}}).catch(e=>{choice.replaceChildren(new Option('Candidate check failed',''));note.textContent=e.message});transfer.onclick=async()=>{if(!choice.value||!window.confirm('Transfer '+auditorAuditLabel(item)+' to '+choice.value+'? Existing bookings are kept when the new auditor can take the booked slots.'))return;transfer.disabled=true;try{const response=await submitTransfer20(transferRequest20(item,a,choice.value,transferCandidates,'Qualification withdrawal reassignment'));const result=await auditorJson(response);if(!response.ok||!result.ok)throw Error(result.error||'TRANSFER_FAILED');const rr=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),fresh=await auditorJson(rr);if(!rr.ok||!fresh.ok)throw Error('TRANSFER_SUCCEEDED_REFRESH_FAILED');auditors=fresh.rows||[];scopeCatalog=fresh.scopeCatalog||[];render();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications');const status=document.querySelector('#auditorManagement20Dossier [role=status]');if(status)status.textContent='Audit transferred to '+choice.value+(result.status==='Approved'?' · pending acceptance':' · planning required')}catch(e){note.textContent='Transfer not confirmed: '+e.message;transfer.disabled=false}}}});
 if(check.checked){const scheduled=(a.withdrawals||[]).find(w=>w.scopeCode===sc.code);if(scheduled){out.appendChild(el('p','Withdrawal effective '+scheduled.effectiveDate));const cancel=el('button','Cancel withdrawal');cancel.type='button';cancel.onclick=async()=>{if(!confirm('Cancel withdrawal '+sc.code+'?'))return;const response=await fetch('/api/v1/manager/auditor-management/qualification/withdraw/cancel',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,expectedEffectiveDate:scheduled.effectiveDate})});const result=await auditorJson(response);if(!response.ok||!result.ok){alert(result.error||'Cancellation failed');return}await load();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications')};out.appendChild(cancel)}else{const line=el('div');line.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px';line.appendChild(el('span','Not qualified after'));const date=el('input');date.type='date';date.min=new Date(Date.now()+86400000).toISOString().slice(0,10);date.value=date.min;line.appendChild(date);const action=el('button','Schedule withdrawal');action.type='button';action.disabled=!data.withdrawalWriteEnabled;action.onclick=async()=>{if(!date.value||date.value<date.min)return;if(!window.confirm('Schedule qualification withdrawal '+sc.code+' from '+date.value+'?'))return;action.disabled=true;try{const rr=await fetch('/api/v1/manager/auditor-management/qualification/withdraw',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,scopeCode:sc.code,effectiveDate:date.value,grandfatheredAuditIds:(data.impacted||[]).map(x=>x.auditId)})});const result=await auditorJson(rr);if(!rr.ok||!result.ok)throw Error(result.error||'WITHDRAWAL_FAILED');await load();showAuditor(auditors.find(x=>x.email===a.email)||a,'Qualifications')}catch(e){out.appendChild(el('p','Withdrawal not saved: '+e.message));action.disabled=false}};line.appendChild(action);out.appendChild(line);if(!data.withdrawalWriteEnabled)out.appendChild(el('p','Scheduling locked until DEV runtime guards are verified and enabled.'))}}
 }catch(e){out.textContent='Impact preview unavailable: '+e.message}
 };label.appendChild(preview);content.appendChild(label)})}
  else if(page==='Availability Defaults'){
   const weekdays=['Mo','Tu','We','Th','Fr'],orig=a.blockedWeekdays||'',chosen=new Set(orig.split(',').map(x=>x.trim()).filter(Boolean));
   const line=el('div');line.appendChild(el('strong','Preferred unavailable weekdays (soft)'));weekdays.forEach(day=>{const label=el('label');label.style.cssText='margin:9px 14px 8px 0;display:inline-block';const cb=el('input');cb.type='checkbox';cb.checked=chosen.has(day);cb.onchange=()=>{if(cb.checked)chosen.add(day);else chosen.delete(day);stage('Blocked weekdays',orig,weekdays.filter(x=>chosen.has(x)).join(', '))};label.append(cb,document.createTextNode(' '+day));line.appendChild(label)});content.appendChild(line);
   row('Default working hours','No canonical working-hours column yet');
   const timezoneLine=el('div'),timezonePicker=el('select'),timezoneCurrent=String(a.timezone||'');timezoneLine.style.cssText='display:grid;grid-template-columns:minmax(140px,220px) minmax(240px,1fr);gap:12px;padding:7px 0;border-bottom:1px solid #edf0f4';timezonePicker.style.cssText='padding:6px;max-width:620px;width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:5px';
   const timezoneOptions=typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[];
   const timezones=[...new Set([timezoneCurrent,...timezoneOptions,'Europe/Madrid','Europe/Lisbon','Europe/Amsterdam'].filter(Boolean))].sort();
   timezones.forEach(zone=>timezonePicker.appendChild(new Option(zone,zone)));timezonePicker.value=timezoneCurrent;timezonePicker.onchange=()=>stage('Default time zone',timezoneCurrent,timezonePicker.value);timezoneLine.append(el('strong','Time zone'),timezonePicker);content.appendChild(timezoneLine);
   editable('Departure from','Default departure from',a.homeBase);
  }else{const indicator=el('p','Loading change history…');content.appendChild(indicator);
   fetch('/api/v1/manager/auditor-management/history?email='+encodeURIComponent(a.email)+'&auditorUid='+encodeURIComponent(a.auditorUid||''),{credentials:'same-origin'}).then(async response=>{const data=await auditorJson(response);if(!response.ok||!data.ok)throw Error(data.error||'HISTORY_UNAVAILABLE');if(currentPage!=='History')return;content.replaceChildren();if(!data.rows.length){content.appendChild(el('p','No governed profile changes recorded yet'));return}
    data.rows.forEach(event=>{const card=el('div');card.style.cssText='padding:7px 0;border-bottom:1px solid #e2e8f0;font-size:13px';const d=event.detail||{},fields=(event.changes||[]).filter(x=>x&&x.field),date=event.timestamp?new Date(event.timestamp).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'}):'Unknown date',action=(event.action||'Change').replaceAll('_',' ');let description='';if(event.action==='AUDIT_TRANSFER'){description='Audit '+auditorAuditLabel(d)+' · '+(d.fromEmail||'?')+' → '+(d.toEmail||'?')+' · '+(d.oldStatus||'?')+' → '+(d.newStatus||'?');if(d.planningWarnings?.length)description+=' · ⚠ '+d.planningWarnings.join(', ')}else if(fields.length){description=fields.map(change=>change.field+': '+(change.old??'—')+' → '+(change.newValue??'—')).join(' | ')}else if(event.action==='QUALIFICATION_EDIT'){description='Qualification '+(d.scopeCode||'?')+': '+(d.old||d.oldValue||'qualified')+' → '+(d.newValue||'removed')}else{description=Object.entries(d).filter(([k,v])=>!['id','changes','trailId','actor','auditorEmail'].includes(k)&&v!=null&&typeof v!=='object').slice(0,4).map(([k,v])=>k.replace(/([A-Z])/g,' $1')+': '+v).join(' · ')||event.summary||'No details recorded'}card.textContent=date+' · '+action+' · '+description+' · '+(event.actor||'Unknown actor');card.title=JSON.stringify(d);content.appendChild(card)})
   }).catch(e=>{if(currentPage==='History')indicator.textContent='History unavailable: '+e.message})}
 }
 pages.forEach(page=>{const button=el('button',page);button.type='button';button.onclick=()=>{if(Object.keys(pending).length){feedback.textContent='Save or discard changes before switching tab';return}draw(page)};tabs.appendChild(button)});
 discard.onclick=()=>{pending={};draw(currentPage);refresh()};
 save.onclick=async()=>{if(saving||!Object.keys(pending).length)return;saving=true;refresh();feedback.textContent='Saving…';
  try{const response=await fetch('/api/v1/manager/auditor-management/profile/save',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:a.email,changes:pending})}),result=await auditorJson(response);
   if(!response.ok||!result.ok)throw Error([result.error,result.field,result.detail].filter(Boolean).join(' · '));
   const updatedEmail=a.email;const read=await fetch('/api/v1/manager/auditor-management',{credentials:'same-origin'}),data=await auditorJson(read);if(!read.ok||!data.ok)throw Error('SAVE_DONE_REFRESH_FAILED');
   auditors=data.rows||[];scopeCatalog=data.scopeCatalog||[];const updated=auditors.find(x=>x.email===updatedEmail);if(!updated)throw Error('AUDITOR_NOT_FOUND_AFTER_SAVE');
   const returnPage=currentPage;pending={};saving=false;render();showAuditor(updated,returnPage);const st=document.querySelector('#auditorManagement20Dossier [role=status]');if(st)st.textContent='Saved '+result.updated+' changes';
  }catch(e){saving=false;refresh();feedback.textContent='Save blocked or unconfirmed: '+e.message}
 };draw(pages.includes(initialPage)?initialPage:'Profile');refresh()
}
search.classList.add('staff-filter20');filter.classList.add('staff-filter20');
let observers=[];
let staffReadOnly=false;
let staffProfileEditable=false;
let staffObserverEditable=false;
function render(){
 const q=search.value.trim().toLowerCase(),mode=filter.value;
 const staff=[...auditors,...observers].sort((a,b)=>a.name.localeCompare(b.name));
 const shown=staff.filter(a=>(mode==='all'||(mode==='active')===a.active)&&
  (!q||[a.name,a.email,a.role,a.area,a.clientCode,...(a.scopeCodes||a.qualifications||[])].join(' ').toLowerCase().includes(q)));
 rows.replaceChildren();
 for(const person of shown){
  const tr=el('tr');
  const role=person.role||'Auditor';
  const access=role==='Observer'?[person.clientCode,...person.scopeCodes].join(' · '):
   role==='Auditor'?person.qualifications.join(', '):'—';
  const values=[person.name,role,person.area||'—',person.active?'Yes':'No',access,
   role==='Auditor'?person.futureAudits:'—',person.qualificationConflictCount?'⚠ '+person.qualificationConflictCount+' qualification conflict(s)':''];
  values.forEach((value,i)=>{
   const td=el('td');
   if(i===0&&(!staffReadOnly||(role==='Observer'?staffObserverEditable:staffProfileEditable))){
    const button=el('button',value);button.type='button';
    button.onclick=()=>{
     if(role==='Observer')openStaffForm(person);
     else if(role==='Manager'&&!staffReadOnly)openStaffForm(person);
     else showAuditor(person);
    };
    td.appendChild(button);
   }else td.textContent=String(value);
   tr.appendChild(td);
  });
  rows.appendChild(tr);
 }
 status.textContent=shown.length+' / '+staff.length+' staff members'+(staffReadOnly?(staffProfileEditable?' · Profiles editable':' · View only'):'');
}
async function load(){
 status.textContent='Loading staff…';
 const [directory,grants]=await Promise.all([
  fetch('/api/v1/manager/auditor-management',{credentials:'same-origin',cache:'no-store'}),
  fetch('/api/v1/manager/staff',{credentials:'same-origin',cache:'no-store'})
 ]);
 const result=await auditorJson(directory);
 if(!directory.ok||!result.ok)throw Error(result.error||'Unable to load auditors.');
 const access=await auditorJson(grants);
 if(!grants.ok||!access.ok)throw Error(staffError(access.error));
 staffReadOnly=access.readOnly===true;
 staffProfileEditable=access.profileEditable===true;
 staffObserverEditable=access.observerEditable===true;
 const addStaff=document.getElementById('auditorManagement20Add');
 addStaff.hidden=staffReadOnly&&!staffObserverEditable;
 addStaff.textContent=staffReadOnly?'+ Add Observer':'+ Add staff member';
 auditors=result.rows||[];
 scopeCatalog=result.scopeCatalog||[];
 observers=access.observers||[];
 render();
}
function staffError(code){
 return ({
  STAFF_OBSERVER_INPUT_INVALID:'Enter a client code and select at least one active scope.',
  STAFF_EMAIL_ALREADY_IN_USE:'That email address already belongs to a staff member or a previous login identity.',
  STAFF_RECORD_CHANGED_OR_EMAIL_EXISTS:'That record changed or already exists. Reopen Staff and check the current entry.',
  AUDITOR_EMAIL_EXISTS:'That email address already belongs to a staff member.',
  AUDITOR_EMAIL_ALIAS_ALREADY_RESERVED:'That email address is reserved by a previous login identity.',
  AUDITOR_NAME_EXISTS:'That name is already in Staff.',
  STAFF_OBSERVER_WRITE_UNCONFIRMED:'The save could not be confirmed. Refresh Staff and check the record before retrying.',
  AUDITOR_CREATE_UNCONFIRMED:'The save could not be confirmed. Refresh Staff and check the record before retrying.',
  STAFF_OBSERVER_READ_FAILED:'Observer access could not be loaded. Reopen Staff to retry.',
  STAFF_UNAVAILABLE:'Staff changes are unavailable in this environment.',
  STAFF_MANAGER_REQUIRED:'Only an active Manager can manage Staff.',
  STAFF_MANAGER_NOT_FOUND:'This Manager profile has changed. Reopen Staff and try again.',
  STAFF_MANAGER_EMAIL_REJECTED:'That email is reserved, or the current sign-in identity needs review.',
  STAFF_MANAGER_SAVE_UNCONFIRMED:'The save could not be confirmed. Refresh Staff before retrying.',
  STAFF_INPUT_INVALID:'Check the name and email address.',
  INVALID_AUDITOR_IDENTITY:'Check the name, email and selected role.'
 })[code]||'Staff changes could not be saved or loaded.';
}
function openStaffDossier(){
 if(hasUnsavedAuditorChanges()&&!window.confirm('Discard unsaved staff changes?'))return false;
 hasUnsavedAuditorChanges=()=>false;
 dossier.hidden=false;
 dossier.replaceChildren();
 return true;
}
function openStaffForm(person){
 if(!openStaffDossier())return;
 const managerEdit=person?.role==='Manager';
 const form=el('form');form.className='staff-form20';
 const title=el('h3',managerEdit?'Edit Manager profile':person?'Edit Observer access':staffReadOnly?'Add Observer':'Add staff member');
 const note=el('p');note.className='staff-help20';
 const report=el('span');report.className='staff-feedback20';report.setAttribute('role','status');
 const button=el('button',person?'Save changes':'Save staff member');button.type='submit';button.className='primary';
 const cancel=el('button','Cancel');cancel.type='button';
 const controls=el('div');controls.className='company-create-actions';controls.append(button,cancel,report);
 function labeled(label,input,parent){
  const item=el('label',label);item.className='staff-field20';
  item.appendChild(input);parent.appendChild(item);
 }
 const fields=el('div');fields.className='staff-fields20';
 const role=el('select');
 for(const name of staffReadOnly?['Observer']:['Auditor','Manager','Observer'])role.add(new Option(name,name));
 role.value=person?.role||(staffReadOnly?'Observer':'Auditor');role.disabled=!!person||staffReadOnly;
 const name=el('input');name.required=true;name.maxLength=160;name.value=person?.name||'';
 const email=el('input');email.type='email';email.required=true;email.maxLength=254;email.value=person?.email||'';
 labeled('Role',role,fields);labeled('Name',name,fields);labeled('Email address',email,fields);
 const active=el('input');active.type='checkbox';active.checked=person?.active||false;
 const activeSection=el('label');activeSection.className='staff-check20';activeSection.append(active,document.createTextNode('Active'));
 const auditorFields=el('div');auditorFields.className='staff-fields20';
 const area=el('input'),timezone=el('input');timezone.value='Europe/Madrid';area.maxLength=120;timezone.maxLength=80;
 labeled('Area',area,auditorFields);labeled('Time zone',timezone,auditorFields);
 const observerFields=el('fieldset');observerFields.className='staff-access20';
 observerFields.appendChild(el('legend','Observer access'));
 const client=el('input');client.maxLength=60;client.pattern='[A-Za-z0-9][A-Za-z0-9_\\-]{0,59}';
 client.placeholder='e.g. ECAS';client.value=person?.clientCode||'';
 labeled('Client code',client,observerFields);
 const scopeLabel=el('p','Allowed scopes');scopeLabel.className='staff-scope-label20';scopeLabel.id='staffScopeLabel20';
 const scopes=el('div');scopes.className='staff-scope-grid20';
 scopes.setAttribute('role','group');scopes.setAttribute('aria-labelledby',scopeLabel.id);
 for(const item of scopeCatalog){
  const check=el('input');check.type='checkbox';check.name='observerScope';check.value=item.code;
  check.checked=person?.scopeCodes?.some(code=>code.toUpperCase()===item.code.toUpperCase())||false;
  const label=el('label');label.className='staff-check20';
  label.append(check,document.createTextNode(item.name||item.code));scopes.appendChild(label);
 }
 const accessHelp=el('p','Only audits with this client code and an allowed scope appear in the Observer grid.');
 accessHelp.className='staff-help20';observerFields.append(scopeLabel,scopes,accessHelp);
 form.append(title,fields,note,auditorFields,activeSection,observerFields,controls);dossier.appendChild(form);
 function roleChanged(){
  observerFields.hidden=role.value!=='Observer';
  auditorFields.hidden=role.value!=='Auditor';
  activeSection.hidden=role.value==='Auditor'||managerEdit;
  client.required=role.value==='Observer';
  note.textContent=managerEdit?'This email address is used to sign in.':
   role.value==='Auditor'?'New auditors start inactive and without qualifications.':
   role.value==='Manager'?'An active Manager can manage staff and audits.':
   person?'This email address is used to sign in. The Observer uses the new address after a change.':
   'An active Observer can view the audit schedule within the access selected below.';
 }
 role.addEventListener('change',()=>{active.checked=role.value==='Observer';roleChanged();});
 roleChanged();
 (person?name:role).focus();
 form.addEventListener('input',()=>{hasUnsavedAuditorChanges=()=>true;});
 cancel.onclick=()=>{hasUnsavedAuditorChanges=()=>false;dossier.hidden=true;};
 form.onsubmit=async event=>{
  event.preventDefault();
  const scopeCodes=Array.from(scopes.querySelectorAll('input:checked'),input=>input.value);
  const observer=role.value==='Observer';
  const feedback=(message,error=false)=>{report.dataset.error=String(error);report.textContent=message;};
  if(observer&&!scopeCodes.length){feedback('Select at least one scope.',true);return;}
  if(role.value==='Auditor'){
   try{new Intl.DateTimeFormat('en',{timeZone:timezone.value.trim()||'Europe/Madrid'});}
   catch{feedback('Enter a valid IANA time zone.',true);return;}
  }
  if(!managerEdit&&role.value==='Manager'&&active.checked&&!window.confirm('Give this account Manager access?'))return;
  const payload={command:managerEdit?'manager-profile':observer?'observer':'create',role:role.value,
   name:name.value.trim(),email:email.value.trim().toLowerCase(),active:active.checked,area:area.value.trim(),timezone:timezone.value.trim(),
   ...(observer?{clientCode:client.value.trim(),scopeCodes,version:person?.version||'',
    ...(person?{previousEmail:person.email}:{})}:{}),
   ...(managerEdit?{managerUid:person.auditorUid,previousName:person.name,previousEmail:person.email}:{})};
  if(person&&payload.email!==person.email.toLowerCase()&&!window.confirm('Change the sign-in email address for this '+role.value+'?'))return;
  button.disabled=true;cancel.disabled=true;feedback('Saving…');
  let saved=false;
  try{
   const response=await fetch('/api/v1/manager/staff',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await auditorJson(response);
   if(!response.ok||!result.ok)throw Error(staffError(result.error));
   saved=true;hasUnsavedAuditorChanges=()=>false;
   if(result.signInAgain){feedback('Saved. Sign in again with your new email address.');cancel.textContent='Close';return;}
   await load();dossier.hidden=true;status.textContent+=' · '+payload.name+' saved';
  }catch(error){feedback(saved?'Saved. Reopen Staff to refresh the list.':error.message,!saved);}
  finally{button.disabled=saved;cancel.disabled=false;}
 };
}
document.getElementById('auditorManagement20Add').onclick=()=>openStaffForm();

trigger.onclick=function(){if(String(actorRole).toLowerCase()!=='manager')return;document.getElementById('scopeManagement20Panel').hidden=true;document.getElementById('companyManagement20Panel').hidden=true;panel.hidden=false;load().catch(e=>status.textContent='Staff directory unavailable: '+e.message)};
close.onclick=function(){if(hasUnsavedAuditorChanges()&&!window.confirm('Discard unsaved auditor profile changes?'))return;hasUnsavedAuditorChanges=()=>false;panel.hidden=true};search.oninput=render;filter.onchange=render;
})();

try{var mailActionEvents20=new BroadcastChannel("ams-auditor-actions-20");mailActionEvents20.onmessage=function(e){if(e.data&&e.data.type==="AUDIT_ACTION_CONFIRMED"&&currentView==="open")loadOpen()}}catch(e){console.warn("[AUDITOR_ACTION_SYNC]",e)}
(function installDirectoryNavigation20(){
 const grid=document.getElementById('auditGridWorkspace20');
 const navigation=document.getElementById('portalNavigation20');
 const gridLink=document.getElementById('gridNavigation20');
 const companiesLink=document.getElementById('companyManagement20');
 if(navigation&&gridLink&&companiesLink){
  const mapLink=document.createElement('a');
  mapLink.textContent='Company map';
  mapLink.id='companyMapNavigation20';
  mapLink.href='/company-map';
  mapLink.className=gridLink.className;
  companiesLink.insertAdjacentElement('afterend',mapLink);
 }
 const directories=['companyManagement20','scopeManagement20','auditorManagement20'].map(function(id){
  const panel=document.getElementById(id+'Panel');
  return {panel,heading:panel.querySelector('h2'),back:document.getElementById(id+'Close'),trigger:document.getElementById(id)};
 });
 const visibleDirectory=()=>directories.find(directory=>!directory.panel.hidden);
 let current,gridPosition;
 const observer=new MutationObserver(function(){
  const next=visibleDirectory();
  if(next===current)return;
  for(const directory of directories) {
   if(directory===next)directory.trigger.setAttribute('aria-current','page');
   else directory.trigger.removeAttribute('aria-current');
  }
  if(next){
   gridLink.removeAttribute('aria-current');
   if(!current)gridPosition={left:window.scrollX,top:window.scrollY,focus:document.activeElement};
   grid.hidden=true;
   window.scrollTo({left:0,top:0,behavior:'instant'});
   next.heading.focus({preventScroll:true});
  }else{
   gridLink.setAttribute('aria-current','page');
   grid.hidden=false;
   const focus=gridPosition.focus;
   const returnTarget=grid.contains(focus)&&focus.isConnected?focus:gridLink;
   returnTarget.focus({preventScroll:true});
   window.scrollTo({left:gridPosition.left,top:gridPosition.top,behavior:'instant'});
  }
  const url=new URL(window.location.href);
  if(next)url.searchParams.set('section',next.trigger.dataset.portalSection);
  else url.searchParams.delete('section');
  history.replaceState(history.state,'',url);
  current=next;
 });
 directories.forEach(function(directory){
  directory.trigger.setAttribute('aria-controls',directory.panel.id);
  observer.observe(directory.panel,{attributes:true,attributeFilter:['hidden']});
 });
 navigation.addEventListener('click',function(event){
  const target=event.target.closest('[data-portal-section]');
  if(!target||target.hidden||(target.tagName==='A'&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)))return;
  const open=visibleDirectory();
  if(open&&target===open.trigger){event.preventDefault();event.stopImmediatePropagation();return;}
  if(open){
   open.back.click();
   if(!open.panel.hidden){event.preventDefault();event.stopImmediatePropagation();return;}
  }
  if(target===gridLink)event.preventDefault();
 },true);
})();
function openPortalSectionFromUrl20(){
 const url=new URL(window.location.href);
 const section=url.searchParams.get('section');
 const targets={companies:'companyManagement20',scopes:'scopeManagement20',auditors:'auditorManagement20',
  'audit-date-changes':isManagerGrid20()?'managerSwapInbox20':'auditorSwapInbox20'};
 if(!Object.hasOwn(targets,section))return;
 const target=document.getElementById(targets[section]);
 if(!target||target.hidden||section==='audit-date-changes'){
  url.searchParams.delete('section');
  history.replaceState(history.state,'',url);
 }
 if(!target||target.hidden)return;
 if(section==='audit-date-changes'&&currentView!=='open'){void loadOpen().then(()=>target.click());return;}
 target.click();
}
const GRID_RETURN_STATE_KEY20='ams-fase12-grid-return';
window.addEventListener('pagehide',function(){
 try{sessionStorage.setItem(GRID_RETURN_STATE_KEY20,JSON.stringify({
  at:Date.now(),view:currentView,query:document.getElementById('q')?.value||'',
  grid4:JSON.parse(JSON.stringify(grid4State)),auditorStatus:auditorCardStatusFilter20,
  selected:selectionIds()
 }));}catch(e){console.warn('[GRID_RETURN_SAVE]',e)}
});
function takeGridReturnState20(){
 try{
  var raw=sessionStorage.getItem(GRID_RETURN_STATE_KEY20);
  sessionStorage.removeItem(GRID_RETURN_STATE_KEY20);
  if(!raw)return null;
  var value=JSON.parse(raw);
  if(!value||!Number.isFinite(value.at)||Date.now()-value.at>3600000||!['open','completed'].includes(value.view))return null;
  return value;
 }catch(e){return null}
}
async function restoreGridReturnState20(state){
 if(!state)return;
 if(state.view==='completed')await loadCompleted();
 if(state.grid4&&typeof state.grid4==='object'&&state.grid4.open&&state.grid4.completed)grid4State=state.grid4;
 document.getElementById('q').value=String(state.query||'').slice(0,250);
 auditorCardStatusFilter20=String(state.auditorStatus||'');
 gridSelected=new Set(Array.isArray(state.selected)?state.selected.filter(x=>typeof x==='string').slice(0,250):[]);
 filter();
 updateSelectionUi();
}
function initExtStageWorkspace20(){
 if(String(actorRole).toLowerCase()!=='manager'||new URLSearchParams(window.location.search).get('ext-stage')!=='1')return;
 const panel=document.createElement('section');panel.id='extModelCStageWorkspace20';
 panel.style.cssText='padding:18px;border:2px solid #9ca3af;border-radius:9px;background:#f8fafc;margin-bottom:16px;max-width:1040px';
 const title=document.createElement('h2');title.textContent='DEV Model C EXT — staging only (no cutover)';title.style.marginTop='0';
 const status=document.createElement('p');status.textContent='Checking DEV source manifest and Firestore target…';status.setAttribute('role','status');
 const btn=document.createElement('button');btn.type='button';btn.disabled=true;btn.textContent='Stage 199 obligations + 105 audit contexts';btn.style.cssText='padding:10px 14px;margin-right:10px';
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh checks';
 const detail=document.createElement('pre');detail.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 monospace';
 panel.append(title,status,btn,refresh,detail);document.getElementById('auditGridWorkspace20').prepend(panel);
 let source=null,target=null,busy=false;
 async function getJson(path,options){const reply=await fetch(path,{credentials:'same-origin',...options});const body=await reply.json().catch(()=>({}));if(!reply.ok||body.ok!==true)throw Error(String(body.error||'HTTP '+reply.status));return body}
 async function load(){
  if(busy)return;busy=true;btn.disabled=true;refresh.disabled=true;
  try{
   const result=await Promise.all([getJson('/api/v1/manager/ext-model-c-source-preflight'),getJson('/api/v1/manager/ext-model-c-stage-status')]);
   source=result[0];target=result[1];
   const stats=source.backfillDryRun?.statistics||{},sha=String(source.backfillDryRun?.sourceManifestSha256||'');
   const counts=target.counts||{},empty=counts.obligation===0&&counts.auditcontext===0&&counts.event===0&&counts.outbox===0;
   const pass=source.checks?.devSourceFrozen===true&&source.writerFlags?.stageEnabled===true&&source.writerFlags?.commandsEnabled!==true&&stats.sourceObligations===199&&stats.activeAudits===105&&stats.activeLinks===155&&sha.length===64&&sha===target.sourceManifestSha256;
   const staged=target.parity===true&&counts.obligation===199&&counts.auditcontext===105;
   btn.disabled=!pass||!empty;
   status.textContent=staged?'Stage verified: 304 documents match; writers remain disabled.':source.writerFlags?.stageEnabled!==true?'Stage disabled by configuration; read-only verification only.':pass&&empty?'Source verified; target empty. One-time stage may be requested.':'Not eligible for stage; no writes allowed.';
   detail.textContent=JSON.stringify({sourceManifestSha256:sha,sourceCounts:{obligations:stats.sourceObligations,contexts:stats.activeAudits,activeLinks:stats.activeLinks},firestore:counts,sourceFrozen:source.checks?.devSourceFrozen,stageComplete:staged,writerEnabled:false},null,2);
  }catch(e){source=null;target=null;status.textContent='Stage preflight unavailable: '+String(e.message||e)}
  finally{busy=false;refresh.disabled=false}
 }
 refresh.onclick=load;
 btn.onclick=async function(){
  if(busy||btn.disabled||!source||!target)return;
  const sha=String(source.backfillDryRun?.sourceManifestSha256||'');
  if(sha!==target.sourceManifestSha256||sha.length!==64)return;
  const typed=window.prompt('DEV-only CREATE-ONLY migration. 304 documents, no writer cutover. Type STAGE 199 DEV to authorize:');
  if(typed!=='STAGE 199 DEV')return;
  if(!window.confirm('Confirm create-only staging in audit-management-system-dev? This cannot overwrite documents. EXT/Undo remains disabled.'))return;
  busy=true;btn.disabled=true;refresh.disabled=true;status.textContent='Submitting guarded DEV stage. Do not retry if the response is uncertain; refresh parity instead.';
  try{
   const result=await getJson('/api/v1/manager/ext-model-c-stage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({approval:'I_APPROVE_DEV_EXT_STAGE_199_105',expectedSourceManifestSha256:sha})});
   status.textContent=result.parity===true?'Stage committed and verified; writers still disabled.':'Stage outcome needs readback; refresh checks.';
  }catch(e){status.textContent='Stage not confirmed: '+String(e.message||e)+'. Use Refresh checks before retry.'}
  finally{busy=false;refresh.disabled=false}
 };
 load();
}
function initExtPilotWorkspace20(){
 if(String(actorRole).toLowerCase()!=='manager'||new URLSearchParams(window.location.search).get('ext-pilot')!=='1')return;
 const panel=document.createElement('section');panel.id='extModelCDevPilotWorkspace20';
 panel.style.cssText='padding:18px;border:2px solid #9ca3af;border-radius:9px;background:#f8fafc;margin-bottom:16px;max-width:960px';
 const title=document.createElement('h2');title.textContent='DEV EXT/Undo — one-audit pilot';title.style.marginTop='0';
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Checking frozen source and 304 staged documents…';
 const details=document.createElement('pre');details.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 monospace';
 const select=document.createElement('select');select.setAttribute('aria-label','Select clean DEV pilot audit');select.style.cssText='padding:9px;max-width:460px;margin-right:10px';
 const button=document.createElement('button');button.type='button';button.disabled=true;button.textContent='Promote selected DEV audit for EXT/Undo';button.style.cssText='padding:9px 14px;margin-right:10px';
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Check pilot readiness';
 const verify=document.createElement('button');verify.type='button';verify.textContent='Verify promotion status';verify.style.cssText='margin-left:10px;padding:9px';
 panel.append(title,status,details,select,button,refresh,verify);document.getElementById('auditGridWorkspace20').prepend(panel);
 let candidates=[],manifestHash='',busy=false,complete=false;
 async function api(path,options){
  const res=await fetch(path,{credentials:'same-origin',...options});
  const body=await res.json().catch(()=>({}));
  if(!res.ok||body.ok!==true)throw Error(String(body.detail||body.error||'HTTP '+res.status));
  return body;
 }
 async function check(){
  if(busy||complete)return;busy=true;button.disabled=true;refresh.disabled=true;
  try{
   const out=await api('/api/v1/manager/ext-model-c-pilot-preflight');
   candidates=out.pilot?.candidates||[];manifestHash=String(out.sourceManifestSha256||'');
   select.replaceChildren();
   for(const c of candidates){const option=document.createElement('option');option.value=c.auditId;option.textContent=c.auditId+' · '+c.scopeCode;select.appendChild(option)}
   button.disabled=!candidates.length;status.textContent=candidates.length?'Source and Firestore verified. Choose one Pending Planning DEV audit for EXT/Undo pilot.':'No clean single-scope DEV pilot candidate found; no writer authorization.';
   details.textContent=JSON.stringify({sourceManifestSha256:manifestHash,firestore:out.firestore,eligibleSingleScopeAudits:candidates.length,readOnly:true,globalCutoverAuthorized:false},null,2);
  }catch(e){status.textContent='Pilot preflight blocked: '+String(e.message||e);details.textContent='No changes made.'}
  finally{busy=false;refresh.disabled=false}
 }
 verify.onclick=async function(){
  if(busy)return;
  const aid=select.value||String(new URLSearchParams(window.location.search).get('ext-pilot-audit')||'').trim();
  if(!aid){status.textContent='No audit selected for verification.';return}
  busy=true;verify.disabled=true;button.disabled=true;
  try{
   const result=await api('/api/v1/manager/ext-model-c-pilot-status?auditId='+encodeURIComponent(aid));
   complete=result.promoted===true&&result.writerEnabledForPilot===true;
   status.textContent=complete?'Pilot '+aid+' is verified in Firestore. You can now test EXT and Undo in Manager Grid.':'Pilot '+aid+' is not verified or still blocked; no new promotion request submitted.';
   details.textContent=JSON.stringify(result,null,2);
  }catch(e){status.textContent='Pilot readback unavailable: '+String(e.message||e)}
  finally{busy=false;verify.disabled=false}
 };
 button.onclick=async function(){
  if(busy||complete||button.disabled)return;
  const c=candidates.find(x=>x.auditId===select.value);
  if(!c||c.sourceManifestSha256!==manifestHash)return;
  const permalink=new URL(window.location.href);permalink.searchParams.set('ext-pilot-audit',c.auditId);window.history.replaceState(null,'',permalink.toString());
  const typed=window.prompt('DEV only. This permanently promotes ONE auditcontext; other 104 remain unchanged. Type PROMOTE '+c.auditId+' DEV EXT to continue:');
  if(typed!=='PROMOTE '+c.auditId+' DEV EXT')return;
  if(!window.confirm('Confirm that DEV GAS writes remain BLOCKED and no other DEV writer is active for '+c.auditId+'? Only this DEV audit will be enabled.'))return;
  busy=true;button.disabled=true;select.disabled=true;refresh.disabled=true;
  status.textContent='Submitting one-audit DEV promotion. Never retry if the outcome is uncertain.';
  try{
   const result=await api('/api/v1/manager/ext-model-c-pilot-promote',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({auditId:c.auditId,expectedSourceManifestSha256:manifestHash,
      typedApproval:typed,operatorWriterFreezeAttested:true})});
   complete=result.writerEnabledForPilot===true;
   status.textContent=complete?'Pilot audit '+c.auditId+' promoted. Open Manager Grid and test EXT, then Undo.':'Promotion outcome uncertain; do not repeat.';
   details.textContent=JSON.stringify({auditId:c.auditId,scopeCode:c.scopeCode,...result},null,2);
  }catch(e){status.textContent='Pilot promotion not confirmed: '+String(e.message||e)+'. Do not retry without reconciliation.'}
  finally{busy=false;refresh.disabled=false}
 };
 check();
}
const gridReturnState20=takeGridReturnState20();
fetch("/api/v1/session",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(sess){if(!sess.ok||!sess.identity)throw new Error("SESSION_REQUIRED");actorRole=String(sess.identity.role||"Manager");productionFirestoreOnly20=sess.productionFirestoreOnly===true;document.getElementById("scopeManagement20").hidden=String(actorRole).toLowerCase()!=="manager";document.getElementById("auditorManagement20").hidden=String(actorRole).toLowerCase()!=="manager";document.getElementById("notificationsManager20").hidden=String(actorRole).toLowerCase()!=="manager";document.getElementById("companyManagement20").hidden=!['manager','auditor'].includes(String(actorRole).toLowerCase());document.getElementById("identity").textContent=sess.identity.email+" · "+actorRole;applyActorUi();swap20RefreshAttention();if(!productionFirestoreOnly20&&String(actorRole).toLowerCase()==="manager"){initRelay().catch(function(e){console.warn("[WARM_GAS_WORKER_INIT]",e)})}return loadOpen().then(async function(){await restoreGridReturnState20(gridReturnState20);openPortalSectionFromUrl20();var evidenceCompany=new URLSearchParams(location.search).get("planningEvidenceCompany");if(evidenceCompany)window.dispatchEvent(new CustomEvent("ams:open-planning-evidence",{detail:evidenceCompany}));document.addEventListener("visibilitychange",function(){if(!document.hidden)swap20RefreshAttention()});window.addEventListener("focus",swap20RefreshAttention);window.setInterval(function(){if(!document.hidden)swap20RefreshAttention()},45000);})}).catch(fail);
})();
