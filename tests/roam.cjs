// node tests/roam.cjs — all twenty campaign maps. GPU=1 captures visual checks.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(',process.env.GPU?'new THREE.WebGLRenderer(':'new window.NoGpu(')

async function checkHouse(p){
  await p.evaluate(()=>{
    const r=runState(),house=r.house
    const check=(ok,msg)=>{if(!ok)throw Error('Home: '+msg+' '+playerPos.toArray())}
    const gear=name=>player.group.getObjectByName(name)
    function stand(x,y,z){
      playerPos.set(x,y,z);G.grounded=true;G.vy=G.airVX=G.airVZ=0;G.airJump=G.climb=false
      r.prevY=y;r.airTime=0;r.immunity=60;framesFor(5)
    }
    check(house&&house.count===0&&HomeRun.homeCamera===r&&r.follow.chase,'missing home session')
    check(r.goal===120&&r.items.length===120&&r.spots.length===120,'missing trial star trail')
    checkStarTrail(r)
    check(r.foes.some(f=>f.scout?.warning),'no patrol warnings')
    stand(.5,0,1.8)
    check(HomeRun.flightSpeed>1,'rug speed')
    stand(-1.13,0,5.19)
    check(G.grounded&&playerPos.y<.05,'fridge aisle must stay walkable')
    const fridge=r.spots.findIndex(([name])=>name==='冰箱前')
    if(fridge>=0){stand(...r.spots[fridge].slice(1,4));check(r.items[fridge].taken,'fridge star')}
    checkVent(pos=>stand(...pos),check)
    for(const {base:[x,y,z],target:[tx,ty,tz],name} of house.beds){
      stand(x,y,z)
      check(G.grounded,'standing on pad should not spring')
      G.jumpT=0;pressJump();framesFor(1)
      check(G.vy>3&&G.vy<4.3,'normal takeoff')
      let bounce=0
      for(let i=0;i<180;i++){
        const vy=G.vy;framesFor(1)
        if(vy<0&&G.vy>4.7)bounce++
        if(bounce&&G.grounded)break
      }
      check(bounce===1&&G.grounded&&Math.abs(playerPos.y-ty)<.06&&Math.hypot(playerPos.x-tx,playerPos.z-tz)<.21,'expected one rebound to '+name+', got '+bounce)
    }
    check(!r.root.getObjectByName('openPassage0').visible,'open effect before unlock')
    stand(...house.gates[0]);framesFor(26)
    check(!house.rewarded&&playerPos.y<.1,'locked portal')
    stand(-4.3,0,-3.92);stand(-4.3,0,5.1)
    check(house.count===3&&!house.keys.some(k=>k.obj.visible),'keys')
    stand(...house.gates[0]);framesFor(25)
    check(house.rewarded&&Math.abs(playerPos.y-2.65)<.01&&gear('runMagnet').visible,'secret deck')
    const until=r.magnetUntil
    framesFor(25)
    check(playerPos.y>2.6&&until===r.magnetUntil,'repeated reward or portal bounce')
    stand(-4.06,2.65,6.47);stand(...house.gates[1]);framesFor(25)
    check(playerPos.distanceTo(new THREE.Vector3(...house.gates[0]))<.1,'return through screen')
    const shapes=['runFlightWing','runSpeedBoot','runMagnet','runFreezeClock','runShieldBubble']
    for(const power of ['wings','speed','magnet','freeze','shield'])r[power+'Until']=r.time+.15
    framesFor(1)
    check(shapes.every(name=>gear(name)?.visible),'active power gear')
    framesFor(7)
    check(shapes.every(name=>!gear(name).visible),'expired gear')
    HomeRun.restart();framesFor(2)
    check(runState().house.count===0&&!runState().house.rewarded&&!r.root.parent,'fresh replay')
    check(player.group.getObjectsByProperty('name','runPowerGear').length===1,'duplicate gear')
    // Place one stationary walker in the open start lane. The extra five
    // centimetres belong only to the descending foot, not side damage.
    const fresh=runState(),walker=fresh.foes.find(f=>!f.scout)
    for(const f of fresh.foes)f.obj.visible=f===walker
    const [x,y,z]=fresh.checkpoint
    function contact(distance,feet){
      Object.assign(walker,{x:x+distance,y,z,range:0})
      walker.anchor.set(x+distance,y,z)
      playerPos.set(x,y+feet,z);player.group.position.copy(playerPos)
      G.climb=G.airJump=false;G.grounded=!feet;G.vy=feet?-1:0
      fresh.prevY=playerPos.y;fresh.floor=y;fresh.immunity=0
      framesFor(1)
    }
    contact(.35,0)
    check(!fresh.loss&&walker.obj.visible,'expanded side damage')
    contact(.36,.53)
    check(!fresh.loss&&walker.obj.visible&&!fresh.stomps,'stomp too far')
    contact(.35,.53)
    check(!fresh.loss&&!walker.obj.visible&&fresh.stomps===1&&G.vy>0,'missed near-edge stomp')
  })
  console.log('PASS Home rug, updraft, jump and spring, camera, keys, round trip, local power gear and cleanup')
}

