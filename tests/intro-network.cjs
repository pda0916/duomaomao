// Exercise multiplayer readiness and the single-player adventure entry offline.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')

async function central(p){
  const report=await p.evaluate(async()=>{
    mp.phase="lobby";mp.welcomed=true
    const session=pcSession={preparedThrough:0}
    const send=mpSend,ready=[]
    mpSend=(m,...rest)=>m.type==="pcPrepared"?ready.push([m.key,m.loaded]):send(m,...rest)
    window.prepTest={
      cancel(key){pcHandleRoomPacket(session,{from:"~pc",msg:{type:"pcCancel",key,message:"取消準備"}})},
      end(){pcDrop();mp.welcomed=false;mpSend=send},
      ready,session,
      packet(key,rev=1){return pcPrepare(session,{type:"pcPrepare",key,map:"home",battle:false,total:2,count:rev-1,rev})}
    }
    await prepTest.packet(1)
    const box=$("introSkip").getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2
    return {x,y,visible:$("introSkip").contains(document.elementFromPoint(x,y)),
      state:[ready,MapIntro.active,$("mapIntro").dataset.kind,G.multi]}
  })
  assert.deepEqual(report.state,[[[1,true]],true,"A",false],"ready must be sent without waiting for the movie")
  assert(report.visible,"Skip must remain accessible above the lobby")
  await p.touchscreen.tap(report.x,report.y)
  assert.deepEqual(await p.evaluate(async()=>{
    await prepTest.packet(1,2)
    return [MapIntro.active,pcSession.prep.count,mp.phase,$("autoJoinOverlay").classList.contains("show"),prepTest.ready]
  }),[false,1,'lobby',true,[[1,true]]],"progress refresh after Skip cannot start the round or replay the intro")
  assert.deepEqual(await p.evaluate(async()=>{
    prepTest.cancel(1)
    await prepTest.packet(2)
    const replay=MapIntro.active
    prepTest.cancel(2)
    await prepTest.packet(1)
    const result=[replay,MapIntro.active,pcSession.prep,prepTest.ready]
    prepTest.end()
    return result
  }),[true,false,null,[[1,true],[2,true]]],"cancelled or delayed preparations must not leave an intro behind")
  console.log("PASS hide lobby, ready before skip, no duplicate on progress, cancellation and stale packet")
}

async function adventure(p){
  await p.tap("#adventureEntry")
  await p.tap("#runSolo")
  await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==="play")
  const {level,...state}=await p.evaluate(()=>({
    waiting:HomeRun.waiting,multi:G.multi,session:!!pcSession,room:!!mp.roomCode,
    lobby:!!document.querySelector("#runOnline,#runReady,#runCreate"),
    loaded:!!(window.RunCrew||window.RunLink||window.createRunDesk),
    level:document.querySelector(".runLevel").textContent
  }))
  assert.match(level,/1-1.*我家/)
  assert.deepEqual(state,{waiting:false,multi:false,session:false,room:false,lobby:false,loaded:false})
  console.log("PASS adventure 1-1 starts offline without a co-op room or a readiness barrier")
}

async function run(){
  const b=await chromium.launch({channel:"msedge",args:["--mute-audio","--enable-unsafe-swiftshader","--disable-background-networking"]})
  try{
    const p=await b.newPage({viewport:{width:340,height:566},isMobile:true,hasTouch:true,serviceWorkers:"block"})
    // Seed an existing drawing and use the standard lobby directly.
    const html=require('./painted-lobby.cjs')().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
    const errors=[]
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message.slice(0,220))})
    await p.route("**/*",r=>{
      const u=new URL(r.request().url())
      if(u.origin!=="https://localhost")return r.abort()
      const f=u.pathname.slice(1)||"index.html"
      if(f==="index.html")return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
      if(f==="game-assets.js"||f==="xiaobai-home.js"||!/^[-a-z]+\.(?:js|css)$/.test(f))return r.abort()
      return r.fulfill({path:path.join(__dirname,"..",f)})
    })
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        render(){}
      }
      localStorage.setItem("hideSeekName","Host")
      localStorage.setItem("homeRun.hero.Host","0")
    })
    await p.goto("https://localhost/",{waitUntil:"commit"})
    await p.waitForFunction(()=>window.assetBoot?.ready&&window.MapIntro,null,{timeout:95000})
    await central(p)
    await adventure(p)
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
