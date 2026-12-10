import {Photo,normalizePolicy,completeAnalyses} from '../src/lib/core';
import {analysisRequest,parseResponse} from '../src/lib/llm';
import {Fetch,PublicError,RESOURCE} from './oauth';
export type Model={slug:string;display_name:string};
export function upstreamError(status:number,body:unknown,requestId:string|null){
 const b=body as {error?:{code?:string;param?:string};code?:string};
 const code=b?.error?.code||b?.code||'';
 const reasons:Record<string,string>={subscription_sharing_usage_limit_exceeded:'ChatGPT 포함 사용량 또는 앱 사용 한도에 도달했음. 분석을 중단했으며 유료 API로 전환하지 않았음. ChatGPT 사용량 설정을 확인해 주세요.',subscription_sharing_usage_unavailable:'ChatGPT 사용량을 확인할 수 없어 중단했음. 잠시 후 다시 시도해 주세요.',subscription_sharing_user_not_eligible:'현재 계정·워크스페이스에서 요금제 연결을 사용할 수 없음.',subscription_sharing_unsupported_capability:'이 모델에서 요청한 사진 분석 형식을 지원하지 않음. 다른 모델을 선택해 주세요.'};
 const message=reasons[code]||(status===401?'ChatGPT 연결이 만료되었거나 권한이 없음. PC에서 다시 로그인해 주세요.':status===403?'ChatGPT 요금제 사용 권한·지역·계정 조건을 확인해 주세요.':status===429?'ChatGPT 사용 한도에 도달했음. 분석을 중단했으며 유료 API로 전환하지 않았음.':'OpenAI 요청이 완료되지 않았음. 잠시 후 다시 시도해 주세요.');
 return new PublicError(message+` [HTTP ${status}${code?', '+code:''}${requestId?', 요청 '+requestId.slice(0,100):''}]`,status,code);
}
export async function listModels(accessToken:string,fetcher:Fetch=fetch):Promise<Model[]>{
 const response=await fetcher(RESOURCE+'/models',{headers:{Authorization:'Bearer '+accessToken},redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await response.json();if(!response.ok)throw upstreamError(response.status,data,response.headers.get('x-request-id'));
 const models=Array.isArray(data.models)?data.models.filter((m:Record<string,unknown>)=>m.visibility==='list'&&typeof m.slug==='string'&&typeof m.display_name==='string').map((m:Model)=>({slug:m.slug,display_name:m.display_name})):[];
 if(!models.length)throw new PublicError('이 ChatGPT 계정에서 사용할 수 있는 모델이 없음.',403);return models;
}
export function validatedBatch(raw:unknown){
 const v=raw as {photos?:Record<string,unknown>[];policy?:unknown;model?:string};
 if(!v||!Array.isArray(v.photos)||v.photos.length<1||v.photos.length>4||typeof v.model!=='string'||!v.model||v.model.length>100||!v.policy||typeof v.policy!=='object'||![2,3].includes((v.policy as {schemaVersion?:number}).schemaVersion||0))throw new PublicError('사진 분석 요청 형식이 잘못됨.');
 const ids=new Set<string>(),images:Record<string,string>={};
 const photos:Photo[]=v.photos.map(p=>{
  if(!p||typeof p.id!=='string'||!p.id||p.id.length>200||ids.has(p.id)||typeof p.width!=='number'||!Number.isFinite(p.width)||p.width<=0||p.width>50000||typeof p.height!=='number'||!Number.isFinite(p.height)||p.height<=0||p.height>50000||typeof p.image!=='string'||p.image.length>2800000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p.image)||(p.createdAt!==undefined&&(typeof p.createdAt!=='number'||!Number.isFinite(p.createdAt)||p.createdAt<=0||p.createdAt>8640000000000000)))throw new PublicError('사진 ID·축소본 형식을 확인하지 못했음.');
  ids.add(p.id);images[p.id]=p.image;return {id:p.id,uri:'',filename:'',width:p.width,height:p.height,createdAt:p.createdAt as number|undefined,source:'import'};
 });
 return {photos,images,policy:normalizePolicy(v.policy),model:v.model};
}
export async function completedResponse(response:Response){
 if(!response.headers.get('content-type')?.startsWith('text/event-stream'))throw new PublicError('AI 스트림 형식이 올바르지 않음.',502);
 if(!response.body)throw new PublicError('AI 응답 스트림이 없음.',502);
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',size=0,completed:unknown;
 const consume=(frame:string)=>{
  const text=frame.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(!text||text==='[DONE]')return;
  let e;try{e=JSON.parse(text);}catch{throw new PublicError('AI 응답 스트림 형식을 확인하지 못했음.',502);}
  if(e.type==='response.failed'||e.type==='response.incomplete'||e.type==='error')throw upstreamError(e.type==='response.incomplete'?502:e.response?.error?.code==='subscription_sharing_usage_limit_exceeded'?429:502,e.response||e,response.headers.get('x-request-id'));
  if(e.type==='response.completed')completed=e.response;
 };
 try{
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw new PublicError('AI 응답이 너무 커서 중단했음.',502);buffer=(buffer+decoder.decode(value,{stream:true})).replace(/\r\n/g,'\n');let i;while((i=buffer.indexOf('\n\n'))>=0){consume(buffer.slice(0,i));buffer=buffer.slice(i+2);}}
  buffer+=decoder.decode();if(buffer.trim())consume(buffer.replace(/\r\n/g,'\n'));
 }catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 if(!completed)throw new PublicError('AI 응답 완료를 확인하지 못해 후보를 적용하지 않았음.',502);return completed;
}
export async function analyzeWithPlan(raw:unknown,accessToken:string,models:Model[],signal:AbortSignal,fetcher:Fetch=fetch){
 const {photos,images,policy,model}=validatedBatch(raw);
 if(!models.some(m=>m.slug===model))throw new PublicError('이 계정에 없는 모델임. 연결 상태와 모델 목록을 새로 확인해 주세요.');
 const aliases=photos.map((p,i)=>({...p,id:`P${String(i+1).padStart(3,'0')}`})),aliasImages=Object.fromEntries(aliases.map((p,i)=>[p.id,images[photos[i].id]]));
 const response=await fetcher(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(analysisRequest(aliases,aliasImages,policy,model)),redirect:'error',signal});
 if(!response.ok){const body=await response.json().catch(()=>({}));throw upstreamError(response.status,body,response.headers.get('x-request-id'));}
 const completed=await completedResponse(response);
 try{const result=parseResponse(completed),items=completeAnalyses(result,aliases.map(p=>p.id));return {items:items.map(a=>({...a,id:photos[aliases.findIndex(p=>p.id===a.id)].id}))};}catch(e){throw new PublicError(e instanceof Error?e.message:'AI 응답 적용 실패',502,'invalid_ai_response');}
}
