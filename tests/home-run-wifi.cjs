// node tests/home-run-wifi.cjs — two phones and local discovery only.
// WebRTC connections are real. No central game desk or Internet broker.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const {broker,doc,fileNames}=require('./wifi.cjs')
const {together}=require('./home-run-online.cjs')
const base='https://localhost/'
const files=new Set([...fileNames,'home-run.js','home-run-coop.js','home-run-link.js',
  'home-run-art.js','home-run-friends.js','home-run-wifi.js','server/home-run.js'])
const tab=(p,n)=>p.locator('nav [data-page="'+n+'"]')
const ready=p=>p.waitForFunction(()=>window.RunCrew?.room?.people.length===2&&RunCrew.room.phase==='lobby')

async function open(browser,mqtt,name,viewport,errors){
  const p=await browser.newPage({viewport,isMobile:true,hasTouch:true,serviceWorkers:'block',
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
  p.setDefaultTimeout(30000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,380))})
  await p.routeWebSocket(/.*/,ws=>mqtt.route(ws,p))
  await p.route('**/*',r=>{
    const url=new URL(r.request().url()),file=url.pathname.slice(1)
    if(url.origin!=='https://localhost')return r.abort()
    if(!file||file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:doc})
    if(!files.has(file))return r.abort()
    return r.fulfill({path:path.join(__dirname,'..',file)})
  })
  await p.addInitScript(name=>{
    localStorage.setItem('hideSeekName',name)
    Object.defineProperty(navigator,'share',{value:undefined})
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{
      if(window.denyCopy)throw new DOMException('Clipboard blocked','NotAllowedError')
      window.invite=value
    }}})
    window.NoGpu=class{
      constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
      setPixelRatio(){} setSize(){} render(){}
    }
    const PC=window.RTCPeerConnection
    window.connections=[]
    window.RTCPeerConnection=class extends PC{
      constructor(opts){
        super(opts)
        if(opts.iceServers?.length)throw Error('Unexpected external ICE servers')
        connections.push(this)
      }
    }
  },name)
  await p.goto(base,{timeout:65000})
  await p.waitForFunction(()=>window.gameReady)
  await p.tap('#adventureEntry')
  await p.waitForSelector('#runSolo')
  await tab(p,3).tap()
  await p.waitForSelector('#runCreate')
  assert.equal(await p.locator('#runOnline :is(#runJoinCode,#runJoin,input[inputmode="numeric"])').count(),0)
  assert.doesNotMatch(await p.textContent('#runOnline'),/用房號加入|四位房號/)
  assert.equal(await p.locator('#runOnline select').count(),0)
  assert.equal(await p.locator('button#runStage').getAttribute('aria-expanded'),'false')
  assert.equal(await tab(p,3).getAttribute('aria-pressed'),'true')
  assert(await p.isHidden('#nearbyCreate'))
  return p
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  const mqtt=broker({adventure:true}),errors=[]
  try{
    const pages=await Promise.all([
      open(browser,mqtt,'測試阿勇',{width:390,height:675},errors),
      open(browser,mqtt,'測試小羽',{width:320,height:510},errors)
    ])
    const [host,guest]=pages,both=fn=>Promise.all(pages.map(p=>fn(p)))
    // On the shortest portrait screen a second tap must close without changing the course.
    await guest.tap('#runStage')
    await guest.waitForSelector('#runStagePicker')
    assert.equal(await guest.locator('#runStagePicker .fieldChoices button[data-course]:enabled img').count(),19)
    await guest.tap('#runStage')
    assert(await guest.isHidden('#runStagePicker'))
    assert.equal(await guest.locator('#runStage').evaluate(b=>b.value),'1')
    await guest.tap('#runStage')
    await guest.tap('#runStagePicker [data-course="19"]')
    assert.match(await guest.innerText('#runStageName'),/無限城/)
    assert.equal(await guest.inputValue('#runName'),'測試小羽')
    assert.equal(await tab(guest,3).getAttribute('aria-pressed'),'true')
    await tab(host,2).tap()
    await host.tap('#runMapList [data-course="19"]')
    await host.waitForSelector('#runCreate')
    assert.equal(await tab(host,3).getAttribute('aria-pressed'),'true')
    assert.equal(await host.locator('#runStage').evaluate(b=>b.value),'19')
    await host.tap('#runStage')
    await host.waitForSelector('#runStagePicker .sel[aria-pressed="true"][data-course="19"]')
    assert.equal(await host.getAttribute('#runStage','aria-expanded'),'true')
    await host.tap('#runStagePicker [data-course="1"]')
    assert(await host.isHidden('#runStagePicker'))
    assert.equal(await host.getAttribute('#runStage','aria-expanded'),'false')
    assert.match(await host.innerText('#runStageName'),/我家/)
    assert.equal(await host.inputValue('#runName'),'測試阿勇')
    assert.equal(await tab(host,3).getAttribute('aria-pressed'),'true')
    await host.tap('#runCreate')
    await host.waitForFunction(()=>RunCrew.room?.phase==='lobby')
    const {code,invite}=await host.evaluate(()=>RunCrew.room)
    const card=guest.locator('#runRoomList a.mpRoomCard[href]').filter({hasText:code})
    await card.waitFor({state:'visible'})
    const href=new URL(await card.evaluate(el=>el.href))
    assert.match(await card.innerText(),/測試阿勇/)
    assert.match(await card.innerText(),/我家/)
    assert.equal(await host.evaluate(()=>RunCrew.room.people.length),1,'Discovery took a seat')
    await tab(guest,1).tap()
    await guest.waitForSelector('#runSolo')
    await mqtt.closed(guest)
    await tab(guest,3).tap()
    await card.tap()
    await both(ready)
    assert.equal(await guest.evaluate(()=>RunCrew.room.code),code)
    console.log('PASS Wi-Fi map return, 19 selectable courses, radar restart and tap-to-join')

    assert.doesNotMatch(await host.textContent('#runOnline'),/複製房號/)
    await host.tap('#runCopy')
    await host.waitForFunction(()=>!!window.invite)
    const url=new URL(await host.evaluate(()=>window.invite))
    assert.equal(url.origin,'https://localhost')
    assert.equal(url.searchParams.get('run'),code+'.'+invite)
    assert.equal(url.searchParams.get('runWifi'),'1')
    assert.equal(url.searchParams.get('openExternalBrowser'),'1')
    for(const key of ['run','runWifi','openExternalBrowser','v']){
      assert.equal(href.searchParams.get(key),url.searchParams.get(key))
    }
    // A webview refusing clipboard writes must still offer a usable URL.
    await host.evaluate(()=>{window.denyCopy=true})
    await host.tap('#runCopy')
    await host.waitForSelector('#runLinkText')
    assert.equal(await host.inputValue('#runLinkText'),url.href)
    await guest.tap('#runLeave')
    await host.waitForFunction(()=>RunCrew.room.people.length===1)
    await guest.goto(url.href,{timeout:65000})
    await both(ready)
    assert.equal(await tab(guest,3).getAttribute('aria-pressed'),'true')
    assert.equal(await guest.evaluate(()=>RunCrew.room.code),code)
    await host.tap('#runStart')
    await both(p=>p.waitForFunction(()=>RunCrew.room?.phase==='play'&&!HomeRun.waiting&&G.phase==='play'))
    await both(async p=>{
      await p.waitForSelector('#runSight',{state:'visible'})
      const box=await p.locator('#runSight').boundingBox(),{width,height}=p.viewportSize()
      assert(box&&Math.abs(box.x+box.width/2-width*.5)<1&&Math.abs(box.y+box.height/2-height*.36)<1,
        'Wi-Fi must show the initial sight above the runner on both phones')
    })
    await mqtt.closed()
    await mqtt.check(pages)
    await both(async p=>{
      assert(await p.evaluate(()=>!mp.roomCode&&!pcSession&&currentBase==='home'&&
        connections.some(pc=>pc.connectionState==='connected')))
      await p.evaluate(()=>{
        Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
        window.dispatchEvent(new Event('offline'))
      })
    })
    const start=await host.evaluate(()=>playerPos.z)
    const stick=await host.evaluate(()=>{
      const r=$('joy').getBoundingClientRect()
      return {x:r.left+r.width/2,y:r.top+r.height/2,id:1}
    })
    const session=await host.context().newCDPSession(host)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    try{
      await touch('touchStart',stick)
      await touch('touchMove',{...stick,y:stick.y-65})
      await host.waitForFunction(z=>playerPos.z<z-.66,start)
    }finally{
      await touch('touchEnd')
      await session.detach()
    }
    await guest.waitForFunction(z=>{
      const g=scene.getObjectByName('run-friend-'+RunCrew.room.host)
      return g?.visible&&g.position.z<z-.4&&g.position.z>z-2
    },start)
    console.log('PASS Wi-Fi share link, local launch, closed discovery and direct movement after offline event')
    await together(guest,host)
    await host.tap('#configBtn')
    await host.tap('#menuBack')
    await both(p=>p.waitForFunction(()=>G.phase==='menu'&&!RunCrew.connected&&!HomeRun.active&&
      connections.every(pc=>pc.signalingState==='closed')))
    assert.equal(await tab(guest,3).getAttribute('aria-pressed'),'true')
    await guest.waitForSelector('#runStatus')
    assert.match(await guest.innerText('#runStatus'),/房主|中斷/)
    assert.deepEqual(errors,[])
    console.log('PASS host quit, guest notified on Wi-Fi tab and all local channels closed')

    // Discovery needs a broker again. Once the boss course is running,
    // disconnect both phones from discovery and sync over WebRTC alone.
    await both(p=>p.evaluate(()=>{
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
    }))
    await host.tap('#runStage')
    await host.tap('#runStagePicker [data-course="14"]')
    await host.tap('#runCreate')
    await guest.locator('#runRoomList .mpRoomCard').filter({hasText:'海賊王'}).tap()
    await both(ready)
    await host.tap('#runStart')
    await both(p=>p.waitForFunction(()=>RunCrew.room?.phase==='play'&&!HomeRun.waiting&&RunCrew.room.bossHP===28))
    await mqtt.closed()
    await both(p=>p.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
      RunCrew.bossHit()
    }))
    await both(p=>p.waitForFunction(()=>RunCrew.room.bossHP===26))
    await guest.evaluate(()=>RunCrew.bossHit())
    await both(p=>p.waitForFunction(()=>RunCrew.room.bossHP===25))
    await both(p=>p.evaluate(()=>{for(let i=0;i<12;i++)RunCrew.bossHit()}))
    await both(p=>p.waitForFunction(()=>RunCrew.room.bossHP===1))
    await host.evaluate(()=>RunCrew.bossHit())
    await both(p=>p.waitForFunction(()=>RunCrew.room.bossHP===0))
    assert.deepEqual(errors,[])
    console.log('PASS both phones contribute to shared boss HP via direct Wi-Fi after discovery disconnects')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
