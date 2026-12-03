export type Category = 'shopping' | 'parking' | 'event' | 'receipt' | 'research' | 'document' | 'people' | 'landscape' | 'other';
export type Choice = 'keep' | 'remove' | 'review';
export type Photo = {
  id:string; uri:string; filename:string; width:number; height:number;
  source:'demo'|'library'|'import'; assetId?:string; createdAt?:number;
  favorite?:boolean; protected?:boolean; bytes?:number; digest?:string;
  dhash?:string; meanColor?:number[]; colorGrid?:number[]; analysisError?:string;
};
export type Rule = {id:string; name:string; text:string; enabled:boolean; kind:'content'|'duplicates'; template?:'temporary'|'screenshots'|'documents'|'people'};
export type Policy = {schemaVersion:2; deleteRules:Rule[]; protectRules:Rule[]; instruction:string; protectRecent:boolean; ageDays:number};
export type Analysis = {id:string; category:Category; proposal:Choice; reason:string; deleteRuleIds:string[]; protectRuleIds:string[]};
export type Decision = {choice:Choice; reason:string; category:Category; manuallySet?:boolean; protectedByRule?:boolean};
export type Group = {id:string; photoIds:string[]; kind:'exact'|'similar'};
export const CATEGORIES:Category[]=['shopping','parking','event','receipt','research','document','people','landscape','other'];
export const CATEGORY_NAMES:Record<Category,string>={shopping:'쇼핑·메뉴',parking:'주차·위치',event:'일정·안내',receipt:'영수증',research:'연구 자료',document:'문서·증빙',people:'인물·추억',landscape:'풍경',other:'기타'};
export const DEFAULT_POLICY:Policy={schemaVersion:2,deleteRules:[
 {id:'delete-temporary',name:'일회성 사진',text:'다시 쓸 필요가 없는 쇼핑 행사·메뉴, 과거 주차 위치, 이미 지난 일정 안내 사진',enabled:true,kind:'content',template:'temporary'},
 {id:'delete-screenshots',name:'불필요한 캡처',text:'한 번 확인한 뒤 다시 쓸 필요가 없는 화면 캡처. 앞으로의 필요성이 애매하면 확인 필요로 남김',enabled:false,kind:'content',template:'screenshots'},
 {id:'delete-duplicates',name:'중복·유사 사진',text:'사진 지문으로 비교해 비슷한 사진을 묶고 남길 사진을 추천함',enabled:true,kind:'duplicates'}],
 protectRules:[
 {id:'protect-documents',name:'영수증·문서·연구 자료',text:'영수증, 증빙 문서, 연구·실험 기록과 그래프는 보관함',enabled:true,kind:'content',template:'documents'},
 {id:'protect-people',name:'인물·추억 사진',text:'사람이 담긴 사진과 개인적인 추억으로 보이는 사진은 보관함',enabled:true,kind:'content',template:'people'}],
 instruction:'필요 여부가 애매한 사진은 확인 필요로 남겨 줘.',protectRecent:true,ageDays:30};
