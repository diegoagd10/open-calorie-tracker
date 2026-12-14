import {writeFileSync} from 'node:fs'
import {availableParallelism,loadavg} from 'node:os'
const quantile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1]
const measure=async op=>{
  const attempt=typeof op==='function'?op:await op.prepare()
  const t=performance.now()
  await attempt()
  return +(performance.now()-t).toFixed(4)
}
export async function measureO({out,where,servers,budget=500}){
  const report={
    started:new Date(),node:process.version,cpus:availableParallelism(),select:'O',unit:'ms',
    endpoint:where,clock:'performance.now',samples:50,warmups:5,concurrency:1,burst:5,repeats:3,
    budget,threshold:'Median p95 must fit budget. For comparable routes, baseline + max(20%,10ms). All attempts must pass.',
    runs:[],errors:[],status:'running'
  }
  const save=()=>writeFileSync(out,JSON.stringify(report,null,2)+'\n')
  try{
    save()
    for(let round=1;round<=report.repeats;round++){
      for(const {sha,ops} of round%2?servers:[...servers].reverse()){
        const run={round,sha,load:loadavg(),routes:{}}
        report.runs.push(run)
        for(const [name,op] of round%2 ? Object.entries(ops) : Object.entries(ops).reverse()){
          for(let w=0;w<report.warmups;w++)await measure(op)
          const samples=[]
          for(let i=0;i<report.samples;i++)samples.push(await measure(op))
          const prepared=[]
          for(let j=0;j<report.burst;j++)prepared.push(typeof op==='function'?op:await op.prepare())
          const burst=await Promise.all(prepared.map(measure))
          await op.dispose?.()
          run.routes[name]={p50:quantile(samples,.5),p95:quantile(samples,.95),samples,burst}
          save()
        }
      }
    }
    const median=(sha,route)=>quantile(report.runs.filter(run=>run.sha===sha).map(run=>run.routes[route].p95),.5)
    report.comparison=Object.keys(servers.at(-1).ops).map(name=>{
      const baseline=servers.length===2&&servers[0].ops[name]?median(servers[0].sha,name):null
      const own=typeof budget==='number'?budget:(name.includes('decision')?budget.decision:budget.other)
      const ceiling=baseline===null?own:Math.min(own,baseline+Math.max(.2*baseline,10))
      const p95=median(servers.at(-1).sha,name)
      return {name,baseline,ceiling,p95,ok:p95<=ceiling}
    })
    report.status=report.comparison.every(item=>item.ok)?'passed':'over budget'
    if(report.status!=='passed')process.exitCode=1
    console.log(report.comparison)
  }catch(error){console.log({failed:error.stage??error.name})
    report.errors.push('unexpected status or response')
    report.status='failed'
    process.exitCode=1
  }finally{
    report.finished=new Date()
    save()
  }
}
