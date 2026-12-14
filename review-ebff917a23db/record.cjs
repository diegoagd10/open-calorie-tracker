const { createRequire } = require('node:module')
const { chromium } = createRequire(process.cwd()+'/apps/web/package.json')('playwright')
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs')
const { execFileSync, spawn } = require('node:child_process')
const { setTimeout: wait } = require('node:timers/promises')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const [port,dir] = process.argv.slice(2)
const state = JSON.parse(readFileSync('/tmp/oct-verify-'+port+'/state.json'))
const c = (...args) => JSON.parse(execFileSync('.claude/skills/verify-open-calorie-tracker/control-oct.ts',[...args,'--url',state.webUrl],{encoding:'utf8'}))
async function run(){
  assert(state.source.clean)
  assert.equal(state.source.commit,execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim())
  mkdirSync(dir,{recursive:true})
  assert(c('doctor').ok)
  assert(c('login').ok)
  const browser = await chromium.connectOverCDP(state.cdpUrl)
  const context = browser.contexts()[0], page = context.pages()[0]
  page.setDefaultTimeout(5500)
  const role=(r,name)=>page.getByRole(r,{name,exact:true})
  const click = name=>role('button',name).click()
  const video=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-r','10','-i','-','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-movflags','+faststart',dir+'/app.mp4'],{stdio:['pipe','ignore','inherit']})
  const finished=once(video,'exit')
  let frames=0
  async function show(step,millis=900,shot){
    const start=performance.now()
    const action=step?.()
    do {
      assert([state.webUrl+'/',state.webUrl+'/settings'].includes(page.url()))
      assert.equal(await page.locator('input[type=password]:visible,input[readonly]:visible').count(),0)
      const image=await page.screenshot({type:'jpeg',quality:88,mask:[page.locator('li .font-mono, dialog .font-mono')],maskColor:'#797777'})
      if (!video.stdin.write(image)) await once(video.stdin,'drain')
      frames++
      await wait(65)
    } while (performance.now()-start<millis)
    await action
    if(shot) await page.screenshot({path:dir+'/'+shot+'.png',mask:[page.locator('li .font-mono, dialog .font-mono')],maskColor:'#797777'})
  }
  const rows = []
  async function request(path,token,status,body){
    const method=body?'POST':'GET'
    const res=await fetch(state.apiUrl+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json',accept:'application/json, text/event-stream'},body:body&&JSON.stringify(body)})
    rows.push({method,path,status:res.status})
    assert.equal(res.status,status,method+' '+path)
    return res.json()
  }
  try {
    const cookie=(await context.cookies()).find(t=>t.name==='access_token')
    assert(cookie.httpOnly)
    await show(null,800,'diary')
    await show(()=>click('Add water'),550)
    const water = page.waitForResponse(r=>r.url().includes('/api/water-entries') && r.request().method()==='POST')
    await show(()=>page.getByRole('button',{name:/^Glass/}).click(),1000)
    const entry=await (await water).json()
    assert(Number.isSafeInteger(entry.id))
    await show(()=>role('link','Settings').click(),1300)
    await show(()=>click('Create API key'),700)
    await show(()=>role('textbox','Name').fill('Verification'),600)
    await role('radio','30 days').click()
    await show(null,600)
    await click('Create key')
    const key=await role('textbox','Your API key').inputValue()
    await click('Done')
    await page.getByRole('dialog').waitFor({state:'hidden'})
    const rpc={jsonrpc:'2.0',id:1,method:'tools/list',params:{}}
    const direct=await request('/v1/mcp',key,200,rpc)
    assert.equal(direct.result.tools.length,14)
    const list=await request('/v1/settings/api-keys',cookie.value,200)
    assert(list.find(k=>k.key===key)?.lastUsedAt)
    await page.reload()
    await page.getByText(/Last used just now/i).first().waitFor()
    await show(null,1250,'used')
    const jwt=await request('/v1/token',null,200,{apiKey:key})
    assert.equal(jwt.expiresIn,600)
    async function check(){
      const item=await request('/v1/water-entries/'+entry.id,jwt.accessToken,200)
      assert.equal(item.amount,8)
      const tools=await request('/v1/mcp',jwt.accessToken,200,rpc)
      assert.deepEqual(tools.result.tools.map(t=>t.name),direct.result.tools.map(t=>t.name))
      await request('/v1/settings/profile',jwt.accessToken,403)
    }
    await check()
    await request('/v1/mcp',cookie.value,401,rpc)
    await show(()=>page.getByRole('listitem').filter({hasText:'Verification'}).getByRole('button',{name:/Revoke/}).click(),1000)
    await show(()=>click('Revoke key'),650)
    await page.keyboard.press('End')
    await show(null,600,'revoked')
    await request('/v1/token',null,401,{apiKey:key})
    await request('/v1/mcp',key,401,rpc)
    await check()
    const profile=c('api','GET','/v1/settings/profile')
    assert.equal(profile.status,200)
    assert.equal(profile.body.username,'ana')
    c('screenshot','verified-settings.png')
    const result={commit:state.source.commit,at:new Date(),cookie:{httpOnly:cookie.httpOnly,sameSite:cookie.sameSite,secure:cookie.secure},expiresIn:jwt.expiresIn,water:8,tools:direct.result.tools.map(t=>t.name),requests:rows,frames}
    writeFileSync(dir+'/result.json',JSON.stringify(result,null,2)+'\n')
    console.log(result)
  }finally{
    video.stdin.end()
    await browser.close()
    const [status]=await finished; if(frames)assert.equal(status,0)
  }
}
run().catch(e=>{console.error(e.stack.split('\n').slice(0,8).join('\n'));process.exit(1)})
