import {fetchTransportErrorView,captureFetchTransportFailure} from './transport-failure.mjs';
import {desktopProvider,desktopProviderKinds,providerCapabilities} from './provider-registry.mjs';
import {freeProviderModels,freeProviderHealth,freeProviderChat} from './free-providers.mjs';
import {nvidiaAuthState} from './nvidia-auth.mjs';
import {nvidiaPolicy} from './nvidia-policy.mjs';
import {controlledNvidiaChat} from './nvidia-controls.mjs';
import {nvidiaModels,nvidiaHealth,nvidiaChat} from './nvidia.mjs';
import {antigravityQuota,cachedAntigravityQuota} from './antigravity-quota.mjs';
import {antigravityModels,antigravityChat} from './antigravity.mjs';
import {bigModelModels,bigModelHealth,bigModelChat} from './bigmodel.mjs';
import {zcodeModels,zcodeChat} from './zcode-models.mjs';
import {qwenWorkModels,qwenWorkChat} from './qwenwork-models.mjs';
import {miniMaxModels,miniMaxChat} from './minimax-models.mjs';
import {WorkBuddyUpstreamClient, prepareChatBody, declaredTools} from '../vendor/workbuddy-core.mjs';
import {fetchWorkBuddyCreditDetails} from './workbuddy-resources.mjs';
import {workBuddyEdition} from './workbuddy-auth.mjs';
import {workBuddyChannelError,workBuddyChannelSkipped,workBuddyTransportChannel} from './workbuddy-channel.mjs';
import {applyRateLimitEvidence} from './provider-rate-limit.mjs';
import {doubaoModels,doubaoChat,doubaoHealth,doubaoStatus,doubaoClaim,doubaoProvider} from './provider-doubao.mjs';
import {TraeSoloUpstreamClient,TraeSoloBridge,TraeSoloRemoteCatalogClient,mergeTraeModelSources,TraeUsageClient,regionOfCredential,traeAgentTaskChat,agentTaskModel} from '../vendor/trae-core.mjs';
import {AppError,jsonFetch,dayIn,errorView} from './util.mjs';
import {restoreLoomyDailyQuota} from './daily-quota-receipt.mjs';
import {qwenWorkContext} from './qwenwork.mjs';
import {zcodePreview,zcodeStatus,zcodeClaim} from './zcode.mjs';
import {miniMaxStatus,miniMaxClaim,miniMaxMembership} from './minimax.mjs';
// 每个平台的可重复初始化声明来源。desktopProvider 系列来自 provider-registry，
// 豆包直接从 provider 模块取（未进入 desktopProviderKinds，因为缺少 resolve 契约）。
const DAILY_RECONCILIATION_SOURCES={
  raccoon:()=>desktopProvider('raccoon'),
  loomy:()=>desktopProvider('loomy'),
  doubao:async()=>doubaoProvider,
};

// 上游目录把 trae 全部模型的 context_window 声明成 200000（prompt_max_tokens），
// 但实测有反例：usage_calls 2026-11-13T15:00:03.283Z 的
// trae-code-cn/deepseek-v4.1-flash 发过 435545 prompt tokens 并 completed
// （dispatchCount:1，序列化 1669225 字节、97 条消息、497 个工具、带图）。
// 声明值偏保守，这里按实测下限抬高，只抬有真凭据的模型：
// 无证据的模型保持上游声明，避免误导调用方发出超窗请求后被上游 400。
const TRAE_MEASURED_CONTEXT_FLOORS=Object.freeze({'deepseek-v4.1-flash':1000000});

// 只有「凭据被上游拒绝」才值得重读一次文件。业务 4xx、限流、超时都不重读：
// 它们与凭据新旧无关，重读只会把同一个错误再打一次上游。
function isAuthRejected(error){
  if(!error)return false;
  if(error.status===401||error.status===403)return true;
  return /^(provider_auth_rejected|provider_login_required|provider_decrypt_failed|provider_storage_format|credential_missing|credential_expired|workbuddy_channel_rejected)$/.test(String(error.code??''));
}
// 判据本身值得单独断言：它决定「要不要重读一次文件」，放宽会把限流/超时也拖进来。
export const __test_isAuthRejected=isAuthRejected;

