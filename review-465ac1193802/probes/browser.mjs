import {start,check,playwright,clients} from '/tmp/oct-chain/p23/trial/server.mjs'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const [out,expected]=process.argv.slice(2)
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(expected)check(git('rev-parse','HEAD')===expected&&!git('status','--porcelain'),'source')
const report={sha:expected??'trial',started:new Date(),description:'Isolated Chromium through loopback TLS with synthetic accounts, fixture metadata and local keys. Client callbacks intercepted before the network. Credential screens and redirects excluded from media.',checks:[],passed:false}
const save=()=>writeFileSync(out,JSON.stringify(report,null,2)+'\n')
save()
let env,browser
const access=async(profile,flow,code,append)=>{
  const issuer=env.origin+'/api/auth'
  const fields={grant_type:'authorization_code',client_id:flow.client_id,redirect_uri:flow.redirect_uri,code,resource:flow.resource,code_verifier:flow.verifier}
  if(profile===clients.chatgpt)Object.assign(fields,{client_assertion:await env.profiles.assertion(issuer+'/oauth2/token'),client_assertion_type:'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'})
  const response=await fetch(env.upstream+'/api/auth/oauth2/token',{method:'POST',body:new URLSearchParams(fields),redirect:'manual'})
  check(response.status===200&&!response.headers.has('set-cookie'),'exchange')
  const issued=await response.json()
  check(issued.access_token&&issued.refresh_token&&issued.scope.includes('meals:append')===append,'scope')
  const rpc=async(method,params={})=>{
   const res=await fetch(env.upstream+'/mcp',{method:'POST',redirect:'manual',headers:{accept:'application/json, text/event-stream','content-type':'application/json','mcp-protocol-version':'2025-06-18',authorization:'Bearer '+issued.access_token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
   check(res.status===200,'MCP '+method)
   const data=await res.json()
   check(!data.error,'result')
   return data.result
  }
  const names=(await rpc('tools/list')).tools.map(t=>t.name)
  check(names.includes('get_meals')&&names.includes('get_food_entry')&&names.includes('log_food')===append,'tools')
  const counts=()=>env.database.db.get('SELECT (SELECT count(*) FROM food_entries) AS entries,(SELECT count(*) FROM serving_sizes) AS servings,(SELECT count(*) FROM ba_session) AS sessions')
  const before=await counts()
  const args={requestId:randomUUID(),quantity:1,calories:80,servingSize:'piece'+randomUUID().slice(0,5),name:'Apple'}
  const invoke=()=>rpc('tools/call',{name:'log_food',arguments:args})
  const result=await invoke()
  check(!!result.isError!==append,'append decision')
  if(append)check(!(await invoke()).isError,'append retry')
  const after=await counts()
  check(after.sessions===0&&after.entries===before.entries+Number(append)&&after.servings===before.servings+Number(append),'side-effects')
  return {scope:append?'read and append':'read only',tools:names,entryDelta:after.entries-before.entries,servingDelta:after.servings-before.servings,webSessions:after.sessions}
}
try{
 env=await start()
 browser=await playwright().chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--proxy-server=http://127.0.0.1:9']})
 const context=await browser.newContext({ignoreHTTPSErrors:true})
 const open=async profile=>{
  const flow=env.requestFor(profile)
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  const cdp=await context.newCDPSession(page)
  let redirect,code
  cdp.on('Fetch.requestPaused',async ({requestId,request})=>{
    const url=new URL(request.url)
    if(url.origin===env.origin)return cdp.send('Fetch.continueRequest',{requestId})
    if(url.origin+url.pathname===flow.redirect_uri){
      const referrer=Boolean(request.headers['Referer']||request.headers['referer'])
      code=url.searchParams.get('code')
      redirect={referrer,verified:url.searchParams.get('state')===flow.state&&url.searchParams.get('iss')===env.origin+'/api/auth',
          code:!!code,denied:url.searchParams.get('error')==='access_denied',fields:url.searchParams.size}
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
  const decide=async mode=>{
    const allow=['append','read'].includes(mode)
    const append=mode==='append'
    check(!(await page.locator('[name=password]').isVisible()),'review')
    check(!(await page.locator('[name=append]').isChecked()),'read-default')
    if(allow){
      const owner=env.accounts[0]
      if(append)await page.locator('[name=append]').check()
      await page.locator('summary').click()
      await page.locator('[name=username]').fill(owner.username)
      await page.locator('[name=password]').fill(owner.password)
    }
    if(mode==='retry'){
      await page.locator('[name=append]').check()
      await page.locator('[name=offline]').uncheck()
      await page.locator('summary').click()
      const user=page.locator('[name=username]')
      const password=page.locator('[name=password]')
      await user.fill(env.accounts[0].username)
      await password.fill(randomUUID())
      const response=page.waitForResponse(r=>r.url()===env.origin+'/connect'&&r.request().method()==='POST')
      await page.locator('[value=allow]').click()
      check((await response).status()===401,'failed login')
      await page.getByRole('alert').waitFor()
      check(!(await user.inputValue())&&!(await password.inputValue()),'no credential echo')
      check(await page.locator('[name=append]').isChecked()&&!await page.locator('[name=offline]').isChecked(),'retry selections')
      const updated=await context.cookies()
      check(updated.length===1&&updated[0].value!==cookies[0].value,'rotated request')
      await user.fill(env.accounts[0].username)
      await password.fill(randomUUID())
    }
    if(mode==='csrf')await page.locator('#cancel [name=csrf]').evaluate(input=>{input.value='invalid'})
    const post=page.waitForResponse(response=>response.url()===env.origin+'/connect'&&response.request().method()==='POST')
    await page.locator(allow?'[value=allow]':'[value=deny]').click()
    const response=await post
    if(!allow){
      const fields=Array.from(new URLSearchParams(response.request().postData()).keys()).sort()
      check(fields.join(',')==='csrf,decision','cancel without credentials')
    }
    const h=await response.allHeaders()
    check(h['cache-control']==='no-store'&&h['referrer-policy']==='no-referrer','redirect-headers')
    if(mode==='stale'||mode==='csrf'){
      check(response.status()===400&&!redirect,mode)
      report.checks.push({client:profile.client_name,decision:mode,status:400,callback:false})
      await page.close()
      return
    }
    check(response.status()===303,'303')
    await page.waitForURL(url=>url.origin+url.pathname===flow.redirect_uri)
    check(redirect&&!redirect.referrer&&redirect.verified&&redirect.code===allow&&redirect.denied!==allow&&redirect.fields===3,'callback')
    check((await context.cookies()).length===0,'cookie-cleared')
    const result=allow?await access(profile,flow,code,append):{}
    if(mode==='retry'){
      const miss=await page.goBack().then(()=>false,error=>error.message.includes('ERR_CACHE_MISS'))
      check(miss,'failed POST not cached')
      const probe=await context.newPage()
      await probe.route('**/*',route=>route.request().url()===env.origin+'/connect'?route.continue():route.abort())
      const stale=await probe.goto(env.origin+'/connect')
      check(stale.status()===400&&!(await probe.locator('form').count()),'stale retry')
      await probe.close()
    }else{
      const back=await page.goBack()
      check(back?.status()===400&&!(await page.locator('form').count()),'back')
    }
    report.checks.push({client:profile.client_name,decision:mode,callback:redirect,cleared:true,...(mode==='retry'?{failedSignIn:401,retainedSelections:true,fieldsCleared:true,rotated:true,cancelExcludedCredentials:true,postCacheMiss:true,staleGet:400}:{}),backRejected:true,...result})
    await page.close()
  }
  return {page,decide}
 }
 for(const profile of [clients.claude,clients.chatgpt]){
  await (await open(profile)).decide('deny')
  await (await open(profile)).decide('read')
  await (await open(profile)).decide('append')
 }
 await (await open(clients.chatgpt)).decide('retry')
 await (await open(clients.claude)).decide('csrf')
 const a=await open(clients.claude)
 const b=await open(clients.chatgpt)
 await a.decide('stale')
 await b.decide('deny')
 const history=env.history.filter(h=>h.route==='/connect'&&h.method==='POST')
 check(history.every(h=>h.origin==='exact'&&h.referer==='clean'&&h.site==='same-origin'),'request')
 report.browserPosts=history
 report.passed=true
}catch(error){report.hint=error.stack.match(/[.][mc]?[jt]s:\d+:\d+/g);report.err=error.message.match(/(?:ERR_|SQLITE_)[A-Z_]+/g);report.failure=error.stage??error.name;process.exitCode=1}
finally{await browser?.close();await env?.close();report.finished=new Date();save();console.log({passed:report.passed,step:report.failure,total:report.checks.length})}
