import {strict as assert} from 'node:assert'
import {randomBytes,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'

const [out,phase]=process.argv.slice(2)
assert(out&&['before','after'].includes(phase))
const main='<checkout>'
const prior='<checkout>'
const dir=mkdtempSync(join(tmpdir(),'oct-g-'))
const secret=()=>randomBytes(32).toString('base64url')
const active=[]
const summary={
 started:new Date(),node:process.version,select:'G',phase,unit:'ms',warmups:5,samples:50,burst:5,rounds:3,clock:'performance.now',errors:0,budget:100,
 method:'Isolated SQLite. Five owners. Time actual Settings key list and removal on main, grant lookup and disconnection on the parent and candidate, and private SDK introspection of active opaque access for a technical subject on both. Parent and candidate disconnect includes idempotent token and technical subject cleanup. Separate setup and cleanup. Three alternating rounds of five warmups, fifty serial samples, then a separate five-owner burst per operation.',
 measurements:[]
}
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
const quantile=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]
const time=async callback=>{const start=performance.now();await callback();return Number((performance.now()-start).toFixed(4))}
const prepare=async(cwd,kind)=>{
 const head=git(cwd,'rev-parse','HEAD')
 assert.equal(git(cwd,'status','--porcelain'),'')
 const dist=resolve(cwd,'apps/api/dist')
 const {Database}=await import(dist+'/db/database.js')
 const {seedUser}=await import(dist+'/db/seed.js')
 const db=await Database.connect('file:'+join(dir,kind+'.db'),secret())
 active.push(db)
 for(let i=0;i<5;i++)await seedUser(db,{username:'synthetic'+i,password:randomUUID()})
 const owners=(await db.db.query.users.findMany({columns:{id:true}})).map(row=>row.id)
 assert.equal(owners.length,5)
 const target={kind,head,owners,ops:['read','remove']}
 if(kind==='main'){
   const collection=existsSync(dist+'/auth/api-keys/api-keys.service.js')?'auth':'settings'
   const {ApiKeysService}=await import(dist+'/'+collection+'/api-keys/api-keys.service.js')
   const keys=new ApiKeysService(db,secret())
   return {...target,bind:async ownerId=>{
    const row=await keys.create(ownerId,{name:'Control',expiresIn:'30d'})
    return {
     read:async()=>assert.equal((await keys.list(ownerId))[0]?.id,row.id),
     remove:()=>keys.remove(ownerId,row.id),
     confirm:async()=>assert.equal((await keys.list(ownerId)).length,0)
    }
   }}
 }
 const {ConnectionStore}=await import(dist+'/auth/oauth/connections/store.js')
 const store=new ConnectionStore(db)
 const clientId='https://claude.ai/oauth/mcp-oauth-client-metadata'
 let setup=async()=>({sub:randomUUID()})
 let access
 if(kind!=='main'){
   target.ops=['read','introspect','remove']
   const {createIssuer,issuerHasher,registerReader}=await import(dist+'/auth/oauth/issuer.js')
   const {issuerReader}=await import(dist+'/auth/oauth/reader.js')
   const config={origin:'https://oct.invalid',mode:'read',issuerSecret:secret(),tokenHashKey:secret(),readerId:'oct_reader_'+secret(),readerSecret:secret()}
   await registerReader(db,config,config)
   const {clientFixtures}=await import(resolve(cwd,'apps/api/test/oauth-clients.ts'))
   const issuer=createIssuer(db,config,[],clientFixtures().fetch)
   const reader=issuerReader(issuer,config)
   await reader.verify(db)
   if(kind!=='main'){
     const {OAuthAccess}=await import(dist+'/auth/oauth/access.js')
     access=new OAuthAccess(db,{active:{config,reader,issuer}})
   }
   const {adapter,internalAdapter}=await issuer.$context
   await adapter.create({model:'oauthClient',data:{clientId,redirectUris:['https://claude.ai/api/mcp/auth_callback'],tokenEndpointAuthMethod:'none',disabled:false}})
   const hash=issuerHasher(config)
   setup=async()=>{
     const sub=(await internalAdapter.createUser({name:'subject',email:secret()+'@oct.invalid',emailVerified:false},{method:'admin'})).id
     const token=secret()
     const authorizationCodeId=hash(secret(),'authorization_code')
     await adapter.create({model:'oauthAccessToken',data:{token:hash(token,'access_token'),authorizationCodeId,userId:sub,clientId,scopes:['meals:read'],resources:[config.origin+'/mcp'],createdAt:new Date(),expiresAt:new Date(Date.now()+600000)}})
     return {sub,authorizationCodeId,introspect:async()=>{
        const result=await reader.introspect(token)
        assert(result.active&&result.sub===sub&&result.client_id===clientId&&result.scope==='meals:read')
     },removeSubject:async()=>{
        if(access)assert(!await internalAdapter.findUserById(sub));else await internalAdapter.deleteUser(sub)
        assert(!(await reader.introspect(token)).active)
     }}
   }
 }
 return {...target,bind:async ownerId=>{
    const {sub,introspect,removeSubject,authorizationCodeId}=await setup()
    const nonce=await store.issueIntent({clientId,query:randomUUID()})
    assert(await store.consumeIntent(nonce))
    const grantId=await store.approve({ownerId,sub,nonce,scopes:['meals:read'],authorizationCodeId:authorizationCodeId??secret()})
    assert(grantId)
    assert(await store.activate(clientId,sub))
    return {
      read:async()=>assert.equal((await store.current(clientId,sub))?.ownerId,ownerId),
      introspect,
      remove:async()=>access?access.disconnect({kind:'web',userId:ownerId},grantId):assert.equal(await store.disconnect(ownerId,grantId),true),
      confirm:async()=>{assert((await store.current(clientId,sub))===null);await removeSubject?.()}
    }
 }}
}

