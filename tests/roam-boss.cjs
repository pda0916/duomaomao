// node tests/roam-boss.cjs — solo guardian attacks on the actual campaign stages.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const script=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('return {setup,dress,tick,damage};','return {setup,dress,tick,damage,startShow,showTick,open,exposed};')
  .replace('window.HomeRun={start','window.runState=()=>level;window.enemyTest=RoamGhosts;window.HomeRun={resolveBoss,resolvePickup,start')

// Exercise the actual encounter clock. Keep the player and guardian 2 m
// apart between moves, but never reposition the boss during an attack.
function rotation([n,fps,x,z]){
  goMenu()
  startTestCourse(n)
  const r=runState(),b=r.boss,dt=1/fps
  const check=(ok,msg)=>{if(!ok)throw Error(runCode(n)+' @'+fps+' FPS: '+msg)}
  check(b.hp===b.max&&!b.enraged&&!$('runBonus').classList.contains('bossRage'),'rage carried into replay')
  const stand=()=>playerPos.set(x,0,z),reset=()=>b.obj.position.set(x,0,z-2)
  for(const f of r.foes)f.obj.visible=false
  stand();r.heroIndex=3;r.immunity=0;r.reduced=false
  completeMission(r)
  const lives=r.lives,seen=new Set()
  const tick=()=>{r.time+=dt;enemyTest.tick(r,dt)}
  let signature=false,frozen=false,air=0,travel=0,turned=false,art=null,reprise=false
  let firstDelay,firstDuration,firstRadius
  for(let i=0;i<fps*45;i++){
    if(!b.skill?.group.visible&&!b.show?.group.visible)reset()
    tick()
    const s=b.show
    if(b.skill?.group.visible){
      check(!s?.group.visible,'overlapping attack animations')
      const a=b.skill,fx=a.art.group
      check(fx.parent===a.group&&fx.visible&&fx.name&&fx.children.length,'missing themed attack')
      if(!art){
        art=fx;firstDelay=a.delay;firstDuration=a.duration;firstRadius=a.parts[0].mesh.scale.x
      }
      check(fx===art,'attack assets recreated')
      if(a.alt&&!a.fired&&!reprise){
        const hint=$('runBonus').dataset.cast
        check(seen.size===1&&hint&&!hint.includes(b.spec.move),'missing alternate telegraph')
        check(a.delay>firstDelay,'shortened reaction time')
        check(a.parts.some(part=>part.delay>0)||a.duration!==firstDuration||
          a.parts[0].mesh.scale.x!==firstRadius,'unchanged pattern')
        const target=playerPos.clone()
        const clock=r.time-r.ghostFreeze
        r.freezeStart=r.time;r.freezeUntil=r.time+.2
        for(let f=0;f<fps*.15;f++)tick()
        check(!a.fired&&Math.abs(r.time-r.ghostFreeze-clock)<1e-5&&target.equals(playerPos),'reprise freeze')
        reprise=true
      }
      if(a.volley){
        const [batch,cues]=fx.children
        check(batch.count===a.parts.filter(part=>part.mesh.visible).length,'invisible projectile')
        check(cues.count===a.parts.filter(part=>part.mesh.visible&&part.reach>1.05&&
          r.time-r.ghostFreeze-a.launch<part.delay).length,'wrong firing direction count')
        for(const part of a.parts)if(part.mesh.visible){
          const age=r.time-r.ghostFreeze-a.launch-part.delay
          const distance=a.origin.distanceTo(part.mesh.position)
          check(distance<part.reach&&distance<=.56+Math.max(0,age)*a.speed+1e-6,'shot outran its release')
        }
      }else if(b.spec.kind==='strike'){
        for(const part of a.parts)if(part.valid){
          const age=r.time-r.ghostFreeze-a.launch-part.delay
          check(part.mesh.visible===(age<.32),'stale or missing impact marker')
          if(part.mesh.visible)check(part.landed===(age>=0),'impact outside of marked time')
        }
      }
      if(i%10===0){
        fx.updateMatrixWorld(true)
        fx.traverseVisible(m=>{
          check(m.matrixWorld.elements.every(Number.isFinite),'invalid attack transform')
          if(m.isInstancedMesh)check(m.instanceMatrix.array.every(Number.isFinite),'invalid projectile')
        })
      }
      signature=true
    }
    if(!s?.group.visible){
      if(seen.size===3)break
      continue
    }
    check(signature,'extra move before signature')
    check(!r.inSpawn(b.obj.position.x,b.obj.position.y,b.obj.position.z),'entered spawn during attack')
    check(s.group.children.length&&s.group.parent,'detached attack effect')
    if(s.phase!=='recover'){
      const mesh=s.group.children[0],geometry=mesh.geometry
      check(mesh.visible&&geometry.drawRange.count>0&&geometry.drawRange.count<=geometry.index.count,'invalid geometry '+s.kind)
    }
    if(s.phase==='warn'){
      check($('runBonus').dataset.cast,'missing warning for '+s.kind)
      if(!frozen){
        const p=b.obj.position.clone(),time=r.time-r.ghostFreeze
        r.freezeStart=r.time;r.freezeUntil=r.time+.25
        for(let f=0;f<fps*.2;f++)tick()
        check(s.phase==='warn'&&p.equals(b.obj.position)&&Math.abs(r.time-r.ghostFreeze-time)<1e-5,'freeze drift')
        frozen=true
      }
    }else if(s.phase==='active'){
      seen.add(s.kind)
      if(s.kind==='leap')air=Math.max(air,b.obj.position.y-s.origin.y)
      if(s.kind==='roll'){
        travel=Math.max(travel,b.obj.position.distanceTo(s.origin))
        if(Math.abs(Math.sin(b.obj.rotation.x))>.5&&s.offset.position.length()>.2)turned=true
      }
    }
  }
  check(reprise&&frozen&&['leap','roll','pulse'].every(m=>seen.has(m)),'rotation '+[...seen])
  check(air>.2&&travel>1&&turned,'missing jump or roll '+[air,travel,turned])
  check(!b.show.offset.position.length()&&!b.obj.rotation.x&&b.obj.scale.y===b.show.scale,'pose not reset')
  check(!r.loss&&r.lives===lives&&!b.show.group.visible,'invincible hero damaged or stuck cast')
  // Approach an exposed target and then break line of sight with cover.
  // The launch is locked, the ring can still travel, but no damage passes.
  r.heroIndex=0
  stand();reset()
  const wall={minX:x-1,maxX:x+1,minY:0,maxY:2,minZ:z-1.1,maxZ:z-.9}
  check(enemyTest.startShow(r,b,playerPos,r.time-r.ghostFreeze,'pulse'),'no ground wave')
  MESH_COLLIDERS.push(wall)
  try{
    for(let i=0;i<fps*6&&b.show.group.visible;i++)tick()
    check(!r.loss&&!b.show.group.visible&&r.lives===lives,'wave hit through cover')
    for(const move of ['roll','leap','pulse'])
      check(!enemyTest.startShow(r,b,playerPos,r.time-r.ghostFreeze,move),'targeted through cover '+move)
  }finally{MESH_COLLIDERS.pop()}
  // Repeat one of the three moves against an ordinary hero, varying the
  // choice by stage. A jump and a shield must both prevent a hit.
  const kind=['leap','roll','pulse'][(n-1)%3]
  for(const how of ['jump','shield','hit']){
    stand();reset()
    r.immunity=how==='shield'?5:0
    const start=r.time-r.ghostFreeze
    check(enemyTest.startShow(r,b,playerPos,start,kind),'failed to start '+kind)
    const s=b.show
    if(how==='jump')playerPos.y=1.32
    for(let i=0;s.group.visible&&!r.loss&&i<fps*6;i++){
      r.time+=dt
      const t=r.time-r.ghostFreeze
      enemyTest.showTick(r,b,t)
      if(t<s.launch)check(!r.loss,'warning damaged the player')
    }
    if(how==='hit')check(r.loss?.hit&&r.lives===lives-1,kind+' missed player')
    else check(!r.loss&&!s.group.visible&&r.lives===lives,kind+' '+how+' failed')
    if(kind==='leap'&&how==='jump'){
      stand()
      for(let i=0;i<fps*.25;i++)tick()
      check(!r.loss&&r.lives===lives,'a cleared jump caused a late contact hit')
      check(b.obj.position.distanceTo(playerPos)>.15,'did not back out of a close landing')
    }
  }
  HomeRun.resolveBoss(0)
  check(!b.show.group.visible&&!b.obj.visible&&!b.marker.visible&&!$('runBonus').dataset.cast,'stale attack on defeat')
  return art.name
}