async function checkExpeditions(p){
  const seen=new Set(),problems=[]
  for(let n=2;n<=20;n++){
    const data=await p.evaluate(n=>{
      goMenu();startTestCourse(n);framesFor(2)
      const r=runState(),s=r.journey,issues=[]
      function check(ok,msg){if(!ok)issues.push([msg,...playerPos.toArray().map(v=>+v.toFixed(2))])}
      function stand(pos){
        playerPos.set(...pos);player.group.position.copy(playerPos)
        moveVel.x=moveVel.z=G.jumpT=G.vy=G.airVX=G.airVZ=0
        G.climb=G.airJump=false;G.grounded=true;r.immunity=100
        r.floor=r.prevY=playerPos.y;r.airTime=0
        framesFor(4)
      }
      const at=v=>playerPos.distanceTo(new THREE.Vector3(...v))<.14
      check(r.enhanced&&HomeRun.homeCamera===r&&r.follow.chase,'camera')
      check(!!s&&s.count===0&&!s.rewarded&&r.foes.some(f=>f.scout?.warning),'initial state')
      const [a,b,c,entry,exit,strip,bed]=s.points
      for(const [i,[x,y,z]] of s.points.entries())check(Math.abs(supportHeight(x,z,y+.065,true)-y)<.055,'surface '+i)
      stand(entry);framesFor(22);check(!s.rewarded&&at(entry),'locked')
      stand(strip);check(s.boost>1,'boost')
      stand(bed);r.wingsUntil=0;check(G.grounded&&at(bed),'stand')
      pressJump();framesFor(1);check(G.vy>2&&G.vy<4.5,'takeoff')
      let count=0
      for(let j=0;j<180;j++){
        const vy=G.vy;framesFor(1)
        if(vy<0&&G.vy>4)count++
        if(j>10&&G.grounded)break
      }
      check(count===1&&G.grounded&&at(s.beds[0].target),'rebound to '+s.beds[0].name+' '+count)
      checkVent(stand,check)
      if(n===7){
        const tower=activeStation.cover.find(o=>o.type==='tower')
        const roof=(x,y,z)=>y===tower.y+tower.h&&Math.abs(x-tower.x)<tower.w/2&&Math.abs(z-tower.z)<tower.d/2
        const stars=r.spots.slice(0,20).filter(([,x,y,z])=>roof(x,y,z))
        check(stars.length===3,'101 must retain all three rooftop stars')
        const [,x,y,z]=r.spots[3]
        check(roof(x,y,z)&&x>playerPos.x,'101 first rooftop star must be to the right of landing')
        if(Math.hypot(playerPos.x-x,playerPos.z-z)<=(r.heroIndex===0 ? .9 : .56))
          check(r.items[3].taken,'101 nearby rooftop star was not collected on landing')
        stand([x,y,z])
        check(r.items[3].taken,'101 approaching the first rooftop star must collect it')
        check(roof(...c)&&s.keys[2].obj.visible&&s.count===0,'101 rooftop relic requires a separate approach')
        check(r.spots.every(([,x,y,z])=>!roof(x,y,z)||Math.hypot(x-c[0],z-c[2])>=2.58-1e-6),'101 stars overlap the relic')
      }
      for(const i of [2,0,1]){
        stand(s.points[i]);check(!s.keys[i].obj.visible,'pickup '+i)
      }
      check(s.count===3&&!s.gates.length&&r.boss.active,'guardian after three relics')
      HomeRun.resolveBoss(0)
      stand(s.gates[0]);framesFor(26)
      check(s.rewarded&&(n===20?G.phase==='end':!!r.junction)&&G.won&&r.departure.gift===s.reward,'secret clear')
      const end=r.score
      framesFor(22)
      check(r.score===end&&!runSoloData.read(n).roam120Best&&!runSoloData.read(n).roam20Best,
        'single reward and no false full-trail or legacy time')
      check(player.group.getObjectsByProperty('name','runPowerGear').length===1,'gear count')
      return {token:s.token,issues}
    },n)
    if(data.issues.length){console.log(n,JSON.stringify(data.issues));problems.push(n)}
    seen.add(data.token)
  }
  assert.equal(seen.size,19);assert.deepEqual(problems,[])
  console.log('PASS 19 guardian gates, 57 relics, 57 movement devices, buffs, scouts and FX')
}

