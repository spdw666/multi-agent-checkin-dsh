import {desktopProvider,desktopProviderKinds,videoDailyProviderKinds} from './provider-registry.mjs';
import {resolveFreeCredential} from './free-providers.mjs';
import {bigModelCredential} from './bigmodel.mjs';
import {readFile, stat, access, open, unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {join, dirname, resolve} from 'node:path';
import {homedir, userInfo} from 'node:os';
import {createHash,createDecipheriv} from 'node:crypto';
import {AppError, rememberSecret, readJson, hash,atomicJson} from './util.mjs';
import {projectRoot} from './config.mjs';
import {parseTraeStorageDocument, readTraeIdentity} from '../vendor/trae-core.mjs';
import {decryptElectronJson} from './windows-crypto.mjs';
import {parseMiniMaxCredential} from './minimax.mjs';
import {refreshQwenSession} from './qwenwork.mjs';
import {readMiniMaxDesktop,miniMaxRuntimeDir} from './minimax-desktop.mjs';
import {refreshWorkBuddyCredential,workBuddyEdition,workBuddyExpiry} from './workbuddy-auth.mjs';
export function jwtClaims(token) {try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())}catch{return {}}}
async function firstExisting(paths) {for(const p of paths){if(!p)continue;try{await access(p);return p}catch{}}throw new AppError('Local credential file not found',401,'credential_missing');}
function appData() {return process.env.APPDATA??(process.platform==='darwin'?join(homedir(),'Library/Application Support'):join(homedir(),'.config'));}
function localData(){return process.env.LOCALAPPDATA??(process.platform==='darwin'?join(homedir(),'Library/Application Support'):join(homedir(),'.local/share'));}
export async function resolveCredentialFile(account,config) {
  const explicit=account.credentials?.file;
  if(explicit&&explicit!=='auto')return config.path(explicit);
  if(account.platform==='nvidia')return join(homedir(),'.ai-credit-gateway/nvidia/credential.json');
  if(account.platform==='workbuddy')return firstExisting([process.env.WORKBUDDY_AUTH_FILE,join(localData(),'CodeBuddyExtension/Data/Public/auth/workbuddy-desktop.info'),join(homedir(),'.local/share/CodeBuddyExtension/Data/Public/auth/Tencent-Cloud.coding-copilot.info')]);
  if(account.platform==='trae'){
    const names={cn:['Trae CN','trae-cn'],solo:['TRAE SOLO CN','trae-solo-cn'],sg:['Trae','trae'], 'solo-sg':['TRAE SOLO','trae-solo']}[account.edition??'cn'];
    return firstExisting(names.map(name=>join(appData(),name,'User/globalStorage/storage.json')));
  }
  if(account.platform==='qwenwork')return firstExisting([join(appData(),'QwenWorkCN/auth-v2.dat'),join(appData(),'QwenWork/auth-v2.dat'),join(appData(),'QwenWorkCN/auth.dat'),join(appData(),'QwenWork/auth.dat')]);
  if(account.platform==='zcode')return firstExisting([join(homedir(),'.zcode/v2/credentials.json')]);
  if(account.platform==='minimax'&&account.credentials?.kind==='desktop')return firstExisting([join(miniMaxRuntimeDir(account,config),'auth/prod',account.region==='intl'?'en':'cn','mcode-public/auth.json')]);
  throw new AppError('Configure an account-specific credentials file',401,'credential_missing');
}
export async function resolveWorkBuddyExecutable(account,config) {
  const value=account.credentials.executable;
  if(value&&value!=='auto')return config.path(value);
  return firstExisting([process.env.WORKBUDDY_APP_EXECUTABLE,process.env.WORKBUDDY_EXE,join(localData(),'Programs/WorkBuddy/WorkBuddy.exe'), ...(process.platform==='win32'?['D:/workbuddy/WorkBuddy.exe']:[]),...(process.platform==='darwin'?['/Applications/WorkBuddy.app/Contents/MacOS/Electron']:[])]);
}
export function runNativeHelper(executable,value,{timeout=12000}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,[join(projectRoot,'vendor/wb-auth-helper.cjs')],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,stdio:['pipe','pipe','pipe']});
    let result=Buffer.alloc(0), settled=false;
    const fail=(code)=>{if(settled)return;settled=true;clearTimeout(timer);child.kill();reject(new AppError(`WorkBuddy credential helper: ${code}`,401,code));};
    const timer=setTimeout(()=>fail('helper_timeout'),timeout);
    child.on('error',()=>fail('helper_start_failed'));
    child.stdout.on('data',chunk=>{result=Buffer.concat([result,chunk]);if(result.length>65536)fail('helper_output_limit');});
    child.stderr.on('data',()=>{}); // Never copy raw runtime stderr to a public diagnostic.
    child.on('close',()=>{
      if(settled)return;settled=true;clearTimeout(timer);
      try {const response=JSON.parse(result.toString('utf8'));result.fill(0);
        if(!response.ok||typeof response.accessToken!=='string')throw new AppError(`WorkBuddy credential helper: ${response.reason??'invalid_response'}`,401,'credential_decrypt_failed');
        resolve(response.accessToken);
      }catch(e){reject(e instanceof AppError?e:new AppError('Invalid credential helper response',401,'credential_decrypt_failed'));}
    });
    child.stdin.on('error',()=>fail('helper_input_failed'));
    child.stdin.end(JSON.stringify({version:1,operation:'decrypt',value}));
  });
}
export class CredentialManager {
  constructor(config,ledger){this.config=config;this.ledger=ledger;this.cache=new Map();this.flights=new Map();this.flightOptions=new Map();}
  account(id) {const a=this.config.value.accounts.find(a=>a.id===id);if(!a||a.enabled===false)throw new AppError('Account missing or disabled',400,'account_disabled');return a;}
  // Internal scheduler hint. Never resolve/renew/decrypt/bind a credential just
  // to notice that its original client has written a different login record.
  async sourceVersion(id) {
    try {
      const account=this.account(id);
      if(!desktopProviderKinds.has(account.platform))return null;
      const provider=await desktopProvider(account.platform);
      if(typeof provider.credentialSourceVersion!=='function')return null;
      const version=await provider.credentialSourceVersion(account,this.config);
      return typeof version==='string'&&version.length>0&&version.length<=256?version:null;
    } catch {return null;}
  }
  async resolve(id,{force=false,renew=false,rejectedAccessToken}={}) {
    const account=structuredClone(this.account(id));
    const source=hash(JSON.stringify(account)),options={force,renew,rejectedAccessToken,source};
    if(force)this.cache.delete(id);
    if(this.flights.has(id)){
      const flight=this.flights.get(id),active=this.flightOptions.get(id);
      // A normal read cannot satisfy a 401 renewal or a forced fresh read.
      // Queue the stronger request, then re-enter so all waiters share one
      // upgrade instead of racing refresh-token rotation against each other.
      if(active&&(active.source!==source||renew&&!active.renew||force&&!active.force&&!active.renew||renew&&rejectedAccessToken!==undefined&&active.renew&&active.rejectedAccessToken!==rejectedAccessToken)){
        await flight.catch(()=>{});
        return this.resolve(id,{force,renew,rejectedAccessToken});
      }
      return flight;
    }
    const p=this.read(account,{renew,rejectedAccessToken}).catch(e=>{if(/^(codearts|raccoon)_refresh_source_changed$/.test(e.code??''))return this.read(account,{renew,rejectedAccessToken});if(account.platform==='qwenwork'&&e.code==='credential_expired')return this.refreshQwen(id);throw e;}).finally(()=>{if(this.flights.get(id)===p){this.flights.delete(id);this.flightOptions.delete(id);}});this.flights.set(id,p);this.flightOptions.set(id,options);return p;
  }
  async read(account,{renew=false,rejectedAccessToken}={}) {
    if(account.platform==='freeapi'){const c=await resolveFreeCredential(account,this.config),binding=this.ledger.bind(account.id,'freeapi',c.principal);if(!binding.ok)throw new AppError('Provider credential identity changed; rebind this account',409,'principal_changed');return {...c,principalHash:binding.fingerprint};}
    if(desktopProviderKinds.has(account.platform)){
      const p=await desktopProvider(account.platform),c=await p.resolve(account,this.config);
      for(const value of [c?.accessToken,c?.apiKey,c?.token,c?.refreshToken,c?.accessKey,c?.secretKey,c?.securityToken])if(typeof value==='string'&&value)rememberSecret(value);
      if(!c||typeof c.accessToken!=='string'||!c.accessToken||!c.principal)throw new AppError('桌面账号登录态待就绪',401,'credential_missing');
      const binding=this.ledger.bind(account.id,account.platform,c.principal);if(!binding.ok)throw new AppError('桌面账号已切换，请重新绑定此账号',409,'principal_changed');
      // 2026-11-26：视频类账号的 expiresAtMs 记的是**浏览器 cookie 的 expirationDate**，
      // 与 accessToken 的 JWT exp 能差十天（hailuo：cookie 11-26 到期、JWT 12-06 才到期，
      // 上游实测仍回 200 并返回真实 userInfo）。在这一层按 cookie 期限拦死，
      // 会让一个仍有效的会话连 provider 都走不到。过期判定交给视频 provider（它读 JWT exp）。
      if(!videoDailyProviderKinds.has(account.platform)&&Number.isFinite(c.expiresAtMs)&&c.expiresAtMs<=Date.now())throw new AppError('桌面登录态已过期，请在原客户端续期',401,'credential_expired');
      return {...c,principalHash:binding.fingerprint};
    }
    const file=await resolveCredentialFile(account,this.config);const info=await stat(file).catch(e=>{if(account.platform==='nvidia')throw new AppError('NVIDIA API Key 待填入本机凭据文件',401,'nvidia_credential_missing');if(account.platform==='minimax')throw new AppError('MiniMax Code 登录态待导入本机凭据文件',401,'minimax_login_required');throw e});
    const fingerprint=hash(JSON.stringify(account.credentials)+file+info.mtimeMs+info.size);
    let credential=account.platform==='minimax'&&account.credentials.kind==='desktop'||renew?undefined:this.cache.get(account.id)?.fingerprint===fingerprint?this.cache.get(account.id).credential:undefined;
    if(account.platform==='workbuddy'&&Number.isFinite(credential?.expiresAtMs)&&credential.expiresAtMs<=Date.now()+60000)credential=undefined;
    if(!credential) {
      if(account.platform==='minimax') {
        const raw=await readJson(file).catch(()=>{throw new AppError('MiniMax Code 登录态待导入本机凭据文件',401,'minimax_login_required')});
        credential=account.credentials.kind==='desktop'?await readMiniMaxDesktop(file,account,this.config):{...parseMiniMaxCredential(raw),filePath:file};
      }else if(account.platform==='nvidia'){
        const raw=await readJson(file).catch(()=>{throw new AppError('NVIDIA 本机凭据应为有效 JSON',401,'nvidia_credential_missing')});
        const key=raw.apiKey??raw.accessToken;rememberSecret(key);
        if(typeof key!=='string'||!/^nvapi-[A-Za-z0-9_-]{20,}$/.test(key))throw new AppError('NVIDIA API Key 待填入本机凭据文件',401,'nvidia_credential_missing');
        credential={accessToken:key,principal:typeof raw.principal==='string'&&raw.principal.trim()?raw.principal:hash(key),proxyUrl:raw.proxyUrl,source:'local-config',filePath:file};
      }else if(account.platform==='bigmodel'){credential={...bigModelCredential(await readJson(file),account.id),filePath:file};}else if(account.credentials.kind==='file') {
        let raw=await readJson(file);if(account.platform==='workbuddy')raw=await this.renewOwnedWorkBuddy(account,file,raw,{renew,rejectedAccessToken});credential={...raw,accessToken:raw.accessToken??raw.token,principal:raw.principal??raw.uid??raw.userId??jwtClaims(raw.accessToken??raw.token??'').sub,expiresAtMs:raw.expiresAtMs??jwtClaims(raw.accessToken??raw.token??'').exp*1000,source:'local-config',filePath:file};
      }else if(account.platform==='workbuddy') {
        const raw=await readJson(file);let accessToken=raw.auth?.accessToken;
        if(typeof accessToken==='object')accessToken=await runNativeHelper(await resolveWorkBuddyExecutable(account,this.config),accessToken);
        let refreshToken=raw.auth?.refreshToken??'';
        if(refreshToken&&typeof refreshToken==='object'){try{refreshToken=await runNativeHelper(await resolveWorkBuddyExecutable(account,this.config),refreshToken);}catch{refreshToken='';}}
        if(typeof refreshToken!=='string')refreshToken='';if(refreshToken)rememberSecret(refreshToken);
        const domain=raw.auth?.domain??'www.workbuddy.cn';
        credential={accessToken,refreshToken,uid:String(raw.account?.uid??''),principal:String(raw.account?.uid??''),domain,edition:account.edition??(/workbuddy\.ai$/i.test(domain)?'ai':'cn'),expiresAtMs:raw.auth?.expiresAt??jwtClaims(accessToken??'').exp*1000,profileRaw:raw.account,source:'desktop',filePath:file};
      }else if(account.platform==='trae') {
        const text=await readFile(file,'utf8');const raw=parseTraeStorageDocument(text);
        credential={accessToken:raw.token??raw.accessToken,refreshToken:'',userId:String(raw.userId??''),principal:String(raw.userId??''),host:raw.host??'',userRegion:raw.userRegion?.region??raw.userRegion,edition:account.edition??'cn',expiresAtMs:typeof raw.expiredAt==='string'?Date.parse(raw.expiredAt):(raw.expiredAt<1e12?raw.expiredAt*1000:raw.expiredAt),source:'desktop',filePath:file};
        credential.identity=await readTraeIdentity({path:file,edition:credential.edition,source:'desktop'});
      }else if(account.platform==='zcode') {
        const raw=await readJson(file);let token=raw.zcodejwttoken;
        if(token?.startsWith('enc:v1:')) {
          const [iv,tag,ct]=token.slice(7).split('.').map(v=>Buffer.from(v,'base64url'));
          const key=createHash('sha256').update(process.env.ZCODE_CREDENTIAL_SECRET??`zcode-credential-fallback:${process.platform}:${homedir()}:${userInfo().username}`).digest();
          try {const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);token=Buffer.concat([decipher.update(ct),decipher.final()]).toString('utf8');}finally{key.fill(0)}
        }
        const claims=jwtClaims(token??'');credential={accessToken:token,principal:String(claims.user_id??claims.sub??''),expiresAtMs:claims.exp*1000,source:'desktop',filePath:file};
        const nativeState=await readJson(join(dirname(file),'telemetry-state.json')).catch(()=>({}));credential.identity={deviceId:nativeState.deviceMid};
      }else if(account.platform==='qwenwork') {
        let raw=await decryptElectronJson(file,join(dirname(file),'Local State'));
        const owned=await readJson(join(this.config.dataDir,'accounts',account.id,'qwenwork-session.json')).catch(()=>null);
        if(owned?.sourceFingerprint===fingerprint&&Date.parse(owned.expiresAt)>Date.now())raw=owned;
        credential={accessToken:raw.token,principal:raw.user?.id,expiresAtMs:Date.parse(raw.expiresAt),user:raw.user,source:'desktop',filePath:file};
        if(raw.user?.isBiz!==false)throw new AppError('QwenWork account is not explicitly in personal mode; switch to 我的 AI 团队 in the client',409,'qwenwork_personal_scope_required');
        if(account.personalTeamId&&raw.user?.teamId!==account.personalTeamId)throw new AppError('QwenWork team differs from configured personalTeamId',409,'qwenwork_team_mismatch');
      }else throw new AppError('MiniMax needs persisted browser login state; no desktop credentials configured',401,'browser_login_required');
      if(typeof credential.accessToken!=='string'||!credential.accessToken||!credential.principal)throw new AppError('Credential lacks token or stable account identity',401,'invalid_credentials');
      rememberSecret(credential.accessToken);this.cache.set(account.id,{fingerprint,credential});
    }
    const binding=this.ledger.bind(account.id,account.platform,credential.principal);
    if(!binding.ok)throw new AppError('Desktop account changed; explicitly rebind this account before using it',409,'principal_changed');
    // 2026-12-15：expiresAtMs 只说明「导入时上游报告的期限」，不是令牌死亡的证据。
    // 豆包 vault 记 2026-12-13 到期，但 12-15 实测 /alice/* 全部 200、当天签到 200 分、历史 17 天连续——
    // 纯本地按这个字段拦死，会让一个仍然可用的会话连 provider 都走不到（与 2026-11-26 视频站同一类误判）。
    // 豆包的死活由 doubaoHealth 的真实请求决定：上游 401 会如实抛错，不需要本地猜。
    const selfVerifyingExpiry=new Set(['doubao']);
    if(!selfVerifyingExpiry.has(account.platform)&&Number.isFinite(credential.expiresAtMs)&&credential.expiresAtMs<=Date.now())throw new AppError('Desktop token expired; reopen the client to renew login, then recheck',401,'credential_expired');
    return {...credential,principalHash:binding.fingerprint};
  }
  async readWorkBuddyNative(account,{principal,edition}={}) {
    const nativeAccount={...account,id:'native-login-read',edition:undefined,credentials:{...account.credentials,kind:'desktop',file:'auto'}};
    const file=await resolveCredentialFile(nativeAccount,this.config),info=await stat(file);
    if(info.size>2097152)throw new AppError('WorkBuddy 原生登录文件过大，等待核验',413,'wb_native_source_invalid');
    const before=await readFile(file),document=JSON.parse(before.toString('utf8').replace(/^\uFEFF/,''));
    // Skip unrelated saved accounts before invoking the native decrypt helper.
    // The helper remains read-only; this independent manager has no real ledger.
    if(String(document.account?.uid??'')!==principal||workBuddyEdition({domain:document.auth?.domain})!==edition)return null;
    nativeAccount.credentials.file=file;
    const reader=new CredentialManager(this.config,{bind:(_id,platform,value)=>({ok:true,fingerprint:hash(platform+'\0'+value)})});
    const credential=await reader.read(nativeAccount);
    if(hash(await readFile(file))!==hash(before))throw Object.assign(new AppError('WorkBuddy 原生登录已更新，等待重新读取',409,'wb_native_source_changed'),{beforeSubmission:true,retryable:true});
    return {credential,source:{file,fingerprint:hash(before)}};
  }
  async verifiedNativeWorkBuddy(account,file,raw) {
    const principal=String(raw.principal??raw.uid??raw.userId??jwtClaims(raw.accessToken??raw.token??'').sub??''),edition=workBuddyEdition(account);
    if(!principal||workBuddyEdition(raw)!==edition)return null;
    const assertBinding=()=>{const bound=this.ledger?.principalHash?.(account.id);if(bound&&bound!==hash('workbuddy\0'+principal))throw new AppError('WorkBuddy 原生恢复与已绑定账号不符',409,'principal_changed');};
    assertBinding();
    let candidate;
    try {candidate=await (this.workbuddyNativeRead??this.readWorkBuddyNative.bind(this))(account,{principal,edition});}
    catch(error){if(error.code==='wb_native_source_changed')throw error;return null;}
    const native=candidate?.credential,source=candidate?.source;
    const nativePrincipal=String(native?.principal??native?.uid??''),expiry=workBuddyExpiry(native??{});
    if(!native||nativePrincipal!==principal||native.uid!=null&&String(native.uid)!==principal||workBuddyEdition(native)!==edition||typeof native.accessToken!=='string'||!native.accessToken||native.accessToken===(raw.accessToken??raw.token)||!Number.isFinite(expiry)||expiry<=Date.now()+5000)return null;
    if(!source||typeof source.file!=='string'||resolve(source.file)===resolve(file)||typeof source.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(source.fingerprint))return null;
    const assertSource=async()=>{
      let actual;try{actual=hash(await readFile(source.file));}catch{}
      if(actual!==source.fingerprint)throw Object.assign(new AppError('WorkBuddy 原生登录已更新，等待重新读取',409,'wb_native_source_changed'),{beforeSubmission:true,retryable:true});
    };
    await assertSource();
    const verify=this.workbuddyNativeVerify??(async credential=>{
      const {fetchWorkBuddyCreditDetails}=await import('./workbuddy-resources.mjs');
      await fetchWorkBuddyCreditDetails(credential,{signal:AbortSignal.timeout(20000)});
      return {authenticated:true};
    });
    const verified=await verify(native,{account});
    if(verified?.authenticated!==true)throw new AppError('WorkBuddy 原生登录尚未获官方核验',502,'wb_native_verification_unconfirmed');
    await assertSource();
    assertBinding();
    if(expiry<=Date.now()+5000)throw new AppError('WorkBuddy 原生登录在核验期间到期',401,'wb_native_credential_expired');
    return {native,expiry,assertSource,assertBinding};
  }
  async renewOwnedWorkBuddy(account,file,raw,{renew=false,rejectedAccessToken}={}) {
    // Only gateway-owned account snapshots are writable. A native auth file or
    // an arbitrary user-selected JSON remains read-only, even if it has an RT.
    const owned=this.config.dataDir&&resolve(file)===resolve(this.config.dataDir,'accounts',account.id,'workbuddy-session.json');
    const expiry=raw.expiresAtMs??jwtClaims(raw.accessToken??raw.token??'').exp*1000;
    if(!owned||!renew&&(!Number.isFinite(expiry)||expiry>Date.now()+60000))return raw;
    // A delayed 401 for the previous token must not rotate the newly recovered
    // session. This comparison stays in memory and is never written to receipts.
    if(renew&&typeof rejectedAccessToken==='string'&&rejectedAccessToken&&(raw.accessToken??raw.token)!==rejectedAccessToken)return raw;
    const stateFile=file+'.refresh-state.json',fingerprint=auth=>hash(JSON.stringify([auth.principal??auth.uid,auth.accessToken??auth.token,auth.refreshToken]));
    const sourceFingerprint=fingerprint(raw),snapshotFingerprint=hash(JSON.stringify(raw)),now=Date.now();
    const blocked=state=>state?.sourceFingerprint===sourceFingerprint&&['pending','unconfirmed','rejected','deferred'].includes(state.status)&&(!state.retryAt||now<state.retryAt);
    const failure=state=>Object.assign(new AppError(state.status==='deferred'?'WorkBuddy 续期暂时限流，等待自动重试':state.status==='rejected'?'WorkBuddy 登录凭据已到期，请重新登录':'WorkBuddy 续期结果待核验，等待本机新登录态',state.status==='deferred'?429:state.status==='rejected'?401:503,state.status==='deferred'?'wb_refresh_rate_limited':state.status==='rejected'?'wb_refresh_login_required':'wb_refresh_unconfirmed'),{retryAt:state.retryAt,loginRequired:state.status==='rejected'});
    let lock;try{lock=await open(stateFile+'.lock','wx',0o600);}catch{throw new AppError('WorkBuddy 登录续期正在处理',409,'wb_refresh_pending');}
    try{
      const latest=await readJson(file);
      if(hash(JSON.stringify(latest))!==snapshotFingerprint)return latest; // any concurrent snapshot edit wins
      // A verified same-account native login takes precedence over an old RT
      // rejection/unknown marker. Never consume the old rotating token to import it.
      const candidate=await this.verifiedNativeWorkBuddy(account,file,latest);
      if(candidate){
        await candidate.assertSource();
        const current=await readJson(file);
        if(hash(JSON.stringify(current))!==snapshotFingerprint)return current;
        candidate.assertBinding();
        const {native}=candidate,edition=workBuddyEdition(account);
        const next={...current,managedBy:'ai-credit-gateway',platform:'workbuddy',credentialVersion:1,credentialOwner:'desktop',renewable:false,accessToken:native.accessToken,token:undefined,
          refreshToken:typeof native.refreshToken==='string'?native.refreshToken:'',refreshExpiresAtMs:native.refreshToken?native.refreshExpiresAtMs:undefined,
          principal:current.principal??native.principal,uid:native.uid??native.principal,domain:native.domain??(edition==='ai'?'www.workbuddy.ai':'www.workbuddy.cn'),edition,
          expiresAtMs:candidate.expiry,enterpriseId:native.enterpriseId,profileRaw:native.profileRaw??current.profileRaw,updatedAt:new Date().toISOString(),nativeRecoveredAt:new Date().toISOString()};
        await atomicJson(file,next);
        await atomicJson(stateFile,{sourceFingerprint:fingerprint(next),status:'complete',completedAt:Date.now(),source:'same_principal_native_login'});
        return next;
      }
      // Desktop-derived WorkBuddy logins are READ-ONLY here. WorkBuddy rotates refresh tokens
      // on use: refreshing a copy inherited from the desktop client revokes the client's own
      // refresh token and signs the official app out (community: dsh-connect-workbuddy#451,
      // dsh-workbuddy-bridge#59 "两个客户端抢刷同一个 refresh token"). A newer same-account
      // native login was already adopted above; otherwise never call the refresh endpoint.
      const desktopOwned=latest.credentialOwner==='desktop'||Boolean(latest.nativeRecoveredAt)||latest.renewable===false;
      if(desktopOwned){
        const e=new AppError('WorkBuddy 桌面端凭据为只读（网关不续期，避免与官方客户端互踢登录）；请在 WorkBuddy 客户端重新登录后重试',401,'wb_refresh_login_required');
        e.loginRequired=true;e.desktopCredentialReadOnly=true;throw e;
      }
      if(!latest.refreshToken)return latest;
      let state;try{state=await readJson(stateFile);}catch(e){if(e.code!=='ENOENT')throw e;}
      if(blocked(state)){if(!renew&&expiry>now+5000)return {...latest,refreshPending:true};throw failure(state);}
      await atomicJson(stateFile,{sourceFingerprint,status:'pending',attemptedAt:now});
      let next;
      try{next=await (this.workbuddyRefresh??refreshWorkBuddyCredential)(latest,{now});}
      catch(error){await atomicJson(stateFile,{sourceFingerprint,status:error.loginRequired?'rejected':error.retryable&&error.beforeSubmission?'deferred':'unconfirmed',attemptedAt:now,...(error.retryable&&error.beforeSubmission?{retryAt:error.retryAt}:{})});if(!renew&&expiry>now+5000)return {...latest,refreshPending:true};throw error;}
      const after=await readJson(file);
      if(hash(JSON.stringify(after))!==snapshotFingerprint)return after; // do not overwrite concurrent metadata or a new login
      next={...after,...next,managedBy:'ai-credit-gateway',platform:'workbuddy',credentialVersion:1};
      await atomicJson(file,next);await atomicJson(stateFile,{sourceFingerprint:fingerprint(next),status:'complete',completedAt:Date.now()});
      return next;
    }finally{await lock.close();await unlink(stateFile+'.lock').catch(()=>{});}
  }
  async refreshQwen(id) {
    const account=this.account(id);if(account.platform!=='qwenwork')throw new AppError('QwenWork account required',400,'invalid_account');
    const file=await resolveCredentialFile(account,this.config),info=await stat(file);
    const fingerprint=hash(JSON.stringify(account.credentials)+file+info.mtimeMs+info.size);
    const prior=await readJson(join(this.config.dataDir,'accounts',id,'qwenwork-session.json')).catch(()=>null);
    const raw=prior?.sourceFingerprint===fingerprint?prior:await decryptElectronJson(file,join(dirname(file),'Local State'));
    rememberSecret(raw.refreshToken);rememberSecret(raw.token);
    const renewed=await refreshQwenSession(raw);rememberSecret(renewed.token);rememberSecret(renewed.refreshToken);
    await atomicJson(join(this.config.dataDir,'accounts',id,'qwenwork-session.json'),{...renewed,sourceFingerprint:fingerprint});
    this.cache.delete(id);return this.read(account);
  }
  async doctor(id){try{const c=await this.resolve(id,{force:true});return {accountId:id,status:'credential_readable',principalHash:c.principalHash.slice(0,12),source:c.source,expiresAt:c.expiresAtMs?new Date(c.expiresAtMs).toISOString():null};}catch(e){return {accountId:id,status:'error',code:e.code??'credential_read_error',message:e.message};}}
}
