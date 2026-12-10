import React,{useState} from 'react';
import {View,Text,TextInput,ActivityIndicator} from 'react-native';
import {router} from 'expo-router';
import {useGallery} from '../state/Gallery';
import {Shell,Card,SectionTitle,Button,C,s} from '../components/ui';
import {MODE_NAMES} from '../lib/core';
import {canApplyProposal,policyDiff} from '../lib/coach';
export default function Coach(){
 const g=useGallery(),[text,setText]=useState(''),[details,setDetails]=useState(false);
 const proposal=g.coachProposal,stale=!!proposal&&!canApplyProposal(g.policy,proposal.base),disabled=g.busy||g.coachBusy||!g.policyReady;
 async function send(){const input=text.trim();if(!input)return;setText('');await g.sendCoach(input);}
 return <Shell><SectionTitle title="AI와 정리 기준 상담" description="원하는 정리 방식을 말하면 AI가 질문하고 기준 변경안을 제안해요." right={<Button label="대화 비우기" small kind="ghost" disabled={g.coachBusy} onPress={g.resetCoach}/>}/>
 <Card><Text style={s.body}>예: “캡처는 적극 정리하되 연구 기록은 남겨 줘.”</Text><Text style={s.caption}>대화·현재 기준·사진 수 통계가 PC를 거쳐 OpenAI로 전송돼요. 상담에 사진을 자동 첨부하지 않아요. ChatGPT 포함 사용량을 사용하며 추가 크레딧 끄기 설정은 PC에서 확인해 주세요.</Text><Text style={s.caption}>기준은 ‘적용’ 버튼을 눌러야 저장돼요. 대화는 앱을 다시 시작하면 사라지고, 적용한 기준은 유지돼요.</Text></Card>
 {(!g.config.bridgeToken||!g.config.model)&&<Card style={{marginTop:12}}><Text style={[s.body,{marginBottom:10}]}>먼저 PC의 ChatGPT 연결을 확인해 주세요.</Text><Button label="연결 설정으로" onPress={()=>router.navigate('/settings')}/></Card>}
 {!g.coachMessages.length&&<View style={{gap:8,marginVertical:16}}>{['정리가 기본이고 남길 조건에 맞는 사진만 보관하고 싶어. 남길 것을 먼저 물어봐 줘.','100장이 모두 확인 필요야. 결과 수신 통계부터 확인해 줘.','영수증은 보호하지 말고 지난 안내·메뉴 사진을 정리하고 싶어.'].map(t=><Button key={t} label={t} kind="secondary" small disabled={disabled} onPress={()=>setText(t)}/>)}</View>}
 {g.coachMessages.map((m,i)=><View key={i} style={{backgroundColor:m.role==='user'?C.pale:C.paper,borderRadius:16,padding:17,marginTop:12,marginLeft:m.role==='user'?24:0,marginRight:m.role==='assistant'?20:0}}><Text style={[s.label,{fontSize:13,marginBottom:6}]}>{m.role==='user'?'나':'AI 기준 도우미'}</Text><Text selectable style={[s.body,{color:C.ink}]}>{m.content}</Text></View>)}
 {!!g.coachQuestions.length&&<Card style={{marginTop:12}}><Text style={s.label}>AI가 확인하고 싶은 내용</Text>{g.coachQuestions.map((q,i)=><Text key={i} selectable style={[s.body,{marginTop:8}]}>{i+1}. {q}</Text>)}<Text style={s.caption}>아래에 답변을 입력해 주세요.</Text></Card>}
 {!!g.coachError&&<Card style={{marginTop:12,borderColor:C.red}}><Text selectable style={[s.body,{color:C.red}]}>{g.coachError}</Text></Card>}
 {g.coachBusy&&<View style={{flexDirection:'row',gap:12,alignItems:'center',marginVertical:16}}><ActivityIndicator color={C.primary}/><Text style={s.body}>AI가 현재 기준을 살펴보고 있어요.</Text><Button label="중단" kind="ghost" small onPress={g.stopCoach}/></View>}
 {proposal&&<Card style={{marginTop:16,borderColor:C.primary}}><Text style={s.h2}>적용 전 변경안</Text>{stale&&<Text style={[s.body,{color:C.red}]}>상담 이후 기준을 수정했어요. 현재 기준으로 다시 상담해 주세요.</Text>}{proposal.changes.map((c,i)=><Text key={i} style={[s.body,{marginTop:8}]}>• {c}</Text>)}{!proposal.changes.length&&<Text style={s.body}>현재 기준과 변경 사항이 없어요.</Text>}
 <View style={{marginTop:12,gap:10}}><Button label={details?'기준 전문 접기':'제안한 기준 전문 보기'} kind="ghost" small onPress={()=>setDetails(!details)}/>
 {details&&<View><Text style={s.label}>정리 방식: {MODE_NAMES[proposal.policy.reviewMode||'delete_matches']}</Text>{[...proposal.policy.deleteRules.map(r=>({...r,type:'삭제'})),...proposal.policy.protectRules.map(r=>({...r,type:'보호'}))].map(r=><View key={r.id} style={{marginVertical:7}}><Text style={s.label}>{r.type} · {r.name} · {r.enabled?'켜기':'끄기'}</Text><Text selectable style={s.caption}>{r.text}</Text></View>)}<Text style={s.body}>최근 사진 보호: {proposal.policy.protectRecent?`${proposal.policy.ageDays}일`:'끄기'}</Text><Text selectable style={s.body}>추가 요청: {proposal.policy.instruction||'없음'}</Text></View>}
 <Button label="이 기준 적용하고 정리 시작으로" disabled={disabled||stale||!policyDiff(g.policy,proposal.policy).length} onPress={()=>{if(g.applyCoachProposal())router.navigate('/');}}/><Button label="변경안 닫기" kind="ghost" disabled={disabled} onPress={g.dismissCoachProposal}/></View><Text style={s.caption}>적용하면 기존 분류 결과를 지워요. 시작 화면에서 다시 분석해야 하며 원본은 변경되지 않아요.</Text></Card>}
 <Card style={{marginTop:16}}><Text style={s.label}>내 정리 방식</Text><TextInput accessibilityLabel="AI 기준 상담 메시지" multiline value={text} maxLength={1800} onChangeText={setText} placeholder="원하는 기준이나 AI 질문에 대한 답변을 적어 주세요." editable={!disabled} style={[s.input,{marginTop:10,minHeight:105,textAlignVertical:'top'}]}/><Text style={[s.caption,{textAlign:'right'}]}>{text.length}/1800</Text><Button label="AI에게 보내기" disabled={disabled||!text.trim()||!g.config.bridgeToken||!g.config.model} onPress={send}/></Card>
 </Shell>;
}
