// node tests/home-run-resume.cjs — formal solo progress in a phone-sized Edge tab.
// Keep the normal campaign, map builder, collisions and persistence. Skip only
// WebGL drawing and control the frame clock, as in home-run-route.cjs.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')

function install(){
  if(!localStorage.getItem('hideSeekName'))localStorage.setItem('hideSeekName','續玩測試')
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
  window.advance=(frames=1)=>{
    for(let i=0;i<frames&&!runState().junction;i++){
      HomeRun.beforeMove(1/60);updatePlayer(1/60);updateTimers(1/60)
      if(frameErrorShown||runState().loss)throw Error('Gameplay failed at '+playerPos.toArray())
    }
  }
  window.land=(x,y,z)=>{
    const r=runState()
    playerPos.set(x,y,z);player.group.position.copy(playerPos)
    G.grounded=true;G.climb=G.airJump=false
    G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
    r.prevY=r.floor=y;r.airTime=0
    advance()
  }
  window.snapshot=()=>{
    const r=runState(),{x,y,z}=playerPos
    if(!r.branch||r.junction||!G.grounded||G.climb||Math.abs(supportHeight(x,z,y+.05,true)-y)>.04)
      throw Error('Not on a supported solo surface '+[x,y,z])
    const eaten=r.items.flatMap((s,i)=>s.taken?[i]:[])
    if(r.items.some(s=>!!s.taken===s.obj.visible)||r.stars!==eaten.length||
       r.starBatches.some(b=>b.count!==120-eaten.length)||$('starCount').textContent!==r.stars+' / 120')
      throw Error('Star slots disagree with HUD or instanced drawing')
    return {seed:r.seed,spots:r.spots,eaten,lives:r.lives,point:[x,y,z],
      relics:r.journey.keys.map(k=>!k.obj.visible),keys:r.journey.count}
  }
  window.leave=()=>{HomeRun.exit(false);stopMapBgm();G.phase=G.mode='menu'}
  window.clearHome=(reload=false)=>{
    const r=runState(),s=r.journey
    for(const [i,k] of s.keys.entries()){
      if(!k.obj.visible)continue
      land(k.x,k.y,k.z);advance(10)
      if(k.obj.visible)throw Error('Missed key '+i)
    }
    if(s.count!==3||r.junction||!r.boss.active||s.gates.length)throw Error('Before gate')
    const spot=r.bossGateAt()
    HomeRun.resolveBoss(0)
    const saved=runSoloData.trail(1)
    if(!saved?.boss||s.gates.length!==1||!saved.gate?.every((v,i)=>spot[i]===v))throw Error('Missing death location')
    if(reload){
      const lives=r.lives
      leave()
      HomeRun.start(1)
      const restored=runState()
      if(restored.lives!==lives||restored.boss.hp||restored.journey.count!==3||
         !restored.journey.gates[0]?.every((v,i)=>spot[i]===v))throw Error('Restoring changed gate, keys or rewards')
    }
    land(...spot);advance(50)
    if(!runState().junction||!G.won||!runSoloData.read(1).won)throw Error('Physical gate did not finish')
    return runSoloData.read(1).roam120Best
  }
}

