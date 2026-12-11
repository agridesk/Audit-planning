export function auditDay20(value){
 const day=String(value??'').trim();
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&new Date(day+'T00:00:00Z').toJSON()?.slice(0,10)===day?day:'';
}

export function operationalDay20(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(new Date(now));
}

export function lastBookedDay20(blocks=[],plannedDate=''){
 return [plannedDate,...blocks.map(block=>block?.date)].map(auditDay20).filter(Boolean).sort().at(-1)||'';
}

export function planningRangeProblem20(fromValue,toValue,today){
 const from=auditDay20(fromValue),to=auditDay20(toValue);
 if(!from||!to)return 'A planning window is missing. Ask the manager to set the start and end dates.';
 if(to<from)return 'The planning window is invalid. Ask the manager to correct the dates.';
 if(to<today)return 'The planning window ended on '+to+'. Ask the manager to update it.';
 return '';
}

export function updateDateRange20(from,through,fillEmpty=true){
 through.min=from.value||'';
 if(from.value&&((through.value&&through.value<from.value)||(!through.value&&fillEmpty)))through.value=from.value;
}

export function updateTimeRange20(from,through,fillEmpty=true){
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

export function bindRange20(from,to,update){
 const sync=(fill)=>update(from,to,fill);
 from.addEventListener('change',()=>sync(true),true);
 if(from.type==='date')from.addEventListener('input',()=>sync(true),true);
 to.addEventListener('change',()=>sync(false),true);
 sync(false);
}