// Use a single visible star in the open starting lane, leaving the ordinary
// physics, distance test, line of sight, gear and HUD updates in the loop.
async function checkHeroPowers(p){
  await p.evaluate(()=>{
    const original=runHeroes.index
    goMenu()
    for(const [hero,reach] of [.9,.56,.56,.56].entries()){
      // Each reach measurement needs a fresh course. Reusing the previous
      // hero's trail would hide the test star and carry over active powers.
      for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.'))localStorage.removeItem(k)
      runHeroes.select(hero)
      HomeRun.start(1)
      const r=runState(),check=(ok,msg)=>{if(!ok)throw Error(runHeroes.list[hero].name+' '+msg)}
      framesFor(2)
      check(r.heroIndex===hero&&r.stars===0&&r.house.count===0,'spawn or wrong hero')
      check(!HomeRun.canFly&&!(r.magnetUntil>r.time),'unexpected power')
      const star=r.items[20]
      for(const item of r.items)if(item!==star)item.obj.visible=false
      star.y=playerPos.y+.3
      const place=distance=>{
        star.obj.position.set(playerPos.x+distance,star.y,playerPos.z)
        framesFor(1)
      }
      place(reach+.01)
      check(!star.taken&&r.stars===0,'star outside range '+reach)
      const {x,z}=playerPos,originalBoxes=MESH_COLLIDERS
      try{
        MESH_COLLIDERS=[...originalBoxes,{minX:x+.28,maxX:x+.36,minY:0,maxY:2,minZ:z-.5,maxZ:z+.5}]
        place(reach-.01)
        check(!star.taken&&r.stars===0,'star pulled through a wall')
      }finally{MESH_COLLIDERS=originalBoxes}
      place(reach)
      check(star.taken&&!star.obj.visible&&r.stars===1,'star at range '+reach)
      const pair=r.items.slice(21,23)
      for(const [i,item] of pair.entries()){
        item.obj.visible=true
        item.y=star.y
        item.obj.position.set(x+reach-.12,item.y,z+(i ? .31 : -.31))
      }
      framesFor()
      check(pair.every(s=>s.taken&&!s.obj.visible)&&r.stars===3,'two stars in a single frame')
      framesFor(2)
      check(r.stars===3&&r.house.count===0,'duplicate pickup or extra key')
      // A temporary magnet must still reach beyond either hero's normal range.
      const distant=r.items[23]
      distant.obj.visible=true
      distant.y=star.y
      distant.obj.position.set(x+2.61,distant.y,z)
      r.magnetUntil=r.time+1
      framesFor()
      check(!distant.taken&&r.stars===3,'magnet exceeded its range')
      distant.obj.position.x=x+1.8
      framesFor()
      check(distant.taken&&r.stars===4,'magnet lost its extra range')
      const start=r.time
      check(r.pickups[1].kind==='wings','missing wing pickup')
      HomeRun.resolvePickup('ammo',1,true)
      check(Math.abs(r.wingsUntil-start-48)<1e-6,'wing timer')
      const wing=player.group.getObjectByName('runFlightWing')
      framesFor()
      check(HomeRun.canFly&&wing.visible&&$('runPowers').textContent.includes('飛行 48s'),'wing activation')
      r.time=start+47.8
      framesFor()
      check(HomeRun.canFly&&wing.visible&&HomeRun.gravity===5.1,'wing expired early')
      framesFor(15)
      check(!HomeRun.canFly&&!wing.visible&&HomeRun.gravity===9.8&&!$('runPowers').textContent.includes('飛行'),'expired wing')
      goMenu()
    }
    runHeroes.select(original)
  })
  console.log('PASS four heroes, 0.90 / 0.56 m star boundaries, solid cover, magnet, 48 s flight, expiry and HUD')
}

async function checkFullStick(p){
  const session=await p.context().newCDPSession(p)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  for(const n of [1,2,7,10]){
    const left=await p.evaluate(n=>{
      goMenu();startTestCourse(n);framesFor(2)
      const b=$('joy').getBoundingClientRect()
      return {x:b.left+b.width/2,y:b.top+b.height/2,id:1}
    },n)
    await touch('touchStart',left)
    await touch('touchMove',{...left,y:left.y-86})
    const speeds=await p.evaluate(()=>{
      const r=runState(),ctrl=r.journey
      const boxes=[MESH_COLLIDERS,colliders,SURFACES]
      // Trigger the real strip in the unmodified map, then use a clear
      // measuring lane to isolate the joystick curve from walls / props.
      playerPos.set(...(ctrl.points?.[5]??[.48,0,1.93]))
      G.grounded=true;G.vy=moveVel.x=moveVel.z=0
      ctrl.update(playerPos,1/60)
      const scale=ctrl.boost
      function speed(mult){
        ctrl.boost=mult
        playerPos.set(0,0,0);camYaw=camYawSm=0
        G.grounded=true;G.vy=moveVel.x=moveVel.z=0
        for(let j=0;j<40;j++)updatePlayer(1/60)
        const from=playerPos.clone()
        for(let j=0;j<6;j++)updatePlayer(1/60)
        return playerPos.distanceTo(from)*10
      }
      try{
        MESH_COLLIDERS=[];colliders=[];SURFACES=[]
        return [speed(1),speed(scale)]
      }finally{[MESH_COLLIDERS,colliders,SURFACES]=boxes}
    })
    await touch('touchEnd')
    assert(speeds[0]>2.79&&Math.abs(speeds[1]/speeds[0]-1.18)<.001,'full stick '+n+' '+speeds)
    console.log('PASS sprint pad',n,speeds.map(s=>s.toFixed(3)))
  }
}

