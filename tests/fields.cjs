// Local mobile browser, real asset downloads and cache. No game servers.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,"..")
const html=fs.readFileSync(path.join(root,"index.html"),"utf8")
  .replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const data=["navigation.json","harbor.bin","canyon.bin","market.bin","park.bin","bunker.bin"]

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
  return {id,vertices,generated:Math.round(generated),unpack:Math.round(unpack)}
}
async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
  try{
    const p=await browser.newPage({viewport:{width:320,height:530},isMobile:true,hasTouch:true,serviceWorkers:"block"})
    const errors=[],requests=[]
    let mode="normal",release,wait
    const pause=()=>{mode="pause";wait=new Promise(r=>release=r)}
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
      if(file.startsWith("assets/")&&data.includes(file.slice(7))){
        requests.push(file.slice(7))
        if(mode==="pause"&&file.endsWith("harbor.bin"))await wait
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
    await open("?wifi=1&join=1")
    await finish()
    assert.deepEqual(requests,[])
    pause()
    await open()
    const mb=n=>(n/1e6).toFixed(1)
    const bytes=data.map(name=>fs.statSync(path.join(root,"assets",name)).size)
    await p.waitForFunction(size=>document.querySelector("#bootSkip:not(:disabled)")&&document.querySelector("#bootSize").textContent.includes(size),mb(bytes[0])+" / "+mb(bytes.reduce((a,b)=>a+b,0)))
    const box=await p.locator("#bootSkip").boundingBox()
    assert(box.y>0&&box.y+box.height<=530)
    if(process.env.BOOT_SCREENSHOT)await p.screenshot({path:process.env.BOOT_SCREENSHOT})
    await p.tap("#bootSkip")
    await finish()
    assert(await p.evaluate(()=>assetBoot.signal.aborted))
    release()
    mode="normal"
    await open()
    await finish()
    assert.deepEqual(requests,data.slice(1))
    assert.equal(await p.evaluate(()=>Object.keys(GameAssets.navigation.maps).length),17)
    for(const name of data.slice(1))console.log(await p.evaluate(compare,name.split(".")[0]))
    await open()
    await finish()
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
    assert.deepEqual(requests,data)
    assert(await p.evaluate(async()=>!GameAssets.prepare("park")&&!!await GameAssets.prepare("harbor")))
    await p.evaluate(async()=>{
      await warmRoundAssets(true,"park",()=>true)
      if(!plannedField.ready||plannedField.prebuilt)throw Error("fallback")
    })
    assert.deepEqual(errors,[])
    console.log("PASS invite, skip, partial cache, five full-detail fields, warm starts, fallback and private browsing")
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
