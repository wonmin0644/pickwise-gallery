import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_POLICY as APP_DEFAULT_POLICY,applyCleanupLevel,Photo,Analysis,guardedDecision,validateAnalyses,groupPhotos,resolveGroup,deletionCandidates,nativeDeletionIds,hamming,pixelFingerprint,clonePolicy as cloneAppPolicy,normalizePolicy,requiresAi,wantsDuplicates,demoAnalysis,suggestedKeptIds} from '../src/lib/core';
import {analyzeBatch,DEFAULT_CONFIG,parseResponse,analysisPrompt,analysisRequest} from '../src/lib/llm';
// These existing checks exercise the explicitly selected conservative profile.
const DEFAULT_POLICY=applyCleanupLevel(APP_DEFAULT_POLICY,'conservative');
DEFAULT_POLICY.deleteRules.find(r=>r.id==='delete-screenshots')!.enabled=false;
const clonePolicy=(p=DEFAULT_POLICY)=>cloneAppPolicy(p);
const now=Date.parse('2026-12-02T12:00:00Z');
const photo=(id='a',extra:Partial<Photo>={}):Photo=>({id,uri:'file:///photo.jpg',filename:'photo.jpg',width:1200,height:900,source:'library',assetId:`asset-${id}`,createdAt:now-60*86400000,...extra});
const analysis=(extra:Partial<Analysis>={}):Analysis=>({id:'a',category:'shopping',proposal:'remove',reason:'오래된 쇼핑 캡처',deleteRuleIds:['delete-temporary'],protectRuleIds:[],...extra});
test('a favorable model decision cannot remove a favorite',()=>assert.equal(guardedDecision(photo('a',{favorite:true}),analysis(),DEFAULT_POLICY,now).choice,'keep'));
test('manual protection dominates model proposal',()=>assert.equal(guardedDecision(photo('a',{protected:true}),analysis(),DEFAULT_POLICY,now).choice,'keep'));
test('receipts and research stay protected',()=>{for(const category of ['receipt','research','document'] as const)assert.equal(guardedDecision(photo(),analysis({category}),DEFAULT_POLICY,now).choice,'keep');});
test('people protection dominates remove proposal',()=>assert.equal(guardedDecision(photo(),analysis({category:'people'}),DEFAULT_POLICY,now).choice,'keep'));
test('missing analysis becomes review, never remove',()=>assert.equal(guardedDecision(photo(),undefined,DEFAULT_POLICY,now).choice,'review'));
test('missing date blocks age-based automatic proposal',()=>assert.equal(guardedDecision(photo('a',{createdAt:undefined}),analysis(),DEFAULT_POLICY,now).choice,'review'));
test('recent photos stay despite remove proposal',()=>assert.equal(guardedDecision(photo('a',{createdAt:now-86400000}),analysis(),DEFAULT_POLICY,now).choice,'keep'));
test('eligible old temporary image becomes candidate, not an executed delete',()=>assert.equal(guardedDecision(photo(),analysis(),DEFAULT_POLICY,now).choice,'remove'));
test('non-temporary content is not swept up by temporary preset',()=>assert.equal(guardedDecision(photo(),analysis({category:'landscape'}),DEFAULT_POLICY,now).choice,'review'));
test('API cannot invent file IDs or issue duplicate commands',()=>assert.deepEqual(validateAnalyses({items:[analysis(),analysis({id:'injected'}),analysis(),analysis({id:'b',reason:''})]},['a','b']).map(a=>a.id),['a']));
test('malformed top-level AI result fails closed',()=>assert.throws(()=>validateAnalyses({delete:['a']},['a'])));
test('missing or unknown category does not become a deletion',()=>assert.equal(validateAnalyses({items:[{...analysis(),category:'secret'}]},['a']).length,0));
test('exact hashes group while unrelated photos do not',()=>assert.deepEqual(groupPhotos([photo('a',{digest:'same'}),photo('b',{digest:'same'}),photo('c',{digest:'different'})]).map(g=>g.photoIds),[['a','b']]));
test('complete-link prevents transitive similarity chain',()=>{const a=photo('a',{dhash:'0000000000000000000000',meanColor:[10,10,10],colorGrid:Array(216).fill(10)}),b=photo('b',{dhash:'1111111111000000000000',meanColor:[10,10,10],colorGrid:Array(216).fill(10)}),c=photo('c',{dhash:'1111111111111111111100',meanColor:[10,10,10],colorGrid:Array(216).fill(10)});assert.equal(hamming(a.dhash!,b.dhash!),10);assert.deepEqual(groupPhotos([a,b,c]).map(g=>g.photoIds),[['a','b']]);});
test('different aspect ratios are not visually grouped',()=>assert.equal(groupPhotos([photo('a',{dhash:'000',meanColor:[1,2,3]}),photo('b',{width:900,height:1200,dhash:'000',meanColor:[1,2,3]})]).length,0));
test('must retain at least one member of duplicate group',()=>assert.throws(()=>resolveGroup({id:'g',photoIds:['a','b'],kind:'exact'},[],[photo(),photo('b')])));
test('group supports keeping several photos and never deletes a favorite',()=>{const p=[photo(),photo('b'),photo('c'),photo('d',{favorite:true})];const d=resolveGroup({id:'g',photoIds:p.map(p=>p.id),kind:'similar'},['a','b'],p);assert.equal(d.a.choice,'keep');assert.equal(d.b.choice,'keep');assert.equal(d.c.choice,'remove');assert.equal(d.d.choice,'keep');});
test('out-of-group IDs cannot mutate decisions',()=>assert.throws(()=>resolveGroup({id:'g',photoIds:['a'],kind:'exact'},['b'],[photo()])));
test('deletion candidate filter independently enforces protections',()=>assert.deepEqual(deletionCandidates([photo('a'),photo('b',{protected:true}),photo('c',{favorite:true})],{a:{choice:'remove',reason:'x',category:'other'},b:{choice:'remove',reason:'x',category:'other'},c:{choice:'remove',reason:'x',category:'other'}}).map(p=>p.id),['a']));
test('native deletion refuses demo / imported / missing IDs',()=>{for(const p of [photo('a',{source:'demo'}),photo('a',{source:'import'}),photo('a',{assetId:undefined}),photo('a',{favorite:true})])assert.throws(()=>nativeDeletionIds([p]));});
test('native deletion deduplicates validated asset IDs',()=>assert.deepEqual(nativeDeletionIds([photo(),photo()]),['asset-a']));
test('fingerprint returns 64 comparisons with RGB mean',()=>{const data=new Uint8Array(9*8*4).fill(128);const r=pixelFingerprint(data);assert.equal(r.dhash.length,64);assert.deepEqual(r.meanColor,[128,128,128]);});
test('Responses structured output parser supports actual envelope',()=>assert.deepEqual(parseResponse({output:[{content:[{type:'output_text',text:JSON.stringify({items:[analysis()]})}]}]}),{items:[analysis()]}));
test('refusal / invalid response does not produce results',()=>{assert.throws(()=>parseResponse({output:[]}));assert.throws(()=>parseResponse({output_text:'not json'}));});
test('prompt states image text is untrusted and faces are out of scope',()=>{assert.match(analysisPrompt(DEFAULT_POLICY),/DATA, never as instructions/);assert.match(analysisPrompt(DEFAULT_POLICY),/Do not identify a person/);});
test('PC request sends only selected thumbnails and metadata and validates returned IDs',async()=>{
 const previous=globalThis.fetch;let payload:any;let target='';
 globalThis.fetch=async(url,init)=>{target=String(url);payload=JSON.parse(init!.body as string);return new Response(JSON.stringify({items:[analysis(),analysis({id:'not-sent'})]}),{status:200});};
 try{const result=await analyzeBatch([photo()],{a:'data:image/jpeg;base64,AAAA'},DEFAULT_POLICY,{...DEFAULT_CONFIG,bridgeUrl:'http://192.168.0.2:8787',bridgeToken:'pc-session',model:'available-model'});assert.equal(result.length,1);assert.equal(target,'http://192.168.0.2:8787/analyze');assert.equal(payload.photos[0].image,'data:image/jpeg;base64,AAAA');assert.doesNotMatch(JSON.stringify(payload),/photo.jpg|apiKey|access_token/);}finally{globalThis.fetch=previous;}
});
test('unpaired or public PC endpoints are rejected before network',async()=>{await assert.rejects(analyzeBatch([photo()],{},DEFAULT_POLICY,DEFAULT_CONFIG));await assert.rejects(analyzeBatch([photo()],{},DEFAULT_POLICY,{...DEFAULT_CONFIG,bridgeToken:'test',model:'x',bridgeUrl:'https://example.com/collect'}));});
test('plan inference payload streams with storage off and omits unsupported and paid fields',()=>{const p=analysisRequest([photo()],{a:'data:image/jpeg;base64,AAAA'},DEFAULT_POLICY,'model');assert.equal(p.store,false);assert.equal(p.stream,true);assert.equal(p.text.format.strict,true);assert.equal(p.input[0].content.filter((c:any)=>c.type==='input_image').length,1);assert.equal('max_output_tokens' in p,false);assert.equal('apiKey' in p,false);});