async function checkBranches(p,shot){
  await p.setViewportSize({width:320,height:510})
  await p.evaluate(()=>{
    goMenu()
    for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.'))localStorage.removeItem(k)
    localStorage.setItem("homeRun.course.1",JSON.stringify({won:true,stars:20,entries:{20:{lives:9}}}))
    updateRunBadge()
  })
  const node=n=>'#runTree [data-course="'+n+'"]'
  await p.waitForSelector(node(1))
  assert.equal(await p.locator('#runTree button').count(),20)
  assert.equal(await p.locator('#runTree button:enabled').count(),1)
  await p.evaluate(()=>$("runTrail").scrollIntoView({block:'start'}))
  await shot('tree')
  await p.tap(node(1))
  await p.waitForFunction(()=>window.HomeRun?.exploring)
  await p.evaluate(()=>framesFor(2))
  assert(await p.evaluate(()=>runState().seekingKeys&&runState().trail.visible))
  await p.tap('#gateGuide')
  assert(await p.evaluate(()=>!runState().seekingKeys&&runState().target>=0))
  await p.tap('#gateGuide')
  await p.evaluate(()=>{framesFor(2);if(window.show)window.show(scene,camera)})
  await shot('guide')
  const state=await p.evaluate(()=>{
    const r=runState(),ctl=r.journey
    const guide=$("starGuide").getBoundingClientRect(),life=$("runHearts").getBoundingClientRect()
    if(!r.seekingKeys||!r.trail.visible||guide.left<life.right||!ctl.keys[r.keyTarget].obj.visible)
      throw Error("key guide "+[r.keyTarget,guide.left,life.right])
    const set=v=>{
      const r=runState()
      playerPos.fromArray(v);G.grounded=true;G.vy=moveVel.x=moveVel.z=0
      r.prevY=r.floor=v[1];r.airTime=0;r.immunity=4;framesFor(5)
    }
    window.standOn=v=>set(v)
    set([-4.3,0,-3.92]);HomeRun.resolvePickup('star',6,true)
    for(const [i] of r.pickups.entries())HomeRun.resolvePickup('ammo',i,true)
    HomeRun.resolvePickup('bonus',0,true)
    HomeRun.resolveBoss(r.boss.max-4)
    const old=r.stars
    const hit=()=>{
      r.immunity=r.shieldUntil=r.magnetUntil=r.freezeUntil=0
      for(let i=0;i<30&&!r.loss;i++){
        const ghost=r.foes[0].obj.position
        playerPos.copy(ghost);playerPos.y-=.12
        G.grounded=true;G.vy=0;r.prevY=playerPos.y;framesFor(1)
      }
      const stars=r.stars
      if(stars<old||!r.loss)throw Error('failed ghost contact')
      framesFor(100)
      return stars
    }
    r.lives=2
    hit()
    if(r.lives!==1||G.phase!=='play'||!r.treasure||r.boss.hp!==r.boss.max||ctl.count!==1||
       r.pickups.some(q=>!q.taken||q.obj.visible))throw Error('ordinary respawn lost progress')
    const atContact=hit(),saved=runSoloData.trail(1)
    if(saved.keys||saved.boss||saved.pos||saved.stock.used||saved.stock.treasure||saved.stock.lives!==3||
       runSoloData.starCount(saved)!==atContact)throw Error('invalid retry save')
    return [G.phase,G.won,ctl.count,atContact,r.stars,$("btnAgain").textContent]
  })
  assert.deepEqual(state,['end',false,1,state[3],state[3],'重玩本關'])
  await p.tap('#btnAgain')
  await p.evaluate(stars=>{
    framesFor(3)
    const r=runState()
    if(r.number!==1||r.loss||r.fallen||G.phase!=='play'||!player.group.visible||r.lives!==3||
       r.stars!==stars||!r.items[6].taken||r.journey.count!==0||r.journey.keys.some(k=>!k.obj.visible)||
       r.boss.hp!==r.boss.max||r.treasure||!r.chest.visible||r.pickups.some(q=>q.taken||!q.obj.visible)||
       HomeRun.canFly||playerPos.distanceTo(new THREE.Vector3(...r.checkpoint))>.05)throw Error('same-stage retry')
    standOn([-4.3,0,-3.92]);standOn([.46,.669,-5.8]);standOn([-4.3,0,5.1])
    if(!r.boss.active||r.journey.gates.length)throw Error("missing boss")
    HomeRun.resolveBoss(0)
    framesFor(2)
    if(!$('starGuide').querySelector("b").textContent.startsWith('密道'))throw Error("route to gate")
    standOn(r.journey.gates[0]);framesFor(55)
  },state[3])
  await p.waitForSelector('#islandSign',{state:'visible'})
  await p.evaluate(()=>{if(window.show)window.show(scene,camera)})
  await shot('fork')
  assert(await p.isHidden('#runNext'))
  assert.deepEqual(await p.evaluate(()=>[runSoloData.records()[1].homeRoutes,runState().routes]),[1,[2]])
  await p.evaluate(()=>goMenu())
  assert.equal(await p.getAttribute(node(1),'data-boss'),'defeated')
  assert.equal(await p.getAttribute(node(1),'data-state'),'cleared')
  assert.equal(await p.getAttribute(node(2),'data-state'),'available')
  assert.equal(await p.getAttribute(node(3),'data-state'),'locked')
  assert(await p.isDisabled(node(2)))
  assert(await p.isDisabled(node(3)))
  await p.evaluate(()=>{
    for(const n of [2,3]){
      HomeRun.selectCourse(n)
      if(HomeRun.active)throw Error("entry without jumping "+n)
    }
  })
  await p.tap('#runSolo')
  await p.waitForSelector('#islandSign',{state:'visible'})
  assert.deepEqual(await p.evaluate(()=>runState().junction.pads.map(b=>[b.n,b.x])),[[2,0]])
  const cdp=await p.context().newCDPSession(p)
  const points=await p.evaluate(()=>['joy','btnJump'].map((id,i)=>{
    const b=$(id).getBoundingClientRect()
    return {x:b.x+b.width/2,y:b.y+b.height/2,id:i+1}
  }))
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const [left,right]=points,go={...left,y:left.y-68}
  await touch('touchStart',left)
  await touch('touchMove',go)
  await p.evaluate(()=>framesFor(33))
  await touch('touchEnd')
  await p.evaluate(()=>{
    framesFor(28)
    if(!runState().junction||runState().junction.landed||runState().lives!==3)throw Error('walking or falling advanced the level')
    if(Math.abs(playerPos.z)>.1)throw Error('missed jump should return to the launch pad')
  })
  await touch('touchStart',left,right)
  await touch('touchMove',go,right)
  await p.evaluate(()=>framesFor(23))
  await touch('touchEnd')
  await p.evaluate(()=>framesFor(15))
  await p.evaluate(()=>{
    const r=runState()
    if(r.number!==2||r.magnetUntil!==45||runSoloData.progress().n!==2)throw Error('office exit / bonus '+JSON.stringify([r.number,r.magnetUntil,playerPos.toArray(),r.junction?.landed]))
    if(runSoloData.canPlay(3))throw Error('rainforest unlocked without 20 stars')
    goMenu()
  })
  await p.tap('#runContinue')
  await p.waitForSelector('#runPicker[open]')
  await shot('picker')
  assert(await p.isDisabled('#runCourse5'))
  assert(await p.isEnabled('#runOffice'))
  assert.equal(await p.getAttribute('#runCourse3','data-state'),'locked')
  assert(await p.isEnabled('#runHome'))
  await p.tap('#runOffice')
  await p.waitForFunction(()=>window.HomeRun?.active)
  assert.equal(await p.evaluate(()=>runState().number),2)
  await p.evaluate(()=>goMenu())
  await p.tap('#runFirstMap')
  await p.waitForFunction(()=>window.HomeRun?.active)
  assert.equal(await p.evaluate(()=>runState().number),2)
  await p.evaluate(()=>goMenu())
  await p.tap(node(1))
  await p.waitForFunction(()=>window.HomeRun?.active)
  assert.equal(await p.evaluate(()=>runState().number),1)
  // The gate is mandatory in either order, regardless of prior office clears.
  const fullMission=({keysFirst,limit=120,prior=0})=>{
    const r=runState(),s=r.journey
    const check=(ok,msg)=>{if(!ok)throw Error((keysFirst?'keys':'stars')+' first: '+msg)}
    const stand=(pos,count=5)=>{
      playerPos.fromArray(pos);player.group.position.copy(playerPos)
      G.grounded=true;G.airJump=G.climb=false;G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
      r.prevY=r.floor=pos[1];r.airTime=0;r.immunity=60
      framesFor(count)
    }
    const unfinished=()=>{
      check(G.phase==='play'&&!G.won&&!r.gateClear&&!r.junction,'early finish')
      check((runSoloData.records()[1]?.homeRoutes??0)===prior,'early unlock')
    }
    const keys=()=>{
      stand([-4.3,0,-3.92]);stand([.46,.669,-5.8])
      stand(r.cabinet.portal,30)
      check(s.count===2&&!s.gates.length&&!r.boss.active,'locked gate')
      unfinished()
      stand([-4.3,0,5.1])
      check(s.count===3,'missing keys')
      unfinished()
    }
    check(s.count===0,'unexpected key on entry')
    if(keysFirst)keys()
    if(r.seekingKeys)$('gateGuide').click()
    check(!r.seekingKeys,'star guide')
    for(let i=0;r.stars<limit&&i<120;i++)HomeRun.resolvePickup('star',i,true)
    framesFor(3)
    check(r.stars===limit&&r.seekingKeys===(limit===120)&&r.trail.visible,'star guide at '+limit)
    unfinished()
    if(!keysFirst){
      check(s.keys[r.keyTarget]?.obj.visible,'no guide to a missing key')
      keys()
    }
    if(!r.seekingKeys)$('gateGuide').click()
    check(r.boss.active&&!s.gates.length,'missing boss fight')
    HomeRun.resolveBoss(0)
    framesFor(2)
    check($('starGuide').querySelector('b').textContent.startsWith('密道'),'missing portal guide')
    stand(s.gates[0],18)
    unfinished()
    framesFor(6)
    check(r.gateClear&&G.won&&r.junction,'missing clear after gate dwell')
    return [runSoloData.records()[1].homeRoutes,r.junction.pads.map(b=>b.n)]
  }
  assert.deepEqual(await p.evaluate(fullMission,{keysFirst:true,limit:20,prior:1}),[3,[2,3]])
  assert(await p.evaluate(()=>runSoloData.read(1).stars>=20&&!runSoloData.read(1).roam120Best&&!runSoloData.read(1).roam20Best))
  for(const keysFirst of [true,false]){
    await p.evaluate(()=>{
      goMenu()
      for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.'))localStorage.removeItem(k)
      updateRunBadge()
    })
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring)
    assert.deepEqual(await p.evaluate(fullMission,{keysFirst}),[3,[2,3]])
    assert(await p.evaluate(()=>runSoloData.read(1).stars===120&&runSoloData.read(1).roam120Best>0))
  }
  await p.evaluate(()=>goMenu())
  assert.equal(await p.getAttribute(node(2),'data-state'),'available')
  assert.equal(await p.getAttribute(node(3),'data-state'),'available')
  await p.setViewportSize({width:390,height:844})
  console.log('PASS 320×510 touch, hidden legacy data, tree, key guide, ordinary respawn, zero-life boss/item reset, office and rainforest missions, reward, picker and replay')
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:390,height:844},deviceScaleFactor:1,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.stack)})
    p.setDefaultTimeout(15000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,file),'utf8').replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')
        .replace('r.seed=r.team?.seed??','r.seed=r.team?.seed??window.roamSeed??')})
      if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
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
    await p.goto(base+'index.html?homeStar=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const shot=async name=>{if(process.env.GPU)await p.screenshot({path:'../../outputs/explore-'+name+'.png',timeout:30000})}
    await p.waitForSelector('#runTrial',{state:'visible'})
    await shot('start')
    await p.tap('#runTrial')
    await p.waitForFunction(()=>window.HomeRun?.exploring)
    await p.evaluate(()=>{
      window.checkStarTrail=r=>{
        const fail=message=>{throw Error(r.number+' '+r.name+': '+message)}
        if(r.journey.keys.length!==3||r.spots.length!==120)fail('expected three relics and 120 stars')
        // The top-down silhouettes need to be separate even on different
        // floors. Check the actual quest positions, not the route labels.
        const [sx,,sz]=r.checkpoint
        for(const [i,[label,u,,v]] of r.spots.entries()){
          if(Math.hypot(sx-u,sz-v)<2.18-1e-6)fail(label+' #'+i+' too close to spawn')
          for(const [key,{name,x,z}] of r.journey.keys.entries()){
            const distance=Math.hypot(x-u,z-v)
            const gap=r.number===1?[3.01,2.58,2.78][key]:2.58
            if(!(distance>=gap-1e-6))fail(name+' / '+label+' #'+i+' separated by '+distance+' m')
          }
        }
        // The first twenty spots are landmarks. Most of the other hundred
        // must lead straight to another trail star at the same walking height.
        const trail=r.spots.slice(20)
        const linked=trail.filter(([,x,y,z],i)=>trail.some(([,u,v,w],j)=>
          i!==j&&Math.abs(y-v)<.2&&Math.hypot(x-u,z-w)<=1.55)).length
        if(linked<80)fail('only '+linked+'/100 trail stars have a nearby trail neighbour')
      }
      window.framesFor=(n=1)=>{
        for(let i=0;i<n*2;i++){lastT=performance.now()-1000/60;animate()}
        if(frameErrorShown)throw Error($('err').textContent)
      }
      // No jump or steering input. One contact must carry the player to
      // the indicated platform, then let them stand still on solid ground.
      window.checkVent=(stand,check)=>{
        const r=runState(),{base,target,name}=r.journey.vent
        const [x,y,z]=target
        const arrived=()=>G.grounded&&Math.abs(playerPos.y-y)<.06&&Math.hypot(playerPos.x-x,playerPos.z-z)<.3
        check(y>base[1]&&Math.abs(supportHeight(x,z,y+.06,true)-y)<.06,'fan landing surface '+name)
        r.wingsUntil=0
        stand(base)
        check(!G.grounded&&playerPos.y>base[1],'automatic lift '+name)
        let framed=false
        for(let j=0;j<120&&!G.grounded;j++){
          framesFor(1)
          if(r.number===1&&r.follow.chase.range>1.06)framed=true
        }
        if(r.number===1)check(framed,'air framing')
        check(arrived(),'fan landing '+name)
        for(let j=0;j<30;j++){
          framesFor(1)
          if(!arrived()){check(false,'repeated lift or unstable landing '+name);break}
        }
      }
      if(renderer.getContext){
        window.show=renderer.render.bind(renderer)
        renderer.render=()=>{}
      }
      framesFor()
    })
    const shots=process.env.GPU
    await checkHouse(p)
    await checkBranches(p,shot)
    await checkExpeditions(p)
    await checkFullStick(p)
    await checkHeroPowers(p)
    await p.evaluate(()=>{
      // Seed 688 picks the other three rotating stars on each map, complementing
      // seed 12 in home-run-route. Together they exercise every star position.
      window.roamSeed=688
      // Run the full-star route on a clean profile, without the above isolated clears.
      for(const k of Object.keys(localStorage))if(k.startsWith("homeRun.tree1."))localStorage.removeItem(k)
      updateRunBadge()
    })
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring&&!runState().preview)
    await p.evaluate(()=>framesFor())
    const {jumpExit}=require('./home-run-route.cjs')
    for(const n of [1,2,4,3,5,6,7,9,8,10,11,12,14,13,15,16,17,18,19,20]){
      const data=await p.evaluate(n=>{
        const r=runState()
        function check(ok,s){if(!ok)throw Error(n+' '+s)}
        check(r.explore&&!r.trial&&!r.preview&&!r.arch&&!HomeRun.nearPole,'mode')
        check(r.number===n&&currentBase===runSoloData.courses[n][0],'wrong level')
        check(r.enhanced&&!!r.journey&&!!r.house===(n===1)&&HomeRun.homeCamera===r&&r.follow.chase,'missing camera or adventure')
        check(player.group.getObjectsByProperty('name','runPowerGear').length===1&&r.foes.some(f=>f.scout?.warning),'gear / guard')
        check(!r.journey.rewarded&&r.journey.count===0,'new local mission')
        check(r.goal===120&&r.items.length===120&&r.spots.length===120&&r.stars===0&&
          $('starCount').textContent==='0 / 120','initial stars '+r.stars)
        checkStarTrail(r)
        for(const [i,[name,x,y,z]] of r.spots.entries()){
          if(i<10)continue
          // Landmarks keep their generous clearance. Consecutive trail stars
          // may be closer, but still have to remain individually visible.
          const gap=i<20?.9:.46
          check(r.spots.every(([,a,b,c],k)=>k>=i||Math.hypot(x-a,y-b,z-c)>gap),
            'duplicate position '+name+' #'+i)
        }
        check(r.trail.visible&&$('starGuide').getAttribute('aria-pressed')==='true'&&r.pickups.length===6,'default guide / item count')
        check(r.seekingKeys&&r.journey.keys[r.keyTarget]?.obj.visible,'default relic guide')
        $('gateGuide').click()
        check(!r.seekingKeys&&r.target>=0,'switch to star guide')
        for(const {obj,kind} of r.pickups){
          const extent=new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())
          check(obj.name==='runPickup-'+kind&&obj.children.every(m=>m.isMesh&&m.userData.noCollider)&&
            Math.min(...extent.toArray())>.025,'missing solid pickup '+kind)
        }
        const half=[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10][n]
        check(r.foes.length===half*2&&runPatrolLabel(n).includes(half*2+' 隻小鬼'),'patrol count '+r.foes.length)
        for(const [i,f] of r.foes.entries()){
          check(f.index===i&&f.kind===r.foes[i%half].kind,'patrol type '+i)
          check(f.range>0&&r.foes.every(g=>g===f||Math.hypot(g.x-f.x,g.y-f.y,g.z-f.z)>.74),'stacked ghost '+i)
          if(i>=half&&f.kind==='phase')
            check(f.obj.children[0].material!==r.foes[i-half].obj.children[0].material,'shared fade')
        }
        const max=[0,48,52,56,60,68,72,76,80,84,92,96,100,104,108,120,124,128,136,144,160][n]
        check(r.boss?.max===max&&r.boss.hp===max&&!r.boss.active&&!r.boss.obj.visible,'guardian before awakening')
        check(runPatrolLabel(n).includes(r.boss.name),'guardian label')
        const issue=[]
        const at=(x,y,z,name)=>{
          const h=supportHeight(x,z,y+.06,true)
          if(Math.abs(h-y)>.065||y>playerMaxY()+.01)issue.push([name,x,y,z,h])
        }
        for(const [name,x,y,z] of r.spots)at(x,y,z,name)
        for(const [x,y,z] of [r.checkpoint,...r.ammoSpots,r.chest.position.toArray()])at(x,y,z,'supply')
        $('starGuide').click()
        check(!r.trail.visible,'hide guide')
        if(n===1){
          r.time+=15;framesFor()
          check($('starGuide').classList.contains('guideReady')&&!r.trail.visible,'hint after 15s')
        }
        // In free exploration any landmark can be the last one left.
        const target=r.target
        for(const [i,[name]] of r.spots.entries()){
          r.items.forEach((s,j)=>s.taken=i!==j)
          r.target=-1
          $('starGuide').click()
          check(r.target===i&&r.turn.every(Number.isFinite)&&r.bends.every(a=>a.every(Number.isFinite)),
            'missing route to '+name)
          check($('starGuide').querySelector('b').textContent.startsWith(name+' · '),'guide label '+name)
          $('starGuide').click()
        }
        r.items.forEach(s=>s.taken=false)
        r.target=target
        $('starGuide').click()
        framesFor(2)
        check(r.trail.visible&&r.turn.every(Number.isFinite),'navigation')
        return [r.name,r.foes.length,r.target,r.trail.count,issue]
      },n)
      console.log(n,JSON.stringify(data))
      assert.deepEqual(data[4],[],'unreachable surface on map '+n)
      if(shots&&[1,2,3,5,7,8,10,13,17,20].includes(n)){
        await p.evaluate(()=>show(scene,camera))
        await shot('roam'+n)
      }
      await p.evaluate(n=>{
        const r=runState()
        function check(ok,s){if(!ok)throw Error(n+' '+s)}
        function stand(x,y,z){
          playerPos.set(x,y,z);player.group.position.copy(playerPos)
          G.grounded=true;G.climb=G.airJump=false
          G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
          r.prevY=r.floor=y;r.airTime=0;r.immunity=20;r.nextRoute=0
          framesFor(2)
        }
        if(r.doors){
          stand(...r.doors[0]);framesFor(22)
          check(playerPos.distanceTo(new THREE.Vector3(...r.doors[1]))<.15,'shortcut '+playerPos.toArray())
          framesFor(18)
          check(r.arrived,'no portal bounce')
          stand(...r.checkpoint);stand(...r.doors[1]);framesFor(22)
          check(playerPos.distanceTo(new THREE.Vector3(...r.doors[0]))<.15,'return shortcut')
        }
        for(const [i,a] of r.ammoSpots.entries()){
          const before=r.ammo,already=r.pickups[i].taken
          stand(...a);check(r.pickups[i].taken,'missing item '+i+' '+a)
          const kind=r.powerKinds[i],t={shield:30,speed:30,magnet:45,wings:48,freeze:15}[kind]
          if(kind==='water'){
            check(r.ammo===before+(already?0:60)&&r.counter.textContent===r.ammo+' 發','water gun reload '+r.ammo)
            const loaded=r.ammo
            framesFor(2);check(r.ammo===loaded,'repeat pickup')
          }
          if(t)check(Math.abs(r[kind+'Until']-r.time-t)<.2,'wrong duration '+kind)
        }
        check(!r.unarmed&&r.ammo>=120&&r.wingsUntil>r.time,'water / flight')
        stand(...r.chest.position.toArray());check(r.treasure,'missing chest')
        // End any timed pickup before testing each star's own contact area.
        r.time+=49;framesFor(2)
        check(!HomeRun.canFly,'wing buff must expire before the star walk')
        if(n===1){
          // Random supplies may be near the keys. Test their full duration
          // before visiting the key positions and finishing the star hunt.
          stand(-4.3,0,-3.92);stand(.46,.669,-5.8);stand(-4.3,0,5.1)
          check(r.journey.count===3&&!G.won&&r.seekingKeys,'key mission before full stars')
          $('gateGuide').click()
        }
        // Keep the irregular landmark order and also test the 100 route pickups.
        for(const i of [6,1,9,3,8,7,0,5,4,2,19,13,16,14,10,18,17,15,11,12,...Array.from({length:100},(_,j)=>j+20)]){
          const [name,x,y,z]=r.spots[i]
          if(!r.items[i].taken)stand(x,y,z)
          check(r.items[i].taken&&!r.items[i].obj.visible,'missed or visible '+name)
          check(r.items.every(item=>!!item.taken===!item.obj.visible)&&
            r.items.filter(item=>item.taken).length===r.stars&&
            $('starCount').textContent===r.stars+' / 120','inconsistent pickup '+name)
          if(r.stars<120){
            // A third incidental relic pickup points to the exit. Keep
            // collecting the remaining stars for this optional objective.
            if(r.seekingKeys)$('gateGuide').click()
            check(G.phase==='play'&&r.target>=0&&!r.items[r.target].taken&&r.turn.every(Number.isFinite),'wrong next star '+name)
          }
          if(r.journey.count<3)check(!r.boss.active,'early boss')
        }
        check(r.stars===120&&!G.won&&!r.junction&&G.phase==='play','stars must not finish the stage')
        check(r.trail.visible&&r.seekingKeys,'missing relic route after full stars')
        $('starGuide').click()
        $('gateGuide').click()
        check(r.trail.visible&&r.seekingKeys,'full stars must guide to remaining relics or the gate')
        const s=r.journey
        for(const key of s.keys)if(key.obj.visible)stand(key.x,key.y,key.z)
        check(s.count===3&&!G.won&&!r.junction,'need three relics and a separate gate crossing')
        check(r.boss.active&&!s.gates.length&&$('runBonus').textContent.includes(r.boss.name)&&!r.unarmed,'boss name or blaster')
        HomeRun.resolveBoss(r.boss.hp-1)
        check(r.boss.hp===r.boss.max-1&&$('runBonus').textContent.includes(r.boss.hp+'/'+r.boss.max),'boss damage')
        const lives=r.lives
        HomeRun.resolveBoss(0)
        HomeRun.resolveBoss(0)
        framesFor(2)
        check(!r.boss.active&&!r.boss.obj.visible&&r.lives===lives+1,'single boss reward')
        check($('starGuide').querySelector('b').textContent.startsWith('密道'),'missing portal route')
        const gateArt=r.root.getObjectByName('openPassage0')
        check(gateArt&&gateArt.position.distanceTo(new THREE.Vector3(...s.gates[0]))<.001,'portal alignment')
        const before=runSoloData.read(n)
        check(before.bossDefeated===true&&!before.won,'defeat count independent of clear')
        stand(...s.gates[0]);framesFor(8)
        const meter=gateArt.children.find(m=>m.geometry?.type==='RingGeometry')
        check(gateArt.visible&&meter?.visible&&meter.geometry.drawRange.count>0&&!G.won,'portal timer')
        framesFor(17)
        check(r.stars===120&&r.gateClear&&G.won&&(n===20?G.phase==='end'&&!$('runNext').hidden:G.phase==='play'&&!!r.junction),
          'completion '+JSON.stringify([s.gates[0],playerPos.toArray(),G.phase,G.grounded,r.stars,r.gateClear,s.count]))
        const record=runSoloData.read(n)
        check(record.stars===120&&record.roam120Best>0&&!record.roam20Best&&record.won,'record')
        check(record.bossDefeated===true,'clear changed boss history')
        if(n===1)check(record.homeRoutes===3&&r.routes.join(',')==='2,3','both missions in one run')
        if(n===20)goMenu()
      },n)
      if(n<20){
        await p.evaluate(jumpExit,[0,60])
        await p.evaluate(()=>{
          // jumpExit has verified the carried bonus. Expire it before the
          // first frame so magnets can't grab stars during the spawn checks.
          const r=runState()
          if(r.carry?.gift)r.time+=49
          framesFor(2)
        })
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS formal 20-level campaign, route, items, bosses, shared controls, record and progression')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