export function clonePolicy(p:Policy=DEFAULT_POLICY):Policy{return {...p,deleteRules:p.deleteRules.map(r=>({...r})),protectRules:p.protectRules.map(r=>({...r}))};}
export function enabledRules(rules:Rule[]){return rules.filter(r=>r.enabled&&r.text.trim());}
export function requiresAi(p:Policy){return enabledRules(p.deleteRules).some(r=>r.kind==='content')||enabledRules(p.protectRules).length>0;}
export function wantsDuplicates(p:Policy){return enabledRules(p.deleteRules).some(r=>r.kind==='duplicates');}
export function newRule():Rule{return {id:`custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`,name:'',text:'',enabled:true,kind:'content'};}
export function normalizePolicy(raw:unknown):Policy{
 if(!raw||typeof raw!=='object'||(raw as Policy).schemaVersion!==2)return clonePolicy();
 const v=raw as Record<string,unknown>;
 function rules(input:unknown,protect=false):Rule[]{
  if(!Array.isArray(input))return [];
  const seen=new Set<string>();return input.slice(0,20).flatMap((item:unknown)=>{
   if(!item||typeof item!=='object')return [];const r=item as Rule;
   if(typeof r.id!=='string'||!r.id||seen.has(r.id)||typeof r.name!=='string'||typeof r.text!=='string'||!r.text.trim())return [];
   seen.add(r.id);const kind=!protect&&r.kind==='duplicates'?'duplicates':'content';
   const canonical=[...DEFAULT_POLICY.deleteRules,...DEFAULT_POLICY.protectRules].find(d=>d.template&&d.template===r.template&&d.text===r.text);
   return [{id:r.id.slice(0,100),name:r.name.slice(0,60),text:r.text.slice(0,500),enabled:r.enabled===true,kind,template:canonical?.template} as Rule];
  });
 }
 return {schemaVersion:2,deleteRules:rules(v.deleteRules),protectRules:rules(v.protectRules,true),instruction:typeof v.instruction==='string'?v.instruction.slice(0,1800):'',protectRecent:v.protectRecent===true,ageDays:typeof v.ageDays==='number'&&Number.isFinite(v.ageDays)?Math.max(1,Math.min(3650,Math.round(v.ageDays))):30};
}
function templateMatches(r:Rule,c:Category){return r.template==='documents'?['receipt','research','document'].includes(c):r.template==='people'?c==='people':r.template==='temporary'||r.template==='screenshots'?['shopping','parking','event'].includes(c):false;}
export function demoAnalysis(photo:Photo,base:Analysis|undefined,p:Policy):Analysis|undefined{
 if(!base)return undefined;
 // Demo categories are fixtures, never pretend to interpret edited natural language.
 if([...enabledRules(p.deleteRules).filter(r=>r.kind==='content'),...enabledRules(p.protectRules)].some(r=>!r.template))return undefined;
 return {...base,deleteRuleIds:enabledRules(p.deleteRules).filter(r=>r.kind==='content'&&templateMatches(r,base.category)).map(r=>r.id),protectRuleIds:enabledRules(p.protectRules).filter(r=>templateMatches(r,base.category)).map(r=>r.id)};
}
export function hamming(a: string,b: string): number {
  if(a.length !== b.length || !a.length) return Infinity;
  let n=0; for(let i=0;i<a.length;i++) if(a[i]!==b[i]) n++; return n;
}
export function pixelFingerprint(data: ArrayLike<number>,width=9,height=8) {
  const luma=(i:number)=>.299*data[i]+.587*data[i+1]+.114*data[i+2];
  let hash=''; const color=[0,0,0],colorGrid:number[]=[];
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const p=(y*width+x)*4; for(let c=0;c<3;c++){color[c]+=data[p+c];colorGrid.push(data[p+c]);}
    // Ignore tiny JPEG noise on flat backgrounds.
    if(x<width-1) hash+=luma(p)-luma(p+4)>3?'1':'0';
  }
  return {dhash:hash,meanColor:color.map(x=>x/(width*height)),colorGrid};
}
function matches(a: Photo,b: Photo): boolean {
  if(a.digest && a.digest===b.digest) return true;
  if(!a.dhash || !b.dhash || !a.meanColor || !b.meanColor) return false;
  const ratio=Math.abs(Math.log((a.width/a.height)/(b.width/b.height)));
  const color=Math.sqrt(a.meanColor.reduce((s,v,i)=>s+(v-b.meanColor![i])**2,0));
  // Require spatial color evidence as well: dHash alone confuses document layouts.
  if(!a.colorGrid||!b.colorGrid||a.colorGrid.length!==216||b.colorGrid.length!==216)return false;
  const spatial=Math.sqrt(a.colorGrid.reduce((s,v,i)=>s+(v-b.colorGrid![i])**2,0)/216);
  return ratio<.08 && color<32 && spatial<10 && hamming(a.dhash,b.dhash)<=10;
}
// Complete-link grouping avoids A~B~C turning A and C into duplicates by accident.
export function groupPhotos(photos: Photo[]): Group[] {
  const buckets: Photo[][]=[];
  for(const p of photos) {
    const b=buckets.find(g=>g.every(q=>matches(p,q)));
    if(b) b.push(p); else buckets.push([p]);
  }
  return buckets.filter(b=>b.length>1).map((b,i)=>({id:`group-${i+1}`,photoIds:b.map(p=>p.id),kind:b[0].digest && b.every(p=>p.digest===b[0].digest)?'exact':'similar'}));
}
export function validateAnalyses(raw:unknown,allowedIds:string[]):Analysis[]{
 if(!raw||typeof raw!=='object'||!Array.isArray((raw as {items?:unknown}).items))throw new Error('AI 응답 형식이 올바르지 않음. 삭제 후보를 변경하지 않았음.');
 const ids=new Set(allowedIds),seen=new Set<string>(),result:Analysis[]=[];
 for(const x of (raw as {items:unknown[]}).items){
  if(!x||typeof x!=='object')continue;const v=x as Record<string,unknown>;
  if(typeof v.id!=='string'||!ids.has(v.id)||seen.has(v.id)||!CATEGORIES.includes(v.category as Category)||!['keep','remove','review'].includes(v.proposal as string)||typeof v.reason!=='string'||!v.reason.trim())continue;
  if(!Array.isArray(v.deleteRuleIds)||!v.deleteRuleIds.every(x=>typeof x==='string')||!Array.isArray(v.protectRuleIds)||!v.protectRuleIds.every(x=>typeof x==='string'))continue;
  seen.add(v.id);result.push({id:v.id,category:v.category as Category,proposal:v.proposal as Choice,reason:v.reason.slice(0,300),deleteRuleIds:[...new Set(v.deleteRuleIds as string[])],protectRuleIds:[...new Set(v.protectRuleIds as string[])]});
 }return result;
}
export function guardedDecision(photo:Photo,a:Analysis|undefined,p:Policy,now=Date.now()):Decision{
 const category=a?.category??'other';
 if(photo.favorite||photo.protected)return {choice:'keep',reason:photo.favorite?'즐겨찾기 보호':'개별 보호 또는 원본 형식 보호',category};
 if(p.protectRecent){
  if(!photo.createdAt||!Number.isFinite(photo.createdAt))return {choice:'review',reason:'촬영일 미확인. 최근 사진 보호를 판정할 수 없음.',category,protectedByRule:true};
  if((now-photo.createdAt)/86400000<p.ageDays)return {choice:'keep',reason:`최근 ${p.ageDays}일 이내 사진 보호`,category,protectedByRule:true};
 }
 if(!a)return {choice:'review',reason:photo.analysisError||'분석 결과가 없어 직접 확인이 필요함',category,protectedByRule:requiresAi(p)};
 const validDelete=enabledRules(p.deleteRules).filter(r=>r.kind==='content').map(r=>r.id),validProtect=enabledRules(p.protectRules).map(r=>r.id);
 if(a.deleteRuleIds.some(id=>!validDelete.includes(id))||a.protectRuleIds.some(id=>!validProtect.includes(id)))return {choice:'review',reason:'AI가 선택하지 않은 기준을 반환하여 재확인이 필요함',category,protectedByRule:true};
 const protect=enabledRules(p.protectRules).find(r=>a.protectRuleIds.includes(r.id)||templateMatches(r,category));
 if(protect)return {choice:'keep',reason:`보호 기준: ${protect.name}`,category,protectedByRule:true};
 if(a.proposal==='remove'){
  const matched=enabledRules(p.deleteRules).find(r=>r.kind==='content'&&a.deleteRuleIds.includes(r.id)&&(!r.template||templateMatches(r,category)));
  if(!matched)return {choice:'review',reason:'선택한 삭제 기준과의 일치가 확인되지 않았음',category};
  if(matched.template&&!templateMatches(matched,category))return {choice:'review',reason:'기본 삭제 기준과 사진 유형이 일치하지 않아 확인이 필요함',category};
  return {choice:'remove',reason:`${matched.name}: ${a.reason}`,category};
 }
 return {choice:a.proposal,reason:a.reason,category};
}
export function isProtected(photo:Photo,decision?:Decision){return !!(photo.favorite||photo.protected||decision?.protectedByRule);}
export function suggestedKeptIds(group:Group,photos:Photo[],decisions:Record<string,Decision>={}):string[]{
 const members=photos.filter(p=>group.photoIds.includes(p.id));if(!members.length)return [];
 const best=members.reduce((a,b)=>b.width*b.height>a.width*a.height?b:a);
 return [...new Set([best.id,...members.filter(p=>isProtected(p,decisions[p.id])||(decisions[p.id]?.manuallySet&&decisions[p.id].choice==='keep')).map(p=>p.id)])];
}
export function resolveGroup(group:Group,keepIds:string[],photos:Photo[],previous:Record<string,Decision>={}):Record<string,Decision>{
 if(!keepIds.length)throw new Error('최소 한 장은 남겨야 함.');
 if(keepIds.some(id=>!group.photoIds.includes(id)))throw new Error('그룹에 없는 사진이 선택됨.');
 const out:Record<string,Decision>={};
 for(const id of group.photoIds){
  const p=photos.find(p=>p.id===id);if(!p)throw new Error('그룹 원본을 찾지 못했음. 다시 분석해 주세요.');
  if(isProtected(p,previous[id])){out[id]=previous[id]??{choice:'keep',reason:'보호 사진',category:'other',protectedByRule:true};continue;}
  const keep=keepIds.includes(id);out[id]={choice:keep?'keep':'remove',reason:keep?'유사 그룹에서 남기기로 선택함':'남길 사진을 선택한 그룹의 나머지 후보',category:previous[id]?.category??'other',manuallySet:true};
 }return out;
}
export function deletionCandidates(photos:Photo[],decisions:Record<string,Decision>){return photos.filter(p=>decisions[p.id]?.choice==='remove'&&!isProtected(p,decisions[p.id]));}
export function nativeDeletionIds(photos:Photo[]){
 if(!photos.length)throw new Error('삭제 후보가 없음.');
 if(photos.some(p=>p.source!=='library'||!p.assetId||p.favorite||p.protected))throw new Error('보관함 원본 ID가 확인된 보호되지 않은 사진만 삭제할 수 있음.');
 return [...new Set(photos.map(p=>p.assetId!))];
}
export function formatBytes(n:number){return n>=1e9?`${(n/1e9).toFixed(1)} GB`:n>=1e6?`${(n/1e6).toFixed(1)} MB`:n>=1e3?`${(n/1e3).toFixed(0)} KB`:`${n} B`;}
