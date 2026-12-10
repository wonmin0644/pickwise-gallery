import {Photo} from './core';
export function safeError(error:unknown){
 const message=error instanceof Error?error.message:String(error);
 return message.replace(/(?:file|ph|https?):\/\/[^\s)]+/gi,'[주소 생략]').replace(/\b(?:sk-[A-Za-z0-9_-]+|Bearer\s+\S+)/g,'[인증 정보 생략]').slice(0,240);
}
type Prepared={photo:Photo;image:string};
export type PreparationOps={metadata?:(photo:Photo)=>Promise<Partial<Photo>>;thumbnail:(photo:Photo)=>Promise<string>;fileInfo?:(photo:Photo)=>Promise<Partial<Photo>>;fingerprint?:(photo:Photo)=>Promise<Partial<Photo>>};
export async function prepareWith(photo:Photo,ops:PreparationOps):Promise<Prepared>{
 let next={...photo};const warnings:string[]=[];
 if(ops.metadata)try{next={...next,...await ops.metadata(next)};}catch{warnings.push('metadata_unavailable');}
 let image:string;
 try{image=await ops.thumbnail(next);if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))throw new Error('축소 이미지 데이터가 비어 있거나 형식이 잘못됨.');}
 catch(e){throw new Error('사진 축소본 생성 실패: '+safeError(e));}
 if(ops.fileInfo)try{next={...next,...await ops.fileInfo(next)};}catch{warnings.push('file_info_unavailable');}
 if(ops.fingerprint)try{next={...next,...await ops.fingerprint(next)};}catch{warnings.push('fingerprint_unavailable');}
 return {photo:{...next,preparationWarnings:warnings,analysisError:undefined},image};
}
