// Mobile companion regression. All traffic, star records and rooms stay on loopback.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,".."),base="https://localhost/duomaomao/"
const output=process.env.PET_SHOTS
let html=require("./painted-lobby.cjs")()
if(!output)html=html.replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
async function main(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking","--enable-unsafe-swiftshader"]})
 try{
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:510},deviceScaleFactor:1,serviceWorkers:"block"})
  const errors=[]
  p.setDefaultTimeout(65000)
  p.on("pageerror",e=>{errors.push(e.message);console.log(e.message)})
  await p.addInitScript(()=>{
    localStorage.setItem("hideSeekName","試玩小星")
    localStorage.setItem("homeRun.hero.試玩小星","0")
    window.WebSocket=class{constructor(){this.readyState=3}close(){}}
    window.NoGpu=class{
      constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}
      setSize(w,h){this.domElement.width=w;this.domElement.height=h}
      setPixelRatio(r){this.r=r}getPixelRatio(){return this.r}render(){}
    }
    const next=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=f=>f.name==="animate"?0:next(f)
  })
  await p.route("**/*",r=>{
    const u=r.request().url()
    if(!u.startsWith(base))return r.abort()
    const file=new URL(u).pathname.slice("/duomaomao/".length)||"index.html"
    if(file==="index.html")return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
    if(!/^(?:assets\/|vendor\/)?[\w.-]+\.(js|css|webp)$/.test(file))return r.abort()
    let src=path.join(root,file)
    if(!fs.existsSync(src))return r.abort()
    if(file==="home-run.js")return r.fulfill({contentType:"text/javascript",body:fs.readFileSync(src,"utf8").replace("window.HomeRun={start","window.getLevel=()=>level;window.HomeRun={start")})
    return r.fulfill({path:src})
  })
  const shot=async name=>{if(output)await p.screenshot({path:path.join(output,name+".png"),animations:"disabled"})}
  await p.goto(base)
  await p.locator("#xbPet").waitFor({state:"visible"})
  await shot("home")
  await p.tap("#xbPet")
  assert.equal(await p.innerText("#xbPetName"),"初星號")
  assert.equal(await p.locator("#xbPetSteps [data-pet-stage]").count(),7)
  await p.evaluate(()=>{
    // Inspect the rendered faces and the actual collection icons, including
    // locked previews. An empty palette alone won't catch pre-painted trim.
    function whiteArea(canvas,label){
      const data=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data
      let area=0,bright=0
      for(let k=0;k<data.length;k+=4){
        if(data[k+3]<128)continue
        const r=data[k],g=data[k+1],b=data[k+2]
        if(Math.max(r,g,b)-Math.min(r,g,b)>20)throw Error("pre-painted "+label)
        if(Math.min(r,g,b)>210)bright++
        area++
      }
      if(!area||bright<area*.5)throw Error("empty or dark "+label)
      return area
    }
    let previous=0
    for(let i=0;i<7;i++){
      const d=PetArt.design(i)
      if(!PetArt.valid(d)||d.lines.length||d.colors.some(c=>c.toLowerCase()!=="#ffffff"))throw Error("default paint "+i)
      if(PetArt.bladeCount(i)!==i+3)throw Error("blade count "+i)
      whiteArea(PetArt.face(i,d),"face "+i)
      const area=whiteArea(document.querySelector('#xbPetSteps [data-pet-stage="'+i+'"] canvas'),"portrait "+i)
      if(area<=previous)throw Error("portrait not growing "+i+": "+previous+" -> "+area)
      previous=area
    }
  })
  // Previous saves had no per-wing entries and stored strokes as flat arrays.
  assert(await p.evaluate(()=>PetArt.valid({colors:["#27cde7","#e7f6ff","#1770ed"],lines:[["#ff375e",12,64,128,192,128]]})))
  console.log("PASS all seven blank white tops and increasing visible portrait sizes")
  await p.tap('[data-pet-stage="6"]')
  assert.equal(await p.innerText("#xbPetName"),"星空霸主")
  assert(await p.isDisabled("#xbTopEdit"))
  assert.equal(await p.evaluate(()=>StarPet.worn()),0)
  await shot("book")
  await p.tap("#xbPetEquip")
  await p.reload()
  await p.locator("#xbPet").waitFor({state:"visible"})
  assert.equal(await p.evaluate(()=>StarPet.worn()),-1)
  // Reproduce a 1,055-star player choosing the 50-star look on a short phone.
  await p.evaluate(()=>{
    for(let i=1;i<=9;i++)runSoloData.save({won:true,stars:i<9?120:95},i,false)
    document.dispatchEvent(new Event("runprogresschange"))
  })
  const look=()=>p.evaluate(()=>{
    const {stage,stars,appearance}=StarPet.read()
    return [stars,stage,appearance,StarPet.worn(),Number(document.querySelector("#xbPet").dataset.stage)]
  })
  assert.deepEqual(await look(),[1055,4,4,-1,4])
  await p.tap("#xbPet")
  await p.tap('[data-pet-stage="1"]')
  assert.deepEqual(await look(),[1055,4,1,1,1])
  assert.equal(await p.innerText("#xbPetState"),"固定造型")
  assert.equal(await p.innerText("#xbPetEquip"),"疾風翼・跟隨中")
  assert.equal(await p.locator("#xbPetSteps [aria-current]").getAttribute("data-pet-stage"),"1")
  assert.match(await p.innerText("#xbPetNext"),/945 星/)
  await shot("small")
  await p.tap("#xbTopEdit")
  const face=p.locator("#xbTopFace"),session=await p.context().newCDPSession(p)
  const artwork=()=>face.evaluate(canvas=>canvas.toDataURL())
  const touch=async(x,y)=>{
    const box=await face.boundingBox()
    await face.tap({position:{x:box.width*x/256,y:box.height*y/256}})
  }
  async function stroke(x1,x2){
    await face.scrollIntoViewIfNeeded()
    const box=await face.boundingBox()
    for(const [type,x] of [["touchStart",x1],["touchMove",128],["touchMove",x2],["touchEnd",0]]){
      await session.send("Input.dispatchTouchEvent",{type,touchPoints:x?[{id:1,x:box.x+x*box.width/256,y:box.y+box.height/2}]:[]})
    }
  }
  const blank=await artwork()
  assert.notEqual(await p.inputValue("#xbTopPicker"),"#ffffff","visible ink on white")
  const compact=async()=>assert(await p.locator(".xbTopBody").evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1),"tools fit a 320×510 viewport")
  await compact()
  await p.tap("#xbTopTools button:first-child")
  await p.tap('#xbTopColors button[aria-label="綠色"]')
  await touch(128,128)
  const core=await artwork()
  assert(core!==blank,"tap fills core")
  await p.tap('#xbTopColors button[aria-label="藍色"]')
  await touch(128,28)
  const filled=await artwork()
  assert(filled!==core,"one blade painted")
  await p.tap("#xbTopTools button:nth-child(3)")
  await compact()
  await p.tap("#xbTopStamps button:first-child")
  await touch(128,77)
  const stamped=await artwork()
  assert(stamped!==filled,"sticker visible")
  await p.tap("#xbTopUndo")
  assert(await artwork()===filled,"undo sticker")
  await p.tap("#xbTopRedo")
  assert(await artwork()===stamped,"redo sticker")
  await p.tap("#xbTopTools button:nth-child(2)")
  await p.tap('#xbTopColors button[aria-label="紅色"]')
  await stroke(64,192)
  const painted=await artwork()
  assert(painted!==stamped,"brush visible")
  await p.tap("#xbTopEraser")
  await stroke(116,140)
  assert(await artwork()!==painted,"eraser removes ink")
  await p.tap("#xbTopUndo")
  assert(await artwork()===painted,"undo eraser")
  await p.tap("#xbTopReset")
  assert(await artwork()===blank,"reset clears ink and fill")
  await p.tap("#xbTopUndo")
  assert(await artwork()===painted,"undo restores ink and fill")
  await shot("top-edit")
  await p.tap("#xbTopSave")
  const saved=await p.evaluate(()=>StarPet.art(1))
  assert.equal(saved.colors[2],"#94dc3a")
  assert.deepEqual([0,1,2,3].map(i=>saved.wings?.[i]||saved.colors[1]),["#337dff","#ffffff","#ffffff","#ffffff"])
  assert.equal(saved.lines.length,2)
  assert.equal(saved.lines[0].stamp,0)
  assert.equal(saved.lines[1][0],"#ff375e")
  assert(saved.lines[1].length>=6)
  assert.equal(await p.evaluate(()=>StarPet.art(0)),null)
  await p.tap("#xbTopEdit");await p.tap("#xbTopReset");await p.tap("#xbTopCancel")
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  await p.tap('[data-pet-stage="5"]')
  assert.equal(await p.innerText("#xbPetState"),"預覽")
  assert.deepEqual(await look(),[1055,4,1,1,1])
  await p.evaluate(()=>{for(const n of [5,6,-1,1.5,null,"3"])StarPet.wear(n)})
  assert.deepEqual(await look(),[1055,4,1,1,1])
  await p.tap("#xbPetEquip")
  assert.deepEqual(await look(),[1055,4,1,-1,1])
  await p.tap("#xbPetEquip")
  await p.reload()
  await p.locator("#xbPet").waitFor({state:"visible"})
  assert.deepEqual(await look(),[1055,4,1,1,1])
  await p.setViewportSize({width:390,height:675})
  await p.tap("#xbPet")
  assert.equal(await p.innerText("#xbPetName"),"疾風翼")
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  await shot("switched")
  await p.tap("#xbTopEdit")
  assert(await artwork()===painted,"reloaded paint renders identically")
  // Move the sticker with one finger, then enlarge and turn it with two.
  // The entire gesture should be just one undo step.
  await p.tap("#xbTopTools button:nth-child(3)")
  const frame=await face.boundingBox()
  const event=(type,pts)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:pts.map(([x,y],i)=>({
    x:frame.x+frame.width*x/256,y:frame.y+frame.height*y/256,id:i+1
  }))})
  await event("touchStart",[[128,77]])
  await event("touchMove",[[152,95]])
  await event("touchStart",[[152,95],[204,95]])
  await event("touchMove",[[152,95],[212,155]])
  await event("touchEnd",[])
  assert(Number(await p.inputValue("#xbStampSize"))>85,"pinch enlarged the sticker")
  assert(await artwork()!==painted)
  await p.tap("#xbTopUndo")
  assert(await artwork()===painted,"undo entire sticker transform")
  // Touching the screen after rotating the artwork still targets the same blade.
  await p.tap("#xbTopTools button:nth-child(4)")
  for(let k=0;k<3;k++)await p.tap("#xbTurnRight")
  await p.tap("#xbTopTools button:first-child")
  await p.tap('#xbTopColors button[aria-label="藍色"]')
  await touch(228,128)
  assert(await artwork()===painted,"rotation preserves blade hit testing")
  console.log("PASS compact layout, two-finger edit, rotated fill")
  await p.tap("#xbTopCancel")
  console.log("PASS core, individual blade, sticker, brush, erase, reset, undo/redo and save")
  await p.evaluate(()=>{
    runSoloData.setName("造型測試")
    runSoloData.save({won:true,stars:120},1,false)
    runSoloData.save({won:true,stars:80},2,false)
    document.dispatchEvent(new Event("runprogresschange"))
  })
  assert.deepEqual(await look(),[200,2,2,2,2])
  assert.equal(await p.evaluate(()=>StarPet.art(1)),null)
  await p.evaluate(()=>{runSoloData.setName("試玩小星");document.dispatchEvent(new Event("runprogresschange"))})
  assert.deepEqual(await look(),[1055,4,1,1,1])
  await p.tap('[data-pet-stage="0"]')
  await p.evaluate(()=>document.dispatchEvent(new Event("runprogresschange")))
  assert.deepEqual(await look(),[1055,4,0,0,0])
  await p.tap('[data-pet-stage="4"]')
  assert.equal(await p.innerText("#xbPetState"),"自動成長")
  assert.deepEqual(await look(),[1055,4,4,4,4])
  await p.tap("#xbPetClose")
  await p.evaluate(()=>{
    for(let i=1;i<=9;i++)runSoloData.save({won:false,stars:0},i,false)
    document.dispatchEvent(new Event("runprogresschange"))
  })
  console.log("PASS 1055 stars, smaller look, locked preview, follow toggle, reload, nickname isolation and automatic growth")
  await p.evaluate(()=>{
    const check=(ok,label)=>{if(!ok)throw Error(label)}
    const a=StarPet,d=runSoloData
    check(a.worn()===0,"equip")
    const set=count=>{
      for(let i=1;i<=20;i++)d.save({won:true,stars:Math.min(120,Math.max(0,count-(i-1)*120))},i,false)
      document.dispatchEvent(new Event("runprogresschange"))
    }
    const points=[0,50,200,500,1000,2000,2400]
    for(const [i,v] of points.entries()){
      if(v){set(v-1);check(a.worn()===i-1,"early "+v)}
      set(v);check(a.worn()===i&&a.read().stars===v,"stage "+v)
    }
    d.setName("其他角色")
    check(a.read().stars===0&&a.worn()===0,"isolated progress")
    a.equip(false);d.setName("試玩小星")
    check(a.worn()===6,"independent equipment")
    for(const k of Object.keys(localStorage))if(k.startsWith("homeRun.tree1."))localStorage.removeItem(k)
    d.save({won:true,stars:40},1,false)
    d.saveTrail(1,{seed:456,bits:"f".repeat(12)+"1"+"0".repeat(17),at:Date.now(),elapsed:2,keys:0,boss:false,done:false})
    document.dispatchEvent(new Event("runprogresschange"))
    check(a.read().stars===49&&a.worn()===0,"no double credit from trail and clear")
    // A cleared course resumes on the branch selector. Start this test in the level.
    d.save({won:false,stars:0},1,false)
  })
  console.log("PASS touch, seven stages, boundaries, equip reload, two names and no double credit")
  await p.tap("#xbPet");assert.match(await p.innerText("#xbPetNext"),/1 星/);await shot("egg");await p.tap("#xbPetClose")
  await p.tap("#xbPlay")
  await p.waitForFunction(()=>window.HomeRun?.exploring)
  await p.evaluate(()=>{
    const check=(ok,label)=>{if(!ok)throw Error(label)}
    window.MapIntro?.stop()
    const r=getLevel(),dt=1/60
    window.drawTest=()=>{lastT=performance.now()-dt*1000;animate();check(!frameErrorShown,"frame error")}
    check(r.stars===49,"trail resume "+r.stars)
    const start=r.items.find(s=>!s.taken)
    start.obj.position.copy(playerPos);start.y=start.obj.position.y+=BODY_CENTER
    drawTest()
    check(start.taken&&StarPet.read().stars>=50&&StarPet.worn()===1,"real unlock")
    check(!document.querySelector("#petLevelUp").hidden,"hatch message")
  })
  if(output){
    await p.evaluate(()=>{for(let i=0;i<5;i++)drawTest()})
    await shot("evolution")
  }
  await p.evaluate(()=>{
    const check=(ok,label)=>{if(!ok)throw Error(label)}
    const r=getLevel(),dt=1/60
    const found=r.items.filter(s=>!s.taken)
    for(const s of found)s.obj.visible=false
    const nearby=found[0];nearby.obj.visible=true
    nearby.obj.position.copy(playerPos);nearby.y=nearby.obj.position.y+=BODY_CENTER
    nearby.obj.position.z-=1.45
    const count=r.stars
    StarPet.reset()
    const before=[MESH_COLLIDERS.length,SURFACES.length,colliders.length]
    const obstacle={minX:playerPos.x-.3,maxX:playerPos.x+.3,minZ:playerPos.z-.8,maxZ:playerPos.z-.6,minY:playerPos.y,maxY:playerPos.y+1}
    MESH_COLLIDERS.push(obstacle)
    StarPet.frame(dt,camera)
    check(!scene.getObjectByName("star-scent")?.visible,"through wall")
    MESH_COLLIDERS.pop()
    for(let i=0;i<18;i++)StarPet.frame(dt,camera)
    check(scene.getObjectByName("star-scent")?.visible,"missing hint")
    StarPet.wear(0);StarPet.frame(dt,camera)
    check(scene.getObjectByName("star-pet-0")?.visible&&scene.getObjectByName("star-scent")?.visible,"egg look keeps earned hint")
    StarPet.wear(1);StarPet.frame(dt,camera)
    check(r.stars===count&&!nearby.taken,"do not auto-loot")
    const pet=scene.getObjectByName("star-pet-1"),old=pet.position.clone()
    const disk=pet.children[0],angle=disk.rotation.y
    const pixel=disk.children[0].material.map.image.getContext("2d").getImageData(128,128,1,1).data
    const brush=StarPet.art(1).lines[1][0]
    check([0,1,2].every(k=>pixel[k]===parseInt(brush.slice(1+2*k,3+2*k),16))&&pixel[3]===255,"3D custom ink")
    player.group.position.x+=.65
    for(let i=0;i<18;i++)StarPet.frame(dt,camera)
    check(pet.position.distanceTo(old)>.48,"follow")
    check(disk.rotation.y!==angle,"spinning")
    player.group.position.x-=.65
    nearby.taken=true;StarPet.frame(dt,camera)
    check(!scene.getObjectByName("star-scent").visible,"taken star")
    check(before.join()===[MESH_COLLIDERS.length,SURFACES.length,colliders.length].join(),"collisions")
    StarPet.hide();check(!pet.parent.visible,"hidden outside main pass")
    nearby.taken=false
    for(const s of found)s.obj.visible=true
    for(let i=0;i<4;i++)drawTest()
  })
  console.log("PASS real first map pickup, hatch, following, hints, walls, no auto-pickup or collision")
  await shot("hatch")
  await p.evaluate(()=>{
    goMenu()
    StarPet.reset()
    const check=(ok,label)=>{if(!ok)throw Error(label)}
    const a=StarPet,dt=1/60
    G.multi=true;G.phase="hidePhase";G.mode="hide";G.mpRole="hider";G.mpFound=false;G.hiddenSpot=null
    player.group.visible=true
    mp.myId="me";mp.hostId="host";mp.isHost=false;mp.lastStart={round:41}
    mp.players=["me","other","hunter"].map((id,slot)=>({id,slot,name:id,role:slot===2?"seeker":"hider"}))
    mpSetSeekerIds(["hunter"])
    const r=mpEnsureRemote(mp.players[1]);r.hasState=true;r.kid.group.visible=true;r.kid.group.position.copy(player.group.position)
    camera.position.copy(player.group.position);camera.position.z+=2
    const draw=()=>{
      a.hide();a.frame(dt,camera)
      const root=scene.getObjectByName("star-companions")
      return root?.visible?root.children.filter(o=>o.visible&&o.name.startsWith("star-pet-")).length:0
    }
    const ping={};a.ping(ping)
    check(ping.pet===1&&ping.petRound===41,"heartbeat")
    // Compare the real mesh bounds including each model's own scale. Check
    // several frames of each transition, not just the size on the last frame.
    runSoloData.setName("成長測試")
    let last=0,lastRadius=0
    for(const [i,num] of [0,50,200,500,1000,2000,2400].entries()){
      for(let level=1;level<=20;level++)
        runSoloData.save({won:true,stars:Math.max(0,Math.min(120,num-(level-1)*120))},level,false)
      document.dispatchEvent(new Event("runprogresschange"))
      check(draw()===1,"one growing companion")
      const pet=scene.getObjectByName("star-pet-"+i)
      const body=pet.children[0],box=new THREE.Box3().setFromBufferAttribute(body.geometry.attributes.position)
      const initial=pet.scale.x
      for(let j=0;j<31;j++)draw()
      const halfway=pet.scale.x
      for(let j=0;j<36;j++)draw()
      if(i)check(initial<halfway&&halfway<pet.scale.x,"smooth growth "+i)
      const height=(box.max.y-box.min.y)*body.scale.y*pet.scale.y
      check(height>last*1.12&&height<BODY_HEIGHT,"distinct stage size "+height)
      last=height
      // Count the physical blade tips in the merged mesh, ignoring repeated
      // vertices from the top, bottom and edge triangles of each blade.
      const {position,color}=body.geometry.attributes
      let radius=0
      for(let j=0;j<position.count;j++){
        radius=Math.max(radius,Math.hypot(position.getX(j),position.getZ(j)))
        const r=color.getX(j),g=color.getY(j),b=color.getZ(j)
        check(Math.max(r,g,b)-Math.min(r,g,b)<.15,"unpainted 3D trim "+i)
      }
      const tips=new Set()
      for(let j=0;j<position.count;j++){
        const x=position.getX(j),z=position.getZ(j)
        if(Math.hypot(x,z)>radius*.98)tips.add(Math.round(x)+","+Math.round(z))
      }
      check(tips.size===i+3,"3D blade tips "+i+": "+tips.size)
      const scaledRadius=radius*body.scale.x*pet.scale.x
      check(scaledRadius>lastRadius,"3D blade radius "+i)
      lastRadius=scaledRadius
    }
    check(last>.34,"final companion")
    a.wear(1)
    const wornPing={};a.ping(wornPing)
    check(draw()===1&&scene.getObjectByName("star-pet-1")?.visible&&wornPing.pet===1&&a.read().stage===6,"selected mesh and heartbeat")
    runSoloData.setName("試玩小星")
    a.reset()
    const data=a.reply("other",{pet:3,petRound:41})
    check(data&&!a.reply("hunter",{pet:6,petRound:41}),"never send to seeker")
    check(draw()===2,"allies")
    r.hidden=true;check(draw()===1,"hidden ally");r.hidden=false
    G.phase="seekPhase";peekGhostId="hunter";check(!draw(),"peeking");peekGhostId=null
    G.mpFound=true;check(!draw(),"spectator");G.mpFound=false
    G.mpRole="seeker";G.mode="seek";check(!draw(),"seek phase")
    G.phase="hidePhase";check(!draw(),"hide phase")
    G.phase="seekPhase";duel={hp:{me:20,other:20}}
    r.pet=-1
    a.receive({petRound:40,pets:[[1,6]]},"host")
    a.receive({petRound:41,pets:[[1,6]]},"other")
    a.receive({petRound:41,pets:[[1,99]]},"host")
    check(draw()===1,"stale or invalid")
    a.receive({petRound:41,pets:[[1,4]]},"host")
    check(draw()===2,"battle both teams")
    duel.hp.other=0;check(draw()===1,"defeated")
    duel.scope=true;check(!draw(),"scope")
    a.reset();check(!scene.getObjectByName("star-companions"),"cleanup")
  })
  assert.deepEqual(errors,[])
  console.log("PASS hide roles, ghost view, spectating, battle, invalid updates and cleanup")
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
