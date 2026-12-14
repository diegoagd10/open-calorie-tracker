import {measureO} from '../p20/measure-o.mjs'
import {createHash,randomBytes} from 'node:crypto'
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
const key=()=>randomBytes(32).toString('base64url')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const sha=git('rev-parse','HEAD')
const [summary,out,expected,phase]=process.argv.slice(2)
const check=(ok,stage)=>{if(!ok)throw Object.assign(new Error('Unexpected result'),{stage})}
check(expected===sha&&!git('status','--porcelain'),'source')
check(['before','after'].includes(phase),'mode')
const dir=mkdtempSync('/tmp/oct-chain/p22/private/paired-')
const report={sha,started:new Date(),phase,scope:'Five local synthetic owners, file-backed SQLite, actual SDK and OCT consent, offline profile documents and assertion keys. No remote service or public routes.',checks:[],passed:false}
const save=()=>writeFileSync(summary,JSON.stringify(report,null,2)+'\n')
save()
const api=resolve('apps/api')
const source=part=>import(api+'/dist/'+part+'.js')
const {Database}=await source('db/database')
const {seedUser}=await source('db/seed')
const {BetterAuthWebProvider}=await source('auth/web/better-auth/provider')
const {UsersService}=await source('users/users.service')
const {AuthService}=await source('auth/auth.service')
const {OAuthConsent}=await source('auth/oauth/consent/consent')
const {registerReader,createIssuer}=await source('auth/oauth/issuer')
const {issuerReader}=await source('auth/oauth/reader')
const {claude,chatgpt,clientFixtures}=await import(api+'/test/oauth-clients.ts')
const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const config={mode:'append',origin,issuerSecret:key(),tokenHashKey:key(),readerId:'oct_reader_'+key(),readerSecret:key()}
const scope='meals:read offline_access'
const clients=[claude,chatgpt]
const owners=Array.from({length:5},(_,i)=>({username:'trial'+i,password:key()}))
const profile=clientFixtures()
const url='file:'+join(dir,'test.sqlite'),secret=key()
let db
const open=async initial=>{
 db=await Database.connect(url,secret)
 if(initial){
  for(const owner of owners)await seedUser(db,owner)
  await registerReader(db,config,config)
 }
 const web=new BetterAuthWebProvider(db,secret,new UsersService(db))
 const consent=new OAuthConsent(db,config,new AuthService(web),profile.fetch)
 const sdk=createIssuer(db,config,[],profile.fetch)
 const reader=issuerReader(sdk,config)
 await reader.verify(db)
 let tokens,access
 if(phase==='after'){
   const {OAuthAccess}=await source('auth/oauth/access')
   const {OAuthTokens}=await source('auth/oauth/tokens')
   const runtime={active:{config,issuer:sdk,reader}}
   access=new OAuthAccess(db,runtime)
   tokens=new OAuthTokens(db,runtime)
 }
 const fields=async(client,body,endpoint='token')=>new URLSearchParams(client===chatgpt?{...body,client_assertion:await profile.assertion(issuer+'/oauth2/'+endpoint),client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'}:body)
 const approve=async(client,owner)=>{
    const code_verifier=key(),state=key()
    const client_id=client.client_id,redirect_uri=client.redirect_uris[0]
    const query=new URLSearchParams({client_id,redirect_uri,state,scope:scope+' meals:append',response_type:'code',resource,code_challenge_method:'S256',code_challenge:createHash('sha256').update(code_verifier).digest('base64url')})
    const {nonce}=await consent.begin(query)
    check(nonce,'begin')
    const result=await consent.decide(nonce,{accept:true,scopes:scope.split(' '),...owner},'127.0.0.1')
    const callback=new URL(result.redirect)
    check(callback.origin+callback.pathname===redirect_uri&&callback.searchParams.get('iss')===issuer&&callback.searchParams.get('state')===state,'callback')
    const code=callback.searchParams.get('code')
    check(code,'code')
    return {grant_type:'authorization_code',client_id,redirect_uri,code,resource,code_verifier}
 }
 const send=async(body,rejected=false)=>{
    const response=tokens?await tokens.exchange(body):await sdk.handler(new Request(issuer+'/oauth2/token',{method:'POST',body}))
    const data=await response.json()
    if(rejected){check(response.status===400&&!data.access_token,'reject');return}
    check(response.status===200&&data.access_token&&data.refresh_token&&!data.scope.includes('meals:append'),'reduced token')
    if(tokens)check(!response.headers.has('set-cookie')&&response.headers.get('cache-control').includes('no-store'),'no cookies or cache')
    return data
 }
 const prepareExchange=async(client,owner)=>fields(client,await approve(client,owner))
 const refresh=async(client,data)=>fields(client,{client_id:client.client_id,grant_type:'refresh_token',resource,refresh_token:data.refresh_token})
 return {approve,prepareExchange,fields,refresh,send,tokens,access,reader}
}
try{
 let service=await open(true)
 const ops={}
 for(const client of clients){
   const code=await service.approve(client,owners[0])
   await service.send(await service.fields(client,{...code,code_verifier:key()}),true)
   await service.send(await service.fields(client,{...code,resource:resource+'/'}),true)
   const pair=await service.send(await service.fields(client,code))
   const rotated=await service.send(await service.refresh(client,pair))
   const first=await service.reader.introspect(rotated.access_token)
   check(first.active&&first.client_id===client.client_id&&first.aud===resource,'introspection')
   const result={client:client.client_name,badVerifier:400,wrongAudience:400,exchange:200,refresh:200,activeIntrospection:true}
   if(service.tokens){
     const actor=await service.access.resolve(rotated.access_token)
     check(actor?.kind==='oauth'&&actor.permissions.join(' ')==='meals:read'&&actor.userId===1,'permissions')
     check(!await service.access.resolve(rotated.refresh_token),'refresh not bearer')
     const abandon=await service.approve(client,owners[0])
     await db.db.run('UPDATE oauth_pending SET expires_at=0')
     await service.send(await service.fields(client,abandon),true)
     check((await service.access.resolve(rotated.access_token))?.grantId===actor.grantId,'preserve')
     await service.send(await service.refresh(client,pair),true)
     check(!await service.access.resolve(rotated.access_token),'replay')
     const b=await service.approve(client,owners[0])
     const second=await service.send(await service.fields(client,b))
     await service.send(await service.fields(client,b),true)
     check(!await service.access.resolve(second.access_token),'double code')
     const next=await service.send(await service.prepareExchange(client,owners[0]))
     db.close()
     service=await open(false)
     check(!await service.access.resolve(rotated.access_token)&&!await service.access.resolve(second.access_token),'restart')
     check((await service.access.resolve(next.access_token))?.userId===1,'reconnect')
     const revoke=async()=>service.tokens.revoke(await service.fields(client,{client_id:client.client_id,token:next.refresh_token},'revoke'))
     check((await revoke()).status===200&&(await revoke()).status===200,'idempotent revoke')
     check(!await service.access.resolve(next.access_token),'revoked')
     const counts=await db.db.get('SELECT (SELECT count(*) FROM issuer_user) AS subjects,(SELECT count(*) FROM issuer_session) AS sessions,(SELECT count(*) FROM issuer_verification) AS codes,(SELECT count(*) FROM issuer_oauth_access_token) AS tokens,(SELECT count(*) FROM issuer_oauth_refresh_token) AS refresh,(SELECT count(*) FROM ba_session) AS web')
     check(Object.values(counts).every(value=>!value),'leftovers')
     Object.assign(result,{actor:'oauth',permissions:['meals:read'],abandonPreserved:true,duplicateCodeRejected:true,reusedRefreshRevoked:true,retiredAccessDeniedAfterRestart:true,repeatRevocation:200,remaining:counts})
   }else{
     const counts=await db.db.get('SELECT count(*) AS n FROM oauth_connections')
     check(counts.n===0,'pre-implementation')
     result.activeGrants=counts.n
   }
   report.checks.push(result)
   save()
   const prefix=client.client_name+'.'
   let i=0
   const prepare=()=>service.prepareExchange(client,owners[i++%owners.length])
   ops[prefix+'token']={prepare:async()=>{const body=await prepare();return ()=>service.send(body)}}
   ops[prefix+'refresh']={prepare:async()=>{const body=await service.refresh(client,await service.send(await prepare()));return ()=>service.send(body)}}
 }
 await measureO({out,where:'File-backed synthetic SQLite, in-process private issuer and consent. Time only exchange and refresh. Five owners for simultaneous samples. P21 control uses SDK, P22 uses OCT tokens including live authorization, introspection and cleanup.',servers:[{sha,ops}],budget:200})
 check(!process.exitCode,'performance')
 report.passed=true
}catch(error){
 report.failure=error.stage??error.name
 report.location=String(error.stack).split('\n').filter(s=>s.includes('proof.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{db?.close();rmSync(dir,{recursive:true,force:true});report.finished=new Date();save();console.log(report.passed?'Both local profiles passed':report.failure)}
