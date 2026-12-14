import {createHash,randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {measureO} from './measure-o.mjs'

const key=()=>randomBytes(32).toString('base64url')
const check=(ok,step)=>{if(!ok)throw Object.assign(new Error('condition failed'),{stage:step})}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const sha=git('rev-parse','HEAD')
const [summary,out,expected,phase='after']=process.argv.slice(2)
const report={sha,started:new Date(),scope:'Private in-process Better Auth through the compiled OCT issuer, local SQLite and synthetic profile documents. No public routes or hosted client consent.',phase,clients:[],status:'running'}
const save=()=>writeFileSync(summary,JSON.stringify(report,null,2)+'\n')
check(sha===expected&&!git('status','--porcelain'),'clean source')
const api=resolve('apps/api')
const require=createRequire(api+'/package.json')
const sdk=specifier=>import(require.resolve(specifier))
const {createAuthEndpoint}=await sdk('better-auth/api')
const {verifyOAuthQueryParams}=await sdk('@better-auth/oauth-provider')
const {setSessionCookie}=await sdk('better-auth/cookies')
const {z}=await sdk('zod')
const {Database}=await import(api+'/dist/db/database.js')
const {createIssuer, registerReader}=await import(api+'/dist/auth/oauth/issuer.js')
const {claude,chatgpt,clientFixtures}=await import(phase==='before'?new URL('./drafts/oauth-clients.ts',import.meta.url):api+'/test/oauth-clients.ts')
const profiles=[claude,chatgpt]
const fixture=clientFixtures()
const origin='https://oct.invalid',resource=origin+'/mcp',issuer=origin+'/api/auth'
const endpoint=issuer+'/oauth2/token'
const config={mode:'append',origin,issuerSecret:key(),tokenHashKey:key()}
const credentials={readerId:'oct_reader_'+key(),readerSecret:key()}
const scope='meals:read offline_access'
const privatePlugin={
 id:'local-lab',
 endpoints:{
   resume:createAuthEndpoint.serverOnly(
     {method:'POST',body:z.object({oauth_query:z.string()})},
     async ctx=>{
       const adapter=ctx.context.internalAdapter
       const user=await adapter.createUser({name:'synthetic',email:key()+'@oct.invalid',emailVerified:false})
       const session=await adapter.createSession(user.id)
       await setSessionCookie(ctx,{user,session})
       return ctx.json({ok:true})
     }
   )
 }
}
const db=await Database.connect(':memory:',key())
const ops={}
const oauth=async()=>{
 await registerReader(db,config,credentials)
 const auth=createIssuer(db,config,[privatePlugin],fixture.fetch)
 const request=(path,body)=>auth.handler(new Request(issuer+'/oauth2/'+path,{headers:{accept:'application/json'},method:body?'POST':'GET',body:body&&new URLSearchParams(body)}))
 const pkce=(client,redirect=client.redirect_uris[0])=>{
   const verifier=key()
   const state=key()
   const query=new URLSearchParams({client_id:client.client_id,redirect_uri:redirect,state,scope,response_type:'code',resource,prompt:'consent',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
   return {verifier,state,query}
 }
 const authorize=async(client)=>{
   const {verifier,state,query}=pkce(client)
   const res=await request('authorize?'+query)
   const data=await res.json()
   check(res.status===200&&typeof data.url==='string','authorize')
   const url=new URL(data.url,origin)
   check(url.origin===origin&&url.pathname==='/connect'&&url.searchParams.get('client_id')===client.client_id,'login redirect')
   return {oauth_query:url.search.slice(1),verifier,state}
 }
 const decision=async(client,started)=>{
   const {oauth_query,verifier,state}=started
   check(await verifyOAuthQueryParams(oauth_query, config.issuerSecret),'signed params')
   const {response,headers}=await auth.api.resume({body:{oauth_query},headers:new Headers({accept:'application/json'}),returnHeaders:true})
   const cookie=headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
   check(cookie.length&&response.url.includes('/connect?'),'consent')
   const {user}=await auth.api.getSession({headers:new Headers({cookie})})
   const {url}=await auth.api.oauth2Consent({
     body:{accept:true,scope,oauth_query:new URL(response.url,origin).search.slice(1)},
     headers:new Headers({cookie,origin,accept:'application/json'})
   })
   const callback=new URL(url)
   const code=callback.searchParams.get('code')
   const exact=callback.origin+callback.pathname===client.redirect_uris[0]
   check(code&&exact&&callback.searchParams.get('iss')===issuer&&callback.searchParams.get('state')===state,'code callback')
   const exchange={client_id:client.client_id,redirect_uri:client.redirect_uris[0],grant_type:'authorization_code',code,code_verifier:verifier,resource}
   return {exchange,sub:user.id}
 }
 const exchangeFor=async client=>decision(client,await authorize(client))
 const assertion=proof=>({client_assertion:proof,client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'})
 const fields=async (client,body)=>client===chatgpt?{...body,...assertion(await fixture.assertion(endpoint))}:body
 const send=async body=>{
   const response=await request('token',body)
   const data=await response.json()
   check(response.status===200&&data.access_token&&data.refresh_token&&data.token_type.toLowerCase()==='bearer','token')
   return data
 }
 const opened=async client=>send(await fields(client,(await exchangeFor(client)).exchange))
 const refresh=(client,token)=>({client_id:client.client_id,grant_type:'refresh_token',resource,refresh_token:token.refresh_token})
 const introspect=async (client,token,sub)=>{
   const first=await auth.api.oauth2Introspect({body:{token:token.access_token,token_type_hint:'access_token',client_id:credentials.readerId,client_secret:credentials.readerSecret}})
   check(first.active&&first.sub===sub&&first.client_id===client.client_id&&first.iss===issuer&&first.aud===resource,'introspection')
 }
 const rejected=async body=>{
   const response=await request('token',body)
   const data=await response.json()
   check([400,401].includes(response.status)&&data.error==='invalid_client'&&!data.access_token,'expected invalid_client')
 }
 for(const client of profiles){
   const observed={client:client.client_name,denied:[]}
   report.clients.push(observed)
   save()
   if(phase==='before'){
      const res=await request('authorize?'+pkce(client).query)
      const data=await res.json()
      observed.status=res.status
      observed.accepted=Boolean(data.url&&data.url.includes('/connect?'))
      observed.fetches=fixture.requests.length
      check(!observed.accepted&&fixture.requests.length===0,'P19 private issuer')
      continue
   }
   const first=performance.now()
   await authorize(client)
   observed.firstResolutionMs=+(performance.now()-first).toFixed(4)
   for(const [name,uri] of [['crossed callback',profiles.find(v=>v!==client).redirect_uris[0]],['trailing slash',client.redirect_uris[0]+'/']]){
     const res=await request('authorize?'+pkce(client,uri).query)
     check(res.status===400&&!res.headers.has('location'),'local callback rejection')
     observed.denied.push(name)
   }
   const {exchange,sub}=await exchangeFor(client)
   const body=await fields(client,exchange)
   await rejected({...body,redirect_uri:client.redirect_uris[0]+'/'})
   observed.denied.push('exchange callback changed')
   if(client===chatgpt){
     await rejected(exchange)
     observed.denied.push('missing assertion')
     for(const [name,changes] of [['expired',{exp:1}],['crossed issuer',{iss:claude.client_id}],['wrong audience',{aud:resource}],['issuer-only audience',{aud:issuer}]]){
       await rejected({...exchange,...assertion(await fixture.assertion(endpoint,changes))})
       observed.denied.push(name)
     }
   }
   const token=await send(body)
   await introspect(client,token,sub)
   observed.callbackStateIssuer=true
   observed.codeExchange=true
   observed.exactAudienceSubject=true
   const next=refresh(client,token)
   if(client===chatgpt){
      await rejected({...next,...assertion(body.client_assertion)})
      observed.denied.push('assertion replay at refresh')
      fixture.rotate()
   }
   const fresh=await send(await fields(client,next))
   await introspect(client,fresh,sub)
   observed.refreshed=true
   if(client===chatgpt){
     observed.keysFetched=fixture.requests.filter(v=>v===client.jwks_uri).length
     check(observed.keysFetched===2,'new key id')
   }
   ops[client.client_name+'.authorize']=()=>authorize(client)
   ops[client.client_name+'.decision.sdk']={prepare:async()=>{const a=await authorize(client);return ()=>decision(client,a)}}
   ops[client.client_name+'.token']={prepare:async()=>{const b=await fields(client,(await exchangeFor(client)).exchange);return ()=>send(b)}}
   ops[client.client_name+'.refresh']={prepare:async()=>{const b=await fields(client,refresh(client,await opened(client)));return ()=>send(b)}}
 }
 if(phase==='before')return
 const {authorizationMetadata,resourceMetadata}=await import(api+'/dist/auth/oauth/metadata.js')
 const discovery=(make,field,value)=>async()=>{
   const result=JSON.parse(JSON.stringify(make(config)))
   check(result[field]===value&&!result.registration_endpoint&&!result.introspection_endpoint&&!result.userinfo_endpoint,'discovery')
 }
 ops['discovery.issuer']=discovery(authorizationMetadata,'issuer',issuer)
 ops['discovery.resource']=discovery(resourceMetadata,'resource',resource)
}
try{
 save()
 await oauth()
 report.status='passed'
 if(phase!=='before'&&out!=='-'){
   await measureO({out,where:'Private OCT SDK with synthetic local documents. Each setup and client signing operation is outside the timed call. SDK decision includes technical subject and consent only. No owner interaction or HTTP routes.',servers:[{sha,ops}],budget:{decision:500,other:200}})
   check(!process.exitCode,'O benchmark')
 }
}catch(error){
 report.status='failed'
 report.failure=error.stage??error.name
 report.location=String(error.stack).split('\n').filter(s=>s.includes('grant-proof.mjs:')).map(s=>s.match(/:\d+:\d+/)?.[0])
 process.exitCode=1
}finally{
 db.close()
 report.finished=new Date()
 save()
 console.log(report)
}
