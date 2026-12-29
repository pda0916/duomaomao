// node tests/roam.cjs — all twenty campaign maps. GPU=1 captures visual checks.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')()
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
    check(r.foes.some(f=>f.scout?.warning),'no patrol warnings')
    stand(.5,0,1.8)
    check(HomeRun.flightSpeed>1,'rug speed')
    stand(-1.13,0,5.19)
    pressJump();framesFor(2)
    check(!G.grounded&&G.vy>5.5,'updraft')
    framesFor(15)
    check(r.follow.chase.range>1.06,'air framing')
    for(const [x,y,z] of [[-2.24,.396,-1.659],[.46,.669,-5.8]]){
      stand(x,y,z)
      check(G.grounded,'standing on pad should not spring')
      G.jumpT=0;pressJump();framesFor(1)
      check(G.vy>3&&G.vy<4.3,'normal takeoff')
      let bounce=0
      for(let i=0;i<80;i++){
        const vy=G.vy;framesFor(1)
        if(vy<0&&G.vy>4.7)bounce++
      }
      check(bounce===1&&G.grounded,'wanted one rebound, got '+bounce)
    }
    stand(-2.02,0,-4.69);framesFor(26)
    check(!house.rewarded&&playerPos.y<.1,'locked portal')
    stand(-2.1,0,-3.92);stand(-2.1,0,5.1)
    check(house.count===3&&!house.keys.some(k=>k.obj.visible),'keys')
    stand(...house.gates[0]);framesFor(25)
    check(house.rewarded&&Math.abs(playerPos.y-2.65)<.01&&gear('runMagnet').visible,'secret deck')
    const until=r.magnetUntil
    framesFor(25)
    check(playerPos.y>2.6&&until===r.magnetUntil,'repeated reward or portal bounce')
    stand(-1.86,2.65,6.47);stand(...house.gates[1]);framesFor(25)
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
  })
  console.log('PASS Home rug, updraft, jump and spring, camera, keys, round trip, local power gear and cleanup')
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
    await p.goto(base+'index.html?homeStar=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const shot=async name=>{if(process.env.GPU)await p.screenshot({path:'../../outputs/explore-'+name+'.png',timeout:30000})}
    await p.waitForSelector('#runTrial',{state:'visible'})
    await shot('start')
    await p.tap('#runTrial')
    await p.waitForFunction(()=>window.HomeRun?.exploring)
    await p.evaluate(()=>{
      window.framesFor=(n=1)=>{
        for(let i=0;i<n;i++){lastT=performance.now()-1000/30;animate()}
        if(frameErrorShown)throw Error($('err').textContent)
      }
      if(renderer.getContext){
        window.show=renderer.render.bind(renderer)
        renderer.render=()=>{}
      }
      framesFor()
    })
    const shots=process.env.GPU
    await checkHouse(p)
    await p.evaluate(()=>goMenu())
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.exploring&&!runState().preview)
    await p.evaluate(()=>framesFor())
    for(let n=1;n<=20;n++){
      const data=await p.evaluate(n=>{
        const r=runState()
        function check(ok,s){if(!ok)throw Error(n+' '+s)}
        check(r.explore&&!r.trial&&!r.preview&&!r.arch&&!HomeRun.nearPole,'mode')
        check(r.number===n&&currentBase===runSoloData.courses[n][0],'wrong level')
        check(!r.house&&!HomeRun.homeCamera&&!player.group.getObjectByName('runPowerGear')&&!r.foes.some(f=>f.scout),'Home effects leaked')
        check(r.items.length===20&&r.stars===0&&$('starCount').textContent==='0 / 20','initial stars '+r.stars)
        for(const [i,[name,x,y,z]] of r.spots.entries()){
          if(i<10)continue
          check(r.spots.every(([,a,b,c],k)=>i===k||Math.hypot(x-a,y-b,z-c)>.9),'duplicate position '+name)
        }
        check(r.trail.visible&&$('starGuide').getAttribute('aria-pressed')==='true'&&r.pickups.length===6,'default guide / item count')
        const half=[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10][n]
        check(r.foes.length===half*2&&runPatrolLabel(n).includes(half*2+' 隻小鬼'),'patrol count '+r.foes.length)
        for(const [i,f] of r.foes.entries()){
          check(f.index===i&&f.kind===r.foes[i%half].kind,'patrol type '+i)
          check(f.range>0&&r.foes.every(g=>g===f||Math.hypot(g.x-f.x,g.y-f.y,g.z-f.z)>.74),'stacked ghost '+i)
          if(i>=half&&f.kind==='phase')
            check(f.obj.children[0].material!==r.foes[i-half].obj.children[0].material,'shared fade')
        }
        const max=[0,24,26,28,30,34,36,38,40,42,46,48,50,52,54,60,62,64,68,72,80][n]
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
        function stand(x,y,z){playerPos.set(x,y,z);G.grounded=true;G.vy=0;G.climb=false;G.airJump=false;r.immunity=20;r.nextRoute=0;framesFor(2)}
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
          const kind=r.powerKinds[i],t={shield:10,speed:10,magnet:15,wings:8,freeze:5}[kind]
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
        r.time+=16;framesFor(2)
        for(const i of [6,1,9,3,8,7,0,5,4,2,19,13,16,14,10,18,17,15,11,12]){
          const [name,x,y,z]=r.spots[i]
          if(!r.items[i].taken)stand(x,y,z)
          check(r.items[i].taken,'missed '+name)
          if(r.stars<20){
            check(G.phase==='play'&&r.target>=0&&!r.items[r.target].taken&&r.turn.every(Number.isFinite),'wrong next star '+name)
            check($('starCount').textContent===r.stars+' / 20','count display')
          }
          if(r.stars<16)check(!r.boss.active,'early boss')
          if(r.stars>=16&&r.stars<20){
            check(r.boss.active||r.boss.hp===0,'boss arrival')
            if(r.boss.hp===r.boss.max){
              check($('runBonus').textContent.includes(r.boss.name)&&!r.unarmed,'boss name or blaster')
              HomeRun.resolveBoss(r.boss.hp-1)
              check(r.boss.hp===r.boss.max-1&&$('runBonus').textContent.includes(r.boss.hp+'/'+r.boss.max),'boss damage')
            }
            if(n%2===0&&r.boss.hp){
              const lives=r.lives
              HomeRun.resolveBoss(0)
              HomeRun.resolveBoss(0)
              check(!r.boss.active&&!r.boss.obj.visible&&r.lives===lives+1,'single boss reward')
            }
          }
        }
        check(r.stars===20&&G.phase==='end'&&G.won&&!$('runNext').hidden,'completion')
        const record=runSoloData.read(n)
        check(record.stars===20&&record.roam20Best>0&&record.won,'record')
        if(n<20){$('runNext').click();framesFor(2)}
        else goMenu()
      },n)
    }
    assert.deepEqual(errors,[])
    console.log('PASS formal 20-level campaign, route, items, bosses, shared controls, record and progression')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
