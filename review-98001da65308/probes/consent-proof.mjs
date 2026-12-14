import {measureO} from '../p20/measure-o.mjs'
import {createHash,randomBytes} from 'node:crypto'
import {copyFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
const key=()=>randomBytes(32).toString('base64url')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const sha=git('rev-parse','HEAD')
const [summary,out,expected]=process.argv.slice(2)
const check=(ok,step)=>{if(!ok)throw Object.assign(new Error('condition failed'),{stage:step})}
check(expected===sha&&!git('status','--porcelain'),'source')
const report={sha,started:new Date(),scope:'Synthetic converted SQLite copy and fresh database, in-process OCT, local client metadata and signing keys. OAuth public routes remain unmounted.',checks:[],passed:false}
const save=()=>writeFileSync(summary,JSON.stringify(report,null,2)+'\n')
save()
const api=resolve('apps/api')
const source=part=>import(api+'/dist/'+part+'.js')
const {Database}=await source('db/database')
const {BetterAuthWebProvider}=await source('auth/web/better-auth/provider')
const {UsersService}=await source('users/users.service')
const {AuthService}=await source('auth/auth.service')
const {OAuthConsent}=await source('auth/oauth/consent/consent')
const {consentIssuer}=await source('auth/oauth/consent/action')
const {registerReader}=await source('auth/oauth/issuer')
const {claude,chatgpt,clientFixtures}=await import(api+'/test/oauth-clients.ts')
const {SEED_USER}=await import(resolve('apps/web/test/fixtures.ts'))
const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const config={mode:'append',origin,issuerSecret:key(),tokenHashKey:key()}
const reader={readerId:'oct_reader_'+key(),readerSecret:key()}
const scope='meals:read offline_access'
const clients=[claude,chatgpt]
const exercise=async(migrated)=>{
 const path=join(mkdtempSync('/tmp/oct-chain/p21/private/isolated-'),'copy.sqlite')
 if(migrated)copyFileSync('/tmp/oct-chain/private-synthetic/p15/startup.sqlite',path)
 const db=await Database.connect('file:'+path,key())
 try{
  await registerReader(db,config,reader)
  const web=new BetterAuthWebProvider(db,db.identity.secret,new UsersService(db))
  const auth=new AuthService(web)
  const owner=migrated?SEED_USER:{username:'Localtrial',password:key()}
  if(!migrated)await web.end(await web.signUp({...owner,confirmPassword:owner.password}))
  const ownerId=(await db.db.get('select id from users')).id
  const fixture=clientFixtures()
  const consent=new OAuthConsent(db,config,auth,fixture.fetch)
  const sdk=consentIssuer(db,config,fixture.fetch)
  const fields=async (client,body)=>client===chatgpt?{...body,client_assertion:await fixture.assertion(issuer+'/oauth2/token'),client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'}:body
  const begin=async client=>{
    const verifier=key(),state=key()
    const query=new URLSearchParams({client_id:client.client_id,redirect_uri:client.redirect_uris[0],state,scope:scope+' meals:append',response_type:'code',resource,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
    const {nonce}=await consent.begin(query)
    check(nonce,'begin')
    return {nonce,state,verifier}
  }
  const decide=async (client,{nonce,state,verifier},accept=true)=>{
    const result=await consent.decide(nonce,accept?{accept,scopes:scope.split(' '),...owner}:{accept},'127.0.0.1')
    check(Object.keys(result).join()==='redirect','only callback')
    const callback=new URL(result.redirect)
    check(callback.origin+callback.pathname===client.redirect_uris[0]&&callback.searchParams.get('iss')===issuer&&callback.searchParams.get('state')===state,'callback')
    const code=callback.searchParams.get('code')
    check(accept?code:!code&&callback.searchParams.get('error')==='access_denied','code')
    if(accept)return {grant_type:'authorization_code',client_id:client.client_id,redirect_uri:client.redirect_uris[0],code,resource,code_verifier:verifier}
  }
  const send=async body=>{
    const response=await sdk.handler(new Request(issuer+'/oauth2/token',{method:'POST',body:new URLSearchParams(body)}))
    const data=await response.json()
    check(response.status===200&&data.access_token&&data.refresh_token&&!data.scope.includes('meals:append'),'reduced token')
    return data
  }
  const prepareExchange=async client=>fields(client,await decide(client,await begin(client)))
  const refresh=async(client,data)=>fields(client,{client_id:client.client_id,grant_type:'refresh_token',resource,refresh_token:data.refresh_token})
  const ops={}
  for(const client of clients){
    const start=performance.now()
    const first=await begin(client)
    const firstResolutionMs=+(performance.now()-start).toFixed(3)
    const view=await consent.inspect(first.nonce)
    check(view.client.id===client.client_id&&view.scopes.length===3,'view')
    await decide(client,first,false)
    const bad=await begin(client)
    await db.db.run("UPDATE oauth_intents SET signed_query=signed_query || '&state=changed'")
    let rejected=0
    try{await consent.inspect(bad.nonce)}catch(e){rejected=e.getStatus()}
    check(rejected===400,'tamper')
    const body=await prepareExchange(client)
    const pending=await db.db.all("select owner_id,scopes from oauth_pending")
    check(pending.length&&pending.every(row=>row.owner_id===ownerId&&!row.scopes.includes('meals:append')),'pending')
    const result=await send(body)
    await send(await refresh(client,result))
    const counts=await db.db.get('select (select count(*) from ba_session) as web,(select count(*) from oauth_connections) as active')
    check(!counts.web&&!counts.active,'no sessions or premature access')
    const probe=await sdk.handler(new Request(issuer+'/open-subject',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}))
    check(probe.status===404&&!probe.headers.has('set-cookie'),'private action')
    report.checks.push({account:migrated?'converted':'fresh',client:client.client_name,firstResolutionMs,cancellation:'access_denied',tampered:400,exactCallback:true,resultFields:['redirect'],privateAction:404,webSessions:counts.web,activeGrants:counts.active,pkceExchange:true,reducedScopes:true,refresh:true})
    save()
    const prefix=client.client_name+'.'
    ops[prefix+'authorize']=()=>begin(client)
    ops[prefix+'decision.owner']={prepare:async()=>{const b=await begin(client);return ()=>decide(client,b)}}
    ops[prefix+'token']={prepare:async()=>{const b=await prepareExchange(client);return ()=>send(b)}}
    ops[prefix+'refresh']={prepare:async()=>{const b=await refresh(client,await send(await prepareExchange(client)));return ()=>send(b)}}
  }
  if(!migrated&&out!=='-'){
   const {authorizationMetadata,resourceMetadata}=await source('auth/oauth/metadata')
   ops['discovery.issuer']=async()=>check(authorizationMetadata(config).issuer===issuer,'issuer discovery')
   ops['discovery.resource']=async()=>check(resourceMetadata(config).resource===resource,'resource discovery')
   await measureO({out,where:'In-process local OCT and SDK. Decision includes real owner password verification and cleanup. Signing and setup excluded from each timed exchange.',servers:[{sha,ops}],budget:{decision:500,other:200}})
   check(!process.exitCode,'performance')
  }
 }finally{db.close()}
}
try{await exercise(true);await exercise(false);report.passed=true}
catch(error){
 report.failure=error.stage??error.name
 report.location=String(error.stack).split('\n').filter(s=>s.includes('consent-proof.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{report.finished=new Date();save();console.log(report.passed?'Both owner and client pairs passed':report.failure)}
