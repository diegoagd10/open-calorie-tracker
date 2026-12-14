import {fork,spawnSync,execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID,randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {join,dirname} from 'node:path'
import {copyFileSync,readFileSync,mkdtempSync,statSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {isDeepStrictEqual} from 'node:util'
import {once} from 'node:events'
const here=dirname(fileURLToPath(import.meta.url))
const api=tag=>'~/.codex/worktrees/oct-auth-'+tag+'/open-calorie-tracker/apps/api'
const sha=tag=>execFileSync('git',['rev-parse','HEAD'],{cwd:api(tag),encoding:'utf8'}).trim()
const digest=data=>createHash('sha256').update(data).digest('hex')
const secret=()=>randomBytes(32).toString('hex')
const now=()=>Math.floor(Date.now()/1000)
const report={started:new Date().toISOString(),scope:'Disposable SQLite, loopback-only Nest HTTP, compiled builds. Upgraded copy of a converted synthetic database.',sources:{},checks:[]}
const check=(ok,id)=>{if(!ok)throw Error(id)}
const file=mkdtempSync(join(tmpdir(),'oct-local-candidate-'))
const name=join(file,'local.sqlite')
const env={NODE_ENV:'test',DATABASE_URL:'file:'+name,JWT_SECRET:secret(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:secret(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test'}
const webSecret=secret()
const config=tag=>({...env,...(tag==='reference'?{}:{OCT_WEB_SECRET:webSecret})})
const step=(name,details={})=>report.checks.push({name,...details})
const app=async(tag,work,extra={})=>{
  const child=fork(join(here,'app.mjs'),[api(tag)],{cwd:file,env:{...config(tag),...extra},execArgv:[],stdio:['ignore','ignore','ignore','ipc']})
  const done=once(child,'exit').then(([status])=>status)
  const timer=setTimeout(()=>child.kill('SIGTERM'),30000)
  try {
    const base=await Promise.race([once(child,'message').then(([url])=>url),done.then(()=>null)])
    check(typeof base==='string'&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base),'bind '+tag)
    const request=async(path,status=200,token,body,method=body?'POST':'GET')=>{
      const r=await fetch(base+'/v1/'+path,{method,redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json, text/event-stream','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
      check(r.status===status,tag+' '+method+' '+path.split('/')[0]+' expected '+status+' received '+r.status)
      return status===204?null:r.json()
    }
    const login=async(user,status=200)=>(await request('login',status,null,user)).accessToken
    const register=async(user)=>(await request('register',201,null,{...user,confirmPassword:user.password})).accessToken
    const session=async(token,state)=>check((await request('session',200,token)).state===state,'session '+state)
    const logout=async token=>{await request('logout',204,token,{});await session(token,'anonymous')}
    const profile=async(token,user)=>check((await request('settings/profile',200,token)).username===user.username,'matching profile')
    await request('health')
    await work({request,login,register,logout,profile,session,apiUrl:base})
    child.send('done')
    check(await done===0,tag+' close')
  } finally {
    clearTimeout(timer)
    if(child.exitCode===null)child.kill('SIGTERM')
  }
}
const inspect=()=>{
  const store=new DatabaseSync(name,{readOnly:true})
  try{
    const count=(table)=>store.prepare('select count(*) as n from '+table).get().n
    const tables=store.prepare("select count(*) as n from sqlite_schema where type='table' and name glob 'issuer_*'").get().n
    check(!store.prepare("pragma foreign_key_check").get()&&store.prepare("pragma integrity_check").get().integrity_check==='ok','integrity')
    return {tables,owners:count('users'),accounts:count('ba_account'),sessions:count('ba_session'),entries:count('water_entries'),subjects:tables?count('issuer_user'):0,technicalSessions:tables?count('issuer_session'):0}
  }finally{store.close()}
}
try{
  for (const tag of ['p16','p17']){
    check(!execFileSync('git',['status','--porcelain'],{cwd:api(tag),encoding:'utf8'}),'clean head')
    check(sha(tag)===readFileSync(join(here,'..',tag,'gates/head'),'utf8').trim(),'verified head')
    report.sources[tag]=sha(tag)
  }
  const fixture=join(here,'../private-synthetic/p15/startup.sqlite')
  copyFileSync(fixture,name)
  const {SEED_USER:owner}=await import(join(api('p16'),'..','web','test','fixtures.ts'))
  let web,water
  await app('p16',async({login,request})=>{
    web=await login(owner)
    water=await request('water-entries',201,web,{amount:41,loggedAt:'2026-01-06T10:00:00.000Z',requestId:randomUUID()})
  })
  const before=inspect()
  check(before.tables===0&&before.entries===10001,'pre-upgrade')
  step('P16 created a diary entry and a live web session',before)
  const read=async({request,profile,apiUrl})=>{
    await profile(web,owner)
    const got=await request('water-entries/'+water.id,200,web)
    check(got.amount===41&&got.id===water.id,'diary intact')
    for(const path of ['/api/auth/get-session','/api/auth/oauth2/authorize','/mcp']){
      const response=await fetch(apiUrl+path,{redirect:'manual'})
      check(response.status===404,'no public route '+path)
    }
  }
  await app('p17',read)
  const after=inspect()
  check(isDeepStrictEqual({...before,tables:11},after),'strictly additive')
  step('P17 read the entry and the web session. Issuer and MCP routes remained absent',after)
  const load=createRequire(join(api('p17'),'package.json'))
  const {betterAuth}=await import(load.resolve('better-auth'))
  const {drizzleAdapter}=await import(load.resolve('@better-auth/drizzle-adapter'))
  const {mcp}=await import(load.resolve('@better-auth/mcp'))
  const {cimd}=await import(load.resolve('@better-auth/cimd'))
  const {issuerSchema}=await import(join(api('p17'),'dist/auth/oauth/schema.js'))
  const {Database}=await import(join(api('p17'),'dist/db/database.js'))
  const store=await Database.connect(env.DATABASE_URL,webSecret)
  try{
    const {internalAdapter:adapter}=await betterAuth({
      database:drizzleAdapter(store.db,{provider:'sqlite',schema:issuerSchema,transaction:true}),
      logger:{disabled:true},secret:secret(),baseURL:'https://oct.invalid',
      plugins:[mcp({resource:'https://oct.invalid/mcp',allowDynamicClientRegistration:true,validateInitialAccessToken:()=>false,disableJwtPlugin:true,refreshTokenReuseInterval:0,loginPage:'/connect',consentPage:'/connect',scopes:['meals:read','meals:append','offline_access'],grantTypes:['authorization_code','refresh_token']}),cimd({metadataProfile:'mcp-2026-07-28',isMetadataDocumentUrlAllowed:()=>false})]
    }).$context
    const sub=await adapter.createUser({name:'subject',email:'technical@oct.invalid',emailVerified:false},{method:'admin'})
    const session=await adapter.createSession(sub.id)
    check((await adapter.findSession(session.token))?.user.id===sub.id,'technical session lookup')
    check(isDeepStrictEqual({...after,subjects:1,technicalSessions:1},inspect()),'separate sessions')
    step('SDK opened and resolved a technical session',inspect())
    await adapter.deleteSession(session.token)
    check(!await adapter.findSession(session.token),'deleted session')
    await adapter.deleteUser(sub.id)
  }finally{store.close()}
  check(isDeepStrictEqual(inspect(),after),'technical cleanup')
  await app('p16',async(ctx)=>{await read(ctx);await ctx.logout(web)})
  check(isDeepStrictEqual({...after,sessions:after.sessions-1},inspect()),'old API logout')
  step('P16 reread the same diary and signed out with all issuer tables preserved',inspect())
  report.passed=true
  writeFileSync(join(here,'compat-issuer.json'),JSON.stringify(report,null,2)+'\n')
  console.log('PASS',report.checks.length,'upgrade and rollback phases')
}finally{rmSync(file,{recursive:true,force:true})}
