import {randomBytes,randomUUID,createHash,createPublicKey,verify} from 'node:crypto';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {execFileSync} from 'node:child_process';

export const RESOURCE='https://api.openai.com/v1';
export const AUTH='https://auth.openai.com';
export const DIRECT_SCOPE='chatgpt.tokens.use.direct';
const scopes='openid profile email offline_access resource.invoke '+DIRECT_SCOPE;
export type Account={clientId:string;subject:string;email:string;accessToken?:string;refreshToken?:string;idToken?:string;expiresAt?:number;scopes:string[]};
type Vault={hostId:string;accounts:Account[];active?:string};
type Pending={state:string;nonce:string;verifier:string;redirectUri:string;expiresAt:number;account?:Account};
const random=()=>randomBytes(32).toString('base64url');
export type Fetch=typeof fetch;
export class PublicError extends Error{constructor(message:string,public status=400,public code=''){super(message);}}
const offline=()=>new PublicError('OpenAI 연결을 완료하지 못했음. 인터넷 연결을 확인하고 다시 시도해 주세요.',502);
function secureUrl(value:unknown){const u=new URL(String(value));if(u.protocol!=='https:'||u.origin!==AUTH)throw new PublicError('OpenAI 인증 설정을 확인하지 못했음.',502);return u.toString();}
function encodeVault(text:string,decode=false){
 if(process.platform!=='win32')return text;
 // DPAPI CurrentUser: secrets travel on stdin, never command arguments or logs.
 const operation=decode?'Unprotect':'Protect';
 const command="[Console]::InputEncoding=[System.Text.UTF8Encoding]::new($false); [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); "+(decode?"$b=[Convert]::FromBase64String($s); ":"$b=[Text.Encoding]::UTF8.GetBytes($s); ")+"$r=[System.Security.Cryptography.ProtectedData]::"+operation+"($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); "+(decode?"[Console]::Out.Write([Text.Encoding]::UTF8.GetString($r))":"[Console]::Out.Write([Convert]::ToBase64String($r))");
 try{return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{input:text,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe']});}catch{throw new PublicError('Windows 보안 저장소에 접근하지 못했음. 같은 Windows 사용자로 실행해 주세요.',500);}
}
export async function verifyIdentity(jwt:string,clientId:string,nonce:string|undefined,fetcher:Fetch=fetch){
 if(typeof jwt!=='string'||jwt.length>30000)throw new PublicError('OpenAI 계정 인증 정보를 확인하지 못했음.');
 const parts=jwt.split('.');if(parts.length!==3)throw new PublicError('인증 토큰 형식이 잘못됨.');
 const header=JSON.parse(Buffer.from(parts[0],'base64url').toString()),claims=JSON.parse(Buffer.from(parts[1],'base64url').toString());
 if(!['RS256','ES256','EdDSA'].includes(header.alg)||typeof header.kid!=='string')throw new PublicError('지원하지 않는 인증 서명임.');
 const discovery=await fetcher(AUTH+'/.well-known/openid-configuration',{redirect:'error',signal:AbortSignal.timeout(15000)});if(!discovery.ok)throw offline();
 const meta=await discovery.json();if(meta.issuer!==AUTH)throw new PublicError('인증 발급자를 확인하지 못했음.');
 const response=await fetcher(secureUrl(meta.jwks_uri),{redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw offline();
 const jwks=await response.json(),key=jwks.keys?.find((k:Record<string,unknown>)=>k.kid===header.kid&&(!k.use||k.use==='sig')&&(!k.alg||k.alg===header.alg));
 if(!key)throw new PublicError('인증 서명 키를 확인하지 못했음.');
 const publicKey=createPublicKey({key,format:'jwk'});
 const valid=verify(header.alg==='EdDSA'?null:'sha256',Buffer.from(parts[0]+'.'+parts[1]),header.alg==='ES256'?{key:publicKey,dsaEncoding:'ieee-p1363'}:publicKey,Buffer.from(parts[2],'base64url'));
 const now=Date.now()/1000,aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!valid||claims.iss!==AUTH||!aud.includes(clientId)||(aud.length>1&&claims.azp!==clientId)||typeof claims.exp!=='number'||claims.exp<=now||typeof claims.sub!=='string'||!claims.sub||(nonce!==undefined&&claims.nonce!==nonce)||(claims.iat&&claims.iat>now+60)||(claims.nbf&&claims.nbf>now+60))throw new PublicError('계정 인증 검증에 실패했음. 다시 로그인해 주세요.',401);
 return {subject:claims.sub as string,email:typeof claims.email==='string'?claims.email.slice(0,200):'ChatGPT 계정'};
}
export class OAuthAccounts{
 vault!:Vault;pending?:Pending;private refreshFlight?:Promise<Account>;private saveFlight=Promise.resolve();
 constructor(public directory=join(process.env.LOCALAPPDATA||join(homedir(),'.config'),'Pickwise'),private fetcher:Fetch=fetch){}
 private filename(){return join(this.directory,process.platform==='win32'?'accounts.dpapi':'accounts.json');}
 async load(){
  await mkdir(this.directory,{recursive:true,mode:0o700});
  try{this.vault=JSON.parse(encodeVault(await readFile(this.filename(),'utf8'),true));if(!this.vault.hostId||!Array.isArray(this.vault.accounts))throw new Error('invalid');}
  catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw new PublicError('저장된 ChatGPT 연결을 읽지 못했음. 기존 인증 파일을 보존한 채 앱을 종료함.',500);this.vault={hostId:'urn:uuid:'+randomUUID(),accounts:[]};await this.save();}
 }
 async save(){const snapshot=JSON.stringify(this.vault);this.saveFlight=this.saveFlight.catch(()=>{}).then(async()=>{const temp=this.filename()+'.'+randomBytes(6).toString('hex')+'.tmp';await writeFile(temp,encodeVault(snapshot),{mode:0o600});await rename(temp,this.filename());});await this.saveFlight;}
 active(){return this.vault.accounts.find(a=>a.clientId===this.vault.active);}
 publicAccounts(){return this.vault.accounts.map((a,i)=>({id:a.clientId,label:(i+1)+'. '+a.email,active:a.clientId===this.vault.active,signedIn:!!a.refreshToken}));}
 async select(id:string){if(!this.vault.accounts.some(a=>a.clientId===id))throw new PublicError('저장한 계정을 찾지 못했음.');this.vault.active=id;await this.save();}
 begin(redirectUri:string,id?:string){
  const account=id?this.vault.accounts.find(a=>a.clientId===id):undefined;if(id&&!account)throw new PublicError('저장한 계정이 없음.');
  const p:Pending={state:random(),nonce:random(),verifier:randomBytes(64).toString('base64url'),redirectUri,expiresAt:Date.now()+600000,account};this.pending=p;
  const u=new URL(AUTH+'/api/accounts/authorize');
  const params:Record<string,string>={client_id:account?.clientId||'dynamic_agent_client',ext_agent_host_id:this.vault.hostId,response_type:'code',redirect_uri:redirectUri,scope:scopes,resource:RESOURCE,state:p.state,nonce:p.nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(p.verifier).digest('base64url')};
  if(!account)params.agent_name_hint='Pickwise';
  else{if(account.idToken)params.id_token_hint=account.idToken;params.login_hint=account.email;}
  Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return u.toString();
 }
 private async token(fields:Record<string,string>){
  const response=await this.fetcher(AUTH+'/api/accounts/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,resource:RESOURCE}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const data=await response.json();
  if(!response.ok){const code=typeof data.error==='string'?data.error:data.error?.code||'';throw new PublicError('ChatGPT 로그인을 갱신하지 못했음. PC에서 다시 연결해 주세요.',response.status===400?401:response.status,code);}
  if(typeof data.access_token!=='string'||!data.access_token||typeof data.expires_in!=='number'||data.expires_in<=0)throw new PublicError('인증 응답이 불완전함.',502);return data;
 }
 async callback(params:URLSearchParams){
  const p=this.pending;
  if(!p||p.expiresAt<Date.now()||params.get('state')!==p.state)throw new PublicError('로그인 요청이 만료되었거나 일치하지 않음. PC 시작 화면에서 다시 로그인해 주세요.',401);
  this.pending=undefined;
  if(params.get('error'))throw new PublicError('ChatGPT 연결 승인이 취소되었음. 필요한 경우 다시 로그인해 주세요.');
  const issued=params.get('client_id'),clientId=p.account?.clientId||issued;
  if(!clientId||clientId==='dynamic_agent_client'||(p.account&&issued&&issued!==clientId)||!params.get('code'))throw new PublicError('계정 등록 응답이 올바르지 않음.');
  // Retain issued registration even if the code exchange subsequently fails.
  let record=p.account;
  if(!record){record={clientId,subject:'',email:'등록 중인 ChatGPT 계정',scopes:[]};this.vault.accounts.push(record);await this.save();}
  const data=await this.token({grant_type:'authorization_code',client_id:clientId,code:params.get('code')!,code_verifier:p.verifier,redirect_uri:p.redirectUri});
  const identity=await verifyIdentity(data.id_token,clientId,p.nonce,this.fetcher);
  if(record.subject&&record.subject!==identity.subject)throw new PublicError('이전에 연결한 계정과 다름. 다른 계정 추가를 사용해 주세요.',401);
  Object.assign(record,identity,{accessToken:data.access_token,refreshToken:data.refresh_token,idToken:data.id_token,expiresAt:Date.now()+data.expires_in*1000,scopes:String(data.scope||'').split(' ')});
  this.vault.active=clientId;await this.save();return record;
 }
 async access():Promise<Account>{
  const account=this.active();if(!account?.accessToken||!account.scopes.includes(DIRECT_SCOPE))throw new PublicError('PC에서 ChatGPT 로그인 후 요금제 사용을 승인해 주세요.',401);
  if((account.expiresAt||0)>Date.now()+60000)return {...account};
  if(!this.refreshFlight)this.refreshFlight=this.refresh(account).finally(()=>{this.refreshFlight=undefined;});return this.refreshFlight;
 }
 private async refresh(a:Account){
  if(!a.refreshToken)throw new PublicError('PC에서 ChatGPT에 다시 로그인해 주세요.',401);
  try{
   const d=await this.token({grant_type:'refresh_token',client_id:a.clientId,refresh_token:a.refreshToken});
   if(d.id_token){const id=await verifyIdentity(d.id_token,a.clientId,undefined,this.fetcher);if(id.subject!==a.subject)throw new PublicError('갱신된 계정이 일치하지 않음.',401);}
   const nextScopes=d.scope?String(d.scope).split(' '):a.scopes;
   if(!nextScopes.includes(DIRECT_SCOPE))throw new PublicError('요금제 사용 승인이 필요함. PC에서 다시 연결해 주세요.',401);
   // Logout/account switches cannot be undone by a refresh that was already running.
   if(this.active()!==a||!a.refreshToken)throw new PublicError('연결 계정이 변경되었음.');
   Object.assign(a,{accessToken:d.access_token,refreshToken:d.refresh_token||a.refreshToken,idToken:d.id_token||a.idToken,expiresAt:Date.now()+d.expires_in*1000,scopes:nextScopes});await this.save();return {...a};
  }catch(e){if(e instanceof PublicError&&['invalid_grant','invalid_refresh_token','token_expired','refresh_token_expired','refresh_token_invalidated','refresh_token_reused'].includes(e.code)){delete a.accessToken;delete a.refreshToken;delete a.idToken;await this.save();}throw e;}
 }
 async signOut(){
  const a=this.active();this.pending=undefined;if(!a)return true;
  const token=a.refreshToken;delete a.accessToken;delete a.refreshToken;delete a.idToken;a.scopes=[];await this.save();
  if(!token)return true;
  try{
   const discovery=await this.fetcher(AUTH+'/.well-known/openid-configuration',{redirect:'error',signal:AbortSignal.timeout(10000)});if(!discovery.ok)return false;
   const meta=await discovery.json();const r=await this.fetcher(secureUrl(meta.revocation_endpoint),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token,token_type_hint:'refresh_token',client_id:a.clientId}),redirect:'error',signal:AbortSignal.timeout(10000)});return r.status===200;
  }catch{return false;}
 }
}
