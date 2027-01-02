// Real portrait touch gestures on the warehouse visitor, with local game data only.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')
async function main(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:390,height:780}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>{
      if(!r.request().url().startsWith(base))return r.abort()
      const file=new URL(r.request().url()).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
      const src=path.join(root,file)
      return /\.(js|css)$/.test(file)&&fs.existsSync(src)?r.fulfill({path:src}):r.abort()
    })
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await page.goto(base+'index.html?openExternalBrowser=1')
    await page.waitForFunction(()=>window.gameReady&&!document.querySelector('#bootCover'))
    for(const js of ['home-run-art','run-cast','run-events','run-missions','home-run'])await page.addScriptTag({url:base+js+'.js'})
    const session=await page.context().newCDPSession(page)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const status=()=>page.locator('#runEncounter').textContent()
    for(const [armed,nearPad] of [[false,false],[false,true],[true,false]]){
      if(armed)await page.setViewportSize({width:320,height:568})
      const {x,y,unarmed}=await page.evaluate(({armed,nearPad})=>{
        G.mode=G.phase='menu'
        runHeroes.select(0)
        startTestCourse(8,{lives:3,ammo:armed?30:0})
        const r=runState(),shadow=r.root.getObjectByName('quest-shadow')
        playerPos.copy(shadow.position)
        camera.position.copy(shadow.position).add(new THREE.Vector3(0,1.65,2.5))
        camera.lookAt(shadow.position.clone().add(new THREE.Vector3(0,.45,0)))
        camera.clearViewOffset()
        if(nearPad)camera.setViewOffset(innerWidth,innerHeight,innerWidth*.23,-innerHeight*.14,innerWidth,innerHeight)
        camera.updateMatrixWorld()
        r.mission.tick(.05)
        const pt=shadow.localToWorld(new THREE.Vector3(0,armed?.90:.35,0)).project(camera)
        return {x:Math.round(innerWidth*(1+pt.x)/2),y:Math.round(innerHeight*(1-pt.y)/2),unarmed:r.unarmed}
      },{armed,nearPad})
      assert.equal(unarmed,!armed)
      const yaw=await page.evaluate(()=>camYaw)
      await touch('touchStart',{x,y})
      await touch('touchMove',{x:x+48,y})
      if(nearPad)assert.ok(await page.evaluate(()=>joyVec.x>.3),'left thumb must still move')
      else assert.notEqual(await page.evaluate(()=>camYaw),yaw,'drag must still turn camera')
      await touch('touchMove',{x,y})
      await touch('touchEnd')
      assert.doesNotMatch(await status(),/影子 ★/,'camera drag started a challenge')
      await touch('touchStart',{x,y})
      await touch('touchCancel')
      assert.doesNotMatch(await status(),/影子 ★/,'cancelled touch started a challenge')
      if(armed){
        await page.touchscreen.tap(260,250)
        assert.doesNotMatch(await status(),/影子 ★/,'off-target tap started challenge')
        assert.ok(await page.evaluate(()=>Math.abs(runState().sightX*innerWidth-260)<1),'missed tap did not aim')
      }
      await page.touchscreen.tap(x,y)
      assert.match(await status(),/影子 ★0\/5/,'tap on '+(armed?'label':'body'))
      if(armed)assert.ok(await page.evaluate(()=>Math.abs(runState().sightX*innerWidth-260)<1),'label moved aim')
      await page.locator('#missionFold').tap()
      assert.match(await page.locator('#missionSteps').innerText(),/影子小白.*20 秒.*5 顆星星.*翅膀/,'challenge instructions available in task list')
      await page.evaluate(()=>HomeRun.exit(false))
      assert.equal(await page.locator('#runEncounter').count(),0)
    }
    assert.deepEqual(errors,[])
    console.log('PASS warehouse shadow body, armed label, drag, thumb zone, ordinary aim, cleanup')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
