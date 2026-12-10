export type Category = 'shopping' | 'parking' | 'event' | 'receipt' | 'research' | 'document' | 'people' | 'landscape' | 'other';
export type Choice = 'keep' | 'remove' | 'review';
export type Preset = 'temporary' | 'screenshots' | 'duplicates' | 'custom';
export type Photo = {
  id: string; uri: string; filename: string; width: number; height: number;
  source: 'demo' | 'library' | 'import'; assetId?: string; createdAt?: number;
  favorite?: boolean; protected?: boolean; bytes?: number; digest?: string;
  dhash?: string; meanColor?: number[]; colorGrid?: number[]; analysisError?: string;
};
export type Analysis = {id: string; category: Category; proposal: Choice; reason: string};
export type Decision = {choice: Choice; reason: string; category: Category; manuallySet?: boolean};
export type Policy = {preset: Preset; instruction: string; ageDays: number; protectDocuments: boolean; protectPeople: boolean};
export type Group = {id: string; photoIds: string[]; kind: 'exact' | 'similar'};
export const CATEGORIES: Category[] = ['shopping','parking','event','receipt','research','document','people','landscape','other'];
export const CATEGORY_NAMES: Record<Category,string> = {shopping:'쇼핑·메뉴',parking:'주차·위치',event:'일정·안내',receipt:'영수증',research:'연구 자료',document:'문서·증빙',people:'인물·추억',landscape:'풍경',other:'기타'};
export const DEFAULT_POLICY: Policy = {preset:'temporary',instruction:'오래된 쇼핑·주차·일정 사진을 정리해 줘. 영수증, 연구 자료, 사람 사진은 남겨 줘.',ageDays:30,protectDocuments:true,protectPeople:true};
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
export function validateAnalyses(raw: unknown,allowedIds: string[]): Analysis[] {
  if(!raw || typeof raw!=='object' || !Array.isArray((raw as {items?:unknown}).items)) throw new Error('AI 응답 형식이 올바르지 않음. 삭제 후보를 변경하지 않았음.');
  const ids=new Set(allowedIds), seen=new Set<string>(); const result: Analysis[]=[];
  for(const x of (raw as {items: unknown[]}).items) {
    if(!x || typeof x!=='object') continue;
    const v=x as Record<string,unknown>;
    if(typeof v.id!=='string' || !ids.has(v.id) || seen.has(v.id)) continue;
    if(!CATEGORIES.includes(v.category as Category) || !['keep','remove','review'].includes(v.proposal as string)) continue;
    if(typeof v.reason!=='string' || !v.reason.trim()) continue;
    seen.add(v.id); result.push({id:v.id,category:v.category as Category,proposal:v.proposal as Choice,reason:v.reason.slice(0,300)});
  }
  return result;
}
export function guardedDecision(photo: Photo,analysis: Analysis | undefined,policy: Policy,now=Date.now()): Decision {
  if(photo.favorite || photo.protected) return {choice:'keep',reason:photo.favorite?'즐겨찾기 보호':'사용자가 보호한 사진',category:analysis?.category??'other'};
  if(!analysis) return {choice:'review',reason:photo.analysisError || '분석 결과가 없어 직접 확인이 필요함',category:'other'};
  const {category}=analysis;
  if(policy.protectDocuments && ['receipt','research','document'].includes(category)) return {choice:'keep',reason:'문서·영수증·연구 자료 보호 설정',category};
  if(policy.protectPeople && category==='people') return {choice:'keep',reason:'인물·추억 사진 보호 설정',category};
  if(analysis.proposal==='remove' && (policy.preset==='temporary' || policy.preset==='screenshots')) {
    if(!['shopping','parking','event'].includes(category)) return {choice:'review',reason:'일회성 자료 유형에 해당하는지 직접 확인이 필요함',category};
    if(!photo.createdAt || !Number.isFinite(photo.createdAt)) return {choice:'review',reason:'촬영일을 확인할 수 없어 자동 후보에서 제외함',category};
    if((now-photo.createdAt)/86400000<policy.ageDays) return {choice:'keep',reason:`${policy.ageDays}일 이내의 최근 사진`,category};
  }
  return {choice:analysis.proposal,reason:analysis.reason,category};
}
export function resolveGroup(group: Group,keepIds: string[],photos: Photo[]): Record<string,Decision> {
  if(!keepIds.length) throw new Error('최소 한 장은 남겨야 함.');
  if(keepIds.some(id=>!group.photoIds.includes(id))) throw new Error('그룹에 없는 사진이 선택됨.');
  const out: Record<string,Decision>={};
  for(const id of group.photoIds) {
    const p=photos.find(p=>p.id===id); const keep=keepIds.includes(id)||p?.favorite||p?.protected;
    out[id]={choice:keep?'keep':'remove',reason:keep?'유사 사진 그룹에서 보관 선택':'남길 사진을 선택한 그룹의 나머지 후보',category:'other',manuallySet:true};
  }
  return out;
}
export function deletionCandidates(photos: Photo[],decisions: Record<string,Decision>) {
  return photos.filter(p=>decisions[p.id]?.choice==='remove'&&!p.favorite&&!p.protected);
}
export function nativeDeletionIds(photos: Photo[]) {
  if(!photos.length) throw new Error('삭제 후보가 없음.');
  if(photos.some(p=>p.source!=='library'||!p.assetId||p.favorite||p.protected)) throw new Error('보관함 원본 ID가 확인된 보호되지 않은 사진만 삭제할 수 있음.');
  return [...new Set(photos.map(p=>p.assetId!))];
}
export function formatBytes(n:number) {return n>=1e9?`${(n/1e9).toFixed(1)} GB`:n>=1e6?`${(n/1e6).toFixed(1)} MB`:n>=1e3?`${(n/1e3).toFixed(0)} KB`:`${n} B`;}
