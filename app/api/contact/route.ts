export const runtime='nodejs';

const contactRecipient=()=>process.env.CONTACT_TO_EMAIL?.trim()||'';
const failure=()=>'Your message could not be sent. Please call 585-396-3267 or email info@veneziasurvey.com.';
const RATE_LIMIT=5,RATE_WINDOW_MS=10*60*1000;
const hits=new Map<string,number[]>();
const clientIp=(request:Request)=>request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||request.headers.get('x-real-ip')?.trim()||'unknown';
function rateLimited(ip:string,now=Date.now()){
 const recent=(hits.get(ip)||[]).filter(t=>now-t<RATE_WINDOW_MS);
 if(recent.length>=RATE_LIMIT){hits.set(ip,recent);return true}
 recent.push(now);hits.set(ip,recent);
 if(hits.size>5000)for(const [k,v] of hits)if(!v.some(t=>now-t<RATE_WINDOW_MS))hits.delete(k);
 return false;
}
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
// One structured line per failed send. Logs only which env names are set (never values), Resend's status code
// and its fixed error name; provider message text and visitor input are never logged.
const clean=(v:unknown,inputs:string[]=[])=>typeof v==='string'?inputs.filter(x=>x.length>=2).sort((a,b)=>b.length-a.length).reduce((t,x)=>t.split(x).join('[input]'),v).replace(/[^\s@<>"']+@[^\s@<>"']+/g,'[email]').replace(/\bre_[A-Za-z0-9_-]{6,}/g,'[key]').replace(/[A-Za-z0-9_-]{32,}/g,'[token]').slice(0,200):undefined;
function logFailure(stage:string,extra:Record<string,unknown>){
 console.error(JSON.stringify({event:'contact_send_failed',stage,env:{RESEND_API_KEY:!!process.env.RESEND_API_KEY,CONTACT_FROM_EMAIL:!!process.env.CONTACT_FROM_EMAIL,CONTACT_TO_EMAIL:!!process.env.CONTACT_TO_EMAIL},...extra}));
}

// Strict address check for reply_to: dot-atom local part (max 64), DNS-style domain labels and a 2+ letter
// (or punycode) top-level domain, ASCII only, max 254 characters.
const strictEmailPattern=/^(?=.{3,254}$)(?=[^@]{1,64}@)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;
const strictEmail=(v:string)=>strictEmailPattern.test(v);
// Resend error names are fixed codes (e.g. validation_error); anything else is dropped so no visitor text is logged.
const errorName=(v:unknown)=>typeof v==='string'&&/^[a-z_]{1,40}$/.test(v)?v:undefined;
function logReplyToDropped(reason:'strict_check'|'resend_422'){
 console.error(JSON.stringify({event:'contact_reply_to_dropped',reason}));
}
function sendNotice(key:string,from:string,recipient:string,replyTo:string|undefined,company:string,first:string,last:string,email:string,phone:string,message:string){
 const emailLine=replyTo?`Email: ${email}`:`Email: ${email} (not set as reply-to; copy this address into a new email to reply)`;
 return fetch('https://api.resend.com/emails',{
  method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
  body:JSON.stringify({from,to:[recipient],...(replyTo?{reply_to:replyTo}:{}),subject:'Venezia website inquiry',
   text:`Company: ${company||'Not provided'}\nName: ${first} ${last}\n${emailLine}\nPhone: ${phone||'Not provided'}\n\n${message}`}),
  signal:AbortSignal.timeout(15000)
 });
}

export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(origin){
  try{
   const host=request.headers.get('host')||new URL(request.url).host;
   if(new URL(origin).host!==host)throw Error('Origin mismatch');
  }catch{return Response.json({error:'Invalid request origin.'},{status:403})}
 }
 if(rateLimited(clientIp(request)))return Response.json({error:'Too many submissions. Please wait a few minutes, or call 585-396-3267.'},{status:429,headers:{'Retry-After':'600'}});
 let raw:string;
 try{raw=await request.text()}catch{return Response.json({error:'Invalid form submission.'},{status:400})}
 if(new TextEncoder().encode(raw).length>12000)return Response.json({error:'Please shorten your message.'},{status:413});
 let data:Record<string,unknown>;
 try{
  data=request.headers.get('content-type')?.includes('application/json')?JSON.parse(raw):Object.fromEntries(new URLSearchParams(raw));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid data');
 }catch{return Response.json({error:'Invalid form submission.'},{status:400})}
 const field=(name:string)=>typeof data[name]==='string'?(data[name] as string).trim():'';
 if(field('website'))return Response.json({ok:true});
 const company=field('company'),first=field('firstName'),last=field('lastName'),email=field('email'),phone=field('phone'),message=field('message');
 if(!first||!last||!emailPattern.test(email)||!message||company.length>200||first.length>100||last.length>100||email.length>254||phone.length>60||message.length>8000){
  return Response.json({error:'Please enter your first and last name, a valid email address, and your message.'},{status:400});
 }
 const key=process.env.RESEND_API_KEY;
 const from=process.env.CONTACT_FROM_EMAIL;
 const recipient=contactRecipient();
 if(!key||!from||!emailPattern.test(recipient)){
  logFailure('config',{recipient_valid:emailPattern.test(recipient)});
  return Response.json({error:failure()},{status:502});
 }
 try{
  // Resend rejects the whole send (422) when reply_to is not a valid address, which loses the lead.
  // Only use the visitor email as reply_to when it passes a strict check; if Resend still returns 422,
  // retry once without reply_to so the office notification always goes out (the email stays in the body).
  const useReplyTo=strictEmail(email);
  if(!useReplyTo)logReplyToDropped('strict_check');
  let response=await sendNotice(key,from,recipient,useReplyTo?email:undefined,company,first,last,email,phone,message);
  if(response.status===422&&useReplyTo){
   logReplyToDropped('resend_422');
   response=await sendNotice(key,from,recipient,undefined,company,first,last,email,phone,message);
  }
  if(!response.ok){
   const body=await response.json().catch(()=>({}));
   logFailure('resend',{resend_status:response.status,resend_error:errorName(body?.name)});
   return Response.json({error:failure()},{status:502});
  }
  const result=await response.json();
  if(typeof result.id!=='string'){logFailure('resend_no_id',{resend_status:response.status});return Response.json({error:failure()},{status:502})}
  return Response.json({ok:true});
 }catch(error){
  const cause=error instanceof Error?(error.cause as {code?:unknown}|undefined)?.code:undefined;
  logFailure('request',{error:clean(error instanceof Error?error.name:'unknown'),cause_code:typeof cause==='string'&&/^[A-Z0-9_]{1,40}$/.test(cause)?cause:undefined});
  return Response.json({error:failure()},{status:502});
 }
}
