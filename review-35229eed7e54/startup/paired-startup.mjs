import { DatabaseSync, backup } from 'node:sqlite'
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'

const [out, sourcePort='4600', port='4931', reference] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(),'oct-startup-'))
const { JWT, API_KEY_SECRET } = await import(resolve('apps/web/test/fixtures.ts'))
const source = JSON.parse(readFileSync(join(tmpdir(), 'oct-verify-'+sourcePort, 'state.json')))
assert.equal(source.app,'local')
assert(source.source.clean)
const current = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
assert(!execFileSync('git',['status','--porcelain'],{encoding:'utf8'}))
const report = {rev:current, fixture:source.source.commit, dataset:'10,000 water entries', node:process.version, unit:'ms', runs:[], budget:30000, health:'GET /v1/health', errors:0}
const template = join(dir,'control.db')
const db=new DatabaseSync(join(source.dataDir,'db.sqlite'),{readOnly:true})
try { await backup(db,template) } finally {db.close()}
const control=new DatabaseSync(template)
control.exec('DELETE FROM water_entries; WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10000) INSERT INTO water_entries(user_id,logged_at,amount) SELECT (SELECT min(id) FROM users),1780000000000+i*60000,8 FROM n')
control.close()
const env={
 ...process.env, NODE_ENV:'production', PORT:port,
 API_KEY_SECRET,JWT_SECRET:JWT.secret, JWT_ISSUER:JWT.issuer, JWT_AUDIENCE:JWT.audience,
 TRUST_PROXY:'loopback', OPEN_FOOD_FACTS_USER_AGENT:'OCT/verify (https://example.invalid)',
 OCT_WEB_SECRET:randomBytes(32).toString('hex')
}
assert(!existsSync('apps/api/.env'))
const address='http://127.0.0.1:'+port+'/v1/health'
assert(!await fetch(address).catch(()=>false))
const asGit = (args) => execFileSync('git',args,{cwd:reference,encoding:'utf8'}).trim()
assert.equal(asGit(['status','--porcelain']),'')
const revision=asGit(['rev-parse','HEAD'])
assert.equal(revision,source.source.commit)
const controlReport={...report,rev:revision,runs:[]}
for(let i=0;i<10;i++) {
  const isControl = (i%4===0||i%4===3)
  const selected = isControl ? controlReport : report
  const checkout = isControl ? reference : process.cwd()

  const file=join(dir,i+'.db')
  copyFileSync(template,file)
  const started=performance.now()
  const api=spawn(process.execPath,['--input-type=module','-e',"import {createApp} from './dist/app.js'; const app=await createApp(); await app.listen(Number(process.env.PORT),'127.0.0.1')"],{cwd:resolve(checkout,'apps/api'),env:{...env,DATABASE_URL:'file:'+file},stdio:'ignore'})
  const exited=once(api,'exit')
  try {
    while(true){
      assert(api.exitCode===null && performance.now()-started < 30000,'unhealthy startup')
      const response=await fetch(address,{signal:AbortSignal.timeout(1500)}).catch(()=>undefined)
      if(response){
        assert.equal(response.status,200)
        await response.text()
        break
      }
      await pause(10)
    }
    selected.runs.push(Number((performance.now()-started).toFixed(2)))
  }finally{
    if(api.exitCode===null)api.kill('SIGTERM')
    await exited
  }
  const check=new DatabaseSync(file,{readOnly:true})
  assert.equal(check.prepare('select count(*) as n from water_entries').get().n,10000)
  assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[])
  assert.equal(check.prepare('pragma integrity_check').get().integrity_check,'ok')
  check.close()
}
for(const [file,sample] of [[out+'/main-startup.json',controlReport],[out+'/after-perf.json',report]]){
sample.median=[...sample.runs].sort((a,b)=>a-b)[2]
sample.passed=sample.median<sample.budget
writeFileSync(file,JSON.stringify(sample,null,2)+'\n')
console.log(sample)
}
rmSync(dir,{recursive:true})
