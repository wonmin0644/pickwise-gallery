import React,{useState} from 'react';
import {View,Text,Switch} from 'react-native';
import {useGallery} from '../state/Gallery';
import {Card,Button,Confirm,C,s} from './ui';
export function KeepMemoryPanel(){
 const g=useGallery(),[confirm,setConfirm]=useState(false),[working,setWorking]=useState(false),h=g.keepMemory;
 const disabled=g.busy||g.coachBusy||working;
 async function task(fn:()=>Promise<void>){setWorking(true);try{await fn();}catch(e){g.setError(e instanceof Error?e.message:'보관 기록 작업을 완료하지 못했음.');}finally{setWorking(false);}}
 return <><Card style={{marginTop:14}}><View style={s.row}><View style={{flex:1}}><Text style={s.label}>이전 보관 사진 제외</Text><Text style={s.caption}>{h.ready?`기억한 보관 사진 ${h.memory.assetIds.length}장`:'보관 기록 확인 중'}</Text></View><Switch accessibilityLabel="이전 보관 사진 제외" value={h.memory.skipKept} disabled={disabled||!h.ready} onValueChange={value=>void task(()=>g.setSkipKept(value))}/></View>
 <Text style={[s.caption,{marginTop:10}]}>AI 또는 직접 ‘보관’한 사진을 기억해요. 최근순·기간 불러오기는 이 사진을 건너뛰고 다음 사진으로 수를 채워요. 결과를 직접 후보·확인 필요로 바꾸면 해당 보관 기록을 해제해요.</Text>
 <Text style={s.caption}>직접 사진 선택은 기록과 관계없이 다시 검토할 수 있어요. 기록은 이 기기에만 저장하며 예제·원본 ID 없는 파일은 기억하지 않아요. 설정을 바꿔도 보관 기록은 유지돼요.</Text>
 {!!h.error&&<><Text selectable style={[s.body,{color:C.red,marginTop:10}]}>{h.error}</Text><View style={{height:10}}/><Button label="보관 기록 재시도" kind="secondary" disabled={disabled} small onPress={()=>void task(g.retryKeepMemory)}/></>}
 <View style={{height:10}}/><Button label="보관 기록 초기화 · 다시 검토" kind="ghost" small disabled={disabled||h.ready&&!h.memory.assetIds.length} onPress={()=>setConfirm(true)}/></Card>
 <Confirm visible={confirm} title="보관 기록을 초기화할까요?" body="기억한 보관 기록과 현재 분류 결과를 지워요. 사진 원본과 정리 기준은 유지해요. 다음 최근순·기간 불러오기에서 이전 보관 사진을 다시 검토할 수 있어요." confirm="보관 기록 초기화" onClose={()=>setConfirm(false)} onConfirm={()=>{setConfirm(false);void task(g.clearKeepMemory);}}/></>;
}
