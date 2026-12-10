import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {Platform} from 'react-native';
import {Photo,Policy,Decision,Group,Choice,clonePolicy,normalizePolicy,canAnalyzePolicy,requiresAi,wantsDuplicates,demoAnalysis,isProtected,groupPhotos,guardedDecision,resolveGroup,suggestedKeptIds,deletionCandidates,manualDecision,localDateLabel} from '../lib/core';
import {LlmConfig,DEFAULT_CONFIG,analyzeBatch,bridgeRequest,bridgeUrl,BridgeStatus,ChatGptModel} from '../lib/llm';
import {demoPhotos,DEMO_ANALYSES} from '../lib/demo';
import * as Media from '../lib/media';
import {KeepMemoryStore} from '../lib/keepMemory';
import {PageSelectionOptions} from '../lib/photoPages';
import {safeError} from '../lib/preparation';
import {AnalysisRun,decisionCounts,diagnosticReport} from '../lib/diagnostics';
import {CoachMessage,CoachDraft,materializeDraft,validateCoachResult,policySnapshot,canApplyProposal,policyDiff} from '../lib/coach';

function useGalleryState(){
 const [keepStore]=useState(()=>new KeepMemoryStore(Media.loadKeepMemory,Media.saveKeepMemory));
 const [keepMemory,setKeepMemory]=useState(()=>keepStore.snapshot());
 const [photos,setPhotos]=useState<Photo[]>([]),[decisions,setDecisions]=useState<Record<string,Decision>>({});
 const [groups,setGroups]=useState<Group[]>([]),[resolvedGroups,setResolvedGroups]=useState<string[]>([]);
 const [policy,setPolicyState]=useState<Policy>(()=>clonePolicy()),[policyReady,setPolicyReady]=useState(false),[config,setConfig]=useState<LlmConfig>({...DEFAULT_CONFIG});
 const [selectionSummary,setSelectionSummary]=useState('');
 const [sourceSelection,setSourceSelection]=useState(()=>{const end=new Date(),start=new Date();start.setDate(start.getDate()-89);return {mode:'recent' as 'recent'|'range',limit:30,start:localDateLabel(start),end:localDateLabel(end)};});
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [connection,setConnection]=useState<BridgeStatus>(),[models,setModels]=useState<ChatGptModel[]>([]);
 const [apiCalls,setApiCalls]=useState(0),[lastRun,setLastRun]=useState<string>(),[deletedCount,setDeletedCount]=useState(0);
 const [runMode,setRunMode]=useState<'DEMO_FIXTURES_NOT_LLM'|'DEMO_LIVE_AI'|'LOCAL_DUPLICATES'|'LIVE'>('LIVE');
 const [diagnostics,setDiagnostics]=useState<AnalysisRun>();
 const [coachMessages,setCoachMessages]=useState<CoachMessage[]>([]),[coachQuestions,setCoachQuestions]=useState<string[]>([]),[coachBusy,setCoachBusy]=useState(false),[coachError,setCoachError]=useState('');
 const [coachProposal,setCoachProposal]=useState<{policy:Policy;raw:CoachDraft;base:string;changes:string[]}>();
 const coachAbort=useRef<AbortController|null>(null);
 const abort=useRef<AbortController|null>(null),currentRun=useRef(0),policyWrites=useRef(Promise.resolve());
 useEffect(()=>{
  let active=true;
  Media.loadConnection().then(text=>{if(!active||!text)return;const v=JSON.parse(text);if(typeof v.bridgeUrl==='string'&&typeof v.bridgeToken==='string'&&typeof v.model==='string'){const detected=DEFAULT_CONFIG.bridgeUrl;setConfig({bridgeUrl:detected||bridgeUrl(v.bridgeUrl),bridgeToken:detected&&detected!==v.bridgeUrl?'':v.bridgeToken,model:v.model});}}).catch(()=>{});
  Media.loadPolicy().then(raw=>{if(active){setPolicyState(normalizePolicy(raw));if((raw as {schemaVersion?:number})?.schemaVersion===2)setNotice('1.4 정리 우선 모드로 전환했음. 기본 최근 사진·문서·인물 보호는 껐으며 사용자 추가 기준은 유지함. 필요하면 보호를 다시 켤 수 있음.');}}).catch(()=>{if(active)setNotice('저장한 기준을 읽지 못해 기본값을 사용함.');}).finally(()=>{if(active)setPolicyReady(true);});
  return()=>{active=false;abort.current?.abort();coachAbort.current?.abort();};
 },[]);
 useEffect(()=>{if(policyReady){const content=JSON.stringify(policy);policyWrites.current=policyWrites.current.then(()=>Media.savePolicy(content)).catch(()=>setError('기준을 기기에 저장하지 못했음. 저장 공간·브라우저 설정을 확인해 주세요.'));}},[policy,policyReady]);
 useEffect(()=>{const unsubscribe=keepStore.subscribe(setKeepMemory);void keepStore.load();return unsubscribe;},[keepStore]);
 useEffect(()=>{if(keepMemory.ready)keepStore.remember(photos,decisions);},[photos,decisions,keepMemory.ready,keepStore]);
 const isDemo=runMode.startsWith('DEMO_');
 function setPolicy(update:React.SetStateAction<Policy>){
  if(busy)return;
  setPolicyState(p=>normalizePolicy(typeof update==='function'?update(p):update));
  setDecisions({});setGroups([]);setResolvedGroups([]);setLastRun(undefined);setApiCalls(0);setDiagnostics(undefined);setError('');
  if(photos.length)setNotice('기준을 변경했음. 새 기준으로 다시 분석해 주세요. 사진은 변경되지 않았음.');
 }
 function reset(next:Photo[],note='',summary=''){
  setSelectionSummary(summary);
  currentRun.current++;abort.current?.abort();setRunMode(next.length>0&&next.every(p=>p.source==='demo')?'DEMO_FIXTURES_NOT_LLM':'LIVE');setPhotos(next);setDecisions({});setGroups([]);setResolvedGroups([]);setLastRun(undefined);setApiCalls(0);setDiagnostics(undefined);setError('');setNotice(note);setDeletedCount(0);
 }
 async function loadDemo(){setBusy(true);try{reset(await demoPhotos(),'합성 예제 8장 · 기본 유형의 고정 분류로 화면을 체험함. 실제 AI·원본 삭제 없음.','합성 예제 8장');}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function loadLibrary(count:number,range?:{start:string;end:string}){
  if(busy)return false;const controller=new AbortController();abort.current=controller;setBusy(true);setError('');setProgress('보관 기록을 확인하는 중');
  try{
   const memory=await keepStore.checkpoint(photos,decisions);
   if(controller.signal.aborted)throw new Error('사진 불러오기를 중단했음.');
   const options:PageSelectionOptions={excludeAssetIds:memory.skipKept?new Set(memory.assetIds):undefined,signal:controller.signal,onProgress:(scanned,selected)=>setProgress(`사진 목록 ${scanned}장 확인 · 새 사진 ${selected}/${count}장`)};
   const r=range?await Media.photosInRange(range.start,range.end,count,options):await Media.recentPhotos(count,options);
   if(controller.signal.aborted)throw new Error('사진 불러오기를 중단했음.');
   reset(r.photos,r.note,range?`${range.start} ~ ${range.end} · 최대 ${count}장${memory.skipKept?' · 이전 보관 제외':''}`:`최근 ${count}장${memory.skipKept?' · 이전 보관 제외':''}`);return true;
  }catch(e){setError(message(e));return false;}finally{setBusy(false);setProgress('');}
 }
 async function loadRecent(count:number){return loadLibrary(count);}
 async function loadRange(start:string,end:string,count:number){return loadLibrary(count,{start,end});}
 async function setSkipKept(value:boolean){if(busy)return;try{await keepStore.setSkip(value);setNotice(value?'이전 보관 사진을 다음 자동 불러오기에서 제외함.':'이전 보관 사진도 자동 불러오기에 포함함. 기록은 유지됨.');}catch(e){setError(message(e));}}
 async function clearKeepMemory(){if(busy||coachBusy)return;setBusy(true);setDecisions({});setGroups([]);setResolvedGroups([]);setLastRun(undefined);setDiagnostics(undefined);try{await keepStore.clear();setNotice('보관 제외 기록과 현재 분류를 초기화했음. 사진 원본·정리 기준은 유지되며 다음 불러오기에서 다시 검토할 수 있음.');}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function pick(){if(busy||coachBusy)return;setBusy(true);setError('');try{await keepStore.checkpoint(photos,decisions);const r=await Media.pickPhotos();if(r.length)reset(r,Platform.OS==='web'?'웹 체험 · 파일만 분석하며 iPhone 원본 삭제는 지원하지 않음.':'Live Photo도 포함함. 즐겨찾기는 자동 보관하지만 결과에서 직접 바꿀 수 있음.','직접 선택한 사진');}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function analyze(forceAi=false){
  if(!photos.length||busy||coachBusy||!policyReady)return false;
  if(!canAnalyzePolicy(policy)){setError('삭제 기준을 하나 이상 켜 주세요.');return false;}
  const snapshot=clonePolicy(policy),useAi=requiresAi(snapshot)||forceAi;
  if((!isDemo||forceAi)&&useAi&&(!config.bridgeToken||!config.model)){setError('사진 내용·보호 기준을 AI로 판단하려면 설정에서 PC의 ChatGPT 연결을 확인해야 함. 중복만 로컬 비교하려면 내용 삭제 기준과 AI 보호 기준을 모두 꺼 주세요.');return false;}
  const token=++currentRun.current;abort.current=new AbortController();setBusy(true);setError('');setProgress('사진을 준비하는 중');setDecisions({});setGroups([]);setResolvedGroups([]);setLastRun(undefined);setApiCalls(0);
  setRunMode(isDemo?(forceAi?'DEMO_LIVE_AI':'DEMO_FIXTURES_NOT_LLM'):useAi?'LIVE':'LOCAL_DUPLICATES');
  const input=photos.slice(0,100),prepared:Photo[]=[],images:Record<string,string>={};
  const run:AnalysisRun={reviewMode:snapshot.reviewMode,mode:isDemo?(forceAi?'DEMO_LIVE_AI':'DEMO_FIXTURES_NOT_LLM'):useAi?'LIVE':'LOCAL_DUPLICATES',status:'running',selected:input.length,prepared:0,preparationFailed:0,optionalWarnings:0,skippedProtected:0,requestsAttempted:0,requestsCompleted:0,photosSent:0,resultsReceived:0,startedAt:new Date().toISOString()};
  const updateRun=()=>{if(token===currentRun.current)setDiagnostics({...run});};updateRun();
  let values:Record<string,Decision>=Object.fromEntries(input.map(p=>[p.id,guardedDecision(p,undefined,snapshot)]));
  try{
   for(const [i,p] of input.entries()){
    if(abort.current.signal.aborted)throw new Error('분석을 중단했음.');
    setProgress(`사진 준비 ${i+1} / ${input.length}`);
    try{const r=await Media.preparePhoto(p);prepared.push(r.photo);images[p.id]=r.image;run.prepared++;run.optionalWarnings+=(r.photo.preparationWarnings?.length||0);}catch(e){prepared.push({...p,analysisError:safeError(e)});run.preparationFailed++;}updateRun();
   }
   if(token!==currentRun.current)return;
   setPhotos(prepared);values=Object.fromEntries(prepared.map(p=>[p.id,guardedDecision(p,undefined,snapshot)]));
   if(isDemo&&!forceAi){values=Object.fromEntries(prepared.map(p=>[p.id,guardedDecision(p,demoAnalysis(p,DEMO_ANALYSES.find(a=>a.id===p.id),snapshot),snapshot)]));}
   else if(useAi){
    const readable=prepared.filter(p=>images[p.id]&&!p.favorite&&!p.protected);
    run.skippedProtected=prepared.filter(p=>p.favorite||p.protected).length;updateRun();
    if(!readable.length&&run.preparationFailed>0&&run.skippedProtected<input.length){run.errorCode='image_preparation_failed';throw new Error('AI에 보낼 사진 축소본이 0장임. 분석이 실행되지 않았음. 검토함의 사진 준비 실패 이유를 확인해 주세요.');}
    for(let i=0;i<readable.length;i+=4){
     if(abort.current.signal.aborted)throw new Error('분석을 중단했음.');
     setProgress(`AI 분석 ${Math.min(i+4,readable.length)} / ${readable.length}`);setApiCalls(n=>n+1);
     const batch=readable.slice(i,i+4);run.requestsAttempted++;run.photosSent+=batch.length;updateRun();
     let results;try{results=await analyzeBatch(batch,images,snapshot,config,abort.current.signal);}catch(e){
      const code=(e as {code?:string})?.code;if(code==='invalid_ai_response')for(const p of batch)values[p.id]={...values[p.id],choice:'review',reviewCause:'invalid_ai_response',reason:'AI 응답이 누락되거나 ID·형식이 맞지 않아 이 묶음을 적용하지 않았음.'};throw e;
     }
     run.requestsCompleted++;run.resultsReceived+=results.length;updateRun();
     for(const p of batch)values[p.id]=guardedDecision(p,results.find(a=>a.id===p.id),snapshot);
     if(token===currentRun.current)setDecisions({...values});
    }
   }
   const found=wantsDuplicates(snapshot)?groupPhotos(prepared.filter(p=>p.dhash||p.digest)):[];
   for(const group of found){
    if(snapshot.cleanupLevel==='cleanup')values={...values,...resolveGroup(group,suggestedKeptIds(group,prepared,values),prepared,values)};
    else for(const id of group.photoIds){const p=prepared.find(p=>p.id===id)!;if(!isProtected(p,values[id]))values[id]={choice:'review',reason:'유사 그룹의 추천을 적용하거나 남길 사진을 선택해 주세요.',category:values[id]?.category??'other',reviewCause:'duplicate_selection'};}
   }
   run.status=run.preparationFailed?'partial':'completed';if(run.preparationFailed){run.errorCode='image_preparation_failed';run.error=`${run.preparationFailed}장의 사진 준비가 실패했음. 이 사진들은 AI가 판단한 결과가 아님.`;}updateRun();
   if(token===currentRun.current){setGroups(found);setResolvedGroups(snapshot.cleanupLevel==='cleanup'?found.map(g=>g.id):[]);setDecisions({...values});setLastRun(new Date().toISOString());setNotice(isDemo&&forceAi?'합성 예제 사진을 실제 AI로 분석했음. 후보는 자동으로 골랐으며, 데모 삭제는 목록만 변경함.':isDemo?'예제 결과임. 기본 기준의 켜기·끄기와 기간은 적용되지만, 추가·수정한 문장을 AI가 해석하는 모드는 아님.':useAi?'AI가 기준에 맞는 정리 후보를 자동으로 골랐음. 다시 한 장씩 고를 필요 없이 후보 목록을 확인하고 한 번에 삭제를 요청할 수 있음.':'기기 내 중복 비교 완료 · API 호출 없음. 유사 그룹 추천을 적용하고 후보 목록을 확인해 주세요.');return true;}
  }catch(e){run.status=abort.current?.signal.aborted?'stopped':run.resultsReceived?'partial':'failed';run.errorCode=run.errorCode||(e as {code?:string})?.code||(run.status==='stopped'?'cancelled':'analysis_failed');run.error=safeError(e);updateRun();if(token===currentRun.current){setDecisions({...values});setError(safeError(e));setNotice('분석을 완료하지 못했음. 검토함의 진단에서 준비·수신 수를 확인해 주세요. 미분석 항목을 AI 보류로 세지 않음.');}return false;}
  finally{if(token===currentRun.current){setBusy(false);setProgress('');}Object.keys(images).forEach(k=>delete images[k]);}
 }
 function stop(){abort.current?.abort();setProgress('중단 요청 중');}
 function decide(id:string,choice:Choice){bulkDecide([id],choice);}
 function bulkDecide(ids:string[],choice:Choice){
  if(busy)return;let changed=0,blocked=0;const next={...decisions};
  for(const id of ids){const p=photos.find(p=>p.id===id);if(!p)continue;try{next[id]=manualDecision(p,choice,next[id]);changed++;}catch{blocked++;}}
  setDecisions(next);setError('');setNotice(`${changed}장을 ${choice==='remove'?'삭제 후보':choice==='keep'?'보관':'확인 필요'}로 직접 변경했음.${blocked?` 원본 ID 등을 확인할 수 없는 ${blocked}장은 제외함.`:''} 원본은 마지막 삭제 요청 전까지 변경되지 않음.`);
 }
 function protect(id:string){if(busy)return;const p=photos.find(p=>p.id===id);if(!p)return;setPhotos(ps=>ps.map(p=>p.id===id?{...p,protected:!p.protected}:p));setDecisions(d=>({...d,[id]:{...manualDecision(p,'keep',d[id]),reason:p.protected?'개별 보호를 해제했음. 결과에서 직접 후보로 바꿀 수 있음.':'사용자가 개별 보호함'}}));}
 function resolve(group:Group,keepIds:string[]){try{const resolved=resolveGroup(group,keepIds,photos,decisions,true);setDecisions(d=>({...d,...resolved}));setResolvedGroups(gs=>[...new Set([...gs,group.id])]);}catch(e){setError(message(e));}}
 function recommendGroups(){
  try{const pending=groups.filter(g=>!resolvedGroups.includes(g.id));let next={...decisions};for(const group of pending)next={...next,...resolveGroup(group,suggestedKeptIds(group,photos,next),photos,next)};setDecisions(next);setResolvedGroups(gs=>[...new Set([...gs,...pending.map(g=>g.id)])]);setNotice('미선택 그룹에 추천을 적용했음. 최고 해상도 사진·보호 사진·직접 보관한 사진을 남겼으며, 원본 삭제는 아직 요청하지 않았음.');}catch(e){setError(message(e));}
 }
 async function commitDeletion(){
  const targets=deletionCandidates(photos,decisions);if(!targets.length)return;setBusy(true);setError('');
  try{
   if(!isDemo&&Platform.OS==='web')throw new Error('웹에서는 원본을 삭제할 수 없음. iPhone Expo Go에서 실행해 주세요.');
   if(!isDemo)await keepStore.checkpoint(photos,decisions);
   const ok=isDemo?true:await Media.deletePhotos(targets,decisions);if(!ok){setNotice('iOS에서 삭제가 취소되었음.');return;}
   const ids=new Set(targets.map(p=>p.id));setPhotos(ps=>ps.filter(p=>!ids.has(p.id)));setDeletedCount(n=>n+targets.length);setGroups(gs=>gs.map(g=>({...g,photoIds:g.photoIds.filter(id=>!ids.has(id))})).filter(g=>g.photoIds.length>1));
   setNotice(isDemo?`데모 목록에서 ${targets.length}장을 제거했음. 실제 사진은 삭제되지 않았음.`:`${targets.length}장의 삭제 요청을 처리했음. 사진 앱의 최근 삭제된 항목에서 확인해 주세요. 즉시 확보된 용량을 측정한 값은 아님.`);
  }catch(e){setError(message(e));}finally{setBusy(false);}
 }
 async function refreshConnection(next:LlmConfig=config){
  try{
   const status=await bridgeRequest(next,'/session') as BridgeStatus;setConnection(status);
   if(!status.connected||!status.planEnabled){setModels([]);setNotice('PC 시작 페이지에서 ChatGPT 로그인과 요금제 사용 승인을 완료해 주세요.');return;}
   const result=await bridgeRequest(next,'/models');const list=result.models as ChatGptModel[];setModels(list);
   const updated={...next,model:list.some(m=>m.slug===next.model)?next.model:list.find(m=>m.slug==='gpt-5.6-luna')?.slug||list[0]?.slug||''};setConfig(updated);await Media.saveConnection(JSON.stringify(updated));
   setNotice(status.creditsConfirmed?'ChatGPT 연결을 확인했음. Plus 포함 사용량으로 분석하며 유료 API 키는 사용하지 않음.':'PC 페이지에서 추가 크레딧 사용 끄기를 확인해 주세요.');
  }catch(e){setConnection(undefined);setModels([]);setError(message(e));}
 }
 async function connectBridge(code:string,address:string){
  setError('');try{
   if(!/^\d{8}$/.test(code.trim()))throw new Error('PC에 표시된 8자리 연결 코드를 입력해 주세요.');
   const next={...DEFAULT_CONFIG,bridgeUrl:bridgeUrl(address)};const result=await bridgeRequest(next,'/pair',{code:code.trim()});
   if(typeof result.token!=='string'||!result.token)throw new Error('PC 연결 응답이 올바르지 않음.');
   next.bridgeToken=result.token;setConfig(next);await Media.saveConnection(JSON.stringify(next));await refreshConnection(next);
  }catch(e){setError(message(e));}
 }
 async function disconnectBridge(){setConfig({...DEFAULT_CONFIG,bridgeUrl:config.bridgeUrl});setConnection(undefined);setModels([]);await Media.saveConnection('');setNotice('iPhone의 PC 연결을 지웠음. ChatGPT 계정 로그아웃은 PC 페이지에서 진행해 주세요.');}
 async function selectModel(model:string){const next={...config,model};setConfig(next);await Media.saveConnection(JSON.stringify(next));}
 async function exportDiagnostics(){try{await Media.exportReport(JSON.stringify(diagnosticReport(diagnostics,photos,decisions),null,2));}catch(e){setError(message(e));}}
 async function sendCoach(text:string){
  const content=text.trim();if(!content||coachBusy||busy||!policyReady)return;
  if(content.length>1800){setCoachError('요청은 1,800자 이내로 입력해 주세요.');return;}
  if(!config.bridgeToken||!config.model){setCoachError('설정에서 PC 연결·ChatGPT 로그인·모델 선택을 먼저 완료해 주세요.');return;}
  const base=clonePolicy(policy),baseSnapshot=policySnapshot(base),messages:CoachMessage[]=[...coachMessages,{role:'user' as const,content}].slice(-12);
  const pending=coachProposal&&canApplyProposal(base,coachProposal.base)?coachProposal.raw:undefined;
  coachAbort.current=new AbortController();setCoachBusy(true);setCoachError('');setCoachQuestions([]);setCoachMessages(messages);setCoachProposal(undefined);
  try{
   const counts=decisionCounts(photos,decisions),summary={...counts,prepared:diagnostics?.prepared,preparationFailed:diagnostics?.preparationFailed,photosSent:diagnostics?.photosSent,resultsReceived:diagnostics?.resultsReceived,requestsCompleted:diagnostics?.requestsCompleted};
   const raw=await bridgeRequest(config,'/coach',{messages,policy:base,summary,model:config.model,pending},coachAbort.current.signal);
   const result=validateCoachResult(raw,base);if(coachAbort.current.signal.aborted)return;
   setCoachMessages([...messages,{role:'assistant',content:result.reply}]);setCoachQuestions(result.questions);
   if(result.proposal){const proposed=materializeDraft(result.proposal,base);setCoachProposal({policy:proposed,raw:result.proposal,base:baseSnapshot,changes:policyDiff(base,proposed)});}
  }catch(e){setCoachError(coachAbort.current?.signal.aborted?'상담을 중단했음. 기준은 변경되지 않았음.':safeError(e));}finally{setCoachBusy(false);}
 }
 function applyCoachProposal(){
  if(!coachProposal||busy||coachBusy)return false;
  if(!canApplyProposal(policy,coachProposal.base)){setCoachError('상담 이후 기준이 바뀌었음. 현재 기준으로 다시 요청해 주세요.');return false;}
  setPolicy(coachProposal.policy);setCoachProposal(undefined);setCoachQuestions([]);setNotice('AI 기준 변경안을 적용하고 기기에 저장했음. 새 기준으로 사진을 다시 분석해 주세요. 원본은 변경되지 않았음.');return true;
 }
 function resetCoach(){if(coachBusy)return;setCoachMessages([]);setCoachQuestions([]);setCoachProposal(undefined);setCoachError('');}
 async function exportResults(){try{await Media.exportReport(JSON.stringify({app:'Pickwise',version:'1.6.0',aiConnection:'CHATGPT_PLAN_VIA_LOCAL_PC',model:config.model,selectionSummary,runMode,generatedAt:new Date().toISOString(),policy,apiRequestsAttempted:apiCalls,photos:photos.map(({id,filename,bytes,createdAt,favorite,protected:p,source})=>({id,filename,bytes,createdAt,favorite,protected:p,source,decision:decisions[id]})),groups},null,2));}catch(e){setError(message(e));}}
 return {keepMemory,setSkipKept,clearKeepMemory,retryKeepMemory:()=>keepMemory.ready?keepStore.retrySave():keepStore.load(),diagnostics,exportDiagnostics,coachMessages,coachQuestions,coachBusy,coachError,coachProposal,sendCoach,applyCoachProposal,resetCoach,dismissCoachProposal:()=>setCoachProposal(undefined),stopCoach:()=>coachAbort.current?.abort(),photos,selectionSummary,sourceSelection,setSourceSelection,decisions,groups,resolvedGroups,policy,setPolicy,policyReady,config,setConfig,busy,progress,error,setError,notice,setNotice,apiCalls,lastRun,deletedCount,isDemo,runMode,loadDemo,loadRecent,loadRange,pick,analyze,stop,decide,bulkDecide,protect,resolve,recommendGroups,commitDeletion,connection,models,connectBridge,refreshConnection,disconnectBridge,selectModel,exportResults};
}
function message(e:unknown){return e instanceof Error?e.message:String(e);}
type GalleryState=ReturnType<typeof useGalleryState>;
const Context=createContext<GalleryState|null>(null);
export function GalleryProvider({children}:{children:React.ReactNode}){const value=useGalleryState();return <Context.Provider value={value}>{children}</Context.Provider>;}
export function useGallery(){const value=useContext(Context);if(!value)throw new Error('GalleryProvider missing');return value;}
