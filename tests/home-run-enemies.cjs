// Run with node tests/home-run-enemies.cjs. The route suite plays each
// course. Here isolate the attack windows and prove a missed dodge hurts.
const assert=require("node:assert/strict")
const fs=require("node:fs"),path=require("node:path")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,".."),base="https://localhost/duomaomao/"
const html=require("./painted-lobby.cjs")().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const game=fs.readFileSync(path.join(root,"home-run.js"),"utf8").replace("window.HomeRun={",
  "window.testPatrols={current:()=>level,enemies,enemyFire};window.HomeRun={")

function checkRoster(){
  const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}
  const shared=seeker.ghost.children.find(o=>o.material?.vertexColors).material
  const original=shared.color.getHex()
  const unlock={walk:1,hop:4,fly:7,dash:10,fire:13,armor:16}
  for(let n=1;n<=20;n++){
    const rank=n>10?n-1:n
    if(n>1){
      HomeRun.exit(false)
      stopMapBgm();G.phase=G.mode="menu";startTestCourse(n)
    }
    const r=testPatrols.current(),kinds=new Set(r.foes.map(f=>f.kind))
    for(const [kind,first] of Object.entries(unlock))ensure(kinds.has(kind)===(rank>=first),"Wrong "+kind+" on "+n)
    ensure(r.foes.length===rank+2,"Wrong patrol count on "+n)
    const shooters=r.foes.filter(f=>f.kind==="fire")
    ensure(shooters.length===([1,1,2,2,3,4,5][rank-13]??0),"Wrong red ghost count on "+n)
    for(const f of shooters){
      const robe=f.obj.children.find(o=>o.material?.vertexColors)
      ensure(robe.material.color.getHex()===0xff473a,"Shooter missing red tint on "+n)
    }
    ensure(shared.color.getHex()===original,"Shared ghost tint changed")
    if(rank>=16){
      const slots=r.foes.map((f,i)=>f.armored?i:-1).filter(i=>i!==-1)
      ensure(String(slots)===["5","2,10","1,7,12","2,7,9,18"][rank-16],"Wrong armor slots "+n)
    }
  }
  const r=testPatrols.current()
  const byKind=k=>r.foes.find(f=>f.kind===k)
  const green=byKind("hop"),blue=byKind("fly"),yellow=byKind("dash"),purple=byKind("armor")
  const heights={hop:[],fly:[]}
  r.waiting=true
  const pace=1.9+.12*(r.difficulty-2)
  playerPos.set(yellow.x,yellow.y,yellow.z)
  for(let i=0;i<180;i++){
    r.time=i/60
    testPatrols.enemies(r,1/60)
    for(const f of [green,blue])heights[f.kind].push(f.obj.position.y-f.y)
  }
  ensure(Math.min(...heights.hop)<.001&&Math.max(...heights.hop)>.4,"No jump or landing")
  ensure(Math.min(...heights.fly)>.1&&Math.max(...heights.fly)>.7,"Not hovering")
  r.time=.25/pace
  testPatrols.enemies(r,1/60)
  const near=yellow.obj.position[yellow.axis]-yellow[yellow.axis]
  playerPos.set(40,20,40)
  testPatrols.enemies(r,1/60)
  const far=yellow.obj.position[yellow.axis]-yellow[yellow.axis]
  ensure(near>1.5*far&&near<=yellow.range,"No bounded rush")
  r.waiting=false
}