export class Platforms {
  constructor(config,credentials){this.config=config;this.credentials=credentials;this.wb=new WorkBuddyUpstreamClient();this.quotaCache=new Map();this.catalogs=new Map();this.catalogFlights=new Map();this.trae=new Map();}
  account(id){return this.credentials.account(id);}
  async workBuddyReadCredential(id,credential) {
    // Only read paths call this helper. A rejected POST action is never replayed.
    // Carry the rejected access version so a late 401 cannot rotate a session
    // which another read has just recovered from the native client.
    const newer=await this.credentials.resolve(id,{force:true,renew:true,rejectedAccessToken:credential.accessToken});
    let compared=false;
    for(const field of ['principalHash','principal','uid'])if(credential[field]!==undefined&&credential[field]!==null&&String(credential[field]).trim()){
      if(newer[field]===undefined||newer[field]===null||String(newer[field])!==String(credential[field]))throw new AppError('WorkBuddy 恢复登录态与已绑定账号不符',409,'principal_changed');
      compared=true;
    }
    if(!compared)throw new AppError('WorkBuddy 读取恢复缺少稳定账号身份',409,'wb_read_refresh_identity_unverified');
    if(workBuddyEdition(newer)!==workBuddyEdition(credential))throw new AppError('WorkBuddy 恢复登录态版本不符',409,'wb_login_domain_mismatch');
    if(newer.accessToken===credential.accessToken&&(newer.domain??'')===(credential.domain??''))return null;
    return newer;
  }
  async rereadRejectedDesktopCredential(id,rejected) {
    // CodeBuddy / WorkBuddy AI 的凭据是客户端 SQLite 里的加密 blob，网关没有续期能力。
    // 客户端在后台刷新后把新 token 写回文件，网关这一轮读到的可能是刷新前那一版 ——
    // 上游回 401，但账号本身是好的。这里强制重读一次文件：
    //  - 读到**不同**的 accessToken → 返回它，调用方重试一次；
    //  - 读到**相同**的 → 返回 null，让原来的 401 原样上抛（不假装成功）；
    //  - 重读本身失败 → 返回 null，保留原错误，不把「读文件失败」盖成「凭据失效」。
    // 只读文件、不发任何续期请求、不写客户端状态。
    if(!rejected||typeof rejected.accessToken!=='string'||!rejected.accessToken)return null;
    let newer;
    try{ newer=await this.credentials.resolve(id,{force:true}); }
    catch{ return null; }
    if(!newer||typeof newer.accessToken!=='string'||!newer.accessToken)return null;
    if(newer.accessToken===rejected.accessToken)return null;
    // 换号保护：重读出来的身份必须仍是同一个账号，否则是「桌面客户端换了登录账号」，
    // 那是 409 principal_changed 的语义，不能当成「同一账号的新 token」去重试。
    for(const field of ['principalHash','principal','uid'])if(rejected[field]!==undefined&&rejected[field]!==null&&String(rejected[field]).trim()){
      if(newer[field]===undefined||newer[field]===null||String(newer[field])!==String(rejected[field]))return null;
    }
    return newer;
  }
  async reconciliationSource(id) {
    const a=this.account(id);
    const source=DAILY_RECONCILIATION_SOURCES[a.platform];
    if(!source)return null;
    const p=await source();
    return p?{platform:a.platform,provider:p}:null;
  }
  // Is repeatable initialization declared for exactly this platform and task?
  // Both the mode lookup and the caller's fencing rely on this single answer.
  async dailyReconciliationDeclared(id,task) {
    const s=await this.reconciliationSource(id);
    if(!s)return false;
    return (s.provider.dailyReconciliationTasks??s.provider.descriptor?.dailyReconciliationTasks)?.includes(task)===true;
  }
  async dailyReconciliationMode(id,task) {
    // A protocol migration, not a caller-provided escape from POST fencing.
    // Repeatability is declared by the provider itself: Raccoon's native GET
    // initialization, Loomy's and Doubao's server-idempotent first-login
    // initialization. Pet-work/reward POSTs are not.
    const s=await this.reconciliationSource(id);
    if(!s)return null;
    if(!(s.provider.dailyReconciliationTasks??s.provider.descriptor?.dailyReconciliationTasks)?.includes(task))return null;
    if(s.platform==='raccoon')return 'native-session-get';
    return (s.provider.dailyReconciliationMode??s.provider.descriptor?.dailyReconciliationMode)==='idempotent-first-login'?'idempotent-first-login':null;
  }

