// node tests/home-run-pole.cjs — offline mobile finish, rewards and replay.
// The long routes are covered by home-run-route.cjs. Here only the initial
// position is set directly. The flag is reached using browser touch events.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=read('home-run.js').replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')

async function test(browser,width,height){
  const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
    viewport:{width,height},deviceScaleFactor:1,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(60000)
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(!url.href.startsWith(base))return r.abort()
    const file=url.pathname.split('/').pop()
    if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
    if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
    return r.abort()
  })
  await p.addInitScript(()=>{
    localStorage.setItem('hideSeekName','測試小白')
    localStorage.setItem('homeRun.hero.測試小白','0')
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
  await p.goto(base+'index.html?openExternalBrowser=1&classicRun=1',{timeout:45000})
  await p.waitForFunction(()=>window.gameReady)
  const session=await p.context().newCDPSession(p)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const tap=id=>p.tap('#'+id)
  async function target(id){
    return p.evaluate(id=>{
      const el=$(id),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      if(r.width<20||r.height<20||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||
         !el.contains(document.elementFromPoint(x,y)))throw Error('Inaccessible '+id+' '+JSON.stringify(r))
      return {x,y,id:id==='joy'?1:2}
    },id)
  }
  const step=(n=1,until='')=>p.evaluate(({n,until})=>{
    const r=runState()
    for(let i=0;i<n;i++){
      const vy=G.vy
      // Sample once, as in home-run-route.cjs. A scheduling pause between
      // reads shouldn't change the simulated 60 Hz jump/contact timing.
      const clock=performance.now,now=clock.call(performance)
      performance.now=()=>now
      try{lastT=now-1000/60;animate()}finally{performance.now=clock}
      if(frameErrorShown)throw Error($('err').textContent)
      if(r.flagFlight&&!r.pole&&G.phase==='play'){
        if(G.airJump||G.climb||r.flagScore!==0)
          throw Error('Extra jump, climbing or scoring before contact '+JSON.stringify({stage:r.number,
            jump:G.airJump,climbing:G.climb,score:r.flagScore,stomps:r.stomps,vy:G.vy,feet:playerPos.toArray()}))
        camera.updateMatrixWorld(true)
        const hero=playerPos.clone()
        hero.y+=BODY_HEIGHT/2
        hero.project(camera)
        if(Math.max(Math.abs(hero.x),Math.abs(hero.y),Math.abs(hero.z))>=1)
          throw Error('Finishing jump off screen '+JSON.stringify(hero))
      }
      if(until==='bounce'&&vy<0&&G.vy>0&&r.flagFlight?.spring)break
      if(until==='end'&&G.phase==='end')break
    }
    return {phase:G.phase,won:G.won,number:r.number,map:currentBase,height:playerPos.y-r.arch.position.y,
      flying:!!r.flagFlight,spring:!!r.flagFlight?.spring,onPole:!!r.pole,score:r.score,flag:r.flagScore,lives:r.lives,climb:G.climb,
      ammo:r.ammo,foes:r.foes.length,boxes:r.pickups.length,stars:r.items.length,
      grounded:G.grounded,jump:G.airJump,paused,dz:playerPos.z-r.arch.position.z,
      distance:Math.hypot(playerPos.x-r.arch.position.x,playerPos.z-r.arch.position.z)}
  },{n,until})
  async function approach(offset=0){
    const from=await p.evaluate(offset=>{
      const r=runState(),g=r.arch.position,pad=r.finishPad
      if(!pad)throw Error('Missing trampoline on course '+r.number)
      // Full runs clear the approach with the blaster in home-run-route.cjs.
      // Here the runner starts after that fight. A patrol crossing the mat
      // (e.g. course 13) would trigger a stomp instead of a spring on descent.
      for(const f of r.foes){
        const dx=Math.abs(f.x-pad.x)-(f.axis==='x'?f.range:0)
        const dz=Math.abs(f.z-pad.z)-(f.axis==='z'?f.range:0)
        if(Math.hypot(Math.max(0,dx),Math.max(0,dz))<=pad.r)f.obj.visible=false
      }
      // For the touch-only pole test, deliver a confirmed co-op win twice.
      if(r.boss?.hp){
        if(pad.obj.visible||r.arch.visible||HomeRun.nearPole)throw Error('Flag was open before boss defeat')
        const ammo=r.ammo
        HomeRun.resolveBoss(1)
        if(r.boss.hp!==1||pad.obj.visible||r.arch.visible||HomeRun.nearPole||r.ammo!==ammo)
          throw Error('Flag or reward triggered with one hit left')
        HomeRun.resolveBoss(0);HomeRun.resolveBoss(0)
        if(!pad.obj.visible||!r.arch.visible||r.ammo!==ammo+30)throw Error('Boss unlock / reward')
      }
      const d=Math.hypot(pad.x-g.x,pad.z-g.z)
      const x=(pad.x-g.x)/d,z=(pad.z-g.z)/d
      // Offsets are relative to the pad centre. A negative offset moves
      // towards the pole and a positive offset steps back along the approach.
      playerPos.set(pad.x+offset*x,pad.y,pad.z+offset*z)
      player.group.position.copy(playerPos)
      r.prevY=r.floor=playerPos.y
      G.grounded=true;G.climb=G.airJump=false
      moveVel.x=moveVel.z=G.airVX=G.airVZ=G.vy=0
      return {x,z,length:d+offset}
    },offset)
    const s=await step(40)
    assert(await p.isHidden('#btnClimb'),'Climb must be hidden near the finish')
    assert(s.phase==='play'&&!s.onPole&&!s.flying&&s.grounded&&
      Math.abs(s.distance-from.length)<.05,JSON.stringify({from,s}))
    return from
  }
  async function forward(jump=false,from={x:0,z:1}){
    const stick=await target('joy'),up={...stick,x:Math.max(1,stick.x-65*from.x),y:Math.min(height-1,stick.y-65*from.z)}
    await touch('touchStart',stick)
    await touch('touchMove',up)
    if(jump)await touch('touchStart',up,await target('btnJump'))
    return up
  }
  async function rebound(){
    // Stop on the frame where a falling runner hits the mat. The spring
    // impulse must come from contact, with no second press of the jump button.
    const s=await step(90,'bounce')
    assert(s.spring&&!s.grounded&&!s.jump&&!s.climb&&!s.onPole&&!s.flag&&
      s.phase==='play'&&Math.abs(s.height)<.03,JSON.stringify(s))
    return s
  }
  async function launch(offset=0){
    const from=await approach(offset)
    const jump=await target('btnJump')
    await tap('btnJump')
    const first=await step(26)
    assert(first.flying&&!first.spring&&!first.jump&&Math.abs(first.height-.90)<.02,
      'Standing on the mat should only allow a normal jump '+JSON.stringify(first))
    const contact=await rebound()
    assert(Math.abs(contact.distance-from.length)<.02,JSON.stringify({contact,from}))
    await forward(false,from)
    const s=await step(5)
    assert(s.phase==='play'&&s.spring&&!s.onPole&&!s.jump&&!s.climb&&s.height>0,JSON.stringify(s))
    return jump
  }
  async function end(){
    const s=await step(130,'end')
    await touch('touchEnd')
    assert(s.won&&s.phase==='end'&&s.onPole,JSON.stringify(s))
    assert(Math.abs(s.distance-.34)<.04,'Expected first physical contact: '+JSON.stringify(s))
    // Independently calculate points from the feet at contact, not the apex.
    const points=500+100*Math.floor(45*Math.min(1,Math.max(0,s.height/3.6))+1e-6)
    assert.equal(s.flag,points,JSON.stringify(s))
    const stable=await step(65)
    assert.deepEqual([stable.score,stable.flag,stable.lives,stable.ammo],[s.score,s.flag,s.lives,s.ammo])
    assert(await p.isVisible('#endWrap'))
    return s
  }
  async function summit(score,lives){
    await launch()
    const s=await end()
    assert(s.height>=3.6&&s.height<=3.71,JSON.stringify(s))
    assert.deepEqual([s.flag,s.score,s.lives],[5000,score,lives],JSON.stringify(s))
    return s
  }
  await tap('adventureEntry')
  await p.tap('nav [data-page="1"]')
  await tap('runSolo')
  await p.waitForFunction(()=>window.HomeRun?.active)
  assert.equal(await p.evaluate(()=>runState().foes.length),3)
  const climb=await target('btnClimb')
  // Standing on the mat and running across it must not launch the player.
  const centre=await approach()
  await forward()
  const walked=await step(95)
  await touch('touchEnd')
  assert(walked.grounded&&!walked.onPole&&walked.dz>.25&&walked.dz<.65&&!walked.flag,JSON.stringify(walked))
  // Jump onto the mat from the pole side, then release the joystick.
  // The first leap is ordinary even if jump is tapped again in the air.
  await approach(-.82)
  await forward(true,{x:0,z:-1})
  const hop=await step(29)
  await touch('touchEnd')
  assert(hop.flying&&!hop.spring&&!hop.jump&&Math.abs(hop.height-.90)<.04,JSON.stringify(hop))
  const vy=await p.evaluate(()=>G.vy)
  await tap('btnJump')
  assert.equal(await p.evaluate(()=>G.vy),vy,'Extra tap before landing changed the jump')
  const firstBounce=await rebound()
  assert(Math.abs(firstBounce.distance-centre.length)<.2,JSON.stringify({firstBounce,centre}))
  const peak=await step(52)
  assert(peak.height>=3.59&&peak.flag===0&&peak.spring&&
    Math.abs(peak.distance-firstBounce.distance)<.02,JSON.stringify(peak))
  // Landing back on the mat rebounds again without scoring. Steer off
  // before the next landing to stop bouncing, still without touching the pole.
  const again=await rebound()
  assert(Math.abs(again.distance-firstBounce.distance)<.02,JSON.stringify(again))
  await forward()
  await step(29)
  await touch('touchEnd')
  const miss=await step(84)
  assert(miss.grounded&&!miss.onPole&&!miss.flying&&miss.phase==='play'&&
    !miss.score&&!miss.flag&&miss.distance<centre.length-.55,JSON.stringify(miss))
  // A normal ground jump near the pole should score low.
  const from=await approach(-1.14)
  const up=await forward(false,from)
  const run=await step(3)
  assert(run.grounded&&!run.onPole&&run.distance<from.length-.01,JSON.stringify({from,run}))
  await touch('touchStart',up,await target('btnJump'))
  const direct=await step(5)
  assert(direct.flying&&!direct.spring&&!direct.jump&&direct.height>0,JSON.stringify(direct))
  const low=await end()
  assert(low.flag>0&&low.flag<5000&&low.score===low.flag&&low.lives===3,JSON.stringify(low))
  assert(await p.isVisible('#runCelebration canvas'))
  await target('btnAgain')
  await tap('btnAgain')
  assert.equal(await p.locator('#runCelebration').count(),0)
  // Jump on the far and near rims. Both should score below the centre.
  await launch(.39)
  const early=await end()
  assert(early.flag>low.flag&&early.flag<5000,JSON.stringify({early,low}))
  await tap('btnAgain')
  await launch(-.35)
  const late=await end()
  assert(late.flag>low.flag&&late.flag<5000,JSON.stringify({late,low}))
  await tap('btnAgain')
  // Repeat the late jump while spamming both button locations. Trying
  // to jump or climb in mid-air must not gain height or start a second jump.
  const jump=await launch(-.35)
  for(const button of [jump,climb,jump,climb]){
    await touch('touchEnd')
    const up=await forward()
    await touch('touchStart',up,button)
    const s=await step(4)
    assert(s.flying&&!s.onPole&&s.phase==='play'&&!s.jump&&!s.climb,JSON.stringify(s))
  }
  const repeated=await end()
  assert.equal(repeated.score,repeated.flag)
  assert(Math.abs(repeated.flag-late.flag)<=100&&Math.abs(repeated.height-late.height)<.04,
    JSON.stringify({late,repeated}))
  await tap('btnAgain')
  // Walk through a real can, finish the stage, and carry its exact remainder
  // into Office. Neither the results screen nor replays can mint extra rounds.
  await forward()
  const pickup=await step(31)
  await touch('touchEnd')
  assert.equal(pickup.ammo,30)
  await step(12)
  const high=await summit(5000,3)
  assert.equal(high.ammo,pickup.ammo)
  const stock=new Map([[2,high.ammo]])
  const verifyStock=(number,rounds,firstCan=false)=>{
    const expected=stock.get(number)+(firstCan?30:0)
    assert.equal(rounds,expected,'Carried rounds at level '+number)
  }
  await tap('runNext')
  // Replaying a course must restart with its original entry total.
  for(let i=0;i<2;i++){
    const before=await step()
    assert.deepEqual([before.number,before.score,before.lives],[2,5000,3])
    assert.equal(before.foes,4)
    verifyStock(2,before.ammo)
    stock.set(3,(await summit(10000,4)).ammo)
    await tap(i===0?'btnAgain':'runNext')
  }
  const maps=['park','canyon','yangmei','market','taipei',
    'harbor','bunker','chronocat','marvelhq','marvelcity','marvelspace','vale','onepiece','budokai','sanctuary','hunter','mugen','infinity']
  for(const [index,map] of maps.entries()){
    const n=index+3
    const s=await step(3)
    assert.deepEqual([s.number,s.map,s.phase,s.stars],[n,map,'play',10])
    verifyStock(n,s.ammo,[15,16,19,20].includes(n))
    assert.deepEqual([s.score,s.lives],[(n-1)*5000,3+Math.floor((n-1)/2)])
    assert(s.boxes>0&&s.foes===(n>10?n-1:n)+2,JSON.stringify(s))
    for(const id of ['btnAction','btnJump','btnClimb'])await target(id)
    await tap('configBtn')
    const paused=await step()
    assert(paused.paused)
    assert.deepEqual(await step(12),paused)
    await tap('resumeGame')
    assert(!(await step()).paused)
    stock.set(n===20?1:n+1,(await summit(n*5000,3+Math.floor(n/2))).ammo)
    if(n===20){
      await target('runFinaleSkip')
      assert.equal(await p.locator('#runFinale canvas').count(),1)
      assert(await p.isHidden('#runNext'))
      assert.match(await p.getAttribute('#runFinaleSkip','aria-label'),/破關.*100,000/)
      const before=await p.evaluate(()=>localStorage.getItem('homeRun.course.1'))
      assert.equal(JSON.parse(before).nextRound.score,100000)
      if(width===320)await tap('runFinaleSkip')
      await p.waitForSelector('#runFinale',{state:'detached',timeout:width===320?6500:66000})
      assert.equal(await p.evaluate(()=>localStorage.getItem('homeRun.course.1')),before)
      assert(await p.isVisible('#runNext'))
      console.log('PASS finale, saved once before',width===320?'touch skip':'automatic reveal')
    }else assert.equal(await p.locator('#runFinale').count(),0)
    await tap('runNext')
  }
  const next=await step()
  assert.deepEqual([next.number,next.score,next.lives],[1,100000,13])
  verifyStock(1,next.ammo)
  await launch()
  await touch('touchEnd')
  await tap('configBtn')
  const frozen=await step()
  assert(frozen.paused)
  assert.deepEqual(await step(30),frozen)
  await tap('menuBack')
  await p.waitForFunction(()=>G.phase==='menu'&&!HomeRun.active&&!paused)
  assert(await p.isHidden('#runHUD'))
  for(const [choice,number,score,lives] of [['runOffice',2,5000,3],['runCourse7',7,30000,6],['runCourse10',10,45000,7],['runCourse11',11,50000,8],['runCourse20',20,95000,12],['runLoop',1,100000,13]]){
    await tap('adventureEntry')
    assert.equal(await p.textContent('#runCleared'),'本輪全通關 20/20')
    assert.equal(await p.textContent('#runCheckpoint'),'下一輪')
    assert.equal(await p.textContent('#runFirstName'),'1-1 我家')
    assert.match(await p.textContent('#runFirstStats'),/13 命.*100,000 分/)
    await tap('runContinue')
    await p.waitForSelector('#runPicker[open]')
    assert.equal(await p.getAttribute('#runLoop','aria-current'),'step')
    for(let n=3;n<=20;n++)assert(await p.isVisible('#runCourse'+n))
    await p.locator('#'+choice).scrollIntoViewIfNeeded()
    await target(choice)
    await tap(choice)
    const saved=await step(4)
    assert.deepEqual([saved.number,saved.score,saved.lives,saved.onPole],[number,score,lives,false])
    verifyStock(number,saved.ammo,number===20)
    if(number===20){
      await p.emulateMedia({reducedMotion:'reduce'})
      await summit(100000,13)
      assert.equal(await p.locator('#runFinale,#runCelebration').count(),0)
      await tap('btnEndMenu')
      await p.emulateMedia({reducedMotion:'no-preference'})
      continue
    }
    await tap('configBtn')
    await tap('menuBack')
  }
  // An older save finished course 7 and offered a new loop. The same
  // entry now belongs to 8. Replay 7 without overwriting that entry.
  await p.evaluate(()=>{
    const save=JSON.parse(localStorage.getItem('homeRun.course.1'))
    for(let n=8;n<=20;n++)delete save.entries[n]
    save.entries[7].ammo=12.35 // An older countdown was displayed as 13 seconds.
    save.nextRound={score:35000,lives:6,credit:7}
    localStorage.setItem('homeRun.course.1',JSON.stringify(save))
    for(let n=8;n<=20;n++)localStorage.removeItem('homeRun.course.'+n)
  })
  await tap('adventureEntry')
  await tap('runContinue')
  await p.waitForSelector('#runPicker[open]')
  assert(await p.isHidden('#runLoop'))
  assert.equal(await p.textContent('#runCleared'),'本輪已過 7/20 關')
  assert.equal(await p.textContent('#runFirstName'),'1-8 鋼鐵倉庫')
  assert.equal(await p.getAttribute('#runCourse8','aria-current'),'step')
  assert.equal(await p.locator('#runPicker .runChoice:enabled').count(),8)
  assert.match(await p.textContent('#runCourse7'),/已過關 ★/)
  assert.match(await p.textContent('#runCourse9'),/通過 1-8 解鎖/)
  assert(await p.isDisabled('#runCourse9'))
  // Even a stale, enabled card can't bypass the saved-state check.
  await p.evaluate(()=>{$('runCourse9').disabled=false;$('runCourse9').click()})
  assert(await p.evaluate(()=>$('runPicker').open&&!HomeRun.active))
  const originalRun=await p.evaluate(()=>localStorage.getItem('homeRun.course.1'))
  await tap('runCourse7')
  for(let attempt=0;attempt<2;attempt++){
    const start=await step()
    assert.deepEqual([start.number,start.lives,start.score],[7,6,30000])
    assert.equal(start.ammo,13,'Legacy countdown converts to whole rounds on load and retry')
    await summit(35000,6)
    assert.equal(await p.textContent('#btnAgain'),'重玩本關')
    assert.match(await p.textContent('#runNext'),/下一關.*鋼鐵倉庫/)
    await tap(attempt?'runNext':'btnAgain')
  }
  const following=await step()
  assert.deepEqual([following.number,following.lives,following.score],[8,6,35000])
  assert.equal(following.ammo,43,'Converted rounds plus one 30-round boss reward')
  await summit(40000,7)
  assert.equal(await p.evaluate(()=>localStorage.getItem('homeRun.course.1')),originalRun)
  assert.deepEqual(await p.evaluate(()=>[7,8,9,10].map(n=>!!runSoloData.read(n).won)),[true,true,false,false])
  await tap('btnEndMenu')
  await tap('adventureEntry')
  await tap('runContinue')
  await p.waitForSelector('#runPicker[open]')
  assert.equal(await p.getAttribute('#runCourse8','aria-current'),'step')
  assert.equal(await p.locator('#runPicker .runChoice:enabled').count(),9)
  assert.match(await p.textContent('#runCourse8'),/已過關 ★/)
  assert(await p.isEnabled('#runCourse9'))
  assert(await p.isDisabled('#runCourse10'))
  console.log('PASS replay and retry 7, clear 8, open 9 only and preserve the existing run')
  await tap('runCourse8')
  const resumed=await step()
  assert.deepEqual([resumed.number,resumed.map,resumed.score,resumed.lives],[8,'harbor',35000,6])
  assert.equal(await p.evaluate(()=>runState().credit),7)
  assert.equal(resumed.ammo,0,'Legacy saves without ammo load empty')
  await tap('configBtn')
  await tap('menuBack')
  await tap('adventureEntry')
  await tap('runSolo')
  await p.waitForFunction(()=>window.HomeRun?.active)
  const fresh=await step(4)
  assert.equal(fresh.number,1)
  assert(await p.isHidden('#runPicker'))
  assert.deepEqual([fresh.score,fresh.lives,fresh.onPole,fresh.climb,fresh.ammo],[0,3,false,false,0])
  await forward(true)
  const moving=await step(6)
  await touch('touchEnd')
  assert(moving.jump&&!moving.onPole&&!moving.climb,JSON.stringify(moving))
  assert.deepEqual(errors,[])
  await p.close()
  console.log('PASS',width,height,'contact scoring, miss, repeat taps, ground/edges/centre',
    low.flag,early.flag,late.flag,high.flag,'20 levels, 100000 points, 13 lives, ammo carry, replay, pause, exit and fresh controls')
}

;(async()=>{
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    for(const [width,height] of [[320,510],[390,675]])await test(browser,width,height)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
