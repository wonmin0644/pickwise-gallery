import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {Platform} from 'react-native';
import {Photo,Policy,Decision,Group,Choice,DEFAULT_POLICY,groupPhotos,guardedDecision,resolveGroup,deletionCandidates} from '../lib/core';
import {LlmConfig,DEFAULT_CONFIG,analyzeBatch} from '../lib/llm';
import {demoPhotos,DEMO_ANALYSES} from '../lib/demo';
import * as Media from '../lib/media';

function useGalleryState() {
  const [photos,setPhotos]=useState<Photo[]>([]),[decisions,setDecisions]=useState<Record<string,Decision>>({});
  const [groups,setGroups]=useState<Group[]>([]),[resolvedGroups,setResolvedGroups]=useState<string[]>([]);
  const [policy,setPolicy]=useState<Policy>({...DEFAULT_POLICY}),[config,setConfig]=useState<LlmConfig>({...DEFAULT_CONFIG});
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [apiCalls,setApiCalls]=useState(0),[lastRun,setLastRun]=useState<string>(),[deletedCount,setDeletedCount]=useState(0);
  const [runMode,setRunMode]=useState<'DEMO_FIXTURES_NOT_LLM'|'LOCAL_DUPLICATES'|'LIVE'>('LIVE');
  const abort=useRef<AbortController|null>(null);const currentRun=useRef(0);
  useEffect(()=>{Media.loadApiKey().then(apiKey=>setConfig(c=>({...c,apiKey}))).catch(()=>{});return()=>abort.current?.abort();},[]);
  const isDemo=runMode==='DEMO_FIXTURES_NOT_LLM';
  function reset(next:Photo[],note='') {currentRun.current++;abort.current?.abort();setRunMode(next.length>0&&next.every(p=>p.source==='demo')?'DEMO_FIXTURES_NOT_LLM':'LIVE');setPhotos(next);setDecisions({});setGroups([]);setResolvedGroups([]);setLastRun(undefined);setApiCalls(0);setError('');setNotice(note);setDeletedCount(0);}
  async function loadDemo(){setBusy(true);try{reset(await demoPhotos(),'수업용 합성 이미지 8장 · 분류 결과는 내장 예시임. 실제 AI 호출·원본 삭제 없음.');}catch(e){setError(message(e));}finally{setBusy(false);}}
  async function loadRecent(count:number){setBusy(true);setError('');try{const r=await Media.recentPhotos(count);reset(r.photos,r.note);}catch(e){setError(message(e));}finally{setBusy(false);}}
  async function pick(){setBusy(true);setError('');try{const r=await Media.pickPhotos();if(r.length)reset(r,Platform.OS==='web'?'웹 평가 모드 · 선택한 파일만 분석하며 iPhone 원본 삭제는 지원하지 않음.':'일반 사진 최대 100장. 즐겨찾기·Live Photo는 보호함.');}catch(e){setError(message(e));}finally{setBusy(false);}}
  async function analyze(){
    if(!photos.length||busy)return;
    if(!isDemo && policy.preset!=='duplicates' && !config.apiKey.trim()){setError('실제 AI 분석에는 설정 화면의 API 키가 필요함. 키 없이 체험하려면 예제 보관함을 사용해 주세요.');return;}
    const token=++currentRun.current;abort.current=new AbortController();setBusy(true);setError('');setProgress('사진을 준비하는 중');setDecisions({});setGroups([]);setResolvedGroups([]);
    const input=photos.slice(0,100);const prepared:Photo[]=[];const images:Record<string,string>={};
    const snapshot={...policy};setApiCalls(0);setRunMode(isDemo?'DEMO_FIXTURES_NOT_LLM':snapshot.preset==='duplicates'?'LOCAL_DUPLICATES':'LIVE');let values=Object.fromEntries(input.map(p=>[p.id,guardedDecision(p,undefined,snapshot)]));
    try{
      for(const [i,p] of input.entries()){
        if(abort.current.signal.aborted)throw new Error('분석을 중단했음.');
        setProgress(`사진 준비 ${i+1} / ${input.length}`);
        try{const r=await Media.preparePhoto(p);prepared.push(r.photo);images[p.id]=r.image;}
        catch{prepared.push({...p,analysisError:'사진을 읽지 못했음. iCloud 다운로드·권한·형식을 확인해 주세요.'});}
      }
      if(token!==currentRun.current)return;
      setPhotos(prepared);
      if(isDemo){values=Object.fromEntries(prepared.map(p=>[p.id,guardedDecision(p,DEMO_ANALYSES.find(a=>a.id===p.id),snapshot)]));}
      else if(snapshot.preset!=='duplicates'){
        const readable=prepared.filter(p=>images[p.id]&&!p.favorite&&!p.protected);
        for(let i=0;i<readable.length;i+=4){
          if(abort.current.signal.aborted)throw new Error('분석을 중단했음.');
          setProgress(`AI 분석 ${Math.min(i+4,readable.length)} / ${readable.length}`);setApiCalls(n=>n+1);
          const batch=readable.slice(i,i+4);
          const results=await analyzeBatch(batch,images,snapshot,config,abort.current.signal);
          for(const p of batch)values[p.id]=guardedDecision(p,results.find(a=>a.id===p.id),snapshot);
          if(token===currentRun.current)setDecisions({...values});
        }
      }
      const found=groupPhotos(prepared.filter(p=>p.dhash||p.digest));
      for(const g of found)for(const id of g.photoIds){const p=prepared.find(p=>p.id===id)!;if(!p.favorite&&!p.protected)values[id]={choice:'review',reason:'유사 사진 묶음에서 남길 사진을 선택해 주세요.',category:values[id]?.category??'other'};}
      if(token===currentRun.current){setGroups(found);setDecisions({...values});setLastRun(new Date().toISOString());setNotice(isDemo?'내장 예시 결과임. 유사 그룹은 실제 이미지 지문으로 계산함.':snapshot.preset==='duplicates'?'기기 내 이미지 지문으로 비교했음. API 호출 없음. 유사 후보를 직접 확인해 주세요.':'실제 AI 분석 결과임. 제안은 원본을 변경하지 않음. 삭제 전에 후보를 확인해 주세요.');}
    }catch(e){if(token===currentRun.current){setDecisions({...values});setError(message(e));setNotice('실패·미분석 항목은 확인 필요로 남김. 원본은 변경되지 않았음.');}}
    finally{if(token===currentRun.current){setBusy(false);setProgress('');}images&&Object.keys(images).forEach(k=>delete images[k]);}
  }
  function stop(){abort.current?.abort();setProgress('중단 요청 중');}
  function decide(id:string,choice:Choice){const p=photos.find(p=>p.id===id);if(!p)return;if(choice==='remove'&&(p.protected||p.favorite)){setError('보호된 사진은 삭제 후보로 지정할 수 없음.');return;}setDecisions(d=>({...d,[id]:{choice,reason:'사용자가 직접 선택함',category:d[id]?.category??'other',manuallySet:true}}));}
  function protect(id:string){setPhotos(ps=>ps.map(p=>p.id===id?{...p,protected:!p.protected}:p));setDecisions(d=>({...d,[id]:{choice:'keep',reason:'사용자가 보호 상태를 변경함',category:d[id]?.category??'other',manuallySet:true}}));}
  function resolve(group:Group,keepIds:string[]){try{const resolved=resolveGroup(group,keepIds,photos);setDecisions(d=>({...d,...resolved}));setResolvedGroups(g=>[...g,group.id]);}catch(e){setError(message(e));}}
  async function commitDeletion(){
    const targets=deletionCandidates(photos,decisions);if(!targets.length)return;
    setBusy(true);setError('');
    try{
      if(!isDemo && Platform.OS==='web')throw new Error('웹에서는 원본을 삭제할 수 없음. 아이폰 Expo Go에서 실행해 주세요.');
      const ok=isDemo?true:await Media.deletePhotos(targets);if(!ok){setNotice('iOS에서 삭제가 취소되었음.');return;}
      const ids=new Set(targets.map(p=>p.id));setPhotos(ps=>ps.filter(p=>!ids.has(p.id)));setDeletedCount(n=>n+targets.length);setGroups(gs=>gs.map(g=>({...g,photoIds:g.photoIds.filter(id=>!ids.has(id))})).filter(g=>g.photoIds.length>1));
      setNotice(isDemo?`데모 목록에서 ${targets.length}장을 제거했음. 실제 사진은 삭제되지 않았음.`:`${targets.length}장의 삭제 요청이 처리되었음. 사진 앱의 최근 삭제된 항목에서 최종 상태를 확인해 주세요. 즉시 확보된 용량을 측정한 값은 아님.`);
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  async function saveSettings(remember:boolean){try{await Media.saveApiKey(remember?config.apiKey:'');setNotice(remember&&Platform.OS!=='web'?'API 키를 기기 보안 저장소에 저장했음.':'API 키는 이 실행 동안만 사용함.');}catch(e){setError(message(e));}}
  async function exportResults(){try{await Media.exportReport(JSON.stringify({app:'Pickwise',version:'1.0.0',runMode,generatedAt:new Date().toISOString(),policy,apiRequestsAttempted:apiCalls,photos:photos.map(({id,filename,bytes,createdAt,favorite,protected:p,source})=>({id,filename,bytes,createdAt,favorite,protected:p,source,decision:decisions[id]})),groups},null,2));}catch(e){setError(message(e));}}
  return {photos,decisions,groups,resolvedGroups,policy,setPolicy,config,setConfig,busy,progress,error,setError,notice,setNotice,apiCalls,lastRun,deletedCount,isDemo,loadDemo,loadRecent,pick,analyze,stop,decide,protect,resolve,commitDeletion,saveSettings,exportResults};
}
function message(e:unknown){return e instanceof Error?e.message:String(e);}
type GalleryState=ReturnType<typeof useGalleryState>;
const Context=createContext<GalleryState|null>(null);
export function GalleryProvider({children}:{children:React.ReactNode}){const value=useGalleryState();return <Context.Provider value={value}>{children}</Context.Provider>;}
export function useGallery(){const value=useContext(Context);if(!value)throw new Error('GalleryProvider missing');return value;}
