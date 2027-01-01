// node tests/home-run-heroes.cjs — portrait lobby, saved selection and real adventure physics, offline.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const adventure=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={','window.runState=()=>level;window.heroTest={lose,grantPower,spawn,nextEntry,showHeroProfile};window.HomeRun={')
const names=['小白','橘喵','跳跳','星寶']
async function check(browser,width,height){
  const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
    viewport:{width,height},deviceScaleFactor:1,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
  const errors=[]
  p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
  p.setDefaultTimeout(60000)
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(!url.href.startsWith(base))return r.abort()
    const file=url.pathname.split('/').pop()
    if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:adventure})
    if(['home-run-art.js','run-events.js','run-cast.js','run-missions.js'].includes(file))
      return r.fulfill({path:path.join(root,file)})
    return r.abort()
  })
  await p.addInitScript(()=>{
    localStorage.setItem('hideSeekName','測試小白')
    localStorage.setItem('hideSeekMaps.v2',JSON.stringify({selected:'office2'}))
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
  async function open(){
    await p.waitForFunction(()=>window.gameReady&&!document.querySelector('#bootCover'))
    for(const file of ['home-run-art','run-cast','run-events','run-missions','home-run'])
      await p.addScriptTag({url:base+file+'.js'})
  }
  const select=i=>p.evaluate(i=>runHeroes.select(i),i)
  async function start(i,n=1,ammo=0){
    await select(i)
    const data=await p.evaluate(({n,ammo})=>{
      prepareCourse(n)
      HomeRun.start(n,{ammo,lives:3})
      stepGame(2)
      const r=runState()
      return [r.heroIndex,runHeroes.index,r.starReach,HomeRun.canFly,r.infiniteAmmo]
    },{n,ammo})
    assert.deepEqual(data,[i,i,i===0?2:.56,i===2,i===1],names[i])
  }
  async function quit(){
    if(await p.isHidden('#options'))await p.tap('#configBtn')
    await p.tap('#menuBack')
    await p.waitForFunction(()=>G.phase==='menu'&&!paused&&!window.HomeRun?.active)
    assert.equal(await p.evaluate(()=>!!player.head.getObjectByName('runHeroGear')),false)
    assert(await p.evaluate(()=>player.torso.material===paintParts.torso.material),'Adventure outfit leaked into the lobby')
  }
  async function inspectHero(i){
    assert(await p.isVisible('#runHeroFace svg'))
    await p.tap('#configBtn')
    const profile=p.locator('#runHeroProfile')
    assert(await profile.isVisible())
    const text=await profile.innerText()
    assert(text.includes(names[i])&&text.includes(['吸星','無限子彈','永久翅膀','無敵'][i]),text)
    assert.match(text,/個人彩繪/)
  }
  await p.goto(base+'index.html',{timeout:120000})
  await open()
  await select(1)
  await p.reload({timeout:120000})
  await open()
  assert.equal(await p.evaluate(()=>runHeroes.index),1)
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
  // Exercise the real collectible loop with several stars on one clear ray.
  await start(0)
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState(),p=playerPos,stars=r.items.filter(o=>!o.taken).slice(0,4)
    for(const o of r.items)o.obj.visible=false
    for(const [i,d] of [0.2,.81,2,2.01].entries()){
      const s=stars[i]
      s.obj.visible=true
      s.y=p.y+BODY_CENTER
      s.obj.position.set(p.x,s.y,p.z-d)
    }
    const from=r.stars
    stepGame(2)
    return [r.stars-from,...stars.map(s=>s.taken===true)]
  }),[3,true,true,true,false])
  await quit()
  const touch=await p.context().newCDPSession(p)
  const down=async id=>{
    const {x,y,width,height}=await p.locator(id).boundingBox()
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2,id:1}]})
  }
  const up=(type='touchEnd')=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:[]})
  await start(1)
  assert(await p.isVisible('#btnAction'))
  assert.match(await p.innerText('#btnAction'),/無限/)
  await down('#btnAction')
  const last=await p.evaluate(()=>{
    stepGame(90)
    return runState().fireAt
  })
  assert(last>1.2,'held fire did not repeat')
  await up()
  assert.equal(await p.evaluate(()=>{stepGame(25);return runState().fireAt}),last)
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    heroTest.grantPower(r,'water')
    const n=heroTest.nextEntry(r)
    return [r.unarmed,r.ammo,n.ammo,Number.isFinite(n.ammo)]
  }),[false,0,0,true])
  await quit()
  await start(1,2,7)
  await p.keyboard.down('e')
  assert.deepEqual(await p.evaluate(()=>{
    stepGame(120)
    const r=runState()
    const fired=r.fireAt>1.8
    heroTest.lose(r,playerPos.clone())
    const hurt=r.lives===2&&!!r.loss
    stepGame(95)
    return [r.ammo,heroTest.nextEntry(r).ammo,fired,hurt,!!r.loss,r.infiniteAmmo]
  }),[7,7,true,true,false,true])
  await p.keyboard.up('e')
  await quit()
  await start(2)
  assert.match(await p.innerText('#btnJump'),/飛行/)
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    heroTest.grantPower(r,'wings')
    r.time+=80;stepGame(2)
    const wings=[]
    player.group.traverse(o=>{if(o.name.startsWith('runFlightWing'))wings.push(o.visible)})
    return [HomeRun.canFly,wings,document.querySelector('#runPowers').textContent.includes('永久翅膀')]
  }),[true,[true,true],true])
  await down('#btnJump')
  assert(await p.evaluate(()=>{const y=playerPos.y;stepGame(67);return playerPos.y>y+1.85&&flightPointer!==null}))
  await up('touchCancel')
  assert(await p.evaluate(()=>{stepGame(48);return flightPointer===null&&G.vy<0&&G.vy>-2}))
  await p.keyboard.down('Space')
  assert(await p.evaluate(()=>{const y=playerPos.y;stepGame(15);return playerPos.y>y}))
  await p.keyboard.up('Space')
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    heroTest.spawn()
    const ok=HomeRun.canFly
    r.junction={}
    const choosing=HomeRun.canFly
    r.junction=null
    return [ok,choosing]
  }),[true,false])
  await quit()
  await start(2,2)
  assert(await p.evaluate(()=>HomeRun.canFly))
  await quit()
  await start(3,1,7)
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    const old=r.stars
    for(let i=0;i<3;i++)heroTest.lose(r,playerPos.clone())
    heroTest.lose(r)
    const safe=[r.lives,!!r.loss,r.stars===old,r.ammo]
    heroTest.grantPower(r,'wings')
    const temp=HomeRun.canFly
    r.time+=49
    return [...safe,temp,HomeRun.canFly,document.querySelector('#runLives').textContent]
  }),[3,false,true,7,true,false,'無敵'])
  await quit()
  await start(0,1,2)
  assert.deepEqual(await p.evaluate(()=>{
    const r=runState()
    HomeRun.fire()
    return [r.ammo,HomeRun.canFly]
  }),[1,false])
  await quit()
  assert.deepEqual(errors,[])
  await p.close()
}
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    if(!process.argv.includes('--powers'))await check(browser,320,510)
    await check(browser,390,675)
    console.log('PASS 2m stars, unlimited touch and keyboard fire, permanent flight, respawn and ability isolation')
  }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
