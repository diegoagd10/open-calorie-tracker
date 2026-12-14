import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [dir] = process.argv.slice(2)
const read = name => JSON.parse(readFileSync(join(dir,name),'utf8'))
const reports = ['main-startup.json','before-perf.json','after-perf.json'].map(read)
const [main,parent,head]=reports
for (const run of reports) {
  assert.equal(run.fixture,main.fixture)
  assert.equal(run.dataset,main.dataset)
  assert.equal(run.node,main.node)
  assert.equal(run.runs.length,5)
  assert.equal(run.median,[...run.runs].sort((a,b)=>a-b)[2])
  assert.equal(run.errors,0)
  assert(run.passed)
}
assert.equal(head.rev,readFileSync(join(dir,'gates/head'),'utf8').trim())
const threshold = main.median + Math.max(10,main.median * .2)
const passed = head.median<=threshold && head.median<30000
const result={unit:'ms',method:'Median of five fresh local starts of the built API to /v1/health on separate copies with 10,000 diary entries. Excludes build time. Check foreign keys, database integrity and row count after every launch.',main:main.median,parent:parent.median,head:head.median,threshold,budget:30000,passed}
writeFileSync(join(dir,'comparison.json'),JSON.stringify(result,null,2)+'\n')
console.log(result)
assert(passed)
