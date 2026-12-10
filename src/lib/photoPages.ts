export type PhotoPage<T>={assets:T[];hasNextPage:boolean;endCursor:string};
export type PageSelectionOptions={excludeAssetIds?:ReadonlySet<string>;signal?:AbortSignal;onProgress?:(scanned:number,selected:number)=>void;maxScanned?:number};
export type PageSelection<T>={photos:T[];scanned:number;excluded:number;unavailable:number;hasMore:boolean;limited:boolean};
// Native adapter supplies metadata reads. Remembered photos are skipped before those reads.
export async function collectPhotoPages<A extends {id:string},T>(limit:number,options:PageSelectionOptions,fetchPage:(after?:string)=>Promise<PhotoPage<A>>,toPhoto:(a:A,index:number)=>Promise<T>,include:(a:A)=>boolean=()=>true):Promise<PageSelection<T>>{
 const target=Math.max(1,Math.min(100,Math.floor(limit)||30)),budget=options.maxScanned??10000;
 const photos:T[]=[],seen=new Set<string>(),cursors=new Set<string>();let after:string|undefined,scanned=0,excluded=0,unavailable=0;
 const check=()=>{if(options.signal?.aborted)throw new Error('사진 불러오기를 중단했음.');};
 for(let pageNumber=0;pageNumber<200;pageNumber++){
  check();const page=await fetchPage(after);check();
  for(const [i,a] of page.assets.entries()){
   check();scanned++;
   if(!seen.has(a.id)){seen.add(a.id);
    if(include(a)){
     if(options.excludeAssetIds?.has(a.id))excluded++;
     else try{const p=await toPhoto(a,photos.length);check();photos.push(p);}catch{check();unavailable++;}
    }
   }
   if(photos.length===target){options.onProgress?.(scanned,photos.length);return {photos,scanned,excluded,unavailable,hasMore:i<page.assets.length-1||page.hasNextPage,limited:false};}
   if(scanned>=budget){options.onProgress?.(scanned,photos.length);return {photos,scanned,excluded,unavailable,hasMore:i<page.assets.length-1||page.hasNextPage,limited:i<page.assets.length-1||page.hasNextPage};}
  }
  options.onProgress?.(scanned,photos.length);
  if(!page.hasNextPage)return {photos,scanned,excluded,unavailable,hasMore:false,limited:false};
  if(!page.endCursor||page.endCursor===after||cursors.has(page.endCursor))throw new Error('사진 목록의 다음 페이지를 확인하지 못했음. 보관함 변경·권한 상태를 확인하고 다시 불러와 주세요.');
  cursors.add(page.endCursor);after=page.endCursor;
 }
 return {photos,scanned,excluded,unavailable,hasMore:true,limited:true};
}
