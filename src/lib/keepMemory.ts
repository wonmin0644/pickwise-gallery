import {Decision,Photo} from './core';
export type KeepMemory={schemaVersion:1;skipKept:boolean;assetIds:string[]};
export const emptyKeepMemory=():KeepMemory=>({schemaVersion:1,skipKept:true,assetIds:[]});
export function parseKeepMemory(raw:unknown):KeepMemory{
 if(raw===null||raw===undefined)return emptyKeepMemory();
 if(!raw||typeof raw!=='object')throw new Error('보관 기록 형식을 읽지 못했음.');const v=raw as KeepMemory;
 if(v.schemaVersion!==1||typeof v.skipKept!=='boolean'||!Array.isArray(v.assetIds)||v.assetIds.length>200000||v.assetIds.some(id=>typeof id!=='string'||!id||id.length>1000))throw new Error('보관 기록 형식을 읽지 못했음. 기존 기록은 덮어쓰지 않았음.');
 return {schemaVersion:1,skipKept:v.skipKept,assetIds:[...new Set(v.assetIds)]};
}
export function rememberedAssetId(p:Photo){return p.source==='library'&&typeof p.assetId==='string'&&p.assetId?p.assetId:undefined;}
// Photo.id may contain its position in the current result. Only the native asset ID is durable.
export function mergeKeepDecisions(memory:KeepMemory,photos:Photo[],decisions:Record<string,Decision>):KeepMemory{
 const ids=new Set(memory.assetIds);let changed=false;
 for(const p of photos){const key=rememberedAssetId(p),d=decisions[p.id];if(!key||!d)continue;
  if(d.choice==='keep'){if(!ids.has(key)){ids.add(key);changed=true;}}
  else if(d.choice==='remove'||d.choice==='review'&&d.manuallySet){if(ids.delete(key))changed=true;}
 }
 return changed?{...memory,assetIds:[...ids]}:memory;
}
export type KeepMemoryState={memory:KeepMemory;ready:boolean;error:string};
export class KeepMemoryStore{
 private state:KeepMemoryState={memory:emptyKeepMemory(),ready:false,error:''};
 private listeners=new Set<(s:KeepMemoryState)=>void>();private loading?:Promise<void>;private pending:Promise<void>=Promise.resolve();private revision=0;
 constructor(private read:()=>Promise<unknown>,private write:(content:string)=>Promise<void>){}
 snapshot(){return this.state;}
 subscribe(listener:(s:KeepMemoryState)=>void){this.listeners.add(listener);listener(this.state);return ()=>{this.listeners.delete(listener);};}
 private emit(update:Partial<KeepMemoryState>){this.state={...this.state,...update};this.listeners.forEach(fn=>fn(this.state));}
 async load(){
  if(this.loading)return this.loading;if(this.state.ready)return;
  const revision=this.revision;this.loading=(async()=>{try{const memory=parseKeepMemory(await this.read());if(revision===this.revision)this.emit({memory,ready:true,error:''});}catch{if(revision===this.revision)this.emit({ready:false,error:'보관 기록을 읽지 못했음. 재시도하거나 기록 초기화를 선택해 주세요. 기존 파일은 유지했음.'});}})();
  try{await this.loading;}finally{this.loading=undefined;}
 }
 private requireReady(){if(!this.state.ready)throw new Error(this.state.error||'보관 기록을 읽는 중임. 잠시 후 다시 시도해 주세요.');}
 private persist(){
  const content=JSON.stringify(this.state.memory),revision=++this.revision;
  this.pending=this.pending.catch(()=>{}).then(()=>this.write(content));
  void this.pending.then(()=>{if(revision===this.revision)this.emit({error:''});},()=>{if(revision===this.revision)this.emit({error:'보관 기록을 저장하지 못했음. 저장 재시도 후 다음 사진을 불러와 주세요.'});});
  return this.pending;
 }
 remember(photos:Photo[],decisions:Record<string,Decision>){
  this.requireReady();const next=mergeKeepDecisions(this.state.memory,photos,decisions);
  if(next!==this.state.memory){this.emit({memory:next});void this.persist().catch(()=>{});}return next;
 }
 async checkpoint(photos:Photo[],decisions:Record<string,Decision>){
  this.requireReady();this.remember(photos,decisions);if(this.state.error)await this.persist();else await this.pending;return this.state.memory;
 }
 async setSkip(skipKept:boolean){this.requireReady();if(skipKept!==this.state.memory.skipKept)this.emit({memory:{...this.state.memory,skipKept}});await this.persist();}
 async retrySave(){this.requireReady();await this.persist();}
 async clear(){this.emit({memory:{...emptyKeepMemory(),skipKept:this.state.memory.skipKept},ready:true,error:''});await this.persist();}
}
