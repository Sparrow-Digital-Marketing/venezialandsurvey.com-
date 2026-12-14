import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../app/api/contact/route.ts';

const originalFetch=globalThis.fetch;
const originalEnv={...process.env};
afterEach(()=>{
 globalThis.fetch=originalFetch;
 for(const key of ['RESEND_API_KEY','CONTACT_FROM_EMAIL','CONTACT_TO_EMAIL']){
  if(originalEnv[key]===undefined)delete process.env[key];else process.env[key]=originalEnv[key];
 }
});
const valid={company:'Example Builders LLC',firstName:'Test',lastName:'Visitor',email:'visitor@example.com',phone:'585-555-0100',message:'Example form test message.',website:''};
let ipCounter=0;
const request=(data,ip=`203.0.113.${++ipCounter}`)=>new Request('https://venezialandsurvey.vercel.app/api/contact',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://venezialandsurvey.vercel.app','X-Forwarded-For':ip},body:JSON.stringify(data)});

test('invalid submissions never call an email provider',async()=>{
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 for(const data of [{...valid,email:'invalid'},{...valid,message:''},{...valid,firstName:''},{...valid,firstName:'x'.repeat(101)},{...valid,phone:'1'.repeat(61)},{...valid,company:'x'.repeat(201)}])assert.equal((await POST(request(data))).status,400);
 assert.equal((await POST(request({...valid,message:'x'.repeat(13000)}))).status,413);
});
test('spam trap submissions do not send email',async()=>{
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 assert.deepEqual(await (await POST(request({...valid,website:'spam'}))).json(),{ok:true});
});
test('unconfigured delivery reports failure instead of success',async()=>{
 delete process.env.RESEND_API_KEY;delete process.env.CONTACT_FROM_EMAIL;
 const r=await POST(request(valid));assert.equal(r.status,502);const e=(await r.json()).error;assert.match(e,/585-396-3267/);assert.match(e,/info@veneziasurvey.com/);assert.doesNotMatch(e,/sparrowdigital/);
});
test('configured delivery uses the configured recipient and visitor reply-to without accepting a client-supplied recipient',async()=>{
 process.env.RESEND_API_KEY='example-test-key';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 let captured;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');captured=JSON.parse(options.body);return Response.json({id:'example-message-id'})};
 const r=await POST(request({...valid,to:'unapproved@example.com'}));
 assert.equal(r.status,200);assert.deepEqual(captured.to,['office@example.com']);assert.equal(captured.reply_to,valid.email);assert.match(captured.text,/Test Visitor/);assert.match(captured.text,/585-555-0100/);assert.match(captured.text,/Company: Example Builders LLC/);
});
test('provider rejection preserves failure and does not expose provider details',async()=>{
 process.env.RESEND_API_KEY='example-test-key';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';
 globalThis.fetch=async()=>Response.json({message:'Private provider diagnostic'},{status:403});
 const r=await POST(request(valid));assert.equal(r.status,502);assert.doesNotMatch(JSON.stringify(await r.json()),/Private provider/);
});
test('cross-site submissions are rejected',async()=>{
 const r=new Request('https://venezialandsurvey.vercel.app/api/contact',{method:'POST',headers:{Origin:'https://other.example'},body:JSON.stringify(valid)});
 assert.equal((await POST(r)).status,403);
});
test('same-site submissions work behind the hosting proxy',async()=>{
 delete process.env.RESEND_API_KEY;
 const r=new Request('http://0.0.0.0:3092/api/contact',{method:'POST',headers:{Host:'localhost:3092',Origin:'http://localhost:3092','Content-Type':'application/json','X-Forwarded-For':'198.51.100.200'},body:JSON.stringify(valid)});
 assert.equal((await POST(r)).status,502);
});
test('invalid configured recipient fails closed',async()=>{
 process.env.RESEND_API_KEY='example-test-key';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='not-an-address';
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 assert.equal((await POST(request(valid))).status,502);
});
test('sixth submission from one IP within ten minutes is rate limited',async()=>{
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 const ip='192.0.2.77';
 for(let i=0;i<5;i++)assert.equal((await POST(request({...valid,website:'spam'},ip))).status,200);
 const r=await POST(request(valid,ip));assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'600');
 assert.equal((await POST(request({...valid,website:'spam'},'192.0.2.78'))).status,200);
});
test('honeypot is offscreen, aria-hidden and out of tab order, not display:none',async()=>{
 const {readFile}=await import('node:fs/promises');
 const html=JSON.stringify(JSON.parse(await readFile(new URL('../source/replica/contact.json',import.meta.url),'utf8')));
 const box=html.match(/<div id=\\"wpforms-2500-field_4-container\\"[^>]*>/)[0];
 assert.match(box,/aria-hidden=\\"true\\"/);assert.match(box,/left:-9999px/);assert.doesNotMatch(box,/display:none|hidden=\\"\\"/);
 assert.match(html,/name=\\"website\\" autocomplete=\\"off\\" tabindex=\\"-1\\"/);
});
test('missing recipient fails closed with no fallback address',async()=>{
 process.env.RESEND_API_KEY='example-test-key';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';delete process.env.CONTACT_TO_EMAIL;
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 const r=await POST(request(valid));assert.equal(r.status,502);assert.match((await r.json()).error,/585-396-3267/);
});
test('company name is optional and shown as not provided',async()=>{
 process.env.RESEND_API_KEY='example-test-key';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 let captured;
 globalThis.fetch=async(url,options)=>{captured=JSON.parse(options.body);return Response.json({id:'example-message-id'})};
 const noCompany={...valid};delete noCompany.company;
 const r=await POST(request(noCompany));
 assert.equal(r.status,200);assert.match(captured.text,/Company: Not provided/);
});
const captureErrors=async fn=>{const lines=[];const orig=console.error;console.error=(...a)=>lines.push(a.join(' '));try{await fn()}finally{console.error=orig}return lines};
test('config failure logs one line with env presence only',async()=>{
 delete process.env.RESEND_API_KEY;process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=()=>{throw Error('Unexpected outbound request')};
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 assert.equal(lines.length,1);const log=JSON.parse(lines[0]);
 assert.equal(log.event,'contact_send_failed');assert.equal(log.stage,'config');
 assert.deepEqual(log.env,{RESEND_API_KEY:false,CONTACT_FROM_EMAIL:true,CONTACT_TO_EMAIL:true});assert.equal(log.recipient_valid,true);
 for(const secret of ['forms@example.com','office@example.com',valid.email,valid.firstName,valid.message,valid.company])assert.ok(!lines[0].includes(secret),secret);
});
test('Resend refusal logs status and error name only, never provider text, the key or visitor input',async()=>{
 process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=async()=>Response.json({statusCode:403,name:'validation_error',message:'You can only send testing emails to your own email address (owner@example.com). API key re_example_secret_value is invalid; token abcdefghijklmnopqrstuvwxyz0123456789 rejected.'},{status:403});
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 assert.equal(lines.length,1);const log=JSON.parse(lines[0]);
 assert.equal(log.stage,'resend');assert.equal(log.resend_status,403);assert.equal(log.resend_error,'validation_error');assert.equal(log.resend_message,undefined);
 for(const secret of ['re_example_secret_value','owner@example.com','office@example.com','forms@example.com','abcdefghijklmnopqrstuvwxyz0123456789',valid.email,valid.message])assert.ok(!lines[0].includes(secret),secret);
});
test('network error to Resend logs the error name only',async()=>{
 process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=async()=>{throw new TypeError('fetch failed')};
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 const log=JSON.parse(lines[0]);assert.equal(log.stage,'request');assert.equal(log.error,'TypeError');
});
test('successful send logs nothing',async()=>{
 process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=async()=>Response.json({id:'example-message-id'});
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,200));
 assert.equal(lines.length,0);
});
test('visitor values echoed by the provider are never logged',async()=>{
 process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=async()=>Response.json({name:`validation_error ${valid.firstName}`,message:`Bad body: ${valid.firstName} ${valid.lastName} ${valid.company} ${valid.phone} ${valid.message}`},{status:400});
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 for(const line of lines)for(const v of [valid.firstName,valid.lastName,valid.company,valid.phone,valid.message,valid.email])assert.ok(!line.includes(v),v);
 assert.equal(JSON.parse(lines.at(-1)).resend_error,undefined);
});
test('request errors log the underlying cause code',async()=>{
 process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com';
 globalThis.fetch=async()=>{throw new TypeError('fetch failed',{cause:Object.assign(new Error('getaddrinfo'),{code:'ENOTFOUND'})})};
 const lines=await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 const log=JSON.parse(lines[0]);assert.equal(log.stage,'request');assert.equal(log.cause_code,'ENOTFOUND');
});
const configure=()=>{process.env.RESEND_API_KEY='re_example_secret_value';process.env.CONTACT_FROM_EMAIL='Website <forms@example.com>';process.env.CONTACT_TO_EMAIL='office@example.com'};
test('Resend 422 on reply_to is retried once without reply_to and the lead still goes out',async()=>{
 configure();const sent=[];
 globalThis.fetch=async(url,options)=>{const b=JSON.parse(options.body);sent.push(b);return 'reply_to' in b?Response.json({statusCode:422,name:'validation_error',message:'Invalid `reply_to` field.'},{status:422}):Response.json({id:'example-message-id'})};
 const lines=await captureErrors(async()=>{const r=await POST(request(valid));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true})});
 assert.equal(sent.length,2);assert.equal(sent[0].reply_to,valid.email);assert.ok(!('reply_to' in sent[1]));
 assert.deepEqual(sent[1].to,['office@example.com']);assert.match(sent[1].text,/visitor@example\.com \(not set as reply-to/);assert.match(sent[1].text,/Example form test message\./);
 assert.deepEqual(lines.map(l=>JSON.parse(l)),[{event:'contact_reply_to_dropped',reason:'resend_422'}]);
});
test('an address that fails the strict check is sent without reply_to on the first try',async()=>{
 configure();
 for(const email of ['a@b.c','first..last@example.com','.lead@example.com','name@-example.com','name@example.c0m','naïve@example.com','x@example.com.','x'.repeat(65)+'@example.com','ok@exa_mple.com','"quoted"@example.com']){
  const sent=[];globalThis.fetch=async(url,options)=>{sent.push(JSON.parse(options.body));return Response.json({id:'example-message-id'})};
  const lines=await captureErrors(async()=>assert.equal((await POST(request({...valid,email}))).status,200,email));
  assert.equal(sent.length,1,email);assert.ok(!('reply_to' in sent[0]),email);assert.ok(sent[0].text.includes(email),email);
  assert.deepEqual(lines.map(l=>JSON.parse(l)),[{event:'contact_reply_to_dropped',reason:'strict_check'}],email);
 }
});
test('normal addresses keep reply_to and send once',async()=>{
 configure();
 for(const email of ['visitor@example.com','first.last+tag@sub.example.co.uk','o\'brien@example.org','x@xn--bcher-kva.example','A_B-c@Example.COM']){
  const sent=[];globalThis.fetch=async(url,options)=>{sent.push(JSON.parse(options.body));return Response.json({id:'example-message-id'})};
  const lines=await captureErrors(async()=>assert.equal((await POST(request({...valid,email}))).status,200,email));
  assert.equal(sent.length,1,email);assert.equal(sent[0].reply_to,email);assert.equal(lines.length,0,email);
 }
});
test('if the retry without reply_to also fails, the visitor gets the call/email message and only status is logged',async()=>{
 configure();let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({statusCode:422,name:'validation_error',message:`Invalid field ${valid.email}`},{status:422})};
 const lines=await captureErrors(async()=>{const r=await POST(request(valid));assert.equal(r.status,502);const e=(await r.json()).error;assert.match(e,/585-396-3267/);assert.match(e,/info@veneziasurvey.com/)});
 assert.equal(calls,2);
 const logs=lines.map(l=>JSON.parse(l));assert.equal(logs.length,2);assert.equal(logs[0].event,'contact_reply_to_dropped');
 assert.equal(logs[1].stage,'resend');assert.equal(logs[1].resend_status,422);assert.equal(logs[1].resend_message,undefined);
 for(const l of lines)assert.ok(!l.includes(valid.email));
});
test('non-422 failures are not retried',async()=>{
 configure();let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({name:'internal_server_error'},{status:500})};
 await captureErrors(async()=>assert.equal((await POST(request(valid))).status,502));
 assert.equal(calls,1);
});
