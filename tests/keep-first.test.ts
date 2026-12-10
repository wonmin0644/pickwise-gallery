import test from 'node:test';
import assert from 'node:assert/strict';
import {Analysis,Photo,Policy,clonePolicy,guardedDecision,normalizePolicy,keepFirst,canAnalyzePolicy,requiresAi,deletionCandidates,resolveGroup,suggestedKeptIds,completeAnalyses,manualDecision,nativeDeletionIds,demoAnalysis} from '../src/lib/core';
import {analysisPrompt,analysisRequest,analyzeBatch} from '../src/lib/llm';
import {draftFromPolicy,materializeDraft,policyDiff,coachRequest} from '../src/lib/coach';
import {analyzeWithPlan} from '../bridge/upstream';
const photo=(id='a',extra:Partial<Photo>={}):Photo=>({id,uri:'fixture',filename:'fixture.jpg',width:100,height:100,source:'library',assetId:'asset-'+id,...extra});
const model=(id='a',extra:Partial<Analysis>={}):Analysis=>({id,category:'other',proposal:'remove',reason:'명시한 남길 조건에 해당하지 않음',deleteRuleIds:[],protectRuleIds:[],readable:true,...extra});
const keepPolicy=():Policy=>({...clonePolicy(),reviewMode:'keep_first'});
test('reported 16 keep / 14 no-rule-match becomes 16 keep / 14 candidates under explicitly selected keep-first',()=>{
 const legacy=clonePolicy();legacy.protectRules=legacy.protectRules.map(r=>({...r,enabled:true}));const p={...legacy,reviewMode:'keep_first' as const};
 const photos=Array.from({length:30},(_,i)=>photo(String(i))),results=photos.map((p,i)=>model(p.id,i<16?{category:'research',proposal:'keep',protectRuleIds:['protect-documents']}:{proposal:'remove'}));
 const before=photos.map((p,i)=>guardedDecision(p,results[i],legacy)),after=photos.map((item,i)=>guardedDecision(item,results[i],p));
 function count(rows:ReturnType<typeof guardedDecision>[]){return ['keep','remove','review'].map(choice=>rows.filter(d=>d.choice===choice).length);}
 assert.deepEqual(count(before),[16,0,14]);assert.deepEqual(count(after),[16,14,0]);
 // Deterministic regression of code routing; this is not an actual inference run.
});
test('keep-first does not require a matched deletion rule or an enabled deletion list',()=>{
 const p=keepPolicy();p.deleteRules=[];assert.equal(canAnalyzePolicy(p),true);assert.equal(requiresAi(p),true);
 for(const proposal of ['keep','review','remove'] as const){const d=guardedDecision(photo(),model('a',{proposal}),p);assert.equal(d.choice,'remove');assert.equal(d.reviewCause,undefined);assert.match(d.reason,/기본 정리 후보/);}
 assert.equal(guardedDecision(photo(),model(),clonePolicy()).reviewCause,'no_rule_match');
});
test('keep-first retains matching custom or enabled template keeping criteria',()=>{
 const p=keepPolicy();p.protectRules.push({id:'dog',name:'반려견',text:'반려견 사진 보관',enabled:true,kind:'content'});
 assert.equal(guardedDecision(photo(),model('a',{protectRuleIds:['dog']}),p).choice,'keep');
 p.protectRules[0].enabled=true;assert.equal(guardedDecision(photo(),model('a',{category:'research'}),p).choice,'keep');
});
test('readable flag is required, false or missing is never swept into automatic deletion or groups',()=>{
 const p=keepPolicy(),a=photo('a'),b=photo('b',{width:200});
 for(const readable of [false,undefined]){const d=guardedDecision(a,model('a',{readable}),p);assert.equal(d.choice,'review');assert.equal(d.protectedByRule,true);assert.equal(deletionCandidates([a],{a:d}).length,0);const g={id:'g',photoIds:['a','b'],kind:'similar' as const};assert.equal(resolveGroup(g,suggestedKeptIds(g,[a,b],{a:d}),[a,b],{a:d}).a.choice,'review');}
 assert.equal(guardedDecision(a,undefined,p).reviewCause,'not_analyzed');assert.equal(guardedDecision({...a,analysisError:'준비 실패'},undefined,p).reviewCause,'image_unreadable');
 assert.throws(()=>completeAnalyses({items:[model('a',{readable:undefined})]},['a'],true));assert.equal(completeAnalyses({items:[model()]},['a'],true).length,1);
});
test('favorite manual recent and unknown source guards stay effective in keep-first',()=>{
 const p=keepPolicy();assert.equal(guardedDecision(photo('a',{favorite:true}),model(),p).choice,'keep');assert.equal(guardedDecision(photo('a',{protected:true}),model(),p).choice,'keep');
 p.protectRecent=true;assert.equal(guardedDecision(photo('a',{createdAt:Date.now()}),model(),p).choice,'keep');assert.equal(guardedDecision(photo(),model(),p).reviewCause,'missing_date');
 assert.equal(guardedDecision(photo('a',{deletionBlockedReason:'원본 ID 없음'}),model(),p).reviewCause,'source_unavailable');
 assert.equal(guardedDecision(photo(),model('a',{protectRuleIds:['invented']}),keepPolicy()).reviewCause,'invalid_ai_response');
});
test('mode does not execute deletion and manual decisions still remain explicit',()=>{
 const p=photo(),d=guardedDecision(p,model(),keepPolicy());assert.equal(d.manuallySet,undefined);assert.deepEqual(nativeDeletionIds([p],{a:d}),['asset-a']);assert.equal(manualDecision(p,'keep',d).choice,'keep');assert.throws(()=>nativeDeletionIds([photo('b',{source:'import',assetId:undefined})]));
});
test('policy round-trip preserves mode rules and enabled protections while legacy policies keep their old strategy',()=>{
 const p=keepPolicy();p.protectRules[0].enabled=true;p.instruction='내가 편집한 문장';p.protectRecent=true;p.ageDays=7;
 assert.deepEqual(JSON.parse(JSON.stringify(normalizePolicy(JSON.parse(JSON.stringify(p))))),JSON.parse(JSON.stringify(p)));
 const legacy={...p,reviewMode:undefined};const normalized=normalizePolicy(legacy);assert.equal(keepFirst(normalized),false);assert.equal(normalized.protectRules[0].enabled,true);assert.equal(normalized.instruction,p.instruction);
});
test('coach changes strategy as a policy field and permits no deletion criteria only in keep-first',()=>{
 const p=clonePolicy(),d=draftFromPolicy(p);d.reviewMode='keep_first';d.deleteRules=[];const next=materializeDraft(d,p);assert.equal(next.reviewMode,'keep_first');assert.ok(policyDiff(p,next).some(c=>c.includes('정리 방식')));
 d.reviewMode='delete_matches';assert.throws(()=>materializeDraft(d,p));d.reviewMode='bogus' as never;assert.throws(()=>materializeDraft(d,p));
 const old=draftFromPolicy(keepPolicy());delete old.reviewMode;assert.equal(materializeDraft(old,keepPolicy()).reviewMode,'keep_first');
 const request=coachRequest([{role:'user',content:'정리가 디폴트고 남길 것만 골라 줘'}],p,{},'model');assert.match(request.input[0].content,/propose reviewMode:keep_first/);
});
test('prompt and schema express default cleanup rather than silently overriding missing deletion IDs',()=>{
 const p=keepPolicy(),prompt=analysisPrompt(p);assert.match(prompt,/KEEP_FIRST/);assert.match(prompt,/no deletion rule matches/);assert.match(prompt,/readable:false/);assert.match(prompt,/Do not invent protection/);
 const request=analysisRequest([photo()],{a:'data:image/jpeg;base64,AAAA'},p,'model');assert.ok(request.text.format.schema.properties.items.items.required.includes('readable'));assert.equal(request.store,false);assert.equal(request.stream,true);
 assert.equal(demoAnalysis(photo(),model(),p)?.readable,true);
});
test('upstream strict completion and ID remapping preserve keep-first evidence without fabricating results',async()=>{
 const p=keepPolicy();p.deleteRules=[];const input={model:'fixture',photos:[{id:'original',width:100,height:100,image:'data:image/jpeg;base64,AAAA'}],policy:p};
 const stream=(item:Analysis)=>new Response('data: '+JSON.stringify({type:'response.completed',response:{output_text:JSON.stringify({items:[item]})}})+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
 const catalog=[{slug:'fixture',display_name:'Fixture'}];const results=await analyzeWithPlan(input,'fixture',catalog,new AbortController().signal,async(_u,init)=>{assert.match(String(init?.body),/KEEP_FIRST/);return stream(model('P001'));});assert.equal(results.items[0].id,'original');assert.equal(results.items[0].readable,true);assert.equal(guardedDecision(photo('original'),results.items[0],p).choice,'remove');
 await assert.rejects(analyzeWithPlan(input,'fixture',catalog,new AbortController().signal,async()=>stream(model('P001',{readable:undefined}))));
});
test('client refuses keep-first results from an old bridge lacking readable evidence',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({items:[model('a',{readable:undefined})]}));try{await assert.rejects(analyzeBatch([photo()],{a:'data:image/jpeg;base64,AAAA'},keepPolicy(),{bridgeUrl:'http://127.0.0.1:8787',bridgeToken:'fixture',model:'fixture'}));}finally{globalThis.fetch=previous;}
});
