import {Decision,Photo,ReviewCause,ReviewMode} from './core';
export type AnalysisRun={reviewMode?:ReviewMode;mode:string;status:'running'|'completed'|'partial'|'failed'|'stopped';selected:number;prepared:number;preparationFailed:number;optionalWarnings:number;skippedProtected:number;requestsAttempted:number;requestsCompleted:number;photosSent:number;resultsReceived:number;errorCode?:string;error?:string;startedAt:string};
export const CAUSE_NAMES:Record<ReviewCause,string>={ai_unreadable:'AI 판독·보관 조건 판단 불가',image_unreadable:'사진 준비 실패',not_analyzed:'AI 미분석',invalid_ai_response:'AI 응답 적용 실패',no_rule_match:'삭제 기준 불일치',ai_review:'AI가 판단 보류',duplicate_selection:'유사 그룹 선택 대기',missing_date:'촬영일 미확인',source_unavailable:'원본 연결 미확인'};
export function decisionCounts(photos:Photo[],decisions:Record<string,Decision>){
 const causes:Record<string,number>={};let keep=0,remove=0,review=0;
 for(const p of photos){const d=decisions[p.id];if(d?.choice==='keep')keep++;else if(d?.choice==='remove')remove++;else review++;if(d?.reviewCause)causes[d.reviewCause]=(causes[d.reviewCause]||0)+1;}
 return {selected:photos.length,keep,remove,review,causes};
}
// Intentionally excludes errors, photo identifiers, filenames, dates, conversations and rule text.
export function diagnosticReport(run:AnalysisRun|undefined,photos:Photo[],decisions:Record<string,Decision>){
 if(!run)return {app:'Pickwise',version:'1.5.0',run:null,counts:decisionCounts(photos,decisions)};
 const {error:_error,startedAt:_startedAt,...counts}=run;
 return {app:'Pickwise',version:'1.5.0',run:counts,counts:decisionCounts(photos,decisions)};
}
