// Offline room creation regression. Run node tests/create-room.cjs with Edge.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function run(){
  const dir=path.join(__dirname,'..')
  const html=require('./partial-lobby.cjs')(process.argv[2])
    .replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
  const errors=[]
  try{
    const page=await browser.newPage({viewport:{width:390,height:720},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('dialog',d=>{errors.push(d.message());return d.dismiss()})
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
    await page.tap('nav [data-page="0"]')
    await page.locator('#mpName').fill('房主測試')
    await page.evaluate(()=>{mpEnsureName();runHeroes.select(0)})
    const button=page.locator('#mpCreate')
    const battle=page.locator('#gameShelf [data-game=battle]')
    const notice=page.locator('dialog#roomNotice[open]')
    const blocked=async target=>{
      await target.tap()
      await notice.waitFor({timeout:2500})
      assert.equal(await notice.locator('button:visible').count(),1)
      assert(await notice.locator('#roomNoticeLeave').isHidden())
      assert.equal(await battle.getAttribute('aria-pressed'),'false')
    }
    const dismiss=async escape=>{
      if(escape)await page.keyboard.press('Escape')
      else await notice.locator('#roomNoticeOK').tap()
      await notice.waitFor({state:'hidden',timeout:2500})
      assert.equal(await page.getAttribute('#gameShelf [data-game=hide]','aria-pressed'),'true')
    }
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
    await blocked(battle)
    assert.match(await notice.locator('h2').innerText(),/連線中/)
    await dismiss(false)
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
      test.session=s
      test.key();mpCreateRoom();pcEnter()
      test.send(s,{type:'pcError',message:'正常房內提示'})
      return pcSession===s&&mp.welcomed&&mp.roomCode==='1234'&&$('mpCreate').textContent.includes('1234')
    }))
    for(const [width,height] of [[390,720],[320,510]]){
      await page.setViewportSize({width,height})
      // Return to the game shelf after the welcome frame scrolls to the room.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
        document.querySelector('#menuWrap .card').scrollTop=0
        resolve()
      })))
      await blocked(width===390?battle:page.locator('#adventureEntry'))
      assert.match(await notice.locator('#roomNoticeText').innerText(),/切換遊戲/)
      assert.match(await notice.locator('#roomNoticeCode').innerText(),/1234/)
      if(process.env.HOME_SHOTS)await page.screenshot({
        path:path.join(process.env.HOME_SHOTS,'room-'+width+'.png'),animations:'disabled'
      })
      assert(await notice.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1
      }))
      await dismiss(width===320)
      assert(await page.evaluate(()=>pcSession===test.session&&mp.welcomed&&mp.roomCode==='1234'))
    }
    await page.evaluate(()=>mpLeaveRoom())
    await check(false)
    await battle.tap()
    assert.equal(await battle.getAttribute('aria-pressed'),'true')
    assert(!await notice.isVisible())
    console.log('PASS portrait room notices, pending connection, dismiss, Escape and game change after leave')
    assert.deepEqual(errors,[])
    console.log('PASS timeout, cancel, success, in-room protection and leave')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
