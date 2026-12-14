const fs=require('node:fs')
const path=require('node:path')
const [dir,baseline]=process.argv.slice(2)
const reports=JSON.parse(fs.readFileSync(dir+'/all.json','utf8'))
const issues=reports.flatMap(r=>r.messages.map(m=>[path.relative(process.cwd(),r.filePath),m.ruleId,m.message].join(' '))).sort()
if(!reports.length||reports.some(r=>r.fatalErrorCount))throw Error('incomplete ESLint result')
fs.writeFileSync(dir+'/issues.json',JSON.stringify(issues,null,2)+'\n')
const before=baseline?JSON.parse(fs.readFileSync(baseline+'/issues.json','utf8')):[]
const added=issues.filter(issue=>{
  const pos=before.indexOf(issue)
  if(pos===-1)return true
  before.splice(pos,1)
  return false
})
let result={head:fs.readFileSync(dir+'/head.txt','utf8').trim(),version:fs.readFileSync(dir+'/eslint-version.txt','utf8').trim(),config:'eslint:recommended + typescript-eslint:recommended',files:reports.length,issues:issues.length}
if(baseline)Object.assign(result,{base:fs.readFileSync(baseline+'/head.txt','utf8').trim(),added,removed:before})
fs.writeFileSync(dir+'/eslint.json',JSON.stringify(result,null,2)+'\n')
console.log(result)
if(baseline&&added.length)process.exitCode=1
