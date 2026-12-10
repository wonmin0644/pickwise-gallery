import * as Library from 'expo-media-library/legacy';
import * as Picker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {File,Paths} from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import {Asset} from 'expo-asset';
import {decode} from 'jpeg-js';
import {toByteArray} from 'base64-js';
import {prepareWith} from './preparation';
import {collectPhotoPages,PageSelectionOptions} from './photoPages';
import {Photo,Decision,nativeDeletionIds,pixelFingerprint,dateRange,isInDateRange} from './core';

async function permission() {
  const p=await Library.requestPermissionsAsync(false,['photo']);
  if(!p.granted) throw new Error('사진 접근 권한이 필요함. iPhone 설정에서 Expo Go의 사진 권한을 확인해 주세요.');
  return p;
}
async function fromAsset(a:Library.Asset,index:number):Promise<Photo> {
  // Read favorites without downloading the full iCloud original during browsing.
  const info=await Library.getAssetInfoAsync(a.id,{shouldDownloadFromNetwork:false});
  return {id:`photo-${index}-${a.id}`,assetId:a.id,uri:info.localUri||a.uri,filename:a.filename,width:a.width,height:a.height,createdAt:a.creationTime,favorite:info.isFavorite,livePhoto:info.mediaSubtypes?.includes('livePhoto'),protected:false,source:'library'};
}
async function queryPhotos(limit:number,range:ReturnType<typeof dateRange>|undefined,options:PageSelectionOptions){
 const p=await permission();
 const result=await collectPhotoPages(limit,options,after=>Library.getAssetsAsync({first:100,...(after?{after}:{}),mediaType:['photo'],sortBy:[[Library.SortBy.creationTime,false]],...(range?{createdAfter:range.startMs-1,createdBefore:range.endExclusiveMs}:{})}),fromAsset,a=>!range||isInDateRange(a.creationTime,range));
 const {photos,excluded,unavailable,hasMore,limited}=result;
 return {photos,note:`${p.accessPrivileges==='limited'?'선택 허용한 사진 안에서만 검색함. ':''}${excluded?`이전 보관 기록 ${excluded}장을 제외했음. `:''}${unavailable?`${unavailable}장은 읽지 못해 제외함. `:''}${limited?'한 번의 검색 범위 제한에 도달했음. 촬영 기간을 좁혀 이어서 불러와 주세요. ':!photos.length?'현재 범위에서 새로 불러올 사진이 없음. ':hasMore?'남은 사진이 더 있음. 이번 사진을 정리한 뒤 같은 범위에서 이어갈 수 있음. ':''}${photos.length}장 불러옴. Live Photo도 사진으로 분석함.`};
}
export async function recentPhotos(limit=30,options:PageSelectionOptions={}){return queryPhotos(limit,undefined,options);}
export async function photosInRange(start:string,end:string,limit=100,options:PageSelectionOptions={}){return queryPhotos(limit,dateRange(start,end),options);}
export async function pickPhotos() {
  await permission();
  const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:100,quality:1,exif:false});
  if(result.canceled) return [];
  const photos:Photo[]=[];
  for(const [i,a] of result.assets.entries()) {
    if(a.assetId) {
      try {const info=await Library.getAssetInfoAsync(a.assetId,{shouldDownloadFromNetwork:false});photos.push(await fromAsset(info,i));continue;}catch{}
    }
    photos.push({id:`import-${Date.now()}-${i}`,uri:a.uri,filename:a.fileName||`image-${i+1}.jpg`,width:a.width,height:a.height,bytes:a.fileSize,source:'import',deletionBlockedReason:'사진 앱 원본 ID를 얻지 못한 파일임. 보관함 접근 권한을 확인하고 다시 불러와 주세요.'});
  }
  return photos;
}
export async function demoUri(module:number) {
  const a=Asset.fromModule(module);await a.downloadAsync();return a.localUri||a.uri;
}
export async function preparePhoto(photo:Photo){return prepareWith(photo,{
 metadata:async p=>{if(!p.assetId)return {};const info=await Library.getAssetInfoAsync(p.assetId,{shouldDownloadFromNetwork:true});return {uri:info.localUri||info.uri,favorite:info.isFavorite??p.favorite,livePhoto:info.mediaSubtypes?.includes('livePhoto')};},
 thumbnail:async p=>{const context=ImageManipulator.manipulate(p.uri);context.resize({width:Math.min(p.width||768,768)});const rendered=await context.renderAsync();const thumb=await rendered.saveAsync({format:SaveFormat.JPEG,compress:.65,base64:true});if(!thumb.base64)throw new Error('이미지 처리기가 축소본을 반환하지 않았음.');return `data:image/jpeg;base64,${thumb.base64}`;},
 fileInfo:async p=>{const file=new File(p.uri);return file.exists?{bytes:file.size,digest:file.md5||undefined}:{};},
 fingerprint:async p=>{const context=ImageManipulator.manipulate(p.uri);context.resize({width:9,height:8});const rendered=await context.renderAsync();const tiny=await rendered.saveAsync({format:SaveFormat.JPEG,compress:1,base64:true});if(!tiny.base64)throw new Error('지문용 축소본 없음.');const rgba=decode(toByteArray(tiny.base64),{useTArray:true});return pixelFingerprint(rgba.data);}
 });}
export async function deletePhotos(photos:Photo[],decisions:Record<string,Decision>={}) {
  const ids=nativeDeletionIds(photos,decisions);
  // Re-fetch immediately before deleting; favorites may have changed since analysis.
  for(const id of ids) {
    const latest=await Library.getAssetInfoAsync(id,{shouldDownloadFromNetwork:false});
    const p=photos.find(p=>p.assetId===id)!;const d=decisions[p.id];
    if(latest.mediaType!=='photo')throw new Error('사진이 아닌 원본이 포함되어 삭제를 중단함.');
    if(latest.isFavorite===true&&!(d?.manuallySet&&d.overrideProtection))throw new Error('즐겨찾기로 바뀐 사진이 있어 중단함. 결과에서 직접 삭제 후보로 지정하거나 보관해 주세요.');
  }
  return Library.deleteAssetsAsync(ids); // PhotoKit presents the OS confirmation.
}
// Only the random local PC session token is stored on iPhone; never OpenAI OAuth tokens.
export async function saveConnection(content:string){if(content)await SecureStore.setItemAsync('pickwise-pc-connection',content);else await SecureStore.deleteItemAsync('pickwise-pc-connection');}
export async function loadConnection(){return await SecureStore.getItemAsync('pickwise-pc-connection')||'';}
export async function exportReport(content:string) {
  const file=new File(Paths.cache,`pickwise-report-${Date.now()}.json`);await file.write(content);
  if(await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri,{mimeType:'application/json',UTI:'public.json'});
}

export async function loadPolicy():Promise<unknown>{const current=new File(Paths.document,'pickwise-policy-v3.json'),old=new File(Paths.document,'pickwise-policy-v2.json');const file=current.exists?current:old;return file.exists?JSON.parse(await file.text()):null;}
export async function savePolicy(content:string){await new File(Paths.document,'pickwise-policy-v3.json').write(content);}

export async function loadKeepMemory():Promise<unknown>{
 const file=new File(Paths.document,'pickwise-kept-v1.json');return file.exists?JSON.parse(await file.text()):null;
}
export async function saveKeepMemory(content:string){
 const current=new File(Paths.document,'pickwise-kept-v1.json'),temp=new File(Paths.document,'pickwise-kept-v1.tmp');
 await temp.write(content);await temp.move(current,{overwrite:true});
}