// Cross half health after launch. The first cast was already telegraphed
// and must finish exactly as warned before any new hazards appear.
function rage([n,x,z]){
  goMenu()
  startTestCourse(n)
  const r=runState(),b=r.boss,ui=$('runBonus'),kind=b.spec.kind,dt=1/60
  const check=(ok,msg)=>{if(!ok)throw Error(runCode(n)+' rage '+kind+': '+msg)}
  const tick=()=>{r.time+=dt;enemyTest.tick(r,dt)}
  for(const f of r.foes)f.obj.visible=false
  playerPos.set(x,0,z)
  r.heroIndex=3;r.immunity=0
  completeMission(r)
  const lives=r.lives,half=b.max/2
  const nextCast=()=>{
    for(let i=0;i<240&&!b.skill?.group.visible;i++){
      if(b.active)b.obj.position.set(x,0,z-2)
      tick()
      check(!b.show?.group.visible,'unexpected physical attack before signature')
    }
    const a=b.skill
    check(a?.group.visible&&!a.fired&&ui.dataset.cast,'missing telegraph')
    return a
  }
  const opening=nextCast(),count=opening.parts.length,launch=opening.launch,end=launch+opening.duration
  HomeRun.resolveBoss(half+1)
  check(b.hp===half+1&&!b.enraged&&!ui.classList.contains('bossRage'),'early transition')
  for(let i=0;i<120&&r.time<launch+.05;i++)tick()
  check(opening.fired&&opening.group.visible,'expected a live first strike')
  HomeRun.resolveBoss(half)
  check(b.hp===half&&b.enraged&&ui.classList.contains('bossRage')&&
    b.marker.material.color.getHex()===0xff5038,'missed transition at half')
  check(b.skill===opening&&opening.group.visible,'interrupted an attack')
  for(let i=0;i<300&&opening.group.visible;i++){
    check(!opening.rage&&opening.parts.length===count&&opening.launch===launch&&
      opening.launch+opening.duration===end,'previous cast changed')
    tick()
  }
  check(!opening.group.visible&&Math.abs(r.time-end)<dt+.001,'first cast cut short')
  const s=nextCast(),turn=b.turn
  check(s.rage&&s.delay>=.6,'missing rage attack or warning too short')
  HomeRun.resolveBoss(half-1)
  check(b.enraged&&b.turn===turn&&b.skill===s&&ui.classList.contains('bossRage'),'retriggered on next hit')
  if(kind==='wave')check(!s.echo.visible,'wave echo arrived too early')
  else if(kind==='rush')check(s.echo.visible,'missing charge impact warning')
  else check(s.parts.length===count+(kind==='orbit'?4:2),'missing extra hazards')
  const before=r.time-r.ghostFreeze
  r.freezeStart=r.time;r.freezeUntil=r.time+.25
  for(let i=0;i<12;i++)tick()
  check(!s.fired&&Math.abs(r.time-r.ghostFreeze-before)<1e-5,'rage ignored freeze')
  let echo=false,active=false
  for(let i=0;i<360&&s.group.visible;i++){
    tick()
    if(!s.fired)continue
    active=true
    if(s.echo?.visible&&r.time-r.ghostFreeze>s.launch+s.echoStart){
      check(s.echo.scale.x>.45&&s.echo.scale.x<=s.echoRadius+.001,'invalid echo radius')
      if(s.echo.scale.x<s.echoRadius-.05)echo=true
    }
    check(!r.inSpawn(b.obj.position.x,b.obj.position.y,b.obj.position.z),'entered spawn')
    if(s.volley)check(s.art.group.children[0].count===s.parts.filter(p=>p.mesh.visible).length,'hidden missiles')
  }
  check(active&&!s.group.visible,'rage attack did not finish')
  if(kind==='wave'||kind==='rush')check(echo,'missing secondary ring')
  check(!r.loss&&r.lives===lives,'invincible player hit')
  // Repeat a signature in isolation. Defeat it while a hazard is live so
  // the cleanup check cannot pass just because its animation has expired.
  b.turn=0
  const final=nextCast()
  check(final.rage,'lost rage on repeat')
  if(kind==='wave'){
    // Odd stages clear the initial rim, then land in the path of the echo.
    // Even stages take the first hit. Remove the death animation's immunity
    // to verify that the same attack cannot take another life on its echo.
    r.heroIndex=0
    if(n%2)playerPos.y=1.32
    for(let i=0;i<300&&final.group.visible;i++){
      tick()
      if(final.parts[0].mesh.scale.x>2.6)playerPos.y=0
      if(n%2){
        if(!r.loss)continue
        check(final.echo.visible&&Math.abs(final.echo.scale.x-2)<.29,'hit outside echo')
        break
      }
      if(r.loss)r.loss=null
      if(final.echo.visible&&final.echo.scale.x>2.6)break
    }
    check(final.hit&&r.lives===lives-1&&final.echo.visible,'expected one hit across both waves')
  }
  for(let i=0;i<120&&!final.fired;i++)tick()
  check(final.fired&&final.group.visible,'no live attack before defeat')
  HomeRun.resolveBoss(0)
  check(!b.hp&&!b.enraged&&!ui.classList.contains('bossRage')&&!ui.dataset.cast&&
    !b.marker.visible&&!b.obj.visible&&!final.group.visible&&r.journey.gates.length===1,'cleanup')
}

