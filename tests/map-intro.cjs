// Local WebGL and touch. Do not open a real room or send a profile.
const {chromium}=require("playwright-core")
const path=require("node:path"),assert=require("node:assert/strict")
const root=path.join(__dirname,"..")
async function test(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--enable-unsafe-swiftshader","--disable-background-networking"]})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:745},serviceWorkers:"block"})
    const errors=[],files=[]
    page.on("pageerror",err=>errors.push(err.message))
    page.on("console",m=>{if(/略過開場動畫|THREE.WebGLProgram|shader error/.test(m.text())){console.error(m.text().slice(0,240));errors.push(m.text().slice(0,180))}})
    await page.route("**/*",r=>{
      const u=new URL(r.request().url()),name=u.pathname.slice(1)||"index.html"
      if(u.origin!=="https://localhost"||!/^(index\.html|(?:vendor\/qr\.min|server\/home-run|[a-z-]+)\.(js|css)|assets\/[a-z0-9]+\.(pack|json|bin))$/.test(name))return r.abort()
      files.push(name)
      return r.fulfill({path:path.join(root,name)})
    })
    await page.addInitScript(()=>{
      localStorage.setItem("hideSeekName","小白")
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==="animate"?0:frame(fn)
    })
    await page.goto("https://localhost/",{waitUntil:"commit",timeout:90000})
    await page.waitForFunction(()=>window.assetBoot?.ready&&!document.querySelector("#bootCover"),null,{timeout:180000})
    console.log("PASS download",files.length)
    const count=files.length
    await page.evaluate(async()=>{
      await runScript("home-run-art",window.HomeRunArt)
      await runScript("home-run",window.HomeRun)
      window.testIntro=(kind,time=700)=>{
        if(!MapIntro.active)throw Error("no "+kind+" opening")
        const at=performance.now(),before=playerPos.clone()
        const pose=camera.position.clone(),q=camera.quaternion.clone(),timeLeft=G.timeLeft
        const ok=MapIntro.frame(at+time)
        if(!ok||!MapIntro.active)throw Error("opening cancelled on render "+kind)
        if(before.distanceTo(playerPos)||!pose.equals(camera.position)||!q.equals(camera.quaternion)||timeLeft!==G.timeLeft)throw Error("camera or simulation changed "+kind)
        const r=$("introSkip").getBoundingClientRect()
        const visible=$("introSkip").contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        if(!visible||r.height<43||r.right>innerWidth||r.bottom>innerHeight)throw Error("skip button inaccessible")
        return [currentBase,$("mapIntro").dataset.kind,renderer.getContext().getError(),renderer.info.render.calls]
      }
    })
    const shot=async kind=>{
      if(process.env.INTRO_CAPTURE){
        await page.evaluate(()=>{for(const a of $("mapIntro").getAnimations({subtree:true})){a.pause();a.currentTime=880}})
        await page.screenshot({path:process.env.INTRO_CAPTURE+kind+".png"})
      }
      assert.deepEqual(errors,[])
    }
    for(const kind of ["A","B","C"]){
      const result=await page.evaluate(kind=>{
        if(kind==="A")startHide()
        if(kind==="B"){$("soloSize").value="2";startSoloBattle(false,"taipei")}
        if(kind==="C")HomeRun.start(1)
        return testIntro(kind)
      },kind)
      console.log(kind,result)
      assert.equal(result[1],kind);assert.equal(result[2],0);assert(result[3]>0)
      await shot(kind)
      if(kind==="A")await page.touchscreen.tap(145,330)
      if(kind==="B")await page.tap("#introSkip")
      if(kind==="C")await page.keyboard.press("Escape")
      const left=await page.evaluate(kind=>{
        const t=kind==="A"?gRefreshTimeLeft():kind==="B"?(duel.at-mpHostNow())/1000:100
        if(MapIntro.active||!$("mapIntro").hidden||document.body.classList.contains("introShowing"))throw Error("still playing")
        if(joyId!==null||lookId!==null)throw Error("touch leaked")
        if(kind==="B")leaveSoloBattle();else goMenu()
        return t
      },kind)
      assert(left>(kind==="A"?29:2.4),"lost time during "+kind+" "+left)
    }
    await page.setViewportSize({width:320,height:510})
    const both=await page.evaluate(()=>{
      startSeek()
      const v=hiders.map(x=>x.group.visible)
      const result=testIntro("A")
      if(!v.every((a,i)=>a===hiders[i].group.visible))throw Error("hider visibility")
      MapIntro.frame(performance.now()+3300)
      MapIntro.frame(performance.now()+4300)
      if(MapIntro.active)throw Error("no end")
      goMenu()
      return result
    })
    console.log("PASS touch, skipping, solo clocks, timeout and hiders",both)
    assert.deepEqual(errors,[])
    assert.equal(files.length,count,"downloaded during play")
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