function checkShot(fps){
  const ensure=(ok,msg)=>{if(!ok)throw Error(msg+" at "+fps+" fps")}
  const r=testPatrols.current(),s=r.enemyShot,shooter=r.foes.find(f=>f.kind==="fire")
  const purple=r.foes.find(f=>f.armored),initialLives=r.lives
  for(const f of r.foes)f.obj.visible=f===purple
  r.immunity=0
  purple.range=0
  G.grounded=G.climb=false
  for(let damage=1;damage<=3;damage++){
    r.time+=.5
    r.prevY=purple.y+.66
    G.vy=-5
    playerPos.set(purple.x,purple.y+.48,purple.z)
    testPatrols.enemies(r,1/fps)
    ensure(G.vy>0&&purple.obj.visible===(damage<3),"Armor did not require three stomps")
    r.time+=1/fps
    playerPos.y+=G.vy/fps
    testPatrols.enemies(r,1/fps)
    ensure(!r.loss&&r.lives===initialLives,"Rebound damaged player")
    if(damage<3)ensure(purple.bands.filter(m=>m.visible).length===2-damage,"Incorrect armor rings")
  }
  ensure(r.stomps===1,"Three stomps should defeat just one ghost")
  G.grounded=true
  const step=(frames=1)=>{
    for(let i=0;i<frames;i++){r.time+=1/fps;testPatrols.enemyFire(r,1/fps)}
  }
  // A clear lane above the scenery, then a solid obstacle in that lane.
  const y=22
  for(const f of r.foes)f.obj.visible=f===shooter
  shooter.obj.position.set(0,y,0)
  playerPos.set(0,y,2.5)
  r.immunity=1
  step(fps)
  ensure(!s.owner,"Shooter targeted protected player")
  r.immunity=0
  MESH_COLLIDERS.push({minX:-1,maxX:1,minY:y,maxY:y+1,minZ:1,maxZ:1.3})
  step(fps)
  ensure(!s.owner,"Shooter locked through wall")
  const wall=MESH_COLLIDERS.pop()
  step(Math.ceil(.25*fps))
  ensure(s.owner===shooter&&s.mark.visible&&s.ball.visible,"Missing warning")
  r.boss.active=true;step()
  ensure(!s.owner&&!s.mark.visible&&!s.ball.visible,"Shooter warning conflicted with boss")
  step(fps)
  ensure(!s.owner,"Shooter fired during boss fight")
  r.boss.active=false;step()
  ensure(s.mark.visible,"Shooter did not resume after boss fight")
  const backup=r.foes.filter(f=>f.kind==="fire").at(-1)
  backup.obj.position.set(.5,y,0)
  backup.obj.visible=true
  step(Math.ceil(.25*fps))
  ensure(s.owner===shooter,"Second shooter interrupted the first warning")
  shooter.obj.visible=false;step()
  ensure(!s.owner&&!s.mark.visible&&!s.ball.visible,"Ghost death left an attack active")
  step(Math.floor(.5*fps))
  ensure(!s.owner&&!s.mark.visible&&!s.ball.visible,"Overlapping attack during recovery")
  step(Math.ceil(.5*fps))
  ensure(s.owner===backup&&s.mark.visible,"No replacement warning")
  const destination=s.target.clone()
  playerPos.x=1.6
  step(fps)
  ensure(!s.mark.visible&&s.ball.visible&&s.target.equals(destination),"Shot followed the runner")
  step(fps*2)
  ensure(!r.loss&&!s.owner,"Dodge did not work")
  playerPos.x=0
  step(Math.ceil(1.15*fps))
  ensure(s.owner,"Expected another attack")
  MESH_COLLIDERS.push(wall)
  step(fps)
  ensure(!r.loss&&!s.owner,"Wall did not stop the shot")
  MESH_COLLIDERS.pop()
  const lives=r.lives
  for(let i=0;i<6*fps&&!r.loss;i++)step()
  ensure(r.loss?.hit&&r.lives===lives-1,"Standing in the line of fire should cost one life")
}

function checkBoss(fps){
  HomeRun.exit(false);stopMapBgm();G.phase=G.mode="menu";startTestCourse(20)
  const r=testPatrols.current(),b=r.boss,pad=r.finishPad
  const check=(ok,msg)=>{if(!ok)throw Error(msg+" @ "+fps+" fps")}
  for(const f of r.foes)f.obj.visible=false
  playerPos.set(pad.x,pad.y,pad.z);player.group.position.copy(playerPos)
  r.floor=r.prevY=playerPos.y;r.immunity=0
  const step=()=>{
    lastT=performance.now()-1000/fps;animate()
    if(frameErrorShown)throw Error($("err").textContent)
  }
  for(let i=0;i<fps*1.06;i++)step()
  check(b.active&&!r.ammo&&!r.arch.visible&&!HomeRun.nearPole,"No free shots at the locked flag")
  camera.updateMatrixWorld(true)
  const pixel=b.obj.position.clone();pixel.y+=.76;pixel.project(camera)
  check(Math.abs(pixel.x)<.9&&Math.abs(pixel.y)<.85,"Automatic boss framing")
  HomeRun.aimAt((pixel.x+1)*innerWidth/2,(1-pixel.y)*innerHeight/2)
  check(HomeRun.fire(),"Out of ammunition softlock")
  for(let i=0;i<fps*.6;i++)step()
  check(b.hp===b.max-1&&b.marker.visible&&b.impact>r.time,"First hit or warning")
  check(r.ammo===0&&r.counter.textContent==="魔王戰","Empty boss shot must not spend a round")
  for(let i=0;i<fps*2&&!r.loss;i++)step()
  check(r.loss?.hit&&r.lives===2&&!b.marker.visible,"Standing still must cost exactly one life")
  for(let i=0;i<fps*1.4;i++)step()
  check(!r.loss&&b.hp===b.max-1&&!r.arch.visible&&r.lives===2,"Boss progress after respawn")
}

async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:"block",viewport:{width:320,height:510}})
    const errors=[]
    p.on("pageerror",e=>errors.push(e.message))
    await p.route("**/*",r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split("/").pop()
      if(file==="index.html")return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
      if(file==="home-run.js")return r.fulfill({contentType:"text/javascript",body:game})
      if(file==="home-run-art.js")return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem("hideSeekName","測試小白")
      localStorage.setItem('homeRun.hero.測試小白','0')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==="animate"?0:frame(fn)
    })
    await p.goto(base+"index.html?classicRun=1",{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    await p.tap('nav [data-page="1"]')
    await p.tap("#adventureEntry")
    await p.tap("#runSolo")
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.evaluate(checkRoster)
    await p.evaluate(checkShot,30)
    await p.evaluate(()=>{
      HomeRun.exit(false);stopMapBgm();G.phase=G.mode="menu";startTestCourse(20)
    })
    await p.evaluate(checkShot,60)
    for(const fps of [30,60])await p.evaluate(checkBoss,fps)
    assert.deepEqual(errors,[])
    console.log("PASS 20 patrol rosters, jump / hover / dash / armor, 30/60 fps warning, cover, dodging and damage")
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
