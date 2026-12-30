// node tests/home-explore.cjs — optional free-roam home. GPU=1 captures visual checks.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(',process.env.GPU?'new THREE.WebGLRenderer(':'new window.NoGpu(')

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
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,file),'utf8').replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')})
      if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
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
    await p.goto(base+'index.html?homeExplore=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const shot=async name=>{if(process.env.GPU)await p.screenshot({path:'../../outputs/explore-'+name+'.png',timeout:30000})}
    await p.waitForSelector('#runTrial',{state:'visible'})
    await shot('start')
    await p.tap('#runTrial')
    await p.waitForFunction(()=>window.HomeRun?.exploring)
    await p.evaluate(()=>{
      window.steps=(n,dt=1/60)=>{
        for(let i=0;i<n;i++){
          lastT=performance.now()-dt*1000
          animate()
          if(frameErrorShown)throw Error($('err').textContent)
        }
      }
      if(renderer.getContext){
        window.show=renderer.render.bind(renderer)
        renderer.render=()=>{}
      }
      steps(2)
    })
    if(process.env.GPU){
      await p.evaluate(()=>{steps(18);show(scene,camera)})
      await shot("home")
      await p.evaluate(()=>{playerPos.set(-1.24,0,-3.7);camYaw=camYawSm=-.5;eyeTilt=eyeSm=-.23;specSnap=true;steps(5);show(scene,camera)})
      await shot("living")
      return
    }
    assert(await p.isHidden('#btnAction')&&await p.isVisible('#btnClimb'))
    assert(await p.isVisible('#btnJump')&&await p.isVisible('#starGuide'))
    await p.tap('#starGuide')
    assert(!await p.evaluate(()=>runState().trail.visible))
    await p.tap('#starGuide')
    assert(await p.evaluate(()=>runState().trail.visible&&runState().trail.count>0))
    const state=await p.evaluate(()=>{
      const r=runState()
      const check=(ok,msg)=>{if(!ok)throw Error(msg)}
      check(r.stars===0&&r.items.length===20&&r.foes.length===6&&r.lives===3,'start')
      check(r.checkpoint[1]===0&&r.heroIndex===0&&!r.arch&&!r.finishPad&&!HomeRun.nearPole,'floor')
      for(const [name,x,y,z] of r.spots){
        check(Math.abs(supportHeight(x,z,y+.09,true)-y)<.02,name+' support')
        check(findPath(playerPos.x,playerPos.z,x,z,0,y).length,name+' path')
      }
      for(const f of r.foes){
        for(let i=-10;i<=10;i++){
          const pos=new THREE.Vector3(f.x,f.y,f.z);pos[f.axis]+=f.range*i/10
          playerPos.copy(pos);collide(playerPos,WALK_RADIUS,f.y)
          check(playerPos.distanceTo(pos)<.04,'obstructed patrol '+pos.toArray())
        }
      }
      playerPos.fromArray(r.checkpoint)
      for(const id of [0,8]){
        playerPos.fromArray(r.spots[id],1);steps(2)
        check(r.items[id].taken&&r.target!==id,'missed star '+id)
      }
      playerPos.fromArray(r.checkpoint)
      steps(130)
      check(r.stars===2&&r.lives===3&&!r.loss,'floor should not harm')
      // A roaming ghost may be close enough to collect the stair entrance
      // star on contact. Respawning must keep every star already collected.
      playerPos.copy(r.foes[1].obj.position);steps(2)
      check(r.lives===2&&r.loss?.hit,'ghost contact')
      const starsBeforeRespawn=r.stars
      steps(62)
      check(!r.loss&&r.stars===starsBeforeRespawn&&r.items[0].taken&&r.items[8].taken&&r.immunity>0&&playerPos.distanceTo(new THREE.Vector3(...r.checkpoint))<.01,'respawn')
      playerPos.copy(r.foes[1].obj.position);steps(2)
      check(r.lives===2,'respawn immunity')
      const f=r.foes[1]
      playerPos.copy(f.obj.position);playerPos.y=.61;r.prevY=.65;G.grounded=false;G.vy=-2;steps(3)
      check(!f.obj.visible&&r.stomps===1&&G.vy>0,'stomp')
      HomeRun.restart()
      check(HomeRun.exploring&&runState().stars===0&&runState().lives===3,'replay')
      goMenu()
      return [G.phase,document.body.classList.contains('homeExplore'),$('starGuide').hidden]
    })
    assert.deepEqual(state,['menu',false,true])
    console.log('PASS surfaces, patrols, optional hints, contact, respawn, immunity, stomp and retry')
    await p.tap('#runHeroes button[data-hero="3"]')
    await p.tap('#runTrial')
    await p.waitForFunction(()=>window.HomeRun?.exploring&&G.phase==='play')
    await p.tap('#configBtn')
    assert.match(await p.innerText('#runHeroProfile'),/星寶 · 無敵/)
    assert.doesNotMatch(await p.textContent('#optionNote'),/少一條命/)
    assert(await p.evaluate(()=>player.torso.getObjectByName('runHeroSuit')?.visible))
    await p.tap('#resumeGame')
    // Exercise the full route using the normal movement, jump and stair
    // physics. Star Hero lets the test ignore the timing of ghost patrols.
    const trip=await p.evaluate(()=>{
      const r=runState(),log=[],pos=playerPos
      const saved=()=>JSON.stringify(runSoloData.records())
      const before=saved()
      if(r.heroIndex!==3)throw Error('hero')
      const snapshot=()=>[r.stars,...pos.toArray().map(n=>+n.toFixed(2)),r.target]
      function drive(x,z,jump=0){
        if(G.phase!=='play')return
        if(jump)pressJump()
        keys.w=true
        for(let i=0;i<100&&G.phase==='play';i++){
          if(keys.w)camYaw=camYawSm=Math.atan2(pos.x-x,pos.z-z)
          if(i===9&&jump===2)pressJump()
          if(Math.hypot(pos.x-x,pos.z-z)<.115)keys.w=false
          if(!keys.w&&G.grounded)break
          steps(1,1/30)
        }
        keys.w=false
        steps(7,1/30)
        log.push(snapshot())
      }
      // Collect stars at the entrance, halfway up the staircase and at the top.
      drive(1.7,.3)
      drive(1.42,-1.84)
      drive(1.57,-.80)
      drive(2.51,-.76)
      drive(2.51,3.65)
      drive(2.51,-.77)
      drive(.85,-.71)
      drive(1.55,3.5)
      drive(.85,4.12)
      drive(.85,5.25)
      drive(2.27,5.99)
      drive(.85,5.25)
      drive(-1.12,5.22)
      drive(.73,5.51)
      drive(.73,6.44,2)
      drive(-.96,6.45)
      drive(.73,6.44)
      drive(.84,5.2)
      drive(.84,.3)
      drive(-1.1,.35)
      drive(-1.1,1.35,2)
      drive(-.69,2.29)
      drive(-.69,3.47)
      drive(-1.1,3.48)
      drive(-2.84,3.1,1)
      drive(-2.7,1.07,1)
      drive(-1.1,.19)
      drive(-1.8,.25)
      drive(-2.24,-1.66,1)
      drive(-.5,-2.3)
      drive(-1.66,-2.94)
      drive(-1.66,-4.6)
      drive(-1.51,-5.21)
      drive(-2.87,-5.88,1)
      drive(-1.51,-5.21)
      drive(.46,-5.21)
      drive(.46,-5.8,1)
      drive(1.75,-5.82)
      drive(2.69,-6.1,1)
      drive(.46,-5.8,1)
      drive(.3,-3.9,1)
      return {missing:r.spots.filter((_,i)=>!r.items[i].taken),log,phase:G.phase,won:G.won,all:r.stars===20&&r.items.every(i=>i.taken),
        next:$('runNext').hidden,sameSave:before===saved()}
    })
    assert(trip.phase==='end'&&trip.won&&trip.all&&trip.next&&trip.sameSave,JSON.stringify(trip))
    console.log('PASS 20 stars in free order by walking, stairs and jumps, no flag or save change')
    await p.evaluate(()=>{HomeRun.restart();steps(3);goMenu()})
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.active)
    assert(await p.evaluate(()=>HomeRun.exploring&&!runState().preview&&!HomeRun.trial&&!runState().arch&&!$('starGuide').hidden))
    console.log('PASS switch from no-save preview to full campaign')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,2400));process.exitCode=1})
