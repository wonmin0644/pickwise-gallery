import React from 'react';
import {Text,View} from 'react-native';
import {router} from 'expo-router';
import {useGallery} from '../state/Gallery';
import {decisionCounts,CAUSE_NAMES} from '../lib/diagnostics';
import {ReviewCause,MODE_NAMES} from '../lib/core';
import {Card,Button,C,s} from './ui';
export function AnalysisDiagnostics(){
 const g=useGallery(),r=g.diagnostics;if(!r)return null;
 const counts=decisionCounts(g.photos,g.decisions),labels={running:'분석 진행 중',completed:'분석 처리 완료',partial:'일부만 처리됨',failed:'분석 실패 · 정상 완료 아님',stopped:'분석 중단'};
 return <Card style={{marginTop:16,borderColor:r.status==='failed'||r.status==='partial'?C.red:C.line}}><Text style={s.label}>{labels[r.status]}</Text><Text style={s.caption}>정리 방식: {MODE_NAMES[r.reviewMode||'delete_matches']}</Text>
 <Text style={[s.body,{marginTop:8}]}>{r.mode.includes('DEMO_FIXTURES')?'내장 예시 분류 · AI 호출 없음':r.mode==='LOCAL_DUPLICATES'?'기기 내 중복 비교 · AI 호출 없음':`AI 결과 수신 ${r.resultsReceived}장 / 요청 사진 ${r.photosSent}장 · 요청 완료 ${r.requestsCompleted}/${r.requestsAttempted}회`}</Text>
 <Text style={s.caption}>선택 {r.selected}장 · 축소본 준비 {r.prepared}장 · 준비 실패 {r.preparationFailed}장 · 즐겨찾기·개별 보호로 AI 제외 {r.skippedProtected}장</Text>
 {!!r.optionalWarnings&&<Text style={s.caption}>부가 정보·지문 경고 {r.optionalWarnings}건 · 사진 내용 분석은 계속 가능</Text>}
 {Object.entries(counts.causes).map(([cause,n])=><Text key={cause} style={s.caption}>{CAUSE_NAMES[cause as ReviewCause]||cause}: {n}장</Text>)}
 {!!r.error&&<Text selectable style={[s.body,{color:C.red,marginTop:8}]}>{r.error}</Text>}
 <Text style={s.caption}>‘AI 미분석’은 AI가 사진을 보고 보류한 결과가 아님. 받은 결과만 적용하며 누락된 응답은 완료로 표시하지 않음.</Text>
 <View style={{gap:8,marginTop:12}}><Button label="AI와 정리 기준 상담" kind="secondary" onPress={()=>router.navigate('/coach')} small/><Button label="사진·대화 없는 진단 정보 저장" kind="ghost" disabled={g.busy} onPress={g.exportDiagnostics} small/></View></Card>;
}
