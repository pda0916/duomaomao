// node tests/home-run-pole.cjs — offline mobile finish, rewards and replay.
// The long routes are covered by home-run-route.cjs. Here only the initial
// position is set directly. The flag is reached using browser touch events.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
const html=read('index.html').replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=read('home-run.js').replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')

async function test(browser,width,height){
  const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
    viewport:{width,height},deviceScaleFactor:1,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(12000)
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(!url.href.startsWith(base))return r.abort()
    const file=url.pathname.split('/').pop()
    if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
    if(['home-run-art.js','wifi.css'].includes(file))return r.fulfill({path:path.join(root,file)})
    return r.abort()
  })
  await p.addInitScript(()=>{
    localStorage.setItem('hideSeekName','測試小白')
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
  await p.goto(base+'index.html?openExternalBrowser=1',{timeout:45000})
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
  const step=(n=1,untilEnd=false)=>p.evaluate(({n,untilEnd})=>{
    const r=runState()
    let previous=playerPos.y
    for(let i=0;i<n;i++){
      lastT=performance.now()-1000/60
      animate()
      if(frameErrorShown)throw Error($('err').textContent)
      if(r.pole&&G.phase==='play'){
        if(G.airJump||G.climb||playerPos.y<previous-.001)
          throw Error('Finish must be one upward jump '+[G.airJump,G.climb,previous,playerPos.y])
        camera.updateMatrixWorld(true)
        const hero=playerPos.clone()
        hero.y+=BODY_HEIGHT/2
        hero.project(camera)
        if(Math.max(Math.abs(hero.x),Math.abs(hero.y),Math.abs(hero.z))>=1)
          throw Error('Finishing jump off screen '+JSON.stringify(hero))
      }
      previous=playerPos.y
      if(untilEnd&&G.phase==='end')break
    }
    return {phase:G.phase,won:G.won,number:r.number,map:currentBase,height:playerPos.y-r.arch.position.y,
      onPole:!!r.pole,score:r.score,flag:r.flagScore,lives:r.lives,climb:G.climb,
      ammo:r.ammo,foes:r.foes.length,boxes:r.pickups.length,stars:r.items.length,
      grounded:G.grounded,jump:G.airJump,paused,dz:playerPos.z-r.arch.position.z,
      distance:Math.hypot(playerPos.x-r.arch.position.x,playerPos.z-r.arch.position.z)}
  },{n,untilEnd})
  async function approach(offset){
    const from=await p.evaluate(offset=>{
      const r=runState(),g=r.arch.position
      // New maps use real roofs and ledges. Find a supported run-up at the
      // same height as the pole instead of assuming even ground to the south.
      const dirs=[[0,1],[1,0],[-1,0],[0,-1]]
      for(const length of [1.36,1.1,.95]){
        const dir=dirs.find(([x,z])=>[0,.12,.24,.36,.48].every(d=>
          Math.abs(supportHeight(g.x+x*(length-d)+offset,g.z+z*(length-d),g.y+.1,true)-g.y)<.035))
        if(!dir)continue
        const [x,z]=dir
        playerPos.set(g.x+x*length+offset,g.y,g.z+z*length)
        player.group.position.copy(playerPos)
        r.prevY=r.floor=playerPos.y
        return {x,z,length}
      }
      throw Error('No approach on course '+r.number+' '+JSON.stringify(g))
    },offset)
    const s=await step(40)
    assert(await p.isHidden('#btnClimb'),'Climb must be hidden near the finish')
    assert(s.phase==='play'&&!s.onPole&&s.grounded,JSON.stringify(s))
    return from
  }
  async function forward(jump=false,from={x:0,z:1}){
    const stick=await target('joy'),up={...stick,x:Math.max(1,stick.x-65*from.x),y:Math.min(height-1,stick.y-65*from.z)}
    await touch('touchStart',stick)
    await touch('touchMove',up)
    if(jump)await touch('touchStart',up,await target('btnJump'))
    return up
  }
  async function launch(running=false,offset=0){
    const from=await approach(offset)
    const jump=await target('btnJump')
    if(running){
      const up=await forward(false,from)
      const run=await step(12)
      assert(run.grounded&&!run.onPole&&run.distance<from.length-.16,JSON.stringify({from,run}))
      await touch('touchStart',up,jump)
    }else{
      // Walking all the way to the pole is safe and does not finish the level.
      await forward()
      const base=await step(95)
      await touch('touchEnd')
      assert(base.grounded&&!base.onPole&&base.dz>.25&&base.dz<.65,JSON.stringify(base))
      const waiting=await step(30)
      assert(waiting.phase==='play'&&!waiting.onPole&&waiting.grounded,JSON.stringify(waiting))
      await touch('touchStart',jump)
    }
    const s=await step(5)
    await touch('touchEnd')
    assert(s.phase==='play'&&s.onPole&&!s.jump&&!s.climb,JSON.stringify(s))
    return jump
  }
  async function end(){
    const s=await step(90,true)
    assert(s.won&&s.phase==='end',JSON.stringify(s))
    const stable=await step(65)
    assert.deepEqual([stable.score,stable.flag,stable.lives,stable.ammo],[s.score,s.flag,s.lives,s.ammo])
    assert(await p.isVisible('#endWrap'))
    return s
  }
  async function summit(score,lives){
    await launch(true)
    const s=await end()
    assert.deepEqual([s.flag,s.score,s.lives],[5000,score,lives],JSON.stringify(s))
    return s
  }
  await tap('adventureEntry')
  await tap('runSolo')
  await p.waitForFunction(()=>window.HomeRun?.active)
  assert.equal(await p.evaluate(()=>runState().foes.length),3)
  const climb=await target('btnClimb')
  // An off-center approach must not send the player sliding past the pole.
  await launch(false,.18)
  const low=await end()
  assert(low.flag===3500&&low.score===low.flag&&low.lives===3&&Math.abs(low.height-2.4)<.01,JSON.stringify(low))
  await tap('btnAgain')
  // Repeat a standing jump while pushing up and spamming both button locations.
  // Inputs after takeoff must not change the trajectory or start a second jump.
  const jump=await launch()
  for(const button of [jump,climb,jump,climb]){
    const up=await forward()
    await touch('touchStart',up,button)
    const s=await step(4)
    await touch('touchEnd')
    assert(s.onPole&&s.phase==='play'&&!s.jump&&!s.climb,JSON.stringify(s))
  }
  const repeated=await end()
  assert.equal(repeated.flag,low.flag)
  assert.equal(repeated.score,low.score)
  assert(Math.abs(repeated.height-low.height)<.01,JSON.stringify({low,repeated}))
  await tap('btnAgain')
  // Walk through a real can, finish the stage, and carry its exact remainder
  // into Office. Neither the results screen nor replays can mint extra time.
  await forward()
  const pickup=await step(31)
  await touch('touchEnd')
  assert(pickup.ammo>29&&pickup.ammo<=30,JSON.stringify(pickup))
  await step(12)
  const high=await summit(5000,3)
  assert(high.ammo>25&&high.ammo<pickup.ammo)
  const stock=new Map([[2,high.ammo]])
  const verifyStock=(number,seconds,firstCan=false)=>{
    const expected=stock.get(number)+(firstCan?30:0)
    assert(seconds<=expected&&seconds>expected-.15,JSON.stringify({number,seconds,expected}))
  }
  assert(Math.abs(high.height-3.6)<.01,JSON.stringify(high))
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
    'harbor','bunker','marvelhq','marvelcity','marvelspace','vale','onepiece','budokai','sanctuary','hunter','mugen','infinity']
  for(const [index,map] of maps.entries()){
    const n=index+3
    const s=await step(3)
    assert.deepEqual([s.number,s.map,s.phase,s.stars],[n,map,'play',10])
    verifyStock(n,s.ammo,[14,15,18,19].includes(n))
    assert.deepEqual([s.score,s.lives],[(n-1)*5000,3+Math.floor((n-1)/2)])
    assert(s.boxes>0&&s.foes===n+2,JSON.stringify(s))
    for(const id of ['btnAction','btnJump','btnClimb'])await target(id)
    await tap('configBtn')
    const paused=await step()
    assert(paused.paused)
    assert.deepEqual(await step(12),paused)
    await tap('resumeGame')
    assert(!(await step()).paused)
    stock.set(n===19?1:n+1,(await summit(n*5000,3+Math.floor(n/2))).ammo)
    await tap('runNext')
  }
  const next=await step()
  assert.deepEqual([next.number,next.score,next.lives],[1,95000,12])
  verifyStock(1,next.ammo)
  await launch(true)
  await tap('configBtn')
  const frozen=await step()
  assert(frozen.paused)
  assert.deepEqual(await step(30),frozen)
  await tap('menuBack')
  await p.waitForFunction(()=>G.phase==='menu'&&!HomeRun.active&&!paused)
  assert(await p.isHidden('#runHUD'))
  for(const [choice,number,score,lives] of [['runOffice',2,5000,3],['runCourse7',7,30000,6],['runCourse19',19,90000,12],['runLoop',1,95000,12]]){
    await tap('adventureEntry')
    await tap('runContinue')
    await p.waitForSelector('#runPicker[open]')
    for(let n=3;n<=19;n++)assert(await p.isVisible('#runCourse'+n))
    await p.locator('#'+choice).scrollIntoViewIfNeeded()
    await target(choice)
    await tap(choice)
    const saved=await step(4)
    assert.deepEqual([saved.number,saved.score,saved.lives,saved.onPole],[number,score,lives,false])
    verifyStock(number,saved.ammo,number===19)
    await tap('configBtn')
    await tap('menuBack')
  }
  // An older save finished course 7 and offered a new loop. The same
  // entry now belongs to 8, with later stages still locked.
  await p.evaluate(()=>{
    const save=JSON.parse(localStorage.getItem('homeRun.course.1'))
    for(let n=8;n<=19;n++)delete save.entries[n]
    save.nextRound={score:35000,lives:6,credit:7}
    localStorage.setItem('homeRun.course.1',JSON.stringify(save))
  })
  await tap('adventureEntry')
  await tap('runContinue')
  await p.waitForSelector('#runPicker[open]')
  assert(await p.isHidden('#runLoop'))
  assert(await p.isDisabled('#runCourse9'))
  assert.equal(await p.locator('#runPicker .runChoice').count(),19)
  await tap('runCourse8')
  const resumed=await step()
  assert.deepEqual([resumed.number,resumed.map,resumed.score,resumed.lives],[8,'harbor',35000,6])
  assert.equal(await p.evaluate(()=>runState().credit),7)
  assert.equal(resumed.ammo,0,'Legacy saves without a timer load empty')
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
  console.log('PASS',width,height,'single jump, repeat taps, standing/run-up',low.flag,high.flag,'19 levels, 95000 points, 12 lives, ammo carry, replay, pause, exit and fresh controls')
}

;(async()=>{
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    for(const [width,height] of [[320,510],[390,675]])await test(browser,width,height)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
