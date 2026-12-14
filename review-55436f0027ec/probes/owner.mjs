import {createRequire} from 'node:module'
import {cpSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

export async function migrate(folder,config,owner){
 const req=createRequire(resolve('apps/api/package.json'))
 const {createClient}=req('@libsql/client')
 const {drizzle}=req('drizzle-orm/libsql')
 const {migrate}=req('drizzle-orm/libsql/migrator')
 const {hash}=req('@node-rs/argon2')
 const {sql}=req('drizzle-orm')
 const {assertReadyForCutover,assertConverted}=await import(resolve('apps/api/dist/db/web-cutover.js'))
 const migrationsFolder=folder+'/migrations'
 cpSync(resolve('apps/api/drizzle'),migrationsFolder,{recursive:true})
 const file=migrationsFolder+'/meta/_journal.json'
 const journal=JSON.parse(readFileSync(file,'utf8'))
 const cutoff=journal.entries.findIndex(e=>e.tag==='0011_convert_web')
 if(cutoff<1||journal.entries[cutoff-1].tag!=='0010_expand_web_storage')throw Error('missing bridge')
 const include=(n)=>writeFileSync(file,JSON.stringify({...journal,entries:journal.entries.slice(0,n)}))
 const client=createClient({url:config.databaseUrl})
 const db=drizzle(client)
 try{
   include(cutoff)
   await migrate(db,{migrationsFolder})
   const phc=await hash(owner.password,{memoryCost:19456,timeCost:2,parallelism:1,outputLen:32})
   await db.run(sql`INSERT INTO users (username,password_hash) VALUES (${owner.username},${phc})`)
   await assertReadyForCutover(db,config)
   include(cutoff+1)
   await migrate(db,{migrationsFolder})
   await assertConverted(db)
 }finally{client.close()}
}
