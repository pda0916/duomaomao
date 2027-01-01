// node tests/home-run-heroes.cjs — portrait lobby, saved selection and real adventure physics, offline.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const adventure=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')
const names=['小白','橘喵','跳跳','星寶']
async function check(browser,width,height){
  const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
    viewport:{width,height},deviceScaleFactor:1,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
  const errors=[]
  p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
  p.setDefaultTimeout(15000)
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(!url.href.startsWith(base))return r.abort()
    const file=url.pathname.split('/').pop()
    if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:adventure})
    if(['home-run-art.js','home-run-friends.js','home-run-coop.js','home-run-link.js'].includes(file))
      return r.fulfill({path:path.join(root,file)})
    return r.abort()
  })
  await p.addInitScript(()=>{
    localStorage.setItem('hideSeekName','測試小白')
    localStorage.setItem('hideSeekMaps.v2',JSON.stringify({selected:'office2'}))
    // A card opens the editor first. Stand in only for confirmation here,
    // keeping the actual taps, saved choice and gear checks in this no-GPU test.
    window.createRunPaintModel=()=>{}
    window.openRunStudio=({index,next})=>{
      if(next)throw Error('Expected a saved drawing before launching the course')
      runHeroes.select(index)
      window.confirmedHero=index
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
    window.stepGame=(count=1)=>{
      for(let i=0;i<count;i++){lastT=performance.now()-1000/60;animate()}
      if(frameErrorShown)throw Error($('err').textContent)
    }
  })
  const tab=n=>p.tap('nav [data-page="'+n+'"]')
  async function open(){
    await p.waitForFunction(()=>window.gameReady)
    await tab(1)
    await p.tap('#adventureEntry')
    await p.waitForSelector('#runSolo')
  }
  const hero=i=>p.locator('#runHeroes button[data-hero="'+i+'"]')
  async function choose(i){
    await p.evaluate(()=>{window.confirmedHero=null})
    await hero(i).tap()
    await p.waitForFunction(i=>window.confirmedHero===i,i)
  }
  async function selected(i){
    await p.waitForSelector('#runHeroes')
    assert.equal(await p.locator('#runHeroes button[data-hero]').count(),names.length)
    assert.equal(await p.locator('#runHeroes [aria-pressed=true]').count(),1)
    assert.equal(await hero(i).getAttribute('aria-pressed'),'true')
    assert.equal(await p.evaluate(()=>window.runHeroes.index),i)
    const skill=p.locator('#runHeroSkill')
    assert(await skill.isVisible())
    const description=(await skill.innerText()).trim()
    assert(description)
    return description
  }
  async function start(i){
    await choose(i)
    await selected(i)
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
    assert.deepEqual(await p.evaluate(()=>{
      stepGame(2)
      return [runState().heroIndex,!!player.head.getObjectByName('runHeroGear')]
    }),[i,true],names[i])
  }
  async function quit(){
    if(await p.isHidden('#options'))await p.tap('#configBtn')
    await p.tap('#menuBack')
    await p.waitForFunction(()=>G.phase==='menu'&&!paused&&!window.HomeRun?.active)
    assert.equal(await p.evaluate(()=>!!player.head.getObjectByName('runHeroGear')),false)
    assert(await p.evaluate(()=>player.torso.material===paintParts.torso.material),'Adventure outfit leaked into the lobby')
    await open()
  }
  async function inspectHero(i){
    assert(await p.isVisible('#runHeroFace svg'))
    await p.tap('#configBtn')
    const profile=p.locator('#runHeroProfile')
    assert(await profile.isVisible())
    assert(await profile.locator('svg').first().isVisible())
    const text=await profile.innerText()
    assert(text.includes(names[i])&&text.includes(['吸星','補給','三段跳','無敵'][i]),text)
    if(i===2)assert.doesNotMatch(await p.textContent('#optionNote'),/二段跳/)
    assert.match(text,/個人彩繪/)
  }
  // Place one actual collectible just outside and then on the pickup radius.
  const star=(distance,height)=>p.evaluate(([distance,height])=>{
    const r=runState(),s=r.items[0]
    s.y=playerPos.y+height
    s.obj.position.set(playerPos.x+distance,s.y,playerPos.z)
    stepGame()
    return [r.stars,s.obj.visible]
  },[distance,height])
  const jump=async()=>{
    const before=await p.evaluate(()=>G.vy)
    await p.tap('#btnJump')
    return p.evaluate(before=>{
      const impulse=G.vy-before
      stepGame(10)
      return impulse>.1
    },before)
  }
  const hit=()=>p.evaluate(()=>{
    const r=runState(),f=r.foes.find(f=>f.obj.visible)
    Object.assign(f,{x:playerPos.x,y:playerPos.y+.05,z:playerPos.z,range:0})
    f.obj.position.set(f.x,f.y,f.z)
    r.immunity=0
    stepGame()
    f.obj.visible=false
    return [r.lives,!!r.loss]
  })
  await p.goto(base+'index.html?openExternalBrowser=1&classicRun=1',{timeout:45000})
  await open()
  await selected(0)
  const skills=new Set()
  for(const [i,name] of names.entries()){
    const button=hero(i)
    await choose(i)
    const box=await button.boundingBox()
    assert(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height,name+' clipped')
    assert((await button.innerText()).includes(name))
    skills.add(await selected(i))
  }
  assert.equal(skills.size,names.length)
  await tab(0)
  await p.waitForSelector('#runCreate')
  await selected(3)
  await choose(1)
  await tab(1)
  await selected(1)
  await p.reload({timeout:45000})
  await open()
  await selected(1)
  assert.deepEqual(errors,[])
  const outfits=['#12ab9e','#ce5d20','#8151cd','#eb66ae'].map(s=>s+'@7f7f7f')
  await p.evaluate(outfits=>{
    const art=color=>Object.fromEntries(Object.keys(paintParts).map(k=>[k,color]))
    localStorage.setItem('dm.outfits.1'+runSoloData.suffix(),JSON.stringify({0:{art:art('#89aabb@7f7f7f')}}))
    outfits.forEach((color,i)=>playerBook.saveHeroArt(i,art(color)))
  },outfits)
  if(width===320){
    const painted=i=>p.evaluate(color=>Object.values(paintParts).every(part=>part.solid===color),outfits[i])
    for(const [i,name] of names.entries()){
      await start(i)
      assert(await painted(i),name+' should wear only their own design')
      await inspectHero(i)
      await quit()
    }
    await start(0)
    assert(await painted(0))
    await inspectHero(0)
    assert.equal(await p.evaluate(()=>playerBook.readSlots()[0].art.torso),'#89aabb@7f7f7f')
    await quit()
    assert.deepEqual(errors,[])
    console.log('PASS four distinct painted outfits, settings, hide-and-seek isolation and cleanup')
    await p.close()
    return
  }
  await start(0)
  assert.deepEqual(await star(.91,.4),[0,true])
  assert.deepEqual(await star(.75,3),[0,true])
  assert.deepEqual(await star(.9,.4),[1,false])
  assert.deepEqual([await jump(),await jump(),await jump()],[true,true,false])
  await quit()
  await start(1)
  assert.equal(await p.evaluate(()=>runState().ammo),15)
  assert.deepEqual(await star(.57,.4),[0,true])
  assert.deepEqual(await star(.56,.4),[1,false])
  await p.evaluate(require('./painted-lobby.cjs').prepareCourse,2)
  for(const ammo of [7,37]){
    assert.deepEqual(await p.evaluate(ammo=>{
      HomeRun.exit(false);stopMapBgm();G.phase=G.mode='menu'
      HomeRun.start(2,{ammo,lives:3})
      stepGame()
      return [runState().heroIndex,runState().ammo]
    },ammo),[1,Math.max(15,ammo)])
  }
  await quit()
  // Normal heroes still take damage both on enemy contact and when falling.
  await start(0)
  assert.deepEqual(await hit(),[2,true])
  await p.evaluate(()=>stepGame(90))
  await quit()
  await start(0)
  assert.deepEqual(await p.evaluate(()=>{
    playerPos.set(-8,.05,3);G.grounded=false;G.vy=-1
    stepGame(2)
    return [runState().lives,runState().loss?.hit]
  }),[2,false])
  await p.evaluate(()=>stepGame(90))
  await quit()
  await start(2)
  assert.deepEqual(await star(.57,.4),[0,true])
  assert.deepEqual(await star(.56,.4),[1,false])
  assert.deepEqual([await jump(),await jump(),await jump(),await jump()],[true,true,true,false])
  // Extra air jumps cannot override the finish trampoline's one-shot launch.
  await p.evaluate(()=>{
    const r=runState(),pad=r.finishPad
    playerPos.set(pad.x,pad.y,pad.z)
    player.group.position.copy(playerPos)
    r.floor=r.prevY=playerPos.y
    G.grounded=true;G.climb=G.airJump=false
    moveVel.x=moveVel.z=G.airVX=G.airVZ=G.vy=G.jumpT=0
    stepGame(40)
  })
  assert.equal(await jump(),true)
  assert.equal(await jump(),false)
  assert.equal(await jump(),false)
  assert(await p.evaluate(()=>!!runState().flagFlight))
  await quit()
  await start(3)
  assert.deepEqual(await star(.57,.4),[0,true])
  assert.deepEqual(await star(.56,.4),[1,false])
  // Remove normal spawn grace for each collision, so a one-hit shield would fail here.
  for(let i=0;i<3;i++)assert.deepEqual(await hit(),[3,false])
  // In Home, the second checkpoint includes an ammo refill.
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    playerPos.fromArray(r.checks[1])
    player.group.position.copy(playerPos)
    r.prevY=r.floor=playerPos.y
    G.grounded=true;G.vy=0
    stepGame(2)
    return [r.at,r.stars,r.ammo]
  }),[2,1,30])
  for(let i=0;i<2;i++){
    assert.deepEqual(await p.evaluate(()=>{
      const r=runState(),checkpoint=r.checks[1]
      r.immunity=0
      playerPos.set(-8,.05,3);G.grounded=false;G.vy=-1
      stepGame(2)
      const restored=playerPos.toArray().every((v,i)=>Math.abs(v-checkpoint[i])<.01)
      return [restored,G.phase,r.lives,!!r.loss,r.stars,r.ammo]
    }),[true,'play',3,false,1,30])
  }
  // A live red-ghost shot and an already telegraphed boss impact must
  // resolve normally, without switching the invincible child into loss.
  await p.evaluate(require('./painted-lobby.cjs').prepareCourse,20)
  assert.deepEqual(await p.evaluate(()=>{
    HomeRun.exit(false);stopMapBgm();G.phase=G.mode='menu'
    HomeRun.start(20)
    const r=runState(),s=r.enemyShot,b=r.boss
    stepGame()
    r.immunity=0
    s.owner=r.foes.find(f=>f.kind==='fire')
    s.ball.visible=true;s.mark.visible=false
    s.ball.position.copy(playerPos);s.ball.position.x-=.22;s.ball.position.y+=.23
    s.dir.set(1,0,0);s.remaining=2
    stepGame()
    const hit=s.owner===null&&!s.ball.visible
    playerPos.copy(r.arch.position);r.prevY=r.floor=playerPos.y
    G.grounded=true;G.vy=0
    b.active=true;b.impact=r.time+.001;b.radius=1;b.windup=1
    b.marker.visible=true;b.marker.position.copy(playerPos)
    stepGame()
    return [r.heroIndex,hit,b.struck===r.time,b.active,!!r.loss,r.lives,$('runLives').textContent]
  }),[3,true,true,true,false,3,'無敵'])
  await quit()
  assert.deepEqual(errors,[])
  await p.close()
}
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    await check(browser,320,510)
    await check(browser,390,675)
    console.log('PASS adventure hero picker, saved preferences, gear cleanup, abilities and finish jump')
  }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
