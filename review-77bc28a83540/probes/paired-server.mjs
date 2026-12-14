import {createRequire} from 'node:module'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createServer} from 'node:https'
import {request} from 'node:http'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'

export const check=(condition,stage)=>{if(!condition)throw Object.assign(new Error('Failed check'),{stage})}
export const secret=()=>randomBytes(32).toString('base64url')
const api=resolve('apps/api')

export const clients=await import(api+'/test/oauth-clients.ts')
export const playwright=()=>createRequire(resolve('apps/web/package.json'))('playwright')
const originFromPort=port=>'https://127.0.0.1:'+port
export const start=async({mode='append',extra=0,tls=true,before=false}={})=>{
  const source=before?'/tmp/oct-chain/p28/private/base':api
  const load=name=>import(source+'/dist/'+name+'.js')
  const dir=mkdtempSync(join(tmpdir(),'oct-http-'))
  const profiles=clients.clientFixtures()
  let upstream,proxy
  const history=[]
  if(tls){
    const tlsDir='/tmp/oct-chain/p23/private'
    proxy=createServer({key:readFileSync(tlsDir+'/localhost.key'),cert:readFileSync(tlsDir+'/localhost.crt')},(req,res)=>{
      const record={method:req.method,referer:req.headers.referer===origin+'/connect'?'clean':req.headers.referer?'other':'none',site:req.headers['sec-fetch-site'],route:req.url.split('?')[0],origin:req.headers.origin===origin?'exact':req.headers.origin===undefined?'absent':req.headers.origin==='null'?'opaque':'other'}
      history.push(record)
      const headers={...req.headers,host:'untrusted.invalid','x-forwarded-host':'untrusted.invalid','x-forwarded-proto':'https','x-forwarded-for':'198.51.100.24'}
      const backend=request(upstream+req.url,{method:req.method,headers},response=>{
        record.status=response.statusCode
        res.writeHead(response.statusCode,response.headers)
        response.pipe(res)
      })
      backend.on('error',()=>{res.writeHead(502);res.end()})
      req.pipe(backend)
    }).listen(0,'127.0.0.1')
    await once(proxy,'listening')
  }
  const origin=tls?originFromPort(proxy.address().port):'https://oct.invalid'
  const env={NODE_ENV:'test',DATABASE_URL:'file:'+join(dir,'db.sqlite'),JWT_SECRET:secret(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:secret(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test',OCT_WEB_SECRET:secret(),OCT_MCP_OAUTH:mode,OCT_PUBLIC_API_ORIGIN:origin,OCT_ISSUER_SECRET:secret(),OCT_TOKEN_HASH_KEY:secret(),OCT_READER_ID:'oct_reader_'+secret(),OCT_READER_SECRET:secret()}
  Object.assign(process.env,env)
  const {AppConfig}=await load('config/config')
  const cfg=AppConfig.fromEnv(env)
  const {Database}=await load('db/database')
  const {seedUser}=await load('db/seed')
  const {createIssuer,registerReader}=await load('auth/oauth/issuer')
  const {issuerReader}=await load('auth/oauth/reader')
  const {OAuthRuntime}=await load('auth/oauth/runtime')
  const {createApp}=await load('app')
  const accounts=Array.from({length:1+extra},(_,index)=>({username:'Local'+index,password:secret()}))
  const store=await Database.connect(cfg.databaseUrl,cfg.webSecret)
  try{
   for(const account of accounts)await seedUser(store,account)
   if(cfg.oauth)await registerReader(store,cfg.oauth,cfg.oauth)
  }finally{store.close()}
  const app=await createApp({oauth:{transport:profiles.fetch}})
  await app.init()
  const database=app.get(Database)
  if(cfg.oauth){
   const issuer=createIssuer(database,cfg.oauth,[],profiles.fetch)
   const reader=issuerReader(issuer,cfg.oauth)
   await reader.verify(database)
   Object.assign(app.get(OAuthRuntime).active,{reader,issuer})
  }
  await app.listen(0,'127.0.0.1')
  upstream=await app.getUrl()
  const close=async()=>{
   if(proxy)await new Promise(resolve=>{proxy.close(resolve);proxy.closeAllConnections()})
   await app.close()
   rmSync(dir,{recursive:true,force:true})
  }
  const requestFor=(client,scope='meals:read meals:append offline_access')=>{
   const {client_id,redirect_uris:[redirect_uri]}=client
   const state=secret(),verifier=secret(),resource=origin+'/mcp'
   const query=new URLSearchParams({client_id,redirect_uri,state,scope,resource,response_type:'code',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
   return {state,verifier,query,client_id,redirect_uri,resource}
  }
  return {app,database,origin,upstream,profiles,accounts,close,requestFor,history}
}
