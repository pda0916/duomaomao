// node tests/adventure-home.cjs [--full] [--shots]
// Start from the public URL with no flags, paint the hero, launch and resume.
// All HTTP requests use local files. No live rooms, profiles or WebSockets.
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const full=process.argv.includes('--full')
const html=(full?fs.readFileSync(path.join(root,'index.html'),'utf8'):require('./partial-lobby.cjs')())
  .replace('function pcEnter(code="",auto=false){','$& window.attempts.push([code,auto]);return;')
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking','--enable-unsafe-swiftshader']})
  try{
    const p=await browser.newPage({viewport:{width:390,height:760},isMobile:true,hasTouch:true,serviceWorkers:'block',
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    p.setDefaultTimeout(20000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(!u.href.startsWith(base))return r.abort()
      const file=u.pathname.slice('/duomaomao/'.length)
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(!/^(?:assets\/|vendor\/)?[\w-][\w.-]*$/.test(file))return r.abort()
      // The small fixture tests the same game code with procedurally built maps.
      if(!full&&/\.(pack|bin)$/.test(file))return r.abort()
      const f=path.join(root,file)
      return fs.existsSync(f)?r.fulfill({path:f}):r.abort()
    })
    await p.addInitScript(()=>{
      window.attempts=[]
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
    })
    const show=s=>p.locator(s).waitFor({state:'visible'})
    const home=()=>show('#xiaobaiHome')
    const back=async()=>{await p.tap('#xbBack');await home()}
    const shot=async name=>{
      if(process.argv.includes('--shots'))await p.screenshot({path:path.resolve(root,'../xb-'+name+'.png'),animations:'disabled'})
    }
    const open=async(suffix='')=>{
      await p.goto(base+suffix,{timeout:60000})
      await p.waitForFunction(()=>window.gameReady&&window.assetBoot?.ready,null,{timeout:90000})
      await p.locator('#bootCover').waitFor({state:'detached'})
      assert.deepEqual(errors,[])
    }
    const quit=async()=>{
      await p.tap('#configBtn')
      await p.tap('#menuBack')
      await p.waitForFunction(()=>G.phase==='menu'&&!window.HomeRun?.active)
      await home()
    }
    const playing=async name=>{
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      await show('#runHUD')
      assert.match(await p.innerText('#runHUD .runLevel'),name)
      assert(await p.isHidden('#xiaobaiHome')&&await p.isHidden('#xbBack'))
      assert.deepEqual(errors,[])
    }
    await open()
    await home()
    // LINE can add openExternalBrowser=1. No opt-in parameter should be needed.
    assert(!new URL(p.url()).searchParams.has('xiaobai'))
    assert.match(await p.innerText('#xbPlay'),/開始冒險/)
    assert.match(await p.innerText('#xbStage'),/1-1\s*我家/)
    await shot('first')
    for(const [width,height] of [[320,568],[430,932],[844,390],[390,760]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      const blocked=await p.evaluate(()=>['xbPlay','xbStage','xbLevels','xbCoop','xbHide','xbBattle','xbSound','xbProfile','xbSettings'].filter(id=>{
        const button=document.getElementById(id),r=button.getBoundingClientRect()
        return !button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
      assert.deepEqual(blocked,[],width+'px blocked controls')
      await shot(width)
    }
    const sound=await p.evaluate(()=>soundOn)
    await p.tap('#xbSound')
    assert.equal(await p.evaluate(()=>soundOn),!sound)
    await p.tap('#xbSound')
    await p.tap('#xbSettings')
    await show('#xbPrefs')
    await p.tap('#xbPrefs input[data-setting="runVoice"]')
    await p.selectOption('#xbPrefs select','medium')
    assert.deepEqual(await p.evaluate(()=>[runVoiceEnabled(),document.getElementById('detail').value]),[false,'medium'])
    await p.tap('#xbClose')
    await p.locator('#xbPrefs').waitFor({state:'hidden'})
    await p.tap('#xbProfile')
    await show('#mpName')
    await p.fill('#mpName','小白')
    await p.press('#mpName','Enter')
    await home()
    assert.deepEqual(await p.evaluate(()=>attempts),[])
    assert.equal(await p.innerText('#xbNickname'),'小白')
    await p.tap('#xbLevels')
    await show('#runPicker[open]')
    await shot('levels')
    await p.tap('#runCancel')
    await back()
    await p.tap('#xbStage')
    assert(await p.isHidden('#runPicker'))
    await show('#runHeroCards [aria-pressed=true]')
    await show('#runSolo')
    await shot('heroes')
    await back()
    await p.tap('#xbCoop')
    await show('#runOnline')
    assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
    await shot('crew')
    await back()
    for(const [entry,mode,control] of [['#xbHide','hide','#btnHideMode'],['#xbBattle','battle','#soloGhost']]){
      await p.tap(entry)
      await show(control)
      assert.equal(await p.getAttribute('#menuWrap','data-home-game'),mode)
      await p.tap('nav [data-page="0"]')
      await show('#mpCreate')
      await back()
    }
    console.log('PASS official home, portrait and landscape controls, sound, settings, profile, levels, co-op and both extra games')
    await p.tap('#xbPlay')
    const view=p.locator('#runStudio canvas.rs-view')
    await view.waitFor({state:'visible'})
    const b=await view.boundingBox()
    await p.touchscreen.tap(b.x+b.width/2,b.y+b.height*.53)
    await p.tap('#rsSave')
    await playing(/1-1\s*我家/)
    await shot('home-play')
    await quit()
    // A returning player took the rainforest exit and landed on the next stage.
    await p.evaluate(()=>{
      runSoloData.save({won:true,stars:20,homeRoutes:runSoloData.RAIN,focus:3,crossing:null},1,false)
    })
    await open()
    await home()
    assert.equal(await p.innerText('#xbNickname'),'小白')
    assert.match(await p.innerText('#xbPlay'),/繼續冒險/)
    assert.match(await p.innerText('#xbStage'),/1-3\s*雨林遺跡/)
    await shot('return')
    await p.tap('#xbPlay')
    await playing(/1-3\s*雨林遺跡/)
    await shot('park-play')
    await quit()
    console.log('PASS first-time painting, adventure launch, return, saved rainforest route and resume')
    for(const [suffix,code] of [['?room=2468','2468'],['?xiaobai=1#room=7890','7890']]){
      await open(suffix)
      assert(await p.isHidden('#xiaobaiHome'))
      assert.deepEqual(await p.evaluate(()=>attempts),[[code,true]])
    }
    await open('?run=2468.1234567890abcdef')
    await show('#runOnline')
    assert(await p.isHidden('#xiaobaiHome'))
    await open('?xiaobai=1')
    await home()
    assert.match(await p.innerText('#xbStage'),/1-3\s*雨林遺跡/)
    assert.equal(await p.locator('#xiaobaiHome').count(),1)
    assert.deepEqual(errors,[])
    console.log('PASS invitations bypass the menu and old preview links retain the same saved route')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
