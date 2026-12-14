import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const key=()=>randomBytes(32).toString('base64url')
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const report={sha,started:new Date(),phase:'Network from local rehearsal host through compiled private issuer. Exact public CIMD metadata GET only, no redirect to providers, no credentials or grant approval.',results:[]}
const {Database}=await import(resolve('apps/api/dist/db/database.js'))
const {profiles}=await import(resolve('apps/api/dist/auth/oauth/clients.js'))
const {createIssuer}=await import(resolve('apps/api/dist/auth/oauth/issuer.js'))
const database=await Database.connect(':memory:',key())
const config={mode:'append',origin:'https://oct.invalid',issuerSecret:key(),tokenHashKey:key()}
try{
 const issuer=createIssuer(database,config)
 for(const profile of profiles){
  const start=performance.now()
  const params=new URLSearchParams({client_id:profile.id,redirect_uri:profile.redirectUri,state:key(),resource:config.origin+'/mcp',scope:'meals:read offline_access',response_type:'code',prompt:'consent',code_challenge_method:'S256',code_challenge:createHash('sha256').update(key()).digest('base64url')})
  const res=await issuer.handler(new Request(config.origin+'/api/auth/oauth2/authorize?'+params,{headers:{accept:'application/json'}}))
  const {url}=await res.json()
  const redirect=url?new URL(url,config.origin):null
  const accepted=res.status===200&&redirect?.origin===config.origin&&redirect?.pathname==='/connect'&&redirect?.searchParams.get('client_id')===profile.id
  report.results.push({client:profile.name,status:res.status,accepted,elapsedMs:+(performance.now()-start).toFixed(2)})
  if(!accepted)process.exitCode=1
 }
}finally{
 database.close()
 report.finished=new Date()
 writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n')
 console.log(report)
}
