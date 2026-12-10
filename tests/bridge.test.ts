import test from 'node:test';
import {request as httpRequest} from 'node:http';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AUTH,RESOURCE,DIRECT_SCOPE,OAuthAccounts,verifyIdentity,PublicError} from '../bridge/oauth';
import {validatedBatch,completedResponse,analyzeWithPlan,listModels} from '../bridge/upstream';
import {createBridge,isPrivate} from '../bridge/server';
import {DEFAULT_POLICY} from '../src/lib/core';
import {bridgeUrl} from '../src/lib/llm';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const key={...publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
function jwt(extra:Record<string,unknown>={}){const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'fixture-key'})).toString('base64url'),payload=Buffer.from(JSON.stringify({iss:AUTH,aud:'oaiapp_fixture',sub:'fixture-sub',email:'fixture@example.invalid',exp:Date.now()/1000+3600,nonce:'nonce',...extra})).toString('base64url');return header+'.'+payload+'.'+sign('sha256',Buffer.from(header+'.'+payload),privateKey).toString('base64url');}
const mockKeys:typeof fetch=async url=>new Response(JSON.stringify(String(url).includes('openid-configuration')?{issuer:AUTH,jwks_uri:AUTH+'/.well-known/jwks.json',revocation_endpoint:AUTH+'/revoke'}:{keys:[key]}));
const batch={photos:[{id:'a',width:100,height:100,createdAt:1700000000000,image:'data:image/jpeg;base64,AAAA'}],policy:DEFAULT_POLICY,model:'fixture-model'};
const output={items:[{id:'a',category:'shopping',proposal:'remove',reason:'예제',deleteRuleIds:['delete-temporary'],protectRuleIds:[]}]};
function stream(events:unknown[],chunked=false){const text=events.map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('');const bytes=new TextEncoder().encode(text);return new Response(chunked?new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}}):text,{headers:{'Content-Type':'text/event-stream'}});}
const planComplete=()=>stream([{type:'response.completed',response:{output_text:JSON.stringify({items:output.items.map(a=>({...a,id:'P001'}))})}}],true);
const complete=()=>stream([{type:'response.completed',response:{output_text:JSON.stringify(output)}}],true);
async function vault(fetcher:typeof fetch=mockKeys){const dir=await mkdtemp(join(tmpdir(),'pickwise-test-'));const a=new OAuthAccounts(dir,fetcher);await a.load();return {a,dir,close:()=>rm(dir,{recursive:true,force:true})};}
function signed(a:OAuthAccounts){a.vault.accounts=[{clientId:'oaiapp_fixture',subject:'fixture-sub',email:'fixture@example.invalid',accessToken:'fixture-oauth-token',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,scopes:[DIRECT_SCOPE]}];a.vault.active='oaiapp_fixture';}

