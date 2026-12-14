const {execFileSync, spawnSync}=require('node:child_process')
const {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync}=require('node:fs')
const {randomUUID}=require('node:crypto')
const {tmpdir}=require('node:os')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const port=new URL(process.env.OCT_URL).port, instance='oct-verify-'+port
const state=JSON.parse(readFileSync(join(tmpdir(),instance,'state.json')))
const runs = {}
const sample=(root)=>{
 const folder=mkdtempSync(join(tmpdir(),'oct-v-'))
 try {
  const evidenceDir=join(folder,instance+'-evidence')
  mkdirSync(join(folder,instance))
  writeFileSync(join(folder,instance,'state.json'),JSON.stringify({...state,repo:root,evidenceDir}))
  const marker='probe_'+randomUUID().replaceAll('-','')
  const begin=performance.now()
  const cli=(...args)=>{
   const p=spawnSync(join(root,'.claude/skills/verify-open-calorie-tracker/control-oct.ts'),args,{cwd:root,env:{...process.env,TMPDIR:folder},encoding:'utf8'})
   assert.equal(p.status,0)
   const value=JSON.parse(p.stdout)
   assert.equal(value.ok,true)
   return value
  }
  const check=cli('doctor')
  const checked=performance.now()
  assert(check.checks.length>=4 && check.checks.every(x=>x.ok))
  const profile=cli('api','GET','/v1/settings/profile?state='+marker)
  assert.equal(profile.status,200)
  assert.equal(profile.body.username,'ana')
  const raw=readFileSync(join(evidenceDir,'transcript.jsonl'),'utf8')
  const [doctor,api,...rest]=raw.trim().split('\n').map(x=>JSON.parse(x))
  assert.equal(doctor.command,'doctor')
  assert.equal(api.command,'api')
  assert.equal(api.result.status,200)
  assert.equal(rest.length,0)
  return {ms: Math.round(performance.now()-begin), doctorMs:Math.round(checked-begin), events:2, checks:check.checks.length, status:profile.status, leakedQuery:raw.includes(marker)}
 } finally {rmSync(folder,{recursive:true,force:true})}
}
for (let i=0;i<5;i++) for(const label of process.argv.slice(2)){
 const root=label==='baseline-copy'?join(__dirname,'base'):process.cwd()
 ;(runs[label]??=[]).push(sample(root))
}
const result={probe:'V', unit:'ms', events:['doctor','api GET /v1/settings/profile with synthetic query parameter'], head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version, runs}
for(const [name,ms] of Object.entries(runs)) {
 const sorted=ms.map(x=>x.ms).sort((a,b)=>a-b)
 result[name]={median:sorted[2], min:sorted[0],max:sorted[4], errors:0}
}
console.log(JSON.stringify(result,null,2))
