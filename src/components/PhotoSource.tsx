import React from 'react';
import {View,Text,TextInput,Platform} from 'react-native';
import {Button,C,s} from './ui';
import {dateRange,localDateLabel} from '../lib/core';
import {KeepMemoryPanel} from './KeepMemoryPanel';
import {useGallery} from '../state/Gallery';
export function PhotoSource(){
 const g=useGallery(),{mode,limit,start,end}=g.sourceSelection;
 const setMode=(mode:'recent'|'range')=>g.setSourceSelection(v=>({...v,mode}));
 const setLimit=(limit:number)=>g.setSourceSelection(v=>({...v,limit}));
 const setStart=(start:string)=>g.setSourceSelection(v=>({...v,start}));
 const setEnd=(end:string)=>g.setSourceSelection(v=>({...v,end}));
 let error='';try{dateRange(start,end);}catch(e){error=e instanceof Error?e.message:'날짜를 확인해 주세요.';}
 function preset(kind:'month'|'year'|'90days'){
  const d=new Date();if(kind==='month'){setStart(localDateLabel(new Date(d.getFullYear(),d.getMonth()-1,1)));setEnd(localDateLabel(new Date(d.getFullYear(),d.getMonth(),0)));}
  else if(kind==='year'){setStart(`${d.getFullYear()}-01-01`);setEnd(localDateLabel(d));}
  else{const a=new Date();a.setDate(a.getDate()-89);setStart(localDateLabel(a));setEnd(localDateLabel(d));}
 }
 return <View style={{marginTop:18}}>
 <Text style={s.label}>불러올 범위</Text><View style={{flexDirection:'row',gap:8,marginTop:10}}><View style={{flex:1}}><Button label="최근순" small kind={mode==='recent'?'primary':'secondary'} disabled={g.busy} onPress={()=>setMode('recent')}/></View><View style={{flex:1}}><Button label="촬영 기간 지정" small kind={mode==='range'?'primary':'secondary'} disabled={g.busy} onPress={()=>setMode('range')}/></View></View>
 <View style={{flexDirection:'row',gap:8,marginVertical:12}}>{[30,50,100].map(n=><View key={n} style={{flex:1}}><Button label={`${n}장`} small kind={limit===n?'primary':'ghost'} disabled={g.busy} onPress={()=>setLimit(n)}/></View>)}</View>
 {mode==='range'&&<><View style={{flexDirection:'row',gap:10}}><View style={{flex:1}}><Text style={s.label}>시작일</Text><TextInput accessibilityLabel="촬영 시작일" value={start} onChangeText={setStart} editable={!g.busy} placeholder="YYYY-MM-DD" autoCorrect={false} autoCapitalize="none" keyboardType="numbers-and-punctuation" maxLength={10} style={[s.input,{marginTop:7}]}/></View><View style={{flex:1}}><Text style={s.label}>종료일</Text><TextInput accessibilityLabel="촬영 종료일" value={end} onChangeText={setEnd} editable={!g.busy} placeholder="YYYY-MM-DD" autoCorrect={false} autoCapitalize="none" keyboardType="numbers-and-punctuation" maxLength={10} style={[s.input,{marginTop:7}]}/></View></View><View style={{flexDirection:'row',gap:8,marginTop:10,flexWrap:'wrap'}}><Button label="지난달" small kind="secondary" disabled={g.busy} onPress={()=>preset('month')}/><Button label="올해" small kind="secondary" disabled={g.busy} onPress={()=>preset('year')}/><Button label="최근 90일" small kind="secondary" disabled={g.busy} onPress={()=>preset('90days')}/></View><Text style={[s.caption,{marginTop:8,color:error?C.red:C.muted}]}>{error||'촬영일 기준이며 시작일·종료일 모두 포함해요. 해당 기간의 최신 사진부터 불러와요.'}</Text><View style={{height:10}}/></>}
 <Button label={mode==='recent'?`최근 사진 ${limit}장 불러오기`:`기간 내 사진 최대 ${limit}장 불러오기`} kind="secondary" icon="calendar-outline" disabled={g.busy||!g.keepMemory.ready||mode==='range'&&!!error||Platform.OS==='web'} onPress={()=>mode==='recent'?void g.loadRecent(limit):void g.loadRange(start,end,limit)}/>
 <Text style={s.caption}>{Platform.OS==='web'?'사진 앱의 최근순·기간 검색은 iPhone Expo Go에서 사용할 수 있어요. 웹에서는 위에서 파일을 직접 선택해요.':'한 번에 최대 100장까지 분석해요. 선택 허용한 사진 범위 안에서 검색하며, 사진이 많으면 기간을 나눠 이어서 정리할 수 있어요.'}</Text>
 <KeepMemoryPanel/>
 {!!g.selectionSummary&&<Text style={[s.caption,{color:C.primary}]}>현재 범위: {g.selectionSummary}</Text>}
 </View>;
}
