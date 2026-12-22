// node tests/wifi.cjs. Set WIFI_SHARE=1 for link invitations instead of QR.
// Both paths use the real WebRTC connections, room and game code.
const {chromium}=require("playwright-core")
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const root=path.join(__dirname,"..")
const doc=fs.readFileSync(path.join(root,"index.html"),"utf8").replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const fileNames=["wifi.js","wifi-link.js","wifi-qr.js","wifi-game.js","wifi-offline.js","arena.js","wifi.css","vendor/qr.min.js"]
const share=process.env.WIFI_SHARE==="1"

// Playwright intercepts every socket before it leaves the browser. Forward
// QoS 0 data only within the same simulated broker and exact subscribed topic.
function broker(){
 const clients=new Map(),packets=[],publications=new Set()
 let connections=0
 function route(ws){
   const topics=new Set()
   clients.set(ws,topics)
   connections++
   ws.onClose(()=>{clients.delete(ws);ws.close().catch(()=>{})})
   ws.onMessage(packet=>{
     assert(Buffer.isBuffer(packet))
     packets.push(packet)
     let i=1,size=0
     for(let mul=1;;mul*=128){
       const byte=packet[i++]
       size+=(byte&127)*mul
       if(!(byte&128))break
     }
     assert.equal(size,packet.length-i)
     const topic=()=>{
       const n=packet.readUInt16BE(i)
       i+=n+2
       const value=packet.toString("utf8",i-n,i)
       assert(/^duomaomao\/pda0916\/wifi\/[0-9a-f]{20}\/(host|guest)$/.test(value),"Unexpected subscription or publication")
       return value
     }
     switch(packet[0]){
       case 0x10:return ws.send(Buffer.from([0x20,2,0,0]))
       case 0x82:{
         const ack=[packet[i++],packet[i++]]
         while(i<packet.length){topics.add(topic());assert.equal(packet[i++],0);ack.push(0)}
         return ws.send(Buffer.from([0x90,ack.length,...ack]))
       }
       case 0x30:{
         const dest=topic()
         publications.add(dest.split("/").pop())
         for(const [peer,subscriptions] of clients){
           if(ws.url()===peer.url()&&subscriptions.has(dest))peer.send(packet)
         }
         return
       }
       case 0xc0:return ws.send(Buffer.from([0xd0,0]))
       case 0xe0:return
       default:throw Error("Unexpected MQTT packet "+packet[0])
     }
   })
 }
 return {route,count:()=>connections,async check(pages,secret){
   for(let n=0;n<100&&clients.size;n++)await new Promise(resolve=>setTimeout(resolve,50))
   assert.equal(clients.size,0,"Signalling sockets stayed open after pairing")
   assert.deepEqual([...publications].sort(),["guest","host"])
   const traffic=Buffer.concat(packets)
   assert(!traffic.includes(secret)&&!traffic.includes(Buffer.from(secret,"hex")),"Invite secret on broker")
   assert(!/WIFI1|a=ice-|a=fingerprint:|candidate:|\.local\b/.test(traffic.toString("utf8")),"Plaintext WebRTC details on broker")
   for(const p of pages){
     const pwd=await p.evaluate(()=>connection.localDescription.sdp.match(/^a=ice-pwd:(\S+)/m)[1])
     assert(!traffic.includes(pwd),"Exposed ICE password")
   }
 }}
}
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking","--disable-background-timer-throttling","--disable-renderer-backgrounding"]})
 const pages=[],errors=[],mqtt=broker()
 const snap=(p,name)=>process.env.WIFI_SHOTS?p.screenshot({path:path.join(process.env.WIFI_SHOTS,name+".png")}):null
 try{
  async function open(name,url=share?"https://localhost/?wifi=1&privateProbe=old":"https://localhost/"){
   const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:"block"})
   pages.push(p)
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,390))})
   p.on("console",m=>{if(m.type()==="warning"&&m.text().includes('Error'))console.log(m.text().slice(0,230))})
   if(share)await p.routeWebSocket(/.*/,mqtt.route)
   await p.addInitScript(({name,share})=>{
    localStorage.setItem("hideSeekName",name)
    window.attempts=0
    if(share){
      const clipboard={writeText:async text=>{window.copied=text}}
      Object.defineProperties(navigator,{
        share:{value:async data=>{
          if(window.cancelShare)throw new DOMException("Cancelled","AbortError")
          window.shared=data.url
        }},
        clipboard:{get:()=>window.noClipboard?undefined:clipboard}
      })
      navigator.mediaDevices.getUserMedia=async()=>{attempts++;throw Error("Link requested camera")}
    }else window.WebSocket=class{constructor(){this.readyState=3;attempts++} close(){}}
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
   },{name,share})
   await p.route("**/*",r=>{
     const url=new URL(r.request().url()),file=url.pathname.slice(1)
     if(url.origin!=="https://localhost")return r.abort()
     if(!file)return r.fulfill({contentType:"text/html; charset=utf-8",body:doc})
     return fileNames.includes(file)?r.fulfill({path:path.join(root,file)}):r.abort()
   })
   await p.goto(url,{timeout:80000})
   if(!share)await p.tap('nav [data-page="3"]')
   await p.waitForFunction(()=>window.WifiQR&&window.WifiQRCodec)
   if(!share)await p.evaluate(()=>{attempts=0})
   return p
  }
  if(share){
    const before=mqtt.count()
    const bad=await open("連結測試","https://localhost/?wifi=1&join=1&room=1234#invite=broken")
    await bad.waitForFunction(()=>$("wifiHelp").textContent.includes("不完整"))
    assert(!new URL(bad.url()).hash)
    const expired="0".repeat(20)+"."+(Date.now()-180000)+"."+"1".repeat(32)
    await bad.goto("https://localhost/?wifi=1&join=1#invite="+expired)
    await bad.waitForFunction(()=>$("wifiHelp").textContent.includes("過期"))
    assert(await bad.evaluate(()=>!mp.roomCode&&!pcSession&&!held.length))
    assert.equal(mqtt.count(),before,"Invalid invite opened a connection")
    pages.pop()
    await bad.close()
    console.log("PASS broken, mixed and expired links cannot auto-join another room")
  }
  const host=await open("小白")
  if(share)await host.setViewportSize({width:320,height:548})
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
  async function byLink(name){
    await host.tap("#wifiInvite")
    await host.waitForSelector("#wifiCode:visible",{timeout:11000})
    assert(await host.evaluate(()=>["wifiShare","wifiCopy"].every(id=>{
      const button=$(id),r=button.getBoundingClientRect()
      return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&
        button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })),"Share and copy must be reachable on a short portrait screen")
    await snap(host,"wifi-link")
    const before=mqtt.count()
    await host.evaluate(()=>{window.cancelShare=true;window.shared=window.copied=null})
    await host.tap("#wifiShare")
    assert(await host.locator("#wifiPair").isVisible())
    assert.equal(mqtt.count(),before,"Cancelling share opened a connection")
    await host.evaluate(()=>{window.cancelShare=false})
    await host.tap("#wifiShare")
    await host.waitForFunction(()=>!!window.shared)
    const link=await host.evaluate(()=>window.shared)
    const url=new URL(link)
    assert.equal(url.origin,"https://localhost")
    assert.equal(url.searchParams.get("wifi"),"1")
    assert.equal(url.searchParams.get("v"),await host.locator('meta[name="build-version"]').getAttribute("content"))
    assert(!url.searchParams.has("room")&&!url.searchParams.has("privateProbe"))
    assert(/^#invite=[a-f0-9]{20}\.\d{13}\.[a-f0-9]{32}$/.test(url.hash),"Missing one-time invite")
    assert(!/WIFI1|a=ice-|a=fingerprint:|candidate:|\.local\b/.test(decodeURIComponent(link)),"Plaintext pairing details in link")
    await host.tap("#wifiCopy")
    await host.waitForFunction(()=>window.copied===window.shared)
    await host.evaluate(()=>{window.noClipboard=true})
    await host.tap("#wifiCopy")
    await host.waitForSelector("#wifiLink:visible")
    assert(await host.evaluate(()=>$("wifiLink").value===window.shared))
    await host.evaluate(()=>{window.noClipboard=false})
    const p=await open(name,link)
    await p.waitForFunction(()=>mp.welcomed,null,{timeout:24000})
    const address=new URL(p.url())
    assert(!address.hash&&!address.searchParams.has("join"),"Invite remained in the address bar")
    assert(!(await p.locator("#wifiPair").isVisible()))
    await mqtt.check(pages,url.hash.split(".").pop())
    return p
  }
  for(const name of names.slice(1)){
    let p
    if(share)p=await byLink(name)
    else{
      p=await open(name)
      await host.tap("#wifiInvite")
      await scan(host,p,"#wifiScan")
      await scan(p,host,"#wifiNext")
    }
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n,pages.length,{timeout:24000})
    console.log("Paired",pages.length)
  }
  const guest=pages[1]
  for(const p of pages){
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n&&$("nearbySpots").children.length===n,pages.length,{timeout:24000})
    assert.deepEqual(await p.evaluate(()=>mp.players.map(x=>x.name)),names)
    assert(await p.evaluate(share=>(share?!held.length:held.length>0)&&held.every(t=>t.readyState==="ended")&&connection.connectionState==="connected",share))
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
  const paired=mqtt.count()
  console.log(share?"PASS invite link, clipboard fallback, private signalling, socket cleanup and local WebRTC":
    "PASS QR exchange, camera release, local WebRTC, same roster, no public connections")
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
  assert.equal(mqtt.count(),paired,"Gameplay reopened signalling")
  console.log("PASS game results, same room replay and hide-and-seek")
  await host.evaluate(()=>WifiGame.leave())
  await guest.waitForFunction(()=>!WifiGame.active()&&!G.multi)
  // Switching to the public lobby intentionally starts ordinary discovery.
  // Keep it offline and out of the invitation-only broker.
  if(share)await guest.evaluate(()=>{window.WebSocket=class{constructor(){this.readyState=3} close(){}}})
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
