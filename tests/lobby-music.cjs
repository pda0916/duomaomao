// Run node tests/lobby-music.cjs. Local game only, no speakers, microphone or server.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')

function inspectButton(){
  const button=document.querySelector('#lobbyMusic')
  const r=button.getBoundingClientRect()
  if(!r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)
    throw Error('Lobby music button outside '+innerWidth+'px viewport')
  if(!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
    throw Error('Lobby music button obscured')
  for(const el of document.querySelectorAll('.homeHero h1,.homeHero small,nav [data-page]')){
    const b=el.getBoundingClientRect()
    if(b.width&&b.height&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top)
      throw Error('Lobby music button overlaps '+el.textContent)
  }
}
async function run(){
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
    .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:640},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      // No permission dialog or recording. Use a silent stand-in for the voice session.
      const track={enabled:true,readyState:'live',stop(){}}
      Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({
        getTracks:()=>[track],getAudioTracks:()=>[track]
      })}})
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    const silent=async label=>assert(await page.evaluate(()=>!bgm.timer&&!bgm.gain),label)
    const playing=()=>page.waitForFunction(()=>audioCtx?.state==='running'&&bgm.map==='lobby'&&bgm.timer&&bgm.step>0,null,{timeout:8000})
    const tab=i=>page.locator('nav [data-page="'+i+'"]').tap()
    const toggle=page.locator('#lobbyMusic')
    const setting=()=>page.evaluate(()=>[prefs.lobbyMusic,JSON.parse(localStorage.seekControls2).lobbyMusic])
    await page.goto('https://localhost/')
    await page.evaluate(inspectButton)
    await page.setViewportSize({width:390,height:800})
    await page.evaluate(inspectButton)
    await silent('no autoplay before first gesture')
    await tab(1)
    await playing()
    const first=await page.evaluate(()=>bgm.timer)
    await tab(2)
    await page.evaluate(()=>pickCatalogMap('office2'))
    await tab(0)
    await page.evaluate(()=>{mp.phase='lobby';mp.roomCode='1234';mpLeaveRoom('')})
    assert.equal(await page.evaluate(()=>currentBase),'office2')
    assert.equal(await page.evaluate(()=>bgm.timer),first,'tabs, map preview or leaving room restarted music')
    console.log('PASS mobile layout, tap to start and uninterrupted lobby music')

    const gain=()=>page.evaluate(()=>bgm.gain.gain.value)
    const full=await gain()
    await page.evaluate(async()=>{
      const online=lobbyVoiceOnline
      lobbyVoiceOnline=()=>true
      try{await lobbyVoiceJoin()}finally{lobbyVoiceOnline=online}
    })
    await page.waitForFunction(v=>lobbyVoice?.stream&&bgm.gain.gain.value<v*.3,full,{timeout:5000})
    await page.evaluate(()=>lobbyVoiceLeave())
    await page.waitForFunction(v=>bgm.gain.gain.value>v*.95,full,{timeout:5000})
    assert.equal(await page.evaluate(()=>bgm.timer),first,'voice restarted playback')
    console.log('PASS voice lowers and restores music on the same track')

    await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await silent('blur')
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await playing()
    const volume=n=>page.evaluate(n=>{const slider=$('musicVolume');slider.value=n;slider.oninput()},n)
    await volume(0)
    await silent('music muted')
    await toggle.tap()
    assert(await page.locator('#lobbyMusicHint').isVisible())
    await silent('respect zero volume')
    assert(await page.evaluate(()=>soundOn&&prefs.lobbyMusic))
    await volume(45)
    await playing()
    assert.equal(await page.evaluate(()=>bgmVolume()),.45)
    await page.evaluate(()=>$('btnSound').click())
    await silent('master muted')
    await page.evaluate(()=>$('btnSound').click())
    await playing()

    await toggle.tap()
    await silent('lobby music disabled')
    assert.deepEqual(await setting(),[false,false])
    await page.evaluate(()=>startHide())
    assert(await page.evaluate(()=>bgm.timer&&bgm.map===currentBase&&bgm.hide===HIDE_SCORES[currentBase]))
    await page.evaluate(()=>goMenu())
    await silent('return to muted lobby')
    await page.reload()
    assert.deepEqual(await setting(),[false,false])
    await toggle.tap()
    assert.deepEqual(await setting(),[true,true])
    await playing()
    console.log('PASS focus, volume, master switch, independent lobby switch and persistence')

    await page.reload()
    await silent('no autoplay after reload')
    await toggle.tap()
    await playing()
    await page.reload()
    await page.keyboard.press('Enter')
    await playing()
    await page.evaluate(()=>startHide())
    assert(await page.evaluate(()=>bgm.timer&&bgm.map===currentBase&&bgm.hide===HIDE_SCORES[currentBase]))
    await page.evaluate(()=>goMenu())
    await playing()
    await page.evaluate(()=>{soloMapId='canyon';$('soloSize').value='2';startSoloBattle(false)})
    assert(await page.evaluate(()=>duel&&bgm.timer&&bgm.map==='canyon'&&!bgm.hide))
    await page.evaluate(()=>leaveSoloBattle())
    await playing()
    assert.deepEqual(errors,[])
    console.log('PASS keyboard start, hide and battle map scores, resume lobby after both games')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
