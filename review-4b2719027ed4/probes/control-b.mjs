import { fork,execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { measureO } from './measure-o.mjs'
import { randomBytes,randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const secret=()=>randomBytes(32).toString('hex')
const out=process.argv[2]
const [tag,expected]=process.argv.slice(3)
const api=tag==='reference'?'<checkout>/apps/api':resolve('apps/api')
const git=(...args)=>execFileSync('git',args,{cwd:api,encoding:'utf8'}).trim()
const check=(ok,id)=>{if(!ok)throw new Error(id)}
const sha=git('rev-parse','HEAD')
check(sha===expected&&!git('status','--porcelain'),'clean SHA')
const env={NODE_ENV:'test',DATABASE_URL:':memory:',JWT_SECRET:secret(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:secret(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test',OCT_WEB_SECRET:secret()}
const child=fork(fileURLToPath(new URL('./app.mjs',import.meta.url)),[api],{cwd:'/tmp',env,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]})
const done=once(child,'exit').then(([status])=>status)
const timer=setTimeout(()=>child.kill('SIGTERM'),60000)
try {
 const base=await Promise.race([once(child,'message').then(([url])=>url),done.then(()=>null)])
 check(typeof base==='string'&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base),'bind')
 const request=async(path,status=200,token,body,method=body?'POST':'GET')=>{
   const response=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
   check(response.status===status,method+' '+path.split('/')[1]+' received '+response.status)
   return status===204?null:response.json()
 }
 const user={username:'localtrial',password:secret().slice(0,32)}
 check((await request('/v1/setup')).needsSetup===true,'clean')
 const token=(await request('/v1/register',201,null,{...user,confirmPassword:user.password})).accessToken
 const key=await request('/v1/settings/api-keys',201,token,{name:'Closed',expiresIn:'30d'})
 const paths=['/.well-known/oauth-authorization-server/api/auth','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource','/api/auth/oauth2/authorize','/api/auth/oauth2/token','/api/auth/oauth2/revoke','/api/auth/oauth2/register','/api/auth/oauth2/introspect']
 for(const path of paths)await request(path,404,null,undefined,path.startsWith('/api/')&&!path.endsWith('authorize')?'POST':'GET')
 const jwt=(await request('/v1/token',200,null,{apiKey:key.key})).accessToken
 const submit=async args=>{
  const response=await fetch(base+'/v1/mcp',{method:'POST',headers:{accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18','content-type':'application/json',authorization:'Bearer '+jwt},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'log_food',arguments:args}})})
  const {result}=await response.json()
  check(response.status===200&&result.structuredContent?.name===args.name&&!result.isError,'control entry')
  return result.structuredContent
 }
 const food=()=>({requestId:randomUUID(),name:'Test',quantity:1,calories:80,servingSize:randomUUID()})
 const ops={create:{prepare:async()=>{const args=food();return ()=>submit(args)}},retry:{prepare:async()=>{const args=food(),saved=await submit(args);return async()=>check(saved.id===(await submit({...args,servingSize:randomUUID()})).id,'retry')}}}
 await measureO({out,where:'Loopback control, real /v1/mcp log_food with synthetic JWT. New entry and retry with changed portion timed separately.',servers:[{sha,ops}],budget:250})
 await request('/v1/settings/api-keys/'+key.id,204,token,undefined,'DELETE')
 if(token.startsWith('oct_web_'))for(const session of [token])await request('/v1/logout',204,session,{})
 child.send('done')
 check(await done===0,'closed')
}finally{
 clearTimeout(timer)
 if(child.exitCode===null)child.kill('SIGTERM')
}
