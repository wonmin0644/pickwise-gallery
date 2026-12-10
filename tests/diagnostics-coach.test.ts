import test from 'node:test';
import assert from 'node:assert/strict';
import {clonePolicy,Photo,completeAnalyses,guardedDecision,manualDecision} from '../src/lib/core';
import {prepareWith} from '../src/lib/preparation';
import {decisionCounts,diagnosticReport,AnalysisRun} from '../src/lib/diagnostics';
import {draftFromPolicy,materializeDraft,validateCoachResult,validateCoachInput,policySnapshot,canApplyProposal,policyDiff,coachRequest} from '../src/lib/coach';
import {analyzeWithPlan} from '../bridge/upstream';
import {coachWithPlan} from '../bridge/coach';
import {RESOURCE,PublicError} from '../bridge/oauth';
const photo:Photo={id:'asset/private/long-original-ID',assetId:'native-private',uri:'file:///private/photo.jpg',filename:'private-photo.jpg',width:100,height:100,source:'library'};
const analysis={id:photo.id,category:'shopping',proposal:'remove',reason:'일회성 안내',deleteRuleIds:['delete-temporary'],protectRuleIds:[]};
const jpeg='data:image/jpeg;base64,AAAA';
const sse=(value:unknown)=>new Response('data: '+JSON.stringify({type:'response.completed',response:{output_text:JSON.stringify(value)}})+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
const catalog=[{slug:'test',display_name:'Test'}];
test('optional metadata hash and fingerprint failures do not block valid AI thumbnail',async()=>{
 const result=await prepareWith(photo,{metadata:async()=>{throw new Error('metadata');},thumbnail:async p=>{assert.equal(p.uri,photo.uri);return jpeg;},fileInfo:async()=>{throw new Error('hash');},fingerprint:async()=>{throw new Error('decode');}});
 assert.equal(result.image,jpeg);assert.equal(result.photo.analysisError,undefined);assert.deepEqual(result.photo.preparationWarnings,['metadata_unavailable','file_info_unavailable','fingerprint_unavailable']);
});
test('thumbnail failure is explicit and auxiliary steps cannot masquerade as a thumbnail',async()=>{
 let extra=false;await assert.rejects(prepareWith(photo,{thumbnail:async()=>{throw new Error('file:///private/photo.jpg sk-secret');},fingerprint:async()=>{extra=true;return {};}}),e=>e instanceof Error&&/축소본 생성 실패/.test(e.message)&&!/private|sk-secret/.test(e.message));assert.equal(extra,false);
 await assert.rejects(prepareWith(photo,{thumbnail:async()=>''}));
});
test('every input photo requires exactly one valid output; empty missing extra duplicate unknown malformed all reject',()=>{
 const ids=[photo.id,'b'];assert.equal(completeAnalyses({items:[analysis,{...analysis,id:'b'}]},ids).length,2);
 for(const raw of [{items:[]},{items:[analysis]},{items:[analysis,analysis]},{items:[analysis,{...analysis,id:'unknown'}]},{items:[analysis,{...analysis,id:'b',reason:''}]},{items:[analysis,{...analysis,id:'b'},{...analysis,id:'extra'}]},{}])assert.throws(()=>completeAnalyses(raw,ids),e=>(e as {code?:string}).code==='invalid_ai_response');
});
test('missing analysis is never counted as actual AI review and manual choice clears its cause',()=>{
 const p=clonePolicy(),missing=guardedDecision(photo,undefined,p);assert.equal(missing.reviewCause,'not_analyzed');
 const counts=decisionCounts([photo],{[photo.id]:missing});assert.equal(counts.causes.ai_review,undefined);assert.equal(counts.causes.not_analyzed,1);
 assert.equal(guardedDecision({...photo,analysisError:'축소본 실패'},undefined,p).reviewCause,'image_unreadable');assert.equal(manualDecision(photo,'remove',missing).reviewCause,undefined);
});
test('diagnostic export excludes original identifiers filenames rules conversations and arbitrary error text',()=>{
 const run:AnalysisRun={mode:'LIVE',status:'failed',selected:1,prepared:1,preparationFailed:0,optionalWarnings:0,skippedProtected:0,requestsAttempted:1,requestsCompleted:0,photosSent:1,resultsReceived:0,startedAt:'private-date',error:'private-token',errorCode:'invalid_ai_response'};
 const json=JSON.stringify(diagnosticReport(run,[photo],{[photo.id]:guardedDecision(photo,undefined,clonePolicy())}));assert.doesNotMatch(json,/private|native-private|file:|delete-temporary|conversation/);assert.match(json,/invalid_ai_response/);
});
test('upstream sees short enumerated IDs and client receives originals, never silently drops a photo',async()=>{
 const raw={photos:[{id:photo.id,width:100,height:100,image:jpeg}],policy:clonePolicy(),model:'test'};
 const r=await analyzeWithPlan(raw,'fixture',catalog,new AbortController().signal,async(url,init)=>{assert.equal(String(url),RESOURCE+'/responses');const data=JSON.parse(String(init?.body));assert.doesNotMatch(JSON.stringify(data),/long-original-ID|native-private/);assert.deepEqual(data.text.format.schema.properties.items.items.properties.id.enum,['P001']);return sse({items:[{...analysis,id:'P001'}]});});assert.equal(r.items[0].id,photo.id);
 for(const items of [[],[analysis],[{...analysis,id:'P001'},{...analysis,id:'P001'}]])await assert.rejects(analyzeWithPlan(raw,'fixture',catalog,new AbortController().signal,async()=>sse({items})),e=>e instanceof PublicError&&e.code==='invalid_ai_response');
});
test('coach preserves untouched rule IDs and adds fresh IDs; cannot mutate source or delete originals',()=>{
 const p=clonePolicy(),draft=draftFromPolicy(p);draft.deleteRules.push({id:null,name:'지난 메뉴',text:'지난 메뉴판은 정리 후보로 함',enabled:true,kind:'content'});draft.protectRules[1].enabled=true;
 const next=materializeDraft(draft,p);assert.equal(next.deleteRules[0].id,p.deleteRules[0].id);assert.match(next.deleteRules.at(-1)!.id,/^custom-/);assert.equal(next.protectRules[1].enabled,true);assert.equal(p.protectRules[1].enabled,false);assert.equal((next as unknown as Record<string,unknown>).photos,undefined);assert.equal(policyDiff(p,next).length,2);
});
test('coach rejects unknown IDs duplicates moved IDs new duplicate algorithms empty deletion and oversized fields',()=>{
 const p=clonePolicy();
 for(const edit of [(d:ReturnType<typeof draftFromPolicy>)=>{d.deleteRules[0].id='invented';},(d:ReturnType<typeof draftFromPolicy>)=>{d.deleteRules.push(d.deleteRules[0]);},(d:ReturnType<typeof draftFromPolicy>)=>{d.protectRules.push(d.deleteRules[0]);},(d:ReturnType<typeof draftFromPolicy>)=>{d.deleteRules.push({id:null,name:'new',text:'new',enabled:true,kind:'duplicates'});},(d:ReturnType<typeof draftFromPolicy>)=>{d.deleteRules.forEach(r=>r.enabled=false);},(d:ReturnType<typeof draftFromPolicy>)=>{d.instruction='a'.repeat(1801);},(d:ReturnType<typeof draftFromPolicy>)=>{d.ageDays=0;}]){const d=draftFromPolicy(p);edit(d);assert.throws(()=>materializeDraft(d,p));}
});
test('edited template does not retain fixed demo semantics and stale proposals cannot apply',()=>{
 const p=clonePolicy(),snapshot=policySnapshot(p),draft=draftFromPolicy(p);draft.deleteRules[0].text='바뀐 기준';const next=materializeDraft(draft,p);assert.equal(next.deleteRules[0].template,undefined);assert.equal(canApplyProposal(p,snapshot),true);assert.equal(canApplyProposal(next,snapshot),false);
});
test('coach can ask questions with no proposal, but malformed responses cannot change policy',()=>{
 const p=clonePolicy();assert.equal(validateCoachResult({reply:'어떤 사진을 남길까요?',questions:['인물 사진은 보관할까요?'],proposal:null},p).proposal,null);
 for(const raw of [{reply:'',questions:[],proposal:null},{reply:'okay',questions:[]},{reply:'okay',questions:Array(4).fill('q'),proposal:null},{reply:'okay',questions:[],proposal:{}}])assert.throws(()=>validateCoachResult(raw,p));
});
test('coach input sends only bounded stats, selected conversation and criteria; no automatic photo upload',()=>{
 const p=clonePolicy(),input=validateCoachInput({model:'test',policy:p,messages:[{role:'user',content:'캡처를 정리해 줘'}],summary:{selected:100,resultsReceived:0,photos:['secret'],token:'secret',prepared:-1}});assert.deepEqual(input.summary,{selected:100,resultsReceived:0});
 const payload=coachRequest(input.messages,p,input.summary,'test');assert.equal(payload.store,false);assert.equal(payload.stream,true);assert.equal(payload.input[0].role,'developer');assert.doesNotMatch(JSON.stringify(payload),/input_image|image_url|apiKey|max_output_tokens/);
 assert.throws(()=>validateCoachInput({...input,messages:[{role:'user',content:'a'.repeat(1801)}]}));assert.throws(()=>validateCoachInput({...input,messages:[]}));
});
test('coach uses the same plan Responses endpoint, validates proposals, and never retries on quota',async()=>{
 let calls=0;const raw={model:'test',policy:clonePolicy(),messages:[{role:'user',content:'인물 사진은 보관'}]};
 const output={reply:'인물 보호를 켜는 변경안을 준비했음.',questions:[],proposal:draftFromPolicy(clonePolicy())};output.proposal.protectRules[1].enabled=true;
 const result=await coachWithPlan(raw,'fixture',catalog,new AbortController().signal,async(url,init)=>{calls++;assert.equal(String(url),RESOURCE+'/responses');assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer fixture');return sse(output);});assert.equal(result.proposal?.protectRules[1].enabled,true);assert.equal(calls,1);
 calls=0;await assert.rejects(coachWithPlan(raw,'fixture',catalog,new AbortController().signal,async()=>{calls++;return new Response(JSON.stringify({error:{code:'subscription_sharing_usage_limit_exceeded'}}),{status:429});}),e=>e instanceof PublicError&&e.status===429);assert.equal(calls,1);
});