// Leave the player still and the real colliders intact. Do not reposition the
// guardian after setup. A warning alone is insufficient, the shot must land.
function terrain({n,start,target,perch}){
  goMenu()
  startTestCourse(n)
  const r=runState(),b=r.boss,p=b.obj.position
  function check(ok,msg){if(!ok)throw Error(runCode(n)+' terrain '+target+': '+msg)}
  for(const f of r.foes)f.obj.visible=false
  completeMission(r)
  r.heroIndex=0;r.immunity=0
  playerPos.set(...target)
  p.set(...start)
  b.active=b.awake=b.obj.visible=b.marker.visible=true
  b.castAt=b.safeUntil=0
  HomeRun.resolveBoss(b.max-2)
  const lives=r.lives
  check(enemyTest.open(...start,.39,1.5),'invalid initial position')
  check(Math.abs(supportHeight(target[0],target[2],target[1]+.05,true)-target[1])<.01,'missing landing')
  check(!enemyTest.exposed(p,playerPos,true,.48),'initial shot not blocked')
  if(perch)check(enemyTest.exposed(p,playerPos,true),'expected eye line above the book')
  let arrivals=0,flank=0,warned=false
  for(let i=0;i<60*8&&!r.loss;i++){
    const prev=p.clone()
    r.time+=1/60;enemyTest.tick(r,1/60)
    check(!r.inSpawn(p.x,p.y,p.z)&&enemyTest.open(p.x,p.y,p.z,.39,1.5),'entered cover or spawn')
    check(b.hp===b.max-2-arrivals&&b.active&&b.obj.visible,'health or visibility changed during pursuit')
    if(prev.distanceTo(p)>.04){
      arrivals++
      check(n===20&&Math.abs(p.y-playerPos.y)<.01,'unexpected reposition')
      check(p.distanceTo(playerPos)>=1.59&&b.marker.visible&&b.safeUntil>r.time+1,'unsafe arrival')
      HomeRun.resolveBoss(b.hp-1)
      check(b.hp===b.max-3,'arrival granted immunity')
    }
    flank=Math.max(flank,Math.abs(p.x-start[0]))
    if(b.skill?.group.visible&&!b.skill.fired){
      check(enemyTest.exposed(p,playerPos,true,.48),'wound up into solid cover')
      warned=true
    }
  }
  check(n===20?arrivals===1:!arrivals&&(perch||flank>1),'did not navigate the obstruction')
  check(warned&&r.loss?.hit&&r.lives===lives-1,'stationary player was never hit')
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce'})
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
    for(const test of [
      {n:10,start:[-2.34,0,12.95],target:[-2.34,0,15.9]},
      {n:10,start:[-2.34,0,12.95],target:[-2.34,.93,13.8],perch:true},
      {n:20,start:[-3.7,0,-1.67],target:[-5.31,1.9,-1.67]},
    ]){
      await page.evaluate(terrain,test)
      console.log('PASS',test.n,test.target,'60 FPS pursuit around cover and across floors')
    }
    assert.deepEqual(errors,[])
    if(process.argv.includes('--terrain'))return
    await page.evaluate(()=>{goMenu();HomeRun.start(1)})
    const kinds=new Set(),themes=new Set()
    for(let n=1;n<=20;n++){
      const result=await page.evaluate(n=>{
        if(n>1){goMenu();startTestCourse(n)}
        const r=runState(),b=r.boss,ui=$('runBonus')
        function check(ok,message){if(!ok)throw Error(runCode(n)+' '+message)}
        function frames(count=1){
          for(let i=0;i<count;i++){lastT=performance.now()-1000/60;animate()}
          if(frameErrorShown)throw Error($('err').textContent)
        }
        check(r.number===n&&currentBase===runSoloData.courses[n][0]&&b,'missing stage or guardian')
        const {kind,move,power}=b.spec
        if(n>=10){
          const [name,,id]=window.runBosses[n]
          const display=r.world.home.getObjectByProperty('uuid',b.obj.uuid)
          check(b.name===name&&b.obj.userData.runFigure===id&&!display,'wrong figure or reused display object')
          check(b.hasStep&&b.glow.length>0&&b.obj.children.some(m=>m.userData.bossJoint&&!m.userData.bossJoint.step),'missing pose rig')
          const size=new THREE.Box3().setFromObject(b.obj,true).getSize(new THREE.Vector3())
          check(size.y>1.5&&size.y<1.95&&size.x>.3&&size.z>.18,'invalid figurine dimensions '+size.toArray())
        }
        // Isolate the encounter. Find a clear patch of real floor large enough
        // for the avatar, the water shot and a charging guardian.
        function lane(){
          for(const height of [3.2,2.4,2.1])for(let x=-ROOM.x+1;x<ROOM.x-1;x+=.5)for(let z=-ROOM.z+3;z<ROOM.z-1;z+=.5){
            if(r.doors?.some(([a,,c])=>Math.hypot(a-x,c-z)<1))continue
            if(MESH_COLLIDERS.some(o=>o.maxY>.05&&o.minY<height&&o.minX<x+.54&&o.maxX>x-.54&&
              o.minZ<z+.95&&o.maxZ>z-2.55))continue
            if([-.5,0,1,2].every(d=>!r.inSpawn(x,0,z-d,2.1)&&Math.abs(supportHeight(x,z-d,.12,true))<.05))return [x,z]
          }
          throw Error('no clear floor in stage '+n)
        }
        const [x,z]=lane()
        for(const f of r.foes)f.obj.visible=false
        r.chest.visible=false
        for(const a of r.pickups)a.obj.visible=false
        for(const a of r.items)a.obj.visible=false
        HomeRun.resolvePickup('ammo',0,true)
        playerPos.set(x,0,z);G.grounded=true;G.vy=0;G.climb=false;r.immunity=0
        for(let i=0;i<16;i++)HomeRun.resolvePickup('star',i,true)
        frames(2)
        const s=r.journey
        check(r.stars===16&&!b.active&&!s.gates.length,'stars summoned boss')
        for(const k of s.keys.slice(0,2))s.unlock(k)
        frames()
        HomeRun.resolveBoss(0)
        check(!b.active&&b.hp===b.max&&!s.gates.length,'early boss or defeat')
        s.unlock(s.keys[2])
        frames()
        check(!s.gates.length&&!b.active&&b.hp===b.max,'legacy keys bypassed mission')
        completeMission(r)
        frames()
        check(!s.gates.length&&b.active&&b.obj.visible&&b.hp===b.max,'mission arrival')
        b.obj.position.set(x,0,z-2)
        const lives=r.lives
        for(let i=0;i<120&&!b.skill?.group.visible;i++)frames()
        const a=b.skill
        check(a?.group.visible&&!a.fired&&ui.dataset.cast?.includes(move),'missing wind-up '+move)
        check(a.parts.length===(kind==='wave'||kind==='rush'?1:power)&&a.parts.some(p=>p.mesh.visible),'attack graphics')
        check(r.lives===lives&&!r.loss,'premature damage')
        // The clock must stop the attack but still let the player shoot.
        r.pickups[1].kind='freeze'
        HomeRun.resolvePickup('ammo',1,true)
        const clock=r.time-r.ghostFreeze,origin=b.obj.position.clone()
        camera.position.set(x,.73,z+.35)
        camera.lookAt(x,.73,b.obj.position.z);camera.updateMatrixWorld(true)
        HomeRun.aimAt(innerWidth/2,innerHeight/2)
        check(HomeRun.fire(),'water shot blocked')
        frames(8)
        check(b.hp===b.max-1,'water shot missed '+kind)
        check(!a.fired&&a.group.visible&&b.obj.position.equals(origin)&&
          Math.abs(r.time-r.ghostFreeze-clock)<.001,'attack moved during freeze')
        r.freezeUntil=0
        for(let i=0;i<140&&!r.loss;i++)frames()
        check(a.fired&&!ui.dataset.cast,'attack never released')
        check(r.loss?.hit&&r.lives===lives-1,'missed damage '+kind)
        check(kind==='rush'?origin.distanceTo(b.obj.position)>1:a.hit,'damage source '+kind)
        HomeRun.resolveBoss(0)
        check(!b.hp&&!b.active&&!b.obj.visible&&!b.marker.visible&&!a.group.visible&&!ui.dataset.cast,'cleanup')
        check(s.gates.length===1&&r.lives===lives,'defeat reward')
        return [b.name,kind,move,x,z]
      },n)
      kinds.add(result[1])
      await page.evaluate(rage,[n,result[3],result[4]])
      const theme=await page.evaluate(rotation,[n,60,result[3],result[4]])
      themes.add(theme)
      console.log('PASS',n,...result.slice(0,3),theme,'60 FPS rotation, reprise, rage, freeze, dodge, damage and cleanup')
    }
    assert.deepEqual([...kinds].sort(),['fan','orbit','rush','strike','wave'])
    assert.equal(themes.size,20)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1})
