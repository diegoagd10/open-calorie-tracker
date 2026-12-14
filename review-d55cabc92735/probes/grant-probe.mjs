import {strict as assert} from 'node:assert'
import {randomBytes,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
const [out,mode='paired']=process.argv.slice(2)
assert(['paired','control'].includes(mode)&&out)
const reference='<checkout>'
const directory=mkdtempSync(join(tmpdir(),'oct-g-'))
const summary={
  started:new Date(),node:process.version,select:'G',unit:'ms',warmups:5,samples:50,burst:5,rounds:3,clock:'performance.now',
  method:'Isolated local SQLite. Compare main Settings API key list and remove against grant lookup and disconnect. Prepare each grant before timing. Check resulting authorization outside the interval. Three alternating rounds with five warmups, fifty serial samples, then a separate five-owner burst per operation.',
  coverage:'Private connection store only. Issuer introspection starts in P19.',
  measurements:[],errors:0,budget:100,
}
const quantile=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]
const time=async callback=>{const start=performance.now();await callback();return Number((performance.now()-start).toFixed(4))}
const active=[]
const secret=()=>randomBytes(32).toString('hex')
async function prepare(dir,grant){
  const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8'}).trim()
  const head=git('rev-parse','HEAD')
  assert.equal(git('status','--porcelain'),'')
  const output=resolve(dir,'apps/api/dist')
  const {Database}=await import(output+'/db/database.js')
  const {seedUser}=await import(output+'/db/seed.js')
  const db=await Database.connect('file:'+join(directory,head+'.sqlite'),secret())
  active.push(db)
  for(let i=1;i<=5;i++)await seedUser(db,{username:'fixture'+i,password:randomUUID()})
  const clients=(await db.db.query.users.findMany({columns:{id:true}})).map(row=>row.id)
  assert.equal(clients.length,5)
  if(grant){
    const {ConnectionStore}=await import(output+'/auth/oauth/connections/store.js')
    const store=new ConnectionStore(db)
    const clientId='https://claude.ai/oauth/mcp-oauth-client-metadata'
    return {head,clients,prepare:async(ownerId)=>{
      const sub=randomUUID()
      const nonce=await store.issueIntent({clientId,query:randomUUID()})
      assert(await store.consumeIntent(nonce))
      const grantId=await store.approve({ownerId,sub,nonce,scopes:['meals:read']})
      assert(grantId)
      assert(await store.activate(clientId,sub))
      return {
        read:async()=>assert.equal((await store.current(clientId,sub))?.ownerId,ownerId),
        remove:async()=>assert.equal(await store.disconnect(ownerId,grantId),true),
        confirm:async()=>assert((await store.current(clientId,sub))===null),
      }
    }}
  }
  const service=existsSync(output+'/auth/api-keys/api-keys.service.js')?'auth':'settings'
  const {ApiKeysService}=await import(output+'/'+service+'/api-keys/api-keys.service.js')
  const keys=new ApiKeysService(db,secret())
  return {head,clients,prepare:async(ownerId)=>{
    const row=await keys.create(ownerId,{name:'Control',expiresIn:'30d'})
    return {
      read:async()=>assert.equal((await keys.list(ownerId))[0]?.id,row.id),
      remove:()=>keys.remove(ownerId,row.id),
      confirm:async()=>assert.equal((await keys.list(ownerId)).length,0),
    }
  }}
}
const record=()=>writeFileSync(out,JSON.stringify(summary,null,2)+'\n')
try{
  const targets=[await prepare(reference,false)]
  if(process.cwd()!==reference)targets.push(await prepare(process.cwd(),mode==='paired'))
  for(let round=1;round<=3;round++)for(const target of (round%2?targets:[...targets].reverse())){
    const samples={read:[],remove:[]}, burst={read:[],remove:[]}
    const run=async(owner,group)=>{
      const probe=await target.prepare(owner)
      const read=await time(probe.read)
      const remove=await time(probe.remove)
      await probe.confirm()
      if(group){group.read.push(read);group.remove.push(remove)}
    }
    for(let i=0;i<5;i++)await run(target.clients[0])
    for(let i=0;i<50;i++)await run(target.clients[0],samples)
    const prepared=[]
    for(const id of target.clients)prepared.push(await target.prepare(id))
    for(const op of ['read','remove'])burst[op]=await Promise.all(prepared.map(x=>time(x[op])))
    for(const p of prepared)await p.confirm()
    const routes={}
    for(const op of ['read','remove'])routes[op]={p50:quantile(samples[op],.5),p95:quantile(samples[op],.95),samples:samples[op],burst:burst[op]}
    summary.measurements.push({head:target.head,round,routes})
    record()
  }
  summary.medians=targets.map(({head})=>({head,...Object.fromEntries(['read','remove'].map(op=>[op,quantile(summary.measurements.filter(x=>x.head===head).map(x=>x.routes[op].p95),.5)]))}))
  summary.passed=summary.medians.every(x=>x.read<summary.budget&&x.remove<summary.budget)
  assert(summary.passed)
  console.log(summary.medians)
}catch(e){
  summary.errors++
  summary.passed=false
  process.exitCode=1
  console.error('Grant probe failed at',String(e.stack).split('\n').filter(x=>x.includes('grant-probe.mjs')).slice(0,2))
}finally{
  for(const db of active)db.close()
  rmSync(directory,{recursive:true,force:true})
  summary.finished=new Date()
  record()
}
