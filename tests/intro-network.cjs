// Exercise the multiplayer barriers without downloading packs or requiring GPU
// throughput. Use the real room handlers, Wi-Fi channel adapter and co-op desk.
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

async function wifi(p){
  await p.evaluate(()=>{
    WifiGame.host("4258")
    mp.battle=true
    useHostMap("taipei")
    const packets=[]
    const channel=window.guestChannel={packets,send(m){packets.push(m)},close(){}}
    if(!WifiGame.attach("guest",channel,true))throw Error("local Wi-Fi channel not attached")
    channel.onmessage({type:"hello",name:"Guest"})
    mpHostStart()
  })
  await p.waitForFunction(()=>mp.peer?.prep?.loaded&&mp.peer.gate?.ready.has(mp.myId))
  const state=await p.evaluate(()=>{
    const g=mp.peer.gate
    const during=[MapIntro.active,$("mapIntro").dataset.kind,g.map,g.ready.size,mp.players.length,G.multi]
    guestChannel.onmessage({type:"wifiReady",key:g.key})
    return [during,[G.multi,!!duel,MapIntro.active,WifiGame.preparing(),guestChannel.packets.filter(m=>m.type==="start").length]]
  })
  assert.deepEqual(state,[[true,"B","taipei",1,2,false],[true,true,false,false,1]],"Wi-Fi start must replace the intro synchronously")
  await p.evaluate(()=>WifiGame.leave())
  await p.waitForFunction(()=>G.phase==="menu"&&!mp.roomCode&&!MapIntro.active)
  console.log("PASS Wi-Fi battle, host ready, guest ready interrupts intro on the same turn")
}

async function adventure(p){
  await p.tap("#adventureEntry")
  await p.tap('nav [data-page="0"]')
  await p.waitForSelector('#runCreate')
  await p.evaluate(async()=>{
    await runScript("server/home-run",window.createRunDesk)
    const desk=createRunDesk({limit:4,busy:()=>false,change(){},drop(){},offer(){}})
    campaignTransport.directory=()=>({at:Date.now(),runs:desk.listing()})
    RunLink.connect=fn=>{
      const c={send:x=>queueMicrotask(()=>fn(JSON.parse(x)))}
      window.localRunner=c
      return {send:m=>desk.handle(c,m),close:()=>desk.leave(c)}
    }
    const friend={send(){}}
    window.addFriend=()=>desk.handle(friend,{op:"join",name:"Guest",rules:6,code:RunCrew.room.code,invite:RunCrew.room.invite})
    window.friendReady=()=>desk.handle(friend,{op:"ready",round:RunCrew.room.round})
  })
  await p.tap("#runCreate")
  await p.waitForFunction(()=>RunCrew.room?.phase==="lobby")
  await p.evaluate(()=>addFriend())
  await p.tap("#runStart")
  await p.waitForFunction(()=>window.localRunner.runner.ready)
  assert.deepEqual(await p.evaluate(()=>[MapIntro.active,$("mapIntro").dataset.kind,RunCrew.room.phase,HomeRun.waiting]),[true,"C","loading",true])
  await p.touchscreen.tap(170,245)
  assert.deepEqual(await p.evaluate(()=>[MapIntro.active,RunCrew.room.phase,HomeRun.waiting,$("runReady").open]),[false,"loading",true,true])
  await p.evaluate(()=>friendReady())
  await p.waitForFunction(()=>RunCrew.room.phase==="play")
  assert.deepEqual(await p.evaluate(()=>[MapIntro.active,HomeRun.waiting,$("runReady").open,RunCrew.room.people.length]),[false,false,false,2])
  console.log("PASS co-op: real desk sees readiness with intro playing, tap returns to waiting, play requires both players")
}

async function run(){
  const b=await chromium.launch({channel:"msedge",args:["--mute-audio","--enable-unsafe-swiftshader","--disable-background-networking"]})
  try{
    const p=await b.newPage({viewport:{width:340,height:566},isMobile:true,hasTouch:true,serviceWorkers:"block"})
    const html=require('./partial-lobby.cjs')().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
    const errors=[]
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message.slice(0,220))})
    await p.route("**/*",r=>{
      const u=new URL(r.request().url())
      if(u.origin!=="https://localhost")return r.abort()
      const f=u.pathname.slice(1)||"index.html"
      if(f==="index.html")return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
      if(f==="game-assets.js"||f.startsWith("assets/"))return r.abort()
      if(!/^(index\.html|(?:vendor\/qr\.min|server\/home-run|[a-z-]+)\.(?:js|css)|assets\/[a-z0-9]+\.(?:pack|bin|json))$/.test(f))return r.abort()
      return r.fulfill({path:path.join(__dirname,"..",f)})
    })
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}
        setPixelRatio(){}setSize(){}render(){}
      }
      localStorage.setItem("hideSeekName","Host")
    })
    await p.goto("https://localhost/",{waitUntil:"commit"})
    await p.waitForFunction(()=>window.assetBoot?.ready&&window.MapIntro,null,{timeout:95000})
    await central(p)
    await wifi(p)
    await adventure(p)
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
