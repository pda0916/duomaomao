// node tests/home-run-route.cjs — play all 20 adventure courses with the normal game controls.
// Run only the 60 FPS route by default. Low-rate diagnostics are opt-in.
const rates=process.argv.includes('--all-fps')?[30,60]:[60]
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
// A full run navigates several times. Keep scripts paired with the HTML
// we loaded above even if the workspace changes during the run.
const homeScript=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('r.seed=r.team?.seed??','r.seed=r.team?.seed??window.routeSeed??')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')
const artScript=fs.readFileSync(path.join(root,'home-run-art.js'),'utf8')

async function openSolo(page){
  // The offline fallback starts in a classic room where Solo is hidden.
  await page.tap('#adventureEntry')
  await page.tap('nav [data-page="1"]')
  await page.waitForSelector('#runSolo')
}

async function freeHome(p){
  // Reuse the same input harness for the single player trial. Pin only the
  // pickup seed so the run visits the upstairs, fridge and sink stars.
  await p.goto(base+'index.html?openExternalBrowser=1&homeStar=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  await p.waitForSelector('#runTrial',{state:'visible'})
  assert.match(await p.textContent('#runTrial'),/單人試玩/)
  await p.evaluate(()=>runHeroes.select(3))
  await p.evaluate(()=>{window.routeSeed=12})
  const saved=await p.evaluate(()=>runSoloData.read(1))
  await p.tap('#runTrial')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  for(const fps of rates){
    if(fps!==rates[0])await p.evaluate(()=>HomeRun.restart())
    await checkSeat(p,fps)
    await followHome(p,fps,true)
    assert.deepEqual(await p.evaluate(()=>runSoloData.read(1)),saved)
    console.log('PASS Home solo preview, all 120 stars, walking, jumps, stairs and climbing, no save at',fps,'FPS')
  }
}

// The sofa key has its own pickup. A normal reach must not collect a star
// at the key, nor should a second visit duplicate the key.
async function checkSeat(p,fps){
  await p.evaluate(fps=>{
    // NoGpu normally skips the ornament meshes that WebGL adds before
    // building landing faces. Include them when testing actual jumps.
    addFineProps(activeStation.root,'home')
    applyMap('home',null,false,true)
    const r=runState(),key=r.house.keys[1],dt=1/fps
    function tick(){
      HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
    }
    function step(x,y,z){
      playerPos.set(x,y,z)
      G.grounded=true;G.climb=G.airJump=false
      G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
      r.prevY=r.floor=y;r.airTime=0
      tick()
    }
    const check=(ok,msg)=>{if(!ok)throw Error('Window sofa @'+fps+' FPS '+msg+' '+playerPos.toArray())}
    step(.46,0,-5.3)
    check(key.obj.visible,'key picked up from floor')
    const before=r.stars
    step(key.x,key.y,key.z)
    check(r.stars===before&&!key.obj.visible&&r.house.count===1,'key missing or combined with star')
    step(1.21,.669,-5.75)
    step(.46,.669,-5.8)
    check(!key.obj.visible&&r.house.count===1&&$('starCount').textContent===r.stars+' / 120','duplicate on return')
    // Jump beside the spring, including the seam by the purple pillow.
    // The shadow must stay on the upholstery even at the top of the jump.
    check(activeStation.root.getObjectByName('windowseat').getObjectByName('fine-home'),'missing details')
    for(const [x,z,y] of [[.91,-6.10,.6685],[.94,-5.75,.625],[.90,-5.85,.6685]]){
      step(x,y,z)
      pressJump()
      let peak=playerPos.y
      for(let i=0;i<fps;i++){
        tick()
        peak=Math.max(peak,playerPos.y)
        check(r.shadow.visible&&r.shadow.position.y<.70,'shadow above cushion')
      }
      check(peak>1.45&&G.grounded&&Math.abs(playerPos.y-.6685)<.002,'failed to land on cushion after jump')
    }
    // Isolate feet contact before updateTimers can launch the sofa spring.
    // Brush a backrest button, land by the pillow, then miss the front edge.
    for(const [x,z,top] of [[.46,-6.165,.6685],[.91,-6.10,.6685],[.46,-5.44,0]]){
      playerPos.set(x,1.43,z)
      G.grounded=false
      G.vy=-.25
      for(let i=0;i<fps;i++){
        updatePlayer(dt)
        if(G.grounded)check(Math.abs(playerPos.y-top)<.002,'grounded without foot support')
      }
      check(G.grounded&&Math.abs(playerPos.y-top)<.002,'did not settle on seat or floor')
    }
    HomeRun.restart()
  },fps)
}

async function followHome(p,fps,preview){
    const result=await p.evaluate(([fps,preview])=>{
      const r=runState(),p=playerPos,log=[]
      if(r.seed!==window.routeSeed||r.number!==1||!r.explore||!r.enhanced||(preview&&!r.house)||r.preview!==preview||r.team||r.heroIndex!==3||r.stars)throw Error('wrong home start')
      const tv=mapItemById('home','tv2'),drawer=r.root.getObjectByName('homeTvDrawer'),box=new THREE.Box3()
      let opened=false,closedAgain=false
      const frame=()=>{
        const clock=performance.now,now=clock.call(performance)
        performance.now=()=>now
        try{lastT=now-1000/fps;animate()}finally{performance.now=clock}
        if(frameErrorShown)throw Error($('err').textContent)
        if(!r.junction){
          // The sliding box must stay embedded in the TV unit, even at full extension.
          drawer.updateWorldMatrix(true,false) // NoGpu skips the renderer’s scene matrix update.
          // The hanging key remains a hidden child after pickup. Measure just the wood and handle.
          box.makeEmpty()
          for(const child of drawer.children)if(child!==r.house.keys[0].obj)box.expandByObject(child)
          const front=tv.curX+.31
          if(box.min.x>front-.02||box.max.x<front||Math.abs((box.min.z+box.max.z)/2-tv.curZ-.78)>.01)
            throw Error('Detached TV drawer @'+fps+' FPS '+JSON.stringify({front,box}))
          if(box.max.x>front+.33)opened=true
          if(opened&&box.max.x<front+.13)closedAgain=true
        }
      }
      let climbed=false
      function drive(x,z,jump=0){
        if(G.phase!=='play'||r.junction)return
        camYaw=camYawSm=Math.atan2(p.x-x,p.z-z)
        if(jump===3)pressClimb()
        else if(jump)pressJump()
        keys.w=true
        for(let i=0;i<3*fps&&G.phase==='play'&&!r.junction;i++){
          if(keys.w)camYaw=camYawSm=G.climb?Math.atan2(G.climbNX,G.climbNZ):Math.atan2(p.x-x,p.z-z)
          if(jump===2&&i===Math.round(.3*fps))pressJump()
          if(G.climb)climbed=true
          if(!G.climb&&Math.hypot(p.x-x,p.z-z)<.115)keys.w=false
          if(!keys.w&&G.grounded)break
          frame()
        }
        keys.w=false
        for(let i=0;i<Math.round(fps*.23)&&G.phase==='play'&&!r.junction;i++)frame()
        log.push([x,z,...p.toArray().map(n=>+n.toFixed(2)),r.stars])
      }
      frame()
      // Entrance, stairs and kitchen, including a real climb up the counter.
      drive(3.9,.3);drive(3.62,-1.84);drive(3.77,-.80);drive(4.71,-.76)
      drive(4.71,3.65);drive(4.71,-.77);drive(3.37,-.71)
      drive(3.80,3.5);drive(.85,4.12);drive(.85,5.25);drive(2.27,5.99)
      drive(.85,5.25);drive(-3.32,5.22)
      // In the campaign visit the fridge key as well. The drawer and sofa
      // are on the way to the final stars, unlocking both paths in one run.
      if(!preview){drive(-4.25,5.11);drive(-3.32,5.22)}
      drive(.73,5.51);drive(.73,6.12)
      drive(.73,6.44,3);drive(.73,6.44,2);drive(-.96,6.45);drive(.73,6.44);drive(.84,5.2)
      // Dining table, chairs, trampoline and TV stand.
      drive(.84,.3);drive(-3.3,.35);drive(-3.3,1.35,2)
      drive(-2.89,2.29);drive(-2.89,3.47);drive(-3.3,3.48);drive(-5.04,3.1,1)
      drive(-4.9,1.07,1);drive(-3.3,.19);drive(-4,.25);drive(-4.44,-1.66,1)
      drive(-.5,-2.3);drive(-3.86,-2.94);drive(-3.86,-4.6);drive(-3.71,-5.21)
      drive(-5.07,-5.88,1);drive(-3.71,-5.21);drive(.46,-5.21)
      if(!closedAgain||r.house.keys[0].obj.visible)throw Error('TV drawer must open, award its key and close @'+fps)
      // Bounce to the books, then cross to the corner seat from the coffee table.
      drive(.46,-5.8,1)
      if(Math.hypot(p.x-2.53,p.z+4.3)>.16||Math.abs(p.y-.795)>.05)throw Error('Missed the books '+JSON.stringify(log.slice(-2)))
      drive(2.1,-3.9);drive(3.45,-5.61,1);drive(4.89,-6.1,2);drive(3.45,-5.61,1);drive(2.1,-3.9,1)
      const check=(ok,msg)=>{if(!ok)throw Error('Home @'+fps+' '+msg+' '+JSON.stringify(log))}
      check(r.stars>=20&&r.goal===120&&(preview||r.house.count===3),'continuous route')
      walkTrailStars(fps,frame,check,!preview)
      if(!preview){
        check(r.boss.active&&!r.journey.gates.length,'boss blocks Home gate')
        r.boss.obj.position.fromArray(r.cabinet.portal)
        HomeRun.resolveBoss(0)
        checkOpenPassages(check)
        if(r.stars!==120||r.house.count!==3||G.won||r.junction||runSoloData.read(1).won)
          throw Error('120 stars and 3 keys must still require the boss circle '+JSON.stringify(log))
        drive(.25,-3.25,1) // Clear the stool beside the repositioned tea table.
        const [x,,z]=r.house.gates[0]
        drive(x,z)
        for(let i=0;i<fps*.8&&!r.junction;i++)frame()
      }
      if(r.items.some(item=>!item.taken||item.obj.visible))throw Error('Home collectible left visible @'+fps)
      return {fps,climbed,keys:r.house.count,missing:r.spots.filter((_,i)=>!r.items[i].taken),log,
        ok:G.won&&r.stars===120&&(preview?G.phase==='end'&&$('runNext').hidden:G.phase==='play'&&!!r.junction&&!!r.gateClear)}
    },[fps,preview])
    assert(result.ok&&result.climbed&&!result.missing.length,JSON.stringify(result))
    if(!preview)assert.equal(result.keys,3,'all Home keys on the continuous route @'+fps)
}

// Standalone for Playwright: await page.evaluate(jumpExit, [padIndex, fps]).
// Only move with the normal direction keys and jump. Do not place the player,
// steer the camera, call the destination directly or use the old menu buttons.
function jumpExit(index,fps){
  if(Array.isArray(index))[index,fps]=index
  const r=runState(),j=r.junction,p=playerPos,dt=1/fps
  const check=(ok,why)=>{
    if(!ok)throw Error('Exit '+r.number+' pad '+index+' @'+fps+' '+why+' '+JSON.stringify({
      pos:p.toArray(),phase:G.phase,next:runState()?.number,grounded:G.grounded,yaw:camYaw
    }))
  }
  check(j&&G.phase==='play'&&G.won&&j.pads[index],'no playable exit')
  check(j.pads.length===r.routes.length&&j.pads.every((b,i)=>b.n===r.routes[i]),'wrong destinations')
  const pad=j.pads[index],target=pad.n,gift=r.gateClear
  const tick=()=>{
    HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
    if(runState()===r)updateCamera(dt)
    check(!frameErrorShown,'frame')
  }
  const release=()=>{keys.w=keys.s=keys.a=keys.d=false}
  function walk(key,remaining){
    keys[key]=true
    for(let i=0;i<fps&&remaining()>.1;i++)tick()
    release()
    for(let i=0;i<fps*.25;i++)tick()
    check(runState()===r&&G.grounded,'changed stage before jumping')
  }
  try{
    release()
    for(let i=0;i<fps*.2;i++)tick()
    // Project the same screen meshes that are seen on the phone. A junction
    // must keep both its instruction and the landing stars in view.
    const signBottom=document.getElementById('islandSign').getBoundingClientRect().bottom
    let lastRight=-1
    for(const dest of j.pads){
      const screen=r.root.getObjectByName('runDestination-'+dest.n)
      check(screen,'missing destination screen')
      const {width,height}=screen.geometry.parameters
      const tl=screen.localToWorld(new THREE.Vector3(-width/2,height/2,0)).project(camera)
      const br=screen.localToWorld(new THREE.Vector3(width/2,-height/2,0)).project(camera)
      const edge=new THREE.Vector3(dest.x,dest.y,dest.z-.59).project(camera)
      check(tl.x>lastRight&&br.x<1&&(br.x-tl.x)*j.pads.length>1.5,'screen width or overlap')
      check((1-tl.y)*innerHeight/2>signBottom&&tl.y>br.y&&br.y>edge.y,'screen obstructs HUD or pad')
      lastRight=br.x
    }
    if(Math.abs(p.x-pad.x)>.1)walk(p.x<pad.x?'d':'a',()=>Math.abs(p.x-pad.x))
    walk('w',()=>p.z-pad.z-1.12)
    check(Math.abs(p.x-pad.x)<.32&&p.z-pad.z>.6&&p.z-pad.z<1.4,'approach')
    pressJump()
    check(!G.grounded,'takeoff')
    keys.w=true
    for(let i=0;i<fps*2&&!G.grounded;i++){
      if(p.z-pad.z<.1)keys.w=false
      tick()
    }
    release()
    check(runState()===r&&G.grounded&&Math.abs(p.x-pad.x)<.8&&Math.abs(p.z-pad.z)<.59&&
      p.y>j.origin[1]+.2,'missed exit pad')
    for(let i=0;i<fps&&runState()===r;i++)tick()
    const next=runState()
    check(next!==r&&next.number===target&&G.phase==='play','destination '+target)
    check(next.ammo===r.ammo&&next.lives===r.lives&&next.score===r.score,'carry')
    if(gift)check(next[gift+'Until']>next.time,'missing reward '+gift)
    if(gift==='wings')check(next.wingsUntil===48,'cross-stage flight must start with 48 seconds')
    return next.number
  }finally{release()}
}

// The first fork needs 20 of the 120 Home stars to offer a choice. Later forks
// open after the previous routes rejoin.
const leftFirst=[1,2,4,3,5,6,7,9,8,10,11,12,14,13,15,16,17,18,19,20]
const rightFirst=[1,3,5,2,4,6,8,10,7,9,11,13,15,12,14,16,18,17,19,20]
const forks={1:[2,3],6:[7,8],11:[12,13],16:[17,18]}
async function takeExit(p,order,i,fps,targets=forks[order[i]]||[order[i+1]]){
  const n=order[i],target=order[i+1]
  const before=await p.evaluate(()=>{
    const {n,junction}=runSoloData.progress()
    return [n,junction?.from,runState().junction.pads.map(b=>b.n)]
  })
  assert.deepEqual(before,[n,n,targets],'resume at the junction before jumping')
  assert.equal(await p.evaluate(jumpExit,[targets.indexOf(target),fps]),target)
  assert.deepEqual(await p.evaluate(()=>{
    const {n,junction}=runSoloData.progress()
    return [n,!!junction]
  }),[target,false],'resume in the chosen map after landing')
}

// SUPPLIES_ONLY=1 keeps random loot checks independent of the campaign saves.
// SUPPLIES_ONLY=drop tries a vertical landing first on a second pair of seeds.
async function supplyRoutes(p,landing=false){
  await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  await openSolo(p)
  await p.evaluate(()=>runHeroes.select(3))
  await p.tap('#runSolo')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  for(const fps of rates){
    let walks=0,drops=0
    for(const n of leftFirst){
      const result=await p.evaluate(([n,fps,landing])=>{
        goMenu()
        // A resumed trail restores the previous loot seed instead of this test's seed.
        for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.trail.'))localStorage.removeItem(k)
        const seed=window.routeSeed=landing?(fps===30?44:12001):(fps===30?12:688)
        startTestCourse(n)
        const r=runState(),p=playerPos,dt=1/fps
        let label='setup',walks=0,drops=0
        const check=(ok,msg)=>{
          if(!ok)throw Error('Supplies '+n+' @'+fps+' FPS seed '+seed+' '+label+' '+msg+' '+p.toArray())
        }
        check(r.number===n&&r.seed===seed&&r.heroIndex===3&&r.branch&&!r.team&&r.pickups.length===6,'campaign')
        const items=[...r.pickups,r.bonus],spots=[...r.ammoSpots,r.chest.position.toArray()]
        for(const [i,key] of r.journey.keys.entries()){
          const {x,y,z,obj}=key
          obj.updateWorldMatrix(true,true)
          const box=new THREE.Box3().setFromObject(obj,true)
          check(Math.abs(supportHeight(x,z,y+.34,true)-y)<.04,'relic support '+key.name)
          if(n===1&&i===0)check(obj.parent.name==='homeTvDrawer','key not on drawer')
          else check(Math.abs(box.min.y-y)<.03,'relic above floor '+key.name+' '+box.min.y)
        }
        function tick(){
          HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
          check(G.phase==='play'&&!r.loss&&!r.junction&&!frameErrorShown,'interrupted')
        }
        function place(x,y,z,grounded){
          p.set(x,y,z);player.group.position.copy(p)
          r.prevY=r.floor=y;r.airTime=0
          G.grounded=grounded;G.climb=G.airJump=false
          G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        }
        for(const [i,item] of items.entries()){
          const [x,y,z]=spots[i],kind=item.kind
          label=(i===6?'chest':i)+' '+kind+' '+spots[i]
          check(!item.taken&&item.obj.visible,'already claimed')
          check(Math.abs(supportHeight(x,z,y+.24,true)-y)<.035&&overheadCeiling(x,z,y)>=y,'unsupported or blocked')
          const bounds=new THREE.Box3().setFromObject(item.obj,true)
          check(Math.abs(bounds.min.y-y)<.025,'floating or buried '+bounds.min.y)
          check(Math.hypot(item.obj.position.x-x,item.obj.position.z-z)<.001,'model outside trigger')
          const reward=()=>kind==='water'?r.ammo:kind==='life'?r.lifeRewards:r[kind+'Until']
          const before=reward()
          // Only place the runner outside contact range. Keep other drops and
          // automatic lifts clear of each approach, including the 101 wings.
          const [vx,vy,vz]=r.journey.vent.base
          const canDrop=overheadCeiling(x,z,y)>y+.8
          for(let side=0;side<8&&!(landing&&canDrop)&&!item.taken;side++){
            const a=x+.75*Math.cos(side*Math.PI/4),b=z+.75*Math.sin(side*Math.PI/4)
            if(Math.abs(a)>ROOM.x-.16||Math.abs(b)>ROOM.z-.16)continue
            if(Math.abs(vy-y)<.1&&Math.hypot(a-vx,b-vz)<.66)continue
            if(spots.some(([u,,v],j)=>j>i&&Math.hypot(a-u,b-v)<.83))continue
            const h=supportHeight(a,b,y+.1,true)
            if(Math.abs(h-y)>.11||overheadCeiling(a,b,h)<h)continue
            place(a,h,b,true)
            camYaw=camYawSm=Math.atan2(a-x,b-z)
            keys.w=true
            try{for(let j=0;j<fps*.25&&!item.taken;j++)tick()}finally{keys.w=false}
            if(item.taken)walks++
          }
          if(!item.taken&&canDrop){
            place(x,y+.8,z,false)
            // A stomp can bounce the runner off a chest guardian before contact.
            for(let j=0;j<fps*2.5&&!item.taken;j++)tick()
            if(item.taken)drops++
          }
          check(item.taken&&!item.obj.visible&&(i!==6||r.treasure),'missed or still visible')
          item.obj.updateWorldMatrix(true,true)
          check(Math.abs(bounds.setFromObject(item.obj,true).min.y-y)<.025,'height changed during approach')
          const after=reward()
          check(kind==='water'?after===before+60:kind==='life'?after===before+1:
            after>r.time&&after!==before,'reward')
          for(let j=0;j<4;j++)tick()
          check(item.taken&&!item.obj.visible&&reward()===after,'duplicate or reappeared')
        }
        check((landing?drops:walks)>0&&items.every(item=>item.taken&&!item.obj.visible),'final state')
        return [walks,drops]
      },[n,fps,landing])
      walks+=result[0];drops+=result[1]
    }
    assert.equal(walks+drops,140)
    console.log('PASS 20 maps, 120 pickups and 20 chests, one reward each at',fps,'FPS',walks,'walks',drops,'drops')
  }
}

// ROAM_ONLY=1 runs just the formal campaign. Exercise the actual 120-star
// and portal route twice, independently of the classic flag-pole routes.
async function formalRoutes(p,homeOnly=false){
  async function startHome(seed){
    await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    await openSolo(p)
    await p.evaluate(seed=>{runHeroes.select(3);window.routeSeed=seed},seed)
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
    assert.deepEqual(await p.evaluate(()=>[runState().seed,runState().items.length]),[seed,120])
  }
  for(const fps of rates){
    // Seed 245 used to abort solo Home at 117 stars before its first voice cue.
    await startHome(245)
    await followHome(p,fps,false)
    console.log('PASS solo Home dense trail, seed 245 at',fps,'FPS')
    await startHome(12)
    await followHome(p,fps,false)
    await p.evaluate(()=>{
      const best=runSoloData.read(1)
      if(!best.won||best.stars!==120||!(best.roam120Best>0))throw Error('first stage record')
      if(best.homeRoutes!==3||runSoloData.records()[1]?.homeRoutes!==3)throw Error('combined Home missions')
    })
    await takeExit(p,leftFirst,0,fps)
    console.log('PASS formal 1 Home route, jumps, stairs, climb, remaining trail segments and carry at',fps,'FPS')
    if(homeOnly)continue
    for(let i=1;i<leftFirst.length;i++){
      const n=leftFirst[i]
      const result=await p.evaluate(([n,fps])=>{
        const r=runState(),p=playerPos,dt=1/fps
        const check=(ok,msg)=>{if(!ok)throw Error(n+' @'+fps+' '+msg+' '+p.toArray()+' stars '+r.stars)}
        check(r.number===n&&currentBase===runSoloData.courses[n][0]&&r.explore&&r.enhanced&&!r.preview&&
          !r.trial&&!r.team&&r.heroIndex===3&&r.seed===12&&r.goal===120&&r.stars===0,'campaign spawn')
        function frame(){
          // Keep input, physics, enemy encounters and pickups on the real
          // game path; skip the draw and decorative work between these ticks.
          HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt);updateCamera(dt)
          check(!frameErrorShown&&Number.isFinite(camera.position.y),'frame')
        }
        function walk(x,z,seconds,stop=()=>false){
          keys.w=true
          for(let i=0;i<seconds*fps&&G.phase==='play'&&!stop();i++){
            camYaw=camYawSm=Math.atan2(p.x-x,p.z-z)
            frame()
          }
          keys.w=false
        }
        frame()
        const start=p.clone(),yaw=camYaw
        pressJump()
        walk(p.x-Math.sin(yaw),p.z-Math.cos(yaw),.23)
        check(p.y>start.y+.08,'jump at spawn')
        for(let i=0;i<fps*1.6&&!G.grounded;i++)frame()
        // Keep one isolated upstairs star for the 119/120 regression at HQ.
        const last=n===11?r.spots.findIndex(([name])=>name==='西樓梯口'):-1
        const {walks,drops}=walkTrailStars(fps,frame,check,false,last)
        const expected=n===11?119:120
        check(walks>0&&r.items.every((s,i)=>i===last?!s.taken&&s.obj.visible:s.taken&&!s.obj.visible)&&
          r.stars===expected&&$('starCount').textContent===expected+' / 120','star route')
        check(!G.won&&!r.junction&&G.phase==='play'&&!runSoloData.read(n).won,'stars alone cannot finish')
        return [r.name,walks,drops]
      },[n,fps])
      await p.evaluate(secretStage,[n,fps,leftFirst.slice(0,i+1),false,true])
      if(n<20)await takeExit(p,leftFirst,i,fps)
      else await p.evaluate(()=>{
        if($('runNext').hidden)throw Error('missing finale')
        goMenu()
      })
      console.log('PASS formal',n,fps,'FPS; map, walking approaches, isolated landings:',...result)
    }
  }
}