test('bridge URL accepts private IPv4 only, without credentials or paths',()=>{assert.equal(bridgeUrl('http://192.168.0.2:8787/'),'http://192.168.0.2:8787');for(const s of ['http://8.8.8.8:8787','http://192.168.0.1.evil.invalid','http://user:pass@127.0.0.1:8787','https://192.168.0.2:8787','http://127.0.0.1:8787/steal','http://127.0.0.1:8787/?x=1'])assert.throws(()=>bridgeUrl(s));assert.equal(isPrivate('203.0.113.1'),false);assert.equal(isPrivate('::ffff:192.168.0.2'),true);});
test('OIDC verifies signature issuer audience nonce expiry and identity',async()=>{assert.equal((await verifyIdentity(jwt(),'oaiapp_fixture','nonce',mockKeys)).subject,'fixture-sub');for(const extra of [{iss:'https://evil.invalid'},{aud:'wrong'},{nonce:'wrong'},{exp:0},{sub:''},{aud:['oaiapp_fixture','other'],azp:'other'}])await assert.rejects(verifyIdentity(jwt(extra),'oaiapp_fixture','nonce',mockKeys));const parts=jwt().split('.');parts[2]=Buffer.alloc(256).toString('base64url');await assert.rejects(verifyIdentity(parts.join('.'),'oaiapp_fixture','nonce',mockKeys));});
test('stable host ID and client registrations survive reload with private local file',async()=>{const v=await vault();try{signed(v.a);await v.a.save();const a=new OAuthAccounts(v.dir,mockKeys);await a.load();assert.equal(a.vault.hostId,v.a.vault.hostId);assert.equal(a.active()?.clientId,'oaiapp_fixture');if(process.platform!=='win32')assert.equal((await stat(join(v.dir,'accounts.json'))).mode&0o777,0o600);}finally{await v.close();}});
test('dynamic OAuth uses PKCE scopes loopback and consumes correct-state callback only once',async()=>{
 let sent:URLSearchParams|undefined;let nonce='';
 const f:typeof fetch=async(url,init)=>{if(String(url).endsWith('/oauth/token')){sent=new URLSearchParams(init?.body as string);return new Response(JSON.stringify({access_token:'fixture-token',refresh_token:'fixture-refresh',expires_in:3600,id_token:jwt({nonce}),scope:DIRECT_SCOPE}));}return mockKeys(url,init);};
 const v=await vault(f);try{const u=new URL(v.a.begin('http://127.0.0.1:8787/auth/callback'));nonce=u.searchParams.get('nonce')!;assert.equal(u.origin,AUTH);assert.equal(u.searchParams.get('client_id'),'dynamic_agent_client');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.match(u.searchParams.get('scope')!,/chatgpt.tokens.use.direct/);await assert.rejects(v.a.callback(new URLSearchParams({state:'bad',code:'x',client_id:'oaiapp_fixture'})));const p=new URLSearchParams({state:u.searchParams.get('state')!,code:'fixture-code',client_id:'oaiapp_fixture'});await v.a.callback(p);assert.equal(sent?.get('client_id'),'oaiapp_fixture');assert.equal(sent?.get('redirect_uri'),'http://127.0.0.1:8787/auth/callback');assert.equal(sent?.get('resource'),RESOURCE);await assert.rejects(v.a.callback(p));const again=new URL(v.a.begin('http://127.0.0.1:9999/auth/callback','oaiapp_fixture'));assert.equal(again.searchParams.get('client_id'),'oaiapp_fixture');assert.equal(again.searchParams.has('agent_name_hint'),false);assert.equal(again.searchParams.get('ext_agent_host_id'),u.searchParams.get('ext_agent_host_id'));}finally{await v.close();}
});
test('missing plan scope cannot invoke inference even with valid sign-in',async()=>{const v=await vault();try{signed(v.a);v.a.active()!.scopes=[];await assert.rejects(v.a.access());}finally{await v.close();}});
test('concurrent refresh rotates credentials once and retains issued registration',async()=>{let count=0;const v=await vault(async(url,init)=>{assert.equal(String(url),AUTH+'/api/accounts/oauth/token');const p=new URLSearchParams(init?.body as string);assert.equal(p.get('client_id'),'oaiapp_fixture');assert.equal(p.get('grant_type'),'refresh_token');assert.equal(p.has('scope'),false);count++;return new Response(JSON.stringify({access_token:'renewed',refresh_token:'rotated',expires_in:3600}));});try{signed(v.a);v.a.active()!.expiresAt=1;const r=await Promise.all([v.a.access(),v.a.access()]);assert.equal(count,1);assert.equal(r[0].accessToken,'renewed');assert.equal(v.a.active()?.refreshToken,'rotated');}finally{await v.close();}});
test('terminal refresh error clears tokens but preserves client mapping and host',async()=>{const v=await vault(async()=>new Response(JSON.stringify({error:'invalid_grant'}),{status:400}));try{signed(v.a);v.a.active()!.expiresAt=1;await assert.rejects(v.a.access());assert.equal(v.a.active()?.accessToken,undefined);assert.equal(v.a.active()?.clientId,'oaiapp_fixture');assert.ok(v.a.vault.hostId);}finally{await v.close();}});
test('transient refresh error preserves credentials for later recovery',async()=>{const v=await vault(async()=>new Response(JSON.stringify({error:'temporarily_unavailable'}),{status:503}));try{signed(v.a);v.a.active()!.expiresAt=1;await assert.rejects(v.a.access());assert.equal(v.a.active()?.refreshToken,'fixture-refresh');}finally{await v.close();}});
test('logout clears local tokens and reports unconfirmed remote revocation',async()=>{const v=await vault(async()=>{throw new Error('offline');});try{signed(v.a);assert.equal(await v.a.signOut(),false);assert.equal(v.a.active()?.accessToken,undefined);assert.equal(v.a.active()?.clientId,'oaiapp_fixture');}finally{await v.close();}});
test('malformed and oversized image batches are rejected before OpenAI requests',()=>{assert.equal(validatedBatch(batch).photos.length,1);for(const b of [{...batch,photos:[]},{...batch,photos:Array(5).fill(batch.photos[0])},{...batch,photos:[{...batch.photos[0],image:'https://evil.invalid/a.jpg'}]},{...batch,photos:[batch.photos[0],batch.photos[0]]},{...batch,photos:[{...batch.photos[0],width:NaN}]}])assert.throws(()=>validatedBatch(b));});
test('stream parser handles split CRLF and only accepts completed output',async()=>{assert.deepEqual(await completedResponse(complete()),{output_text:JSON.stringify(output)});await assert.rejects(completedResponse(stream([{type:'response.output_text.delta',delta:'partial'}])));await assert.rejects(completedResponse(stream([{type:'response.incomplete',response:{}}])));});
test('usage limit failure after output does not apply partial results',async()=>{await assert.rejects(completedResponse(stream([{type:'response.output_text.delta',delta:JSON.stringify(output)},{type:'response.failed',response:{error:{code:'subscription_sharing_usage_limit_exceeded'}}}])),(e:unknown)=>e instanceof PublicError&&e.status===429&&/중단/.test(e.message));});
test('OAuth model catalog uses account visibility and original ordering',async()=>{const m=await listModels('fixture',async(url)=>{assert.equal(String(url),RESOURCE+'/models');return new Response(JSON.stringify({models:[{slug:'a',display_name:'A',visibility:'list'},{slug:'hidden',display_name:'Hidden',visibility:'hide'},{slug:'b',display_name:'B',visibility:'list'}]}));});assert.deepEqual(m.map(x=>x.slug),['a','b']);});
test('plan request uses OAuth bearer, streams and never retries or falls back to paid API',async()=>{let calls=0;let payload:any;const f:typeof fetch=async(url,init)=>{calls++;assert.equal(String(url),RESOURCE+'/responses');assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer fixture-oauth-token');payload=JSON.parse(String(init?.body));return new Response(JSON.stringify({error:{code:'subscription_sharing_usage_limit_exceeded'}}),{status:429});};await assert.rejects(analyzeWithPlan(batch,'fixture-oauth-token',[{slug:'fixture-model',display_name:'Fixture'}],new AbortController().signal,f));assert.equal(calls,1);assert.equal(payload.stream,true);assert.equal(payload.store,false);assert.equal(payload.max_output_tokens,undefined);assert.equal(payload.service_tier,undefined);});
test('successful plan analysis validates IDs before returning candidates',async()=>{const r=await analyzeWithPlan(batch,'fixture',[{slug:'fixture-model',display_name:'Fixture'}],new AbortController().signal,async()=>planComplete());assert.equal(r.items.length,1);await assert.rejects(analyzeWithPlan(batch,'fixture',[],new AbortController().signal,async()=>{throw new Error('must not call');}));});
test('HTTP bridge enforces CSRF, one-use pairing, credits confirmation and session secrecy',async()=>{
 const v=await vault();const b=createBridge(v.a);await new Promise<void>(r=>b.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(b.server.address() as {port:number}).port;
 const post=(path:string,body:unknown,headers:Record<string,string>={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  assert.equal((await fetch(url+'/session')).status,401);
  const html=await (await fetch(url)).text();assert.doesNotMatch(html,/fixture-oauth-token|fixture-refresh/);const csrf=html.match(/const csrf="([A-Za-z0-9_-]+)"/)![1];
  assert.equal((await post('/admin/credits',{confirmed:true})).status,403);
  assert.equal((await post('/admin/credits',{confirmed:true},{'X-Pickwise-Admin':csrf,Origin:'https://evil.invalid'})).status,403);
  const code=b.pairingCode();const pair=await (await post('/pair',{code})).json();assert.ok(pair.token);assert.equal(pair.access_token,undefined);
  assert.equal((await post('/pair',{code})).status,429);
  const auth={Authorization:'Bearer '+pair.token};assert.equal((await post('/analyze',batch,auth)).status,403);
  assert.equal((await post('/admin/credits',{confirmed:true},{'X-Pickwise-Admin':csrf})).status,200);
  const status=await (await fetch(url+'/session',{headers:auth})).json();assert.equal(status.creditsConfirmed,true);assert.equal(status.connected,false);
  const spoofed=await new Promise<number>((resolve,reject)=>{const r=httpRequest(url,{headers:{Host:'evil.invalid'}},res=>{res.resume();resolve(res.statusCode!);});r.on('error',reject);r.end();});assert.equal(spoofed,403);
  assert.equal((await post('/admin/logout',{}, {'X-Pickwise-Admin':csrf})).status,200);
  assert.equal((await fetch(url+'/session',{headers:auth})).status,401);
 }finally{b.close();await new Promise<void>(r=>b.server.close(()=>r()));await v.close();}
});

test('HTTP photo analysis traverses only the paired OAuth plan route and stops on quota',async()=>{
 let call=0,fail=false;
 const upstream:typeof fetch=async(url,init)=>{
  assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer fixture-oauth-token');
  if(String(url)===RESOURCE+'/models')return new Response(JSON.stringify({models:[{slug:'fixture-model',display_name:'Fixture',visibility:'list'}]}));
  assert.equal(String(url),RESOURCE+'/responses');call++;if(fail)return stream([{type:'response.failed',response:{error:{code:'subscription_sharing_usage_limit_exceeded'}}}]);return planComplete();
 };
 const v=await vault();signed(v.a);const b=createBridge(v.a,upstream);await new Promise<void>(r=>b.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(b.server.address() as {port:number}).port;
 const post=(path:string,body:unknown,headers:Record<string,string>={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  const html=await (await fetch(url)).text(),csrf=html.match(/const csrf="([A-Za-z0-9_-]+)"/)![1];
  await post('/admin/credits',{confirmed:true},{'X-Pickwise-Admin':csrf});
  const pair=await (await post('/pair',{code:b.pairingCode()})).json(),auth={Authorization:'Bearer '+pair.token};
  const success=await post('/analyze',batch,auth);assert.equal(success.status,200);assert.deepEqual(await success.json(),output);
  fail=true;const failed=await post('/analyze',batch,auth);assert.equal(failed.status,429);assert.match((await failed.json()).error,/중단/);assert.equal(call,2);
  const status=await (await fetch(url+'/session',{headers:auth})).json();assert.match(status.blocked,/중단/);assert.equal(status.access_token,undefined);
 }finally{b.close();await new Promise<void>(r=>b.server.close(()=>r()));await v.close();}
});

test('HTTP coach requires pairing and credit confirmation, shares inference lock, and cancels on revocation',async()=>{
 let started!:()=>void;const ready=new Promise<void>(r=>started=r);let calls=0;
 const upstream:typeof fetch=async(url,init)=>{
  if(String(url)===RESOURCE+'/models')return new Response(JSON.stringify({models:[{slug:'fixture-model',display_name:'Fixture',visibility:'list'}]}));
  calls++;started();return new Promise<Response>((_resolve,reject)=>{const signal=init!.signal!;const cancel=()=>reject(new DOMException('cancelled','AbortError'));if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});});
 };
 const v=await vault();signed(v.a);const b=createBridge(v.a,upstream);await new Promise<void>(r=>b.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(b.server.address() as {port:number}).port;
 const post=(path:string,body:unknown,headers:Record<string,string>={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const input={model:'fixture-model',policy:DEFAULT_POLICY,messages:[{role:'user',content:'인물은 보호해 줘'}]};
 try{
  assert.equal((await post('/coach',input)).status,401);
  const html=await (await fetch(url)).text(),csrf=html.match(/const csrf="([A-Za-z0-9_-]+)"/)![1],admin={'X-Pickwise-Admin':csrf};
  const pair=await (await post('/pair',{code:b.pairingCode()})).json(),auth={Authorization:'Bearer '+pair.token};
  assert.equal((await post('/coach',input,auth)).status,403);assert.equal(calls,0);
  await post('/admin/credits',{confirmed:true},admin);
  const running=post('/coach',input,auth);await ready;
  assert.equal((await post('/analyze',batch,auth)).status,409);
  await post('/admin/credits',{confirmed:false},admin);
  assert.equal((await running).status,502);assert.equal(calls,1);
  assert.equal((await post('/coach',input,auth)).status,403);
 }finally{b.close();await new Promise<void>(r=>b.server.close(()=>r()));await v.close();}
});

test('HTTP coach returns questions then validated draft and reports malformed response explicitly',async()=>{
 let mode='questions',calls=0;
 const upstream:typeof fetch=async(url,init)=>{
  if(String(url)===RESOURCE+'/models')return new Response(JSON.stringify({models:[{slug:'fixture-model',display_name:'Fixture',visibility:'list'}]}));
  calls++;const request=JSON.parse(String(init?.body));assert.equal(request.text.format.name,'cleanup_coach');assert.doesNotMatch(JSON.stringify(request),/input_image|image_url/);
  const {draftFromPolicy}=await import('../src/lib/coach');const proposal=draftFromPolicy(DEFAULT_POLICY);proposal.protectRules[1].enabled=true;
  const output=mode==='questions'?{reply:'인물은 보관할까요?',questions:['인물 사진을 보호할까요?'],proposal:null}:mode==='proposal'?{reply:'인물 보호를 제안함.',questions:[],proposal}:{reply:'잘못된 변경안',questions:[],proposal:{}};
  return stream([{type:'response.completed',response:{output_text:JSON.stringify(output)}}]);
 };
 const v=await vault();signed(v.a);const b=createBridge(v.a,upstream);await new Promise<void>(r=>b.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(b.server.address() as {port:number}).port;
 const post=(path:string,body:unknown,headers:Record<string,string>={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  const html=await (await fetch(url)).text(),csrf=html.match(/const csrf="([A-Za-z0-9_-]+)"/)![1];await post('/admin/credits',{confirmed:true},{'X-Pickwise-Admin':csrf});
  const pair=await (await post('/pair',{code:b.pairingCode()})).json(),auth={Authorization:'Bearer '+pair.token},input={model:'fixture-model',policy:DEFAULT_POLICY,messages:[{role:'user',content:'내 기준을 맞추고 싶어'}]};
  const first=await post('/coach',input,auth);assert.equal(first.status,200);assert.equal((await first.json()).proposal,null);
  mode='proposal';const second=await post('/coach',{...input,messages:[...input.messages,{role:'assistant',content:'인물은 보관할까요?'},{role:'user',content:'응 남겨줘'}]},auth);assert.equal(second.status,200);assert.equal((await second.json()).proposal.protectRules[1].enabled,true);
  mode='invalid';const bad=await post('/coach',input,auth);assert.equal(bad.status,502);assert.equal((await bad.json()).code,'invalid_coach_response');assert.equal(calls,3);
 }finally{b.close();await new Promise<void>(r=>b.server.close(()=>r()));await v.close();}
});

test('PC photo-free probe is CSRF gated, reports admission errors, and accepts completed JSON without retries',async()=>{
 let count=0,fail=false;const upstream:typeof fetch=async(url,init)=>{
  if(String(url)===RESOURCE+'/models')return new Response(JSON.stringify({models:[{slug:'fixture-model',display_name:'Fixture',visibility:'list'}]}));
  count++;const body=JSON.parse(String(init?.body));assert.equal(body.model,'fixture-model');assert.equal(body.stream,true);assert.doesNotMatch(JSON.stringify(body),/image_url|input_image|json_schema|policy/);
  return new Response(JSON.stringify(fail?{detail:'Direct routing not enabled'}:{object:'response',status:'completed',output_text:'PICKWISE_OK'}),{status:fail?503:200,headers:{'Content-Type':'application/json','x-request-id':'req_probe'}});
 };
 const v=await vault();signed(v.a);const b=createBridge(v.a,upstream);await new Promise<void>(r=>b.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(b.server.address() as {port:number}).port;
 const post=(body:unknown,headers:Record<string,string>={})=>fetch(url+'/admin/probe',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{
  const html=await (await fetch(url)).text();assert.match(html,/Pickwise 1.4.1/);assert.match(html,/사진 없이 AI 연결 1회 시험/);
  const {Script}=await import('node:vm');new Script(html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)![1]);
  const csrf=html.match(/const csrf="([A-Za-z0-9_-]+)"/)![1],admin={'X-Pickwise-Admin':csrf};
  assert.equal((await post({})).status,403);assert.equal((await post({},admin)).status,403);assert.equal(count,0);
  await fetch(url+'/admin/credits',{method:'POST',headers:{'Content-Type':'application/json',...admin},body:JSON.stringify({confirmed:true})});
  const ok=await post({},admin);assert.equal(ok.status,200);assert.equal((await ok.json()).ok,true);assert.equal(count,1);
  fail=true;const bad=await post({},admin);assert.equal(bad.status,503);assert.match((await bad.json()).error,/HTTP 503.*JSON detail.*Direct routing not enabled/);assert.equal(count,2);
  const page=await (await fetch(url)).text();assert.match(page,/Direct routing not enabled/);assert.doesNotMatch(page,/fixture-oauth-token|fixture-refresh/);
 }finally{b.close();await new Promise<void>(r=>b.server.close(()=>r()));await v.close();}
});
