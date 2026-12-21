import {register as registerSampleVaultLoader} from 'node:module';
import {mkdtemp as makeSampleVaultDir,writeFile as writeSampleVaultModule} from 'node:fs/promises';
import {tmpdir as sampleVaultTmpdir} from 'node:os';
import {join as sampleVaultJoin} from 'node:path';
import {pathToFileURL as sampleVaultFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=process.env.INDEPENDENT_TEST_ROOT??resolve(fileURLToPath(new URL('..',import.meta.url)));
// SAMPLE-only module injection gives fixture writes and every provider read the
// same reversible crypt callback. Production DPAPI and its host guard are not
// changed; the explicit Windows DPAPI test still calls the real exported API.
const sampleVaultDir=await makeSampleVaultDir(sampleVaultJoin(sampleVaultTmpdir(),'sample-vault-loader-'));
const sampleVaultTarget=sampleVaultFileURL(sampleVaultJoin(root,'src/video-session-vault.mjs')).href;
const sampleVaultWrapper=sampleVaultFileURL(sampleVaultJoin(sampleVaultDir,'vault.mjs')).href;
const sampleVaultLoader=sampleVaultFileURL(sampleVaultJoin(sampleVaultDir,'loader.mjs')).href;
await writeSampleVaultModule(new URL(sampleVaultWrapper),`import assert from 'node:assert/strict';
import * as real from ${JSON.stringify(sampleVaultTarget)};
export * from ${JSON.stringify(sampleVaultTarget)};
const crypt=async(mode,b,kind)=>{const prefix=Buffer.from('SAMPLE\\0'+kind+'\\0');if(mode==='protect')return Buffer.concat([prefix,Buffer.from(b).map(x=>x^0xa5)]);assert.ok(b.subarray(0,prefix.length).equals(prefix));return Buffer.from(b.subarray(prefix.length)).map(x=>x^0xa5);};
export const writeVideoSessionVault=(file,session,options={})=>real.writeVideoSessionVault(file,session,{...options,crypt:options.crypt??crypt});
export const readVideoSessionVault=(file,options={})=>real.readVideoSessionVault(file,{...options,crypt:options.crypt??crypt});
`);
await writeSampleVaultModule(new URL(sampleVaultLoader),`let target,wrapper;export function initialize(data){({target,wrapper}=data);}export async function resolve(specifier,context,nextResolve){const result=await nextResolve(specifier,context);return result.url===target&&context.parentURL!==wrapper?{url:wrapper,shortCircuit:true}:result;}`);
registerSampleVaultLoader(sampleVaultLoader,{parentURL:import.meta.url,data:{target:sampleVaultTarget,wrapper:sampleVaultWrapper}});
let vault,imports;try{vault=await import(pathToFileURL(join(root,'src/video-session-vault.mjs')));}catch{}
try{imports=await import(pathToFileURL(join(root,'src/video-session-import-server.mjs')));}catch{}
const need=()=>{assert.ok(vault,'independent encrypted session vault exists');return vault;};
const needImport=()=>{assert.ok(imports,'one-time local import server exists');return imports;};
const SAMPLE='SAMPLE-local-session-1234567890';
const cookie=(o={})=>({name:'session',value:SAMPLE,domain:'.vidu.cn',path:'/',secure:true,httpOnly:true,sameSite:'lax',...o});
const item=(o={})=>({platform:'vidu',origin:'https://www.vidu.cn',principal:null,cookies:[cookie()],identityEvidence:{kind:'pending-direct-verification'},...o});
const clean=()=>need().validateVideoSessionImport(item());
// 2026-12-21：vidu 的认证三件套只存在于 .service.vidu.cn，identity/credits 端点也在该域。
// 导入时若 origin 只能是 www.vidu.cn，cookie 就会写成 www.vidu.cn 域 ——
// 打 service 端点时 domain 不匹配、cookie header 为空、上游 401，重导永远失败。
test('Vidu accepts service.vidu.cn as an import origin so its cookies reach the API host',()=>{
  const a=need();
  const imported=a.validateVideoSessionImport(item({origin:'https://service.vidu.cn',cookies:[cookie({domain:'.service.vidu.cn'})]}));
  assert.equal(imported.origin,'https://service.vidu.cn');
  // 用这个会话打真实端点必须能带上 cookie（此前这里是空串）。
  const header=a.videoSessionCookieHeader(imported,'https://service.vidu.cn/iam/v1/users/me');
  assert.ok(header && header.includes(SAMPLE),'a service.vidu.cn import must deliver cookies to the service host');
  // 其余两条 origin 仍然有效，没有把白名单收窄。
  for(const origin of ['https://www.vidu.cn','https://vidu.cn'])assert.ok(a.validateVideoSessionImport(item({origin})));
  // 白名单外的域仍然拒绝。
  for(const origin of ['https://evil.vidu.cn','https://service.vidu.com'])assert.throws(()=>a.validateVideoSessionImport(item({origin})));
});
const hash=v=>createHash('sha256').update(v).digest('hex');
const crypt=async(mode,b,kind)=>{const prefix=Buffer.from('SAMPLE\0'+kind+'\0');if(mode==='protect')return Buffer.concat([prefix,Buffer.from(b).map(x=>x^0xa5)]);assert.ok(b.subarray(0,prefix.length).equals(prefix));return Buffer.from(b.subarray(prefix.length)).map(x=>x^0xa5);};
const temp=async fn=>{const d=await mkdtemp(join(tmpdir(),'video-independent-'));try{return await fn(d);}finally{await rm(d,{recursive:true,force:true});}};
const json=v=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}});

