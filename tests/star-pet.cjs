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
  const previousKey="dm.starPet.top.1.試玩小星",newKey="dm.starPet.fly.sync.試玩小星"
  const previousArt=JSON.stringify({colors:["#27cde7","#e7f6ff","#1770ed"],lines:[["#ff375e",12,64,128,192,128]]})
  await p.addInitScript(({previousKey,previousArt})=>{
    if(!sessionStorage.getItem("seededTop")){
      localStorage.setItem(previousKey,previousArt)
      sessionStorage.setItem("seededTop","1")
    }
  },{previousKey,previousArt})
  await p.goto(base)
  await p.locator("#xbPet").waitFor({state:"visible"})
  await shot("home")
  await p.tap("#xbPet")
  assert.equal(await p.innerText("#xbPetName"),"神祕蛋")
  assert.equal(await p.locator("#xbPetSteps [data-pet-stage]").count(),7)
  assert.equal(await p.evaluate(()=>StarPet.art(1)),null,"ignore old spinning top art")
  await p.evaluate(()=>{
    // Inspect the rendered faces and the actual collection icons, including
    // locked previews. An empty palette alone won't catch pre-painted trim.
    function whiteArea(canvas,label){
      const data=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data
      let area=0,bright=0,tinted=0
      for(let k=0;k<data.length;k+=4){
        if(data[k+3]<128)continue
        const r=data[k],g=data[k+1],b=data[k+2]
        // Keep the eyes, outlines and shading. Reject saturated patches of fur.
        if(Math.max(r,g,b)>165&&Math.max(r,g,b)-Math.min(r,g,b)>42)tinted++
        if(Math.min(r,g,b)>210)bright++
        area++
      }
      if(!area||bright<area*.42||tinted>area*.02)throw Error("expected white "+label+" "+JSON.stringify({area,bright,tinted}))
    }
    const names=["神祕蛋","小寵物","幼年期","成長期","完全體","傳說型態","星空神獸"]
    for(let i=0;i<7;i++){
      const d=PetArt.design(i),step=document.querySelector('#xbPetSteps [data-pet-stage="'+i+'"]')
      if(!PetArt.valid(d)||d.lines.length||d.colors.length!==6||d.colors.some(c=>c.toLowerCase()!=="#ffffff"))throw Error("default paint "+i)
      if(!step.textContent.includes(names[i]))throw Error("stage name "+i)
      whiteArea(step.querySelector("canvas"),"portrait "+i)
    }
  })
  console.log("PASS seven blank white pet portraits, old toy artwork ignored")
  await p.tap('[data-pet-stage="6"]')
  assert.equal(await p.innerText("#xbPetName"),"星空神獸")
  assert(await p.isDisabled("#xbTopEdit"))
  assert.equal(await p.evaluate(()=>StarPet.worn()),0)
  await shot("book")
  await p.tap("#xbPetEquip")
  await p.reload()
  await p.locator("#xbPet").waitFor({state:"visible"})
  assert.equal(await p.evaluate(()=>StarPet.worn()),-1)
  // Reproduce a 1,055-star player choosing the 50-star look on a short phone.
  await p.evaluate(()=>{
    for(let i=1;i<=9;i++)runSoloData.save({started:true,won:true,seconds:60,stars:i<9?120:95},i,false)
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
  assert.equal(await p.innerText("#xbPetEquip"),"小寵物・跟隨中")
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
  const coloredFace=await artwork()
  assert(coloredFace!==blank,"tap fills face")
  await p.tap('#xbTopColors button[aria-label="藍色"]')
  await p.tap('#xbTopFill button[data-part="0"]')
  const filled=await artwork()
  assert(filled!==coloredFace,"body colored separately")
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
  const flip=()=>p.tap("#xbTopTools button:nth-child(4)")
  await flip()
  const blankBack=await artwork()
  assert(blankBack!==painted,"turned to back")
  await p.tap("#xbTopTools button:nth-child(2)")
  await p.tap('#xbTopColors button[aria-label="紫色"]')
  await stroke(94,162)
  const paintedBack=await artwork()
  assert(paintedBack!==blankBack,"ink on back")
  await flip()
  assert(await artwork()===painted,"back stroke never paints the face")
  await shot("pet-edit")
  await p.tap("#xbTopSave")
  const saved=await p.evaluate(()=>StarPet.art(1))
  assert.deepEqual(saved.colors,["#337dff","#94dc3a","#ffffff","#ffffff","#ffffff","#ffffff"])
  assert.deepEqual(saved.lines.map(l=>l.back),[false,false,true])
  assert.equal(saved.lines[0].stamp,0)
  assert.equal(saved.lines[1].brush[0],"#ff375e")
  assert(saved.lines[1].brush.length>=6)
  assert.equal(saved.lines[2].brush[0],"#9f67ff")
  assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).custom[1],newKey),saved)
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),previousKey),previousArt)
  assert.equal(await p.evaluate(()=>StarPet.art(0)),null)
  await p.tap("#xbTopEdit");await p.tap("#xbTopReset");await p.tap("#xbTopCancel")
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  // Reopen a single legacy drawing, then use the actual mobile actions.
  await p.tap("#xbTopEdit")
  for(const id of ["#xbTopSave","#xbTopAll"]){
    const box=await p.locator(id).boundingBox()
    assert(box.height>=44&&box.y+box.height<=510&&box.x>=0&&box.x+box.width<=320)
  }
  await p.tap("#xbTopAll")
  assert.match(await p.innerText("#xbPetPaintHint"),/已套用/)
  const checkAll=async()=>p.evaluate(original=>{
    for(let i=0;i<7;i++){
      const d=StarPet.art(i)
      if(!PetArt.valid(d)||d.colors.join()!==original.colors.join()||d.lines.length!==3)throw Error("missing shared paint "+i)
      const [stamp,front,back]=d.lines
      if(stamp.stamp!==0||front.back||!back.back||back.brush[0]!=="#9f67ff")throw Error("wrong side "+i)
      const icon=document.querySelector('[data-pet-stage="'+i+'"] canvas')
      if(icon.toDataURL()!==PetArt.portrait(i,d).toDataURL())throw Error("stale thumbnail "+i)
    }
    const halo=StarPet.art(6).lines[0]
    if(halo.x!==128||halo.y!==103||halo.size>=original.lines[0].size)throw Error("halo stamp alignment "+JSON.stringify(halo))
  },saved)
  await checkAll()
  await shot("shared-pets")
  assert.deepEqual(await look(),[1055,4,1,1,1])
  await p.tap('[data-pet-stage="0"]')
  await p.tap("#xbTopEdit");await p.tap("#xbTopReset");await p.tap("#xbTopSave")
  assert.equal(await p.evaluate(()=>StarPet.art(0).lines.length),0)
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  await p.tap('[data-pet-stage="1"]')
  await p.tap("#xbTopEdit");await p.tap("#xbTopAll")
  await shot("replace")
  await p.tap("#xbReplaceCancel")
  assert.equal(await p.evaluate(()=>StarPet.art(0).lines.length),0)
  await p.tap("#xbTopAll");await p.tap("#xbReplaceApply")
  await checkAll()
  assert(await p.evaluate(()=>!StarPet.paint(6,StarPet.art(1),runSoloData.name,true)&&!StarPet.paint(1,StarPet.art(1),"別人",true)))
  console.log("PASS seven fitted designs, locked previews, independent edits and replacement confirmation")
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
  assert.equal(await p.innerText("#xbPetName"),"小寵物")
  await checkAll()
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),previousKey),previousArt)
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
  await flip()
  assert(await artwork()===paintedBack,"reloaded back renders identically")
  await p.tap("#xbTopTools button:nth-child(2)")
  await p.tap("#xbTopEraser")
  await stroke(108,148)
  assert(await artwork()!==paintedBack,"erased the back")
  await flip()
  assert(await artwork()===painted,"erasing back preserves front")
  console.log("PASS compact layout, two-finger edit, independent front and back")
  await p.tap("#xbTopCancel")
  assert.deepEqual(await p.evaluate(()=>StarPet.art(1)),saved)
  console.log("PASS body and face fills, sticker, brush, erase, reset, undo/redo and save")
  await p.evaluate(()=>{
    runSoloData.setName("造型測試")
    runSoloData.save({won:true,stars:120},1,false)
    runSoloData.save({won:true,stars:80},2,false)
    document.dispatchEvent(new Event("runprogresschange"))
  })
  assert.deepEqual(await look(),[200,2,2,2,2])
  assert.equal(await p.evaluate(()=>StarPet.art(1)),null)
  await p.evaluate(()=>{
    const d=PetArt.design(),owner=runSoloData.name
    d.lines=[{back:true,erase:[13,49,63,120,229]},{back:false,stamp:1,size:42,x:87,y:85,angle:30}]
    if(!StarPet.paint(2,d,owner,true))throw Error("save juvenile")
    const preview=StarPet.art(6)
    if(!PetArt.valid(preview)||preview.lines[0].erase[0]!==10||preview.lines[1].angle!==30)throw Error("scale eraser and sticker")
    if(!StarPet.paint(0,StarPet.art(0),owner,true)||JSON.stringify(StarPet.art(2))!==JSON.stringify(d))throw Error("lossy reapply")
    const set=Storage.prototype.setItem
    try{
      Storage.prototype.setItem=()=>{throw Error("quota")}
      if(StarPet.paint(2,PetArt.design(),owner,true))throw Error("write failure")
    }finally{Storage.prototype.setItem=set}
    if(JSON.stringify(StarPet.art(2))!==JSON.stringify(d))throw Error("failed save lost original")
  })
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
    // The current campaign carries completed stars between levels.
    for(let i=2;i<=20;i++)d.save({won:false,stars:0},i,false)
    d.save({started:true,won:true,stars:49,focus:2,homeRoutes:d.BOTH},1,false)
    document.dispatchEvent(new Event("runprogresschange"))
    a.collect({branch:true,stars:49,number:1})
    check(a.read().stars===49&&a.worn()===0,"no double credit on replay")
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
    check(r.number===2&&StarPet.read().stars===49,"campaign resume "+r.number)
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
    check(scene.getObjectByName("star-pet-0")?.children[0].material.map?.image?.width===512,"shared egg ink on 3D pet")
    check(scene.getObjectByName("star-pet-0")?.visible&&scene.getObjectByName("star-scent")?.visible,"egg look keeps earned hint")
    StarPet.wear(1);StarPet.frame(dt,camera)
    check(r.stars===count&&!nearby.taken,"do not auto-loot")
    const pet=scene.getObjectByName("star-pet-1"),old=pet.position.clone()
    const body=pet.children[0],ink=body.material.map.image,colors=body.geometry.attributes.color
    const art=StarPet.art(1)
    check(ink.width===512&&ink.height===256,"both pet faces on 3D texture")
    for(const [i,line] of art.lines.slice(1).entries()){
      const pixel=ink.getContext("2d").getImageData(128+256*i,128,1,1).data
      check([0,1,2].every(k=>pixel[k]===parseInt(line.brush[0].slice(1+2*k,3+2*k),16))&&pixel[3]===255,"3D custom ink side "+i)
    }
    for(const hex of art.colors.slice(0,2)){
      const target=new THREE.Color(hex)
      let found=false
      for(let j=0;j<colors.count&&!found;j++){
        found=Math.abs(colors.getX(j)-target.r)+Math.abs(colors.getY(j)-target.g)+Math.abs(colors.getZ(j)-target.b)<.02
      }
      check(found,"3D fill "+hex)
    }
    player.group.position.x+=.65
    for(let i=0;i<18;i++)StarPet.frame(dt,camera)
    check(pet.position.distanceTo(old)>.48,"follow")
    check(pet.position.y>player.group.position.y+.04,"flying above the ground")
    player.group.position.x-=.65
    nearby.taken=true;StarPet.frame(dt,camera)
    check(!scene.getObjectByName("star-scent").visible,"taken star")
    check(before.join()===[MESH_COLLIDERS.length,SURFACES.length,colliders.length].join(),"collisions")
    StarPet.hide();check(!pet.parent.visible,"hidden outside main pass")
    nearby.taken=false
    for(const s of found)s.obj.visible=true
    for(let i=0;i<4;i++)drawTest()
  })
  console.log("PASS real office pickup, hatch, following, hints, walls, no auto-pickup or collision")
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
    const heights=[.092,.133,.171,.209,.253,.303,.357]
    let last=0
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
      const wings=[]
      for(let j=0;j<36;j++){
        draw()
        if(i)wings.push(body.morphTargetInfluences[1])
      }
      if(i)check(Math.max(...wings)-Math.min(...wings)>.7,"flying pet flaps wings "+i)
      if(i)check(initial<halfway&&halfway<pet.scale.x,"smooth growth "+i)
      const height=(box.max.y-box.min.y)*body.scale.y*pet.scale.y
      check(height>last*1.12&&height<BODY_HEIGHT,"distinct stage size "+height)
      check(Math.abs(height-heights[i])<heights[i]*.02,"original stage height "+i+": "+height)
      last=height
      check(pet.position.y>player.group.position.y+.04,"airborne "+i)
      check(!body.material.map,"no ink from another nickname "+i)
      const {color}=body.geometry.attributes
      let white=0
      for(let j=0;j<color.count;j++){
        const r=color.getX(j),g=color.getY(j),b=color.getZ(j)
        check(Math.max(r,g,b)<.25||Math.max(r,g,b)-Math.min(r,g,b)<.15,"unpainted 3D fur "+i)
        if(Math.min(r,g,b)>.85)white++
      }
      check(white>color.count*.25,"white 3D pet "+i)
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
  console.log("PASS white flying pet meshes, growth, wings, hide roles, ghost view, spectating, battle, invalid updates and cleanup")
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
