export type Category = 'shopping' | 'parking' | 'event' | 'receipt' | 'research' | 'document' | 'people' | 'landscape' | 'other';
export type Choice = 'keep' | 'remove' | 'review';
export type Photo = {
  id:string; uri:string; filename:string; width:number; height:number;
  source:'demo'|'library'|'import'; assetId?:string; createdAt?:number;
  favorite?:boolean; protected?:boolean; livePhoto?:boolean; deletionBlockedReason?:string; bytes?:number; digest?:string;
  dhash?:string; meanColor?:number[]; colorGrid?:number[]; analysisError?:string;preparationWarnings?:string[];
};
export type Rule = {id:string; name:string; text:string; enabled:boolean; kind:'content'|'duplicates'; template?:'temporary'|'screenshots'|'documents'|'people'|'clutter'};
export type CleanupLevel='cleanup'|'balanced'|'conservative';
export type ReviewMode='delete_matches'|'keep_first';
export const MODE_NAMES:Record<ReviewMode,string>={delete_matches:'삭제 조건 찾기',keep_first:'남길 조건만 선별'};
export type Policy = {schemaVersion:3;reviewMode?:ReviewMode; cleanupLevel:CleanupLevel; deleteRules:Rule[]; protectRules:Rule[]; instruction:string; protectRecent:boolean; ageDays:number};
export type Analysis = {id:string; category:Category; proposal:Choice; reason:string; deleteRuleIds:string[]; protectRuleIds:string[];readable?:boolean};
export type ReviewCause='ai_unreadable'|'image_unreadable'|'not_analyzed'|'invalid_ai_response'|'no_rule_match'|'ai_review'|'duplicate_selection'|'missing_date'|'source_unavailable';
export type Decision = {choice:Choice; reason:string; category:Category; manuallySet?:boolean; protectedByRule?:boolean;overrideProtection?:boolean;reviewCause?:ReviewCause};
export type Group = {id:string; photoIds:string[]; kind:'exact'|'similar'};
export const CATEGORIES:Category[]=['shopping','parking','event','receipt','research','document','people','landscape','other'];
export const CATEGORY_NAMES:Record<Category,string>={shopping:'쇼핑·메뉴',parking:'주차·위치',event:'일정·안내',receipt:'영수증',research:'연구 자료',document:'문서·증빙',people:'인물·추억',landscape:'풍경',other:'기타'};
export const LEVEL_NAMES:Record<CleanupLevel,string>={cleanup:'정리 우선',balanced:'균형',conservative:'보수적'};
export const LEVEL_INSTRUCTIONS:Record<CleanupLevel,string>={cleanup:'용량 정리를 우선해 줘. 선택한 삭제 기준에 해당하면 미래에 쓸 수도 있다는 이유만으로 보류하지 말고 삭제 후보로 골라 줘.',balanced:'삭제 기준에 맞는 일회성 사진을 후보로 골라 줘. 의미 있는 자료와 추억은 보관해 줘.',conservative:'필요 여부가 애매한 사진은 확인 필요로 남겨 줘.'};
const LEGACY_SCREENSHOT_TEXT='한 번 확인한 뒤 다시 쓸 필요가 없는 화면 캡처. 앞으로의 필요성이 애매하면 확인 필요로 남김';
export const DEFAULT_POLICY:Policy={schemaVersion:3,reviewMode:'delete_matches',cleanupLevel:'cleanup',deleteRules:[
 {id:'delete-temporary',name:'일회성 사진',text:'다시 쓸 필요가 없는 쇼핑 행사·메뉴, 과거 주차 위치, 이미 지난 일정 안내 사진',enabled:true,kind:'content',template:'temporary'},
 {id:'delete-screenshots',name:'불필요한 캡처',text:'일회성 화면 캡처, 지난 일정·쿠폰·배송·주차·쇼핑 안내 등 보관 가치가 낮은 화면 저장본',enabled:true,kind:'content',template:'screenshots'},
 {id:'delete-clutter',name:'실수·품질 낮은 사진',text:'실수로 찍힌 사진, 내용 없는 화면, 심한 흔들림·초점·노출 실패 등 보관 가치가 낮은 사진',enabled:true,kind:'content',template:'clutter'},
 {id:'delete-duplicates',name:'중복·유사 사진',text:'사진 지문으로 비교해 비슷한 사진을 묶고 남길 사진을 추천함',enabled:true,kind:'duplicates'}],
 protectRules:[
 {id:'protect-documents',name:'영수증·문서·연구 자료',text:'영수증, 증빙 문서, 연구·실험 기록과 그래프는 보관함',enabled:false,kind:'content',template:'documents'},
 {id:'protect-people',name:'인물·추억 사진',text:'사람이 담긴 사진과 개인적인 추억으로 보이는 사진은 보관함',enabled:false,kind:'content',template:'people'}],
 instruction:LEVEL_INSTRUCTIONS.cleanup,protectRecent:false,ageDays:30};
