import {coachRequest,validateCoachInput,validateCoachResult} from '../src/lib/coach';
import {parseResponse} from '../src/lib/llm';
import {Fetch,PublicError,RESOURCE} from './oauth';
import {Model,completedResponse,upstreamError} from './upstream';
export async function coachWithPlan(raw:unknown,accessToken:string,models:Model[],signal:AbortSignal,fetcher:Fetch=fetch){
 let input;try{input=validateCoachInput(raw);}catch(e){throw new PublicError(e instanceof Error?e.message:'기준 상담 요청 오류');}
 const {messages,policy,summary,model,pending}=input;
 if(!models.some(m=>m.slug===model))throw new PublicError('이 계정에 없는 모델임. 설정에서 모델 목록을 새로 확인해 주세요.');
 const response=await fetcher(RESOURCE+'/responses',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(coachRequest(messages,policy,summary,model,pending)),redirect:'error',signal});
 if(!response.ok)throw upstreamError(response.status,await response.json().catch(()=>({})),response.headers.get('x-request-id'));
 try{return validateCoachResult(parseResponse(await completedResponse(response)),policy);}catch(e){if(e instanceof PublicError)throw e;throw new PublicError(e instanceof Error?e.message:'기준 상담 응답 적용 실패',502,'invalid_coach_response');}
}
