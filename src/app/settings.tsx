import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,Linking} from 'react-native';
import {Shell,Card,SectionTitle,Button,Icon,C,s,Badge} from '../components/ui';
import {KeepMemoryPanel} from '../components/KeepMemoryPanel';
import {useGallery} from '../state/Gallery';
export default function Settings(){
 const g=useGallery(),[code,setCode]=useState(''),[address,setAddress]=useState<string|null>(null),[working,setWorking]=useState(false);
 async function task(fn:()=>Promise<void>){setWorking(true);g.setError('');try{await fn();}catch(e){g.setError(e instanceof Error?e.message:'연결 설정을 완료하지 못했음.');}finally{setWorking(false);}}
 const ready=!!(g.connection?.connected&&g.connection.planEnabled&&g.connection.creditsConfirmed);
 return <Shell>
 <SectionTitle title="ChatGPT로 연결" description="API 키 없이 내 ChatGPT 요금제의 포함 사용량을 사용해요."/>
 <Card><View style={[s.row,{marginBottom:14}]}><Icon name="desktop-outline" color={C.primary}/><Text style={[s.label,{flex:1}]}>PC와 iPhone 연결</Text><Badge text={ready?'사용 준비됨':g.config.bridgeToken?'연결 확인 필요':'연결 전'} tone={ready?'green':'amber'}/></View>
 <Text style={s.body}>① PC에서 start-windows.cmd 실행{`\n`}② 열린 PC 페이지에서 추가 크레딧 사용 끄기를 확인하고 Continue with ChatGPT로 로그인{`\n`}③ 아래에 PC의 8자리 연결 코드 입력</Text>
 <Text style={[s.label,{marginTop:18}]}>내 PC 주소</Text><TextInput accessibilityLabel="내 PC 주소" value={address??g.config.bridgeUrl} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} placeholder="http://192.168.0.10:8787" style={[s.input,{marginTop:8}]}/><Text style={s.caption}>PC 실행 창에 나온 주소예요. 같은 Wi-Fi에서는 자동으로 채워져요.</Text>
 <Text style={[s.label,{marginTop:18}]}>8자리 연결 코드</Text><TextInput accessibilityLabel="PC 연결 코드" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} placeholder="PC 페이지에 표시된 숫자" style={[s.input,{marginTop:8}]}/><View style={{height:14}}/>
 <Button label="PC 연결하기" icon="link-outline" disabled={working||g.busy||code.length!==8} onPress={()=>void task(async()=>{await g.connectBridge(code,address??g.config.bridgeUrl);setCode('');})}/>
 {!!g.config.bridgeToken&&<><View style={{height:10}}/><Button label="로그인 상태·모델 새로 확인" kind="secondary" disabled={working||g.busy} onPress={()=>void task(()=>g.refreshConnection())}/></>}
 <Text style={s.caption}>PC 재실행 후에는 새 코드로 연결해 주세요. 로그인은 PC의 공식 OpenAI 페이지에서만 진행해요.</Text>
 </Card>
 {!!g.connection&&<><SectionTitle title="연결된 ChatGPT 계정"/><Card><Text style={s.label}>{g.connection.email||'PC에서 로그인 필요'}</Text><Text style={s.caption}>{g.connection.planEnabled?'요금제 사용 승인됨':'PC에서 요금제 사용 승인 필요'} · {g.connection.creditsConfirmed?'추가 크레딧 끄기 확인됨':'추가 크레딧 끄기 확인 필요'}</Text>{!!g.connection.blocked&&<Text style={[s.caption,{color:C.amber}]}>{g.connection.blocked}</Text>}<Text style={[s.label,{marginTop:16}]}>사용 가능한 모델</Text>{g.models.map(m=><Pressable key={m.slug} accessibilityRole="radio" accessibilityState={{selected:g.config.model===m.slug}} accessibilityLabel={m.display_name} disabled={g.busy||working} onPress={()=>void task(()=>g.selectModel(m.slug))} style={[s.row,{paddingVertical:11}]}><Icon name={g.config.model===m.slug?'radio-button-on':'radio-button-off'} color={C.primary}/><Text style={s.body}>{m.display_name}</Text></Pressable>)}{!g.models.length&&<Text style={s.caption}>PC에서 로그인한 뒤 연결 상태를 새로 확인해 주세요.</Text>}</Card></>}
 <SectionTitle title="보관 기록"/><KeepMemoryPanel/>
 <SectionTitle title="추가 결제 없이 사용하기"/><Card><Text style={s.body}>Plus 포함 사용량을 ChatGPT·다른 연결 앱과 함께 사용해요. 한도에 도달하면 이 분석을 멈추며 유료 API로 전환하지 않아요.</Text><Text style={[s.caption,{marginTop:10}]}>ChatGPT 설정에서 앱의 추가 크레딧 사용을 허용하면 크레딧이 소비될 수 있어요. 반드시 꺼 두세요. 이 앱은 해당 설정을 직접 조회하거나 변경할 수 없어요.</Text><View style={{height:14}}/><Button label="ChatGPT 사용량 설정 열기" kind="secondary" icon="open-outline" onPress={()=>void Linking.openURL('https://chatgpt.com/settings/usage')}/></Card>
 <SectionTitle title="사진과 로그인 정보"/><Card><Text style={s.body}>분석에 동의한 사진 축소본·촬영일·크기만 iPhone → 내 PC → OpenAI로 전송해요. PC에 사진 파일을 저장하지 않아요. PC–iPhone 구간은 로컬 HTTP이므로 신뢰할 수 있는 사설 Wi-Fi를 사용해 주세요.</Text><Text style={[s.caption,{marginTop:10}]}>OpenAI 로그인 정보는 PC에만 보관해요. iPhone에는 임시 PC 연결 정보만 저장해요. 무료 고정 예제와 중복만 비교하는 모드는 ChatGPT에 요청하지 않아요. 정리 우선 모드는 최근 사진·문서·인물을 일괄 보호하지 않으며, 결과에서 직접 보관·삭제 후보를 바꿀 수 있어요.</Text><View style={{height:14}}/><Button label="이 기기의 PC 연결 지우기" kind="ghost" disabled={g.busy||working} onPress={()=>void task(()=>g.disconnectBridge())}/><Text style={s.caption}>ChatGPT 계정 로그아웃은 PC 페이지에서, 전체 앱 연결 해제는 ChatGPT 설정에서 진행할 수 있어요.</Text></Card>
 </Shell>;
}
