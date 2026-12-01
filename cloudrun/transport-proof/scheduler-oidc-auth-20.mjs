export function createSchedulerOidcVerifier20({serviceEmail,audience,fetchImpl=fetch,now=Date.now}={}){
 let target;
 try{target=new URL(audience);}catch{throw Error('SCHEDULER_OIDC_CONFIG');}
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(serviceEmail||'')||
    target.protocol!=='https:'||target.origin!==audience)
  throw Error('SCHEDULER_OIDC_CONFIG');
 return async function verify(auth){
  const matched=/^Bearer ([A-Za-z0-9._-]+)$/.exec(String(auth||''));
  if(!matched)return false;
  const response=await fetchImpl('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(matched[1]),{
   signal:AbortSignal.timeout(10000)});
  if(!response.ok)return false;
  const t=await response.json();
  return t.aud===audience&&t.email===serviceEmail&&
   (t.email_verified===true||t.email_verified==='true')&&
   ['https://accounts.google.com','accounts.google.com'].includes(t.iss)&&
   Number(t.exp)>Math.floor(now()/1000)&&typeof t.sub==='string'&&t.sub.length>0;
 };
}