export function clonePolicy(p:Policy=DEFAULT_POLICY):Policy{return {...p,deleteRules:p.deleteRules.map(r=>({...r})),protectRules:p.protectRules.map(r=>({...r}))};}
export function enabledRules(rules:Rule[]){return rules.filter(r=>r.enabled&&r.text.trim());}
export function keepFirst(p:Policy){return p.reviewMode==='keep_first';}
export function canAnalyzePolicy(p:Policy){return keepFirst(p)||enabledRules(p.deleteRules).length>0;}
export function requiresAi(p:Policy){return keepFirst(p)||enabledRules(p.deleteRules).some(r=>r.kind==='content')||enabledRules(p.protectRules).length>0;}
export function wantsDuplicates(p:Policy){return enabledRules(p.deleteRules).some(r=>r.kind==='duplicates');}
export function newRule():Rule{return {id:`custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`,name:'',text:'',enabled:true,kind:'content'};}
export function normalizePolicy(raw:unknown):Policy{
 if(!raw||typeof raw!=='object'||![2,3].includes((raw as Policy).schemaVersion))return clonePolicy();
 const v=raw as Record<string,unknown>,migrating=v.schemaVersion===2;
 function rules(input:unknown,protect=false):Rule[]{
  if(!Array.isArray(input))return [];
  const seen=new Set<string>();return input.slice(0,20).flatMap((item:unknown)=>{
   if(!item||typeof item!=='object')return [];const r=item as Rule;
   if(typeof r.id!=='string'||!r.id||seen.has(r.id)||typeof r.name!=='string'||typeof r.text!=='string'||!r.text.trim())return [];
   seen.add(r.id);const kind=!protect&&r.kind==='duplicates'?'duplicates':'content';
   const canonical=[...DEFAULT_POLICY.deleteRules,...DEFAULT_POLICY.protectRules].find(d=>d.template&&d.template===r.template&&(d.text===r.text||migrating&&r.template==='screenshots'&&r.text===LEGACY_SCREENSHOT_TEXT));
   return [{id:r.id.slice(0,100),name:r.name.slice(0,60),text:(migrating&&canonical?.template==='screenshots'?canonical.text:r.text).slice(0,500),enabled:migrating&&protect&&canonical?false:migrating&&canonical?.template==='screenshots'?true:r.enabled===true,kind,template:canonical?.template} as Rule];
  });
 }
 const deleteRules=rules(v.deleteRules),protectRules=rules(v.protectRules,true);
 if(migrating&&!deleteRules.some(r=>r.id==='delete-clutter')&&deleteRules.length<20)deleteRules.push({...DEFAULT_POLICY.deleteRules.find(r=>r.id==='delete-clutter')!});
 return {schemaVersion:3,reviewMode:v.reviewMode==='keep_first'?'keep_first':'delete_matches',cleanupLevel:['cleanup','balanced','conservative'].includes(String(v.cleanupLevel))?v.cleanupLevel as CleanupLevel:'cleanup',deleteRules,protectRules,instruction:typeof v.instruction==='string'?migrating&&v.instruction===LEVEL_INSTRUCTIONS.conservative?LEVEL_INSTRUCTIONS.cleanup:v.instruction.slice(0,1800):'',protectRecent:migrating?false:v.protectRecent===true,ageDays:typeof v.ageDays==='number'&&Number.isFinite(v.ageDays)?Math.max(1,Math.min(3650,Math.round(v.ageDays))):30};
}
function templateMatches(r:Rule,c:Category){return r.template==='documents'?['receipt','research','document'].includes(c):r.template==='people'?c==='people':r.template==='temporary'||r.template==='screenshots'?['shopping','parking','event'].includes(c):false;}
export function demoAnalysis(photo:Photo,base:Analysis|undefined,p:Policy):Analysis|undefined{
 if(!base)return undefined;
 // Demo categories are fixtures, never pretend to interpret edited natural language.
 if([...enabledRules(p.deleteRules).filter(r=>r.kind==='content'),...enabledRules(p.protectRules)].some(r=>!r.template))return undefined;
 return {...base,readable:true,deleteRuleIds:enabledRules(p.deleteRules).filter(r=>r.kind==='content'&&templateMatches(r,base.category)).map(r=>r.id),protectRuleIds:enabledRules(p.protectRules).filter(r=>templateMatches(r,base.category)).map(r=>r.id)};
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
  if(v.readable!==undefined&&typeof v.readable!=='boolean')continue;
  if(!Array.isArray(v.deleteRuleIds)||!v.deleteRuleIds.every(x=>typeof x==='string')||!Array.isArray(v.protectRuleIds)||!v.protectRuleIds.every(x=>typeof x==='string'))continue;
  seen.add(v.id);result.push({id:v.id,category:v.category as Category,proposal:v.proposal as Choice,reason:v.reason.slice(0,300),deleteRuleIds:[...new Set(v.deleteRuleIds as string[])],protectRuleIds:[...new Set(v.protectRuleIds as string[])],...(typeof v.readable==='boolean'?{readable:v.readable}:{})});
 }return result;
}
export function guardedDecision(photo:Photo,a:Analysis|undefined,p:Policy,now=Date.now()):Decision{
 const category=a?.category??'other';
 if(photo.deletionBlockedReason)return {choice:'review',reason:photo.deletionBlockedReason,category,protectedByRule:true,reviewCause:'source_unavailable'};
 if(photo.favorite||photo.protected)return {choice:'keep',reason:photo.favorite?'즐겨찾기 보호':'개별 보호 또는 원본 형식 보호',category};
 if(p.protectRecent){
  if(!photo.createdAt||!Number.isFinite(photo.createdAt))return {choice:'review',reason:'촬영일 미확인. 최근 사진 보호를 판정할 수 없음.',category,protectedByRule:true,reviewCause:'missing_date'};
  if((now-photo.createdAt)/86400000<p.ageDays)return {choice:'keep',reason:`최근 ${p.ageDays}일 이내 사진 보호`,category,protectedByRule:true};
 }
 if(!a)return {choice:'review',reason:photo.analysisError||'아직 AI 분석 결과가 없음. 이 항목은 AI가 보류한 결과가 아님.',category,protectedByRule:requiresAi(p),reviewCause:photo.analysisError?'image_unreadable':'not_analyzed'};
 if(a.readable===false)return {choice:'review',reason:'AI가 사진 또는 보관 조건을 판독하지 못했음: '+a.reason,category,protectedByRule:true,reviewCause:'ai_unreadable'};
 if(keepFirst(p)&&a.readable!==true)return {choice:'review',reason:'보관 조건 선별에 필요한 판독 결과가 없음. PC와 앱을 같은 버전으로 업데이트하고 다시 분석해 주세요.',category,protectedByRule:true,reviewCause:'invalid_ai_response'};
 const validDelete=enabledRules(p.deleteRules).filter(r=>r.kind==='content').map(r=>r.id),validProtect=enabledRules(p.protectRules).map(r=>r.id);
 if(a.deleteRuleIds.some(id=>!validDelete.includes(id))||a.protectRuleIds.some(id=>!validProtect.includes(id)))return {choice:'review',reason:'AI 응답에 현재 사용하지 않는 기준 ID가 있어 적용하지 않았음.',category,protectedByRule:true,reviewCause:'invalid_ai_response'};
 const protect=enabledRules(p.protectRules).find(r=>a.protectRuleIds.includes(r.id)||templateMatches(r,category));
 if(protect)return {choice:'keep',reason:`보호 기준: ${protect.name}`,category,protectedByRule:true};
 if(keepFirst(p))return {choice:'remove',reason:'남길 조건 불일치 · 선택 범위 기본 정리 후보. AI 설명: '+a.reason,category};
 const matched=enabledRules(p.deleteRules).find(r=>r.kind==='content'&&a.deleteRuleIds.includes(r.id)&&(p.cleanupLevel==='cleanup'||!r.template||r.template==='clutter'||templateMatches(r,category)));
 if(a.proposal==='remove'||p.cleanupLevel==='cleanup'&&a.proposal==='review'&&matched){
  if(!matched)return {choice:'review',reason:'선택한 삭제 기준과의 일치가 확인되지 않았음',category,reviewCause:'no_rule_match'};
  return {choice:'remove',reason:`${matched.name}: ${a.reason}`,category};
 }
 return {choice:a.proposal,reason:a.reason,category,reviewCause:a.proposal==='review'?'ai_review':undefined};
}
export function isProtected(photo:Photo,decision?:Decision){
 if(photo.deletionBlockedReason)return true;
 if(decision?.choice==='remove'&&decision.manuallySet&&decision.overrideProtection)return false;
 return !!(photo.favorite||photo.protected||decision?.protectedByRule);
}
export function manualDecision(photo:Photo,choice:Choice,previous?:Decision):Decision{
 return {choice,reason:choice==='remove'?'사용자가 직접 삭제 후보로 지정함 (자동 보호보다 우선)':'사용자가 직접 '+(choice==='keep'?'보관으로':'확인 필요로')+' 지정함',category:previous?.category??'other',manuallySet:true,protectedByRule:false,overrideProtection:choice==='remove',reviewCause:undefined};
}
export function applyCleanupLevel(policy:Policy,cleanupLevel:CleanupLevel):Policy{
 const p=clonePolicy(policy);p.cleanupLevel=cleanupLevel;p.protectRecent=cleanupLevel==='conservative';
 p.protectRules=p.protectRules.map(r=>r.template?{...r,enabled:cleanupLevel!=='cleanup'}:r);
 if(Object.values(LEVEL_INSTRUCTIONS).includes(p.instruction))p.instruction=LEVEL_INSTRUCTIONS[cleanupLevel];
 return p;
}
export function suggestedKeptIds(group:Group,photos:Photo[],decisions:Record<string,Decision>={}):string[]{
 const members=photos.filter(p=>group.photoIds.includes(p.id));if(!members.length)return [];
 const best=members.reduce((a,b)=>b.width*b.height>a.width*a.height?b:a);
 return [...new Set([best.id,...members.filter(p=>isProtected(p,decisions[p.id])||(decisions[p.id]?.manuallySet&&decisions[p.id].choice==='keep')).map(p=>p.id)])];
}
export function resolveGroup(group:Group,keepIds:string[],photos:Photo[],previous:Record<string,Decision>={},overrideProtection=false):Record<string,Decision>{
 if(!keepIds.length)throw new Error('최소 한 장은 남겨야 함.');
 if(keepIds.some(id=>!group.photoIds.includes(id)))throw new Error('그룹에 없는 사진이 선택됨.');
 const out:Record<string,Decision>={};
 for(const id of group.photoIds){
  const p=photos.find(p=>p.id===id);if(!p)throw new Error('그룹 원본을 찾지 못했음. 다시 분석해 주세요.');
  if(p.deletionBlockedReason||!overrideProtection&&isProtected(p,previous[id])){out[id]=previous[id]??{choice:'keep',reason:'보호 사진',category:'other',protectedByRule:true};continue;}
  const keep=keepIds.includes(id);out[id]={choice:keep?'keep':'remove',reason:keep?'유사 그룹에서 남기기로 선택함':'남길 사진을 선택한 그룹의 나머지 후보',category:previous[id]?.category??'other',manuallySet:overrideProtection,protectedByRule:false,overrideProtection:overrideProtection&&!keep};
 }return out;
}
export function deletionCandidates(photos:Photo[],decisions:Record<string,Decision>){return photos.filter(p=>decisions[p.id]?.choice==='remove'&&!isProtected(p,decisions[p.id]));}
export function nativeDeletionIds(photos:Photo[],decisions:Record<string,Decision>={}){
 if(!photos.length)throw new Error('삭제 후보가 없음.');
 if(photos.some(p=>p.source!=='library'||!p.assetId||isProtected(p,decisions[p.id])))throw new Error('보관함 원본 ID가 확인된 보호되지 않은 사진만 삭제할 수 있음.');
 return [...new Set(photos.map(p=>p.assetId!))];
}
export function formatBytes(n:number){return n>=1e9?`${(n/1e9).toFixed(1)} GB`:n>=1e6?`${(n/1e6).toFixed(1)} MB`:n>=1e3?`${(n/1e3).toFixed(0)} KB`:`${n} B`;}

