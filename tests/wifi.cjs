// node tests/wifi.cjs. 2-8 fresh mobile Edge contexts. Only their camera frames
// and WebGL drawing are simulated. QR, WebRTC, room and game code are real.
const {chromium}=require("playwright-core")
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const root=path.join(__dirname,"..")
const doc=fs.readFileSync(path.join(root,"index.html"),"utf8").replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const fileNames=["wifi.js","wifi-qr.js","wifi-game.js","wifi-offline.js","arena.js","wifi.css","vendor/qr.min.js"]
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking","--disable-background-timer-throttling","--disable-renderer-backgrounding"]})
 const pages=[],errors=[]
 const snap=(p,name)=>process.env.WIFI_SHOTS?p.screenshot({path:path.join(process.env.WIFI_SHOTS,name+".png")}):null
 try{
  async function open(name){
   const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:"block"})
   pages.push(p)
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,390))})
   p.on("console",m=>{if(m.type()==="warning"&&m.text().includes('Error'))console.log(m.text().slice(0,230))})
   await p.addInitScript(name=>{
    localStorage.setItem("hideSeekName",name)
    window.attempts=0
    window.WebSocket=class{constructor(){this.readyState=3;attempts++} close(){}}
    window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}} setPixelRatio(){} setSize(){} render(){}}
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
    window.held=[]
    window.showQR=async src=>{
      const img=new Image();img.src=src;await img.decode()
      const canvas=document.createElement("canvas")
      canvas.width=canvas.height=img.width
      const c=canvas.getContext("2d")
      navigator.mediaDevices.getUserMedia=async()=>{
        const stream=canvas.captureStream(10)
        held.push(stream.getTracks()[0])
        const timer=setInterval(()=>{
          if(stream.getTracks()[0].readyState==="ended"){clearInterval(timer);return}
          c.drawImage(img,0,0)
        },80)
        return stream
      }
    }
    const PC=window.RTCPeerConnection
    window.RTCPeerConnection=class extends PC{
      constructor(opts){super(opts);if(opts.iceServers.length)throw Error("External ICE");window.connection=this}
    }
   },name)
   await p.route("**/*",r=>{
     const url=new URL(r.request().url()),file=url.pathname.slice(1)
     if(url.origin!=="https://localhost")return r.abort()
     if(!file)return r.fulfill({contentType:"text/html; charset=utf-8",body:doc})
     return fileNames.includes(file)?r.fulfill({path:path.join(root,file)}):r.abort()
   })
   await p.goto("https://localhost/",{timeout:80000})
   await p.tap('nav [data-page="3"]')
   await p.waitForFunction(()=>window.WifiQR&&window.WifiQRCodec)
   await p.evaluate(()=>{attempts=0})
   return p
  }
  const host=await open("小白")
  await snap(host,"wifi-home")
  await host.tap("#nearbyCreate")
  assert(await host.locator("#wifiRoomSlot #mpRoomBox").isVisible())
  const names=["小白","阿白","米白","小藍","小橘","豆豆","小紫","小青"].slice(0,Number(process.env.WIFI_PLAYERS||2))
  async function scan(from,to,button){
    await from.waitForSelector("#wifiCode:visible",{timeout:11000})
    await snap(from,button==="#wifiScan"?"wifi-invite":"wifi-response")
    await to.evaluate(src=>window.showQR(src),await from.evaluate(()=>$("wifiCode").toDataURL()))
    await to.tap(button)
  }
  for(const name of names.slice(1)){
    const p=await open(name)
    await host.tap("#wifiInvite")
    await scan(host,p,"#wifiScan")
    await scan(p,host,"#wifiNext")
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n,pages.length,{timeout:24000})
    console.log("Paired",pages.length)
  }
  const guest=pages[1]
  for(const p of pages){
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n&&$("nearbySpots").children.length===n,pages.length,{timeout:24000})
    assert.deepEqual(await p.evaluate(()=>mp.players.map(x=>x.name)),names)
    assert(await p.evaluate(()=>held.length&&held.every(t=>t.readyState==="ended")&&connection.connectionState==="connected"))
    assert.equal(await p.evaluate(()=>attempts),0)
    assert.equal(await p.evaluate(()=>mp.transport),"wifi")
  }
  if(names.length===8){
    assert(await host.locator("#wifiInvite").isDisabled())
    assert.equal(await host.locator("#wifiInvite").textContent(),"房間已滿")
    await guest.setViewportSize({width:320,height:568})
    assert(await guest.evaluate(()=>{
      const buttons=[...$("nearbySpots").children].map(b=>b.getBoundingClientRect())
      return buttons.every((b,i)=>b.left>=0&&b.right<=innerWidth&&
        buttons.slice(i+1).every(q=>q.bottom<=b.top||q.top>=b.bottom||q.left>=b.right||q.right<=b.left))
    }),"radar touch targets must remain distinct")
  }
  await snap(host,"wifi-room-"+pages.length)
  console.log("PASS QR exchange, camera release, local WebRTC, same roster, no public connections")
  await host.tap("#ruleFight")
  await guest.waitForFunction(()=>mp.battle)
  await host.tap("#mpStart")
  for(const p of pages)await p.waitForFunction(()=>G.multi&&mp.battle&&duel)
  const gid=await guest.evaluate(()=>mp.myId)
  await guest.evaluate(()=>{playerPos.x=.314;sendPlayerMotion()})
  await host.waitForFunction(id=>Math.abs(mp.remotes[id]?.x-.314)<.02,gid,{timeout:7000})
  await host.evaluate(()=>{playerPos.x=-.628;sendPlayerMotion();duelFlushMoves(.1)})
  for(const p of pages.slice(1))await p.waitForFunction(()=>Math.abs(mp.remotes[mp.hostId]?.x+.628)<.02,null,{timeout:7000})
  console.log("PASS Wi-Fi game start, mode sync and two-way movement")
  await host.evaluate(()=>mpEndGame(true,"測試","回到房間"))
  await Promise.all(pages.map(p=>p.waitForFunction(()=>mp.phase==="end")))
  await Promise.all(pages.map(p=>p.evaluate(()=>WifiGame.back())))
  for(const p of pages)await p.waitForFunction(()=>mp.phase==="lobby"&&!G.multi&&mp.welcomed)
  await host.tap("#ruleHide")
  await guest.waitForFunction(()=>!mp.battle)
  await host.tap("#mpStart")
  for(const p of pages)await p.waitForFunction(()=>G.multi&&mp.phase==="hidePhase")
  for(const p of pages)assert.equal(await p.evaluate(()=>attempts),0)
  console.log("PASS game results, same room replay and hide-and-seek")
  await host.evaluate(()=>WifiGame.leave())
  await guest.waitForFunction(()=>!WifiGame.active()&&!G.multi)
  await guest.tap('nav [data-page="0"]')
  assert(await guest.locator("#mpGoChat").isVisible())
  assert.deepEqual(errors,[])
  console.log("PASS host disconnect cleanup, return to public lobby")
 }catch(e){
  for(const p of pages)if(!p.isClosed()){
    const data=await p.evaluate(()=>[document.getElementById('nearbyNote')?.textContent,document.getElementById('wifiHelp')?.textContent,
      window.connection?.connectionState,window.connection?.iceConnectionState,window.connection?.signalingState,window.mp?.transport,window.mp?.players?.length,
      window.held?.map(t=>t.readyState)])
    console.error("Page state",data)
    await snap(p,"failed-"+pages.indexOf(p))
  }
  throw e
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack?.slice(0,750));process.exitCode=1})
