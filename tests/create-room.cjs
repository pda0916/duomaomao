// Offline room creation regression. Run node tests/create-room.cjs with Edge.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function run(){
  const dir=path.join(__dirname,'..')
  const html=fs.readFileSync(process.argv[2]||path.join(dir,'index.html'),'utf8')
    .replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
  const errors=[]
  try{
    const page=await browser.newPage({viewport:{width:390,height:720},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    })
    await page.route('**/*',r=>{
      if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(r.request().url().includes('arena.js'))return r.fulfill({path:path.join(dir,'arena.js')})
      return r.abort()
    })
    await page.goto('https://localhost/')
    await page.locator('#mpName').fill('房主測試')
    const button=page.locator('#mpCreate')
    await page.evaluate(()=>{
      const key=props=>$('mpName').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...props}))
      const send=(s,msg)=>pcReceive(s,JSON.stringify({from:'~pc',msg}))
      const welcome={type:'welcome',roomCode:'1234',phase:'lobby',hostId:'~pc',myId:'A',
        players:[{id:'A',host:true,name:'A',slot:0}],seekerIds:['A']}
      window.test={key,send,welcome}
      key({isComposing:true});key({repeat:true})
      if(pcSession)throw Error('IME or holding Enter created a room')
    })
    await button.tap({timeout:8000})
    const check=async busy=>{
      assert.equal(await button.isDisabled(),busy)
      assert.equal(await button.getAttribute('aria-busy'),String(busy))
      assert.match(await button.innerText(),busy?/建立中/:/^建立房間$/)
    }
    await check(true)
    const box=await button.boundingBox()
    await page.evaluate(()=>{test.first=pcSession})
    for(let i=0;i<6;i++)await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2)
    assert(await page.evaluate(()=>{
      for(let i=0;i<20;i++){test.key();$('mpCreate').click();mpCreateRoom();pcEnter()}
      return pcSession===test.first
    }))
    await page.evaluate(()=>test.send(test.first,{type:'reject',reason:'房間已滿'}))
    await check(false)
    await page.evaluate(()=>{
      test.key()
      test.second=pcSession
      test.send(test.first,test.welcome)
      pcFail(test.first,'stale')
    })
    await check(true)
    assert(await page.evaluate(()=>pcSession===test.second&&pcSession!==test.first&&!mp.welcomed))
    await page.evaluate(()=>test.send(pcSession,{type:'pcError',message:'無法建立'}))
    await check(false)
    console.log('PASS repeated taps, Enter, IME, stale replies, rejection and retry')
    await button.tap()
    await page.evaluate(()=>{pcSession.since-=21000})
    await page.waitForFunction(()=>!pcSession,null,{timeout:6000})
    await check(false)
    await button.tap()
    await page.evaluate(()=>mpLeaveRoom())
    await check(false)
    await button.tap()
    assert(await page.evaluate(()=>{
      const s=pcSession
      s.link={send(){},direct(){return false},close(){},relay(){},last:Date.now()}
      test.send(s,test.welcome)
      test.key();mpCreateRoom();pcEnter()
      test.send(s,{type:'pcError',message:'正常房內提示'})
      return pcSession===s&&mp.welcomed&&mp.roomCode==='1234'&&$('mpCreate').textContent.includes('1234')
    }))
    await page.evaluate(()=>mpLeaveRoom())
    await check(false)
    assert.deepEqual(errors,[])
    console.log('PASS timeout, cancel, success, in-room protection and leave')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
