// node tests/guardian-audio.cjs — actual pack, Web Audio decoder and portrait HUD.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8').replace('window.HomeRun={',
  'window.battle={state:()=>level,resolveBoss};window.HomeRun={')

async function decodeBank(){
  await GameAssets.warmGuardians()
  if(!GameAssets.guardians)throw Error('Guardian pack failed to load or verify')
  const {audio,clips}=GameAssets.guardians
  soundOn=prefs.runVoice=true
  const ctx=ensureAudio()
  await ctx.resume()
  const effects=new Set(),speakers=new Set()
  let end=0
  for(const [id,[start,length]] of Object.entries(clips).sort((a,b)=>a[1][0]-b[1][0])){
    if(start!==end||!Number.isInteger(length)||length<=0||start+length>audio.size)throw Error('Invalid clip offsets '+id)
    end=start+length
    const bytes=await audio.slice(start,end).arrayBuffer()
    if(/^fx([1-9]|1\d|2[01])$/.test(id)){
      effects.add(String(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))))
    }else{
      const role=/^v([1-9]|1\d|20)_[0-6]$/.exec(id)
      if(!role||[1,16].includes(+role[1]))throw Error('Unexpected clip '+id)
      speakers.add(role[1])
    }
    try{
      const buffer=await ctx.decodeAudioData(bytes)
      if(buffer.duration<.05||buffer.duration>10||!buffer.getChannelData(0).some(x=>Math.abs(x)>.005))
        throw Error('empty or bad duration')
    }catch(e){throw Error(id+' '+e.message)}
  }
  if(end!==audio.size||effects.size!==21||speakers.size!==18)throw Error('Incomplete bank or duplicate effects')
  return Object.keys(clips).length
}

async function office(){
  const check=(ok,why)=>{if(!ok)throw Error(why)}
  const meter=$('runBonus'),line=$('bossLine')
  function fits(el){
    const box=el.getBoundingClientRect()
    return box.width>0&&box.height>0&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight
  }
  function caption(angry){
    check(fits(meter)&&fits(line)&&line.getBoundingClientRect().top>=meter.getBoundingClientRect().bottom,'caption layout')
    check(line.querySelector('b').textContent.includes(r.boss.name)&&line.querySelector('span').textContent.trim(),'missing dialogue')
    check(line.classList.contains('angry')===angry&&meter.classList.contains('bossRage')===angry,'rage state')
    if(angry)check(getComputedStyle(meter,'::before').content.includes('狂暴'),'missing rage label')
    return line.textContent
  }
  startTestCourse(2)
  const r=battle.state()
  check(line.hidden,'stale caption before encounter')
  const ctx=ensureAudio(),source=ctx.createBufferSource.bind(ctx),played=[]
  const decode=ctx.decodeAudioData.bind(ctx),introSize=GameAssets.guardians.clips.v2_0[1]
  let greeting
  ctx.decodeAudioData=async(bytes,...args)=>{
    const match=bytes.byteLength===introSize
    const buffer=await decode(bytes,...args)
    if(match)greeting=buffer
    return buffer
  }
  ctx.createBufferSource=()=>{
    const node=source(),start=node.start.bind(node)
    node.start=(...args)=>{played.push(node.buffer);return start(...args)}
    return node
  }
  // Skip the office errands only. Let the real adventure loop spawn the boss.
  r.mission.dispose()
  r.mission={...r.mission,done:true}
  r.journey.count=3
  HomeRun.tick(1/60)
  HomeRun.tick(1/60)
  const intro=caption(false)
  for(let i=0;i<200&&(!r.bossFX?.[21]||!played.includes(greeting));i++)await new Promise(done=>setTimeout(done,10))
  check(r.bossFX?.[2]&&r.bossFX[21],'missing signature or transition audio')
  check(greeting&&played.includes(greeting)&&intro.includes('誰准你打卡的'),'office male clip did not play')
  prefs.runVoice=false
  notifyRunVoice()
  battle.resolveBoss(r.boss.max/2)
  HomeRun.tick(1/60)
  check(!HomeRunNarration.busy&&played.includes(r.bossFX[21]),'voice mute suppressed FX or left speech active')
  check(caption(true)!==intro,'muted rage caption did not replace intro')
  // Leave the protected spawn. Pick a normal patrol point on the office floor.
  const floor=r.patrols.find(([x,y,z])=>y<.05&&!r.inSpawn(x,y,z,2.1))
  check(floor,'missing floor')
  playerPos.set(...floor)
  G.grounded=true;G.vy=0;G.climb=false;r.immunity=0;r.heroIndex=3
  for(const f of r.foes)f.obj.visible=false
  for(const a of r.pickups)a.obj.visible=false
  for(let step=0;step<600&&!played.includes(r.bossFX[2]);step++)HomeRun.tick(1/60)
  check(played.includes(r.bossFX[2]),'missing effect on attack launch')
  check(played.filter(x=>x===r.bossFX[21]).length===1,'repeated rage sound')
  HomeRun.exit(false)
  check(line.hidden&&!meter.classList.contains('bossRage'),'stale dialogue on exit')
}

async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',
    args:['--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>{
      const url=new URL(r.request().url()),file=url.pathname.split('/').pop()
      if(!url.href.startsWith(base))return r.abort()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
      if(file==='guardians.pack')return r.fulfill({path:path.join(root,'assets',file)})
      const src=path.join(root,file)
      if(/\.(js|css)$/.test(file)&&fs.existsSync(src))return r.fulfill({path:src})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','魔王測試')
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
    await p.goto(base+'index.html?openExternalBrowser=1')
    await p.waitForFunction(()=>window.gameReady&&window.GameAssets?.warmGuardians)
    for(const file of ['home-run-art','run-cast','run-events','run-missions','home-run'])
      await p.addScriptTag({url:base+file+'.js'})
    console.log('PASS',await p.evaluate(decodeBank),'clips, 21 distinct effects, 18 voiced roles')
    await p.evaluate(office)
    assert.deepEqual(errors,[])
    console.log('PASS 320×510 office encounter, muted rage caption, HP meter and exit')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
