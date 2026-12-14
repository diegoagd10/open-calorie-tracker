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
const here='/tmp/oct-chain/p16'
const preview=process.argv.includes('--sandbox')
const api=tag=>tag==='p31'?join(process.cwd(),'apps/api'):'~/.codex/worktrees/oct-auth-'+tag+'/open-calorie-tracker/apps/api'
const sha=tag=>tag==='p31'&&preview?'preview':execFileSync('git',['rev-parse','HEAD'],{cwd:api(tag),encoding:'utf8'}).trim()
const digest=data=>createHash('sha256').update(data).digest('hex')
const secret=()=>randomBytes(32).toString('hex')
const now=()=>Math.floor(Date.now()/1000)
const report={started:new Date().toISOString(),scope:'Disposable SQLite, loopback-only Nest HTTP, compiled builds. Local synthetic cutover state. No production operation or approval.',sources:{},checks:[]}
const check=(ok,id)=>{if(!ok)throw Error(id)}
const file=mkdtempSync(join(tmpdir(),'oct-local-candidate-'))
const name=join(file,'local.sqlite')
const state=join(file,'approval')
const pending=join(state,'pending')
const env={NODE_ENV:'test',DATABASE_URL:'file:'+name,JWT_SECRET:secret(),JWT_ISSUER:'open-calorie-tracker-api',JWT_AUDIENCE:'open-calorie-tracker-web',TRUST_PROXY:'loopback',API_KEY_SECRET:secret(),OPEN_FOOD_FACTS_USER_AGENT:'Local test (https://example.test)',OPEN_FOOD_FACTS_URL:'https://off.test'}
const webSecret=secret()
const approval={OCT_CUTOVER_STATE:state,OCT_P14_IMAGE:'sha256:'+digest('synthetic local bridge fixture')}
const config=tag=>({...env,...(tag==='reference'?{}:{OCT_WEB_SECRET:webSecret})})
const step=(name,details={})=>report.checks.push({name,...details})
const trial=false
const candidate='p31'
const tags=['reference','p14','p31']
const initial=()=>digest(readFileSync(name))
const execute=(tag,operation,args={})=>{
  const fileName=join(api(tag),'dist',operation+'.js')
  check(existsSync(fileName),'missing '+operation+' entry point')
  const child=spawnSync(process.execPath,[fileName],{cwd:file,env:{...config(tag),...args},encoding:'utf8',timeout:15000})
  check(!child.error&&!child.signal,'CLI terminated')
  return child.status
}
const seed=(tag,user,extra={})=>execute(tag,'seed',{...extra,SEED_USER_USERNAME:user.username,SEED_USER_PASSWORD:user.password})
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
const inspect=path=>{
  const db=new DatabaseSync(path,{readOnly:true})
  try {
    const sql=text=>db.prepare(text)
    const count=table=>sql('SELECT count(*) AS n FROM '+table).get().n
    check(sql('PRAGMA integrity_check').get().integrity_check==='ok'&&sql('PRAGMA foreign_key_check').all().length===0,'integrity')
    const converted=!sql("SELECT 1 FROM pragma_table_info('users') WHERE name='password_hash'").get()
    const data={integrity:'ok',legacyPasswordColumn:!converted,owners:count('users'),water:count('water_entries'),food:count('food_entries'),servings:count('serving_sizes'),goals:count('daily_goals'),weights:count('weight_entries'),keys:count('api_keys'),revisions:count('__drizzle_migrations')}
    if(converted){
      check(count('oct_cutover')===1&&sql('SELECT count(*) AS n FROM __drizzle_migrations WHERE created_at=1797265073713').get().n===1,'single conversion')
      data.accounts=count('ba_account')
      data.sessions=count('ba_session')
      check(data.accounts===data.owners,'owner pairing')
      const cutoff=sql('SELECT cutoff FROM oct_cutover').get().cutoff
      check(cutoff>0&&cutoff<=now()&&(!recorded||recorded===cutoff),'stable cutoff')
      if(path===name)recorded=cutoff
    }
    return data
  }finally{db.close()}
}
let keyHistory, baselineData
const preserve=(phase)=>{
 const db=new DatabaseSync(name,{readOnly:true})
 try{
   const all=sql=>db.prepare(sql).all()
   const owners=all(phase==='prior'||phase==='bridge'?'SELECT id, username, password_hash AS phc FROM users ORDER BY id':'SELECT u.id,u.username,a.password AS phc FROM users u JOIN ba_account a ON a.user_id=u.id ORDER BY u.id')
   const rows={owners,keys:all('SELECT id,user_id,encrypted_key,key_hash,expires_at FROM api_keys ORDER BY id')}
   for(const table of ['food_entries','water_entries','weight_entries','daily_goals','serving_sizes']) rows[table]=all('SELECT * FROM '+table+' ORDER BY rowid')
   if(!baselineData)baselineData=rows
   if(phase==='changed'||phase==='rollback'){
     check(rows.owners[0].phc!==baselineData.owners[0].phc,'changed password stored')
     rows.owners[0].phc=baselineData.owners[0].phc
     rows.owners=rows.owners.slice(0,2)
   }
   check(isDeepStrictEqual(rows,baselineData),'owner IDs, PHCs, ciphertext and diary data retained '+phase)
 }finally{db.close()}
}
const checkKey=async(request,web)=>{

  const list=await request('settings/api-keys',200,web)
  check(list.some(item=>item.key===key),'retained key')
  if(keyHistory){
     for(const apiKey of [keyHistory.revoked,keyHistory.expired]){
       await request('token',401,null,{apiKey})
       await request('mcp',401,apiKey,{jsonrpc:'2.0',id:1,method:'tools/list',params:{}})
     }
  }
  const access=(await request('token',200,null,{apiKey:key})).accessToken
  const water=await request('water-entries/1',200,web)
  check(water.amount===8,'diary')
  if(!historicalApi)historicalApi=access
  check(isDeepStrictEqual(await request('water-entries/1',200,historicalApi),water),'historical API JWT')
  const entry=await request('food-entries/1',200,web)
  check(entry.calories===150&&entry.quantity===1,'food')
  check((await request('settings/daily-goals',200,web)).water===80,'goals')
  check(isDeepStrictEqual(await request('food-entries/1',200,access),entry),'scoped food read')
  
  check(isDeepStrictEqual(await request('water-entries/1',200,access),water),'scoped API JWT')
  for(const token of [key,access]){
    const init=await request('mcp',200,token,{jsonrpc:'2.0',id:2,method:'initialize',params:{protocolVersion:'2025-06-18',clientInfo:{name:'Local test',version:'1'},capabilities:{}}})
    check(!!init.result?.protocolVersion,'MCP initialize')
    const tools=await request('mcp',200,token,{jsonrpc:'2.0',id:3,method:'tools/list',params:{}})
    check(tools.result?.tools?.length===14,'MCP tools')
    const response=await request('mcp',200,token,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_water_entry',arguments:{id:1}}})
    check(!response.error&&!response.result.isError&&isDeepStrictEqual(response.result.structuredContent,water),'MCP')
  }
}
const present=()=>{
  const {dev,ino}=statSync(name,{bigint:true})
  const database=dev+':'+ino+':'+initial()
  const prepared=JSON.stringify({id:randomUUID(),image:approval.OCT_P14_IMAGE,database,preparedAt:now()-30})
  const authorized=JSON.stringify({preparation:digest(prepared),issuedAt:now()-5,expiresAt:now()+120})
  mkdirSync(pending,{mode:0o700,recursive:true})
  for(const [file,value] of [['prepared.json',prepared],['approval.json',authorized]])writeFileSync(join(pending,file),value,{mode:0o600})
}
const active={username:'a',password:randomUUID()}
const inactive={username:'i'.repeat(32),password:randomUUID()}
const changed={...active,password:randomUUID()}
const other={username:'other',password:randomUUID()}
let historical,historicalApi,key,bridge,native,expired,recorded
try {
  for(const tag of tags) {
    report.sources[tag]=sha(tag)
    if(tag!==candidate||!preview)check(!execFileSync('git',['status','--porcelain'],{cwd:api(tag),encoding:'utf8'}).trim(),tag+' clean checkout')
    check(existsSync(join(api(tag),'dist/app.js')),tag+' compiled API')
  }
  check(report.sources.reference==='0bb8403d079507f7c73ca365792792bb2ea08153','reference SHA')
  if(!trial){
    check(report.sources.p14==='09850e82422107b1c155bf85b31467e882b1f89c','bridge SHA')
    check(preview||report.sources.p31===process.argv[2],'P31 SHA')
  }
  await app('reference',async({request,register,profile})=>{
    historical=await register(active)
    check(historical.split('.').length===3,'historical JWT')
    await profile(historical,active)
    await request('water-entries',201,historical,{amount:8,requestId:randomUUID()})
    const serving=await request('serving-sizes',201,historical,{name:'One'})
    await request('food-entries',201,historical,{name:'Oats',servingSizeId:serving.id,quantity:1,calories:150,requestId:randomUUID()})
    for(const [days,weight] of [[15,160],[12,158],[8,157],[6,156.5],[5,157],[3,156],[1,155]]){
      const date=new Date(Date.now()-days*86400000).toISOString().slice(0,10)
      await request('weight-entries',200,historical,{weight,date,timeZone:'UTC'})
    }
    await request('settings/daily-goals',200,historical,{water:80},'PATCH')
    await request('settings/api-keys',201,historical,{name:'Local',expiresIn:'30d'})
    key=(await request('settings/api-keys',200,historical))[0].key
    await checkKey(request,historical)
    const revoked=await request('settings/api-keys',201,historical,{name:'Revoked',expiresIn:'30d'})
    await request('settings/api-keys/'+revoked.id,204,historical,undefined,'DELETE')
    const previous=await request('settings/api-keys',201,historical,{name:'Previous',expiresIn:'30d'})
    keyHistory={expired:previous.key,revoked:revoked.key}
  })
  check(seed('reference',inactive)===0,'seed inactive')
  const db=new DatabaseSync(name)
  try{check(db.prepare("UPDATE api_keys SET expires_at=1 WHERE name='Previous'").run().changes===1,'fixture expiry')}finally{db.close()}
  preserve('prior')
  step('Reference registration, water diary, encrypted key, scoped exchange, MCP reads, inactive owner seeded without login',inspect(name))
  if(!trial||process.argv.includes('--cookies')){
    const {SignJWT}=await import(createRequire(join(api('reference'),'package.json')).resolve('jose'))
    expired=await new SignJWT({sub:'1',iss:env.JWT_ISSUER,aud:env.JWT_AUDIENCE,iat:now()-120,exp:now()-60}).setProtectedHeader({alg:'HS256',typ:'JWT'}).sign(new TextEncoder().encode(env.JWT_SECRET))
    if(trial){
      report.sources.p12=sha('p12')
    }
  }
  if(!trial){
    const refusal=async()=>{
      const original=initial()
      const command=spawnSync(process.execPath,[join(here,'startup.mjs'),api(candidate)],{cwd:file,env:{...config(candidate),...approval},encoding:'utf8',timeout:15000}).status
      check(command===17&&initial()===original,'unprepared startup writes')
      check(seed(candidate,other,approval)!==0&&initial()===original,'unprepared seed writes')
    }
    await refusal()
    step('Direct reference to candidate jump refused on startup and seed, exact database bytes retained')
    await app('p14',async({login,session,request})=>{
      bridge=await login(active)
      check(bridge.split('.').length===3,'bridge JWT')
      await session(historical,'authenticated')
      await session(expired,'anonymous')
      await checkKey(request,bridge)
    })
    preserve('bridge')
    step('P14 retains prior sessions and data',inspect(name))
    await refusal()
    const before=initial()
    check(execute(candidate,'cutover',approval)!==0&&before===initial(),'no state')
    present()
    await refusal()
    check(existsSync(pending),'startup cannot consume pending state')
    step('P14 without cutover refused even with pending synthetic approval, no database writes')
    check(execute(candidate,'cutover',approval)===0&&!existsSync(pending),'offline cutover')
    const after=initial()
    check(execute(candidate,'cutover',approval)!==0&&after===initial(),'reused cutover')
    preserve('converted')
    step('Single synthetic offline cutover and rejected replay',inspect(name))
    await app(candidate,async({login,session,logout,request,profile,apiUrl})=>{
      await session(expired,'anonymous')
      await request('settings/profile',401,expired)
      for(const token of [historical,bridge]){
        await session(token,'anonymous')
        await request('settings/profile',401,token)
      }
      const awakened=await login(inactive)
      check(awakened.startsWith('oct_web_'),'inactive native')
      await profile(awakened,inactive)
      for (const resource of ['food-entries/1','water-entries/1']){
        await request(resource,404,awakened)
        await request(resource,404,awakened,undefined,'DELETE')
      }
      check((await request('settings/api-keys',200,awakened)).length===0,'private keys')
      await request('settings/api-keys/1',404,awakened,undefined,'DELETE')
      await logout(awakened)
      const token=await login(active)
      check(token.startsWith('oct_web_'),'new native')
      await checkKey(request,token)
      await request('settings/password',204,token,{currentPassword:active.password,newPassword:changed.password,confirmPassword:changed.password},'PUT')
      await logout(token)
      check(!await login(active,401),'old password refused')
      native=await login(changed)
      await session(native,'authenticated')
    })
    preserve('changed')
    step('Previous web JWTs from main and P14 require a fresh login even with time remaining, inactive credentials, native login, current key, MCP, password change and logout revocation',inspect(name))
    check(seed(candidate,other)===0,'native seed')
    await app(candidate,async({login,session,logout,request,profile})=>{
      await profile(native,changed)
      for(const token of [historical,bridge,expired]){
        await request('settings/profile',401,token)
        await session(token,'anonymous')
      }
      await checkKey(request,native)
      await logout(native)
      await logout(await login(other))
      await logout(await login(changed))
      await login(active,401)
    })
    preserve('rollback')
    const result=inspect(name)
    check(result.sessions===0&&result.owners===3&&result.keys===2&&result.water===1,'restart counters')
    step('P31 restart retains the new owner, changed password, native session, diary, API key, API JWT, MCP and original cutoff. Earlier web JWTs remain unusable.',result)
    step('Prior and current scoped JWT and key accepted, expired and revoked key rejected. Pairing, PHCs, encrypted key bytes and diary rows checked across versions. Both MCP credential types initialize, list 14 tools and read. Inactive owner denied access across accounts.')
    recorded=null
    const path=join(file,'clean.sqlite')
    const fresh={DATABASE_URL:'file:'+path}
    await app(candidate,async({register,session,logout,profile})=>{
      await session(null,'setup')
      const token=await register(active)
      check(token.startsWith('oct_web_'),'fresh native')
      await profile(token,active)
      await logout(token)
    },fresh)
    const clean=inspect(path)
    check(!clean.legacyPasswordColumn&&clean.sessions===0&&clean.owners===1,'clean installation')
    step('Empty installation, setup, native registration, profile and logout',clean)
  }
  report.result='passed'
}finally{
  rmSync(file,{recursive:true,force:true})
  report.finished=new Date().toISOString()
  console.log(JSON.stringify(report,null,2))
}
