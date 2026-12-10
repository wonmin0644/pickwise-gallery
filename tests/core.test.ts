import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_POLICY,Photo,Analysis,guardedDecision,validateAnalyses,groupPhotos,resolveGroup,deletionCandidates,nativeDeletionIds,hamming,pixelFingerprint} from '../src/lib/core';
import {analyzeBatch,DEFAULT_CONFIG,parseResponse,analysisPrompt} from '../src/lib/llm';
const now=Date.parse('2026-12-02T12:00:00Z');
const photo=(id='a',extra:Partial<Photo>={}):Photo=>({id,uri:'file:///photo.jpg',filename:'photo.jpg',width:1200,height:900,source:'library',assetId:`asset-${id}`,createdAt:now-60*86400000,...extra});
const analysis=(extra:Partial<Analysis>={}):Analysis=>({id:'a',category:'shopping',proposal:'remove',reason:'오래된 쇼핑 캡처',...extra});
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
test('API request sends explicit IDs, no originals, and validates returned IDs',async()=>{
 const previous=globalThis.fetch;let payload:any;
 globalThis.fetch=async(_url,init)=>{payload=JSON.parse(init!.body as string);return new Response(JSON.stringify({output_text:JSON.stringify({items:[analysis(),analysis({id:'not-sent'})]})}),{status:200});};
 try{const result=await analyzeBatch([photo()],{a:'data:image/jpeg;base64,AAAA'},DEFAULT_POLICY,{...DEFAULT_CONFIG,apiKey:'test-key'});assert.equal(result.length,1);assert.equal(payload.store,false);assert.equal(payload.text.format.strict,true);assert.equal(payload.input[0].content.filter((c:any)=>c.type==='input_image').length,1);assert.doesNotMatch(JSON.stringify(payload),/file:\/\/\/photo/);}finally{globalThis.fetch=previous;}
});
test('missing key and non-official endpoint are rejected before network',async()=>{await assert.rejects(analyzeBatch([photo()],{},DEFAULT_POLICY,DEFAULT_CONFIG));await assert.rejects(analyzeBatch([photo()],{},DEFAULT_POLICY,{...DEFAULT_CONFIG,apiKey:'test',endpoint:'https://example.com/collect'}));});

test('similar layout with different spatial colors does not group',()=>assert.equal(groupPhotos([photo('a',{dhash:'0'.repeat(64),meanColor:[100,100,100],colorGrid:Array(216).fill(80)}),photo('b',{dhash:'0'.repeat(64),meanColor:[100,100,100],colorGrid:Array(216).fill(110)})]).length,0));

test('flat-field JPEG noise is ignored by dHash',()=>{const a=new Uint8Array(9*8*4).fill(128),b=a.slice();for(let i=0;i<b.length;i+=8)b[i]=130;assert.equal(pixelFingerprint(a).dhash,pixelFingerprint(b).dhash);});
