import {writeFileSync,readFileSync} from 'node:fs'
import {request} from 'node:https'
import {setTimeout as wait} from 'node:timers/promises'
const [hostFile,out,phase,sha]=process.argv.slice(2)
const origin=readFileSync(hostFile,'utf8').trim()
const external=phase==='public'
if(external?!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin):origin!=='https://owner.oct.invalid')throw new Error('unapproved authority')
const report={sha,phase,started:new Date(),tlsPort:443,checks:[],passed:false}
const save=()=>writeFileSync(out,JSON.stringify(report,null,2)+'\n')
save()
const requireResult=(ok,stage)=>{if(!ok)throw Object.assign(new Error('unexpected response'),{stage})}
const probe=async(path,method='GET',extra={})=>{
  const headers={...(external?{}:{'cf-connecting-ip':'192.0.2.22'}),accept:'application/json, text/event-stream',...(method==='POST'?{'content-type':path==='/mcp'?'application/json':'application/x-www-form-urlencoded'}:{}),...extra}
  return new Promise((resolve,reject)=>{
    const req=request(origin+path,{method,headers,timeout:10000,...(external?{}:{ca:readFileSync('/ca.pem')})},response=>{
      const chunks=[]
      let bytes=0
      const tls=response.socket.getProtocol()
      const verified=response.socket.authorized
      response.on('data',chunk=>{bytes+=chunk.length;if(bytes>65536)req.destroy(new Error('oversize'));else chunks.push(chunk)})
      response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,tls,verified,body:Buffer.concat(chunks).toString('utf8')}))
    })
    req.on('error',reject)
    req.on('timeout',()=>req.destroy(new Error('timeout')))
    if(method==='POST')req.end(path==='/mcp'?'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}':'')
    else req.end()
  })
}
try{
 let ready
 for(let i=0;i<(external?75:12);i++){
  try{const res=await probe('/.well-known/oauth-protected-resource/mcp')
    if(res.status===200){ready=res;break}
    report.warmingStatus=res.status
  }catch(error){report.warmingError=String(error.code||error.name).slice(0,36)}
  report.warmupAttempts=i+1;save();await wait(2000)
 }
 requireResult(ready,'discovery readiness')
 const get=async(path,method,status,extra={})=>{
  const start=performance.now()
  const reply=await probe(path,method,extra)
  report.checks.push({path,method,status:reply.status,tls:reply.tls,verified:reply.verified,durationMs:+(performance.now()-start).toFixed(2)})
  save()
  requireResult(reply.status===status&&reply.verified&&!reply.headers.location&&!reply.headers['set-cookie'],method+' '+path)
  return reply
 }
 const meta='/.well-known/oauth-protected-resource'
 for(const path of [meta,meta+'/mcp']){
   const response=await get(path,'GET',200)
   const doc=JSON.parse(response.body)
   requireResult(doc.resource===origin+'/mcp'&&doc.authorization_servers?.length===1&&doc.authorization_servers[0]===origin+'/api/auth','resource authority')
 }
 const server=JSON.parse((await get('/.well-known/oauth-authorization-server/api/auth','GET',200)).body)
 requireResult(server.issuer===origin+'/api/auth'&&server.authorization_endpoint===origin+'/api/auth/oauth2/authorize'&&server.token_endpoint===origin+'/api/auth/oauth2/token'&&server.revocation_endpoint===origin+'/api/auth/oauth2/revoke'&&!server.introspection_endpoint&&!server.registration_endpoint,'issuer authority')
 const challenge=await get('/mcp','POST',401)
 requireResult(challenge.headers['www-authenticate']==='Bearer resource_metadata="'+origin+meta+'/mcp", scope="meals:read"','MCP challenge')
 await get('/mcp','GET',405)
 await get('/mcp','POST',403,{origin:'https://wrong.invalid'})
 await get('/api/auth/oauth2/authorize','GET',400)
 await get('/connect','GET',400)
 await get('/connect','POST',403,{origin:'https://wrong.invalid'})
 for(const path of ['/api/auth/oauth2/token','/api/auth/oauth2/revoke'])await get(path,'POST',400)
 for(const path of ['/v1/health','/v1/mcp','/api/auth/oauth2/introspect','/'])await get(path,'GET',404)
 report.passed=true
 report.boundToCanonicalOrigin=true
 report.noRedirectOrCookies=true
}catch(error){
 report.failure=error.stage??error.code??error.name
 process.exitCode=1
}finally{
 report.finished=new Date()
 save()
 console.log(report.passed?'Verified ingress on 443':report.failure)
}
