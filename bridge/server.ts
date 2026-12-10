import {createServer,IncomingMessage,ServerResponse} from 'node:http';
import {randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {OAuthAccounts,DIRECT_SCOPE,PublicError,Fetch} from './oauth';
import {Model,listModels,analyzeWithPlan,probeWithPlan} from './upstream';
import {coachWithPlan} from './coach';

export function isLocal(address=''){return address==='127.0.0.1'||address==='::1'||address==='::ffff:127.0.0.1';}
export function isPrivate(address=''){
 const a=address.replace(/^::ffff:/,'').split('.').map(Number);
 return isLocal(address)||(a.length===4&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&(a[0]===10||a[0]===192&&a[1]===168||a[0]===172&&a[1]>=16&&a[1]<=31));
}
const escape=(s:unknown)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const secret=()=>randomBytes(32).toString('base64url');
function equal(a:string,b:string){return a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
async function readBody(req:IncomingMessage,limit=12000000){
 if(!String(req.headers['content-type']).startsWith('application/json'))throw new PublicError('JSON 요청만 허용됨.',415);
 const chunks:Buffer[]=[];let size=0;for await(const c of req){size+=c.length;if(size>limit)throw new PublicError('요청 용량을 초과했음.',413);chunks.push(c);}try{return JSON.parse(Buffer.concat(chunks).toString());}catch{throw new PublicError('요청 형식이 올바르지 않음.');}
}
export function createBridge(accounts:OAuthAccounts,fetcher:Fetch=fetch){
 const adminToken=secret(),sessions=new Set<string>();let pairing={code:String(randomInt(10000000,100000000)),expiresAt:Date.now()+600000,attempts:0};
 let lastProbe:{ok:boolean;message:string;model?:string;checkedAt:string}|undefined;
 let creditsConfirmed=false,activeAbort:AbortController|undefined,blocked='',modelCache:{clientId:string;models:Model[];expires:number}|undefined;
 const status=()=>({version:'1.4.1',connected:!!accounts.active()?.accessToken,email:accounts.active()?.email,creditsConfirmed,planEnabled:!!accounts.active()?.scopes.includes(DIRECT_SCOPE),blocked});
 const newCode=()=>{pairing={code:String(randomInt(10000000,100000000)),expiresAt:Date.now()+600000,attempts:0};return pairing.code;};
 async function models(){const a=await accounts.access();if(!modelCache||modelCache.clientId!==a.clientId||modelCache.expires<Date.now())modelCache={clientId:a.clientId,models:await listModels(a.accessToken!,fetcher),expires:Date.now()+300000};return {account:a,models:modelCache.models};}
 function json(res:ServerResponse,data:unknown,statusCode=200){res.writeHead(statusCode,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
 function page(){
  const st=status(),active=accounts.active();
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pickwise · ChatGPT 연결</title><style>body{font-family:system-ui,sans-serif;background:#f3f5fb;color:#18233d;max-width:650px;margin:30px auto;padding:18px;line-height:1.7}section{background:white;border-radius:18px;padding:24px;margin:18px 0;border:1px solid #e2e7f1}h1{margin:0}button,a.button{background:#5056d8;color:white;border:0;border-radius:10px;padding:12px 18px;font-size:16px;cursor:pointer;text-decoration:none;display:inline-block;margin:5px 0}button:disabled{opacity:.4}input,select{font:inherit;padding:8px;max-width:95%}.code{font-size:32px;letter-spacing:5px;font-weight:bold}small{color:#6c7891}a{color:#5056d8}</style><h1>Pickwise 1.4.1</h1><p>PC에서 ChatGPT 연결 → iPhone에 연결 코드 입력</p><section><h2>1. 추가 결제 설정 확인</h2><p>ChatGPT의 포함 사용량을 함께 사용함. API 키·카드 등록은 필요 없음. <strong>ChatGPT에서 앱의 추가 크레딧 사용을 허용한 경우에는 크레딧이 소비될 수 있음.</strong></p><a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">ChatGPT 사용량 설정 열기 ↗</a><p><label><input id="credits" type="checkbox" ${creditsConfirmed?'checked':''}> 앱의 추가 크레딧 사용을 꺼 둔 것을 확인했음</label></p><small>이 설정은 ChatGPT에서 직접 관리함. Pickwise가 설정 상태를 조회하거나 변경하지는 않음.</small></section><section><h2>2. ChatGPT 로그인</h2><p>${st.connected?'연결 계정: '+escape(active?.email):'연결된 계정이 없음'} · ${st.planEnabled?'요금제 사용 승인됨':'요금제 사용 승인 필요'}</p><select id="account"><option value="">다른 계정 추가</option>${accounts.publicAccounts().map(a=>`<option value="${escape(a.id)}" ${a.active?'selected':''}>${escape(a.label)}</option>`).join('')}</select><p><button id="login" data-oai-siwc-button ${!creditsConfirmed?'disabled':''}>Continue with ChatGPT</button> <button id="select">선택한 계정 사용</button></p><button id="logout">연결 계정 로그아웃</button><p><small>비밀번호는 auth.openai.com에서만 입력함. 로그인 정보는 이 PC에 보관하며 iPhone에 전달하지 않음.</small></p></section><section><h2>3. iPhone 연결</h2><p>PC와 iPhone을 신뢰할 수 있는 같은 Wi-Fi에 연결함. iPhone의 Pickwise → 설정에서 아래 코드를 입력함.</p><div class="code">${escape(pairing.code)}</div><p><small>코드는 10분 동안 한 번만 사용 가능함. 공유하지 않음. PC를 다시 실행하면 새 코드로 연결함.</small></p><button id="newcode">연결 코드 새로 발급</button><p><small>Windows의 사설 네트워크 방화벽에서 Node.js 연결 허용이 필요할 수 있음. 이 개발 버전의 PC–iPhone 구간은 로컬 HTTP이므로 공용 Wi-Fi에서 사용하지 않음.</small></p></section><section><h2>4. 사진 없는 AI 연결 시험</h2><p>계정 로그인만으로 AI 사용 성공이 확인되는 것은 아님. 이 버튼은 짧은 문장 1회만 요청하며 사진·대화·정리 기준을 전송하지 않음. 포함 사용량을 소량 사용함. 자동 재시도하지 않음.</p><label>앱에서 선택한 모델 이름 (선택사항)<br><input id="probeModel" placeholder="비우면 계정 가용 기본 모델"></label><p><button id="probe" ${!creditsConfirmed||!st.connected||!st.planEnabled?'disabled':''}>사진 없이 AI 연결 1회 시험</button></p><pre id="probeResult" style="white-space:pre-wrap;overflow-wrap:anywhere">${lastProbe?escape(lastProbe.message):'아직 시험하지 않았음.'}</pre><small>성공 시 같은 모델로 상담 → 사진 1~4장 순서로 확인함. 실패 시 HTTP·응답 종류·오류 코드만 전달하면 됨. 계정·토큰·연결 코드는 보내지 않음.</small></section><p id="message" role="status"></p><script nonce="${adminToken}">const csrf=${JSON.stringify(adminToken)};async function send(path,body){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Pickwise-Admin':csrf},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error);return d;}function message(e){document.getElementById('message').textContent=e.message||String(e);}document.getElementById('probe').onclick=async()=>{const button=document.getElementById('probe'),output=document.getElementById('probeResult');button.disabled=true;output.textContent='AI 연결 시험 중 (사진 없음, 요청 1회)…';try{const result=await send('/admin/probe',{model:document.getElementById('probeModel').value.trim()});output.textContent=result.message+' [model: '+result.model+']';}catch(e){output.textContent=e.message||String(e);}finally{button.disabled=!document.getElementById('credits').checked;}};document.getElementById('credits').onchange=async e=>{try{await send('/admin/credits',{confirmed:e.target.checked});document.getElementById('login').disabled=!e.target.checked;document.getElementById('probe').disabled=!e.target.checked;}catch(err){message(err);}};document.getElementById('login').onclick=async()=>{try{const d=await send('/admin/login',{account:document.getElementById('account').value});location.assign(d.url);}catch(e){message(e);}};document.getElementById('select').onclick=async()=>{try{await send('/admin/select',{account:document.getElementById('account').value});location.reload();}catch(e){message(e);}};document.getElementById('logout').onclick=async()=>{try{const d=await send('/admin/logout',{});alert(d.message);location.reload();}catch(e){message(e);}};document.getElementById('newcode').onclick=async()=>{try{await send('/admin/code',{});location.reload();}catch(e){message(e);}};</script></html>`;
 }
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  let cancel:AbortController|undefined;
  try{
   if(!isPrivate(req.socket.remoteAddress))throw new PublicError('같은 사설 네트워크에서만 연결할 수 있음.',403);
   const host=String(req.headers.host||''),port=(server.address() as {port:number}).port;
   const url=new URL(req.url||'/','http://127.0.0.1:'+port),origin=req.headers.origin;
   const loopback=isLocal(req.socket.remoteAddress)&&host==='127.0.0.1:'+port;
   const admin=url.pathname==='/'||url.pathname.startsWith('/admin/')||url.pathname==='/auth/callback';
   if(admin&&!loopback)throw new PublicError('로그인은 이 PC의 127.0.0.1 시작 페이지에서만 가능함.',403);
   if(origin){const u=new URL(origin);const allowed=admin?origin==='http://127.0.0.1:'+port:(u.protocol==='http:'&&(isPrivate(u.hostname)||u.hostname==='localhost')&&[String(port),'8081','19006','4173'].includes(u.port));if(!allowed)throw new PublicError('허용되지 않은 웹 출처임.',403);res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization, X-Pickwise-Admin');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');}
   if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
   if(req.method==='GET'&&url.pathname==='/'){res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${adminToken}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page());return;}
   if(req.method==='GET'&&url.pathname==='/auth/callback'){
    await accounts.callback(url.searchParams);modelCache=undefined;blocked='';res.writeHead(303,{Location:'/'});res.end();return;
   }
   if(req.method==='POST'&&url.pathname.startsWith('/admin/')){
    if(!equal(String(req.headers['x-pickwise-admin']||''),adminToken))throw new PublicError('PC 시작 페이지를 새로 열어 주세요.',403);
    const body=await readBody(req,5000);
    if(url.pathname==='/admin/probe'){
     if(!creditsConfirmed)throw new PublicError('먼저 추가 크레딧 사용 끄기를 확인해 주세요.',403);
     if(activeAbort)throw new PublicError('다른 분석·상담·시험을 진행 중임.',409);
     cancel=new AbortController();activeAbort=cancel;const controller=cancel;
     req.on('aborted',()=>controller.abort());res.on('close',()=>{if(!res.writableEnded)controller.abort();});
     try{
      const before=accounts.active()?.clientId,{account,models:catalog}=await models();
      if(controller.signal.aborted||before!==accounts.active()?.clientId||account.clientId!==before)throw new PublicError('연결 계정이 변경됐음.',409);
      const model=typeof body.model==='string'&&body.model?(catalog.find(m=>m.slug===body.model||m.display_name===body.model)?.slug||body.model):catalog.find(m=>m.slug==='gpt-5.6-luna')?.slug||catalog[0].slug;
      const result=await probeWithPlan(model,account.accessToken!,catalog,AbortSignal.any([controller.signal,AbortSignal.timeout(115000)]),fetcher);
      if(controller.signal.aborted)throw new PublicError('연결 시험을 중단했음.');
      lastProbe={...result,checkedAt:new Date().toISOString()};blocked='';json(res,lastProbe);return;
     }catch(e){lastProbe={ok:false,message:e instanceof PublicError?e.message:'연결 시험을 완료하지 못했음. 인터넷·PC 실행 상태를 확인해 주세요.',checkedAt:new Date().toISOString()};throw e;}
    }
    if(url.pathname==='/admin/credits'){creditsConfirmed=body.confirmed===true;if(!creditsConfirmed)activeAbort?.abort();json(res,{ok:true});return;}
    if(url.pathname==='/admin/login'){if(!creditsConfirmed)throw new PublicError('먼저 추가 크레딧 사용 끄기를 확인해 주세요.');activeAbort?.abort();json(res,{url:accounts.begin('http://127.0.0.1:'+port+'/auth/callback',typeof body.account==='string'&&body.account||undefined)});return;}
    if(url.pathname==='/admin/select'){activeAbort?.abort();await accounts.select(String(body.account));modelCache=undefined;blocked='';json(res,{ok:true});return;}
    if(url.pathname==='/admin/logout'){activeAbort?.abort();const revoked=await accounts.signOut();modelCache=undefined;sessions.clear();creditsConfirmed=false;json(res,{message:revoked?'이 PC의 ChatGPT 연결을 로그아웃했음.':'이 PC에서는 로그아웃했으나 원격 해제를 확인하지 못했음. ChatGPT 설정에서 Pickwise 연결도 해제해 주세요.'});return;}
    if(url.pathname==='/admin/code'){newCode();json(res,{ok:true});return;}
   }
   if(req.method==='POST'&&url.pathname==='/pair'){
    if(pairing.expiresAt<Date.now()||pairing.attempts>=5)throw new PublicError('연결 코드가 만료되었음. PC 시작 페이지에서 새로 발급해 주세요.',429);
    const body=await readBody(req,1000);pairing.attempts++;
    if(!equal(String(body.code||''),pairing.code))throw new PublicError('PC에 표시된 8자리 연결 코드를 확인해 주세요.',401);
    const token=secret();sessions.add(token);pairing.expiresAt=0;json(res,{token,status:status()});return;
   }
   const token=String(req.headers.authorization||'').replace(/^Bearer /,'');
   if(!sessions.has(token))throw new PublicError('PC 연결 코드가 필요하거나 연결이 만료되었음. 설정에서 새 코드로 연결해 주세요.',401);
   if(req.method==='GET'&&url.pathname==='/session'){json(res,status());return;}
   if(req.method==='GET'&&url.pathname==='/models'){json(res,{models:(await models()).models});return;}
   if(req.method==='POST'&&['/analyze','/coach'].includes(url.pathname)){
    if(!creditsConfirmed)throw new PublicError('PC 시작 페이지에서 추가 크레딧 사용 끄기를 확인해 주세요.',403);
    if(activeAbort)throw new PublicError('다른 분석·상담을 진행 중임. 완료 후 다시 시도해 주세요.',409);
    cancel=new AbortController();activeAbort=cancel;const controller=cancel;
    req.on('aborted',()=>controller.abort());res.on('close',()=>{if(!res.writableEnded)controller.abort();});
    const body=await readBody(req,url.pathname==='/coach'?120000:12000000),before=accounts.active()?.clientId;const {account,models:catalog}=await models();
    if(controller.signal.aborted||before!==accounts.active()?.clientId||account.clientId!==before)throw new PublicError('연결 계정이 변경되었음. 다시 분석해 주세요.',409);
    const invoke=url.pathname==='/coach'?coachWithPlan:analyzeWithPlan;
    const result=await invoke(body,account.accessToken!,catalog,AbortSignal.any([controller.signal,AbortSignal.timeout(115000)]),fetcher);
    if(controller.signal.aborted)throw new PublicError('분석을 중단했음.');blocked='';json(res,result);return;
   }
   throw new PublicError('지원하지 않는 요청임.',404);
  }catch(e){
   const known=e instanceof PublicError;const message=known?e.message:e instanceof Error&&e.name==='AbortError'?'분석을 중단했음.':'연결을 완료하지 못했음. PC 실행 창·인터넷·로그인 상태를 확인해 주세요.';
   if(known&&e.code==='subscription_sharing_usage_limit_exceeded')blocked=message;
   if(!res.destroyed&&!res.writableEnded){
    const status=known?Math.max(400,Math.min(599,e.status)):502;
    if(req.url?.startsWith('/auth/callback')&&isLocal(req.socket.remoteAddress)){res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><title>Pickwise 연결 확인</title><h1>연결을 완료하지 못했음</h1><p>'+escape(message)+'</p><a href="/">Pickwise PC 시작 페이지로 돌아가기</a></html>');}
    else json(res,{error:message,code:known?e.code:'bridge_error'},status);
   }
  }finally{if(cancel&&activeAbort===cancel)activeAbort=undefined;}
 });
 return {server,status,pairingCode:()=>pairing.code,close:()=>{activeAbort?.abort();server.close();}};
}
