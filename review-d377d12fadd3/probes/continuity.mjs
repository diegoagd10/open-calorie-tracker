import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {mock} from 'node:test'
const key=()=>randomBytes(32).toString('base64url')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const [output,base,head,preview]=process.argv.slice(2)
const check=(value,reason)=>{if(!value)throw Object.assign(new Error('unexpected response'),{stage:reason})}
if(!preview)check(git('rev-parse','HEAD')===head&&!git('status','--porcelain'),'clean source')
const report={base,head,started:new Date(),scope:'Three local compiled builds on the same disposable SQLite, synthetic owner, both synthetic clients with local metadata. Only the JWT boundary probe changes the API clock.',steps:[],passed:false}
const api=resolve('apps/api')

const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const owner={username:'sandbox',password:key()}
const folder=mkdtempSync('/tmp/oct-chain/p31/private/measure-')
const env={NODE_ENV:'test',DATABASE_URL:'file:'+join(folder,'main.sqlite'),JWT_SECRET:key(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:key(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test',OCT_WEB_SECRET:key(),OCT_MCP_OAUTH:'append',OCT_PUBLIC_API_ORIGIN:origin,OCT_ISSUER_SECRET:key(),OCT_TOKEN_HASH_KEY:key(),OCT_READER_ID:'oct_reader_'+key(),OCT_READER_SECRET:key()}
Object.assign(process.env,env)
const {clientFixtures,claude,chatgpt}=await import(api+'/test/oauth-clients.ts')
const profiles=clientFixtures()
const time=new Date()
const start=async (build,seed)=>{
const source=part=>import(build+'/dist/'+part+'.js')
const {AppConfig}=await source('config/config')
const config=AppConfig.fromEnv(env)
const {Database}=await source('db/database')
const {seedFoodEntry,seedWaterEntry,seedUser,seedApiKey}=await source('db/seed')
const {createIssuer,registerReader}=await source('auth/oauth/issuer')
const {issuerReader}=await source('auth/oauth/reader')
const {OAuthRuntime}=await source('auth/oauth/runtime')
const {createApp}=await source('app')
let apiKey
if(seed){
 const database=await Database.connect(env.DATABASE_URL,config.webSecret)
 try{
   for(const username of [owner.username,'second']){
    await seedUser(database,{username,password:username===owner.username?owner.password:key()})
    await seedFoodEntry(database,{username,name:'Oatmeal',servingSize:'bowl',quantity:1,calories:150,loggedAt:time})
    await seedWaterEntry(database,{username,amount:8,loggedAt:time})
   }
   apiKey=await seedApiKey(database,{username:owner.username,name:'Automation',expiresIn:'30d'},env.API_KEY_SECRET)
   await registerReader(database,config.oauth,config.oauth)
 }finally{database.close()}
}
 const app=await createApp({oauth:{transport:profiles.fetch}})
 await app.listen(0,'127.0.0.1')
 const db=app.get(Database)
 const sdk=createIssuer(db,config.oauth,[],profiles.fetch)
 Object.assign(app.get(OAuthRuntime).active,{issuer:sdk,reader:issuerReader(sdk,config.oauth)})
 const base=await app.getUrl()
 const http=async(path,status=200,init={})=>{
  const response=await fetch(base+path,{...init,redirect:'manual',signal:AbortSignal.timeout(10000)})
  check(response.status===status,'expected '+status+' got '+response.status+' at '+path.split('?')[0])
  return response
 }
 const sign=async(client,data,path='token')=>new URLSearchParams({...data,client_id:client.client_id,...(client===chatgpt?{client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',client_assertion:await profiles.assertion(issuer+'/oauth2/'+path)}:{})})
 const connect=async(client,append=false)=>{
   const verifier=key(),state=key()
   const redirect_uri=client.redirect_uris[0]
   const query=new URLSearchParams({client_id:client.client_id,redirect_uri,resource,state,response_type:'code',scope:append?'meals:read meals:append offline_access':'meals:read offline_access',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
   const begin=await http('/api/auth/oauth2/authorize?'+query,303)
   const cookie=begin.headers.getSetCookie()[0].split(';')[0]
   const page=await (await http('/connect',200,{headers:{cookie}})).text()
   const csrf=/name="csrf" value="([^"]+)"/.exec(page)?.[1]
   check(csrf,'CSRF')
   const decision=await http('/connect',303,{method:'POST',headers:{origin,cookie},body:new URLSearchParams({csrf,...owner,decision:'allow',offline:'yes',...(append?{append:'yes'}:{})})})
   const location=new URL(decision.headers.get('location'))
   check(location.origin+location.pathname===redirect_uri&&location.searchParams.get('iss')===issuer&&location.searchParams.get('state')===state,'destination')
   const code=location.searchParams.get('code')
   const data=await (await http('/api/auth/oauth2/token',200,{method:'POST',body:await sign(client,{grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri,resource})})).json()
   check(data.access_token&&data.refresh_token,'tokens')
   return data
 }
 const revoke=async(client,token)=>{await http('/api/auth/oauth2/revoke',200,{method:'POST',body:await sign(client,{token},'revoke')})}
 let sequence=0
 const rpc=async(path,bearer,method,params={},status=200)=>{
   const response=await http(path,status,{method:'POST',headers:{accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18','content-type':'application/json','x-forwarded-for':'192.0.2.'+(1+Math.floor(sequence++/60)),...(bearer?{authorization:'Bearer '+bearer}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
   if(status!==200)return response
   check(!response.headers.has('mcp-session-id'),'stateless')
   const json=await response.json()
   check(json.result&&!json.error,'MCP result')
   return json.result
 }
 return {app,db,apiKey,http,connect,revoke,rpc}
}
let marker,previous,oldToken,apiJwt,apiKey,legacy,grants
const month=30*24*60*60
const old=resolve(preview||'/tmp/oct-chain/p31/sandbox/prior-release/api')
const {SignJWT,jwtVerify}=createRequire(join(api,'package.json'))('jose')
const signToken=(iat,exp)=>new SignJWT({iat,exp,iss:env.JWT_ISSUER,aud:env.JWT_AUDIENCE,sub:'1'}).setProtectedHeader({alg:'HS256',typ:'JWT'}).sign(new TextEncoder().encode(env.JWT_SECRET))
const exercise=async (tag,build)=>{
 const {app,db,apiKey:seeded,http,connect,rpc}=await start(build,tag==='previous')
 const checkAt=(ok,n)=>check(ok,tag+' '+n)
 const session=async value=>(await (await http('/v1/session',200,{headers:{authorization:'Bearer '+value}})).json()).state
 const profile=async(value,status)=>{const r=await http('/v1/settings/profile',status,{headers:{authorization:'Bearer '+value}});await r.body?.cancel()}
 const login=async()=> (await (await http('/v1/login',200,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(owner)})).json()).accessToken
 const exchange=async()=> (await (await http('/v1/token',200,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({apiKey})})).json()).accessToken
 try{
  if(tag==='previous'){
   marker=db.identity.cutoff
   legacy=await signToken(marker,marker+month)
   previous=await login()
   apiKey=seeded.key
   apiJwt=await exchange()
   grants=await Promise.all([connect(claude,false),connect(chatgpt,true)])
  }
  checkAt(db.identity.cutoff===marker,'original cutoff')
  checkAt(previous.startsWith('oct_web_')&&await session(previous)==='authenticated','native session')
  await profile(previous,200)
  if(tag==='candidate'){
    oldToken=await login()
    checkAt(oldToken.startsWith('oct_web_')&&oldToken!==previous,'new login')
    checkAt(await session(legacy)==='anonymous','pre-cutover signed credential')
    await profile(legacy,401)
    await rpc('/v1/mcp',legacy,'tools/list',{},401)
    await rpc('/mcp',legacy,'tools/list',{},401)
  }
  if(oldToken)await profile(oldToken,200)
  const keyTokens=[apiKey,apiJwt,await exchange()]
  for(const jwt of keyTokens){
   const tools=await rpc('/v1/mcp',jwt,'tools/list')
   checkAt(tools.tools.length===14,'legacy tool inventory')
   const called=await rpc('/v1/mcp',jwt,'tools/call',{name:'get_food_entry',arguments:{id:1}})
   checkAt(called.structuredContent?.name==='Oatmeal','key read')
   await rpc('/mcp',jwt,'tools/list',{},401)
   if(jwt!==apiKey)await http('/v1/serving-sizes',200,{headers:{authorization:'Bearer '+jwt}})
  }
  const rows=await db.db.get("SELECT count(*) AS active FROM oauth_connections WHERE revoked_at IS NULL AND sub IS NOT NULL")
  checkAt(rows.active===2,'native grants')
  const tools=[]
  for(const [i,tokens] of grants.entries()){
   const result=await rpc('/mcp',tokens.access_token,'tools/list')
   const count=result.tools.length
   checkAt(count===(i===0?2:3),'scope')
   const called=await rpc('/mcp',tokens.access_token,'tools/call',{name:'get_food_entry',arguments:{id:1}})
   checkAt(called.structuredContent.name==='Oatmeal','delegated owner')
   await rpc('/v1/mcp',tokens.access_token,'tools/list',{},401)
   tools.push(count)
  }
  const o={tag,originalCutoff:true,existingNativeSession:'authenticated',newNativeSession:!!oldToken,apiKey:true,originalApiJwt:true,exchangedApiJwt:true,keyTools:14,activeConnections:rows.active,delegatedTools:tools}
  const now=marker+month
  const afterCutover=await signToken(marker+1,now+1)
  mock.timers.enable({apis:['Date'],now:(now-1)*1000})
  try{
    if(tag!=='rollback'){
     await jwtVerify(legacy,new TextEncoder().encode(env.JWT_SECRET),{issuer:env.JWT_ISSUER,audience:env.JWT_AUDIENCE})
     o.finalSecond=await session(legacy)
     checkAt(o.finalSecond===(tag==='previous'?'authenticated':'anonymous'),'final second')
     await profile(legacy,tag==='previous'?200:401)
    }
    mock.timers.setTime(now*1000)
    o.deadline=await session(legacy)
    checkAt(o.deadline==='anonymous','expired')
    await profile(legacy,401)
    await jwtVerify(afterCutover,new TextEncoder().encode(env.JWT_SECRET),{issuer:env.JWT_ISSUER,audience:env.JWT_AUDIENCE})
    o.postCutover=await session(afterCutover)
    checkAt(o.postCutover==='anonymous','postcutover issuance')
    await profile(afterCutover,401)
  }finally{mock.timers.reset()}
  report.steps.push(o)
 }finally{await app.close()}
}
try{
 for(const step of [['previous',old],['candidate',api],['rollback',old]])await exercise(...step)
 report.passed=true
}catch(error){
 report.failure=error.stage??error.name
 report.location=String(error.stack).split('\n').filter(s=>s.includes('.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{
 rmSync(folder,{recursive:true,force:true})
 report.finished=new Date()
 writeFileSync(output,JSON.stringify(report,null,2)+'\n')
 console.log(report.passed?'Verified local clock and continuity':'Failed at '+report.failure)
}
