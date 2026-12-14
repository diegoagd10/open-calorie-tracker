import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const run=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8'}).trim()
const commit=run('git','rev-parse','HEAD')
assert.equal(run('git','status','--porcelain'),'')
const state=JSON.parse(readFileSync('/tmp/oct-verify-4737/state.json'))
assert.equal(state.source.commit,commit)
assert.equal(state.app,'docker')
const id=run('docker','ps','-q','--filter','label=com.docker.compose.project=oct-verify-4737','--filter','label=com.docker.compose.service=api')
assert(/^[a-f0-9]{12}$/.test(id))
const image=run('docker','inspect','-f','{{.Image}}',id)
const sql=readFileSync('apps/api/test/fixtures/web-cutover.sql','utf8')
const fixture=readFileSync('apps/api/test/web-cutover.ts','utf8')
const script=readFileSync(new URL('./inside.mjs',import.meta.url),'utf8')
const child=spawnSync('docker',['exec','-i',id,'node','--input-type=module','-'],{
 input:'const files='+JSON.stringify({sql,fixture})+';\n'+script,
 encoding:'utf8',timeout:60000
})
if(child.status) {
 console.error(child.stderr.split('\n').filter(l=>/^    at |^(?:Type|Assertion|Syntax|Range)?Error:/.test(l)).map(l=>l.replace(/Error:.*/, 'Error: redacted')).slice(0,8))
 process.exit(1)
}
const report={commit,image,migrationSha256:createHash('sha256').update(sql).digest('hex'),...JSON.parse(child.stdout)}
assert(report.integrity&&report.owners===2&&report.waterEntries===10000&&report.failedUpdatesRolledBack===4)
writeFileSync(new URL('./rehearsal.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
console.log(report)
