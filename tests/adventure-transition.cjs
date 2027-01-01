// node tests/adventure-transition.cjs — watch every portrait launcher transition.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({viewport:{width:320,height:510},isMobile:true,hasTouch:true,serviceWorkers:'block',
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(30000)
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(!u.href.startsWith(base))return r.abort()
      const file=u.pathname.slice(new URL(base).pathname.length)
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(/^(?:xiaobai-home\.(?:js|css)|assets\/xiaobai-menu\.webp|(?:home-run(?:-art)?|run-cast|run-events|run-missions)\.js)$/.test(file))
        return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      localStorage.setItem('homeRun.hero.小白','0')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.shadowMap={};this.domElement=document.createElement('canvas')}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:frame(f)
    })
    await p.goto(base)
    await p.waitForFunction(()=>window.gameReady&&window.assetBoot.ready&&!document.querySelector('#bootCover'))
    await p.locator('#xbPlay').waitFor()
    assert(await p.evaluate(()=>runHeroes.chosen&&!!playerBook.readHeroArt(runHeroes.index)))
    await p.evaluate(()=>{
      // Delay the campaign read even when scripts are already cached.
      const ready=runSoloData.ready,probe=window.launchProbe={reads:0,flashes:[]}
      runSoloData.ready=async()=>{
        for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)
        probe.reads++
        return ready()
      }
      // Modal dialogs and loading covers may legitimately cover the lobby.
      // Inspect what is on top, including the clipped portion on short screens.
      const menu=document.querySelectorAll('#runModes,.homeGrid')
      let action='home'
      document.addEventListener('pointerdown',event=>{
        const button=event.target.closest('button')
        if(button)action=button.id||button.innerText.split('\n')[0]
      },true)
      function watch(){
        for(const el of menu){
          const r=el.getBoundingClientRect()
          const l=Math.max(0,r.left),t=Math.max(0,r.top)
          const w=Math.min(innerWidth,r.right)-l,h=Math.min(innerHeight,r.bottom)-t
          if(w<=0||h<=0)continue
          for(const y of [.2,.5,.8]){
            const hit=document.elementFromPoint(l+w/2,t+y*h)
            if(el.contains(hit)&&!probe.flashes.includes(action))probe.flashes.push(action)
          }
        }
        requestAnimationFrame(watch)
      }
      watch()
    })
    const play=async course=>{
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      assert.match(await p.innerText('#runHUD .runLevel'),course)
      await p.tap('#configBtn')
      await p.tap('#menuBack')
      await p.locator('#xbPlay').waitFor()
    }
    // A delayed response must never start a cancelled game, even when its
    // scripts finish loading while the player is back on the title.
    await p.evaluate(()=>{
      const ready=runSoloData.ready
      runSoloData.ready=()=>new Promise(resolve=>{
        window.finishSlowRead=()=>{runSoloData.ready=ready;resolve()}
      })
    })
    await p.tap('#xbPlay')
    await p.locator('#xbDeparture').waitFor()
    if(process.argv.includes('--shots'))await p.screenshot({path:path.resolve(root,'../xb-wait.png')})
    await p.tap('#xbDeparture button')
    await p.evaluate(()=>window.finishSlowRead())
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    assert(await p.evaluate(()=>G.phase==='menu'&&!window.HomeRun?.active&&!document.querySelector('.xbActions').inert))
    await p.evaluate(()=>{
      const ready=runSoloData.ready
      runSoloData.ready=async()=>{runSoloData.ready=ready;throw Error('simulated read failure')}
    })
    await p.tap('#xbPlay')
    await p.locator('#xbDeparture.xbFailed').waitFor()
    assert.equal(await p.innerText('#xbDeparture button'),'返回')
    await p.tap('#xbDeparture button')
    await p.tap('#xbPlay')
    await play(/1-1\s*我家/)
    await p.tap('#xbLevels')
    await p.locator('#runPicker[open]').waitFor()
    assert.match(await p.innerText('#runClearCount'),/0 \/ 20/)
    assert.match(await p.innerText('#runStarsBest'),/0 \/ 2400/)
    const playable=()=>p.locator('#runPicker button[data-course]:enabled').evaluateAll(rows=>rows.map(b=>Number(b.dataset.course)))
    assert.deepEqual(await playable(),[1])
    assert(await p.evaluate(()=>document.querySelector('#runProgress').scrollWidth<=document.querySelector('#runProgress').clientWidth))
    await p.tap('#runCancel')
    await p.locator('#runPicker').waitFor({state:'hidden'})
    await p.locator('#xbPlay').waitFor()
    // A finish below 20 stars opens only the office. Replaying the home
    // mission and reaching the star target opens the rainforest too.
    await p.evaluate(()=>{
      runSoloData.recruit('snow')
      runSoloData.save({won:true,stars:19,seconds:68,homeRoutes:runSoloData.OFFICE},1)
    })
    await p.tap('#xbLevels')
    await p.locator('#runPicker[open]').waitFor()
    assert.deepEqual(await playable(),[1,2])
    assert(await p.isDisabled('#runCourse3'))
    await p.tap('#runCancel')
    await p.locator('#runPicker').waitFor({state:'hidden'})
    await p.tap('#xbMissions')
    await p.locator('#xbQuestList button:first-of-type').waitFor()
    assert(await p.isEnabled('#xbQuestList button:nth-of-type(2)'))
    assert(await p.isDisabled('#xbQuestList button:nth-of-type(3)'))
    await p.evaluate(()=>document.querySelector('#xbQuestList button:nth-of-type(3)').click())
    assert(await p.isVisible('#xbQuestBook[open]'))
    await p.tap('#xbQuestClose')
    await p.evaluate(()=>runSoloData.save({won:true,stars:20,seconds:62,homeRoutes:runSoloData.BOTH},1))
    await p.tap('#xbLevels')
    await p.locator('#runPicker[open]').waitFor()
    assert.deepEqual(await playable(),[1,2,3])
    await p.tap('#runCourse3')
    await play(/1-3\s*雨林遺跡/)
    await p.tap('#xbPlay')
    await play(/1-3\s*雨林遺跡/)
    await p.tap('#xbMissions')
    await p.tap('#xbQuestList button:first-of-type')
    await play(/1-1\s*我家/)
    const {reads,flashes}=await p.evaluate(()=>launchProbe)
    assert.deepEqual(errors,[])
    assert(reads>=5,'Expected slow reads for each launch and picker open')
    assert.deepEqual(flashes,[],'Old solo lobby exposed during launch')
    console.log('PASS no solo lobby flash during play, resume, picker, cancel, retry, course and mission launches')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
