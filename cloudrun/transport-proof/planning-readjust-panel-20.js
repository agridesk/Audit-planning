export async function mountPlanningReadjustPanel20(auditId, showDate, refresh, section=document.getElementById('readjustPanel20')) {
 const status=section.querySelector('[role=status]');
 const form=section.querySelector('form');
 const endpoint='/api/v1/manager/readjust-time';
 const errors={
  READJUST_ECAS_EVIDENCE_UNVERIFIED:'Changes were not saved. The previous appointment is still in effect. Check the original ECAS confirmation in Notifications before trying again.',
  READJUST_ECAS_REASON_REQUIRED:'Enter the reason that should appear in the ECAS message.',
  READJUST_EXISTING_CLAIMS_UNVERIFIED:'The existing reservations could not be verified.',
  READJUST_BOOKING_REVIEW_REQUIRED:'This booking needs to be reviewed before its times can be changed.',
  READJUST_BOOKING_IN_PAST:'Only upcoming bookings can be adjusted.',
  PLANNING_CRITICAL_PERIOD_MISSING:'Set the required critical period in Companies → Planning before saving this change.',
  PLANNING_CRITICAL_PERIOD_OUTSIDE:'The booking is outside the required critical period.',
  READJUST_REVISION_CONFLICT:'The audit has changed. Reload Planning 2.0 before trying again.',
  PLANNING_SLOT_ALREADY_CLAIMED:'Another audit is booked in the requested time.',
  TRANSFER_BOOKING_CLAIMS_CHANGED:'The current reservations do not match the saved booking. The auditor was not changed. Reload the Toolkit and try again.',
  TRANSFER_BOOKING_DATE_RESTRICTED:'The new auditor cannot take this booking on its current dates. The original booking is still in place.',
  LIFECYCLE_NATIVE_CANCEL_READJUST_REOPEN_REVIEW_REQUIRED:'Replanning this booking requires separate review of its existing commitments.',
  LIFECYCLE_NATIVE_CANCEL_SOURCE_REVISION_CONFLICT:'The audit has changed. Reload Planning 2.0 before trying again.'
 };
 const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
 const time=value=>[Math.floor(value/60),value%60].map(part=>String(part).padStart(2,'0')).join(':');
 try{
  const response=await fetch(endpoint+'?'+new URLSearchParams({auditId}),{cache:'no-store'});
  const booking=await response.json();
  if(!response.ok)throw Error(errors[booking.error]||booking.error||'Readjust is unavailable.');
  showDate(booking.blocks[0]?.date);
  const locations=await fetch('/api/v1/planning/workspace?'+new URLSearchParams({auditId}),{cache:'no-store'})
   .then(async response=>response.ok?(await response.json()).data?.audit?.companyContext?.locations||[]:[]).catch(()=>[]);
  if(!section.isConnected)return;
  const times=document.createElement('fieldset'),timesLegend=document.createElement('legend');
  timesLegend.textContent='Time and location';times.append(timesLegend);form.append(times);
  const fields=booking.blocks.map(block=>{
   const line=document.createElement('p'),label=document.createElement('label'),start=document.createElement('input'),end=document.createElement('output');
   const duration=minutes(block.end)-minutes(block.start);
   line.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:8px 0';
   label.textContent=block.date+' · Start ';start.type='time';start.step=900;start.required=true;start.value=block.start;
   const update=()=>{
    const finish=minutes(start.value)+duration,valid=Boolean(start.value)&&finish<1440;
    start.setCustomValidity(valid?'':'The audit must finish on the same day.');
    end.textContent=valid?' Ends '+time(finish):'';
   };
   start.addEventListener('input',update);update();label.append(start);line.append(label,end);
   let location;
   if(block.execLoc!==null){
    const locationLabel=document.createElement('label');locationLabel.textContent='Location ';
    if(locations.length>1){
     location=document.createElement('select');location.required=true;
     for(const site of locations)location.add(new Option(site.name||site.code,site.code));
     if(!locations.some(site=>site.code===block.execLoc))location.add(new Option(block.execLoc+' (current)',block.execLoc));
     location.value=block.execLoc;locationLabel.append(location);
    }else locationLabel.append(locations.find(site=>site.code===block.execLoc)?.name||block.execLoc);
    line.append(locationLabel);
   }
   times.append(line);
   return ()=>({date:block.date,start:start.value,end:time(minutes(start.value)+duration),...(location?{execLoc:location.value}:{})});
  });
  const label=document.createElement('label'),reason=document.createElement('input'),save=document.createElement('button');
  label.textContent='Internal reason ';reason.required=true;reason.maxLength=500;label.append(reason);
  form.append(label);
  const externalReason=document.createElement('input');
  if(booking.ecasReviewRequired){
   const notice=document.createElement('p'),externalLabel=document.createElement('label');
   notice.textContent=booking.ecasLegacyBaseline?'The test email will use the saved appointment as the starting point. The original ECAS confirmation is unverified.':booking.ecasDeliveryVerified?
    booking.automaticEcas?'The ECAS update is sent to the configured test account 10 minutes after the last saved change.':
     'After saving, review and release the ECAS update in Notifications.':
    'The original ECAS confirmation must be verified before you can save a change.';
   externalLabel.textContent='Reason for ECAS ';externalReason.required=true;externalReason.maxLength=1500;externalLabel.append(externalReason);
   let externalEdited=false;
   externalReason.addEventListener('input',()=>{externalEdited=true;});
   reason.addEventListener('input',()=>{if(!externalEdited)externalReason.value=reason.value;});
   form.append(notice,externalLabel);
  }
  const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:12px 0';
  save.textContent='Save time or location';save.className='primary';save.type='submit';actions.append(save);form.append(actions);status.textContent='';
  let newAuditorSelected=false;
  if(section.id==='readjustPanel20'){
   const replan=document.createElement('button');
   replan.type='button';replan.className='secondary';replan.textContent=booking.ecasReviewRequired&&booking.readyDateAdjustmentEnabled?'Propose new date':'Change date or scope';actions.append(replan);
   if(booking.ecasReviewRequired&&!booking.readyDateAdjustmentEnabled){
    replan.disabled=true;
    const note=document.createElement('p');note.textContent='A Ready audit requires ECAS follow-up before cancelling the appointment for replanning.';form.append(note);
   }
   replan.addEventListener('click',async()=>{
    if(booking.ecasReviewRequired&&booking.readyDateAdjustmentEnabled){
     const proposal=document.createElement('fieldset'),legend=document.createElement('legend');
     legend.textContent='Propose new dates';proposal.append(legend);
     const dateInputs=booking.blocks.map(block=>{
      const label=document.createElement('label'),input=document.createElement('input');
      label.textContent=block.date+' · '+block.start+'–'+block.end+' ';
      input.type='date';input.value=block.date;label.append(input);proposal.append(label,document.createElement('br'));
      return input;
     });
     const submit=document.createElement('button');submit.type='button';submit.textContent='Request auditor acceptance';proposal.append(submit);
     replan.disabled=true;actions.after(proposal);
     submit.addEventListener('click',async()=>{
      submit.disabled=true;
      try{
       const response=await fetch('/api/v1/planning/ready-date-adjustment',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({intent:'propose',auditId,baseRevision:booking.sourceRevision,bookingRevision:booking.revision,
         dates:dateInputs.map(input=>input.value),externalReason:externalReason.value.trim()})});
       const result=await response.json();if(!response.ok)throw Error(result.error||'The proposal could not be saved.');
       form.replaceChildren();status.textContent='Proposal saved. The current appointment remains in effect while the auditor responds.';refresh();
      }catch(error){status.textContent=error.message;submit.disabled=false;}
     });
     return;
    }
    if(!reason.value.trim()){status.textContent='Enter an internal reason before replanning.';reason.focus();return;}
    if(!window.confirm('Continue to Pending Planning? The existing appointment and its reservations will be cleared. You can then plan the audit again.'))return;
    save.disabled=true;replan.disabled=true;status.textContent='Returning audit to planning…';
    try{
     const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
      intent:'replan',auditId,expectedRevision:booking.sourceRevision,confirmPendingPlanning:true,options:{reason:reason.value.trim()}})});
     const result=await response.json();if(!response.ok)throw Error(errors[result.error]||result.error);
     refresh();location.assign('/planning?'+new URLSearchParams({auditId}));
    }catch(error){status.textContent=error.message;save.disabled=false;replan.disabled=false;}
   });
   const transferSection=document.createElement('fieldset'),transferLegend=document.createElement('legend');
   const transfer=document.createElement('button');transfer.type='button';transfer.className='secondary';
   transferLegend.textContent='Auditor transfer';transfer.textContent='Change auditor';transferSection.append(transferLegend,transfer);form.append(transferSection);
   transfer.addEventListener('click',async()=>{
    transfer.disabled=true;
    try{
     const query=new URLSearchParams({auditId,fromUid:booking.auditorUid});
     const response=await fetch('/api/v1/manager/auditor-management/audit/transfer-candidates?'+query,{cache:'no-store'});
     const result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'Candidate check failed.');
     if(result.sourceRevision!==booking.sourceRevision)throw Error(errors.READJUST_REVISION_CONFLICT);
     const label=document.createElement('label'),select=document.createElement('select'),confirm=document.createElement('button');
     const eligible=result.eligible.filter(candidate=>!candidate.planningWarnings?.length&&!candidate.dateRecheckRequired);
     label.textContent=' New auditor ';select.add(new Option('Select auditor',''));
     for(const candidate of eligible)select.add(new Option(candidate.name,candidate.auditorUid));
     label.append(select);confirm.type='button';confirm.className='secondary';confirm.textContent='Transfer booking';
     transfer.replaceWith(label,confirm);
     select.addEventListener('change',()=>{
      newAuditorSelected=Boolean(select.value);save.disabled=newAuditorSelected;
      status.textContent=newAuditorSelected?'Select Transfer booking to keep the current appointment and ask the new auditor to accept.':'';
     });
     if(!eligible.length){confirm.disabled=true;select.disabled=true;status.textContent='No eligible auditor can take the existing dates.';}
     confirm.addEventListener('click',async()=>{
      if(!select.value||!reason.value.trim()){status.textContent='Select an auditor and enter an internal reason.';return;}
      if(!window.confirm('Transfer the existing appointment? The new auditor must accept it before it becomes Ready.'))return;
      confirm.disabled=true;save.disabled=true;replan.disabled=true;
      try{
       const response=await fetch('/api/v1/manager/auditor-management/audit/transfer',{method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({auditId,fromUid:booking.auditorUid,toUid:select.value,expectedRevision:booking.sourceRevision,
         bookingMode:'KEEP',reason:reason.value.trim(),externalReason:externalReason.value.trim()})});
       const result=await response.json();if(!response.ok||!result.ok)throw Error(errors[result.error]||result.error);
       form.replaceChildren();status.textContent='Booking transferred. Awaiting acceptance by the new auditor.';refresh();
      }catch(error){status.textContent=error.message;confirm.disabled=false;save.disabled=newAuditorSelected;replan.disabled=booking.ecasReviewRequired&&!booking.readyDateAdjustmentEnabled;}
     });
    }catch(error){status.textContent=error.message;transfer.disabled=false;}
   });
  }
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(newAuditorSelected)return;save.disabled=true;status.textContent='Saving…';
   try{
    const response=await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(20000),headers:{'content-type':'application/json'},body:JSON.stringify({
     auditId,expectedRevision:booking.revision,expectedSourceRevision:booking.sourceRevision,requestedBlocks:fields.map(read=>read()),
     reason:reason.value.trim(),externalReason:externalReason.value.trim()})});
    const result=await response.json().catch(()=>null);
    if(response.status>=500||!result)throw new Error('READJUST_SAVE_UNCONFIRMED');
    if(!response.ok||result.success!==true)throw Error((errors[result.error]||result.error||'Readjust could not be saved.')+(result.scope?' ('+result.scope+')':''));
    form.replaceChildren();status.style.color=result.unchanged?'':'#166534';
    status.textContent=result.unchanged?'No change to save.':
     result.ecasQueued?'Saved. ECAS update queued for the test account.':
     result.ecasReviewQueued?'Saved. Review and release the ECAS update in Notifications.':'Saved. The booking has been updated.';
    if(!result.unchanged)refresh();
   }catch(error){
    if(error.name==='TimeoutError'||error instanceof TypeError||error.message==='READJUST_SAVE_UNCONFIRMED'){
     status.textContent='Save could not be confirmed. Close and reopen Readjust to check the saved appointment.';
     refresh();
    }else{
     status.textContent=error.message;
     save.disabled=false;
    }
   }
  });
 }catch(error){status.textContent=error.message;}
}