// GATE_ONLY=1 reproduces the HQ screenshot with a single star 7.5 m away.
async function hqLastStar(p){
  await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:90000})
  await p.waitForFunction(()=>window.gameReady)
  await openSolo(p)
  await p.evaluate(()=>{runHeroes.select(0);window.routeSeed=12})
  await p.tap('#runSolo')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  await p.evaluate(()=>{
    goMenu();startTestCourse(11)
    const r=runState(),s=r.journey,p=playerPos
    const check=(ok,msg)=>{if(!ok)throw Error('HQ 119/120 '+msg)}
    const last=r.spots.findIndex(([,x,y,z])=>Math.hypot(x-4.5,y,z+1.9)<.05)
    check(last>=0&&r.heroIndex===0&&r.seed===12,'missing fixture')
    for(const k of s.keys){
      p.set(k.x,k.y,k.z)
      s.update(p,1/60)
    }
    for(let i=0;i<r.items.length;i++)if(i!==last)HomeRun.resolvePickup('star',i,true)
    HomeRun.beforeMove(1/60);updatePlayer(1/60);updateTimers(1/60);updateCamera(1/60)
    check(s.count===3&&r.stars===119&&r.seekingKeys&&r.boss.active&&!s.gates.length,'boss not active')
    r.boss.obj.position.fromArray(s.points[3])
    HomeRun.resolveBoss(0)
    p.set(.85,0,4.6);r.floor=0
    $('gateGuide').click()
    const [,x,,z]=r.spots[last],path=[[p.x,p.z],...r.bends],[gx,,gz]=s.gates[0]
    check(!r.seekingKeys&&r.target===last&&$('starGuide').innerText.includes('7.5 m'),'wrong destination')
    check(path.length>1&&Math.hypot(path.at(-1)[0]-x,path.at(-1)[1]-z)<.25,'route does not reach star')
    // Project the centre onto each segment. Waypoint-only checks miss
    // arrows that cut straight across the active entrance.
    for(let i=1;i<path.length;i++){
      const [a,b]=path[i-1],dx=path[i][0]-a,dz=path[i][1]-b
      const t=Math.max(0,Math.min(1,((gx-a)*dx+(gz-b)*dz)/(dx*dx+dz*dz||1)))
      check(Math.hypot(a+t*dx-gx,b+t*dz-gz)>=.395,'segment crosses gate '+i)
    }
    goMenu()
  })
  console.log('PASS HQ 119/120 guide to 7.5 m star avoids open gate')
}

