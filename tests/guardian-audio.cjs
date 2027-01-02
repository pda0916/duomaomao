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
  const effects=new Set(),speakers=new Set(),ids=new Map()
  let end=0
  for(const [id,[start,length]] of Object.entries(clips).sort((a,b)=>a[1][0]-b[1][0])){
    if(start!==end||!Number.isInteger(length)||length<=0||start+length>audio.size)throw Error('Invalid clip offsets '+id)
    end=start+length
    ids.set(start,id)
    const bytes=await audio.slice(start,end).arrayBuffer()
    if(/^fx([1-9]|1\d|2[01])$/.test(id)){
      effects.add(String(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))))
    }else{
      const role=/^v([1-9]|1\d|20)_[0-6]$/.exec(id)
      if(!role)throw Error('Unexpected clip '+id)
      speakers.add(role[1])
    }
    try{
      const buffer=await ctx.decodeAudioData(bytes)
      if(buffer.duration<.05||buffer.duration>10||!buffer.getChannelData(0).some(x=>Math.abs(x)>.005))
        throw Error('empty or bad duration')
    }catch(e){throw Error(id+' '+e.message)}
  }
  if(end!==audio.size||effects.size!==21||speakers.size!==20)throw Error('Incomplete bank or duplicate effects')
  for(const n of [1,16])for(let i=0;i<7;i++){
    if(!clips['v'+n+'_'+i])throw Error('Missing dialogue for stage '+n+' line '+i)
  }
  // Follow each actual slice all the way to source.start(). Different MP3s
  // frequently have exactly the same length, so identify clips by offset.
  const tagged=new WeakMap(),played=battle.played=[]
  const slice=audio.slice.bind(audio),decode=ctx.decodeAudioData.bind(ctx),source=ctx.createBufferSource.bind(ctx)
  audio.slice=(start,...args)=>{
    const part=slice(start,...args),read=part.arrayBuffer.bind(part)
    part.arrayBuffer=async()=>{
      const bytes=await read()
      tagged.set(bytes,ids.get(start))
      return bytes
    }
    return part
  }
  ctx.decodeAudioData=async(bytes,...args)=>{
    const buffer=await decode(bytes,...args)
    if(tagged.has(bytes))tagged.set(buffer,tagged.get(bytes))
    return buffer
  }
  ctx.createBufferSource=()=>{
    const node=source(),start=node.start.bind(node)
    node.start=(...args)=>{
      start(...args)
      if(tagged.has(node.buffer))played.push(tagged.get(node.buffer))
    }
    return node
  }
  return Object.keys(clips).length
}

async function encounter(n){
  const check=(ok,why)=>{if(!ok)throw Error('Stage '+n+': '+why)}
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
  const {played}=battle,prefix='v'+n+'_'
  played.length=0
  prefs.runVoice=true
  notifyRunVoice()
  startTestCourse(n)
  const r=battle.state()
  check(r?.number===n,'stage did not start')
  check(line.hidden,'stale caption before encounter')
  async function waitForClip(i){
    const id=prefix+i
    for(let k=0;k<200&&(!r.bossFX?.[21]||!played.includes(id));k++)await new Promise(done=>setTimeout(done,10))
    check(played.includes(id),'missing '+id+' in '+played)
  }
  // Skip mission errands only. Let the real adventure loop spawn the boss.
  r.mission.dispose()
  r.mission={...r.mission,done:true}
  r.journey.count=3
  HomeRun.tick(1/60)
  HomeRun.tick(1/60)
  const intro=caption(false)
  await waitForClip(0)
  check(r.bossFX?.[n]&&r.bossFX[21],'missing signature or transition audio')
  if(n===2){
    check(intro.includes('誰准你打卡的'),'office intro caption')
    prefs.runVoice=false
    notifyRunVoice()
  }
  battle.resolveBoss(r.boss.max/2)
  HomeRun.tick(1/60)
  if(n===2)check(!HomeRunNarration.busy&&!played.includes(prefix+4)&&played.includes('fx21'),'voice mute suppressed FX or left speech active')
  else await waitForClip(4)
  check(caption(true)!==intro,'rage caption did not replace intro')
  // As in roam-boss.cjs choose a clear attack lane. Random patrol points
  // can be in other rooms, so waiting there may never exercise the sound.
  const spawn=playerPos.clone()
  function lane(){
    for(let x=-ROOM.x+1;x<ROOM.x-1;x+=.5)for(let z=-ROOM.z+3;z<ROOM.z-1;z+=.5){
      if(r.doors?.some(([a,,c])=>Math.hypot(a-x,c-z)<1))continue
      if(MESH_COLLIDERS.some(o=>o.maxY>.05&&o.minY<2.1&&o.minX<x+.54&&o.maxX>x-.54&&
        o.minZ<z+.95&&o.maxZ>z-2.55))continue
      if([-.5,0,1,2].every(d=>!r.inSpawn(x,0,z-d,2.1)&&Math.abs(supportHeight(x,z-d,.12,true))<.05))return [x,z]
    }
    throw Error('No clear floor on stage '+n)
  }
  const [x,z]=lane()
  playerPos.set(x,0,z)
  r.boss.obj.position.set(x,0,z-2)
  G.grounded=true;G.vy=0;G.climb=false;r.immunity=0;r.heroIndex=3
  for(const f of r.foes)f.obj.visible=false
  for(const a of r.pickups)a.obj.visible=false
  for(let step=0;step<600&&!played.includes('fx'+n);step++)HomeRun.tick(1/60)
  check(played.includes('fx'+n),'missing effect on attack launch')
  check(played.filter(x=>x==='fx21').length===1,'missing or repeated rage sound')
  if(n!==2){
    // Stay clear of the newly opened exit and wait for the reward prompt.
    playerPos.copy(spawn)
    battle.resolveBoss(0)
    check(!r.boss.active&&r.tip>0&&line.hidden,'defeat interrupted the reward prompt')
    for(let step=0;step<360&&line.hidden;step++){
      HomeRun.tick(1/60)
      check(!(r.tip>0&&!line.hidden),'dialogue covered the reward prompt')
    }
    check(!line.hidden&&line.textContent.includes(r.boss.name)&&!line.classList.contains('angry'),'missing defeat caption')
    await waitForClip(6)
  }
  check(played.every(id=>id.startsWith(prefix)||id==='fx21'||id==='fx'+n),'unexpected stage clip '+played)
  goMenu()
  check(line.hidden&&!meter.classList.contains('bossRage')&&!HomeRunNarration.busy,'stale dialogue on exit')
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
    console.log('PASS',await p.evaluate(decodeBank),'clips, 21 distinct effects, 20 voiced roles')
    for(const n of [1,2,16])await p.evaluate(encounter,n)
    assert.deepEqual(errors,[])
    console.log('PASS 320×510 stages 1, 2, 16, intro, rage and defeat speech, voice mute, attack FX, HP meter and exit')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
