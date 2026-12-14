import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {readFileSync,existsSync} from 'node:fs'
import {join,dirname,normalize} from 'node:path'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const root=git('rev-parse','--show-toplevel')
const legacy='docs/adr/0005-authentication-and-authorization.md'
const path='docs/plans/auth/'
const index='.claude/skills/verify-open-calorie-tracker/features/README.md'
const updated=[index,'README.md','deploy/README.md']
const required=[legacy,...['README','checks','oauth','lab'].map(base=>path+base+'.md')].sort()
test('retire precisely the five temporary files',()=>{
 assert.equal(git('ls-files','--',legacy,path),'')
 const base=readFileSync(new URL('../base.sha',import.meta.url),'utf8').trim()
 assert.deepEqual(git('diff','--name-only',base).split('\n').sort(),[...required,...updated].sort())
 assert.deepEqual(git('diff','--diff-filter=D','--name-only',base).split('\n').sort(),required)
})
test('leave no references to the retired ADR or the temporary plan',()=>{
 const check=spawnSync('git',['grep','-nE','0005-authentication-and-authorization|ADR 0005|plans/auth/'],{encoding:'utf8'})
 assert.equal(check.status,1)
 assert.equal(check.stdout,'')
})
test('retain all remaining relative link destinations',()=>{
 const files=git('ls-files','*.md').split('\n')
 const problems=[]
 let total=0
 const load=f=>readFileSync(f,'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm,'')
 for(const file of files){
   const page=load(file)
   for(const m of page.matchAll(/(?:\]\(|^\[[^\]]+\]:\s*)<?([^\s)>]+)/gm)){
    const href=m[1]
    if(/^[a-z]+:|^\/\//i.test(href))continue
    const [part,anchor]=decodeURIComponent(href).split('#')
    const dest=normalize(part?join(part.startsWith('/')?root:dirname(file),part.split('?')[0]):file)
    total++
    if(!existsSync(dest)){problems.push([file,dest]);continue}
    if(!anchor||!dest.endsWith('.md'))continue
    const content=load(dest)
    const headings=Array.from(content.matchAll(/^#{1,6}\s+(.+)$/gm),x=>x[1].trim().toLowerCase().replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-'))
    if(!headings.includes(anchor)&&!content.includes('id="'+anchor+'"')&&!content.includes('name="'+anchor+'"'))problems.push([file,dest,anchor])
   }
 }
 console.log({documents:files.length,relativeLinks:total})
 assert.ok(total>0)
 assert.deepEqual(problems,[])
})
test('locate each connector guide and verification recipe from the maintained indexes',()=>{
 for(const client of ['claude','chatgpt']){
  assert.ok(readFileSync('README.md','utf8').includes('](docs/connect-'+client+'.md)'))
  assert.ok(readFileSync(index,'utf8').includes('](./'+client+'.md)'))
 }
})
test('document the clock, recovery marker and first upgrade route for operators',()=>{
 const manual=readFileSync('deploy/README.md','utf8').replace(/\s+/g,' ')
 for(const phrase of ['30 full days','last possible issuance','UTC','original cutoff','P14 bridge','sign in again'])assert.ok(manual.includes(phrase),phrase)
})