test('all seven platform rule groups exist, excluding Doubao',()=>{assert.deepEqual(Object.keys(need().VIDEO_SESSION_RULES),['jimeng','kling','xiaoyunque','vidu','hailuo','pixverse','liblib']);});
test('strict import validates exact cookie fields and keeps principal untrusted',()=>{assert.equal(clean().cookies[0].value,SAMPLE);assert.equal(clean().principal,undefined);});
for(const [name,patch] of [
  ['supplied principal',{principal:'SAMPLE-user'}],['other platform',{platform:'doubao'}],['foreign origin',{origin:'https://HOST'}],['extra raw field',{password:'SAMPLE'}],['nested token',{accessToken:{value:SAMPLE}}],['extra identity evidence',{identityEvidence:{kind:'pending-direct-verification',token:SAMPLE}}],['empty auth',{cookies:[]}],['oversized cookies',{cookies:Array.from({length:65},()=>cookie())}],
])test(`import rejects ${name}`,()=>{const a=need();assert.throws(()=>a.validateVideoSessionImport(item(patch)));});
for(const [name,patch] of [['foreign domain',{domain:'.HOST'}],['public suffix',{domain:'.cn'}],['header injection',{value:'SAMPLE\r\nToken: SAMPLE'}],['semicolon injection',{value:'x; other=x'}],['bad expiry',{expirationDate:Infinity}],['nested value',{value:{token:SAMPLE}}],['extra cookie field',{password:SAMPLE}],['duplicate scope',null]])test(`cookie rejects ${name}`,()=>{const a=need();const cookies=patch?[cookie(patch)]:[cookie(),cookie()];assert.throws(()=>a.validateVideoSessionImport(item({cookies})));});
test('cookie delivery observes host-only, dot-domain, path, expiry and HTTPS fences',()=>{
  const s=clean();s.cookies=[cookie(),cookie({name:'hostonly',domain:'www.vidu.cn'}),cookie({name:'path',path:'/iam'}),cookie({name:'expired',expirationDate:1})];
  const value=need().videoSessionCookieHeader(s,'https://service.vidu.cn/iam/v1/users/me');
  assert.ok(value.startsWith('path='));assert.ok(value.includes('session='));assert.ok(!value.includes('hostonly=')&&!value.includes('expired='));
  for(const u of ['https://HOST/x','http://service.vidu.cn/x','https://user:pass@service.vidu.cn/x','https://service.vidu.cn:4433/x','https://evil.vidu.cn/x'])assert.throws(()=>need().videoSessionCookieHeader(s,u));
});
test('ambiguous consumer token is rejected rather than choosing an account',()=>{const s={...clean(),platform:'pixverse',cookies:[cookie({name:'_ai_token',value:'A'}),cookie({name:'_ai_token',value:'B',path:'/api'})]};assert.throws(()=>need().videoSessionAuthToken(s,'_ai_token'));});
test('encrypted pending vault roundtrips but cannot be used as verified',async()=>temp(async d=>{const p=join(d,'session.json');await need().writeVideoSessionVault(p,clean(),{crypt});const out=await readFile(p,'utf8');assert.ok(!out.includes(SAMPLE));await assert.rejects(()=>need().readVideoSessionVault(p,{platform:'vidu',crypt}),e=>e.code==='video_session_identity_pending');const s=await need().readVideoSessionVault(p,{platform:'vidu',crypt,allowPending:true});assert.equal(s.cookies[0].value,SAMPLE);assert.equal(s.principal,null);}));
test('verified vault binds same principal and blocks silent replacement',async()=>temp(async d=>{const p=join(d,'session.json'),s=clean();const ph=hash('vidu\0SAMPLE-user');await need().writeVideoSessionVault(p,s,{crypt,principal:'SAMPLE-user',expectedPrincipalHash:ph});const result=await need().readVideoSessionVault(p,{platform:'vidu',crypt});assert.equal(result.principal,'SAMPLE-user');assert.equal(result.principalHash,ph);const original=await readFile(p);await assert.rejects(()=>need().writeVideoSessionVault(p,s,{crypt,principal:'OTHER'}),e=>e.code==='video_session_principal_changed');assert.deepEqual(await readFile(p),original);}));
test('vault rejects platform substitution and principal hash tampering',async()=>temp(async d=>{const p=join(d,'session.json');await need().writeVideoSessionVault(p,clean(),{crypt,principal:'SAMPLE-user'});await assert.rejects(()=>need().readVideoSessionVault(p,{platform:'pixverse',crypt}));const raw=JSON.parse(await readFile(p));raw.principalHash=hash('OTHER');await writeFile(p,JSON.stringify(raw));await assert.rejects(()=>need().readVideoSessionVault(p,{platform:'vidu',crypt}),e=>e.code==='video_session_principal_changed');}));
test('actual Windows current-user DPAPI protects SAMPLE and reopens it',async()=>{
  const a=need();if(process.platform!=='win32'){await assert.rejects(()=>a.windowsVideoSessionCrypt('protect',Buffer.from(SAMPLE),'vidu'),e=>e.code==='video_session_host_invalid');return;}
  const plain=Buffer.from(SAMPLE),enc=await a.windowsVideoSessionCrypt('protect',plain,'vidu');assert.ok(!enc.includes(plain));const dec=await a.windowsVideoSessionCrypt('unprotect',enc,'vidu');assert.equal(dec.toString(),SAMPLE);await assert.rejects(()=>a.windowsVideoSessionCrypt('unprotect',enc,'pixverse'));dec.fill(0);
});
test('Vidu identity verifies only root official id and never calls grant',async()=>{const seen=[];const id=await need().verifyVideoSessionIdentity(clean(),{fetchImpl:async(u,o)=>{seen.push([u,o]);return json({id:'SAMPLE-user'});}});assert.equal(id.principal,'SAMPLE-user');assert.equal(seen[0][0],'https://service.vidu.cn/iam/v1/users/me');assert.equal(seen[0][1].redirect,'error');assert.ok(seen[0][1].headers.Cookie.includes(SAMPLE));assert.equal(seen.length,1);});
for(const value of [{user:{id:'SAMPLE-user'}},{id:{}},{id:null},{id:''}])test(`Vidu identity rejects noncanonical ${JSON.stringify(value)}`,async()=>{await assert.rejects(()=>need().verifyVideoSessionIdentity(clean(),{fetchImpl:async()=>json(value)}));});
test('PixVerse identity uses consumer Token and rejects conflicting canonical ids',async()=>{const s={...clean(),platform:'pixverse',cookies:[cookie({name:'_ai_token',domain:'.pixverse.ai'})]};let header;const id=await need().verifyVideoSessionIdentity(s,{fetchImpl:async(u,o)=>{header=o.headers;assert.equal(u,'https://app-api.pixverse.ai/creative_platform/getUserInfo');return json({ErrCode:0,Resp:{AccountId:123}});}});assert.equal(id.principal,'123');assert.equal(header.Token,SAMPLE);await assert.rejects(()=>need().verifyVideoSessionIdentity(s,{fetchImpl:async()=>json({ErrCode:0,Resp:{AccountId:123,account_id:456}})}));});
test('unimplemented official identity stays pending instead of inventing a principal',async()=>{await assert.rejects(()=>need().verifyVideoSessionIdentity({...clean(),platform:'jimeng'}),e=>e.code==='video_session_identity_contract_pending');});
test('Jimeng precise security state is encrypted and rejects arbitrary storage keys',async()=>temp(async d=>{const a=need(),s={platform:'jimeng',origin:'https://jimeng.jianying.com',cookies:[cookie({domain:'.jianying.com'})],securityState:{xmst:SAMPLE,msuuid:'SAMPLE-id'}};const p=join(d,'jimeng.json');await a.writeVideoSessionVault(p,s,{crypt});const v=await a.readVideoSessionVault(p,{platform:'jimeng',allowPending:true,crypt});assert.equal(v.securityState.xmst,SAMPLE);assert.ok(!(await readFile(p,'utf8')).includes(SAMPLE));assert.throws(()=>a.validateVideoSessionImport({...item(),securityState:s.securityState}));assert.throws(()=>a.validateVideoSessionImport({...s,principal:null,identityEvidence:{kind:'pending-direct-verification'},securityState:{xmst:SAMPLE,arbitraryKey:'SAMPLE'}}));}));
test('verified session resolves for independent provider and fences a changed live identity',async()=>temp(async d=>{need();const p=join(d,'session.json');await vault.writeVideoSessionVault(p,clean(),{principal:'SAMPLE-user'});const provider=await import(pathToFileURL(join(root,'src/provider-video-daily.mjs')));const c=await provider.resolveVideoDailyCredential('vidu',{platform:'vidu',credentials:{kind:'file',file:p}},{path:x=>x});assert.equal(c.source,'windows-current-user-dpapi');assert.equal(c.principal,'SAMPLE-user');c.principalHash='SAMPLE-claim-hash';const seen=[];const instance=provider.createVideoDailyProvider('vidu',{fetchImpl:async(u)=>{seen.push(u);return json({id:'OTHER'});}});await assert.rejects(()=>instance.claim(c),e=>e.code==='video_session_principal_changed'&&e.beforeSubmission===true);assert.equal(seen.length,1);assert.ok(seen[0].endsWith('/users/me'));}));