const record=()=>writeFileSync(out,JSON.stringify(summary,null,2)+'\n')
try{
 const targets=[await prepare(main,'main'),await prepare(phase==='before'?process.cwd():prior,'connection')]
 if(phase==='after')targets.push(await prepare(process.cwd(),'candidate'))
 for(let round=1;round<=3;round++)for(const target of (round%2?targets:[...targets].reverse())){
   const {ops,kind,head,owners}=target
   const samples=Object.fromEntries(ops.map(op=>[op,[]]))
   const burst={}
   const run=async measure=>{
     const probe=await target.bind(owners[0])
     for(const op of ops){const elapsed=await time(probe[op]);if(measure)samples[op].push(elapsed)}
     await probe.confirm()
   }
   for(let i=0;i<5;i++)await run(false)
   for(let i=0;i<50;i++)await run(true)
   const prepared=[]
   for(const owner of owners)prepared.push(await target.bind(owner))
   for(const op of ops)burst[op]=await Promise.all(prepared.map(p=>time(p[op])))
   for(const p of prepared)await p.confirm()
   const routes={}
   for(const op of ops)routes[op]={p50:quantile(samples[op],.5),p95:quantile(samples[op],.95),samples:samples[op],burst:burst[op]}
   summary.measurements.push({kind,head,round,routes})
   record()
 }
 summary.medians=targets.map(({kind,head,ops})=>({kind,head,...Object.fromEntries(ops.map(op=>[op,quantile(summary.measurements.filter(x=>x.kind===kind).map(x=>x.routes[op].p95),.5)]))}))
 summary.passed=summary.medians.every(x=>x.read<summary.budget&&x.remove<summary.budget&&(x.introspect??0)<summary.budget)
 if(phase==='after'){
   const [,base,candidate]=summary.medians
   for(const op of ['read','introspect','remove'])summary.passed&&=candidate[op]<=base[op]+Math.max(10,base[op]*.2)
 }
 assert(summary.passed)
 console.log(summary.medians)
}catch(error){
 summary.errors++
 summary.passed=false
 process.exitCode=1
 console.error('Probe failed at',String(error.stack).split('\n').filter(x=>x.includes('grant-probe.mjs')).slice(0,2))
}finally{
 for(const db of active)db.close()
 rmSync(dir,{recursive:true,force:true})
 summary.finished=new Date()
 record()
}
