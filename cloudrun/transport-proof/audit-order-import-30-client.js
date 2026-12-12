const form = document.getElementById('import-preview');
const status = document.getElementById('status');
const results = document.getElementById('results');

function line(text){
 const element=document.createElement('p');
 element.textContent=text;
 return element;
}

form.addEventListener('submit',async event=>{
 event.preventDefault();
 const button=form.querySelector('button');
 const file=form.elements.file.files[0];
 results.replaceChildren();
 if(!file||file.size>65536){
  status.textContent='Choose a CSV file no larger than 64 KiB.';
  return;
 }
 button.disabled=true;
 status.textContent='Checking orders…';
 try{
  const response=await fetch('/api/v1/manager/audit-order-import/preview',{
   method:'POST',
   headers:{'content-type':'application/json'},
   body:JSON.stringify({csv:await file.text(),clientCode:form.elements.client.value,delimiter:form.elements.delimiter.value})
  });
  const result=await response.json();
  if(!response.ok||result.ok!==true)throw Error(result.error||'IMPORT_PREVIEW_FAILED');
  const count=disposition=>result.rows.filter(row=>row.disposition===disposition).length;
  status.textContent=result.rows.length+' rows · '+count('REVIEW')+' require review · '+count('SKIP')+' already present · '+count('BLOCK')+' blocked';
  for(const row of result.rows){
   const item=document.createElement('article');
   item.append(line('Row '+row.row+' · '+row.disposition),line(row.code));
   if(row.externalOrderId)item.append(line(row.externalOrderId+' · '+row.companyUid+' · '+row.scopeCodes.join(', ')));
   if(row.from)item.append(line(row.from+' to '+row.through));
   results.append(item);
  }
 }catch(error){
  status.textContent='Preview unavailable. '+error.message;
 }finally{button.disabled=false;}
});
