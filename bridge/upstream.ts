import {Photo,normalizePolicy,completeAnalyses,keepFirst} from '../src/lib/core';
import {analysisRequest,parseResponse} from '../src/lib/llm';
import {Fetch,PublicError,RESOURCE} from './oauth';
export type Model={slug:string;display_name:string};
// Never include response bodies or credentials verbatim in public errors.
function diagnosticText(value:unknown,max=180){
 return (typeof value==='string'?value:'').replace(/Bearer\s+\S+|\b(?:sk-|eyJ)[A-Za-z0-9_.-]+/gi,'[인증 정보 생략]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[이메일 생략]').replace(/(?:https?|file|ph):\/\/[^\s)]+/gi,'[주소 생략]').replace(/[\x00-\x1f<>]/g,' ').slice(0,max);
}
function bodyShape(body:unknown){if(!body||typeof body!=='object')return typeof body;return Array.isArray(body)?'array':Object.keys(body).slice(0,8).map(k=>k.replace(/[^A-Za-z0-9_.-]/g,'').slice(0,30)).join(',')||'empty_object';}
function responseMeta(response:Response,shape:string){return `HTTP ${response.status}; ${diagnosticText(response.headers.get('content-type')||'content-type 없음',70)}; ${shape}${response.headers.get('x-request-id')?'; 요청 '+diagnosticText(response.headers.get('x-request-id'),80):''}`;}
export function upstreamError(status:number,body:unknown,requestId:string|null,meta?:string){
 const b=body as {error?:{code?:string;param?:string;message?:string}|string;code?:string;detail?:string;message?:string};
 const obj=b?.error&&typeof b.error==='object'?b.error:undefined;
 const code=diagnosticText(obj?.code||b?.code,100),param=diagnosticText(obj?.param,100);
 const reasons:Record<string,string>={subscription_sharing_usage_limit_exceeded:'ChatGPT 포함 사용량 또는 앱 한도에 도달했음. 새 요청을 중단하고 ChatGPT 사용량 설정을 확인해 주세요.',subscription_sharing_usage_unavailable:'ChatGPT 사용량을 확인할 수 없음. 잠시 후 사용량 상태를 확인해 주세요.',subscription_sharing_user_not_eligible:'현재 계정·워크스페이스에서 요금제 연결을 사용할 수 없음.',subscription_sharing_unsupported_capability:'선택한 모델·요청 형식을 이 연결에서 지원하지 않음. 아래 param을 확인해야 함.',subscription_sharing_route_not_supported:'ChatGPT 요금제 요청 경로를 사용할 수 없음. 연결 설정과 서비스 지원 상태를 확인해야 함.'};
 const reason=reasons[code]||(status===401?'ChatGPT 권한·로그인 상태를 확인해야 함.':status===403?'ChatGPT 계정·지역·정책상 접근이 허용되지 않았음.':status===429?'요청 한도에 도달했음.':status===503?'ChatGPT 요금제 경로가 일시적으로 사용 불가능하거나 활성화되지 않았음.':'OpenAI 요청이 완료되지 않았음.');
 const detail=diagnosticText(b?.detail||obj?.message||b?.message||(typeof b?.error==='string'?b.error:''));
 return new PublicError(`[${meta||`HTTP ${status}; JSON ${bodyShape(body)}${requestId?'; 요청 '+diagnosticText(requestId,80):''}`}${code?'; '+code:''}${param?'; param='+param:''}] ${reason}${detail?' 원인: '+detail:''} 유료 API로 전환하지 않았음.`,status,code||'upstream_error');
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
 // Inspect bounded body content too: an intermediary may omit/mislabel SSE headers,
 // or return a complete Responses JSON/error object despite stream:true.
 if(!response.body)throw new PublicError(`[${responseMeta(response,'empty')}] AI 응답 본문이 없음.`,502,'empty_upstream_response');
 const reader=response.body.getReader(),decoder=new TextDecoder();let text='',size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw new PublicError('AI 응답이 너무 커서 중단했음.',502,'upstream_response_too_large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 text=text.replace(/^\uFEFF/,'').trimStart();
 let json:unknown;try{json=JSON.parse(text);}catch{}
 if(json!==undefined){
  const v=json as {error?:unknown;detail?:unknown;status?:string;object?:string;type?:string;response?:unknown};
  if(!response.ok||v?.error||v?.detail)throw upstreamError(response.ok?502:response.status,json,response.headers.get('x-request-id'),responseMeta(response,'JSON '+bodyShape(json)));
  if(v?.object==='response'&&v.status==='completed')return json;
  if(v?.type==='response.completed'&&v.response&&typeof v.response==='object'&&![ 'failed','incomplete','in_progress','queued'].includes((v.response as {status?:string}).status||''))return v.response;
  throw new PublicError(`[${responseMeta(response,'JSON '+bodyShape(json))}] 완료된 Responses 결과가 아님. 사진 후보·기준을 적용하지 않았음.`,502,'upstream_json_not_completed');
 }
 const isSse=/^(?:data:|event:|:)/.test(text);
 if(!response.ok)throw new PublicError(`[${responseMeta(response,/^<!doctype|^<html/i.test(text)?'HTML':'non-JSON')}] OpenAI 연결이 거부되었음. 응답 원문은 공개하지 않음.`,response.status,'upstream_http_error');
 if(!isSse)throw new PublicError(`[${responseMeta(response,!text.trim()?'empty':/^<!doctype|^<html/i.test(text)?'HTML':'unknown body')}] AI 응답이 SSE 또는 완료된 Responses JSON이 아님. PC의 사진 없는 연결 시험 결과를 확인해 주세요.`,502,'unexpected_upstream_response');
 let completed:unknown;
 for(const frame of text.replace(/\r\n|\r/g,'\n').split('\n\n')){
  const data=frame.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(!data||data==='[DONE]')continue;
  let e;try{e=JSON.parse(data);}catch{throw new PublicError(`[${responseMeta(response,'malformed SSE')}] AI 이벤트 JSON이 잘못됨.`,502,'invalid_upstream_sse');}
  if(e.type==='response.failed'||e.type==='response.incomplete'||e.type==='error'){
   const body=e.response||{error:e.error||e};const code=body.error?.code||e.code;throw upstreamError(code==='subscription_sharing_usage_limit_exceeded'?429:502,body,response.headers.get('x-request-id'),responseMeta(response,e.type));
  }
  if(e.type==='response.completed'){
   if(!e.response||typeof e.response!=='object'||['failed','incomplete','in_progress','queued'].includes(e.response.status))throw new PublicError('AI 완료 이벤트가 불완전함.',502,'invalid_upstream_completion');
   completed=e.response;
  }
 }
 if(!completed)throw new PublicError(`[${responseMeta(response,'SSE without completion')}] AI 응답 완료를 확인하지 못해 후보·기준을 적용하지 않았음.`,502,'upstream_stream_incomplete');return completed;
}
export async function probeWithPlan(model:string,accessToken:string,models:Model[],signal:AbortSignal,fetcher:Fetch=fetch){
 if(!models.some(m=>m.slug===model))throw new PublicError('이 계정에 없는 시험 모델임.');
 const response=await fetcher(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json',Accept:'text/event-stream'},body:JSON.stringify({model,input:[{role:'user',content:'Reply with exactly PICKWISE_OK. Do not add anything else.'}],store:false,stream:true}),redirect:'error',signal});
 const completed=await completedResponse(response) as {output_text?:string;output?:{content?:{type?:string;text?:string}[]}[]};
 const value=completed.output_text||completed.output?.flatMap(o=>o.content??[]).filter(c=>c.type==='output_text').map(c=>c.text??'').join('')||'';
 if(value.trim()!=='PICKWISE_OK')throw new PublicError('AI 요청은 완료됐으나 연결 시험 문구가 일치하지 않았음. 사진 분석 성공을 확인한 것은 아님.',502,'probe_output_mismatch');
 return {ok:true,model,message:'사진 없는 AI 연결 시험 성공: PICKWISE_OK. 같은 모델로 기준 상담을 먼저 시험한 뒤 사진 1~4장으로 확인해 주세요.'};
}
export async function analyzeWithPlan(raw:unknown,accessToken:string,models:Model[],signal:AbortSignal,fetcher:Fetch=fetch){
 const {photos,images,policy,model}=validatedBatch(raw);
 if(!models.some(m=>m.slug===model))throw new PublicError('이 계정에 없는 모델임. 연결 상태와 모델 목록을 새로 확인해 주세요.');
 const aliases=photos.map((p,i)=>({...p,id:`P${String(i+1).padStart(3,'0')}`})),aliasImages=Object.fromEntries(aliases.map((p,i)=>[p.id,images[photos[i].id]]));
 const response=await fetcher(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json',Accept:'text/event-stream'},body:JSON.stringify(analysisRequest(aliases,aliasImages,policy,model)),redirect:'error',signal});
 const completed=await completedResponse(response);
 try{const result=parseResponse(completed),items=completeAnalyses(result,aliases.map(p=>p.id),keepFirst(policy));return {items:items.map(a=>({...a,id:photos[aliases.findIndex(p=>p.id===a.id)].id}))};}catch(e){throw new PublicError(e instanceof Error?e.message:'AI 응답 적용 실패',502,'invalid_ai_response');}
}