export function localDateLabel(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function dateRange(start:string,end:string){
 function parse(text:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(text))throw new Error('날짜를 YYYY-MM-DD 형식으로 입력해 주세요.');const [y,m,d]=text.split('-').map(Number);const date=new Date(y,m-1,d);if(y<1900||y>9998||date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d)throw new Error('실제로 존재하는 날짜를 입력해 주세요.');return date;}
 const a=parse(start),b=parse(end);if(a>b)throw new Error('시작일은 종료일보다 늦을 수 없음.');
 const next=new Date(b.getFullYear(),b.getMonth(),b.getDate()+1);return {startMs:a.getTime(),endExclusiveMs:next.getTime()};
}
export function isInDateRange(timestamp:number|undefined,range:{startMs:number;endExclusiveMs:number}){return typeof timestamp==='number'&&Number.isFinite(timestamp)&&timestamp>=range.startMs&&timestamp<range.endExclusiveMs;}

export class AnalysisResponseError extends Error{readonly code='invalid_ai_response';}
export function completeAnalyses(raw:unknown,ids:string[],requireReadable=false):Analysis[]{
 let valid:Analysis[];try{valid=validateAnalyses(raw,ids);}catch{throw new AnalysisResponseError('AI 응답에 사진별 items 목록이 없어 적용하지 않았음.');}const items=(raw as {items?:unknown[]})?.items;
 if(!Array.isArray(items)||items.length!==ids.length||valid.length!==ids.length)throw new AnalysisResponseError(`AI 응답을 적용하지 않았음: 입력 ${ids.length}장 중 유효한 결과 ${valid.length}장. 누락·중복·ID 또는 응답 형식을 확인해야 함.`);
 if(requireReadable&&valid.some(a=>typeof a.readable!=='boolean'))throw new AnalysisResponseError('남길 조건 선별 응답에 사진 판독 여부가 없음. PC와 앱을 같은 버전으로 업데이트해야 함.');
 return valid;
}
