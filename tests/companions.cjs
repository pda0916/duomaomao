// Portrait, offline, fixed 60 Hz. Recruitment uses real mission and collision
// ticks but skips travel. Skill checks isolate ranges, cover and cooldowns.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..')
const {chromium}=require(require.resolve('playwright-core',{paths:[root]}))
const base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8').replace('window.HomeRun={',`
  window.companionTest={state:()=>level,floorChoices,standingFloor,coverLimit,grantPower,enemies}
  window.HomeRun={`)

// Run in the isolated browser context. No precooked quest flags or grants.
function recruitment({n,earned,kind}){
  const check=(ok,label)=>{if(!ok)throw Error(runCode(n)+' '+label)}
  if(HomeRun.active)HomeRun.exit(false)
  stopMapBgm();G.phase=G.mode='menu'
  prepareCourse(n)
  HomeRun.start(n)
  const r=companionTest.state(),m=r.mission
  const party=r.root.getObjectByName('chapter-mission')
  const actors=id=>party.children.filter(o=>o.visible&&o.userData.companion===id).length
  const kinds=['snow','boo','bolt','drake']
  const expect=(ids,phase)=>{
    for(const id of kinds){
      check(!!runSoloData.hasAlly(id)===ids.includes(id),phase+' saved '+id)
      check(actors(id)===Number(ids.includes(id)),phase+' active '+id+' x'+actors(id))
    }
  }
  r.heroIndex=3
  const step=()=>HomeRun.tick(1/60)
  step()
  expect(earned,'entry')
  if(!kind)return 'retained '+(earned.join(', ')||'no free allies')
  const use=document.querySelector('#chapterQuest .questAction')
  let interacted=false
  for(let frame=0;!m.done&&frame<2200;frame++){
    const enemy=r.foes.find(f=>f.questEnemy&&f.obj.visible)
    const target=enemy?.obj.position||m.target()
    if(target){
      playerPos.copy(target)
      if(enemy)playerPos.y+=.455
      G.grounded=!enemy;G.vy=0;G.climb=false
      r.prevY=playerPos.y+.1;r.floor=target.y
    }
    step()
    if(!use.hidden){
      check(!runSoloData.hasAlly(kind)&&!actors(kind),'recruited before interaction')
      use.click()
      interacted=true
      if(n===8)check(!m.done&&runSoloData.hasAlly(kind)&&actors(kind)===1,'missing repaired robot before escort')
    }
    if(!m.done&&!interacted&&!earned.includes(kind))
      check(!runSoloData.hasAlly(kind)&&!actors(kind),'premature recruit '+kind)
  }
  check(m.done,'mission incomplete: '+m.hint())
  if(n===1||n===8)check(interacted,'skipped rescue/repair action')
  expect([...earned,kind],'after mission')
  return (earned.includes(kind)?'replayed without duplicating ':'recruited ')+kind
}

async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',
    args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:360,height:570},deviceScaleFactor:1,
      isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),file=url.pathname.split('/').pop()
      if(!url.href.startsWith(base))return route.abort()
      if(file==='index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return route.fulfill({contentType:'text/javascript',body:game})
      const src=path.join(root,file)
      if(/\.(js|css)$/.test(file)&&fs.existsSync(src))return route.fulfill({path:src})
      return route.abort()
    })
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','夥伴測試')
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
    async function boot(){
      if(page.url().startsWith(base))await page.evaluate(()=>{localStorage.clear();sessionStorage.clear()})
      await page.goto(base+'index.html?openExternalBrowser=1',{timeout:120000})
      await page.waitForFunction(()=>window.gameReady,null,{timeout:120000})
      for(const name of ['home-run-art','run-cast','run-events','run-missions','home-run'])
        await page.addScriptTag({url:base+name+'.js'})
    }
    await boot()
    const earned=[]
    for(const [n,kind] of [[20],[1,'snow'],[4,'boo'],[8,'bolt'],[14,'drake'],[4,'boo'],[15]]){
      const result=await page.evaluate(recruitment,{n,kind,earned})
      if(kind&&!earned.includes(kind))earned.push(kind)
      console.log('PASS',n,result)
    }
    // Keep the robot out of the dragon-only damage test and vice versa.
    const grants={3:['snow'],4:['boo'],11:['bolt'],15:['drake'],20:['snow','boo','bolt']}
    for(const n of [1,3,4,11,15,20]){
      if(n===1||n===15)await boot()
      const result=await page.evaluate(({n,allies})=>{
        const {state,floorChoices,standingFloor,coverLimit,grantPower,enemies}=companionTest
        const check=(ok,label)=>{if(!ok)throw Error(runCode(n)+' '+label)}
        if(HomeRun.active)HomeRun.exit(false)
        stopMapBgm()
        G.phase=G.mode='menu'
        for(const kind of allies)runSoloData.recruit(kind)
        prepareCourse(n)
        HomeRun.start(n)
        let r=state()
        r.time=10;r.immunity=0;r.heroIndex=0
        const step=(frames=1)=>{
          for(let i=0;i<frames;i++){r.time+=1/60;r.mission.tick(1/60)}
        }
        if(n===1){
          r.lives=1;step()
          check(r.lives===1,'Snow healed before rescue')
          return 'no help before rescue'
        }
        if(n===3){
          playerPos.copy(r.chest.position)
          step()
          check(r.lives===3,'Snow granted extra life at full health')
          check(document.querySelector('#runTip').textContent.includes('寶箱'),'missing chest hint')
          r.lives=0;step()
          check(r.lives===0,'Snow revived a defeated player')
          r.lives=1;r.heroIndex=3;step()
          check(r.lives===1,'invincible hero consumed heal')
          r.heroIndex=0;step()
          check(r.lives===2&&document.querySelector('#runLives').textContent.includes('2'),'heal or lives HUD')
          r.lives=1;r.time+=60;step()
          check(r.lives===1,'repeat heal on same attempt')
          HomeRun.restart()
          r=state()
          r.lives=2;r.heroIndex=0;r.time=10;r.immunity=0;step()
          check(r.lives===3,'restart did not reset Snow')
          return 'Snow chest hint, limited heal and restart'
        }
        // Pick actual standing positions. For a clear lane, also leave room
        // at either side for the moving helpers and their lines of fire.
        const b=r.boss,floor=floorChoices(r)
        const cover=MESH_COLLIDERS.filter(w=>w.minY<1&&w.maxY>.12)
        function place(obj,range,blocked=false){
          for(const [x,y,z] of floor){
            if(r.inSpawn(x,y,z))continue
            const from=new THREE.Vector3(x,y,z)
            for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
              const to=new THREE.Vector3(x+dx*range,y,z+dz*range)
              if(r.inSpawn(to.x,y,to.z)||standingFloor(to.x,y,to.z)===null)continue
              if(blocked){
                const eye=from.clone().setY(y+BODY_CENTER)
                const ray=to.clone().setY(y+(n===4?.24:.66)).sub(eye),span=ray.length()
                if(coverLimit(eye,ray.normalize(),span)>=span-.05)continue
              }else{
                const w=dz?1.05:.25,h=dx?1.05:.25
                if(cover.some(o=>o.minX<Math.max(x,to.x)+w&&o.maxX>Math.min(x,to.x)-w&&
                  o.minZ<Math.max(z,to.z)+h&&o.maxZ>Math.min(z,to.z)-h))continue
              }
              camYaw=Math.atan2(dx,dz)
              playerPos.copy(from);obj.position.copy(to)
              // Let companions take their formation before showing the
              // target, then allow a complete idle scan in each assertion.
              obj.visible=false;step(60);obj.visible=true
              return
            }
          }
          throw Error(runCode(n)+' missing floor pair at '+range+' m, blocked='+blocked)
        }
        if(n===4){
          const [foe,second,far,hidden]=r.foes.filter(f=>!f.faded&&!f.scout)
          for(const f of r.foes)f.obj.visible=false
          place(foe.obj,2.2,true);step(12)
          check(!foe.iceUntil,'Boo froze through cover')
          place(foe.obj,2.5);step(12)
          check(!foe.iceUntil,'Boo froze a distant enemy')
          place(foe.obj,3.5)
          far.obj.visible=second.obj.visible=true
          far.obj.position.copy(foe.obj.position)
          foe.obj.position.lerpVectors(playerPos,far.obj.position,2.3/3.5)
          second.obj.position.lerpVectors(playerPos,foe.obj.position,.5)
          hidden.obj.position.copy(second.obj.position)
          grantPower(r,'freeze')
          const until=r.freezeUntil
          step(12)
          check(r.freezeUntil===until&&!foe.iceUntil,'Boo interfered with time stop')
          r.time=until;step()
          const first=r.time,iceEnd=first+2.5
          check(Math.abs(foe.iceUntil-iceEnd)<1e-6&&Math.abs(second.iceUntil-iceEnd)<1e-6,'local freeze duration')
          check(!far.iceUntil&&!hidden.iceUntil&&!b.iceUntil&&r.freezeUntil===until,'freeze leaked beyond live targets')
          r.time=first+14-2/60;step()
          check(!(foe.iceUntil>r.time),'Boo cast before cooldown')
          step(2)
          check(Math.abs(foe.iceUntil-(first+16.5))<.02,'Boo did not cast again after 14 s')
          const ice=r.root.getObjectByName('companion-skills')
          check(ice.visible&&ice.geometry.drawRange.count>0,'no frost effect')
          for(const f of r.foes)f.obj.visible=f===foe
          r.prevY=playerPos.y;r.immunity=0;G.vy=0
          foe.obj.position.copy(playerPos)
          const lives=r.lives
          for(let i=0;i<12;i++){step();enemies(r,1/60)}
          check(!r.loss&&r.lives===lives&&foe.obj.position.distanceTo(playerPos)<.001,'iced ghost moved or hurt player')
          foe.obj.visible=false;step()
          check(!ice.visible,'ice lingered after defeating the ghost')
          foe.obj.visible=true;r.immunity=10
          while(r.time<=foe.iceUntil){step();enemies(r,1/60)}
          const thawed=foe.obj.position.clone()
          for(let i=0;i<30;i++){step();enemies(r,1/60)}
          check(thawed.distanceTo(foe.obj.position)>.001,'ghost did not resume patrol')
          return 'Boo local freeze, cover, time stop, cooldown, contact and thaw'
        }
        // Satisfy prior kill and star requirements, then interact with the
        // real objectives. Boss damage must work after the quest UI closes.
        r.stomps=15;r.stars=60
        for(let i=0;i<300&&!r.mission.done;i++){
          const goal=r.mission.target()
          if(goal)playerPos.copy(goal)
          step()
          const use=document.querySelector('#chapterQuest .questAction')
          if(!use.hidden)use.click()
        }
        check(r.mission.done,'mission incomplete: '+r.mission.hint())
        const hp=b.hp
        place(b.obj,2);step(12)
        check(!b.active&&b.hp===hp,'inactive boss took damage')
        b.active=b.obj.visible=true
        place(b.obj,3,true);step(12)
        check(b.hp===hp,'boss hit through cover')
        const range=n===15?3.5:6
        place(b.obj,range+.1);step(12)
        check(b.hp===hp,'boss hit beyond range')
        place(b.obj,n===20?2:range-.1)
        for(let i=0;i<12&&b.hp===hp;i++)step()
        const damage=n===11?1:n===15?2:3
        const shot=r.root.getObjectByName('companion-skills')
        check(shot.visible&&shot.geometry.drawRange.count>0,'no attack effect')
        const geo=shot.geometry
        for(let i=0;i<geo.drawRange.count;i++){
          const y=geo.attributes.position.getY(geo.index.getX(i))
          check(Math.abs(y-playerPos.y)<2,'vertical offset of attack effect')
        }
        check(b.hp===hp-damage,'first attack dealt '+(hp-b.hp)+' instead of '+damage)
        step(119)
        check(b.hp===hp-damage,'second attack before 2 s')
        step(2)
        const afterBolt=hp-damage-(n===15?0:1)
        check(b.hp===afterBolt,'Bolt 2 s cooldown')
        step(58)
        check(b.hp===afterBolt,'Drake hit before 3 s')
        step(2)
        check(b.hp===afterBolt-(n===11?0:2),'Drake 3 s cooldown')
        b.hp=2
        step(361)
        check(b.active&&b.hp===1&&!r.journey.gates.length,'companions took the last HP or opened the gate')
        return (n===11?'Bolt':n===15?'Drake':'Bolt + Drake')+' attack, range, cover, cooldown and last HP'
      },{n,allies:grants[n]||[]})
      console.log('PASS',n,result)
    }
    if(errors.length)throw Error(errors.join('\n'))
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
