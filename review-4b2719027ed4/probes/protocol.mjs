import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {measureO} from './measure-o.mjs'
const key=()=>randomBytes(32).toString('base64url')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const [summary,out,expected,phase]=process.argv.slice(2)
const check=(value,reason)=>{if(!value)throw Object.assign(new Error('unexpected response'),{stage:reason})}
const sha=git('rev-parse','HEAD')
check(sha===expected&&!git('status','--porcelain'),'source')
const report={sha,phase,started:new Date(),scope:'Loopback Nest with a disposable SQLite database, signed synthetic clients, two synthetic owners, PKCE, no external service.',checks:[],passed:false}
const save=()=>writeFileSync(summary,JSON.stringify(report,null,2)+'\n')
save()
const api=resolve('apps/api')
const source=part=>import(api+'/dist/'+part+'.js')
const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const owner={username:'sandbox',password:key()}
const folder=mkdtempSync('/tmp/oct-chain/p26/private/measure-')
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
const start=async()=>{
 const database=await Database.connect(env.DATABASE_URL,config.webSecret)
 let apiKey
 try{
   for(const username of [owner.username,'second']){
    await seedUser(database,{username,password:username===owner.username?owner.password:key()})
    await seedFoodEntry(database,{username,name:'Breakfast',servingSize:'bowl',quantity:1,calories:150,loggedAt:time})
    await seedWaterEntry(database,{username,amount:8,loggedAt:time})
   }
   apiKey=await seedApiKey(database,{username:owner.username,name:'Automation',expiresIn:'30d'},env.API_KEY_SECRET)
   await registerReader(database,config.oauth,config.oauth)
 }finally{database.close()}
 const app=await createApp({oauth:{transport:profiles.fetch}})
 if(phase==='before'||phase==='after'){
   const {mountDelegatedMcp}=await source('mcp/delegated-http')
   mountDelegatedMcp(app)
 }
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
const ops={}
const {app,db,apiKey,http,connect,revoke,rpc}=await start()
try{
 const classic='/v1/mcp'
 const json=async(path,body)=>(await http(path,200,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json()
 const apiJwt=(await json('/v1/token',{apiKey:apiKey.key})).accessToken
 const web=(await json('/v1/login',owner)).accessToken
 const init={protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'Rehearsal',version:'1'}}
 const catalog=await rpc(classic,apiJwt,'tools/list')
 check(catalog.tools.length===14,'original tool count')
 for(const tool of catalog.tools)check(tool.name!=='get_meals','legacy surface')
 const call=async(bearer,args)=>rpc('/mcp',bearer,'tools/call',{name:'log_food',arguments:args})
 const counts=()=>db.db.get('SELECT (SELECT count(*) FROM food_entries) AS foods,(SELECT count(*) FROM serving_sizes) AS sizes,(SELECT count(*) FROM serving_size_keys) AS keys')
 const food=()=>({requestId:randomUUID(),loggedAt:time.toISOString(),name:'Apples',quantity:2,calories:80,protein:1,servingSize:randomUUID()})
 for(const client of [claude,chatgpt]){
   const original=await counts()
   const {access_token:read}=await connect(client)
   check((await call(read,food())).isError,'hidden write')
   check(JSON.stringify(await counts())===JSON.stringify(original),'read only unchanged')
   const {access_token:bearer}=await connect(client,true)
   const tools=(await rpc('/mcp',bearer,'tools/list')).tools
   const log=tools.find(t=>t.name==='log_food')
   if(phase==='before'){
    check(!log&&(await call(bearer,food())).isError,'not yet exposed')
    check(JSON.stringify(await counts())===JSON.stringify(original),'not yet enabled')
    report.checks.push({client:client.client_name,count:tools.length,readRefused:true,appendRefused:true,unchanged:original})
    continue
   }
   check(tools.length===3&&log&&!log.annotations.readOnlyHint&&log.annotations.idempotentHint&&log.securitySchemes[0].scopes.join(' ')==='meals:read meals:append','append descriptor')
   const {requestId,...withoutId}=food()
   check((await call(bearer,withoutId)).isError,'requires UUID')
   check((await call(bearer,{...food(),userId:2})).isError,'owner injection')
   const args=food()
   const send=async args=>{
      const result=await call(bearer,args)
      const stored=result.structuredContent
      check(!result.isError&&stored.type==='food'&&stored.name==='Apples'&&stored.calories===160&&stored.protein===2&&!stored.userId&&!stored.requestId,'stored food')
      return stored
   }
   const [one,two]=await Promise.all([send(args),send({...args,servingSize:randomUUID()})])
   check(JSON.stringify(one)===JSON.stringify(two),'same response')
   const inserted=await counts()
   check(inserted.foods===original.foods+1&&inserted.sizes===original.sizes+1&&inserted.keys===original.keys+1,'once')
   const get=async path=>(await http(path,200,{headers:{authorization:'Bearer '+web}})).json()
   const diary=await get('/v1/daily-log?date=2026-10-26&timeZone=America%2FNew_York')
   const catalog=await get('/v1/serving-sizes')
   check(diary.entries.filter(e=>e.type==='food'&&e.id===one.id).length===1,'diary')
   check(JSON.stringify(catalog).includes(one.servingSize),'size catalog')
   await http('/v1/food-entries/'+one.id,204,{method:'DELETE',headers:{authorization:'Bearer '+web}})
   check((await call(bearer,{...args,servingSize:randomUUID()})).isError,'protected retry')
   check(JSON.stringify(await counts())===JSON.stringify({...inserted,foods:original.foods}),'retained tombstone')
   const step={client:client.client_name,count:tools.length,readRefused:true,requiresUUID:true,parallelCalls:2,entries:1,servings:1,keys:1,confirmedByDiaryAndCatalog:true,afterDelete:'refused'}
   const second=await connect(client,true)
   await rpc('/mcp',bearer,'tools/list',{},401)
   await revoke(client,second.access_token)
   await rpc('/mcp',second.access_token,'tools/list',{},401)
   step.revoked=401
   report.checks.push(step)
   const access=(await connect(client,true)).access_token
   const logFood=async args=>{
      const result=await call(access,args)
      check(!result.isError&&result.structuredContent?.name==='Apples','timed append')
      return result.structuredContent
   }
   ops[client.client_name+'.create']={prepare:async()=>{const args=food();return ()=>logFood(args)}}
   ops[client.client_name+'.retry']={prepare:async()=>{const args=food(),saved=await logFood(args);const retry={...args,servingSize:randomUUID()};return async()=>check(saved.id===(await logFood(retry)).id,'timed retry')}}
 }
 if(phase==='after'){
   const prior=await counts()
   await measureO({out,where:'Actual isolated HTTP /mcp log_food, two clients with signed OAuth and local metadata, new and changed-portion retry timed separately.',servers:[{sha,ops}],budget:250})
   check(!process.exitCode,'timings')
   const final=await counts()
   const added=Object.fromEntries(Object.keys(final).map(k=>[k,final[k]-prior[k]]))
   check(added.foods===720&&added.sizes===720&&added.keys===720,'no semantic duplicates')
   report.aggregate={...added,additionalRetries:360,errors:0}
 }
 report.passed=true
}catch(error){
 report.failure=error.stage??error.name
 report.location=String(error.stack).split('\n').filter(s=>s.includes('.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{
 await app.close()
 rmSync(folder,{recursive:true,force:true})
 report.finished=new Date()
 save()
 console.log(report.passed?'MCP verification passed':report.failure)
}
