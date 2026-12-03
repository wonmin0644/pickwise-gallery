import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,Switch,Modal,ScrollView} from 'react-native';
import {Rule,clonePolicy,enabledRules,newRule,requiresAi} from '../lib/core';
import {useGallery} from '../state/Gallery';
import {Card,Button,Badge,Icon,SectionTitle,C,s} from './ui';

export function PolicyEditor(){
 const g=useGallery(),p=g.policy,disabled=g.busy||!g.policyReady;
 const [draft,setDraft]=useState<{rule:Rule;protect:boolean;original?:Rule}|null>(null),[ageDraft,setAgeDraft]=useState<string|null>(null),[editError,setEditError]=useState('');
 const active=enabledRules(p.deleteRules).length,ai=requiresAi(p);
 function change(protect:boolean,fn:(rows:Rule[])=>Rule[]){g.setPolicy(v=>({...v,[protect?'protectRules':'deleteRules']:fn(v[protect?'protectRules':'deleteRules'])}));}
 function edit(rule:Rule,protect:boolean){setEditError('');setDraft({rule:{...rule},protect,original:rule});}
 function add(protect:boolean){setEditError('');setDraft({rule:newRule(),protect});}
 function save(){
  if(!draft)return;const name=draft.rule.name.trim(),text=draft.rule.text.trim();
  if(!name||!text){setEditError('이름과 기준 내용을 모두 입력해 주세요.');return;}
  const rule:Rule={...draft.rule,name,text,template:draft.original?.text===text?draft.original.template:undefined};
  change(draft.protect,rows=>draft.original?rows.map(r=>r.id===rule.id?rule:r):[...rows,rule]);setDraft(null);
 }
 const days=Number(ageDraft),validDays=!!ageDraft&&Number.isInteger(days)&&days>=1&&days<=3650;
 return <>
 <SectionTitle title="삭제 기준" description="여러 개를 함께 켤 수 있어요. 하나라도 맞으면 후보로 모아요." right={<Button label="기본값 복원" kind="ghost" small disabled={disabled} onPress={()=>g.setPolicy(clonePolicy())}/>}/>
 <RuleList rows={p.deleteRules} protect={false} disabled={disabled} onToggle={id=>change(false,rows=>rows.map(r=>r.id===id?{...r,enabled:!r.enabled}:r))} onEdit={r=>edit(r,false)} onDelete={id=>change(false,rows=>rows.filter(r=>r.id!==id))}/>
 <Button label="삭제 기준 추가" kind="secondary" small icon="add-outline" disabled={disabled||p.deleteRules.length>=20} onPress={()=>add(false)}/>
 <SectionTitle title="보호 기준" description="삭제 기준과 겹치면 보호가 우선해요. 내용과 이름을 자유롭게 수정해요."/>
 <RuleList rows={p.protectRules} protect disabled={disabled} onToggle={id=>change(true,rows=>rows.map(r=>r.id===id?{...r,enabled:!r.enabled}:r))} onEdit={r=>edit(r,true)} onDelete={id=>change(true,rows=>rows.filter(r=>r.id!==id))}/>
 <Button label="보호 기준 추가" kind="secondary" small icon="add-outline" disabled={disabled||p.protectRules.length>=20} onPress={()=>add(true)}/>
 <View style={{height:15}}/><Card>
  <View style={s.row}><View style={{flex:1}}><Text style={s.label}>최근 사진 보호</Text><Text style={s.caption}>켜 두면 최근 {p.ageDays}일 이내 사진을 자동 정리 후보에서 제외해요.</Text></View><Switch accessibilityLabel="최근 사진 보호" disabled={disabled} value={p.protectRecent} onValueChange={protectRecent=>g.setPolicy(v=>({...v,protectRecent}))} trackColor={{true:'#999dec'}}/></View>
  <View style={{flexDirection:'row',gap:8,marginTop:15,flexWrap:'wrap'}}>{[7,30,90].map(ageDays=><Button key={ageDays} label={`${ageDays}일`} small kind={p.ageDays===ageDays?'primary':'secondary'} disabled={disabled||!p.protectRecent} onPress={()=>g.setPolicy(v=>({...v,ageDays}))}/>)}<Button label="기간 직접 입력" small kind="ghost" disabled={disabled||!p.protectRecent} onPress={()=>setAgeDraft(String(p.ageDays))}/></View>
  <Text style={[s.caption,{marginTop:12}]}>예: 30일 보호 = 최근 30일 사진은 남김. 그보다 오래됐어도 삭제 기준에 맞아야 후보가 돼요. 촬영일이 없으면 확인 필요로 남겨요. 끄면 기간 제한이 없어져요.</Text>
 </Card>
 <View style={{height:14}}/><Card><Text style={s.label}>추가 참고사항</Text><TextInput accessibilityLabel="추가 참고사항" value={p.instruction} editable={!disabled} onChangeText={instruction=>g.setPolicy(v=>({...v,instruction}))} multiline maxLength={1800} placeholder="예: 앞으로 필요할지 애매한 사진은 확인 필요로 남겨 줘" style={[s.input,{marginTop:10,minHeight:75,textAlignVertical:'top'}]}/><View style={[s.row,{marginTop:13,flexWrap:'wrap'}]}><Badge text={`삭제 기준 ${active}개 사용`}/><Badge text={ai?'내용·보호 기준에 AI 사용':'기기 내 중복 비교 · API 없음'} tone="muted"/></View><Text style={s.caption}>내용 삭제 기준이나 AI 보호 기준을 사용하면 PC의 ChatGPT 연결이 필요해요. 기기 내 중복 비교만 하려면 두 종류를 모두 꺼 주세요. 즐겨찾기·개별 보호·Live Photo는 기본 보호해요.</Text><Text style={s.caption}>기준은 이 기기에 저장돼요. 기준을 바꾸면 다시 분석해야 해요.</Text></Card>
 {g.isDemo&&g.runMode!=='DEMO_LIVE_AI'&&<View style={[s.banner,{backgroundColor:C.amberBg,marginTop:14}]}><Icon name="information-circle-outline" color={C.amber}/><Text style={s.bannerText}>예제는 기본 사진 유형의 고정 분류예요. 기본 기준의 켜기·끄기와 기간을 체험할 수 있지만, 직접 추가·수정한 문장은 아래 ‘예제 사진을 실제 AI로 분석’에서 시험할 수 있어요.</Text></View>}
 <Modal visible={!!draft} transparent animationType="fade" onRequestClose={()=>setDraft(null)}><View style={s.overlay}><View style={[s.dialog,{maxHeight:'90%'}]}><ScrollView keyboardShouldPersistTaps="handled"><Text style={s.h2}>{draft?.protect?'보호 기준 편집':'삭제 기준 편집'}</Text><Text style={[s.label,{marginTop:18}]}>기준 이름</Text><TextInput accessibilityLabel="기준 이름" value={draft?.rule.name??''} maxLength={60} onChangeText={name=>setDraft(d=>d?{...d,rule:{...d.rule,name}}:d)} placeholder="예: 여행 사진 남기기" style={[s.input,{marginTop:8}]}/><Text style={[s.label,{marginTop:15}]}>기준 내용</Text><TextInput accessibilityLabel="기준 내용" value={draft?.rule.text??''} editable={draft?.rule.kind!=='duplicates'} maxLength={500} onChangeText={text=>setDraft(d=>d?{...d,rule:{...d.rule,text}}:d)} multiline placeholder={draft?.protect?'예: 여행지 풍경과 가족 기념사진은 남겨 줘':'예: 배송 완료 후 더 이상 필요 없는 택배 안내 캡처'} style={[s.input,{marginTop:8,minHeight:110,textAlignVertical:'top'}]}/>{draft?.rule.kind==='duplicates'&&<Text style={s.caption}>이 기준은 기기 내 사진 지문 비교예요. 이름 변경·켜기·끄기·삭제가 가능하며, 다른 내용 조건은 새 기준으로 추가해 주세요.</Text>}{!!editError&&<Text style={{color:C.red,marginTop:10}}>{editError}</Text>}<View style={{height:18}}/><Button label="기준 저장" onPress={save}/><View style={{height:8}}/><Button label="취소" kind="ghost" onPress={()=>setDraft(null)}/></ScrollView></View></View></Modal>
 <Modal visible={ageDraft!==null} transparent animationType="fade" onRequestClose={()=>setAgeDraft(null)}><View style={s.overlay}><View style={s.dialog}><Text style={s.h2}>최근 사진 보호 기간</Text><Text style={[s.body,{marginTop:10}]}>최근 며칠 동안의 사진을 남길까요?</Text><TextInput accessibilityLabel="보호 기간 일수" value={ageDraft??''} keyboardType="number-pad" maxLength={4} onChangeText={setAgeDraft} style={[s.input,{marginTop:14}]}/><Text style={s.caption}>1–3650일. 기간 제한을 없애려면 보호 스위치를 꺼 주세요.</Text><View style={{height:16}}/><Button label="기간 저장" disabled={!validDays} onPress={()=>{g.setPolicy(v=>({...v,ageDays:days}));setAgeDraft(null);}}/><Button label="취소" kind="ghost" onPress={()=>setAgeDraft(null)}/></View></View></Modal>
 </>;
}
function RuleList({rows,protect,disabled,onToggle,onEdit,onDelete}:{rows:Rule[];protect:boolean;disabled:boolean;onToggle:(id:string)=>void;onEdit:(r:Rule)=>void;onDelete:(id:string)=>void}){
 return <>{rows.length===0&&<Card style={{marginBottom:10}}><Text style={s.body}>기준이 없어요. 아래에서 추가할 수 있어요.</Text></Card>}{rows.map(r=><Card key={r.id} style={{marginBottom:10,padding:15}}><View style={{flexDirection:'row',gap:10,alignItems:'flex-start'}}><Pressable accessibilityRole="checkbox" accessibilityState={{checked:r.enabled,disabled}} accessibilityLabel={`${r.name} 사용`} disabled={disabled} onPress={()=>onToggle(r.id)} style={{flex:1,flexDirection:'row',gap:10}}><Icon name={r.enabled?'checkbox':'square-outline'} color={r.enabled?(protect?C.green:C.primary):C.muted}/><View style={{flex:1}}><Text style={s.label}>{r.name}</Text><Text numberOfLines={3} style={s.caption}>{r.text}</Text></View></Pressable><View style={{gap:10}}><Pressable accessibilityRole="button" accessibilityLabel={`${r.name} 기준 편집`} disabled={disabled} onPress={()=>onEdit(r)}><Icon name="create-outline" color={C.primary}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`${r.name} 기준 삭제`} disabled={disabled} onPress={()=>onDelete(r.id)}><Icon name="close-circle-outline" color={C.muted}/></Pressable></View></View></Card>)}</>;
}