  async qwenContext(id,c) {
    try{return await qwenWorkContext(c)}catch(e){if(e.status!==401)throw e;const newer=await this.credentials.refreshQwen(id);return qwenWorkContext(newer);}
  }
  upstream(id){const u=this.config.value.upstreams.find(u=>u.id===id);if(!u||u.enabled===false)throw new AppError(`Upstream ${id} disabled`,503,'upstream_disabled');return u;}
  traeStack(id) {
    if(this.trae.has(id))return this.trae.get(id);
    const credential=()=>this.credentials.resolve(id);
    const solo=new TraeSoloUpstreamClient({credential,identity:async()=>(await credential()).identity});
    const remote=new TraeSoloRemoteCatalogClient({credential});
    const wire=new Map();
    // Trae CN agent-task fallback (2026-12-21+): when llm_utils_chat answers 4011 for this
    // account, ask the endpoint Trae's own app uses (see vendor/trae/agent-task.ts).
    const agentTask=async(input,wireModel,signal)=>{
      let c;try{c=await credential();}catch{return null;}
      if(regionOfCredential(c)!=='cn')return null;
      const ident=c.identity;
      if(!ident?.deviceId||!ident?.machineId)return null;
      try{
        return await traeAgentTaskChat(input,{token:c.accessToken,uid:String(c.userId??''),deviceId:String(ident.deviceId),machineId:String(ident.machineId)},agentTaskModel(wireModel,id=>wire.has(id)),signal);
      }catch{return null;}
    };
    const bridge=new TraeSoloBridge(solo,{current:()=>[...wire].map(([id,m])=>({id,wireConfigName:m.configName,wireFunction:m.function,reasoningEfforts:m.reasoningEfforts}))},name=>wire.get(name),agentTask);
    const usage=new TraeUsageClient({credential,deviceId:async()=>(await credential()).identity.deviceId});
    const stack={solo,remote,wire,bridge,usage};this.trae.set(id,stack);return stack;
  }
  async models(upstreamId,{refresh=false,signal}={}) {
    const cancelled=()=>new AppError(signal?.reason?.name==='TimeoutError'?'Request deadline exceeded':'Request cancelled',signal?.reason?.name==='TimeoutError'?504:499,signal?.reason?.name==='TimeoutError'?'request_timeout':'request_cancelled');
    if(signal?.aborted)throw cancelled();
    const key=this.catalogKey(upstreamId),u=this.config.value?.upstreams?.find(u=>u.id===upstreamId),a=this.config.value?.accounts?.find(a=>a.id===u?.accountId);
    if(u?.enabled===false||a?.enabled===false)throw new AppError('Catalogue account or upstream disabled',503,'upstream_disabled');
    if(!refresh&&this.catalogs.has(upstreamId)&&this.catalogKeys?.get(upstreamId)===key)return this.catalogs.get(upstreamId);
    if(this.catalogKeys?.get(upstreamId)!==key)this.catalogs.delete(upstreamId);
    let flight=this.catalogFlights.get(key);
    // A directory fetch is shared across routes and UI refreshes, not tied to one caller.
    if(!flight){
      let timer;const controller=new AbortController(),error=new AppError('Model catalogue lookup timed out',504,'model_catalog_timeout');
      flight=Promise.race([Promise.resolve().then(()=>this.fetchModels(upstreamId,{refresh,signal:controller.signal,sourceKey:key})),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(error);controller.abort(error);},45000);})]).then(rows=>{
        if(this.catalogKey(upstreamId)===key){this.catalogs.set(upstreamId,rows);this.catalogKeys??=new Map();this.catalogKeys.set(upstreamId,key);}return rows;
      }).finally(()=>{clearTimeout(timer);if(this.catalogFlights.get(key)===flight)this.catalogFlights.delete(key);});
      this.catalogFlights.set(key,flight);
    }
    let abort;try{return await(signal?Promise.race([flight,new Promise((_,reject)=>{abort=()=>reject(cancelled());signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]):flight);}
    finally{if(abort)signal.removeEventListener('abort',abort);}
  }
  catalogKey(id){
    const u=this.config.value?.upstreams?.find(u=>u.id===id),a=this.config.value?.accounts?.find(a=>a.id===u?.accountId),source=JSON.stringify([u,a]);
    this.catalogSources??=new Map();const prior=this.catalogSources.get(id);
    if(!prior||prior.source!==source){
      this.catalogSources.set(id,{source,version:(prior?.version??0)+1});
      if(prior&&u?.kind==='trae')this.trae.delete(u.accountId);
    }
    return id+'\0'+this.catalogSources.get(id).version+'\0'+source;
  }
  async fetchModels(upstreamId,{refresh=false,signal,sourceKey=this.catalogKey(upstreamId)}={}) {
    const u=structuredClone(this.upstream(upstreamId)),account=structuredClone(this.config.value?.accounts?.find(a=>a.id===u.accountId)),cached=this.catalogKeys?.get(upstreamId)===sourceKey?this.catalogs.get(upstreamId):undefined;
    // A timed-out shared flight may finish late when an adapter ignores abort.
    // Fence every later dispatch and cache write, including Trae's wire map.
    const ensureSource=()=>{signal?.throwIfAborted();if(this.catalogKey(upstreamId)!==sourceKey)throw new AppError('Model directory source changed during lookup',409,'model_directory_changed');};
    const readModels=async read=>{ensureSource();const c=await this.credentials.resolve(u.accountId);ensureSource();const rows=await read(c);ensureSource();return rows;};
    const remember=rows=>{ensureSource();this.catalogs.set(upstreamId,rows);this.catalogKeys??=new Map();this.catalogKeys.set(upstreamId,sourceKey);return rows;};
    ensureSource();
    if(desktopProviderKinds.has(u.kind)){const p=await desktopProvider(u.kind);ensureSource();const rows=await readModels(c=>p.models(c,{refresh,force:refresh,signal,upstream:u,account}));ensureSource();if(!Array.isArray(rows))throw new AppError('模型目录格式错误',502,'provider_catalog_schema');const normalized=rows.map(m=>({...m,callable:m.callable!==false&&typeof p.chat==='function'&&Number.isSafeInteger(m.contextWindow)&&m.contextWindow>0&&Number.isSafeInteger(m.maxTokens)&&m.maxTokens>0}));return remember(normalized);}
    if(!refresh&&cached)return cached;
    let list;
    if(u.kind==='freeapi'){list=await readModels(c=>freeProviderModels(c,{refresh,signal}));}
    else if(u.kind==='workbuddy'){list=(await readModels(c=>this.wb.fetchModels(c,signal))).map(m=>({...m,multimodal:m.supportsImages===true,tools:m.supportsToolCall===true}));}
    else if(u.kind==='trae') {
      const stack=this.traeStack(u.accountId);const wire=await stack.solo.fetchModels(signal??AbortSignal.timeout(60000));
      ensureSource();
      const remote=await stack.remote.fetchModels(signal).catch(()=>[]);
      ensureSource();
      list=mergeTraeModelSources(remote,wire).map(m=>({...m,tools:true,multimodal:m.multimodal===true,callable:!!(m.wireFunction||wire.some(w=>w.id===m.id)),...(!(m.wireFunction||wire.some(w=>w.id===m.id))?{unavailableReason:'当前 SOLO 调用目录未提供该模型；仅发现展示目录条目'}:{})}));
      // 声明值 → 实测下限（只抬有实测证据的模型，且不降级上游更大的声明）。
      list=list.map(m=>{const floor=TRAE_MEASURED_CONTEXT_FLOORS[m.id];return floor&&(!m.contextWindow||m.contextWindow<floor)?{...m,contextWindow:floor,contextWindowSource:'gateway_measured_floor',declaredContextWindow:m.contextWindow??null}:m;});
      for(const m of list){if(m.callable)stack.wire.set(m.id,{configName:m.wireConfigName??m.id,function:m.wireFunction??wire.find(w=>w.id===m.id)?.function,reasoningEfforts:m.reasoningEfforts});}
      // Retain direct wire mapping even if the remote directory is temporarily absent.
      for(const m of wire){if(m.id&&!stack.wire.has(m.id))stack.wire.set(m.id,{configName:m.id,function:m.wireFunction??m.function});}
    }else if(u.kind==='nvidia'){list=await readModels(c=>nvidiaModels(c,{signal}));}else if(u.kind==='antigravity'){list=await readModels(c=>antigravityModels(u,c,{signal,config:this.config}));}else if(u.kind==='bigmodel'){list=await readModels(c=>bigModelModels(c,{signal}));}else if(u.kind==='qwenwork'){list=await readModels(c=>qwenWorkModels(c));}else if(u.kind==='zcode'){list=await readModels(c=>zcodeModels(c));}else if(u.kind==='minimax'){list=await readModels(c=>miniMaxModels(c));}else if(u.kind==='doubao'){ensureSource();list=doubaoModels();}else throw new AppError(`${u.kind}: model transport not yet live-verified`,501,'platform_protocol_pending');
    ensureSource();
    if(!Array.isArray(list)||!list.length)throw new AppError(`Upstream ${u.id} returned an empty catalog`,502,'empty_catalog');
    return remember(list);
  }
  async health(id) {
    const a=this.account(id);
    if(a.platform==='freeapi')return freeProviderHealth(await this.credentials.resolve(id));
    if(desktopProviderKinds.has(a.platform)){
      const p=await desktopProvider(a.platform),c=await this.credentials.resolve(id);const ups=this.config?.value?.upstreams;const up=Array.isArray(ups)?ups.find(u=>u.kind===a.platform&&u.accountId===id&&u.enabled!==false):undefined;let h;
      try{ h=await p.health(c,{account:a,upstream:up}); }
      catch(error){
        // 2026-12-19：CodeBuddy / WorkBuddy AI 的凭据是**只读**客户端 SQLite 里的
        // 加密 blob，网关自己没有续期能力。客户端在后台刷新后把新 token 写回文件，
        // 而网关读的可能是刷新前那一版 —— 于是上游 401、卡片显示「接口拒绝」，
        // 但同一时刻客户端是好好的、token 也没过期。
        // 这里只做一件事：**401 时重读一次文件**，读到新 token 就重试一次。
        // 不伪造、不调续期端点、不写客户端文件；读不到新值就原样上抛。
        if(!isAuthRejected(error)) throw error;
        const newer=await this.rereadRejectedDesktopCredential(id,c);
        if(!newer) throw error;
        h=await p.health(newer,{account:a,upstream:up});
        h={...h,credentialReread:true};
      }
      if(a.platform==='loomy'&&c.principalHash&&this.credentials.ledger?.claimReceipt){
        const ledger=this.credentials.ledger,day=dayIn(new Date(),'Asia/Shanghai');
        for(const task of a.tasks??[])if(task.enabled&&['daily-quota','daily-checkin'].includes(task.id)){
          const key=ledger.claimKey('loomy',c.principalHash,day,task.id,c.identity?.deviceId??'');
          h=restoreLoomyDailyQuota(h,ledger.claimReceipt(key));
        }
      }
      return {...h,capabilities:providerCapabilities(p,h)};
    }
    if(a.platform==='nvidia'){let credential;try{credential=await this.credentials.resolve(id,{force:true});const [health,policy]=await Promise.all([nvidiaHealth(credential),nvidiaPolicy(credential)]);const authRecord=nvidiaAuthState(this.credentials.ledger,id,credential,health.quota?.credentialStatus==='rejected'?'rejected':undefined);return {...health,policy,authRecord};}catch(e){if(e.code==='nvidia_auth_failed'&&credential)nvidiaAuthState(this.credentials.ledger,id,credential,'rejected');if(e.code==='nvidia_credential_missing')return {status:'credential_missing',models:[],quota:{credentialStatus:'missing'}};throw e;}}
    if(a.platform==='doubao')return doubaoHealth(await this.credentials.resolve(id));
    const credential=await this.credentials.resolve(id,{force:true});
    if(a.platform==='workbuddy'){
      const read=c=>Promise.allSettled([this.wb.fetchCheckinStatus(c),fetchWorkBuddyCreditDetails(c,{signal:AbortSignal.timeout(20000)})]);
      let [checkin,credits]=await read(credential);
      const authFailure=[credits,checkin].find(r=>r.status==='rejected'&&r.reason?.status===401);
      if(authFailure){
        try{
          const newer=await this.workBuddyReadCredential(id,credential);
          if(newer)[checkin,credits]=await Promise.allSettled([
            checkin.status==='fulfilled'?Promise.resolve(checkin.value):this.wb.fetchCheckinStatus(newer),
            credits.status==='fulfilled'?Promise.resolve(credits.value):fetchWorkBuddyCreditDetails(newer,{signal:AbortSignal.timeout(20000)})
          ]);
        }
        catch(error){
          // A partial daily-status failure must not erase a freshly verified
          // balance. A balance authentication failure must remain a failure.
          if(credits.status==='rejected')throw error;
          checkin={status:'rejected',reason:error};
        }
      }
      if(credits.status==='rejected')throw credits.reason;
      return {status:'authenticated',credits:credits.value,checkin:checkin.status==='fulfilled'?checkin.value:{supported:false,todayCheckedIn:null},...(checkin.status==='rejected'?{checkinError:errorView(checkin.reason)}:{})};
    }
    if(a.platform==='trae') {
      const usage=this.traeStack(id).usage;
      if(regionOfCredential(credential)!=='cn')return {status:'authenticated',subscription:await usage.payStatus(),checkin:{supported:false}};
      const [checkin,snapshot]=await Promise.all([usage.checkinStatus(),usage.snapshot()]);return {status:'authenticated',checkin,snapshot};
    }
    if(a.platform==='antigravity'){const u=this.config.value.upstreams.find(u=>u.kind==='antigravity'&&u.accountId===id&&u.enabled!==false);if(!u)throw new AppError('Antigravity bridge disabled',503,'upstream_disabled');const models=await antigravityModels(u,credential,{config:this.config});const quota=await cachedAntigravityQuota(this.quotaCache,id,()=>antigravityQuota(u,credential));return {status:'bridge_ready',models:models.length,...quota};}
    if(a.platform==='bigmodel')return bigModelHealth(credential);
    if(a.platform==='zcode')return {status:'authenticated',...await zcodePreview(credential)};
    if(a.platform==='qwenwork')return {status:'authenticated',...await this.qwenContext(id,credential)};
    if(a.platform==='minimax')return {status:'authenticated',checkin:await miniMaxStatus(credential),membership:await miniMaxMembership(credential)};
    throw new AppError('Credential read succeeded; platform health protocol awaits verification',501,'platform_protocol_pending');
  }
  async status(accountId,taskId) {
    const a=this.account(accountId);const credential=await this.credentials.resolve(accountId);
    if(desktopProviderKinds.has(a.platform)){
      const p=await desktopProvider(a.platform);if(typeof p.status!=='function')throw new AppError('该应用未声明每日签到接口',400,'checkin_not_supported');
      let s=await p.status(credential,taskId,{account:a});
      if(a.platform==='loomy'&&['daily-quota','daily-checkin'].includes(taskId)&&credential.principalHash&&this.credentials.ledger?.claimReceipt){
        // Balance GETs cannot prove the daily cycle on their own. A fresh balance
        // may restore only a current-day, same-principal durable official receipt.
        const ledger=this.credentials.ledger,day=dayIn(new Date(),'Asia/Shanghai');
        const key=ledger.claimKey('loomy',credential.principalHash,day,taskId,credential.identity?.deviceId??'');
        const restored=restoreLoomyDailyQuota({balance:s.details},ledger.claimReceipt(key));
        if(restored.balance?.dailyQuotaObserved===true)s={...s,active:false,observed:true,claimable:false,reason:'server_auto_daily_quota',details:restored.balance};
      }
      // Some desktop adapters declare eligibility as claimable rather than
      // active. Preserve explicit active values and never infer from balance.
      if(s.active===undefined&&typeof s.claimable==='boolean')s={...s,active:s.claimable||s.pendingConfirmation===true};
      return s;
    }
    if(a.platform==='workbuddy'&&taskId==='daily-checkin') {
      let s;
      try{s=await this.wb.fetchCheckinStatus(credential);}catch(error){
        if(error?.status!==401)throw error;
        // Only the read-only status query is repeated. CredentialManager owns
        // refresh serialization, source write protection, and identity binding.
        const newer=await this.workBuddyReadCredential(accountId,credential);
        if(!newer)throw error;
        s=await this.wb.fetchCheckinStatus(newer);
      }
      return {known:true,active:s.active,claimed:s.todayCheckedIn,credits:s.todayCredit,details:s};
    }
    if(a.platform==='trae'&&taskId==='daily-checkin') {
      if(regionOfCredential(credential)!=='cn')return {known:true,active:false,reason:'international_subscription_no_checkin'};
      const s=await this.traeStack(accountId).usage.checkinStatus();return {known:true,active:s.enabled,claimed:s.checkedIn,deviceOccupied:s.didCheckedIn&&!s.checkedIn,credits:s.credits,deviceId:credential.identity.deviceId,details:s};
    }
    if(a.platform==='zcode'&&taskId==='activity-preview'){return {known:true,active:true,observed:true,details:await zcodePreview(credential),reason:'activity_preview_read_only'};}
    if(a.platform==='zcode'&&taskId==='free-plan-claim')return zcodeStatus(credential,{ledger:this.credentials.ledger,accountId});
    if(a.platform==='minimax'&&taskId==='daily-checkin')return miniMaxStatus(credential);
    if(a.platform==='doubao'&&taskId==='daily-checkin')return doubaoStatus(credential);
    // Automatic resets are observations, not a fabricated claim endpoint.
    if(a.platform==='qwenwork'&&taskId==='daily-quota') {const context=await this.qwenContext(accountId,credential);return {known:true,active:true,observed:true,details:context,reason:'automatic_daily_quota_read_only'};}
    if(taskId==='daily-quota')throw new AppError('Daily quota observation needs a verified personal-account endpoint',501,'quota_protocol_pending');
    const custom=(a.tasks??[]).find(t=>t.id===taskId);
    if(custom?.kind==='http'&&custom.enabled&&custom.statusUrl){
      const data=await jsonFetch(custom.statusUrl,{headers:{Authorization:`Bearer ${credential.accessToken}`},method:custom.statusMethod??'GET'});
      const claimed=data?.[custom.claimedField];if(typeof claimed!=='boolean')throw new AppError('Task status response has no boolean claimedField',502,'invalid_task_status');
      return {known:true,active:true,claimed};
    }
    throw new AppError(`${a.platform}/${taskId}: task adapter awaits verified protocol`,501,'task_protocol_pending');
  }
  async claim(accountId,taskId,options={}) {
    const a=this.account(accountId);const c=await this.credentials.resolve(accountId);
    if(desktopProviderKinds.has(a.platform)){const p=await desktopProvider(a.platform);if(typeof p.claim!=='function')throw new AppError('该应用未声明领取接口',400,'checkin_not_supported');return p.claim(c,taskId,{account:a,...(a.platform==='codearts'?{...(options?.confirmOnly===true?{confirmOnly:true}:{}),...(Number.isSafeInteger(options?.expectedCampaignId)&&options.expectedCampaignId>0?{expectedCampaignId:options.expectedCampaignId}:{})}:{})});}
    if(a.platform==='workbuddy'&&taskId==='daily-checkin')return this.wb.claimDailyCheckin(c);
    if(a.platform==='minimax'&&taskId==='daily-checkin')return miniMaxClaim(c);
    if(a.platform==='doubao'&&taskId==='daily-checkin')return doubaoClaim(c);
    if(a.platform==='zcode'&&taskId==='free-plan-claim')return zcodeClaim(c,{ledger:this.credentials.ledger,accountId,profileDir:this.config.path(`./data/accounts/${accountId}/captcha-browser`)});
    if(a.platform==='trae'&&taskId==='daily-checkin'){const r=await this.traeStack(accountId).usage.claimCheckin();if(!r.claimed){const retryable=Number(r.code)===9074;const error=new AppError(`Trae claim rejected: ${r.code} ${r.message??''}`.trim(),retryable?503:502,retryable?'claim_temporarily_busy':'claim_rejected');error.definitiveRejection=!retryable;error.beforeSubmission=retryable;error.retryable=retryable;throw error;}return r;}
    const custom=(a.tasks??[]).find(t=>t.id===taskId);
    if(custom?.enabled&&custom.kind==='http'&&custom.claimUrl)return jsonFetch(custom.claimUrl,{headers:{Authorization:`Bearer ${c.accessToken}`},body:custom.body??{}});
    throw new AppError('No verified claim adapter for this task',501,'task_protocol_pending');
  }
  async workBuddyChannel(target) {
    const u=this.upstream(target.upstreamId);
    return u.kind==='workbuddy'?workBuddyTransportChannel(await this.credentials.resolve(u.accountId)):undefined;
  }
  async chat(target,request,signal,providerOptions={}) {
    const u=this.upstream(target.upstreamId);const input={...request,model:target.model,stream:true};
    if(u.kind==='freeapi')return freeProviderChat(u,await this.credentials.resolve(u.accountId),input,signal);
    if(u.kind==='doubao')return doubaoChat(await this.credentials.resolve(u.accountId),input,signal);
    if(desktopProviderKinds.has(u.kind)){const p=await desktopProvider(u.kind);if(typeof p.chat!=='function')throw new AppError('该应用模型调用协议待核验',501,'model_transport_unavailable');const c=await this.credentials.resolve(u.accountId),chat=credential=>u.kind==='qoder'?p.chat(u,credential,input,signal,providerOptions):p.chat(u,credential,input,signal);try{return await chat(c);}catch(error){if(error.status!==401)throw error;const newer=await this.credentials.resolve(u.accountId,{force:true});if(newer.accessToken===c.accessToken)throw error;return chat(newer);}}
    if(u.kind==='workbuddy') {
      const ensureInference=async()=>{if(typeof this.config.workBuddyInferenceAllowed==='function'&&!await this.config.workBuddyInferenceAllowed(u.accountId))throw new AppError('该 WB 帐号已停用积分调用；签到和自动任务保持不变',409,'wb_inference_disabled');const accounts=this.config.value.accounts;if(accounts===undefined&&typeof this.config.workBuddyInferenceAllowed!=='function')return;const a=Array.isArray(accounts)?accounts.find(a=>a.id===u.accountId&&a.platform==='workbuddy'):undefined;if(!a||a.enabled===false||a.inferenceEnabled===false)throw new AppError('该 WB 帐号已停用积分调用；签到和自动任务保持不变',409,'wb_inference_disabled');};
      await ensureInference();
      const body=prepareChatBody(JSON.stringify(input));const tools=declaredTools(body);
      // Check again after credential resolution: a concurrently replaced local
      // credential must not cause a POST into a channel rejected in this request.
      const ensureChannel=credential=>{const channel=workBuddyTransportChannel(credential);if(channel&&Array.isArray(providerOptions.workBuddyRejectedChannels)&&providerOptions.workBuddyRejectedChannels.includes(channel))throw workBuddyChannelSkipped(channel);};
      let c=await this.credentials.resolve(u.accountId);await ensureInference();ensureChannel(c);let result=await this.wb.chatStream(c,body,signal);
      if(!result.ok&&result.status===401){const newer=await this.credentials.resolve(u.accountId,{force:true,renew:true});if(newer.accessToken!==c.accessToken){await ensureInference();ensureChannel(newer);c=newer;result=await this.wb.chatStream(c,body,signal);}}
      if(!result.ok&&result.status===0){const v=fetchTransportErrorView(result.transportFailure,signal);throw Object.assign(new AppError(v.message,v.status,v.code),v);}
      if(!result.ok){
        const channelError=workBuddyChannelError(result.message,{status:result.status,channel:workBuddyTransportChannel(c)});
        if(channelError)throw channelError;
        const error=new AppError(`WorkBuddy ${result.kind}: ${result.message}`,result.status||502,result.kind);
        // 429 必须带出「谁限的、什么类别、什么时候恢复」。vendor 只给了 kind 字符串，
        // 官方业务码与恢复时刻都在 detail 里：不补这一段，对外的 rateLimitKind 永远
        // 是 unknown，调用方也就只能看到一个没有时限的 429。
        applyRateLimitEvidence(error,{status:result.status,detail:result.detail});
        throw error;
      }
      return {response:result.response,workBuddyChannel:workBuddyTransportChannel(c),recovery:tools?{declaredNames:tools.names,requiredParameters:tools.requiredParameters,pinnedToolName:tools.pinnedToolName}:undefined};
    }
    if(u.kind==='trae') {
      if(!this.catalogs.has(u.id))await this.models(u.id,{signal});
      const model=this.catalogs.get(u.id).find(m=>m.id===target.model);
      if(model?.callable===false)throw new AppError('Trae 当前 SOLO 通道未提供 '+target.model+'；该条目仅存在于展示目录，请选择标记为可调用的模型',400,'model_transport_unavailable');
      const efforts=model?.reasoningEfforts;
      if(input.reasoning_effort!=null&&efforts){const effort=efforts[input.reasoning_effort]??(Object.values(efforts).includes(input.reasoning_effort)?input.reasoning_effort:null);if(!effort)throw new AppError('Unsupported reasoning effort for this Trae model',400,'reasoning_effort_not_supported');input.reasoning_effort=effort;}
      const result=await this.traeStack(u.accountId).bridge.chatStream(JSON.stringify(input),signal);
      if(!result.ok&&result.status===0){const tf=result.transportFailure;const meta=tf?.error?captureFetchTransportFailure(tf.error,tf.signal??signal):tf;const v=fetchTransportErrorView(meta,signal,'Trae');throw Object.assign(new AppError(v.message,v.status,v.code),v);}
      if(!result.ok)throw new AppError(`Trae ${result.kind}: ${result.message}`,result.status||502,result.kind);
      return {response:result.response};
    }
    if(u.kind==='antigravity')return antigravityChat(u,await this.credentials.resolve(u.accountId),input,signal,this.config);
    if(u.kind==='nvidia'){const credential=await this.credentials.resolve(u.accountId);try{const result=await controlledNvidiaChat(u,credential,input,signal,nvidiaChat);nvidiaAuthState(this.credentials.ledger,u.accountId,credential,'authenticated');return result;}catch(e){if(e.code==='nvidia_auth_failed')nvidiaAuthState(this.credentials.ledger,u.accountId,credential,'rejected');throw e;}}
    if(u.kind==='bigmodel')return bigModelChat(await this.credentials.resolve(u.accountId),input,signal);
    if(u.kind==='zcode')return zcodeChat(await this.credentials.resolve(u.accountId),input,signal,this.credentials.ledger);
    if(u.kind==='qwenwork')return qwenWorkChat(await this.credentials.resolve(u.accountId),input,signal);
    if(u.kind==='minimax'){const models=await this.models(u.id);return miniMaxChat(await this.credentials.resolve(u.accountId),input,models.find(m=>m.id===target.model),signal);}
    throw new AppError(`${u.kind}: chat protocol awaits verification`,501,'platform_protocol_pending');
  }
}
