import {start,check,clients} from './paired-server.mjs'
import {measureO} from './paired-metric.mjs'
import {execFileSync} from 'node:child_process'
const [out,expected,baseline]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(expected)check(git('rev-parse','HEAD')===expected&&!git('status','--porcelain'),'source')
const servers=new Set()
const warm=async(before)=>{
  const env=await start({extra:4,tls:false,before})
  servers.add(env)
  return env
}
const close=async env=>{await env.close();servers.delete(env)}
const op=(client,phase,before)=>{
 let server,count=0
 return {dispose:async()=>{if(server)await close(server);server=undefined},prepare:async()=>{
   if(count%60===0){
     if(server)await close(server)
     server=await warm(before)
   }
   const env=server
   const owner=env.accounts[count%5]
   const ip='198.51.100.'+(10+(count++%10))
   const flow=env.requestFor(client)
   const call=async (path,status,body,cookie)=>{
     const method=body?'POST':'GET'
     const headers={'x-forwarded-for':ip, ...(cookie?{cookie}:{}),...(body?{origin:env.origin}:{})}
     const response=await fetch(env.upstream+path,{method,headers,body,redirect:'manual',signal:AbortSignal.timeout(5000)})
     check(response.status===status,'status-'+phase+'-'+response.status)
     check(response.headers.get('cache-control')==='no-store','cache')
     return response
   }
   if(phase==='discovery')return async()=>{
      const data=await (await call('/.well-known/oauth-authorization-server/api/auth',200)).json()
      check(data.issuer===env.origin+'/api/auth','issuer')
   }
   const authorize=async()=>{
     const response=await call('/api/auth/oauth2/authorize?'+flow.query,303)
     check(response.headers.get('location')==='/connect','clean-url')
     const cookie=response.headers.get('set-cookie')?.split(';')[0]
     check(cookie?.startsWith('__Host-oct-connect='),'cookie')
     await response.text()
     return cookie
   }
   if(phase==='authorize')return authorize
   const cookie=await authorize()
   const html=await (await call('/connect',200,undefined,cookie)).text()
   const csrf=/name="csrf" value="([^"]+)"/.exec(html)?.[1]
   check(csrf,'csrf')
   const approve=async()=>{
     const response=await call('/connect',303,new URLSearchParams({decision:'allow',...owner,csrf,offline:'yes'}),cookie)
     const callback=new URL(response.headers.get('location'))
     await response.text()
     check(callback.origin+callback.pathname===flow.redirect_uri&&callback.searchParams.get('state')===flow.state&&callback.searchParams.get('iss')===env.origin+'/api/auth','callback')
     const code=callback.searchParams.get('code')
     check(code,'code')
     return code
   }
   if(phase==='decision')return approve
   const code=await approve()
   const signed=async fields=>{
      const url=env.origin+'/api/auth/oauth2/token'
      const form=new URLSearchParams({client_id:flow.client_id,resource:flow.resource,...fields})
      if(client===clients.chatgpt){
       form.set('client_assertion_type','urn:ietf:params:oauth:client-assertion-type:jwt-bearer')
       form.set('client_assertion',await env.profiles.assertion(url))
      }
      return form
   }
   const send=async form=>{
     const response=await call('/api/auth/oauth2/token',200,form)
     const data=await response.json()
     check(!!data.access_token&&!!data.refresh_token&&data.scope.split(' ').includes('meals:read')&&!data.scope.includes('meals:append'),'read-only')
     return data
   }
   const body=await signed({grant_type:'authorization_code',redirect_uri:flow.redirect_uri,code_verifier:flow.verifier,code})
   if(phase==='exchange')return ()=>send(body)
   const next=await send(body)
   const renewal=await signed({grant_type:'refresh_token',refresh_token:next.refresh_token})
   return async()=>{
    const result=await send(renewal)
    check(result.refresh_token!==next.refresh_token,'rotation')
   }
 }}
}
try{
 const operations=before=>{
 const ops={discovery:op(clients.claude,'discovery',before)}
 for(const client of [clients.claude,clients.chatgpt])for(const phase of ['authorize','decision','exchange','refresh'])ops[phase+'.'+client.client_name]=op(client,phase,before)
 return ops
 }
 await measureO({out,where:'OCT over loopback HTTP. Each measured client and route starts a fresh private API and SQLite fixture each round, five synthetic owners and ten proxy addresses. Local metadata and signing keys, no remote clients. PKCE S256, reduced read, offline access and token rotation verified.',servers:baseline?[{sha:baseline,ops:operations(true)},{sha:expected,ops:operations(false)}]:[{sha:expected??'trial',ops:operations(false)}],budget:{decision:500,other:200}})
}finally{for(const env of servers)await close(env)}