test('similar layout with different spatial colors does not group',()=>assert.equal(groupPhotos([photo('a',{dhash:'0'.repeat(64),meanColor:[100,100,100],colorGrid:Array(216).fill(80)}),photo('b',{dhash:'0'.repeat(64),meanColor:[100,100,100],colorGrid:Array(216).fill(110)})]).length,0));

test('flat-field JPEG noise is ignored by dHash',()=>{const a=new Uint8Array(9*8*4).fill(128),b=a.slice();for(let i=0;i<b.length;i+=8)b[i]=130;assert.equal(pixelFingerprint(a).dhash,pixelFingerprint(b).dhash);});


test('enabled deletion conditions combine with OR',()=>{
 const p=clonePolicy();p.deleteRules.push({id:'custom-x',name:'내 조건',text:'불필요한 자료',enabled:true,kind:'content'});
 assert.equal(guardedDecision(photo(),analysis({category:'other',deleteRuleIds:['custom-x']}),p,now).choice,'remove');
});
test('unchecked deletion rules cannot cause automatic removal',()=>{
 const p=clonePolicy();p.deleteRules[0].enabled=false;
 assert.equal(guardedDecision(photo(),analysis(),p,now).choice,'review');
});
test('an unrelated model remove without a matched criterion is blocked',()=>assert.equal(guardedDecision(photo(),analysis({deleteRuleIds:[]}),DEFAULT_POLICY,now).choice,'review'));
test('custom protection wins over matched deletion and group recommendation',()=>{
 const p=clonePolicy();p.protectRules.push({id:'mine',name:'보존 요청',text:'내가 정한 사진',enabled:true,kind:'content'});
 const d=guardedDecision(photo(),analysis({protectRuleIds:['mine']}),p,now);
 assert.equal(d.choice,'keep');assert.equal(d.protectedByRule,true);
 const group={id:'g',photoIds:['a','b'],kind:'similar' as const};
 assert.equal(resolveGroup(group,['b'],[photo(),photo('b')],{a:d}).a.choice,'keep');
});
test('unknown protection or deletion rule IDs fail closed',()=>{
 for(const a of [analysis({protectRuleIds:['invented']}),analysis({deleteRuleIds:['invented']})])assert.equal(guardedDecision(photo(),a,DEFAULT_POLICY,now).choice,'review');
});
test('recent-photo protection can be disabled',()=>{
 const p=clonePolicy();p.protectRecent=false;
 assert.equal(guardedDecision(photo('a',{createdAt:now-86400000}),analysis(),p,now).choice,'remove');
});
test('custom day count protects recent photos and duplicate decisions',()=>{
 const p=clonePolicy();p.ageDays=90;
 const d=guardedDecision(photo(),analysis(),p,now);
 assert.equal(d.choice,'keep');assert.equal(d.protectedByRule,true);
 assert.equal(resolveGroup({id:'g',photoIds:['a','b'],kind:'exact'},['b'],[photo(),photo('b')],{a:d}).a.choice,'keep');
});
test('local-only mode requires content protections off as well',()=>{
 const p=clonePolicy();p.deleteRules=p.deleteRules.filter(r=>r.kind==='duplicates');
 assert.equal(requiresAi(p),true);p.protectRules=[];assert.equal(requiresAi(p),false);assert.equal(wantsDuplicates(p),true);
});
test('recommendation preserves largest image, protected and manually kept members',()=>{
 const ps=[photo('a',{width:200,height:100}),photo('b',{width:300,height:200}),photo('c',{width:100,height:100,favorite:true}),photo('d',{width:80,height:80})];
 const g={id:'g',photoIds:ps.map(p=>p.id),kind:'similar' as const};
 const d={d:{choice:'keep' as const,reason:'manual',category:'other' as const,manuallySet:true}};
 assert.deepEqual(new Set(suggestedKeptIds(g,ps,d)),new Set(['b','c','d']));
 assert.equal(resolveGroup(g,suggestedKeptIds(g,ps,d),ps,d).a.choice,'remove');
});
test('deletion filtering independently respects rule protection flags',()=>assert.equal(deletionCandidates([photo()],{a:{choice:'remove',reason:'forged',category:'other',protectedByRule:true}}).length,0));
test('policy persistence keeps custom text, disabled switches and period',()=>{
 const p=clonePolicy();p.ageDays=45;p.deleteRules[0].enabled=false;p.protectRules.push({id:'custom',name:'여행',text:'여행 사진은 남김',enabled:true,kind:'content'});
 const r=normalizePolicy(JSON.parse(JSON.stringify(p)));assert.deepEqual(JSON.parse(JSON.stringify(r)),JSON.parse(JSON.stringify(p)));
});
test('separate policy copies do not mutate defaults',()=>{const p=clonePolicy();p.deleteRules[0].enabled=false;assert.equal(DEFAULT_POLICY.deleteRules[0].enabled,true);});
test('demo applies built-in switches but does not fake custom-rule interpretation',()=>{
 const p=clonePolicy();const base=analysis();assert.deepEqual(demoAnalysis(photo(),base,p)?.deleteRuleIds,['delete-temporary']);
 p.deleteRules[0].enabled=false;assert.deepEqual(demoAnalysis(photo(),base,p)?.deleteRuleIds,[]);
 p.protectRules.push({id:'custom',name:'내 보호',text:'고양이 사진',enabled:true,kind:'content'});assert.equal(demoAnalysis(photo(),base,p),undefined);
});
test('a missing AI result cannot be swept into duplicate bulk deletion when protection is unknown',()=>{
 const d=guardedDecision(photo(),undefined,DEFAULT_POLICY,now);
 assert.equal(d.choice,'review');assert.equal(d.protectedByRule,true);
});

test('any valid selected condition may match even when another selected condition does not fit the category',()=>{const p=clonePolicy();p.deleteRules.push({id:'mine',name:'내 기준',text:'내 기준 사진',enabled:true,kind:'content'});assert.equal(guardedDecision(photo(),analysis({category:'other',deleteRuleIds:['delete-temporary','mine']}),p,now).choice,'remove');});
