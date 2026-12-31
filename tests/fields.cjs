// Local mobile browser, real asset downloads and cache. No game servers.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,"..")
const html=require('./partial-lobby.cjs')()
  .replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const data=["navigation.json","harbor.bin","canyon.bin","market.bin","park.bin","bunker.bin","taipei.bin"]

async function compare(id){
  const check=(ok,where)=>{if(!ok)throw Error(id+" "+where)}
  const equal=(a,b,label)=>{
    check(a.length===b.length,label+" size")
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw Error(id+" "+label+" at "+i)
  }
  const source=stationMaps[id]
  let start=performance.now()
  const original=planField(source,false)
  while(!original.ready)original.steps.next()
  const generated=performance.now()-start
  start=performance.now()
  const loaded=planField(source)
  await loaded.loading
  while(!loaded.ready)loaded.steps.next()
  const unpack=performance.now()-start
  check(loaded.prebuilt,"not prebuilt")
  let vertices=0,materials=new Set()
  const visit=(a,b)=>{
    check(a.name===b.name&&a.type===b.type&&a.children.length===b.children.length,"hierarchy")
    check(!!a.userData.scenery===!!b.userData.scenery&&a.castShadow===b.castShadow&&a.receiveShadow===b.receiveShadow,"shadows")
    if(a.geometry){
      const g=a.geometry,h=b.geometry
      for(const [name,t] of Object.entries(g.attributes))equal(t.array,h.attributes[name].array,name)
      equal(g.index.array,h.index.array,"index")
      const oldInfo=fieldDetails.get(g),info=fieldDetails.get(h)
      if(oldInfo){
        const lod=sceneryLOD(g,oldInfo.curves)
        check(lod?.error===info.lod?.error,"lod")
        if(lod)equal(lod.far.index.array,info.lod.far.index.array,"far")
        check(JSON.stringify(oldInfo.solids)===JSON.stringify(info.solids),"solids")
        g.computeBoundingBox()
        check(g.boundingBox.equals(h.boundingBox)&&g.boundingSphere.equals(h.boundingSphere),"bounds")
      }
      vertices+=g.attributes.position.count
      const ta=a.material.map,tb=b.material.map
      if(ta&&!materials.has(ta)){
        materials.add(ta)
        for(const k of ["colorSpace","anisotropy","wrapS","wrapT","flipY"])check(ta[k]===tb[k],"texture "+k)
        const {width,height}=ta.image
        check(width===tb.image.width&&height===tb.image.height,"texture size")
        const test=document.createElement("canvas")
        test.width=width;test.height=height
        const c=test.getContext("2d",{willReadFrequently:true})
        c.drawImage(tb.image,0,0)
        const src=ta.image.getContext("2d").getImageData(0,0,width,height).data,copy=c.getImageData(0,0,width,height).data
        let diff=0
        for(let i=0;i<src.length;i++)diff+=Math.abs(src[i]-copy[i])
        check(diff/src.length<.25,"image delta "+diff/src.length)
      }
    }
    a.children.forEach((child,i)=>visit(child,b.children[i]))
  }
  visit(original.root,loaded.root)
  check(vertices>10000&&materials.size===(id==="park"?4:3),"missing field")
  // Sample inside the lid/trim, away from triangle seams. A coplanar
  // body below the finish gives two hits, even if this GPU hides the flicker.
  loaded.root.updateMatrixWorld(true)
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,.008)
  const topAt=(c,dx,dz)=>{
    ray.ray.origin.set(c.x+dx,c.y+c.h+.004,c.z+dz)
    // The underside of an arch legitimately rests on the pillar cap.
    const hits=ray.intersectObject(loaded.root,true).filter(hit=>hit.face.normal.y>.999)
    check(hits.length===1&&Math.abs(hits[0].distance-.004)<1e-5,
      c.type+" top "+[c.x,c.z,dx,dz]+" hits "+hits.length)
  }
  if(id==="bunker")check(source.cover.filter(c=>c.type==="vent").length===4,"four roof vents")
  for(const c of source.cover){
    const {type,w,d}=c
    if((id==="bunker"&&type==="vent")||(id==="market"&&["steps","pillar","arch"].includes(type))){
      for(const dx of [-.32,.17,.36])topAt(c,dx*w,-.09*d)
    }
    if(id==="canyon"&&type==="crate")topAt(c,.137*w,d/2-.026)
    if(id==="harbor"&&type==="container"){
      // The colored end wall stops below the dark corner post.
      if(w>d)topAt(c,w/2-.032,d/2-.102)
      else topAt(c,w/2-.102,d/2-.032)
    }
    if(id==="taipei"&&type==="landing"){
      for(const sign of [-1,1])topAt(c,.14*w,sign*(d/2+.016))
    }
  }
  if(id==="canyon"){
    // Both flights share the adventure route. Probe off the triangle seam
    // so a second hit at tread height means two competing top surfaces.
    const steps=source.cover.filter(c=>c.type==="step")
    check(steps.length===18,"expected two nine-step flights")
    for(const {x,z,w,d,h,y} of steps){
      const n=Math.round((4.8-Math.abs(z))/.4)+1
      check(w===1.68&&d===.4&&Math.abs(y+h-n*.16)<1e-6,"stair dimensions "+[x,z])
      for(const dx of [-.4,.4])topAt({x,z,y,h,type:"step"},dx*w,0)
    }
  }
  return {id,vertices,generated:Math.round(generated),unpack:Math.round(unpack)}
}
async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
  try{
    const p=await browser.newPage({viewport:{width:320,height:530},isMobile:true,hasTouch:true,serviceWorkers:"block"})
    const errors=[],requests=[]
    let mode="normal",release,wait,arrived
    const pause=name=>{
      mode=name
      wait=new Promise(r=>release=r)
      return new Promise(r=>arrived=r)
    }
    p.on("pageerror",e=>errors.push(e.message))
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement("canvas")}render(){}setSize(){}setPixelRatio(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
      if(location.search.includes("quota"))Object.defineProperty(window,"caches",{get(){throw Error("private mode")}})
    })
    await p.route("**/*",async r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:"text/html",body:html})
      if(file==="game-assets.js")return r.fulfill({contentType:"text/javascript",path:path.join(root,file)})
      if(/^assets\/[a-z0-9]+\.pack$/.test(file))return r.fulfill({path:path.join(root,file)})
      if(file.startsWith("assets/")&&data.includes(file.slice(7))){
        requests.push(file.slice(7))
        if(file==="assets/"+mode){arrived();await wait}
        if(mode==="corrupt"&&file.endsWith("park.bin"))return r.fulfill({body:Buffer.alloc(fs.statSync(path.join(root,file)).size)})
        return r.fulfill({path:path.join(root,file)})
      }
      return r.abort()
    })
    const open=async(search="")=>{
      requests.length=0
      await p.goto("https://localhost/"+search,{timeout:90000})
      await p.waitForFunction(()=>!!window.GameAssets?.ready)
    }
    const finish=async()=>{await p.waitForSelector("#bootCover",{state:"detached",timeout:20000})}
    const clear=()=>p.evaluate(async()=>{for(const key of await caches.keys())await caches.delete(key)})
    await open("?room=1234")
    await finish()
    assert.deepEqual(requests,[])
    assert(await p.evaluate(async()=>!!await GameAssets.prepare("harbor")))
    assert.deepEqual(requests,["harbor.bin"])
    const navPending=pause("navigation.json")
    await open()
    await navPending
    await finish()
    assert(await p.isVisible("#btnHideMode"))
    assert(!await p.evaluate(()=>!!GameAssets.navigation))
    if(process.env.BOOT_SCREENSHOT)await p.screenshot({path:process.env.BOOT_SCREENSHOT})
    release()
    mode="normal"
    await p.evaluate(()=>GameAssets.ready)
    assert.deepEqual(requests,["navigation.json"])
    assert.equal(await p.evaluate(()=>Object.keys(GameAssets.navigation.maps).length),20)
    assert(await p.evaluate(async()=>!!await GameAssets.prepare("harbor")))
    assert.deepEqual(requests,["navigation.json"])
    const pending=pause("canyon.bin")
    await p.evaluate(()=>{window.checkCancel=GameAssets.prepare("canyon")})
    await pending
    assert.equal(requests.at(-1),"canyon.bin")
    assert(await p.evaluate(async()=>{GameAssets.cancel();return await checkCancel===null}))
    release()
    mode="normal"
    requests.length=0
    const saved=await p.evaluate(async()=>{
      let last=0
      const ok=await GameAssets.downloadAll((done,total)=>{
        if(done<last||done>total)throw Error("Non-monotonic progress")
        last=done
      })
      return ok&&last===GameAssets.bytes
    })
    assert(saved)
    assert.deepEqual(requests,data.slice(2))
    requests.length=0
    for(const name of data.slice(1))console.log(await p.evaluate(compare,name.split(".")[0]))
    assert.deepEqual(requests,[])
    await open()
    await finish()
    await p.evaluate(()=>GameAssets.ready)
    assert.deepEqual(requests,[])
    await p.evaluate(async()=>{
      rememberSoloBattle("park")
      rememberSoloBattle("harbor")
      await warmRoundAssets(true,"harbor",()=>true)
      if(!plannedField.prebuilt||plannedField.id!=="harbor")throw Error("warmup")
      startSoloBattle(false)
      if(!activeStation.prebuilt||!duel||duel.supplies.length!==6)throw Error("solo start")
      leaveSoloBattle()
    })
    await clear()
    mode="corrupt"
    await open("?quota")
    await finish()
    await p.evaluate(()=>GameAssets.ready)
    assert.deepEqual(requests,["navigation.json"])
    assert(await p.evaluate(async()=>!await GameAssets.prepare("park")&&!!await GameAssets.prepare("harbor")))
    assert.equal(await p.evaluate(()=>GameAssets.downloadAll()),false)
    await p.evaluate(async()=>{
      await warmRoundAssets(true,"park",()=>true)
      if(!plannedField.ready||plannedField.prebuilt)throw Error("fallback")
    })
    assert.deepEqual(errors,[])
    console.log("PASS invite, background navigation, on-demand loads, cancel, opt-in full cache, six full-detail fields, warm starts, fallback and private browsing")
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
