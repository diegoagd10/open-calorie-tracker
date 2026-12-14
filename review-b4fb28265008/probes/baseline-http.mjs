import {start,check} from './server.mjs'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
const [output,sha]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
check(git('rev-parse','HEAD')===sha&&!git('status','--porcelain'),'source')
const report={sha,started:new Date(),checks:[],passed:false}
const server=await start({tls:false})
try{
 for(const path of ['/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource','/.well-known/oauth-authorization-server/api/auth','/connect','/api/auth/oauth2/authorize','/api/auth/oauth2/token','/api/auth/oauth2/revoke','/api/auth/oauth2/register','/api/auth/oauth2/introspect']){
   const method=['token','revoke','register','introspect'].includes(path.split('/').at(-1))?'POST':'GET'
   const response=await fetch(server.upstream+path,{method,redirect:'manual'})
   check(response.status===404,'expected-unmounted')
   report.checks.push({method,path,status:response.status})
   await response.text()
 }
 report.passed=true
}finally{
 report.finished=new Date()
 writeFileSync(output,JSON.stringify(report,null,2)+'\n')
 await server.close()
}