// The campaign needs all three keepsakes and a physical landing in a gate.
// Full-star runs can already have picked up a subset while exploring.
function secretStage([n,fps,cleared,high,starsCollected=false]){
  const r=runState(),s=r.journey,p=playerPos,dt=1/fps
  const prior=runSoloData.read(n),returning=n===1&&cleared.length>1
  const unlockRain=n===1&&(high||returning)
  const check=(ok,msg)=>{if(!ok)throw Error('Secret '+n+' @'+fps+' '+msg+' '+JSON.stringify({
    pos:p.toArray(),keys:s?.count,phase:G.phase,stars:r.stars,time:r.time
  }))}
  check(r.number===n&&r.enhanced&&r.explore&&!r.team&&!r.preview&&
    s?.keys.length===3&&!!prior.won===returning,'stage')
  if(returning)check(prior.homeRoutes===1&&prior.stars<20&&!prior.roam120Best,'return from Office')
  function tick(){
    HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt);updateCamera(dt)
    check(!frameErrorShown&&!r.loss,'frame')
  }
  function walk(x,z,done){
    keys.w=true
    for(let i=0;i<fps*.64&&!done()&&G.phase==='play';i++){
      camYaw=camYawSm=Math.atan2(p.x-x,p.z-z)
      tick()
    }
    keys.w=false
    return done()
  }
  // Start each segment beyond pickup range on a real supporting surface.
  function approach(x,y,z,done,distances){
    for(const distance of distances)for(let i=0;i<8;i++){
      const a=x+distance*Math.cos(i*Math.PI/4),b=z+distance*Math.sin(i*Math.PI/4)
      if(Math.abs(a)>ROOM.x-.16||Math.abs(b)>ROOM.z-.16)continue
      const h=supportHeight(a,b,y+.08,true)
      if(Math.abs(h-y)>.12)continue
      p.set(a,h,b);player.group.position.copy(p)
      r.prevY=r.floor=h;r.airTime=0
      G.grounded=true;G.climb=G.airJump=false
      G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
      movePlayerBy(0,0)
      if(Math.hypot(p.x-a,p.z-b)>.01)continue // reject starts inside furniture
      if(walk(x,z,done))return true
    }
    return false
  }
  if(!starsCollected){
    // The return from Office keeps the exact stars and last safe position
    // from the first Home clear. Keys and guardian belong to this new visit.
    check(s.count===0&&!r.boss.active&&!s.gates.length&&r.stars===(returning?prior.stars:0),'entry progress')
    tick()
    pressJump()
    for(let i=0;i<fps*1.6;i++){
      tick()
      if(i===2)check(!G.grounded,'spawn jump')
      if(i>2&&G.grounded)break
    }
  }
  function pending(){
    check(!G.won&&G.phase==='play'&&!r.junction&&!r.gateClear&&
      !!runSoloData.read(n).won===returning&&runSoloData.read(n).homeRoutes===prior.homeRoutes,'premature unlock')
    if(starsCollected)check(r.stars===(n===11?119:120),'star count before gate')
  }
  if(unlockRain){
    // Approach trail stars away from the three keys. The rainforest exit
    // must still open at 20 even though full collection now takes 120.
    for(const [i,[,a,h,b]] of r.spots.entries()){
      if(r.stars>=20)break
      if(h>.1||r.items[i].taken||s.keys.some(k=>Math.hypot(k.x-a,k.z-b)<2.4))continue
      approach(a,h,b,()=>r.items[i].taken,[1.14,1.3])
    }
    check(s.count===0&&r.stars>=20&&r.stars<120,'rainforest stars without keys')
    pending()
  }
  // The old entrances must not clear the stage. Once the boss falls, use
  // the actual new entrance for the movement and dwell test.
  const landmark=r.house?[r.cabinet.portal,r.cabinet.loft]:s.points.slice(3,5)
  let [x,y,z]=landmark[high?1:0]
  const inside=()=>G.grounded&&!G.climb&&Math.abs(p.y-y)<.09&&Math.hypot(p.x-x,p.z-z)<.395
  const enter=()=>approach(x,y,z,inside,high?[.68,.49]:[1.1,.8,.62])
  check(!s.gates.length&&Math.abs(supportHeight(x,z,y+.06,true)-y)<.065,'old entrance surface')
  // On the second branch order, play Taipei continuously from its actual
  // spawn to the upper gate. No placement helpers or synthetic pickups.
  const taipei=n===7&&high
  if(taipei){
    function go(a,b){
      keys.w=true
      for(let i=0;i<fps*6&&Math.hypot(p.x-a,p.z-b)>.1;i++){
        camYaw=camYawSm=Math.atan2(p.x-a,p.z-b)
        tick()
      }
      keys.w=false
      for(let i=0;i<fps*.18;i++)tick()
      check(Math.hypot(p.x-a,p.z-b)<.22,'walk to '+[a,b])
    }
    function climb(type,height){
      pressClimb()
      check(G.climb&&G.climbBox?.coverType===type,'grab '+type)
      keys.w=true
      for(let i=0;i<fps*16&&G.climb;i++)tick()
      keys.w=false
      check(!G.climb&&G.grounded&&Math.abs(p.y-height)<.04,'climb '+type)
    }
    go(3.1,8);go(3.1,7.32);climb('bus',1.45);go(3.26,6.16)
    check(s.count===1&&!s.keys[0].obj.visible,'bus relic')
    go(5.1,7.9);go(8,10);go(8,0);go(8.92,0)
    check(s.count===2&&!s.keys[1].obj.visible,'skybridge relic')
    go(8,0);go(8,4);go(5,4);go(4,0);go(2.02,0)
    check(p.y===0&&s.keys[2].obj.visible,'tower base')
    check(r.seekingKeys&&r.keyTarget===2&&$('starGuide').querySelector('b').textContent.includes('爬上 101'),
      'guide to the tower wall')
    climb('tower',10.4)
    go(1.48,1.18);go(1.62,.16);go(1.62,-1.36);go(x,z)
    check(s.keys[2].obj.visible,'east roof stars before west relic')
    for(const i of [3,14,15]){
      const [,a,h,b]=r.spots[i]
      check(h===10.4&&r.items[i].taken&&!r.items[i].obj.visible&&
        Math.hypot(a-s.keys[2].x,b-s.keys[2].z)>=2.58,'101 star separate from relic '+i)
    }
    for(let i=0;i<fps*.8;i++)tick()
    check(inside()&&s.count===2,'locked upper gate')
    check(r.bends.length&&r.bends.every(([a,b,h])=>h===10.4&&Math.max(Math.abs(a),Math.abs(b))>.23),
      'guide around the rooftop antenna')
    pending()
    go(-1.12,.76)
    check(s.count===3&&!s.keys[2].obj.visible,'101 rooftop relic')
    go(-1.12,-.08)
  }else for(const [i,k] of s.keys.entries()){
    const taken=()=>!k.obj.visible
    if(starsCollected&&taken())continue
    const before=s.count
    const floor=k.y
    check(!taken()&&approach(k.x,floor,k.z,taken,n===1?[1.14,1.02]:[.94,.68]),'approach '+k.name)
    check(s.count===before+1,'collect '+k.name)
    pending()
    if(s.count===2){
      check(enter(),'walk to locked gate')
      for(let j=0;j<fps*.8;j++)tick()
      check(inside()&&s.count===2,'locked gate')
      pending()
    }
  }
  check(s.count===3&&!inside(),'approach after three keepsakes')
  pending()
  for(let i=0;i<fps&&!r.boss.active;i++)tick()
  check(r.boss.active&&r.boss.hp===r.boss.max&&!s.gates.length,'only the boss appears')
  if(taipei)r.boss.obj.position.set(x,y,z)
  const spot=r.bossGateAt()
  HomeRun.resolveBoss(0)
  checkOpenPassages(check)
  ;[x,y,z]=s.gates[0]
  check(spot.every((v,i)=>v===s.gates[0][i])&&Math.abs(supportHeight(x,z,y+.06,true)-y)<.065,'boss gate at walkable spot')
  if(n===11){
    $('gateGuide').click()
    check(!r.seekingKeys&&r.trail.visible&&enter(),'stand in HQ entrance while looking for stars')
    for(let i=0;i<fps;i++)tick()
    check(inside()&&!r.gateClear,'HQ entrance blocked the search')
    pending()
    if(starsCollected){
      walkTrailStars(fps,tick,check)
      check(r.stars===120&&$('starCount').textContent==='120 / 120'&&r.items.every(s=>s.taken&&!s.obj.visible),
        'collect last star after the HQ passage opens')
    }else $('gateGuide').click()
    check(r.seekingKeys&&!G.won&&!r.junction,'return to HQ gate guide')
  }
  check(taipei?walk(x,z,inside):enter(),'walk into open entrance')
  const entered=r.time
  for(let i=0;i<fps*.8&&G.phase==='play'&&!r.junction;i++){
    check(inside(),'left the circle')
    tick()
  }
  const held=r.time-entered
  check(held>=.65-.001&&held<=.65+dt+.001,'hold '+held)
  check(G.won&&(starsCollected?r.stars===120:r.stars<120)&&r.gateClear===(s.reward||'magnet'),'secret win')
  if(n===1)check(unlockRain?r.stars>=20:r.stars<20,'Home stars at branch')
  check(n===20?G.phase==='end'&&!r.junction:G.phase==='play'&&!!r.junction,'junction or finale')
  const record=runSoloData.read(n),all=runSoloData.records()
  const best=Math.max(prior.stars||0,r.stars)
  check(record.won&&record.stars===best&&all[n]?.won&&all[n].stars===best,'secret saves best stars')
  check((starsCollected?record.roam120Best>0:!record.roam120Best)&&all[n].roam120Best===record.roam120Best,'full-clear time')
  check(Object.keys(all).length===cleared.length&&cleared.every(i=>all[i]?.won),'phantom or missing clears '+Object.keys(all))
  for(const [merge,a,b] of [[6,4,5],[11,9,10],[16,14,15],[19,17,18]]){
    check(runSoloData.canPlay(merge)===!!(all[a]?.won&&all[b]?.won),'join prerequisites '+merge)
  }
}

async function checkHomeMissions(p,mask,cleared){
  const actual=await p.evaluate(()=>{
    const d=runSoloData,won=d.records()
    return [d.read(1).homeRoutes,won[1]?.homeRoutes,d.canPlay(2),d.canPlay(3),Object.keys(won).map(Number)]
  })
  assert.deepEqual(actual,[mask,mask,!!(mask&1),!!(mask&2),[...cleared].sort((a,b)=>a-b)],'Home mission unlocks')
}

async function secretRoutes(p){
  for(const alternate of [false,true])for(const fps of rates){
    const order=alternate?rightFirst:leftFirst
    await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:120000})
    await p.waitForFunction(()=>window.gameReady)
    await openSolo(p)
    await p.evaluate(()=>runHeroes.select(3))
    await p.evaluate(()=>{window.routeSeed=12})
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
    for(const [i,n] of order.entries()){
      const cleared=order.slice(0,i+1)
      await p.evaluate(secretStage,[n,fps,cleared,(i===0||n===7)&&alternate])
      if(n===20)break
      if(i===0){
        await checkHomeMissions(p,alternate?3:1,cleared)
        await takeExit(p,order,i,fps,alternate?[2,3]:[2])
      }else if(i===2&&!alternate){
        // Completing 2 → 4 cannot skip the other Home mission.
        await takeExit(p,[n,1],0,fps)
        await checkHomeMissions(p,1,cleared)
        await p.evaluate(secretStage,[1,fps,cleared,false])
        await checkHomeMissions(p,3,cleared)
        await takeExit(p,[1,order[3]],0,fps,[order[3]])
        console.log('PASS Home mission, jump back and unlock the missing branch',fps,'FPS')
      }else await takeExit(p,order,i,fps)
    }
    console.log('PASS secret',alternate?'high Home gate, continuous Taipei 101 climb, rooftop stars, relic and gate, all right-hand jumps':'all 20 low entrances, locks, dwell, records, left-hand jumps and rewards',fps,'FPS')
  }
}

// TRUCK_ONLY=1 isolates the two mirrored trucks without changing campaign runs.
async function truckRoutes(page){
  await page.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
  await page.waitForFunction(()=>window.gameReady)
  await openSolo(page)
  await page.evaluate(()=>runHeroes.select(3))
  await page.tap('#runSolo')
  await page.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  for(const fps of rates)await page.evaluate(fps=>{
    for(const side of [-1,1]){
      goMenu()
      window.routeSeed=12
      startTestCourse(8)
      const r=runState(),p=playerPos,dt=1/fps
      const truck=activeStation.cover.find(c=>c.type==='truck'&&Math.sign(c.x)===side)
      function check(ok,why){
        if(!ok)throw Error('Truck '+side+' @'+fps+' '+why+' '+JSON.stringify({
          pos:p.toArray(),grounded:G.grounded,climb:G.climb,top:G.climbTop,vy:G.vy,stomps:r.stomps,lift:!!r.windFlight
        }))
      }
      check(truck&&currentBase==='harbor'&&r.number===8&&r.enhanced&&!r.team,'solo setup')
      const along=()=>side*(p.z-truck.z)
      function tick(){
        HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt);updateCamera(dt)
        check(!frameErrorShown&&G.phase==='play'&&!r.loss,'frame')
      }
      function forward(seconds,done=()=>false){
        keys.w=true
        try{
          for(let i=0;i<seconds*fps&&!done();i++)tick()
        }finally{keys.w=false}
      }
      function standing(y,label){
        updatePrompt()
        check(!G.climb&&G.grounded&&$('btnClimb').textContent==='爬'&&
          Math.abs(p.y-y)<.005&&Math.abs(supportHeight(p.x,p.z,1.39,true)-y)<.005,label)
      }
      function climb(y,label){
        pressClimb();updatePrompt()
        check(G.climb&&$('btnClimb').textContent==='放手'&&Math.abs(G.climbTop-y)<.005,'grab '+label)
        forward(2,()=>!G.climb)
        standing(y,'mantle '+label)
      }
      // Start on the ground behind the tailgate. From here only use real
      // movement and climb input, including the change in height at the cab.
      p.set(truck.x,0,truck.z-side*(truck.d/2+.8))
      player.group.position.copy(p)
      camYaw=camYawSm=side<0?0:Math.PI
      forward(.8)
      check(G.grounded&&p.y===0&&along()<-1.5,'tailgate approach')
      climb(.829,'bed')
      forward(1.4,()=>along()>=-.1)
      check(Math.abs(along())<.15,'walk to centre')
      standing(.829,'bed centre')
      forward(.45)
      standing(.829,'bed against cab')
      climb(1.38,'cab')
      forward(.8,()=>along()>=.8)
      check(along()>=.8,'walk on cab')
      standing(1.38,'cab roof')
      camYaw=camYawSm=side<0?Math.PI:0
      forward(1,()=>along()<0)
      // Landing on a patrolling ghost triggers a legitimate bounce.
      for(let i=0;i<fps*2&&!G.grounded;i++)tick()
      for(let i=0;i<fps*.2;i++)tick()
      check(Math.abs(along())<.5,'walk back onto bed')
      standing(.829,'back on bed')
      // The screenshot shows a side approach, crossing the narrow metal rail.
      p.set(truck.x+side*(truck.w/2+.65),0,truck.z-side*.57)
      player.group.position.copy(p)
      camYaw=camYawSm=side*Math.PI/2
      forward(.7)
      check(G.grounded&&p.y===0,'side approach')
      pressClimb()
      check(G.climb&&Math.abs(G.climbTop-.829)<.005,'grab bed side')
      forward(2,()=>!G.climb)
      standing(.948,'release on side rail')
      for(let i=0;i<fps/2;i++)tick()
      standing(.948,'idle on side rail')
      forward(.7,()=>Math.abs(p.x-truck.x)<.09)
      check(Math.abs(p.x-truck.x)<.12,'walk over rail')
      standing(.829,'from side')
    }
  },fps)
  console.log('PASS both warehouse trucks, climb bed and cab, release and walk back at '+rates.join('/')+' FPS')
}

// SPAWN_ONLY=1 exercises the vulnerable default hero, unlike the route checks
// which use Star to isolate traversal. Leave input and spawn immunity untouched.
async function safeStarts(p){
  await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  await openSolo(p)
  await p.evaluate(()=>runHeroes.select(0))
  await p.tap('#runSolo')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  for(const fps of rates){
    for(const n of [2,1,...Array.from({length:18},(_,i)=>i+3)]){
      for(const seed of n===2?[12,1,37]:[12])await p.evaluate(([n,seed,fps])=>{
        goMenu()
        // Each spawn probe needs an empty checkpoint. The previous probe
        // saves its seed on exit and would override the next Office seed.
        for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.trail.'))localStorage.removeItem(k)
        window.routeSeed=seed
        startTestCourse(n)
        const r=runState(),dt=1/fps,lives=r.lives,[x,y,z]=r.checkpoint
        const fail=why=>{throw Error('Spawn '+n+' seed '+seed+' @'+fps+' FPS t='+r.time.toFixed(3)+' '+why)}
        if(!r.explore||r.team||r.preview||r.heroIndex!==0||r.number!==n||r.seed!==seed||
           r.foes.length!==runPatrolCount(n))fail('wrong solo setup')
        // A finite set of frames can miss a brief crossing. Check the closest
        // point on the entire rail, including hand-placed patrols in Home.
        for(const f of r.foes){
          const dx=Math.max(0,Math.abs(f.x-x)-(f.axis==='x'?f.range:0))
          const dz=Math.max(0,Math.abs(f.z-z)-(f.axis==='z'?f.range:0))
          if(Math.abs(f.y-y)<1&&Math.hypot(dx,dz)<1.8-1e-6)fail('unsafe rail '+f.index+' '+f.kind)
        }
        for(let frame=0;frame<15*fps;frame++){
          HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
          if(G.phase!=='play'||r.loss||r.lives!==lives||Math.hypot(playerPos.x-x,playerPos.z-z)>.1)
            fail('idle player hurt or displaced')
          for(const f of r.foes){
            const pos=f.obj.position
            if(Math.abs(pos.y-y)<1&&Math.hypot(pos.x-x,pos.z-z)<1.8-1e-6)
              fail('intrusion by '+f.index+' '+f.kind+' at '+pos.toArray())
          }
        }
        if(r.time<14.999||r.immunity>0)fail('clock stalled or immunity never expired')
      },[n,seed,fps])
    }
    console.log('PASS 20 solo spawns, full patrol rails and 15 seconds idle, three Office seeds at',fps,'FPS')
  }
}

