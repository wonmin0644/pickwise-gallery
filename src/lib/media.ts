// Web evaluation adapter. Browsers cannot delete iPhone Photos originals.
import * as Picker from 'expo-image-picker';
import {PageSelectionOptions} from './photoPages';
import {prepareWith} from './preparation';
import {Photo,Decision,pixelFingerprint} from './core';
export async function recentPhotos(_limit=30,_options:PageSelectionOptions={}):Promise<{photos:Photo[];note:string}> {throw new Error('아이폰 보관함 직접 접근은 Expo Go에서 가능함. 웹에서는 사진 파일을 선택해 주세요.');}
export async function photosInRange(_start:string,_end:string,_limit=100,_options:PageSelectionOptions={}):Promise<{photos:Photo[];note:string}>{throw new Error('기간별 사진 앱 검색은 iPhone Expo Go에서 가능함.');}
export async function pickPhotos():Promise<Photo[]> {
  const result=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:100,quality:1,exif:false});
  return result.canceled?[]:result.assets.map((a,i)=>({id:`import-${Date.now()}-${i}`,uri:a.uri,filename:a.fileName||`image-${i+1}.jpg`,width:a.width,height:a.height,bytes:a.fileSize,source:'import'}));
}
export async function demoUri(module:number) {const {Asset}=await import('expo-asset');return Asset.fromModule(module).uri;}
export async function preparePhoto(photo:Photo){
 let image:HTMLImageElement,blob:Blob;
 return prepareWith(photo,{
  thumbnail:async p=>{const response=await fetch(p.uri);blob=await response.blob();image=new Image();image.src=p.uri;await image.decode();const canvas=document.createElement('canvas'),scale=Math.min(1,768/image.naturalWidth);canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.65);},
  fileInfo:async()=>{const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(v=>v.toString(16).padStart(2,'0')).join('');return {bytes:blob.size,digest};},
  fingerprint:async()=>{const canvas=document.createElement('canvas');canvas.width=9;canvas.height=8;const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0,9,8);return pixelFingerprint(ctx.getImageData(0,0,9,8).data);}
 });
}
export async function deletePhotos(_photos:Photo[],_decisions:Record<string,Decision>={}):Promise<boolean> {throw new Error('웹에서는 사진 앱 원본을 삭제할 수 없음. Expo Go의 아이폰 버전에서 실행해 주세요.');}
// Web connections last for this page session only; no credentials in browser storage.
export async function saveConnection(_content:string){}
export async function loadConnection(){return '';}
export async function exportReport(content:string) {
  const blob=new Blob([content],{type:'application/json'});const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='pickwise-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function loadPolicy():Promise<unknown>{const value=localStorage.getItem('pickwise-policy-v3')||localStorage.getItem('pickwise-policy-v2');return value?JSON.parse(value):null;}
export async function savePolicy(content:string){localStorage.setItem('pickwise-policy-v3',content);}

export async function loadKeepMemory():Promise<unknown>{const value=localStorage.getItem('pickwise-kept-v1');return value?JSON.parse(value):null;}
export async function saveKeepMemory(content:string){localStorage.setItem('pickwise-kept-v1',content);}
