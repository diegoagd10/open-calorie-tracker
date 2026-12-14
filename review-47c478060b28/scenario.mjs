// Isolated synthetic proxy: count genuine Nest session requests, inject a full outage,
// or translate one login response to an opaque session for a future-provider test.
import { createServer, request } from 'node:http'
import { resolve } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
const { JWT, API_KEY_SECRET, SEED_USER } = await import(resolve('apps/web/test/fixtures.ts'))
const { chromium } = await import(resolve('apps/web/node_modules/playwright/index.mjs'))
const [mode] = process.argv.slice(2)
assert(['prototype','before','after','trial','rollback'].includes(mode))
const candidate = ['after','trial'].includes(mode)
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const dirty=!!execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim()
assert(!dirty || mode==='trial')
const root = '/tmp/oct-chain/p08'
const dir=root+'/session-'+mode
mkdirSync(dir,{recursive:true})
const scratch=mkdtempSync(root+'/private/run-')
const jwtEnv={JWT_SECRET:JWT.secret,JWT_ISSUER:JWT.issuer,JWT_AUDIENCE:JWT.audience}
const launch=(args,cwd,opts)=>spawn(process.execPath,args,{cwd,env:{...process.env,...opts},stdio:'ignore'})
const api=launch(['dist/main.js'],resolve('apps/api'),{PORT:'5941',DATABASE_URL:'file:'+scratch+'/synthetic.sqlite',TRUST_PROXY:'loopback',API_KEY_SECRET,OPEN_FOOD_FACTS_USER_AGENT:'OpenCalorieTracker/web-test (https://example.test)',...jwtEnv})
let outage=false, emulateOpaque=false, actualToken
const opaqueToken='oct_web_'+randomBytes(24).toString('hex')
const calls=[]
const proxy=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname
 const auth=req.headers.authorization
 const opaque=auth==='Bearer '+opaqueToken
 const row={method:req.method,path,credential:auth===undefined?'none':opaque?'opaque':'web'}
 if(['/v1/session','/v1/setup','/v1/register','/v1/login','/v1/logout'].includes(path))calls.push(row)
 if(outage){row.status='offline';res.writeHead(503).end();return}
 const headers={...req.headers}
 if(opaque)headers.authorization='Bearer '+actualToken
 const remote=request({host:'127.0.0.1',port:5941,method:req.method,path:req.url,headers},async response=>{
  row.status=response.statusCode
  if(emulateOpaque&&path==='/v1/login'&&row.status===200){
    const chunks=[]
    for await(const chunk of response) chunks.push(chunk)
    actualToken=JSON.parse(Buffer.concat(chunks)).accessToken
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({accessToken:opaqueToken}));return
  }
  res.writeHead(response.statusCode,response.headers);response.pipe(res)
 })
 remote.on('error',()=>res.writeHead(502).end())
 req.pipe(remote)
})
proxy.listen(5942,'127.0.0.1')
await once(proxy,'listening')
const base='http://127.0.0.1:5940'
const webCwd=mode==='rollback'?root+'/previous':resolve('apps/web')
const web=launch([resolve('apps/web/node_modules/next/dist/bin/next'),'start','-p','5940','-H','127.0.0.1'],webCwd,{API_URL:'http://127.0.0.1:5942',...(candidate?{}:jwtEnv)})
const {captureFrame}=await import(resolve('.claude/skills/verify-open-calorie-tracker/drive.ts'))
const browser=await chromium.launch()
const video=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','png','-r','8','-i','-','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-movflags','+faststart',dir+'/session.mp4'],{stdio:['pipe','ignore','inherit']})
const finished=once(video,'exit')
const webSha=mode==='rollback'?readFileSync(root+'/base.sha','utf8').trim():sha
const report={mode,sha,webSha,dirty,started:new Date(),synthetic:true,nextJwtEnv:!candidate,steps:[]}
try {
 for(const endpoint of ['http://127.0.0.1:5941/v1/setup',base+'/register']){
  let ready=false
  for(let n=0;n<100&&!ready;n++){try{ready=(await fetch(endpoint)).ok}catch{} if(!ready)await wait(125)}
  assert(ready)
 }
 calls.length=0
 const page=await browser.newPage({viewport:{width:1152,height:768}})
 page.setDefaultTimeout(9000)
 const context=page.context()
 const cdp=await context.newCDPSession(page)
 const frame=()=>captureFrame(page,base,cdp)
 const role=(r,name)=>page.getByRole(r,{name,exact:true})
 const click=name=>role('button',name).click()
 const cookie=async()=>(await context.cookies()).find(c=>c.name==='access_token')
 const diary=()=>role('heading','Food Log')
 const logoutAlert=()=>page.getByText(/couldn.t confirm logout on the server/i)
 const check=async(step,record=true)=>{
  await page.waitForLoadState('networkidle')
  const url=new URL(page.url())
  const c=await cookie()
  const row={step,path:url.pathname,diary:await diary().isVisible(),retry:await role('button','Try again').isVisible(),warning:await logoutAlert().isVisible(),cookie:!c?'absent':{httpOnly:c.httpOnly,secure:c.secure,sameSite:c.sameSite,path:c.path,maxAgeUnder30Days:c.expires<=Math.ceil(Date.now()/1000)+30*24*3600,opaqueTest:c.value===opaqueToken},calls:calls.splice(0)}
  console.log(JSON.stringify(row)); report.steps.push(row)
  if(record && ['/', '/settings', '/weight'].includes(url.pathname)){
   assert.equal(await page.locator('input:visible').evaluateAll(inputs=>inputs.some(i=>i.type==='password'&&i.value.length>0)),false)
   writeFileSync(dir+'/'+step+'.png',await frame())
   if(step==='07-offline'){
    await page.setViewportSize({width:390,height:844})
    await wait(250)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
    writeFileSync(dir+'/'+step+'-mobile.png',await frame())
    await page.setViewportSize({width:1152,height:768})
    await wait(250)
   }
   for(let i=0;i<8;i++){if(!video.stdin.write(await frame()))await once(video.stdin,'drain');await wait(60)}
  }
  return row
 }
 const oneCheck=row=>{
  if(candidate){
   assert.equal(row.calls.filter(c=>c.path==='/v1/session').length,1)
   assert.equal(row.calls.filter(c=>c.path==='/v1/setup').length,0)
  }
 }
 const enter=async newAccount=>{
  await page.getByLabel('Username').fill(SEED_USER.username)
  await page.getByLabel('Password',{exact:true}).fill(SEED_USER.password)
  if(newAccount)await page.getByLabel('Confirm password').fill(SEED_USER.password)
  await click(newAccount?'Create account':'Log in')
  await page.waitForURL(base+'/')
  await role('group','Calories').waitFor()
  const c=await cookie()
  assert(c&&c.httpOnly&&c.secure&&c.sameSite==='Strict'&&c.path==='/'&&c.expires<=Math.ceil(Date.now()/1000)+30*24*3600)
  assert.equal(c.value===opaqueToken,emulateOpaque)
 }
 await page.goto(base+'/')
 await role('form','Create account').waitFor()
 await check('01-register')
 await enter(true)
 oneCheck(await check('02-diary'))
 await role('link','Settings').click()
 await role('heading','Settings').waitFor()
 oneCheck(await check('03-settings'))
 await click('Log out')
 await role('form','Log in').waitFor()
 const signedOut=await check('04-logout')
 assert(!signedOut.diary&&signedOut.cookie==='absent')
 if(candidate)assert(signedOut.calls.some(c=>c.path==='/v1/logout'&&c.status===204&&c.credential==='web'))
 const returned=await page.goBack()
 await wait(1000)
 console.log('after Back',{status:returned?.status(),path:new URL(page.url()).pathname,headings:await page.getByRole('heading',{level:1}).allTextContents()})
 if(new URL(page.url()).pathname!=='/login'||!(await role('form','Log in').isVisible())) {
  const absent=await check('05-returned',false)
  assert(!absent.diary&&absent.cookie==='absent')
  await page.goto(base+'/')
 }
 await role('form','Log in').waitFor()
 const back=await check('05-back')
 assert(!back.diary&&back.cookie==='absent')
 await enter(false)
 oneCheck(await check('06-login'))
 outage=true
 const response=await page.reload()
 const offline=await check('07-offline')
 if(candidate){assert.equal(response.status(),503);oneCheck(offline);assert(offline.retry&&!offline.diary)}
 outage=false
 if(candidate)await click('Try again');else await page.reload()
 await role('group','Calories').waitFor()
 oneCheck(await check('08-recovered'))
 outage=true
 await click('Log out')
 await page.waitForURL(url=>url.pathname==='/login')
 const uncertain=await check('09-outage-logout')
 assert(!uncertain.diary&&uncertain.cookie==='absent')
 if(candidate)assert(uncertain.warning&&uncertain.retry&&uncertain.calls.some(c=>c.path==='/v1/logout'&&c.status==='offline'))
 outage=false
 if(candidate)await click('Try again');else await page.reload()
 await role('form','Log in').waitFor()
 const retry=await check('10-retry')
 assert(!retry.diary&&retry.cookie==='absent')
 if(candidate){
  assert(retry.warning)
  emulateOpaque=true
  await enter(false)
  const accepted=await check('11-opaque')
  oneCheck(accepted)
  assert(accepted.calls.some(c=>c.path==='/v1/session'&&c.status===200&&c.credential==='opaque'))
  await click('Log out')
  await role('form','Log in').waitFor()
  const closed=await check('12-opaque-logout')
  assert(closed.calls.some(c=>c.path==='/v1/logout'&&c.status===204&&c.credential==='opaque'))
  assert(!closed.diary&&!closed.warning&&closed.cookie==='absent')
 }
 report.status='pass'
}finally{
 video.stdin.end()
 await browser.close()
 proxy.close();web.kill();api.kill()
 const [status]=await finished
 report.videoExit=status
 report.finished=new Date()
 writeFileSync(dir+'/result.json',JSON.stringify(report,null,2)+'\n')
}
