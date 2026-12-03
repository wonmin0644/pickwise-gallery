import test from 'node:test';
import assert from 'node:assert/strict';
import {completedResponse,analyzeWithPlan,probeWithPlan} from '../bridge/upstream';
import {coachWithPlan} from '../bridge/coach';
import {PublicError} from '../bridge/oauth';
import {clonePolicy} from '../src/lib/core';
const output={items:[{id:'P001',category:'shopping',proposal:'remove',reason:'지난 안내',deleteRuleIds:['delete-temporary'],protectRuleIds:[]}]};
const completed=(value:unknown)=>({id:'resp_fixture',object:'response',status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(value)}]}]});
const raw={photos:[{id:'original-id',width:100,height:100,image:'data:image/jpeg;base64,AAAA'}],policy:clonePolicy(),model:'fixture'};
const models=[{slug:'fixture',display_name:'Fixture'}];
const event=(value:unknown)=>'event: response.completed\r\ndata: '+JSON.stringify({type:'response.completed',response:value})+'\r\n\r\n';
function chunked(text:string,contentType?:string){const bytes=new TextEncoder().encode(text);return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=3)c.enqueue(bytes.slice(i,i+3));c.close();}}),{headers:contentType?{'Content-Type':contentType}:{}});}
test('SSE body remains readable when headers are missing mixed-case or mislabeled JSON',async()=>{
 const value=completed(output);
 for(const type of [undefined,'Text/Event-Stream; charset=UTF-8','application/json','application/octet-stream'])assert.deepEqual(await completedResponse(chunked('\uFEFF: keepalive\r\n\r\n'+event(value),type)),value);
});
test('completed Responses JSON works for both photo analysis and coach without resending the request',async()=>{
 let calls=0;
 const a=await analyzeWithPlan(raw,'fixture',models,new AbortController().signal,async(_url,init)=>{calls++;assert.equal((init?.headers as Record<string,string>).Accept,'text/event-stream');return new Response(JSON.stringify(completed(output)),{headers:{'Content-Type':'application/json'}});});assert.equal(a.items[0].id,'original-id');assert.equal(calls,1);
 const result=await coachWithPlan({model:'fixture',policy:clonePolicy(),messages:[{role:'user',content:'캡처를 적극 정리하고 싶어'}]},'fixture',models,new AbortController().signal,async()=>{calls++;return new Response(JSON.stringify(completed({reply:'인물 사진도 정리할까요?',questions:['인물 사진 보호 여부를 알려 주세요.'],proposal:null})),{headers:{'Content-Type':'application/json'}});});assert.equal(result.questions.length,1);assert.equal(calls,2);
});
test('a bare JSON payload or incomplete response never becomes completed inference',async()=>{
 for(const body of [output,{output_text:JSON.stringify(output)},{...completed(output),status:'incomplete'},{...completed(output),status:'in_progress'},{type:'response.completed',response:null},{type:'response.completed',response:{status:'failed'}}])await assert.rejects(completedResponse(new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}})),e=>e instanceof PublicError&&e.code==='upstream_json_not_completed');
});
test('JSON detail admission failures preserve HTTP body shape request ID and safe reason',async()=>{
 await assert.rejects(completedResponse(new Response(JSON.stringify({detail:'Direct routing is not enabled for this request'}),{status:503,headers:{'Content-Type':'application/json','x-request-id':'req_fixture'}})),e=>e instanceof PublicError&&e.status===503&&/HTTP 503; application\/json; JSON detail; 요청 req_fixture/.test(e.message)&&/Direct routing is not enabled/.test(e.message));
});
test('HTTP 200 JSON errors reveal the actual error instead of a generic stream mismatch',async()=>{
 await assert.rejects(completedResponse(new Response(JSON.stringify({error:{code:'subscription_sharing_unsupported_capability',param:'text.format',message:'Unsupported response format'}}),{headers:{'Content-Type':'application/json'}})),e=>e instanceof PublicError&&e.code==='subscription_sharing_unsupported_capability'&&/HTTP 200/.test(e.message)&&/param=text.format/.test(e.message)&&/Unsupported response format/.test(e.message));
});
test('unexpected HTML or empty response is explicit without disclosing body content',async()=>{
 for(const r of [new Response('<!doctype html><html>secret-private-email@example.invalid</html>',{headers:{'Content-Type':'text/html'}}),new Response('',{headers:{'Content-Type':'application/json'}})])await assert.rejects(completedResponse(r),e=>e instanceof PublicError&&e.code==='unexpected_upstream_response'&&!/secret-private/.test(e.message));
});
test('JSON error diagnostics redact bearer tokens JWTs API keys email and URLs',async()=>{
 await assert.rejects(completedResponse(new Response(JSON.stringify({detail:'Bearer fixture-token sk-fixture eyJhbGciOi.fixture.sig private@example.invalid https://example.invalid/private'}),{status:403,headers:{'Content-Type':'application/json'}})),e=>e instanceof PublicError&&!/fixture-token|sk-fixture|eyJhbGci|private@example|example.invalid/.test(e.message));
});
test('stream failure even after completion invalidates the result and quota never triggers fallback',async()=>{
 const failure='data: '+JSON.stringify({type:'response.failed',response:{error:{code:'subscription_sharing_usage_limit_exceeded'}}})+'\n\n';
 await assert.rejects(completedResponse(chunked(event(completed(output))+failure,'application/octet-stream')),e=>e instanceof PublicError&&e.status===429);
 let calls=0;await assert.rejects(probeWithPlan('fixture','fixture',models,new AbortController().signal,async()=>{calls++;return new Response(JSON.stringify({error:{code:'subscription_sharing_usage_limit_exceeded'}}),{status:429,headers:{'Content-Type':'application/json'}});}));assert.equal(calls,1);
});
test('photo-free probe sends minimal text input once and requires exact completed acknowledgement',async()=>{
 let calls=0;
 const r=await probeWithPlan('fixture','fixture',models,new AbortController().signal,async(_url,init)=>{calls++;const body=JSON.parse(String(init?.body));assert.equal(body.stream,true);assert.equal(body.store,false);assert.doesNotMatch(JSON.stringify(body),/input_image|image_url|policy|json_schema|max_output_tokens/);return chunked(event({object:'response',status:'completed',output_text:'PICKWISE_OK'}),'application/json');});assert.equal(r.ok,true);assert.equal(calls,1);
 await assert.rejects(probeWithPlan('fixture','fixture',models,new AbortController().signal,async()=>new Response(JSON.stringify({object:'response',status:'completed',output_text:'wrong'}))),e=>e instanceof PublicError&&e.code==='probe_output_mismatch');
});
test('oversized response is cancelled before it can apply any result',async()=>{
 let cancelled=false;const r=new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(4000001));},cancel(){cancelled=true;}}));await assert.rejects(completedResponse(r),e=>e instanceof PublicError&&e.code==='upstream_response_too_large');assert.equal(cancelled,true);
});
