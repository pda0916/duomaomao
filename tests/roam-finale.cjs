// node tests/roam-finale.cjs — solo ending, real mobile layout and Canvas2D.
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const script=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={resolveBoss,resolvePickup,start')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'no-preference'})
    page.setDefaultTimeout(120000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:script})
      if(['home-run-art.js','run-cast.js','run-events.js','run-missions.js'].includes(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    const start=Date.now()
    await page.clock.install({time:new Date(start)})
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      // These tests isolate the battle and exit. Objective progression is
      // covered separately. Completing a mission switches both gate flags.
      window.completeMission=r=>{
        if(!r.mission||r.mission.done)throw Error('unexpected mission state')
        r.mission.dispose()
        r.mission={...r.mission,done:true}
        r.journey.count=3
      }
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      // Step physics manually, leaving the actual ending on the browser clock.
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await page.goto(base+'index.html?roam=1')
    await page.waitForFunction(()=>window.gameReady)
    if(!await page.isVisible('#runSolo')){
      await page.tap('#adventureEntry')
      await page.tap('nav [data-page="1"]')
    }
    await page.evaluate(()=>runHeroes.select(0))
    await page.tap('#runSolo')
    await page.waitForFunction(()=>window.HomeRun?.exploring)
    await page.clock.pauseAt(new Date(start+120000))
    async function win(n){
      const result=await page.evaluate(n=>{
        if(runState().number!==n){goMenu();startTestCourse(n)}
        const r=runState()
        if(r.number!==n||![0,120].includes(r.stars)||!r.explore)throw Error('wrong start')
        const frames=count=>{
          for(let i=0;i<count;i++){lastT=performance.now()-1000/60;animate()}
          if(frameErrorShown)throw Error($('err').textContent)
        }
        frames(4)
        if(r.items.length!==120||r.goal!==120)throw Error('wrong star trail')
        const lives=r.lives,newLives=(120-r.stars)/20
        for(let i=0;i<120;i++)HomeRun.resolvePickup('star',i,true)
        if(G.won||r.stars!==120||!r.seekingKeys||r.lives!==lives+newLives)throw Error('full trail should grant lives once but not skip the gate')
        const stand=(position,ticks)=>{
          playerPos.fromArray(position);player.group.position.copy(playerPos)
          G.grounded=true;G.airJump=G.climb=false
          G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
          r.floor=r.prevY=playerPos.y;r.airTime=0;r.immunity=60
          frames(ticks)
        }
        if(r.boss.active||r.journey.gates.length)throw Error('full trail bypassed mission')
        completeMission(r)
        frames(10)
        if(r.journey.count!==3||G.won||!r.boss.active||r.journey.gates.length)throw Error('mission should summon the guardian')
        HomeRun.resolveBoss(0)
        stand(r.journey.gates[0],50)
        if(!r.gateClear)throw Error('gate hold failed')
        frames(54) // endGame reveals the settled result after 700 ms of game time.
        const record=runSoloData.read(n)
        return [G.phase,G.won,record.won,record.stars,r.score,$('endText').textContent]
      },n)
      assert.deepEqual(result.slice(0,4),[n===20?'end':'play',true,true,120])
      assert(result[4]>=1000)
      if(n===20)assert(result[5].includes('累計 '+result[4]+' 分'))
      return result.slice(4)
    }
    async function settled(expected){
      assert.equal(await page.locator('#runFinale').count(),0)
      assert(await page.isVisible('#runNext'))
      assert.match(await page.textContent('#runNext'),/下一輪.*我家/)
      assert.deepEqual(await page.evaluate(()=>[runState().score,$('endText').textContent]),expected)
    }
    async function tap(selector){
      const box=await page.locator(selector).boundingBox({timeout:2000})
      assert(box,selector+' should be visible')
      await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2)
    }
    await win(1)
    assert(await page.isVisible('#islandSign'))
    assert(await page.isHidden('#runNext'))
    await page.clock.fastForward(1500)
    assert(await page.evaluate(()=>runState().junction.pads.length===2&&G.phase==='play'))

    const score=await win(20)
    assert(await page.isVisible('#runFinaleSkip'))
    assert(await page.isHidden('#runNext'))
    // First pass has no MP3. A missing cue must not interrupt the map score.
    assert(await page.evaluate(()=>!HomeRun.finaleMusic&&bgm.map===currentBase))
    // Sample widely separated frames to catch a frozen or blank ending.
    const frames=new Set()
    let elapsed=0
    for(const time of [3000,12000,26000,41000,53000,59000]){
      await page.clock.fastForward(time-elapsed)
      elapsed=time
      assert(await page.isVisible('#runFinale canvas'),'missing finale at '+time+' ms')
      const pixels=await page.evaluate(()=>{
        const source=document.querySelector('#runFinale canvas')
        // CSS entrance transitions use wall time even while JS timers are virtual.
        if(Number($('runFinale').style.opacity||1)<.1)throw Error('ending faded out early')
        const thumb=document.createElement('canvas')
        thumb.width=20;thumb.height=40
        const c=thumb.getContext('2d')
        c.drawImage(source,0,0,20,40)
        const colors=new Uint32Array(c.getImageData(0,0,20,40).data.buffer)
        if(new Set(colors).size<10)throw Error('blank frame')
        return thumb.toDataURL()
      })
      frames.add(pixels)
    }
    assert.equal(frames.size,6)
    await page.clock.fastForward(1100)
    await settled(score)
    await tap('#btnAgain')
    // Decode the actual cue on the second run. Web Audio keeps its own clock.
    await page.route('**/assets/star-express.mp3',r=>r.fulfill({path:path.join(root,'assets','star-express.mp3')}))
    const again=await win(20)
    for(let i=0;i<100&&!await page.evaluate(()=>HomeRun.finaleMusic);i++)await delay(50)
    assert(await page.evaluate(()=>HomeRun.finaleMusic&&!bgm.timer),'ending music should replace map music')
    await tap('#runFinaleSkip')
    await settled(again)
    assert(await page.evaluate(()=>!HomeRun.finaleMusic&&bgm.map===currentBase&&!!bgm.timer),'resume map music on skip')
    await tap('#btnAgain')
    const escaped=await win(20)
    assert(await page.isVisible('#runFinaleSkip'))
    await page.keyboard.press('Escape')
    await settled(escaped)
    await tap('#runNext')
    assert.deepEqual(await page.evaluate(()=>[G.phase,runState().number,runState().stars,runState().score]),
      ['play',1,0,escaped[0]])
    await page.emulateMedia({reducedMotion:'reduce'})
    await settled(await win(20))
    assert.deepEqual(errors,[])
    console.log('PASS 60s finale, animated frames, auto close, music and fallback, tap, Escape, reduced motion, next round and short level win')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
