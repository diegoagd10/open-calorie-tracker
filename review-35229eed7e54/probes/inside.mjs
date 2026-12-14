import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {DatabaseSync,backup} from 'node:sqlite'
import {mkdtempSync,mkdirSync,symlinkSync,writeFileSync,copyFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {sql} from 'drizzle-orm'
import {AppConfig} from './dist/config/config.js'
import {Database} from './dist/db/database.js'
import {seedUser} from './dist/db/seed.js'
import {UsersService} from './dist/users/users.service.js'
import {BetterAuthWebProvider} from './dist/auth/web/better-auth/provider.js'
const work=mkdtempSync(join(tmpdir(),'oct-p13-'))
try{
 mkdirSync(join(work,'test/fixtures'),{recursive:true})
 symlinkSync('/app/dist',join(work,'src'))
 symlinkSync('/app/node_modules',join(work,'node_modules'))
 writeFileSync(join(work,'package.json'),'{"type":"module"}')
 writeFileSync(join(work,'test/fixtures/web-cutover.sql'),files.sql)
 writeFileSync(join(work,'test/web-cutover.ts'),files.fixture)
 const {rehearseCutover}=await import(join(work,'test/web-cutover.ts'))
 const make=()=>randomBytes(24).toString('hex')
 const password=make(), latest=make(), stale=make()
 const database=join(work,'owners.db')
 const url='file:'+database
 const config=AppConfig.fromEnv({...process.env,DATABASE_URL:url,OCT_WEB_SECRET:make()})
 let instance=await Database.connect(url)
 await seedUser(instance,{username:'a',password})
 await seedUser(instance,{username:'zz',password:stale})
 await seedUser(instance,{username:'zz',password:latest})
 await instance.db.run(sql`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10000) INSERT INTO water_entries(user_id,logged_at,amount) SELECT 1,1780000000000+i*60000,8 FROM n`)
 instance.close()
 const check=async file=>{
   const db=new DatabaseSync(file,{readOnly:true})
   try{
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.equal(db.prepare('select count(*) as n from water_entries').get().n,10000)
    return db.prepare('select id,password_hash from users order by id').all().map(row=>row.password_hash)
   }finally{db.close()}
 }
 const snapshot=join(work,'backup.db'), restored=join(work,'restore.db')
 const start=performance.now()
 const original=new DatabaseSync(database,{readOnly:true})
 await backup(original,snapshot)
 original.close()
 copyFileSync(snapshot,restored)
 const prior=await check(database)
 assert((await check(restored)).every((hash,i)=>hash===prior[i]))
 const backupMs=performance.now()-start
 let rolled=0
 for(const fault of ['before-copy','after-copy','after-drop','after-marker']){
   instance=await Database.connect(url)
   await assert.rejects(rehearseCutover(instance.db,config,fault))
   instance.close()
   assert((await check(database)).every((hash,i)=>hash===prior[i]))
   rolled++
 }
 const t=performance.now()
 instance=await Database.connect(url)
 const cutoff=await rehearseCutover(instance.db,config)
 const after=performance.now()
 assert.equal(await rehearseCutover(instance.db,config),cutoff)
 const accounts=await instance.db.all(sql`select user_id,password from ba_account order by user_id`)
 assert.equal(accounts.length,prior.length)
 assert(accounts.every(({user_id,password},i)=>user_id===i+1&&password===prior[i]))
 instance.close()
 instance=await Database.connect(url)
 const web=new BetterAuthWebProvider(instance,config.webSecret,new UsersService(instance))
 assert.equal(await web.signIn({username:'zz',password:stale}),null)
 for(const input of [{username:'a',password},{username:'zz',password:latest}]){
   const session=await web.signIn(input)
   assert(session)
   await web.end(session)
 }
 assert.equal((await instance.db.all(sql`SELECT id FROM ba_session`)).length,0)
 assert.equal((await instance.db.all(sql`SELECT count(*) AS n FROM water_entries`))[0].n,10000)
 assert.equal((await instance.db.all(sql`PRAGMA foreign_key_check`)).length,0)
 instance.close()
 console.log(JSON.stringify({runtime:process.version,scope:'Synthetic database in a temporary directory inside the API image',owners:prior.length,waterEntries:10000,failedUpdatesRolledBack:rolled,backupAndRestoreMs:+backupMs.toFixed(2),connectAndMigrateMs:+(after-t).toFixed(2),includingRepeatRestartAndLoginMs:+(performance.now()-t).toFixed(2),hashesMatch:true,oldPasswordRejected:true,noResidualSessions:true,integrity:true}))
}finally{rmSync(work,{recursive:true})}