const ext='ppbanlmjmecbeffacgjghocjbcfmaifk';
const hs=(key)=>({Origin:`chrome-extension://${ext}`,Authorization:`Bearer ${key}`,'X-Edge-Daily-Extension':ext,'Content-Type':'application/json'});
async function withServer(fn,{verifyIdentity,expiresInMs,now}={}){return temp(async d=>{const h=await needImport().createVideoSessionImportServer({vaultDir:d,port:0,crypt,verifyIdentity:verifyIdentity??(async s=>({principal:'SAMPLE-user',principalHash:hash(s.platform+'\0SAMPLE-user')})),expiresInMs,now});try{return await fn(h,`http://127.0.0.1:${h.address.port}`,d);}finally{await h.close();}});}
test('loopback importer persists ciphertext, reports hashes only and is single-use',async()=>withServer(async(h,url,d)=>{const r=await fetch(url+'/v1/imports',{method:'POST',headers:hs(h.key),body:JSON.stringify({version:1,imports:[item()]})});assert.equal(r.status,200);const data=await r.json();assert.equal(data.ok,true);assert.equal(data.results[0].status,'verified');assert.ok(!JSON.stringify(data).includes(SAMPLE));const raw=await readFile(join(d,'vidu.verified.json'),'utf8');assert.ok(!raw.includes(SAMPLE));const again=await fetch(url+'/v1/imports',{method:'POST',headers:hs(h.key),body:'{}'});assert.equal(again.status,401);}));
test('loopback importer rejects missing key, wrong origin and missing extension id',async()=>withServer(async(h,url)=>{for(const patch of [{Authorization:'Bearer WRONG'},{Origin:'https://HOST'},{'X-Edge-Daily-Extension':'OTHER'}]){const r=await fetch(url+'/v1/imports',{method:'POST',headers:{...hs(h.key),...patch},body:JSON.stringify({version:1,imports:[item()]})});assert.ok([401,403].includes(r.status));assert.equal(h.results.length,0);}}));
test('loopback importer rejects duplicate platforms without consuming import key',async()=>withServer(async(h,url)=>{const r=await fetch(url+'/v1/imports',{method:'POST',headers:hs(h.key),body:JSON.stringify({version:1,imports:[item(),item()]})});assert.equal(r.status,400);const good=await fetch(url+'/v1/imports',{method:'POST',headers:hs(h.key),body:JSON.stringify({version:1,imports:[item()]})});assert.equal(good.status,200);}));
test('loopback importer preserves encrypted pending session on official auth failure',async()=>withServer(async(h,url,d)=>{const r=await fetch(url+'/v1/imports',{method:'POST',headers:hs(h.key),body:JSON.stringify({version:1,imports:[item()]})});const data=await r.json();assert.equal(data.results[0].status,'pending');assert.ok(!(await readFile(join(d,'vidu.pending.json'),'utf8')).includes(SAMPLE));},{verifyIdentity:async()=>{throw Object.assign(new Error(),{code:'official_auth_rejected'});}}));
test('loopback importer has no browser execution route',async()=>withServer(async(h,url)=>{for(const path of ['/v1/execute','/v1/tasks','/v1/heartbeat']){const r=await fetch(url+path,{headers:hs(h.key)});assert.equal(r.status,404);}const health=await(await fetch(url+'/health')).json();assert.equal(health.browserDailyDependency,false);}));
const arm=async(h,url)=>{const page=await(await fetch(url+h.onboardingPath)).text();const nonce=page.match(/'X-AI-Credit-Onboarding':'([A-Za-z0-9_-]+)'/)?.[1];assert.ok(nonce);const r=await fetch(url+h.onboardingPath+'/arm',{method:'POST',headers:{Origin:url,'X-AI-Credit-Onboarding':nonce}});assert.equal(r.status,200);};
test('automatic import session stays locked until explicit local-page confirmation',async()=>withServer(async(h,url)=>{const before=await fetch(url+'/v1/import-session',{headers:hs(h.key)});assert.equal(before.status,401);const wrong=await fetch(url+'/v1/import-session',{headers:{...hs(h.key),Origin:'https://HOST'}});assert.equal(wrong.status,403);const health=await(await fetch(url+'/health')).json();assert.equal(health.armed,false);}));
test('explicit local-page confirmation allows fixed extension automatic one-use key without clipboard',async()=>withServer(async(h,url)=>{await arm(h,url);const r=await fetch(url+'/v1/import-session',{headers:hs(h.key)});assert.equal(r.status,200);const session=await r.json();assert.equal(session.importKey,h.key);assert.equal(session.extensionId,ext);assert.ok(session.expiresAtMs>Date.now()&&session.expiresAtMs<=Date.now()+300000);const imported=await fetch(url+'/v1/imports',{method:'POST',headers:hs(session.importKey),body:JSON.stringify({version:1,imports:[item()]})});assert.equal(imported.status,200);assert.equal((await fetch(url+'/v1/import-session',{headers:hs(h.key)})).status,401);}));
test('local confirmation rejects wrong origin or invalid nonce and remains locked',async()=>withServer(async(h,url)=>{for(const header of [{Origin:'https://HOST','X-AI-Credit-Onboarding':'WRONG'},{Origin:url,'X-AI-Credit-Onboarding':'WRONG'}]){const r=await fetch(url+h.onboardingPath+'/arm',{method:'POST',headers:header});assert.equal(r.status,403);}assert.equal((await fetch(url+'/v1/import-session',{headers:hs(h.key)})).status,401);}));
test('automatic import authorization expires after five minutes',async()=>{let clock=Date.now();await withServer(async(h,url)=>{await arm(h,url);clock+=300001;assert.equal((await fetch(url+'/v1/import-session',{headers:hs(h.key)})).status,401);},{now:()=>clock});});
test('deferred official identity cannot stall encrypted import acknowledgement',async()=>temp(async d=>{const a=needImport();let release;const wait=new Promise(r=>release=r);const h=await a.createVideoSessionImportServer({vaultDir:d,port:0,crypt,deferVerification:true,verifyIdentity:async s=>{await wait;return {principal:'SAMPLE-user',principalHash:hash(s.platform+'\0SAMPLE-user')};}});try{const u=`http://127.0.0.1:${h.address.port}`;const r=await fetch(u+'/v1/imports',{method:'POST',headers:hs(h.key),body:JSON.stringify({version:1,imports:[item()]})});assert.equal(r.status,200);assert.equal((await r.json()).results[0].status,'pending');release();await h.verification;assert.equal(h.results[0].state,'verified');}finally{release();await h.close();}}));
