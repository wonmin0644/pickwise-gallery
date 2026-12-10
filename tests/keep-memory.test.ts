import test from 'node:test';
import assert from 'node:assert/strict';
import {Photo,Decision,dateRange,isInDateRange} from '../src/lib/core';
import {KeepMemoryStore,emptyKeepMemory,parseKeepMemory,mergeKeepDecisions} from '../src/lib/keepMemory';
import {collectPhotoPages,PhotoPage} from '../src/lib/photoPages';
const photo=(assetId:string,id=`row-${assetId}`,extra:Partial<Photo>={}):Photo=>({id,assetId,source:'library',uri:'file:///synthetic.jpg',filename:'synthetic.jpg',width:100,height:100,...extra});
const decision=(choice:Decision['choice'],manuallySet=false):Decision=>({choice,manuallySet,reason:'synthetic test',category:'other'});
const deferred=<T=void>()=>{let resolve!:(v:T)=>void;let reject!:(e:Error)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const assets=(count:number)=>Array.from({length:count},(_,i)=>({id:`asset-${i}`}));
function pages<T>(items:T[],size=100){const calls:(string|undefined)[]=[];return {calls,fetch:async(after?:string):Promise<PhotoPage<T>>=>{calls.push(after);const start=after?Number(after):0,end=Math.min(items.length,start+size);return {assets:items.slice(start,end),hasNextPage:end<items.length,endCursor:String(end)};}};}

test('history defaults on, deduplicates IDs, and rejects malformed records without guessing',()=>{
 assert.deepEqual(parseKeepMemory(null),emptyKeepMemory());assert.deepEqual(parseKeepMemory({schemaVersion:1,skipKept:false,assetIds:['A','A']}),{schemaVersion:1,skipKept:false,assetIds:['A']});
 for(const raw of ['bad',{}, {schemaVersion:2,skipKept:true,assetIds:[]},{schemaVersion:1,skipKept:true,assetIds:[null]},{schemaVersion:1,skipKept:'yes',assetIds:[]}])assert.throws(()=>parseKeepMemory(raw));
});
test('AI and manual keeps use native IDs despite changed row positions',()=>{
 const p=photo('durable','row-29');const m=mergeKeepDecisions(emptyKeepMemory(),[p],{[p.id]:decision('keep')});
 const moved=photo('durable','row-0');assert.equal(mergeKeepDecisions(m,[moved],{[moved.id]:decision('keep',true)}),m);assert.deepEqual(m.assetIds,['durable']);
});
test('demo, import, and missing native IDs cannot enter keep history',()=>{
 const ps=[photo('a','a',{source:'demo'}),photo('b','b',{source:'import'}),photo('','c')];const m=emptyKeepMemory();assert.equal(mergeKeepDecisions(m,ps,Object.fromEntries(ps.map(p=>[p.id,decision('keep')]))),m);
});
test('manual review and removal forget a keep; automatic review or missing result preserves it',()=>{
 const ps=['a','b','c','d'].map(x=>photo(x,x));const m={...emptyKeepMemory(),assetIds:['a','b','c','d']};
 assert.deepEqual(mergeKeepDecisions(m,ps,{a:decision('review',true),b:decision('remove'),c:decision('review')}).assetIds,['c','d']);
});
test('pending history load is single-flight and never overwritten by an explicit reset',async()=>{
 const read=deferred<unknown>();let reads=0,saved='';const s=new KeepMemoryStore(()=>{reads++;return read.promise;},async v=>{saved=v;});
 const first=s.load(),second=s.load();await s.clear();read.resolve({schemaVersion:1,skipKept:true,assetIds:['old']});await Promise.all([first,second]);assert.equal(reads,1);assert.deepEqual(s.snapshot().memory.assetIds,[]);assert.deepEqual(JSON.parse(saved).assetIds,[]);
});
test('keeps and exclusion preference survive a fresh store instance; reset preserves preference',async()=>{
 let saved:unknown=null;const write=async(s:string)=>{saved=JSON.parse(s);};const s=new KeepMemoryStore(async()=>saved,write);await s.load();await s.checkpoint([photo('a','a')],{a:decision('keep')});await s.setSkip(false);
 const restarted=new KeepMemoryStore(async()=>saved,write);await restarted.load();assert.deepEqual(restarted.snapshot().memory,{schemaVersion:1,skipKept:false,assetIds:['a']});await restarted.clear();assert.deepEqual(restarted.snapshot().memory,{schemaVersion:1,skipKept:false,assetIds:[]});
});
test('writes are serialized so a slow earlier keep cannot restore a later removed ID',async()=>{
 const gate=deferred(),started=deferred();const writes:string[]=[];const s=new KeepMemoryStore(async()=>null,async content=>{writes.push(content);if(writes.length===1){started.resolve();await gate.promise;}});await s.load();const p=photo('a','a');s.remember([p],{a:decision('keep')});s.remember([p],{a:decision('remove',true)});
 await started.promise;assert.equal(writes.length,1);gate.resolve();await s.checkpoint([],{});assert.deepEqual(writes.map(v=>JSON.parse(v).assetIds),[['a'],[]]);
});
test('failed persistence blocks a checkpoint and can be retried without losing in-memory keeps',async()=>{
 let fail=true,saved='';const s=new KeepMemoryStore(async()=>null,async v=>{if(fail)throw new Error('disk full');saved=v;});await s.load();await assert.rejects(s.checkpoint([photo('a','a')],{a:decision('keep')}));assert.match(s.snapshot().error,/저장/);assert.deepEqual(s.snapshot().memory.assetIds,['a']);
 fail=false;await s.checkpoint([],{});assert.equal(s.snapshot().error,'');assert.deepEqual(JSON.parse(saved).assetIds,['a']);
});
test('corrupt read never writes an empty replacement and requires retry or explicit reset',async()=>{
 let writes=0,raw:unknown='corrupt';const s=new KeepMemoryStore(async()=>raw,async()=>{writes++;});await s.load();assert.equal(s.snapshot().ready,false);await assert.rejects(s.checkpoint([],{}));assert.equal(writes,0);
 raw={...emptyKeepMemory(),assetIds:['restored']};await s.load();assert.deepEqual(s.snapshot().memory.assetIds,['restored']);await s.clear();assert.equal(writes,1);
});
test('checkpoint waits for pending durable save even when the latest choices have not changed',async()=>{
 const gate=deferred();const s=new KeepMemoryStore(async()=>null,()=>gate.promise);await s.load();const ps=[photo('a','a')],ds={a:decision('keep')};s.remember(ps,ds);let finished=false;const checkpoint=s.checkpoint(ps,ds).then(()=>{finished=true;});await Promise.resolve();assert.equal(finished,false);gate.resolve();await checkpoint;assert.equal(finished,true);
});
test('unprocessed review photos are not remembered',async()=>{
 let saves=0;const s=new KeepMemoryStore(async()=>null,async()=>{saves++;});await s.load();await s.checkpoint([photo('a','a')],{a:decision('review')});assert.equal(saves,0);assert.deepEqual(s.snapshot().memory.assetIds,[]);
});
test('pagination skips first 100 kept photos before metadata reads and fills next 30',async()=>{
 const all=assets(160),pager=pages(all);const metadata:string[]=[];const r=await collectPhotoPages(30,{excludeAssetIds:new Set(all.slice(0,100).map(a=>a.id))},pager.fetch,async a=>{metadata.push(a.id);return a;});
 assert.deepEqual(r.photos,all.slice(100,130));assert.equal(r.excluded,100);assert.equal(r.scanned,130);assert.equal(metadata.length,30);assert.deepEqual(pager.calls,[undefined,'100']);assert.equal(r.hasMore,true);
});
test('two cleanup rounds and restart never reintroduce the 16 kept native photos',async()=>{
 const all=assets(100);let disk:unknown=null;const s=new KeepMemoryStore(async()=>disk,async v=>{disk=JSON.parse(v);});await s.load();
 const first=await collectPhotoPages(30,{},pages(all,12).fetch,async(a,i)=>photo(a.id,`first-${i}`));const ds=Object.fromEntries(first.photos.map((p,i)=>[p.id,decision(i<16?'keep':'remove')]));await s.checkpoint(first.photos,ds);
 const afterDeletion=all.filter((_,i)=>i<16||i>=30);const restarted=new KeepMemoryStore(async()=>disk,async v=>{disk=JSON.parse(v);});await restarted.load();
 const next=await collectPhotoPages(30,{excludeAssetIds:new Set(restarted.snapshot().memory.assetIds)},pages(afterDeletion,11).fetch,async(a,i)=>photo(a.id,`second-${i}`));assert.deepEqual(next.photos.map(p=>p.assetId),all.slice(30,60).map(a=>a.id));assert.equal(next.excluded,16);
});
test('turning exclusion off revisits kept photos while leaving history intact',async()=>{
 const m={...emptyKeepMemory(),skipKept:false,assetIds:['asset-0']};const r=await collectPhotoPages(2,{excludeAssetIds:m.skipKept?new Set(m.assetIds):undefined},pages(assets(3)).fetch,async a=>a);assert.deepEqual(r.photos,assets(2));assert.deepEqual(m.assetIds,['asset-0']);
});
test('all kept or fewer eligible photos returns available photos without pretending count was filled',async()=>{
 const all=assets(14),r=await collectPhotoPages(30,{excludeAssetIds:new Set(all.slice(0,10).map(a=>a.id))},pages(all,5).fetch,async a=>a);assert.equal(r.photos.length,4);assert.equal(r.hasMore,false);assert.equal(r.limited,false);
 const none=await collectPhotoPages(30,{excludeAssetIds:new Set(all.map(a=>a.id))},pages(all,5).fetch,async a=>a);assert.equal(none.photos.length,0);assert.equal(none.excluded,14);
});
test('inclusive selected dates are retained while old keeps and outside dates are skipped',async()=>{
 const range=dateRange('2026-01-01','2026-01-02');const all=[{id:'before',time:range.startMs-1},{id:'first',time:range.startMs},{id:'kept',time:range.startMs+1},{id:'last',time:range.endExclusiveMs-1},{id:'after',time:range.endExclusiveMs}];
 const r=await collectPhotoPages(30,{excludeAssetIds:new Set(['kept'])},pages(all,2).fetch,async a=>a,a=>isInDateRange(a.time,range));assert.deepEqual(r.photos.map(a=>a.id),['first','last']);assert.equal(r.excluded,1);
});
test('metadata failures do not stop filling and repeated native IDs are deduplicated',async()=>{
 const all=[...assets(4),{id:'asset-1'},...assets(8).slice(4)];const r=await collectPhotoPages(5,{},pages(all,3).fetch,async a=>{if(a.id==='asset-2')throw new Error('unavailable');return a;});assert.deepEqual(r.photos.map(a=>a.id),['asset-0','asset-1','asset-3','asset-4','asset-5']);assert.equal(r.unavailable,1);
});
test('scan cap and endless empty pages report a limit instead of claiming the library is exhausted',async()=>{
 const all=assets(30);const r=await collectPhotoPages(30,{maxScanned:10,excludeAssetIds:new Set(all.slice(0,15).map(a=>a.id))},pages(all).fetch,async a=>a);assert.equal(r.scanned,10);assert.equal(r.limited,true);assert.equal(r.hasMore,true);
 let n=0;const e=await collectPhotoPages(30,{},async()=>({assets:[],hasNextPage:true,endCursor:String(++n)}),async a=>a);assert.equal(n,200);assert.equal(e.limited,true);
});
test('stalled cursors and native query errors surface rather than silently returning no photos',async()=>{
 await assert.rejects(collectPhotoPages(30,{},async()=>({assets:[],hasNextPage:true,endCursor:'same'}),async a=>a),/다음 페이지/);
 await assert.rejects(collectPhotoPages(30,{},async()=>{throw new Error('permission changed');},async a=>a),/permission changed/);
});
test('cancel during a page or metadata read discards partial new selection',async()=>{
 const c=new AbortController();await assert.rejects(collectPhotoPages(30,{signal:c.signal},async()=>{c.abort();return {assets:assets(3),hasNextPage:false,endCursor:'3'};},async a=>a),/중단/);
 const b=new AbortController();await assert.rejects(collectPhotoPages(30,{signal:b.signal},pages(assets(3)).fetch,async a=>{b.abort();return a;}),/중단/);
});
