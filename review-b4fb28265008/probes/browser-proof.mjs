import {start,check,playwright,clients} from './server.mjs'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
const [out,expected]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(expected)check(git('rev-parse','HEAD')===expected&&!git('status','--porcelain'),'source')
const report={sha:expected??'trial',started:new Date(),description:'Isolated Chromium, loopback HTTPS proxy, synthetic SQLite accounts, SDK metadata fixtures. External DNS and proxy blocked. Simulated client callbacks intercepted before the network.',checks:[],passed:false}
const save=()=>writeFileSync(out,JSON.stringify(report,null,2)+'\n')
save()
let env,browser
try{
 env=await start()
 browser=await playwright().chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--proxy-server=http://127.0.0.1:9']})
 const context=await browser.newContext({ignoreHTTPSErrors:true})
 const open=async profile=>{
  const flow=env.requestFor(profile)
  const page=await context.newPage()
  page.setDefaultTimeout(5000)
  const cdp=await context.newCDPSession(page)
  let redirect
  cdp.on('Fetch.requestPaused',async ({requestId,request})=>{
    const url=new URL(request.url)
    if(url.origin===env.origin)return cdp.send('Fetch.continueRequest',{requestId})
    if(url.origin+url.pathname===flow.redirect_uri){
      const referrer=Boolean(request.headers['Referer']||request.headers['referer'])
      redirect={referrer,verified:url.searchParams.get('state')===flow.state&&url.searchParams.get('iss')===env.origin+'/api/auth',
          code:!!url.searchParams.get('code'),denied:url.searchParams.get('error')==='access_denied',fields:url.searchParams.size}
      return cdp.send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/plain'}],body:Buffer.from('done').toString('base64')})
    }
    return cdp.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'})
  })
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
  const document=await page.goto(env.origin+'/api/auth/oauth2/authorize?'+flow.query)
  check(page.url()===env.origin+'/connect'&&document.status()===200,'clean-url')
  const headers=await document.allHeaders()
  check(headers['cache-control']==='no-store'&&headers['referrer-policy']==='same-origin'&&headers['content-security-policy']?.includes("frame-ancestors 'none'"),'headers')
  const cookies=await context.cookies()
  check(cookies.length===1&&cookies[0].name==='__Host-oct-connect'&&cookies[0].secure&&cookies[0].httpOnly&&cookies[0].sameSite==='Lax','cookie')
  const decide=async (allow,stale=false)=>{
    if(allow){
      const owner=env.accounts[0]
      await page.locator('[name=username]').fill(owner.username)
      await page.locator('[name=password]').fill(owner.password)
      check(!(await page.locator('[name=append]').isChecked()),'read-default')
    }
    const post=page.waitForResponse(response=>response.url()===env.origin+'/connect'&&response.request().method()==='POST')
    await page.locator(allow?'[value=allow]':'[value=deny]').click()
    const response=await post
    const h=await response.allHeaders()
    check(h['cache-control']==='no-store'&&h['referrer-policy']==='no-referrer','redirect-headers')
    if(stale){
      check(response.status()===400&&!redirect,'stale-tab')
      await page.close()
      return
    }
    check(response.status()===303,'303')
    await page.waitForURL(url=>url.origin+url.pathname===flow.redirect_uri)
    check(redirect&&!redirect.referrer&&redirect.verified&&redirect.code===allow&&redirect.denied!==allow&&redirect.fields===3,'callback')
    check((await context.cookies()).length===0,'cookie-cleared')
    report.checks.push({client:profile.client_name,decision:allow?'approve':'deny',callback:redirect,cleared:true})
    await page.close()
  }
  return {page,decide}
 }
 for(const profile of [clients.claude,clients.chatgpt]){
  await (await open(profile)).decide(false)
  await (await open(profile)).decide(true)
 }
 const a=await open(clients.claude)
 const b=await open(clients.chatgpt)
 await a.decide(false,true)
 await b.decide(false)
 report.staleTabRejected=true
 const history=env.history.filter(h=>h.route==='/connect'&&h.method==='POST')
 check(history.every(h=>h.origin==='exact'&&h.referer==='clean'&&h.site==='same-origin'),'request')
 report.browserPosts=history
 report.passed=true
}catch(error){report.failure=error.stage??error.name;process.exitCode=1}
finally{await browser?.close();await env?.close();report.finished=new Date();save();console.log({passed:report.passed,step:report.failure,total:report.checks.length})}