function collectPartial(){
  const r=runState(),sofa=r.journey.keys[1]
  if(r.stars||r.journey.count)throw Error('Expected a fresh stage')
  // Visit nonconsecutive trail markers, including both ends of the bitset.
  for(const i of [119,31,89,64,47,77,24,50,99,69,84,23,37,41,113,105,93,39,30,52,109]){
    const [,x,y,z]=r.spots[i]
    land(x,y,z)
    if(!r.items[i].taken)throw Error('No star pickup at '+i)
    if(r.stars>=20)break
  }
  land(sofa.x,sofa.y,sofa.z)
  // Walk away from spawn, release the controls and stand still long enough
  // for a periodic checkpoint. No star or key is inside this starting area.
  land(...r.checkpoint)
  camYaw=camYawSm=0
  keys.w=true;advance(17);keys.w=false;advance(100)
  if(Math.hypot(playerPos.x-r.checkpoint[0],playerPos.z-r.checkpoint[2])<.4)
    throw Error('No movement away from spawn')
  const before=snapshot()
  if(before.lives!==3+Math.floor(r.stars/20)+r.lifeRewards)throw Error('Incorrect initial life bonus')
  leave()
  return before
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:320,height:510}})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(45000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
      if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
      if(['xiaobai-home.js','xiaobai-home.css','xiaobai-menu.webp'].includes(file))
        return r.fulfill({path:path.join(root,file.endsWith('.webp')?'assets':'',file)})
      return r.abort()
    })
    await p.addInitScript(install)
    async function enter(resume=false){
      await p.goto(base+'index.html')
      await p.waitForSelector('#xbPlay')
      assert.equal(await p.innerText('#xbPlay b'),resume?'繼續冒險':'開始冒險')
      await p.evaluate(()=>runHeroes.select(3))
      await p.tap('#xbPlay')
      await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
    }
    await enter()
    const before=await p.evaluate(collectPartial)
    assert(before.eaten.includes(119)&&before.eaten.includes(31)&&before.eaten.length>=20)
    assert.equal(before.keys,1)
    assert.deepEqual(before.relics,[false,true,false])
    assert(before.lives>=4)
    await enter(true)
    const after=await p.evaluate(()=>snapshot())
    assert.deepEqual(after.eaten,before.eaten)
    assert.deepEqual(after.spots,before.spots)
    assert.equal(after.seed,before.seed)
    assert.deepEqual(after.relics,before.relics)
    assert.equal(after.keys,before.keys)
    assert(Math.hypot(...after.point.map((x,i)=>x-before.point[i]))<.05,'Resume point '+before.point+' -> '+after.point)
    assert.equal(after.lives,before.lives,'Life count changed on reload')
    const full=await p.evaluate(()=>{
      const r=runState(),lives=r.lives
      for(let i=0;i<r.items.length;i++)if(r.items[i].taken)HomeRun.resolvePickup('star',i,true)
      if(r.lives!==lives)throw Error('Life awarded twice')
      // Bulk collection uses the normal pickup handler. No direct writes to
      // the count, item flags, inventory, progress record or victory state.
      for(let i=0;i<r.items.length;i++)HomeRun.resolvePickup('star',i,true)
      advance(180)
      const snap=snapshot(),time=clearHome(true)
      leave()
      return {time,seed:snap.seed,stars:snap.eaten.length}
    })
    assert.equal(full.stars,120)
    assert(full.time>0,'Missing full trail time')
    const replay=await p.evaluate(()=>{
      HomeRun.selectCourse(1)
      const r=runState(),state=snapshot(),trail=runSoloData.trail(1)
      if(!r.freePick||r.journey.gates.some(([x,y,z])=>Math.abs(y-playerPos.y)<.09&&Math.hypot(x-playerPos.x,z-playerPos.z)<.4))
        throw Error('Replay inside gate')
      advance(55)
      if(r.junction||r.journey.count)throw Error('Replay auto-cleared or key duplicated')
      const time=clearHome()
      leave()
      return {state,time,point:trail?.pos}
    })
    assert.equal(replay.state.seed,full.seed)
    assert.equal(replay.state.eaten.length,120)
    assert.equal(replay.state.keys,0)
    assert.deepEqual(replay.state.relics,[false,false,false])
    assert.equal(replay.time,full.time,'Re-clearing a saved full trail replaced the fastest time')
    assert(replay.point&&Math.hypot(...replay.state.point.map((x,i)=>x-replay.point[i]))<.05)
    const original=await p.evaluate(()=>runSoloData.trail(1))
    assert(original?.done)
    await p.evaluate(()=>{
      HomeRun.start(1,null,currentBase,null,'star')
      if(!runState().preview||runState().stars)throw Error('Preview inherited campaign')
      HomeRun.resolvePickup('star',6,true)
      leave()
    })
    assert.deepEqual(await p.evaluate(()=>runSoloData.trail(1)),original)
    await p.evaluate(()=>localStorage.setItem('hideSeekName','舊版測試'))
    await enter()
    const legacy=await p.evaluate(()=>{
      if(runState().stars||runSoloData.read(1).won)throw Error('Cross-nickname progress leak')
      leave()
      runSoloData.save({won:true,stars:37},1)
      HomeRun.selectCourse(1)
      return snapshot()
    })
    assert.equal(legacy.eaten.length,37)
    assert.equal(legacy.keys,0)
    await p.evaluate(()=>{
      leave()
      // Use an independent, fully open route graph for direct course picks.
      // The route suite covers reaching those same destinations by jumping.
      for(let n=1;n<=20;n++)runSoloData.save({won:true,stars:0,homeRoutes:3},n,false)
      for(let n=2;n<=20;n++){
        HomeRun.selectCourse(n)
        const r=runState()
        if(r.number!==n||r.stars||!r.branch)throw Error('Fresh course '+n)
        for(const i of [0,7,18,57,99,119])HomeRun.resolvePickup('star',i,true)
        HomeRun.resolvePickup('ammo',1,true)
        const layout=JSON.stringify(r.spots),seed=r.seed,wings=r.wingsUntil
        // Simulate a phone suspending while airborne just after a pickup.
        G.grounded=false
        playerPos.y+=2
        window.dispatchEvent(new Event('pagehide'))
        const saved=runSoloData.trail(n)
        if(runSoloData.starCount(saved)!==6||saved.pos!==null)throw Error('Airborne save '+n)
        leave()
        HomeRun.selectCourse(n)
        const back=runState()
        if(back.number!==n||back.seed!==seed||layout!==JSON.stringify(back.spots)||
           back.stars!==6||back.items.filter(s=>s.taken).length!==6||back.starBatches.some(b=>b.count!==114)||
           back.items[7].obj.visible||back.items[119].obj.visible||!back.items[118].obj.visible||
           !back.pickups[1].taken||back.pickups[1].obj.visible||!(wings>0)||back.wingsUntil!==wings||
           playerPos.distanceTo(new THREE.Vector3(...back.checkpoint))>.001)
          throw Error('Wrong star, supply or unsafe spawn on course '+n)
        leave()
      }
    })
    assert.deepEqual(errors,[])
    console.log('PASS Home trail reload, exact star and key IDs, stable placement, safe position, replay timing, preview, nickname and legacy records')
    console.log('PASS 2–20 identical star layouts, missing stars only, local supplies, pagehide and airborne fallback')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
