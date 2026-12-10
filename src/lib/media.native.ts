import * as Library from 'expo-media-library/legacy';
import * as Picker from 'expo-image-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {File,Paths} from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import {Asset} from 'expo-asset';
import {decode} from 'jpeg-js';
import {toByteArray} from 'base64-js';
import {Photo,nativeDeletionIds,pixelFingerprint} from './core';

async function permission() {
  const p=await Library.requestPermissionsAsync(false,['photo']);
  if(!p.granted) throw new Error('사진 접근 권한이 필요함. iPhone 설정에서 Expo Go의 사진 권한을 확인해 주세요.');
  return p;
}
async function fromAsset(a:Library.Asset,index:number):Promise<Photo> {
  // Read favorites without downloading the full iCloud original during browsing.
  const info=await Library.getAssetInfoAsync(a.id,{shouldDownloadFromNetwork:false});
  return {id:`photo-${index}-${a.id}`,assetId:a.id,uri:info.localUri||a.uri,filename:a.filename,width:a.width,height:a.height,createdAt:a.creationTime,favorite:info.isFavorite,protected:info.mediaSubtypes?.includes('livePhoto')||info.isFavorite===undefined,source:'library'};
}
export async function recentPhotos(limit=30) {
  const p=await permission();
  const result=await Library.getAssetsAsync({first:limit,mediaType:['photo'],sortBy:[[Library.SortBy.creationTime,false]]});
  const photos:Photo[]=[]; let skipped=0;
  for(const [i,a] of result.assets.entries()) {
    try{photos.push(await fromAsset(a,i));}catch{skipped++;}
  }
  return {photos,note:`${p.accessPrivileges==='limited'?'선택한 사진만 접근 허용됨. ':''}${skipped?`${skipped}장은 정보를 읽지 못해 제외함. `:''}즐겨찾기와 Live Photo, 보호 상태를 확인하지 못한 사진은 삭제에서 보호함.`};
}
export async function pickPhotos() {
  await permission();
  const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:100,quality:1,exif:false});
  if(result.canceled) return [];
  const photos:Photo[]=[];
  for(const [i,a] of result.assets.entries()) {
    if(a.assetId) {
      try {const info=await Library.getAssetInfoAsync(a.assetId,{shouldDownloadFromNetwork:false});photos.push(await fromAsset(info,i));continue;}catch{}
    }
    photos.push({id:`import-${Date.now()}-${i}`,uri:a.uri,filename:a.fileName||`image-${i+1}.jpg`,width:a.width,height:a.height,bytes:a.fileSize,source:'import',protected:true});
  }
  return photos;
}
export async function demoUri(module:number) {
  const a=Asset.fromModule(module);await a.downloadAsync();return a.localUri||a.uri;
}
export async function preparePhoto(photo:Photo) {
  let uri=photo.uri;let favorite=photo.favorite;let protectedPhoto=photo.protected;
  if(photo.assetId) {
    const info=await Library.getAssetInfoAsync(photo.assetId,{shouldDownloadFromNetwork:true});
    uri=info.localUri||info.uri;favorite=info.isFavorite;
    protectedPhoto=protectedPhoto||favorite||info.isFavorite===undefined||info.mediaSubtypes?.includes('livePhoto');
  }
  const full=new File(uri);const bytes=full.exists?full.size:photo.bytes;
  const digest=full.exists?full.md5:undefined;
  const tinyContext=ImageManipulator.manipulate(uri);tinyContext.resize({width:9,height:8});
  const tinyImage=await tinyContext.renderAsync();const tiny=await tinyImage.saveAsync({format:SaveFormat.JPEG,compress:1,base64:true});
  const rgba=decode(toByteArray(tiny.base64!),{useTArray:true});
  const context=ImageManipulator.manipulate(uri);context.resize({width:Math.min(photo.width,768)});
  const image=await context.renderAsync();const thumb=await image.saveAsync({format:SaveFormat.JPEG,compress:.65,base64:true});
  return {photo:{...photo,uri,bytes,digest:digest||undefined,favorite,protected:!!protectedPhoto,...pixelFingerprint(rgba.data)},image:`data:image/jpeg;base64,${thumb.base64}`};
}
export async function deletePhotos(photos:Photo[]) {
  const ids=nativeDeletionIds(photos);
  // Re-fetch immediately before deleting; favorites may have changed since analysis.
  for(const id of ids) {
    const latest=await Library.getAssetInfoAsync(id,{shouldDownloadFromNetwork:false});
    if(latest.mediaType!=='photo'||latest.isFavorite!==false||latest.mediaSubtypes?.includes('livePhoto')) throw new Error('보호 상태가 바뀐 사진이 있어 중단함. 보관함을 다시 불러와 주세요.');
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

export async function loadPolicy():Promise<unknown>{const file=new File(Paths.document,'pickwise-policy-v2.json');return file.exists?JSON.parse(await file.text()):null;}
export async function savePolicy(content:string){await new File(Paths.document,'pickwise-policy-v2.json').write(content);}