// A finger can release the stick and tap jump between two physics ticks.
// Starting at rest misses the momentum in this common phone gesture.
async function canyonMat(p){
  const session=await p.context().newCDPSession(p)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  try{
    for(const fps of rates){
      const stick=await p.evaluate(fps=>{
        goMenu()
        window.routeSeed=12
        startTestCourse(4)
        const r=runState(),bed=r.journey.beds[0],[x,y,z]=bed.base
        playerPos.set(x+.16,y,z+1.25)
        player.group.position.copy(playerPos)
        G.grounded=true;G.climb=false
        r.prevY=r.floor=y
        G.jumpT=G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        camYaw=camYawSm=0
        window.padStep=()=>{
          const dt=1/fps
          HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt);updatePrompt()
          if(G.phase!=='play'||r.loss||r.fallen||frameErrorShown)throw Error('Canyon interrupted')
        }
        padStep()
        const box=$('joy').getBoundingClientRect()
        return {x:box.left+box.width/2,y:box.top+box.height/2,id:1}
      },fps)
      await touch('touchStart',stick)
      await touch('touchMove',{...stick,y:stick.y-68})
      const approach=await p.evaluate(fps=>{
        const r=runState(),[x,y,z]=r.journey.beds[0].base
        for(let i=0;i<fps&&playerPos.z>z;i++)padStep()
        return {d:Math.hypot(playerPos.x-x,playerPos.z-z),speed:-moveVel.z,standing:G.grounded&&!r.windFlight}
      },fps)
      await touch('touchEnd')
      assert(approach.standing&&approach.d<.24&&approach.speed>1.5,JSON.stringify(approach))
      await p.tap('#btnJump')
      const result=await p.evaluate(fps=>{
        const r=runState(),bed=r.journey.beds[0],[x,y,z]=bed.target
        const normal=!G.grounded&&!r.windFlight&&G.vy>4&&G.vy<4.3
        let bounced=false
        for(let i=0;i<fps*4;i++){
          const falling=G.vy<0
          padStep()
          if(falling&&r.windFlight?.lift===bed)bounced=true
          if(G.grounded)break
        }
        return {fps,normal,bounced,landed:G.grounded&&Math.abs(playerPos.y-y)<.065&&
          Math.hypot(playerPos.x-x,playerPos.z-z)<.21,at:playerPos.toArray()}
      },fps)
      assert(result.normal&&result.bounced&&result.landed,JSON.stringify(result))
      // Also step on the mat under an existing notification. The prompt
      // should wait, then return on this visit and disappear on walk-off.
      await p.evaluate(fps=>{
        const r=runState(),bed=r.journey.beds[0],label=$('runTip')
        playerPos.fromArray(bed.base)
        moveVel.x=moveVel.z=0
        r.tip=.12;label.textContent='獲得道具'
        padStep()
        if(label.textContent!=='獲得道具')throw Error('mat overwrote reward')
        for(let i=0;i<fps/2;i++)padStep()
        if(!label.textContent.includes('跳躍')||!label.textContent.includes(bed.name)||!G.grounded)
          throw Error('missing landing instructions '+label.textContent)
        const box=label.getBoundingClientRect()
        if(!box.width||box.left<0||box.right>innerWidth||box.bottom>innerHeight)throw Error('mat tip clipped')
        keys.s=true
        for(let i=0;i<fps/2;i++)padStep()
        keys.s=false
        if(label.textContent.includes(bed.name)||!G.grounded)throw Error('stale mat tip')
        delete window.padStep
      },fps)
    }
  }finally{await session.detach()}
  console.log('PASS canyon joystick release + touch jump, downward bounce to arch at '+rates.join('/')+' FPS')
}

async function springRoutes(p){
  await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  await openSolo(p)
  await p.evaluate(()=>runHeroes.select(3))
  await p.tap('#runSolo')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  await canyonMat(p)
  const failures=[]
  for(let n=1;n<=20;n++){
    const data=await p.evaluate(n=>{
      goMenu()
      window.routeSeed=12
      startTestCourse(n)
      const r=runState(),p=playerPos,s=r.journey,issues=[]
      if(r.number!==n||!r.enhanced||s.beds.length!==(n===1?2:1))throw Error('Wrong spring count '+n)
      for(const bed of s.beds){
        const {base:[x,y,z],target:[tx,ty,tz],radius,name}=bed
        const heading=Math.atan2(x-tx,z-tz)
        for(const side of [0,-1,1]){
          const fps=60,dt=1/fps,offset=side*(radius-.08)
          const a=x+Math.cos(heading)*offset,b=z-Math.sin(heading)*offset
          const check=(ok,reason)=>{
            if(!ok)throw Error([name,fps,offset,reason,...p.toArray().map(v=>v.toFixed(3))].join(' '))
          }
          const tick=()=>{
            HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
            check(G.phase==='play'&&!r.loss&&!r.fallen&&!G.climb&&!frameErrorShown,'interrupted')
          }
          try{
            check(ty>y&&Math.abs(supportHeight(tx,tz,ty+.06,true)-ty)<.065,'unsupported ledge')
            check(Math.abs(supportHeight(a,b,y+.06,true)-y)<.065,'unsupported mat')
            p.set(a,y,b);player.group.position.copy(p)
            r.prevY=r.floor=y;r.airTime=r.wingsUntil=0
            G.grounded=true;G.climb=G.airJump=false
            G.jumpT=G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
            camYaw=camYawSm=heading
            tick();tick()
            check(!r.windFlight&&G.grounded,'standing launched')
            pressJump();tick()
            check(!G.grounded&&!r.windFlight&&G.vy>2&&G.vy<4.4,'first jump '+[G.grounded,G.vy,!!r.windFlight,r.airTime])
            let downhill=false
            for(let i=0;i<fps*1.65&&!r.windFlight;i++){
              if(G.vy<0)downhill=true
              tick()
            }
            check(downhill&&r.windFlight?.lift===bed&&G.vy>4,'no boost on contact')
            const impact=s.rebound
            keys.w=side!==0
            let peak=y
            for(let i=0;i<fps*3&&r.windFlight;i++){tick();peak=Math.max(peak,p.y)}
            check(peak>ty+.21,'blocked ascent, peak '+peak)
            check(!r.windFlight&&G.grounded&&Math.abs(p.y-ty)<.065&&Math.hypot(p.x-tx,p.z-tz)<.21,'missed target')
            keys.w=false
            for(let i=0;i<fps*.25;i++)tick()
            check(G.grounded&&!r.windFlight&&s.rebound===impact&&Math.abs(p.y-ty)<.065&&
              Math.hypot(p.x-tx,p.z-tz)<.39,'unstable or double rebound')
          }catch(e){issues.push(e.message)}finally{keys.w=false}
        }
      }
      return [n,s.beds.map(b=>b.name),issues]
    },n)
    if(data[2].length)failures.push(data)
    console.log('SPRING',JSON.stringify(data))
  }
  assert.deepEqual(failures,[])
  console.log('PASS all 21 spring pads, normal jump, descending contact, centre and both edges, stable landing at 60 FPS')
}

