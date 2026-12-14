import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {migrate} from './owner.mjs'
const key=()=>randomBytes(32).toString('base64url')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const [summary,phase,expected]=process.argv.slice(2)
const check=(value,reason)=>{if(!value)throw Object.assign(new Error('unexpected response'),{stage:reason})}
const sha=expected==='trial'?'trial':git('rev-parse','HEAD')
check(sha===expected&&(sha==='trial'||!git('status','--porcelain')),'source')
const report={sha,phase,started:new Date(),scope:'Loopback Nest with a disposable SQLite database, signed synthetic clients, two synthetic owners, one converted or fresh and one independent, PKCE, no external service.',checks:[],passed:false}
const save=()=>writeFileSync(summary,JSON.stringify(report,null,2)+'\n')
save()
const api=resolve('apps/api')
const source=part=>import(api+'/dist/'+part+'.js')
const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const owner={username:'sandbox',password:key()}
const folder=mkdtempSync('/tmp/oct-rehearsal-')
const env={NODE_ENV:'test',DATABASE_URL:'file:'+join(folder,'main.sqlite'),JWT_SECRET:key(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:key(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test',OCT_WEB_SECRET:key(),OCT_MCP_OAUTH:'append',OCT_PUBLIC_API_ORIGIN:origin,OCT_ISSUER_SECRET:key(),OCT_TOKEN_HASH_KEY:key(),OCT_READER_ID:'oct_reader_'+key(),OCT_READER_SECRET:key()}
Object.assign(process.env,env)
const {AppConfig}=await source('config/config')
const config=AppConfig.fromEnv(env)
const {Database}=await source('db/database')
const {seedFoodEntry,seedWaterEntry,seedUser,seedApiKey}=await source('db/seed')
const {createIssuer,registerReader}=await source('auth/oauth/issuer')
const {issuerReader}=await source('auth/oauth/reader')
const {OAuthRuntime}=await source('auth/oauth/runtime')
const {createApp}=await source('app')
const {clientFixtures,claude,chatgpt}=await import(api+'/test/oauth-clients.ts')
const profiles=clientFixtures()
const time=new Date('2026-10-26T13:00:00Z')
const day={date:'2026-10-26',timeZone:'America/New_York'}
const start=async(initial=false)=>{
 if(initial&&phase==='migrated')await migrate(folder,config,owner)
 const database=await Database.connect(env.DATABASE_URL,config.webSecret)
 try{if(initial){
   for(const username of [owner.username,'second']){
    if(phase==='fresh'||username!==owner.username)await seedUser(database,{username,password:username===owner.username?owner.password:key()})
    await seedFoodEntry(database,{username,name:'Breakfast',servingSize:'bowl',quantity:1,calories:150,loggedAt:time})
    await seedWaterEntry(database,{username,amount:8,loggedAt:time})
   }
   await seedApiKey(database,{username:owner.username,name:'Automation',expiresIn:'30d'},env.API_KEY_SECRET)
   await registerReader(database,config.oauth,config.oauth)
 }}finally{database.close()}
 const app=await createApp({oauth:{transport:profiles.fetch}})
 await app.listen(0,'127.0.0.1')
 const db=app.get(Database)
 if(process.env.OCT_MCP_OAUTH!=='off'){
 const sdk=createIssuer(db,config.oauth,[],profiles.fetch)
 Object.assign(app.get(OAuthRuntime).active,{issuer:sdk,reader:issuerReader(sdk,config.oauth)})
 }
 const base=await app.getUrl()
 const http=async(path,status=200,init={})=>{
  const response=await fetch(base+path,{...init,redirect:'manual',signal:AbortSignal.timeout(10000)})
  check(response.status===status,'expected '+status+' got '+response.status+' at '+path.split('?')[0])
  return response
 }
 const sign=async(client,data,path='token')=>new URLSearchParams({...data,client_id:client.client_id,...(client===chatgpt?{client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',client_assertion:await profiles.assertion(issuer+'/oauth2/'+path)}:{})})
 const connect=async(client,append=false,cancel=false)=>{
   const verifier=key(),state=key()
   const redirect_uri=client.redirect_uris[0]
   const query=new URLSearchParams({client_id:client.client_id,redirect_uri,resource,state,response_type:'code',scope:process.env.OCT_MCP_OAUTH==='read'?'meals:read offline_access':'meals:read meals:append offline_access',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})
   const begin=await http('/api/auth/oauth2/authorize?'+query,303)
   const cookie=begin.headers.getSetCookie()[0].split(';')[0]
   const page=await (await http('/connect',200,{headers:{cookie}})).text()
   const csrf=/name="csrf" value="([^"]+)"/.exec(page)?.[1]
   check(csrf,'CSRF')
   const decision=await http('/connect',303,{method:'POST',headers:{origin,cookie},body:new URLSearchParams(cancel?{csrf,decision:'deny'}:{csrf,...owner,decision:'allow',offline:'yes',...(append?{append:'yes'}:{})})})
   const location=new URL(decision.headers.get('location'))
   check(location.origin+location.pathname===redirect_uri&&location.searchParams.get('iss')===issuer&&location.searchParams.get('state')===state,'destination')
   if(cancel){check(location.searchParams.get('error')==='access_denied'&&!location.searchParams.has('code'),'cancel');return}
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
 return {app,db,sign,http,connect,revoke,rpc}
}
let current
const record=(what,details={})=>{report.checks.push({what,...details});save()}
const boot=async(mode,initial=false)=>{
 if(current){await current.app.close();current=null}
 process.env.OCT_MCP_OAUTH=mode
 current=await start(initial)
}
const hit=async(path,status=200,bearer=null,body=null,method=body?'POST':'GET')=>{
 const receipt=await current.http(path,status,{method,headers:{'content-type':'application/json',...(bearer?{authorization:'Bearer '+bearer}:{})},...(body?{body:JSON.stringify(body)}:{})})
 return status===204?null:receipt.json()
}
const list=(access,status=200)=>current.rpc('/mcp',access,'tools/list',{},status)
const call=(access,name,args,status=200)=>current.rpc('/mcp',access,'tools/call',{name,arguments:args},status)
const settings=async()=> (await hit('/v1/settings/connections',200,web)).connections
const disconnect=async client=>{
 const row=(await settings()).find(x=>x.client===client.client_name)
 check(row,'connection missing')
 await hit('/v1/settings/connections/'+row.grantId,204,web,null,'DELETE')
}
const refresh=async(client,pair,status=200)=>{
 const body=await current.sign(client,{grant_type:'refresh_token',refresh_token:pair.refresh_token,resource})
 const reply=await (await current.http('/api/auth/oauth2/token',status,{method:'POST',body})).json()
 if(status===200)check(reply.refresh_token&&reply.access_token&&reply.refresh_token!==pair.refresh_token,'rotate')
 else check(!reply.access_token,'refresh blocked')
 return reply
}
const breakfast=async token=>{
 const result=await call(token,'get_meals',day)
 const rows=result.structuredContent?.entries
 check(!result.isError&&rows.some(x=>x.name==='Breakfast'),'read breakfast')
 return rows
}
let web
try{
 await boot('append',true)
 web=(await hit('/v1/login',200,null,owner)).accessToken
 check(web.startsWith('oct_web_'),'native login')
 const anonymous=await list(null,401)
 check(anonymous.headers.get('www-authenticate').includes('/.well-known/oauth-protected-resource/mcp'),'challenge')
 record('Native session and unauthenticated MCP challenge',{status:401,protocol:'2025-06-18'})
 const apiKey=await hit('/v1/settings/api-keys',201,web,{name:'Probe',expiresIn:'30d'})
 const jwt=(await hit('/v1/token',200,null,{apiKey:apiKey.key})).accessToken
 const pairs=new Map()
 for(const client of [claude,chatgpt]){
   const name=client.client_name
   await current.connect(client,false,true)
   check(!(await settings()).some(x=>x.client===name),'cancelled connection')
   const limited=await current.connect(client)
   const read=limited.access_token
   check(!limited.scope.includes('meals:append')&&(await list(read)).tools.length===2,'reduction')
   const prior=await breakfast(read)
   check((await call(read,'delete_food_entry',{id:prior[0].id})).isError,'delete refused')
   const args={loggedAt:time.toISOString(),name:'Apple',calories:80,quantity:1,servingSize:'piece',requestId:randomUUID()}
   const denied=await call(read,'log_food',args)
   check(denied.isError&&JSON.stringify(denied._meta).includes('insufficient_scope'),'challenge insufficient')
   check(JSON.stringify(await breakfast(read))===JSON.stringify(prior),'unchanged after denials')
   const pair=await current.connect(client,true)
   await list(read,401)
   const acc=pair.access_token
   const logged=await call(acc,'log_food',args)
   const replay=await call(acc,'log_food',args)
   check(!logged.isError&&logged.structuredContent.id===replay.structuredContent.id,'log replay')
   const entries=(await hit('/v1/daily-log?date=2026-10-26&timeZone=America%2FNew_York',200,web)).entries
   check(entries.filter(e=>e.id===logged.structuredContent.id&&e.type==='food'&&e.calories===80).length===1,'diary readback')
   const renewed=await refresh(client,pair)
   check((await list(renewed.access_token)).tools.length===3,'renew permissions')
   await disconnect(client)
   await list(renewed.access_token,401)
   await refresh(client,renewed,400)
   await call(renewed.access_token,'log_food',{...args,requestId:randomUUID()},401)
   const again=await current.connect(client,true)
   await breakfast(again.access_token)
   pairs.set(client,again)
   record('Cancel, reduce, check denial, reconnect, append, retry, rotate, disconnect, reconnect',{name,method:client.token_endpoint_auth_method,issuer:true,pkce:'S256',newEntries:1,accessAfterDisconnect:401,refreshAfterDisconnect:400})
 }
 const next=key()
 await hit('/v1/settings/password',204,web,{currentPassword:owner.password,newPassword:next,confirmPassword:next},'PUT')
 await hit('/v1/login',401,null,owner)
 owner.password=next
 const recent=(await hit('/v1/login',200,null,owner)).accessToken
 await boot('append')
 check((await hit('/v1/settings/profile',200,web)).username===owner.username,'preserve prior authenticated session')
 await hit('/v1/logout',204,web,{})
 await hit('/v1/settings/profile',401,web)
 web=recent
 check((await settings()).length===2,'post-password grants')
 for(const client of pairs.keys())check((await breakfast(pairs.get(client).access_token)).length===3,'restart continuity')
 for(const token of [jwt,(await hit('/v1/token',200,null,{apiKey:apiKey.key})).accessToken]){
   const tools=await current.rpc('/v1/mcp',token,'tools/list')
   check(tools.tools.length===14,'classic')
 }
 record('Password rotation and restart preserved meals, connections, both web sessions until logout, API key and JWT')
 await disconnect(claude)
 await list(pairs.get(claude).access_token,401)
 await breakfast(pairs.get(chatgpt).access_token)
 record('Disconnecting one client preserved the other')
 await boot('read')
 await list(pairs.get(chatgpt).access_token,401)
 const limited=await current.connect(chatgpt)
 check((await list(limited.access_token)).tools.length===2,'read only')
 await boot('off')
 await list(limited.access_token,404)
 check((await settings()).length===1,'off administration')
 await disconnect(chatgpt)
 check((await settings()).length===0,'off disconnect')
 await boot('append')
 await list(limited.access_token,401)
 check((await settings()).length===0,'no resurrection')
 record('Read then off preserved owner control. Reopening did not restore old grants.')
 report.passed=true
}catch(e){
 report.failure=e.stage??e.name
 report.locations=String(e.stack).split('\n').filter(s=>s.includes('.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{
 if(current)await current.app.close()
 rmSync(folder,{recursive:true,force:true})
 report.finished=new Date()
 save()
 console.log(report.passed?'Local profile rehearsal passed':report.failure)
}
