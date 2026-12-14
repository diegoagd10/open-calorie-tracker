import { measureG } from './measure-g.mjs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { randomBytes,randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const [out,phase='before']=process.argv.slice(2)
const key=()=>randomBytes(32).toString('hex')
const active=[]
async function server(dir,connections){
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim()
 const sha=git('rev-parse','HEAD')
 assert.equal(git('status','--porcelain'),'')
 const api=resolve(dir,'apps/api/dist')
 const {createApp}=await import(api+'/app.js')
 const {Database}=await import(api+'/db/database.js')
 const {seedUser}=await import(api+'/db/seed.js')
 Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:':memory:',JWT_SECRET:key(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:key(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test',OCT_WEB_SECRET:key(),OCT_MCP_OAUTH:'off'})
 const app=await createApp()
 await app.listen(0,'127.0.0.1')
 active.push(app)
 const database=app.get(Database)
 const origin=await app.getUrl()
 const send=async(path,status,token,body,method=body?'POST':'GET')=>{
   const response=await fetch(origin+'/v1/'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
   if(response.status!==status)throw new Error('Unexpected '+method+' status '+response.status)
   return status===204?null:response.json()
 }
 const owners=[]
 for(let i=1;i<=5;i++){
   const user={username:'candidate'+i,password:randomUUID()}
   await seedUser(database,user)
   const token=(await send('login',200,null,user)).accessToken
   owners.push({id:i,token})
 }
 const store=connections?new (await import(api+'/auth/oauth/connections/store.js')).ConnectionStore(database):null
 const clientId='https://claude.ai/oauth/mcp-oauth-client-metadata'
 const path='settings/'+(connections?'connections':'api-keys')
 const prepare=async owner=>{
   const {id,token}=owner
   let grant
   if(store){
     const sub=randomUUID()
     const nonce=await store.issueIntent({clientId,query:randomUUID()})
     assert(await store.consumeIntent(nonce))
     grant=await store.approve({ownerId:id,nonce,sub,scopes:['meals:read']})
     assert(grant&&await store.activate(clientId,sub))
   }else grant=(await send(path,201,token,{name:'Control',expiresIn:'30d'})).id
   const read=async()=>{
     const response=await send(path,200,token)
     const rows=store?response.connections:response
     assert(rows.length===1&&(store?rows[0].grantId:rows[0].id)===grant)
   }
   const remove=async()=>send(path+'/'+grant,204,token,undefined,'DELETE')
   return {read,remove}
 }
 const fixtures=[]
 for(const owner of owners)fixtures.push(await prepare(owner))
 let i=0
 const name=connections?'connections.':'control.'
 const ops={}
 ops[name+'disconnect']={prepare:async()=>{
   const idx=i++%5
   if(!fixtures[idx])fixtures[idx]=await prepare(owners[idx])
   const attempt=fixtures[idx].remove
   fixtures[idx]=null
   return attempt
 }}
 ops[name+'list']={prepare:async()=>{
   const idx=i++%5
   if(!fixtures[idx])fixtures[idx]=await prepare(owners[idx])
   return fixtures[idx].read
 }}
 return {sha,ops}
}
try{
 const servers=[await server('<checkout>',false),await server(process.cwd(),phase==='after')]
 await measureG({out,where:'G settings, loopback Nest with five synthetic native owners in SQLite. Main API key list and DELETE against owner-only connections. Prepare and activate grants before timings. No OAuth public endpoints.',servers})
}finally{
 for(const app of active)await app.close()
}