async function fanRoutes(p){
  await p.goto(base+'index.html?openExternalBrowser=1&freshCampaign=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  await openSolo(p)
  await p.evaluate(()=>runHeroes.select(0))
  await p.tap('#runSolo')
  await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
  for(let n=1;n<=20;n++){
    await p.evaluate(n=>{
      for(const release of [false,true]){
        const fps=60
        goMenu()
        window.routeSeed=12
        startTestCourse(n)
        const r=runState(),p=playerPos,dt=1/fps,vent=r?.journey?.vent
        function check(ok,msg){
          if(!ok)throw Error('Fan '+n+' '+(vent?.name||'')+' @'+fps+' FPS '+msg+' at '+p.toArray()+' '+JSON.stringify(vent))
        }
        check(r?.number===n&&r.explore&&!r.preview&&!r.team&&r.heroIndex===0&&vent?.name,'wrong setup')
        const [x,y,z]=vent.base,[tx,ty,tz]=vent.target
        check(ty>y&&Math.abs(supportHeight(tx,tz,ty+.06,true)-ty)<.065,'unsupported target')
        // Probe ground and body clearance before choosing an approach. Face
        // the platform if possible, otherwise come in from a free side.
        function approach(){
          const heading=Math.atan2(tz-z,tx-x)
          for(const turn of [0,2,-2,1,-1,3,-3,4]){
            const dx=Math.cos(heading+turn*Math.PI/4),dz=Math.sin(heading+turn*Math.PI/4)
            for(const distance of [.9,.84,1]){
              let clear=true
              for(let j=0;j<=12;j++){
                const d=distance*(1-j/12),a=x-d*dx,b=z-d*dz,h=supportHeight(a,b,y+.1,true)
                if(Math.abs(h-y)>.11||overheadCeiling(a,b,h)<h){clear=false;break}
                p.set(a,h,b)
                collide(p,WALK_RADIUS,h)
                if(Math.hypot(p.x-a,p.z-b)>.01||Math.abs(p.y-h)>.11){clear=false;break}
              }
              if(clear)return [x-distance*dx,z-distance*dz,distance]
            }
          }
        }
        const entry=approach()
        check(entry,'no clear run-up')
        const [a,b,distance]=entry
        // Only the starting point is placed. The fan must catch a grounded
        // runner and deposit them on the actual target without a jump input.
        p.set(a,supportHeight(a,b,y+.1,true),b)
        player.group.position.copy(p)
        r.prevY=r.floor=p.y;r.airTime=0
        G.grounded=true;G.climb=G.airJump=false
        G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        camYaw=camYawSm=Math.atan2(a-x,b-z)
        function tick(){
          HomeRun.beforeMove(dt);updatePlayer(dt);updateTimers(dt)
          check(G.phase==='play'&&!r.loss&&!r.fallen&&!G.climb&&!frameErrorShown,'interrupted')
        }
        keys.w=true
        try{
          for(let j=0;j<fps&&!r.windFlight;j++)tick()
          check(r.windFlight&&Math.hypot(p.x-x,p.z-z)<distance-.08,'did not walk onto fan from '+entry)
          if(release)keys.w=false
          let airborne=false
          for(let j=0;j<fps*4&&r.windFlight;j++){
            tick()
            if(!G.grounded&&p.y>y+.1)airborne=true
          }
          check(airborne&&r.windFlight===null&&G.grounded,'flight did not land')
          check(Math.hypot(p.x-tx,p.z-tz)<.2&&Math.abs(p.y-ty)<.07,'missed landing')
        }finally{keys.w=false}
        for(let j=0;j<fps*.25;j++)tick()
        check(!r.windFlight&&G.grounded&&Math.abs(p.y-ty)<.07&&Math.hypot(p.x-tx,p.z-tz)<.45&&
          Math.abs(supportHeight(p.x,p.z,p.y+.06,true)-p.y)<.065,'unstable landing')
      }
    },n)
  }
  console.log('PASS 20 fan routes from a walking start, release at take-off and hold to landing at 60 FPS')
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
    p.setDefaultTimeout(60000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:homeScript})
      if(file==='home-run-art.js')return r.fulfill({contentType:'text/javascript',body:artScript})
      return r.abort()
    })
    await p.addInitScript(()=>{
      window.checkOpenPassages=check=>{
        const r=runState(),s=r.journey
        check(s.count===3&&!r.boss.hp&&s.gates.length===1,'single boss entrance')
        const gates=r.doors||[]
        for(const [i,[name,x,y,z]] of r.spots.entries()){
          const pos=r.items[i].obj.position
          check(Math.hypot(x-pos.x,z-pos.z)<1e-5,'star anchor mismatch '+i)
          for(const [a,h,b] of gates){
            if(Math.abs(y-h)>1.2)continue
            check(Math.hypot(x-a,z-b)>=2.8-1e-6,'star near open gate '+[i,name,x,y,z,a,h,b])
          }
        }
      }
      // Sweep stars missed on the main route in short walk / landing
      // segments. Restore the last route position only to continue Home.
      window.walkTrailStars=(fps,frame,check,restore=false,skip=-1)=>{
        const r=runState(),p=playerPos,anchor=p.clone()
        const relics=(r.journey||r.house).keys
        check(r.spots.length===120&&r.items.length===120,'trail length')
        for(const [name,x,,z] of r.spots){
          check(relics.every((k,i)=>{
            const gap=r.number===1&&i===0?3.01:r.number===1&&i===2?2.78:2.58
            return Math.hypot(x-k.x,z-k.z)>=gap-1e-6
          }),'star near relic '+[name,x,z])
          check(Math.hypot(x-r.checkpoint[0],z-r.checkpoint[2])>=2.18-1e-6,'star near spawn '+[name,x,z])
        }
        let walks=0,drops=0
        function walk(x,z,seconds,stop=()=>false){
          keys.w=true
          for(let i=0;i<seconds*fps&&G.phase==='play'&&!stop();i++){
            camYaw=camYawSm=Math.atan2(p.x-x,p.z-z)
            frame()
          }
          keys.w=false
        }
        // Segment starts use the level's own surfaces. Never set a pickup
        // flag, alter the star count or warp inside a star's contact volume.
        function place(x,y,z,grounded){
          p.set(x,y,z);player.group.position.copy(p)
          r.prevY=r.floor=y;r.airTime=0
          G.grounded=grounded;G.climb=G.airJump=false
          G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        }
        for(const [i,[name,x,y,z]] of r.spots.entries()){
          const taken=()=>r.items[i].taken
          if(i===skip||taken())continue
          check(Math.abs(supportHeight(x,z,y+.06,true)-y)<.065,'no surface '+name)
          // The approach must begin outside reach. Try valid landings on
          // multiple sides of posts, rails and narrow window ledges.
          const reach=r.heroIndex===0 ? .9 : .56
          for(let side=0;side<8&&!taken();side++){
            const a=x+(reach+.08)*Math.cos(side*Math.PI/4),b=z+(reach+.08)*Math.sin(side*Math.PI/4)
            if(Math.abs(a)>ROOM.x-.16||Math.abs(b)>ROOM.z-.16)continue
            const h=supportHeight(a,b,y+.11,true)
            if(Math.abs(h-y)>.12)continue
            place(a,h,b,true)
            walk(x,z,.38,taken)
            if(taken())walks++
          }
          // Land from above on isolated platforms. Allow an offset in case
          // an enemy under the landing point bounces the player back up.
          if(!taken()){
            for(const [dx,dz] of [[0,0],[.38,0],[-.38,0],[0,.38],[0,-.38]]){
              if(Math.abs(supportHeight(x+dx,z+dz,y+.06,true)-y)>.065)continue
              place(x+dx,y+.68,z+dz,false)
              for(let j=0;j<fps*.55&&!taken();j++)frame()
              if(taken())break
            }
            drops++
          }
          check(taken(),'approach '+name)
          check(r.time<r.magnetUntil||Math.hypot(p.x-x,p.z-z)<=reach+1e-6,'star collected out of reach '+name)
        }
        if(restore&&G.phase==='play')place(anchor.x,anchor.y,anchor.z,true)
        return {walks,drops}
      }
    })
    await p.addInitScript(()=>{
      // Each route starts an independent campaign, even after the previous
      // frame-rate pass filled all of its branch records.
      if(new URLSearchParams(location.search).has('freshCampaign'))localStorage.clear()
      localStorage.setItem('hideSeekName','測試小白')
      localStorage.setItem('homeRun.hero.測試小白','0')
      localStorage.setItem('homeRun.1',JSON.stringify({won:true,stars:5,seconds:4.5}))
      localStorage.setItem('hideSeekMaps.v2',JSON.stringify({selected:'office2'}))
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      // Advance the game only when asked. The browser still handles actual touch events and layout.
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    if(['1','drop'].includes(process.env.SUPPLIES_ONLY)){
      await supplyRoutes(p,process.env.SUPPLIES_ONLY==='drop')
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.SPRINGS_ONLY==='1'){
      await springRoutes(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.FAN_ONLY==='1'){
      await fanRoutes(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.TRUCK_ONLY==='1'){
      await truckRoutes(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.SPAWN_ONLY==='1'){
      await safeStarts(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.SECRET_ONLY==='1'){
      await secretRoutes(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.GATE_ONLY==='1'){
      await hqLastStar(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.ROAM_ONLY==='1'){
      await hqLastStar(p)
      await formalRoutes(p)
      assert.deepEqual(errors,[])
      return
    }
    if(process.env.HOME_ONLY==='1'){
      await freeHome(p)
      await formalRoutes(p,true)
      assert.deepEqual(errors,[])
      return
    }
    await p.goto(base+'index.html?openExternalBrowser=1&classicRun=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    assert.doesNotMatch(await p.textContent('#runBest'),/過關/)
    await openSolo(p)
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.evaluate(()=>{
      window.frames1=(count,dt=1/60)=>{
        for(let i=0;i<count;i++){
          // Sample once so a host scheduling pause between these two reads
          // cannot turn a fixed 30/60 Hz input into a 50 ms physics frame.
          const clock=performance.now,now=clock.call(performance)
          performance.now=()=>now
          try{lastT=now-dt*1000;animate()}finally{performance.now=clock}
          if(frameErrorShown)throw Error($('err').textContent)
        }
      }
      window.put=(x,y,z)=>{
        playerPos.set(x,y,z);player.group.position.copy(playerPos)
        G.grounded=true;G.climb=false;G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        runState().prevY=y
      }
      window.jumpFinish=(fps=60)=>{
        const r=runState(),base=r.arch.position,pad=r.finishPad,p=playerPos
        const info=()=>[r.number,fps,p.toArray(),pad.x,pad.y,pad.z,G.phase,r.flagScore,r.lives].join(' ')
        // On short roofs, land on the runway first and walk back to the
        // sweet spot. Only real movement is used to line up the last jump.
        const axis=Math.abs(pad.x-base.x)>.5?'x':'z'
        const key=(axis,delta)=>axis==='x'?delta>0?'d':'a':delta>0?'s':'w'
        const step=(n=1)=>frames1(n,1/fps)
        keys.w=keys.s=keys.a=keys.d=false
        // A drop from the last ledge can already have hit the mat. Steer
        // clear of it, land on the runway, then line up for full points.
        if(r.flagFlight?.spring){
          const dir=Math.sign(base[axis]-pad[axis]),toward=key(axis,dir)
          for(let i=0;i<fps*2&&!G.grounded;i++){
            keys[toward]=(p[axis]-pad[axis])*dir<.63
            step()
          }
          keys[toward]=false
        }
        if(r.pole||G.phase!=='play'||!G.grounded||Math.abs(p.y-base.y)>.03)
          throw Error('Invalid approach '+info())
        step(Math.ceil(.26*fps))
        for(const a of [axis==='x'?'z':'x',axis]){
          const delta=pad[a]-p[a],button=key(a,delta)
          if(Math.abs(delta)<.09)continue
          keys[button]=true
          for(let i=0;i<2*fps&&(pad[a]-p[a])*Math.sign(delta)>.09;i++)step()
          keys[button]=false
          step(Math.ceil(.26*fps))
        }
        const guardians=['tickcat','iron','hulk','thor','totem1','franky','goku','piccolo','chrollo','akaza','muzan']
        if(!!r.boss!==(r.number>=5))throw Error('Incorrect boss course '+info())
        if(r.boss){
          const b=r.boss
          const limbs=b.obj.children.filter(m=>m.userData.bossJoint)
          if(limbs.length<2||!limbs.some(m=>!m.userData.bossJoint.step)||b.hasStep!==(r.number>=10))
            throw Error('Missing boss joints '+b.name+' '+info())
          const initial=limbs.map(m=>m.quaternion.clone()),moved=new Set()
          if(r.number<10){
            const id=['glutton','mech','martial','mech','overlord'][r.number-5]
            if(b.obj.userData.runFigure!==id||b.max!==r.number*8||!b.obj.visible||!b.glow.length)
              throw Error('Wrong classic boss or HP '+id+' '+info())
          }else{
            const id=guardians[r.number-10]
            if(r.number===19&&(r.name!=='無限列車'||b.name!=='猗窩座'))
              throw Error('Wrong train boss '+b.name+' '+info())
            if(r.number===20){
              if(r.name!=='無限城'||b.name!=='無慘')throw Error('Wrong castle boss '+b.name+' '+info())
              const aura=b.obj.children.find(m=>m.userData.runAura)
              if(!aura?.material.transparent||aura.material.opacity!==.3||aura.material.depthWrite||aura.castShadow)
                throw Error('Castle boss aura lost transparency '+info())
            }
            if(b.obj.userData.runFigure!==id||b.max!==[80,80,88,96,104,112,120,136,152,176,200][r.number-10])
              throw Error('Wrong character or HP '+id+' '+info())
            const local=new THREE.Box3().setFromObject(b.obj,true)
            const size=local.getSize(new THREE.Vector3())
            if(!(size.y>1.8&&size.y<2.1&&size.x>.4&&size.z>.2&&b.obj.visible&&b.glow.length))
              throw Error('Incomplete model '+id+' '+size.toArray())
          }
          if(r.arch.visible||pad.obj.visible||HomeRun.nearPole||!b.active||b.hp!==b.max)
            throw Error('Boss gate missing '+info())
          let count=0
          // Twice as many successful hits with the same firing cooldown.
          for(let i=0;i<fps*140&&b.hp;i++){
            if(b.impact&&b.impact-r.time<.38&&G.grounded)pressJump()
            if(G.grounded&&r.time>=r.fireAt){
              const aim=b.obj.position.clone()
              aim.y+=.72
              camYaw=Math.atan2(p.x-aim.x,p.z-aim.z)
              eyeTilt=.23
              HomeRun.view(2);camera.updateMatrixWorld(true)
              const pixel=aim.project(camera)
              if(Math.abs(pixel.x)>.97||Math.abs(pixel.y)>.97)throw Error('Boss offscreen '+info())
              HomeRun.aimAt((pixel.x+1)*innerWidth/2,(1-pixel.y)*innerHeight/2)
              if(HomeRun.fire())count++
            }
            step()
            limbs.forEach((m,k)=>{if(initial[k].angleTo(m.quaternion)>.08)moved.add(k)})
            if(r.loss||r.pole||G.phase!=='play')throw Error('Boss contact '+info())
          }
          if(moved.size!==limbs.length)throw Error('Frozen boss limb '+b.name+' '+info())
          if(b.hp||count<b.max||b.obj.visible||b.marker.visible||!r.arch.visible||!pad.obj.visible)throw Error('Boss not defeated '+info()+' hp='+b.hp+' shots='+count)
          $('runRecenter').click()
          for(let j=0;j<fps&&!G.grounded;j++)step()
          step(Math.ceil(.27*fps))
        }
        if(!HomeRun.springReady||!G.grounded||Math.hypot(p.x-pad.x,p.z-pad.z)>.21)
          throw Error('Missed pad '+info())
        const button=key(axis,base[axis]-pad[axis])
        pressJump()
        if(r.flagFlight?.spring||G.vy>4.3||G.grounded)throw Error('Spring on button press '+info())
        for(let i=0;i<fps&&!r.flagFlight?.spring;i++)step()
        if(!r.flagFlight?.spring||r.pole||r.flagScore||G.phase!=='play')
          throw Error('No rebound on landing '+info())
        keys[button]=true
        for(let n=0;n<1.5*fps&&G.phase==='play';n++){
          step()
          if(G.climb||G.airJump)throw Error('Flag jump unexpectedly rearmed '+info())
        }
        keys[button]=false
        if(!G.won||G.phase!=='end'||r.flagScore!==5000||p.y-base.y<3.60||
          Math.abs(Math.hypot(p.x-base.x,p.z-base.z)-.34)>.002)
          throw Error('Did not touch the top of the flag '+info())
      }
      // Observe both effects frame by frame, including the last life.
      window.checkLoss=(kind,fps=60)=>{
        const r=runState(),lives=r.lives-1,stars=r.stars,body=player.group
        const hit=kind==='hit',notice=$('runFall'),frame=()=>frames1(1,1/fps)
        if(hit){
          const foe=r.foes.find(f=>f.obj.visible)
          r.immunity=0
          put(foe.obj.position.x,foe.y,foe.obj.position.z)
          frame()
        }else{
          for(let i=0;i<2*fps&&!HomeRun.falling;i++)frame()
        }
        keys.d=false
        if(!HomeRun[kind])throw Error("Never entered "+kind+" state at "+playerPos.toArray())
        const y=body.position.y,scale=body.scale.y
        let count=0,moved=false,vanished=false,shown=false
        while(HomeRun[kind]&&count<fps*2){
          if(G.phase!=='play'||r.lives!==lives||r.stars!==stars||!$('endWrap').classList.contains('hidden')||
              HomeRun[hit?'falling':'hit']||notice.classList.contains('hit')!==hit)
            throw Error("Competing state during "+kind+" "+[G.phase,r.lives,r.stars,notice.className])
          if(!body.visible||body.scale.y<scale*.8)vanished=true
          if(body.visible&&(hit?body.position.y>y+.05:body.position.y<y-.1))moved=true
          if(!notice.hidden&&/−1\s*命/.test(notice.textContent))shown=true
          frame()
          count++
        }
        if(count<fps*.36||HomeRun.hit||HomeRun.falling||!shown||!moved||!vanished)
          throw Error("Missing death effect "+JSON.stringify({kind,count,fps,shown,moved,vanished}))
        if(r.lives!==lives||r.stars!==stars||G.phase!==(lives?'play':'end')||!notice.hidden)
          throw Error("Bad "+kind+" result "+[G.phase,r.lives,r.stars])
        if(lives&&(!body.visible||!G.grounded||Math.hypot(...r.checkpoint.map((v,i)=>v-playerPos.getComponent(i)))>.01))
          throw Error("Missed checkpoint respawn "+playerPos.toArray())
      }
    })
    const tap=async id=>p.tap('#'+id)
    // Every selectable course must have an input-only route to the top at each requested frame rate.
    // Keep fixed-position contact checks separate from these full playthroughs.
    const traverse=async (fps,branch='direct')=>p.evaluate(({fps,branch})=>{
      const r=runState(),p=playerPos
      const initialLives=r.lives,initialScore=r.score
      const landed=new Set()
      const info=()=>[...p.toArray().map(n=>n.toFixed(2)),r.stars,r.lives,r.at,G.phase,$("runTip").textContent].join(" ")
      const advance=(n=1)=>{
        frames1(n,1/fps)
        // Finishing by double-jumping over a broken moving platform is not a landing test.
        if(G.grounded)for(const {box} of r.slides){
          if(Math.abs(p.y-box.maxY)<.01&&p.x>=box.minX&&p.x<=box.maxX&&p.z>=box.minZ&&p.z<=box.maxZ)
            landed.add(box)
        }
        const extra=Math.floor((r.credit+r.stars)/20)+Math.floor(r.score/10000)-Math.floor(initialScore/10000)
        if(r.lives!==initialLives+extra)throw Error("Unexpected hit or bonus "+info())
      }
      const go=(key,goal,action)=>{
        if(r.pole)throw Error('Pole activated before jumping '+info())
        const axis=key==='w'||key==='s'?'z':'x',dir=key==='a'||key==='w'?-1:1
        keys[key]=true
        if(action==='jump')pressJump()
        if(action==='climb')pressClimb()
        let left=Math.ceil((2+Math.abs(goal-p[axis]))*fps)
        while((goal-p[axis])*dir>.012&&G.phase!=='end'){
          if(!left--)throw Error("Stopped short of "+key+" "+goal+" "+info())
          advance()
        }
        keys[key]=false
      }
      const rest=()=>advance(Math.ceil(.30*fps))
      const bounce=()=>{
        if(!G.grounded)throw Error('Walk triggered trampoline '+info())
        pressJump()
        if(G.vy<=0||G.vy>4.3)throw Error('Expected ordinary jump '+info())
        for(let n=0;n<fps;n++){
          const vy=G.vy
          advance()
          if(vy<0&&G.vy>5)return
        }
        throw Error('Missing trampoline impact '+info())
      }
      // Aim via the same screen point as a tap. Only this test player knows
      // the route and enemy positions. No shot is given a target by the game.
      const fire=(index,tilt=.30)=>{
        const before=r.shotKills
        const f=index===undefined?r.foes.filter(f=>f.obj.visible).sort((a,b)=>
          a.obj.position.distanceToSquared(p)-b.obj.position.distanceToSquared(p))[0]:r.foes[index]
        if(!f?.obj.visible)throw Error("No foe "+index+" "+info())
        const layers=f.cracked
        const aim=f.obj.position.clone(),d=aim.distanceTo(p)
        const pace=1.9+.12*Math.max(0,r.difficulty-2)
        aim[f.axis]+=Math.cos(r.time*pace)*pace*f.range*Math.max(0,d/48-1/fps)
        const board=r.slides.find(s=>s.riders.includes(f))
        if(board){
          const flight=Math.max(0,(d-.55)/48)
          aim[board.axis]+=board.amp*(Math.sin((r.time+flight)*board.rate)-Math.sin(r.time*board.rate))
        }
        aim.y+=.32
        camYaw=Math.atan2(p.x-aim.x,p.z-aim.z)
        eyeTilt=tilt
        HomeRun.view(2)
        camera.updateMatrixWorld(true)
        const pixel=aim.clone().project(camera)
        if(Math.abs(pixel.x)>.96||Math.abs(pixel.y)>.96)throw Error('Offscreen target '+info()+' '+pixel.toArray())
        HomeRun.aimAt((pixel.x+1)*innerWidth/2,(1-pixel.y)*innerHeight/2)
        if(!HomeRun.fire())throw Error('Could not shoot '+info())
        const shot=r.shots[0]
        $('runRecenter').click()
        advance(Math.ceil(fps*.35))
        if(f.armored&&layers<2){
          if(!f.obj.visible||f.cracked!==layers+1||r.shotKills!==before)throw Error('Armor hit '+info()+' index '+index)
          return fire(index,tilt)
        }
        if(r.shotKills!==before+1)throw Error('Missed shot '+info()+' '+JSON.stringify({index:r.foes.indexOf(f),aim,from:shot.from,dir:shot.dir,travel:shot.travel,blocked:shot.blocked}))
      }
      // Watch a full crossing if necessary. Time a jump for the marked lane,
      // ride until lined up with the next landing, and never warp the player.
      const approach=(i,ahead)=>{
        const s=r.slides[i]
        let left=Math.ceil(fps*2*Math.PI/s.rate)
        while(Math.abs(s.amp*Math.sin((r.time+ahead)*s.rate))>.044){
          if(!--left)throw Error('Board did not approach '+info())
          advance()
        }
      }
      const ride=(i,target)=>{
        const s=r.slides[i]
        let left=3*fps
        while(!G.grounded&&left--)advance()
        advance()
        if(!landed.has(s.box)||r.items[s.item].obj.visible)
          throw Error('Did not land and collect on board '+i+' '+info()+' centre '+s.obj.position[s.axis])
        while(Math.abs(p[s.axis]-(target??s.origin))>.05){
          if(--left<=0||!G.grounded)throw Error('Missed departure '+i+' '+info())
          advance()
        }
      }
      const climbUp=()=>{
        pressClimb()
        if(!G.climb)throw Error('Could not grab wall '+info())
        keys.w=true
        for(let i=0;i<fps*16&&G.climb;i++)advance()
        keys.w=false;rest()
      }
      const checkpoint=n=>{if(r.at!==n)throw Error("Missed checkpoint "+n+" "+info())}
      if(r.number===1){
        if(branch==='pans'){
          go('s',27.67);rest()
          go('d',8.92);rest()
          go('s',28.07);go('s',28.87,'jump');rest()
          go('w',28.39);go('w',26.24,'jump');rest()
          go('d',10.44);rest()
          go('w',25.85);go('w',23.19,'jump');go('w',20.4,'jump');go('w',17.78,'jump');go('w',10.3,'jump');rest()
          if(r.items[9].obj.visible||!G.grounded||Math.abs(p.y-3.98)>.03)throw Error("Pan shortcut "+info())
          return info()
        }
        // Cross the kitchen bar and dining table before turning toward the living room.
        go('w',25);go('w',22.40,'jump');go('w',19.60,'jump');go('w',10.34);rest()
        checkpoint(1)
        if(branch.startsWith('stairs')){
          go('d',-2.10);go('d',.12,'jump');go('d',3.20,'jump');go('d',6.20,'jump');go('d',10.60,'jump');rest()
          if(branch==='stairsJump'){
            // A double jump skips a tread. Previously we lost a life just above the arrow.
            go('w',5.55);go('w',4.82,'jump');go('w',2.12,'jump');rest()
            if(!G.grounded||Math.abs(p.y-.76)>.03)throw Error('Missed arrow step '+info())
            go('a',6.05);rest();go('w',.10);rest()
          }else if(branch==='stairsWalk'){
            // Walk past the arrow to the lower landing and turn left without jumping.
            go('w',.12);rest()
            if(!G.grounded)throw Error('Missed lower landing '+info())
            go('a',6.05);rest()
          }else{
            go('w',2.80);rest();go('a',8.90);go('a',6.72,'jump');rest();go('w',.10,'jump');rest()
          }
        }else{
          if(branch==='entry'){
            go('w',4.36);rest();go('a',-7.95);go('a',-9.55,'jump');rest()
            go('w',2.65);rest();go('a',-11.74,'jump');rest();go('w',.26);rest()
          }else{
            go('w',.10);rest()
          }
          go('d',1.00);go('d',3.62,'jump');go('d',5.80,'jump');rest()
        }
        if(branch==='entry'||branch.startsWith('stairs')){
          if(r.items[branch==='entry'?8:9].obj.visible||!G.grounded||Math.abs(p.y-1.48)>.01)
            throw Error('Missed '+branch+' pickup or living room landing '+info())
          if(branch==='stairsWalk'){
            // Both bottom treads must be safe, but stepping off the far edge still costs one life.
            go('d',11.20);rest();go('w',-1.50);rest()
            if(!G.grounded||p.z>=-1.4)throw Error('Missed bottom tread '+info())
            // Turning at the very end should also connect to the pad bridge.
            go('w',-1.95);rest();go('a',6.05);rest()
            if(!G.grounded||Math.abs(p.y-1.48)>.01)throw Error('Gap at late turn '+info())
            go('d',11.20);rest()
            keys.w=true
            checkLoss('falling',fps)
            keys.w=false
          }
          return info()
        }
        go('w',-3.15);rest()
        bounce()
        go('w',-5.34);rest()
        go('a',-3.27);rest()
        checkpoint(2)
        go('w',-6.85);go('w',-9.64,'jump');go('w',-12.49,'jump');go('w',-14.87,'jump');rest()
        checkpoint(3)
        if(branch==='sofa'){
          fire(1)
          go('w',-18.06);rest()
          go('d',1.32);rest()
          go('w',-21.86);rest()
          go('d',2.89);rest();go('w',-22.58);go('w',-26.02,'jump');rest()
          go('d',4.54);go('d',6.24,'jump');rest()
          go('w',-27.04);go('w',-27.86,'climb');rest()
          go('w',-29.28,'jump');rest()
          // Land beside the pole, walk around it, and run up from the front of the platform.
          go('a',2.83);go('a',1.40,'jump');rest()
          go('s',-27.01);rest();go('a',.65);rest()
        }else{
          go('d',-.88);go('d',1.45,'jump');go('d',4.12,'jump');go('d',6.39,'jump');rest()
          go('w',-16.20);go('w',-17.65,'climb');rest()
          checkpoint(4)
          fire(2)
          go('a',6.00);rest()
          go('w',-22.99);rest()
          go('a',5.79);go('a',3.03,'jump');go('a',.69,'jump');rest()
        }
        go('w',-27.26)
      }else if(r.number===2){
        // Number keys, ruler, copier trampoline, filing wall and moving trays.
        go('w',-.95);go('w',-3.60,'jump');go('w',-6.50,'jump');go('w',-8.60,'jump');rest()
        checkpoint(1)
        go('a',-6.90);rest()
        go('w',-9.84);rest()
        bounce()
        go('w',-14);go('w',-15.29,'climb');rest()
        checkpoint(2)
        go('d',-6.15);go('d',-3.17,'jump');go('d',-.23,'jump');go('d',2.34,'jump');rest()
        go('w',-18.62);go('w',-22.38,'jump');rest()
        checkpoint(3)
        go('a',1.54);go('a',-1.24,'jump');go('a',-4.18,'jump');go('a',-6.10,'jump');rest()
        go('w',-28.87);rest();fire(3)
        go('d',-5.98);go('d',-3.22,'jump');go('d',-.78,'jump');rest()
        go('w',-30.54)
      }else if(r.number===3){
        go('w',4.95);go('w',3.23,'jump');rest()
        go('w',2.73);rest();climbUp();go('w',.11);rest();rest()
        checkpoint(1);fire()
        go('d',-10.61);go('d',-9.55,'jump');go('d',-8.26,'jump');rest();rest();rest();checkpoint(2);fire()
        go('d',-2.54);rest();fire();go('d',1.72);rest();fire()
        go('d',7.76);rest();checkpoint(3)
        go('w',-4.60);rest();fire()
        go('d',8.42);go('d',10.71,'jump');rest()
        go('d',11.44);go('d',13.22,'jump');rest()
        go('w',-7.24);go('w',-8.95,'jump');rest();checkpoint(4)
        go('a',9.82);go('a',8.18,'jump');rest();go('a',7.54)
      }else if(r.number===4){
        go('w',6.31);rest()
        go('a',12.16);go('a',9.77,'jump');rest();checkpoint(1);fire()
        go('w',3.66);rest();go('a',9.18);go('a',7.92,'jump');rest()
        go('a',7.47);go('a',6.11,'jump');rest()
        go('w',2.69);rest();fire();go('w',1.10);rest();checkpoint(2)
        go('a',5.16,'jump');rest();go('w',.1,'jump');rest();fire()
        go('a',3.15,'jump');rest();go('a',2.55);go('a',.29,'jump');rest();fire()
        go('a',-1.01);go('a',-3.26,'jump');rest()
        go('a',-4.13);go('a',-5.88,'jump');rest();rest();checkpoint(3)
        go('w',-3.47);rest();fire();go('a',-6.55);go('a',-7.70,'jump');rest();fire()
        go('a',-8.20);go('a',-9.49,'jump');rest();rest();checkpoint(4)
        go('w',-6.08);rest();go('a',-9.97);rest();climbUp();go('a',-10.92);rest()
        go('a',-11.62,'jump');go('a',-13.10,'jump');rest();rest();go('w',-7.81)
      }else if(r.number===5){
        // Across both rows of vendor roofs, turning twice at the rear stalls.
        go('w',5.61);fire()
        go('w',4.90);go('w',2.26,'jump');rest();fire()
        go('w',1.28);go('w',-1.37,'jump');rest();checkpoint(1);fire()
        go('w',-2.34);go('w',-5.02,'jump');rest()
        go('w',-6.11);rest();climbUp();go('w',-7.82);rest();checkpoint(2);go('a',4.13);rest();fire(3,-.4)
        go('a',1.93,'jump');rest();rest();fire()
        go('a',1.08);go('a',-.3,'jump');go('a',-2.02,'jump');rest();rest()
        go('a',-2.95);go('a',-5.56,'jump');rest();checkpoint(3)
        go('s',-7.29);go('s',-5.02,'jump');rest();fire()
        go('s',-4.13);go('s',-1.41,'jump');rest();checkpoint(4);fire()
        go('s',-.51);go('s',2.24,'jump');rest()
        go('s',3.11);go('s',5.42,'jump')
      }else if(r.number===6){
        // Courtyard stairs, west wall, terracotta roofs and the bell arcade.
        go('w',8.1);go('w',6.25,'jump');rest();fire()
        go('w',5.72);go('w',3.33,'jump');rest()
        go('d',-9.02);rest();go('w',-.73);rest();checkpoint(1);fire()
        go('w',-1.04);go('w',-2.01,'jump');go('w',-3.88,'jump');rest()
        go('a',-9.43);go('a',-10.7,'jump');rest()
        go('a',-10.99);rest()
        climbUp();fire()
        go('a',-12.18);rest();go('w',-5.82);fire()
        go('w',-6.12);go('w',-8.18,'jump');rest()
        go('d',-11.22);fire();go('d',-11);go('d',-10.1,'jump');go('d',-7.8,'jump');rest()
        go('d',-5.59);rest();checkpoint(2)
        go('s',-6.55);rest();fire()
        go('d',-4.29);rest();go('s',-5.97);go('s',-3.76,'jump');rest()
        go('d',-1.7);go('d',.19,'jump');rest();fire()
        go('d',.74);go('d',1.77,'jump');go('d',3.34,'jump');rest()
        go('d',6.12);rest();checkpoint(3);fire(7,-.38)
        go('d',6.62);go('d',8.73,'jump');advance(Math.ceil(fps*.72));checkpoint(4)
        go('w',-4.25);go('w',-6.05,'jump');rest()
        // Hold the firing line on landing so we can dodge the opening strike.
        go('w',-6.38);go('w',-7.30,'jump');go('w',-8.05,'jump');rest();rest()
      }else if(r.number===7){
        // Shop roofs, station, bus lane, west deck, taxi and a real 101 wall climb.
        go('w',6.56);fire();go('w',5.07);go('w',3.38,'jump');rest();fire()
        go('w',2.83);go('w',1.65,'jump');go('w',.13,'jump');rest()
        go('w',-1.54);fire();go('w',-1.64);go('w',-2.67,'jump');go('w',-5.30,'jump');rest()
        checkpoint(1);fire();go('a',11.62);go('a',8.18,'jump');rest()
        go('s',-2.31);fire();go('s',2.05);fire();go('s',5.06);rest();checkpoint(2)
        go('a',6.23);go('a',4.79,'jump');rest();fire()
        go('a',4.26);go('a',2.89,'jump');rest()
        go('s',5.97);rest();checkpoint(3)
        go('a',2.23);go('a',-.37,'jump');rest();fire()
        go('a',-1.06);go('a',-3.11,'jump');rest()
        go('w',5.69);rest()
        go('a',-4.00);go('a',-5.1,'jump');go('a',-7.62,'jump');rest();fire()
        go('w',2.14);rest();checkpoint(4)
        go('d',-6.32);go('d',-4.04,'jump');rest()
        go('s',2.64);rest();go('d',-3.57);go('d',-2.54,'jump');go('d',-1.23,'jump');rest()
        go('w',2.05);rest();checkpoint(5)
        climbUp()
        go('w',.24)

      }else if(r.number===8){
        go('w',7.71);rest();fire(0)
        go('w',7.41);go('w',6.12,'jump');go('w',4.66,'jump');rest();rest();fire(1)
        go('w',3.95);go('w',2.88,'jump');go('w',1.55,'jump');rest();go('w',-1.22);rest()
        checkpoint(1);fire(2)
        go('a',12.82);go('a',11.62,'jump');go('a',10.22,'jump');rest();rest();fire(3)
        go('a',9.34);go('a',8.22,'jump');go('a',6.47,'jump');rest();rest();checkpoint(2)
        go('s',-1.25);rest()
        climbUp();fire(4)
        go('s',1.21);rest();checkpoint(3)
        go('a',4.85);rest();rest();fire(5,-.27)
        go('a',4.32);go('a',2.34,'jump');rest();fire(6,-.26)
        go('a',1.84);go('a',.12,'jump');rest();fire(7)
        go('a',-.52);go('a',-2.23,'jump');rest()
        go('a',-2.87);go('a',-4.73,'jump');rest();checkpoint(4);fire(8)
        go('w',-6.11);rest();fire(9)
        go('a',-5.49);go('a',-7.18,'jump');rest()
        go('a',-7.93);go('a',-9.89,'jump');rest();checkpoint(5)
        go('a',-11.23);rest();go('w',-6.87);go('w',-7.95,'jump');rest();rest()
        go('a',-12.76)
      }else if(r.number===9){
        go('a',12.46);rest();fire(0)
        go('a',10.63,'jump');rest();fire(1)
        go('a',9.91);go('a',7.96,'jump');rest();checkpoint(1);fire(2)
        go('a',7.12);go('a',5.85,'jump');go('a',4.63,'jump');rest();rest()
        go('w',7.84);go('w',6.16,'jump');rest();go('w',4.84);rest();fire(3)
        go('w',1.98);rest();checkpoint(2);fire(4)
        go('a',1.29);rest()
        climbUp();checkpoint(3)
        go('a',-.75);rest();fire(5,-.50)
        go('a',-2.05,'jump');rest();rest();go('a',-4.49);rest();fire(6);fire(7)
        go('w',-5.99);rest();checkpoint(4);fire(8)
        go('a',-5.23);go('a',-6.51,'jump');go('a',-7.76,'jump');rest();rest()
        checkpoint(5);fire(9);go('w',-6.81);go('w',-8.30,'jump');rest();rest();fire(10)
        go('a',-8.76);go('a',-10.20,'jump');rest();rest()
        go('a',-10.94);go('a',-12.56,'jump');rest();rest();go('a',-13.25)
      }else if(r.number===10){
        go('w',21.19);rest();fire(0);go('w',19.18,'jump');rest();fire(1)
        go('w',18.48);go('w',16.65,'jump');rest();fire(2)
        go('w',15.93);go('w',14.18,'jump');rest();checkpoint(1);fire(3)
        go('w',11.49);go('w',9.3,'jump');rest();fire(4)
        go('w',8.73);go('w',6.81,'jump');rest();checkpoint(2);fire(5);go('w',3.17);rest();fire(6)
        go('w',.04);rest();checkpoint(3);go('w',-.65);rest();climbUp()
        go('w',-3.07);rest();checkpoint(4);fire(7)
        go('w',-5.47);rest();fire(8);go('w',-6.28);go('w',-8.26,'jump');rest()
        go('w',-8.88);go('w',-10.97,'jump');rest();checkpoint(5);fire(9)
        approach(0,1.06);go('w',-11.68);go('w',-13.67,'jump');rest();ride(0)
        fire(10);go('w',-14.18);go('w',-16.27,'jump');rest()
        go('w',-16.80);go('w',-19.02,'jump');rest();fire(11);go('w',-22.31)
      }else if(r.number===11){
        go('w',3.62);rest();fire(0);fire(1)
        go('w',2.29,'jump');rest();rest()
        go('w',.76,'jump');rest();rest();fire(2)
        go('w',.39);go('w',-1.29,'jump');rest();rest()
        go('a',-8.51);rest();checkpoint(1)
        go('w',-1.88);go('w',-3.55,'jump');rest()
        go('w',-5.92);rest();checkpoint(2);fire(3);fire(4)
        go('d',-1.48);rest()
        climbUp();checkpoint(3)
        go('d',2.06);rest();rest();fire(5,-.38);go('d',4.92);rest();fire(6,-.22)
        go('d',8.50);rest();checkpoint(4)
        go('s',-3.79);rest();fire(7)
        go('s',-3.25);go('s',-1.97,'jump');go('s',-1.04,'jump');rest();rest();fire(8)
        go('a',8);go('a',6.32,'jump');rest();checkpoint(5);fire(9)
        go('a',5.69);go('a',3.80,'jump');rest();fire(10)
        go('a',3.03);go('a',1.89,'jump');go('a',.98,'jump');rest();rest();rest();checkpoint(6);fire(11,-.13)
        go('s',-.08);go('s',1.18,'jump');go('s',2.08,'jump');rest();rest();rest()
        go('s',2.61);go('s',3.67,'jump');go('s',4.72,'jump');rest();rest();rest()
        go('s',5.78)
      }else if(r.number===12){
        go('w',3.70);rest();fire(0)
        go('d',-6);rest();fire(1)
        go('w',3.32);go('w',2.06,'jump');go('w',.92,'jump');rest();rest();rest();fire(2)
        go('w',.47);go('w',-.74,'jump');go('w',-1.47,'jump');rest();rest();checkpoint(1);fire(3)
        go('a',-6.91);rest();fire(4)
        go('w',-3.49);go('w',-4.72,'jump');go('w',-5.83,'jump');rest();rest();rest();checkpoint(2);fire(5);fire(6)
        go('d',-5.84);go('d',-4.05,'jump');rest();rest()
        go('d',-1.76);rest();climbUp();checkpoint(3)
        go('d',1);go('d',3.06,'jump');rest();rest();rest();fire(7,-.27);fire(8,-.27)
        go('d',4.75);go('d',6.98,'jump');rest();checkpoint(4);fire(9)
        go('s',-5.76);go('s',-4.51,'jump');go('s',-3.36,'jump');rest();rest();rest();fire(10)
        go('s',-1.66);rest();go('a',5.79);rest();checkpoint(5);go('s',-1.28);rest();fire(11,-.31)
        go('s',-1.3);go('s',.68,'jump');rest();rest();fire(12)
        go('s',1.16);go('s',2.41,'jump');go('s',3.56,'jump');rest();rest();checkpoint(6)
        go('d',8.56)

      }else if(r.number===13){
        go('w',5.12);fire(0);fire(1)
        go('w',3.34,'jump');rest();go('a',-7.25);rest();fire(2)
        go('w',2.87);go('w',.79,'jump');rest();checkpoint(1);fire(3);fire(4)
        go('w',-.53);go('w',-1.68,'jump');go('w',-4.14,'jump');rest();checkpoint(2);fire(5)
        go('d',-5.31);fire(13);go('d',-3.42,'jump');rest();go('s',-2.69);rest();checkpoint(3)
        go('d',-1.67);rest();climbUp();fire(6);fire(7)
        go('d',-.06,'jump');rest();go('d',1.16);go('d',3.39,'jump');rest();checkpoint(4);fire(8)
        go('w',-3.25);go('w',-4.33,'jump');go('w',-5.84,'jump');rest();rest();fire(9);fire(10)
        go('d',4.15);go('d',5.92,'jump');rest();go('d',6.33);go('d',7.52,'jump');rest();go('d',7.96)
      }else if(r.number===14){
        go('w',9.14);fire(0);fire(11)
        go('w',7.46);fire(1);go('w',7.27);go('w',5.92,'jump');go('w',2.66,'jump');rest();checkpoint(1)
        fire(2);fire(3);go('a',-2.60);rest()
        go('a',-3.12);go('a',-4.91,'jump');rest();fire(4);go('a',-5.57);go('a',-7.70,'jump');rest();checkpoint(2)
        fire(5);approach(0,1.14);go('w',1.77);go('w',-.19,'jump');rest();fire(6);ride(0)
        go('w',-.66);go('w',-2.86,'jump');rest()
        go('d',-6.81);rest();checkpoint(3);go('w',-3.52);rest();climbUp();fire(7,-.08);fire(8,-.08);go('w',-5.07);rest();checkpoint(4);fire(9)
        go('d',-5.94);go('d',-3.79,'jump');rest()
        go('d',-3.08);go('d',-1.93,'jump');go('d',-.1,'jump');rest();rest();checkpoint(5);go('w',-5.60);fire(10,-.08)
        go('w',-5.98);go('w',-7.51,'jump');go('w',-9.56,'jump');rest();rest();rest();go('w',-10.33)
      }else if(r.number===15){
        go('w',5.53);rest();fire(0,-.08);fire(14,-.08);go('w',4.20);rest();rest();checkpoint(1);fire(1,-.08)
        approach(0,1.03);go('w',3.48);go('w',1.79,'jump');rest();fire(2);ride(0);go('w',1.12);go('w',-.08,'jump');go('w',-1.57,'jump');rest();rest();checkpoint(2);fire(3)
        go('d',-2.87);go('d',-1.66,'jump');go('d',-.10,'jump');rest();rest();checkpoint(3)
        go('w',-2.10);rest();climbUp();fire(4,-.08);fire(5)
        go('d',.56);go('d',1.81,'jump');go('d',3.45,'jump');rest();rest();checkpoint(4);fire(6)
        go('s',-1.86);go('s',.30,'jump');rest();fire(7)
        go('d',4.12);go('d',5.65,'jump');go('d',7.72,'jump');rest();rest();checkpoint(5);fire(8)
        go('d',8.34);go('d',9.85,'jump');rest();rest();fire(9);fire(10)
        go('s',.66);go('s',2.76,'jump');rest();checkpoint(6);go('s',3.33);go('s',4.99,'jump');rest();rest();go('s',5.50)
      }else if(r.number===16){
        go('a',-3.67);rest();fire(1,-.08);go('a',-8.35);rest();checkpoint(1);fire(2)
        approach(0,.88);go('w',9.49);go('w',7.48,'jump');rest();fire(3,-.08);ride(0,-8.53);go('w',6.92);go('w',4.74,'jump');rest();rest()
        go('w',3.64);rest();checkpoint(2)
        climbUp();fire(4);fire(5);go('d',-7.65);rest();go('w',.16);rest();checkpoint(3);go('d',-7.03);fire(6,-.08)
        go('d',-6.61);go('d',-5.54,'jump');go('d',-3.28,'jump');rest();rest();rest();checkpoint(4);fire(7);fire(8);fire(14);fire(9)
        go('d',1.85);rest();fire(10);go('w',-3.49);go('w',-5.14,'jump');rest();rest();checkpoint(5)
        go('w',-6.10);rest();climbUp();go('w',-6.82);rest();go('d',3.09);rest();go('w',-8.21);rest()
        go('a',2.86);rest();climbUp();go('a',2.22);rest();fire(11);go('a',1.52,'jump');rest();rest();rest()
        go('a',.56)

      }else if(r.number===17){
        go('w',1.31);fire(0);fire(1);go('w',-2.37);rest()
        approach(0,1.78);go('d',-7.93);go('d',-6.71,'jump');go('d',-5.05,'jump');rest();rest();rest();fire(12);ride(0)
        go('w',-5.03);rest();fire(3);go('w',-6.39);rest();checkpoint(1)
        climbUp();go('w',-7.44);rest();checkpoint(2)
        go('s',-6.73);go('s',-6.05,'jump');advance(Math.ceil(fps*1.1))
        fire(4);fire(5);go('d',-.66);rest();fire(6);fire(7);fire(8)
        go('d',4.82);rest();checkpoint(3)
        go('s',-3.74);rest();fire(9);go('s',-3.54);go('s',-3.18,'jump');go('s',-2.46,'jump');rest();rest();rest();rest()
        approach(1,.59);go('d',6.43,'jump');rest();ride(1,-2.02);fire(10);fire(11);ride(1);go('d',8.00,'jump');rest()
        checkpoint(4);go('s',1.29)
      }else if(r.number===18){
        approach(0,1.38);go('w',6.34,'jump');go('w',5.25,'jump');rest();rest();rest();fire(0);ride(0)
        go('w',4.65);go('w',3.14,'jump');rest();rest();fire(12,-.08)
        go('w',.85,'jump');rest();rest();fire(2)
        go('w',-2.29);rest();fire(3);go('w',-4.54);rest();checkpoint(1)
        climbUp();go('w',-6.10);rest();checkpoint(2)
        go('d',-2.85,'jump');rest();rest()
        // Shoot the skylight guard in mid-air, before the roof edge blocks the shot.
        go('d',-.13,'jump');fire(6);rest();rest()
        go('w',-7.12,'jump');go('w',-7.85,'jump');rest();rest();rest();checkpoint(3);fire(8)
        go('d',2.60,'jump');rest();rest();go('s',-7.08,'jump');go('s',-6.32,'jump');rest();rest();rest();checkpoint(4);go('w',-6.43);rest();fire(9,.71)
        approach(1,1.54);go('w',-7.38,'jump');go('w',-8.78,'jump');rest();rest();rest();fire(10);fire(11);ride(1)
        go('w',-10.93,'jump');rest();rest();go('d',5.88)
      }else if(r.number===19){
        rest();fire(0);approach(0,.66);go('w',5.90,'jump');rest();ride(0);go('w',4.87);rest();go(p.x<8.43?'d':'a',8.43);rest()
        climbUp();go('w',4.09);rest();checkpoint(1);fire(1);fire(2);fire(3)
        go('w',-3.27);rest();checkpoint(2);go('a',8.12);rest()
        go('a',6.81,'jump');go('a',5.11,'jump');rest();rest();rest()
        go('w',-5.1);rest();fire(6);go('w',-6.8);rest();checkpoint(3);fire(7);fire(8)
        go('a',-.60);rest();checkpoint(4);fire(9);fire(10);approach(1,Math.PI/(2*r.slides[1].rate));fire(11);fire(16)
        go('s',-3.58);rest();approach(1,1.15);go('s',-2.92,'jump');go('s',-1.61,'jump');rest();rest();fire(12);ride(1)
        go('s',.98,'jump');rest();go('s',2.36)
      }else if(r.number===20){
        approach(0,1.41);go('a',-1.48,'jump');go('a',-2.87,'jump');rest();rest();rest();fire(0);fire(1);ride(0)
        go('w',4.16,'jump');go('w',2.28,'jump');rest();rest();rest()
        go('w',-.13);rest();fire(2);go('w',-1.58);rest();checkpoint(1);fire(3);fire(14)
        approach(1,.68);go('d',-1.22,'jump');rest();rest();fire(4);ride(1)
        // The armoured guard changes the time we board. Line up with the
        // second checkpoint after stepping off, in either travel direction.
        go('d',.24);rest();go(p.z< -1.72?'s':'w',-1.72);rest();go('d',1.92);rest();checkpoint(2)
        go('w',-2.36);rest();climbUp();go('w',-3.39);rest();checkpoint(3);go('w',-4.13);rest();fire(6,.85);fire(7,.85)
        go('w',-5.44,'jump');rest();rest();fire(8);fire(9);fire(10)
        go('a',-.64);go('a',-1.75,'jump');go('a',-3.32,'jump');rest();rest();rest()
        checkpoint(4);fire(11);approach(2,1.28);go('a',-4.46,'jump');go('a',-5.52,'jump');rest();rest();rest();ride(2,-5.46)
        go('a',-6.18);rest();fire(12,.90);fire(13,.90);ride(2,-5.34);go('a',-8.8)

      }else throw Error('Add a playable route for course '+r.number)
      // Some patrols guard optional side paths. Check exactly how many
      // enemies were encountered and hit on the chosen route.
      const hits=[0,1,1,5,6,7,8,9,10,11,12,12,13,12,12,12,12,12,9,12,14]
      if(r.number>=3&&(r.stars!==10||r.at!==r.checks.length)||
         r.foes.length!==r.difficulty+2||r.shotKills!==hits[r.number])
        throw Error('Incomplete course '+info()+' patrols '+r.foes.length+' kills '+r.shotKills)
      if(branch==='direct'&&landed.size!==r.slides.length)throw Error('Missed moving platform '+info())
      jumpFinish(fps)
      advance(fps)
      return {won:G.won,stars:r.stars,lives:r.lives,score:r.score,stage:r.number,seconds:r.time,details:info()}
    },{fps,branch})
    const entry=()=>p.evaluate(()=>{
      const r=runState()
      return [r.number,r.lives,r.stars,r.credit,r.score,G.phase]
    })
    for(const fps of rates.slice().reverse()){
      const goal=await traverse(fps)
      console.log(fps,'fps home',goal)
      assert(goal.stage===1&&goal.won&&goal.score===5000&&goal.lives===3&&goal.stars>=5,goal.details)
      assert(await p.isVisible('#runNext'))
      await tap('runNext')
      const officeStart=[2,goal.lives,0,goal.stars,goal.score,'play']
      assert.deepEqual(await entry(),officeStart)
      const office=await traverse(fps)
      console.log(fps,'fps office',office)
      assert(office.stage===2&&office.won&&office.score===10000&&office.lives===4+Math.floor((goal.stars+office.stars)/20)&&office.stars>=5,office.details)
      const covered=new Set([goal.stage,office.stage])
      let previous=office
      for(let n=3;n<=20;n++){
        await tap('runNext')
        assert.deepEqual(await entry(),[n,previous.lives,0,(goal.stars+office.stars+(n-3)*10)%20,previous.score,'play'])
        const result=await traverse(fps)
        console.log(fps,'fps course',n,result)
        assert(result.stage===n&&result.won&&result.score===n*5000,result.details)
        covered.add(result.stage)
        previous=result
      }
      // The 60-second film now covers the menu. Exercise the normal skip
      // action here; home-run-pole also waits for the full ending.
      await tap('runFinaleSkip')
      await tap('btnEndMenu')
      await tap('adventureEntry')
      await tap('runContinue')
      assert.equal(covered.size,await p.locator('#runPicker .runChoice').count(),'A selectable course lacks an input-only route at '+fps+' fps')
      await tap('runLoop')
      assert.deepEqual(await entry(),[1,previous.lives,0,(goal.stars+office.stars+180)%20,previous.score,'play'])
      await tap('configBtn')
      await tap('menuBack')
      await tap('adventureEntry')
      await tap('runContinue')
      await tap('runOffice')
      assert.deepEqual(await entry(),officeStart)
      // Take one hit on the ruler, then walk off the starting platform.
      await p.evaluate(fps=>{
        const r=runState()
        const enemy=r.foes[0],lives=r.lives
        put(enemy.x,enemy.y,enemy.z)
        frames1(2,1/fps)
        if(HomeRun.hit||HomeRun.falling||r.lives!==lives)throw Error('Spawn immunity lost')
        checkLoss('hit',fps)
        for(let n=r.lives;n>0;n--){
          keys.d=true
          checkLoss('falling',fps)
        }
        frames1(60)
      },fps)
      assert.equal(await p.textContent('#btnAgain'),'重玩本關')
      assert.match(await p.textContent('#endText'),/1-2 辦公室.*恢復 3 條命/)
      assert.deepEqual(await entry(),[2,0,0,goal.stars,goal.score,'end'])
      await tap('btnAgain')
      assert.deepEqual(await entry(),officeStart)
      assert(await p.evaluate(()=>runState().freePick&&runSoloData.progress().loop))
      assert(await p.evaluate(()=>!HomeRun.hit&&!HomeRun.falling&&$('runFall').hidden&&player.group.visible))
      console.log('PASS',fps,'fps office immunity, hit, fall, single deduction and retry without changing the main run')
      await tap('configBtn')
      await tap('menuBack')
      await tap('adventureEntry')
      await tap('runSolo')
      await p.waitForFunction(()=>window.HomeRun?.active)
    }
    for(const [branch,fps] of [['pans',60],['entry',60],['stairs',60],
      ...rates.map(f=>['stairsJump',f]),...rates.map(f=>['stairsWalk',f])]){
      console.log('PASS home branch',branch,fps,await traverse(fps,branch))
      await tap('configBtn')
      await tap('menuBack')
      await tap('adventureEntry')
      await tap('runSolo')
      await p.waitForFunction(()=>window.HomeRun?.active)
    }
    const sofa=await traverse(60,'sofa')
    assert(sofa.won,sofa.details)
    console.log('PASS through coffee table, couch and window ledge',sofa.details)
    await tap('btnAgain')
    // Contact tests use fixed fixtures in the real scene, separate from the above traversal.
    const frames=n=>p.evaluate(n=>frames1(n),n)
    const state=()=>p.evaluate(()=>{
      const r=runState()
      return {p:playerPos.toArray(),stars:r.stars,lives:r.lives,phase:G.phase,won:G.won,at:r.at,save:JSON.parse(localStorage.getItem('homeRun.course.1'))}
    })
    await p.evaluate(()=>{
      put(-3.35,2.39,-5.96);frames1(2)
    })
    const fall=()=>p.evaluate(()=>{
      put(-1.81,2.38,-9.17);checkLoss('falling')
    })
    await fall()
    const recovered=await state()
    assert.equal(recovered.lives,2)
    assert.deepEqual(recovered.p,[-3.35,2.39,-5.96])
    const loot=await p.evaluate(()=>{
      const r=runState()
      put(-6.50,2.57,-6.05);frames1(26)
      const {obj,box}=r.ferry
      put(obj.position.x,box.maxY,obj.position.z)
      const x=playerPos.x
      frames1(22)
      return [r.treasure,r.chest.userData.lid.rotation.x,r.lives,Math.abs(obj.position.x-playerPos.x),Math.abs(x-playerPos.x),r.stars]
    })
    assert(loot[0]&&loot[1]<-1&&loot[2]===3&&loot[3]<.01&&loot[4]>.01&&loot[5]===2,JSON.stringify(loot))
    const stomp=await p.evaluate(()=>{
      const r=runState(),enemy=r.foes[0]
      put(enemy.obj.position.x,3.02,enemy.z)
      r.immunity=0
      G.vy=-2;G.grounded=false
      frames1(4)
      if(HomeRun.hit||HomeRun.falling)throw Error('Stomp counted as a hit')
      return [r.stomps,enemy.obj.visible,G.vy,r.lives]
    })
    assert(stomp[0]===1&&!stomp[1]&&stomp[2]>0&&stomp[3]===3,JSON.stringify(stomp))
    for(const expected of [2,1,0]){
      const lives=await p.evaluate(()=>{
        checkLoss('hit')
        return runState().lives
      })
      assert.equal(lives,expected)
    }
    await frames(66)
    assert.equal(await p.textContent('#endTitle'),'生命用完了')
    assert.equal(await p.textContent('#btnAgain'),'重玩本關')
    await p.locator('#btnAgain').waitFor({state:'visible'})
    assert.deepEqual(await p.locator('#endWrap button:visible').allTextContents(),['重玩本關','回主選單'])
    const lost=await state()
    assert(!lost.won&&lost.phase==='end'&&lost.save.stars>=4,JSON.stringify(lost))
    console.log('PASS missed jumps, respawn at checkpoint, chest, moving platform, stomp, game over and prior record')
    await tap('btnAgain')
    const reset=await state()
    assert.deepEqual([reset.lives,reset.stars,reset.at,reset.p,reset.phase],[3,0,0,[-3,3.42,26.1],'play'])
    assert.equal(await p.textContent('#btnAgain'),'再玩一次')
    assert.match(await p.textContent('#runBonus'),/20/)
    const take=i=>p.evaluate(i=>{
      const {x,y,z}=runState().items[i].obj.position
      put(x,y-.32,z);frames1(2)
    },i)
    for(let i=0;i<5;i++)await take(i)
    assert.equal((await state()).lives,3)
    await fall()
    const afterLoss=await state()
    assert.deepEqual([afterLoss.stars,afterLoss.lives],[5,2])
    await take(4)
    assert.equal((await state()).lives,2)
    assert.equal((await state()).stars,5)
    await fall();await fall()
    await frames(60)
    assert.equal((await state()).lives,0)
    assert.equal(await p.textContent('#btnAgain'),'重玩本關')
    await tap('btnAgain')
    assert.deepEqual(await entry(),[1,3,0,0,0,'play'])
    console.log('PASS no early or duplicate star rewards after respawn and retry')
    const fullStars=()=>p.evaluate(()=>{
      const r=runState(),initialLives=r.lives
      for(const [i,s] of r.items.entries()){
        const {x,y,z}=s.obj.position
        put(x,y-.32,z);frames1(2)
        const expected=initialLives+Math.floor((r.credit+i+1)/20)
        if(s.obj.visible||r.stars!==i+1||r.lives!==expected)
          throw Error('Missed star or wrong award '+[r.number,i+1,r.credit,r.stars,r.lives,expected])
        if(expected>initialLives&&!$('runBonus').textContent.includes('+1 命'))throw Error('Missing star bonus')
        if($('runLives').textContent!==r.lives+' 命')throw Error('Wrong life count')
      }
    })
    const finishWithRunUp=()=>p.evaluate(()=>{
      const pad=runState().finishPad
      put(pad.x,pad.y,pad.z);frames1(2)
      jumpFinish()
      frames1(53)
    })
    await fullStars()
    await finishWithRunUp()
    assert.equal((await state()).lives,3)
    assert.equal(await p.textContent('#btnAgain'),'重玩本關')
    await p.locator('#btnAgain').waitFor({state:'visible'})
    assert(await p.isHidden('#runBackRoom'),'Waiting room leaked into solo victory')
    assert.equal((await state()).save.stars,10)
    await tap('runNext')
    assert.deepEqual(await entry(),[2,3,0,10,5000,'play'])
    await fullStars()
    await take(9)
    assert.deepEqual(await entry(),[2,4,10,10,5000,'play'])
    await finishWithRunUp()
    assert.deepEqual(await entry(),[2,5,10,10,10000,'end'])
    await tap('runNext')
    assert.deepEqual(await entry(),[3,5,0,0,10000,'play'])
    await traverse(60)
    assert.deepEqual(await entry(),[3,5,10,0,15000,'end'])
    console.log('PASS 20 stars and 10000 pole points give one life each, both carried into the jungle')
    await tap('runNext')
    const start4=await state()
    const ammo4=await p.evaluate(()=>runState().ammo)
    assert.deepEqual(await entry(),[4,5,0,10,15000,'play'])
    await take(0)
    await p.evaluate(()=>{
      const r=runState()
      if(r.freePick||r.stars!==1)throw Error('Expected one collected star in a campaign stage')
      r.ammo+=30
      for(let i=r.lives;i>0;i--){
        put(playerPos.x,0,playerPos.z)
        checkLoss('falling')
      }
      frames1(60)
    })
    assert.equal((await state()).lives,0)
    assert.deepEqual((await state()).save,start4.save)
    assert.equal(await p.evaluate(()=>runSoloData.progress().n),4)
    await tap('btnAgain')
    assert.deepEqual(await entry(),[4,3,0,10,15000,'play'])
    assert.equal(await p.evaluate(()=>runState().ammo),ammo4)
    assert.deepEqual((await state()).p,start4.p)
    assert(await p.evaluate(()=>!runState().freePick&&runState().at===0&&runState().items[0].obj.visible))
    console.log('PASS campaign retry on current map with 3 lives, entry rewards, fresh pickups and unchanged saves')
    await tap('configBtn')
    await tap('menuBack')
    await tap('adventureEntry')
    await tap('runContinue')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await finishWithRunUp()
    assert((await state()).won&&(await state()).stars===0)
    await tap('btnEndMenu')
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.1')).seconds),4.5)
    await p.reload()
    await p.waitForFunction(()=>window.gameReady)
    await openSolo(p)
    const officeBest=await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.course.2')))
    assert(officeBest.won&&officeBest.stars>=5)
    assert.equal(await p.textContent('#runBest'),'全過關 ★ '+(190+officeBest.stars)+'/2400')
    console.log('PASS all stars, optional collectibles, return to menu and progress after reload')
    await p.evaluate(()=>{
      const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,'#12ab9e@7f7fff']))
      playerBook.saveHeroArt(runHeroes.index,art)
    })
    await tap('runContinue')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    const color=()=>p.evaluate(()=>Object.values(paintParts).every(part=>part.solid==='#12ab9e@7f7fff'))
    assert(await color())
    await tap('configBtn')
    assert.equal(await p.locator('.runPaint select').count(),0)
    await tap('menuBack')
    await tap('adventureEntry')
    await tap('runContinue')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    assert(await color())
    console.log('PASS adventure drawing applied automatically at launch and on return')
    // A player may release the stick to line up the next platform. Every
    // landing on the same trampoline must launch again, including the rim.
    for(const fps of rates.slice().reverse())await p.evaluate(fps=>{
      for(const [n,x,y,z,dest] of [[1,5.95,1.69,-3.24,2.39],[2,-7,2.02,-9.94,2.84]]){
        HomeRun.exit(false);stopMapBgm();G.phase=G.mode='menu'
        startTestCourse(n)
        const r=runState()
        for(const dx of [0,.69]){
          playerPos.set(x+dx,y+.65,z)
          r.floor=r.prevY=playerPos.y
          G.grounded=G.climb=false
          G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
          let hits=0,first=0
          for(let i=0;i<3*fps;i++){
            const prev=G.vy
            lastT=performance.now()-1000/fps;animate()
            if(frameErrorShown)throw Error($('err').textContent)
            if(prev<=0&&G.vy>4){
              if(++hits===1)first=i
              else if(i-first<fps||Math.abs(playerPos.y-y)>.01)throw Error('Invalid rebound '+n)
              if(hits===2)keys.w=true
            }
            if(G.grounded&&Math.abs(playerPos.y-dest)<.01)break
          }
          keys.w=false
          if(hits!==2||!G.grounded||Math.abs(playerPos.y-dest)>.01||r.loss)
            throw Error('Trampoline '+[n,fps,dx,hits,playerPos.toArray()])
        }
      }
    },fps)
    console.log('PASS home and copier trampolines, repeated centre/rim landings and forward exit at '+rates.join('/')+' fps')
    for(const fps of rates.slice().reverse())await p.evaluate(fps=>{
      // Each fork starts at a legitimate checkpoint. Isolate the side trip
      // after the route has cleared its guards and regular collectibles.
      for(let n=1;n<=20;n++){
        HomeRun.exit(false);stopMapBgm();G.phase=G.mode='menu'
        startTestCourse(n,{ammo:60,credit:16,lives:3})
        const r=runState(),s=r.bonus
        for(const f of [...r.foes,...r.items,...r.pickups])f.obj.visible=false
        playerPos.set(...s.origin);player.group.position.copy(playerPos)
        r.floor=r.prevY=playerPos.y
        const step=()=>{
          lastT=performance.now()-1000/fps;animate()
          if(frameErrorShown)throw Error($('err').textContent)
        }
        const check=(result,why)=>{
          if(!result)throw Error('Fork '+n+' '+fps+' '+why+' '+JSON.stringify([s.origin,s.key,playerPos.toArray(),r.loss?.elapsed,r.lives,r.credit,r.ammo]))
        }
        const cross=(key,goal)=>{
          const a=key==='w'||key==='s'?'z':'x',dir=key==='a'||key==='w'?-1:1
          keys[key]=true
          for(let j=0;j<fps*.1;j++)step()
          pressJump()
          for(let i=0;i<fps&&(goal-playerPos[a])*dir>.08;i++)step()
          keys[key]=false
          for(let j=0;j<fps*.62;j++)step()
          check(G.grounded&&!r.loss&&Math.abs(playerPos[a]-goal)<.5,'landing')
        }
        step()
        check(s.obj.visible&&!s.taken,'reveal')
        const axis=s.key==='w'||s.key==='s'?'z':'x'
        cross(s.key,s.obj.position[axis])
        check(s.taken&&!s.obj.visible&&!s.beacon.visible&&Math.abs(playerPos.y-s.y)<.01,'claim')
        HomeRun.resolvePickup('bonus',0,true)
        check(r.lives===(s.kind==='ammo'?3:4)&&r.credit===(s.kind==='stars'?21:16)&&r.stars===0,'one award')
        check(r.ammo===(s.kind==='ammo'?90:60),'ammo')
        cross(({a:'d',d:'a',w:'s',s:'w'})[s.key],s.origin[axis==='x'?0:2])
        check(Math.abs(playerPos.y-s.origin[1])<.04,'return to checkpoint')
      }
    },fps) // side trips
    console.log('PASS 20 checkpoint detours, both ways, '+rates.join('/')+' fps and one bonus per stage')
    await freeHome(p)
    await formalRoutes(p)
    await secretRoutes(p)
    await truckRoutes(p)
    await safeStarts(p)
    await fanRoutes(p)
    await springRoutes(p)
    await supplyRoutes(p)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
module.exports={jumpExit}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1})
