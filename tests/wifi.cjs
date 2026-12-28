// node tests/wifi.cjs: one scan in the game. WIFI_SHARE=1 opens the decoded URL
// in a new browser. WIFI_OFFLINE=1 exercises the two-code offline fallback.
// WIFI_RADAR=1 discovers a nearby room and joins it from the list. All four
// paths use real WebRTC, roster, movement and game logic.
// WIFI_GAME=hide or battle selects the game for both rounds. A room keeps
// its game across rematches and host changes.
// With WIFI_PLAYERS=3 set WIFI_HANDOVER to lobby, battle, guest (slow
// guest + host disconnect during preparation), or host (slow host).
const {chromium}=require("playwright-core")
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const root=path.join(__dirname,"..")
const doc=fs.readFileSync(path.join(root,"index.html"),"utf8").replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const fileNames=["wifi.js","wifi-link.js","wifi-qr.js","wifi-game.js","wifi-offline.js","arena.js","game-assets.js","wifi.css","vendor/qr.min.js"]
const share=process.env.WIFI_SHARE==="1",offline=process.env.WIFI_OFFLINE==="1"
const radar=process.env.WIFI_RADAR==="1"
const handover=process.env.WIFI_HANDOVER
const game=process.env.WIFI_GAME||((handover==="lobby"||offline&&!handover)?"hide":"battle")
const battle=game==="battle",title=battle?"水槍對戰":"躲貓貓"
assert(battle||game==="hide")
assert(battle||handover!=="battle","The battle score takeover check needs WIFI_GAME=battle")
assert([share,offline,radar].filter(Boolean).length<=1,"Select one pairing method")

// Playwright intercepts every socket before it leaves the browser. Forward
// QoS 0 data only within the same simulated broker and exact subscribed topic.
function broker({adventure=false}={}){
 const clients=new Map(),packets=[],publications=new Set(),dropped=new Set()
 const build=doc.match(/name="build-version" content="([^"]+)"/)[1]
 const discovery="duomaomao/pda0916/radar/"+build+(adventure?"/adventure/":"/")
 let invitations=0,asks=0,responses=0
 function route(ws,page){
   const client={page,topics:new Set()}
   clients.set(ws,client)
   ws.onClose(()=>{clients.delete(ws);ws.close().catch(()=>{})})
   ws.onMessage(packet=>{
     assert(Buffer.isBuffer(packet))
     // The adventure test opens the normal front page before switching to
     // Wi-Fi. Reject online lobby sockets: no central game server is present.
     if(adventure&&packet[0]===0x10&&packet.includes("duomaomao-disc-")){
       clients.delete(ws)
       return ws.close().catch(()=>{})
     }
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
       const nearby=value.startsWith(discovery)
       assert(nearby?/^(ask|[0-9a-f]{20})$/.test(value.slice(discovery.length)):
         /^duomaomao\/pda0916\/wifi\/[0-9a-f]{20}\/(host|guest)$/.test(value),"Unexpected subscription or publication")
       if(client.nearby===undefined){
         client.nearby=nearby
         if(!nearby)invitations++
       }
       assert.equal(client.nearby,nearby,"Mixed invitation and discovery traffic")
       return value
     }
     switch(packet[0]){
       case 0x10:return ws.send(Buffer.from([0x20,2,0,0]))
       case 0x82:{
         const ack=[packet[i++],packet[i++]]
         while(i<packet.length){
           const dest=topic()
           assert(!client.topics.has(dest),"Duplicate subscription")
           client.topics.add(dest);assert.equal(packet[i++],0);ack.push(0)
         }
         return ws.send(Buffer.from([0x90,ack.length,...ack]))
       }
       case 0x30:{
         const dest=topic()
         if(client.nearby){
           // Keep unsolicited discovery probes out of QR/link tests. Their
           // signalling and privacy assertions still inspect the entire wire.
           if(!radar&&!adventure)return
           const body=packet.subarray(i)
           assert.match(body.toString("utf8",0,20),/^[0-9a-f]{20}$/)
           assert.equal(body[20],4,"Missing uncompressed P-256 public key")
           if(dest===discovery+"ask"){
             assert.equal(body.length,20+65+12,"Discovery broadcast contains more than the ID, key and nonce")
             asks++
           }else{
             assert(body.length>20+65+12+16,"Missing encrypted discovery response")
             responses++
           }
         }else publications.add(dest.split("/").pop())
         // Drop the guest's first join on every route, then add latency. A single
         // scan must still succeed without asking either user to try again.
         if(!share&&dest.endsWith("/host")){
           const key=ws.url()+dest
           if(!dropped.has(key)){dropped.add(key);return}
         }
         for(const [peer,other] of clients){
           if(ws.url()!==peer.url()||!other.topics.has(dest))continue
           setTimeout(()=>{if(clients.get(peer)?.topics.has(dest))peer.send(packet)},client.nearby?25:share?0:180)
         }
         return
       }
       case 0xc0:return ws.send(Buffer.from([0xd0,0]))
       case 0xe0:return
       default:throw Error("Unexpected MQTT packet "+packet[0])
     }
   })
 }
 async function closed(page,invitesOnly=false){
   const pending=()=>[...clients.values()].some(c=>(!page||c.page===page)&&(!invitesOnly||c.nearby===false))
   for(let n=0;n<100&&pending();n++)await new Promise(resolve=>setTimeout(resolve,50))
   assert(!pending(),"Signalling sockets stayed open")
 }
 return {route,count:()=>invitations,closed,async listening(id){
   const topic="duomaomao/pda0916/wifi/"+id+"/host"
   for(let n=0;n<100;n++){
     if([...clients.values()].some(c=>c.topics.has(topic)))return
     await new Promise(resolve=>setTimeout(resolve,50))
   }
   assert.fail("Host did not listen for QR invites before the guest scanned")
 },async check(pages,secret){
   await closed(null,true)
   const traffic=Buffer.concat(packets)
   if(radar||adventure){
     assert(asks>0&&responses>0,"Missing discovery handshake")
     const room=await pages[0].evaluate(adventure=>adventure?RunCrew.room.code:mp.roomCode,adventure)
     assert(!traffic.includes('"'+room+'"'),"Plaintext room number on broker")
     for(const p of pages)assert(!traffic.includes(await p.evaluate(()=>mpName())),"Plaintext player name on broker")
   }else{
     assert.deepEqual([...publications].sort(),["guest","host"])
     if(!share)assert(dropped.size,"Simulated packet loss was not exercised")
     assert(!traffic.includes(secret)&&!traffic.includes(Buffer.from(secret,"hex")),"Invite secret on broker")
   }
   assert(!/WIFI1|a=ice-|a=fingerprint:|candidate:|\.local\b/.test(traffic.toString("utf8")),"Plaintext WebRTC details on broker")
   for(const p of pages){
     const passwords=await p.evaluate(()=>connections.flatMap(pc=>{
       const password=pc.localDescription?.sdp.match(/^a=ice-pwd:(\S+)/m)?.[1]
       return password?[password]:[]
     }))
     assert(passwords.length,"Missing local WebRTC description")
     for(const pwd of passwords)assert(!traffic.includes(pwd),"Exposed ICE password")
   }
 }}
}
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking","--disable-background-timer-throttling","--disable-renderer-backgrounding"]})
 const pages=[],errors=[],mqtt=broker()
 const snap=(p,name)=>process.env.WIFI_SHOTS?p.screenshot({path:path.join(process.env.WIFI_SHOTS,name+".png")}):null
 try{
  async function open(name,url="https://localhost/?wifi=1&privateProbe=old",needsQR=true){
   const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:"block"})
   p.setDefaultTimeout(28000)
   pages.push(p)
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,390))})
   p.on("console",m=>{if(m.type()==="warning"&&m.text().includes('Error'))console.log(m.text().slice(0,230))})
   if(!offline)await p.routeWebSocket(/.*/,ws=>mqtt.route(ws,p))
   await p.addInitScript(({name,share,offline})=>{
    localStorage.setItem("hideSeekName",name)
    window.attempts=0
    navigator.mediaDevices.getUserMedia=async()=>{attempts++;throw Error("Unexpected camera request")}
    if(offline){
      Object.defineProperty(navigator,"onLine",{value:false})
      window.WebSocket=class{constructor(){this.readyState=3;attempts++} close(){}}
    }
    if(share){
      const clipboard={writeText:async text=>{window.copied=text}}
      Object.defineProperties(navigator,{
        share:{value:async data=>{
          if(window.cancelShare)throw new DOMException("Cancelled","AbortError")
          window.shared=data.url
        }},
        clipboard:{get:()=>window.noClipboard?undefined:clipboard}
      })
    }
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
    window.connections=[]
    window.RTCPeerConnection=class extends PC{
      constructor(opts){super(opts);if(opts.iceServers.length)throw Error("External ICE");window.connection=this;connections.push(this)}
    }
   },{name,share,offline})
   let downloads=0
   await p.route("**/*",r=>{
     const url=new URL(r.request().url()),file=url.pathname.slice(1)
     if(url.origin!=="https://localhost")return r.abort()
     if(!file)return r.fulfill({contentType:"text/html; charset=utf-8",body:doc})
     // The optional prebuilt data can be unavailable on an older offline device.
     if(file.startsWith("assets/")){
       downloads++
       return r.fulfill({status:404,body:""})
     }
     return fileNames.includes(file)?r.fulfill({path:path.join(root,file)}):r.abort()
   })
   await p.goto(url,{timeout:80000})
   await p.waitForSelector("#bootCover",{state:"detached"})
   assert(await p.evaluate(async()=>{
     if(!window.GameAssets?.ready)return false
     await window.GameAssets.ready
     return true
   }),"Missing game asset loader")
   if(new URL(url).searchParams.get("join")==="1")assert.equal(downloads,0,"Invite downloaded map data")
   if(needsQR)await p.waitForFunction(()=>window.WifiQR&&window.WifiQRCodec)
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
    // The in-game scanner must not follow an arbitrary URL or revive an old ticket.
    await bad.tap("#wifiCancel")
    await bad.waitForFunction(()=>window.WifiQR&&window.WifiQRCodec)
    const probe=bad.url()
    const fresh=expired.replace(/\.\d+\./,"."+(Date.now()+90000)+".")
    for(const value of ["https://example.invalid/?wifi=1&join=1#invite="+fresh,
                        "https://localhost/?wifi=1&join=1#invite="+expired]){
      await bad.evaluate(async value=>{
        const frame=document.createElement("canvas")
        WifiQR.draw(frame,value)
        await showQR(frame.toDataURL())
      },value)
      await bad.tap("#wifiScan")
      await bad.waitForFunction(()=>held.at(-1)?.readyState==="ended"&&!$("wifiNext").hidden)
      assert.equal(bad.url(),probe)
      assert.equal(mqtt.count(),before,"Invalid QR opened a connection")
      await bad.tap("#wifiCancel")
    }
    pages.pop()
    await bad.close()
    console.log("PASS broken, external and expired invites cannot auto-join another room")
  }
  const names=["小白","阿白","米白","小藍","小橘","豆豆","小紫","小青"].slice(0,Number(process.env.WIFI_PLAYERS||2))
  const host=await open(names[0],undefined,!radar)
  const rooms="#wifiRooms button[data-room]"
  const waiting=radar?await open(names[1],undefined,false):null
  async function chooseGame(p,fight){
    if(await p.evaluate(()=>homeBattle())!==fight)
      await p.tap('#gameShelf button[data-game='+(fight?"battle":"hide")+']')
    assert.equal(await p.evaluate(()=>homeBattle()),fight)
    assert.equal(await p.locator('.homeGrid').getAttribute('data-view'),'3')
  }
  const playing=p=>p.waitForFunction(fight=>G.multi&&mp.battle===fight&&
    (fight?!!duel:mp.phase==="hidePhase"),battle)
  await chooseGame(host,battle)
  if(waiting){
    await waiting.setViewportSize({width:320,height:548})
    assert.equal(await waiting.locator(rooms).count(),0)
  }
  if(share)await host.setViewportSize({width:320,height:548})
  await snap(host,"wifi-home")
  // Use the catalog handlers without leaving the private discovery test.
  if(radar)await host.evaluate(()=>$("catalogShuffle").click())
  if(share&&battle)await host.evaluate(()=>pickCatalogMap("market"))
  const expected=await host.evaluate(()=>[homeMapId(),homeShuffle()])
  if(radar)assert(expected[1])
  if(share&&battle)assert.equal(expected[0],"market")
  await host.tap("#nearbyCreate")
  assert.deepEqual(await host.evaluate(()=>[currentBase,mp.shuffleMap]),expected)
  assert(await host.locator("#wifiRoomSlot #mpRoomBox").isVisible())
  async function switchPrompt(p,tab,label){
    const room=await p.evaluate(()=>mp.roomCode)
    await p.tap('nav [data-page="'+tab+'"]')
    const prompt=p.locator('#wifiSwitch')
    await prompt.waitFor({state:'visible'})
    assert((await prompt.innerText()).includes(label))
    assert((await prompt.innerText()).includes('請先離開目前的 Wi-Fi 房間'))
    assert(await prompt.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).closest('dialog')===el
    }))
    assert.equal(await p.locator('.homeGrid').getAttribute('data-view'),'3')
    assert.equal(await p.evaluate(()=>mp.roomCode),room)
  }
  await switchPrompt(host,0,'多人')
  await snap(host,'wifi-switch-host')
  await host.tap('#wifiStay')
  assert(await host.evaluate(()=>WifiGame.active()&&mp.isHost))
  async function byRadar(name){
    const p=name===names[1]?waiting:await open(name,undefined,false)
    const code=await host.evaluate(()=>mp.roomCode)
    const room=p.locator(rooms)
    const discover=async()=>{
      await room.first().waitFor({state:"visible",timeout:25000})
      assert.equal(await room.count(),1,"Room was listed multiple times")
      const text=await room.innerText()
      assert(text.includes(names[0])&&text.includes(code),"Missing host or room code")
      assert(text.includes(title),"Missing game name")
      assert(text.includes("隨機地圖"),"Radar exposed the last fixed selection")
      assert.equal(await host.evaluate(()=>mp.players.length),pages.length-1,"A probe took a seat")
      assert(await p.evaluate(()=>!WifiGame.active()&&!mp.roomCode),"Guest joined without tapping")
    }
    assert(await host.locator("#wifiVisible").isChecked(),"Discovery should default to on")
    await chooseGame(p,battle)
    await discover()
    if(p===waiting){
      // With a known live listing, switching to the other game must remove
      // it and clear the count, without needing a second network handshake.
      await chooseGame(p,!battle)
      await room.waitFor({state:"detached"})
      assert.equal(await p.locator("#nearbyCount").textContent(),"0 間")
      await chooseGame(p,battle)
      await discover()
      await snap(p,"wifi-discover")
      await host.evaluate(()=>$("wifiVisible").click())
      await mqtt.closed(host)
      await room.waitFor({state:"detached",timeout:20000})
      await host.evaluate(()=>$("wifiVisible").click())
      await discover()
      // The standard lobby would contact unrelated public topics while away.
      await p.evaluate(()=>{
        window.savedSocket=window.WebSocket
        window.WebSocket=class{constructor(){this.readyState=3} close(){}}
      })
      await p.tap('nav [data-page="1"]')
      await mqtt.closed(p)
      assert.equal(await room.count(),0,"Stale listing after leaving the Wi-Fi page")
      await p.evaluate(()=>{window.WebSocket=window.savedSocket;delete window.savedSocket})
      await p.tap('nav [data-page="3"]')
      await discover()
    }
    const original=p.url(),time=await p.evaluate(()=>performance.timeOrigin)
    // A quick second tap cannot create a duplicate seat or start a second join.
    await room.evaluate(el=>el.addEventListener("click",()=>queueMicrotask(()=>el.click()),{once:true}))
    await room.tap()
    await p.waitForFunction(()=>mp.welcomed,null,{timeout:24000})
    assert.equal(p.url(),original)
    assert.equal(await p.evaluate(()=>performance.timeOrigin),time,"Room tap reloaded the game")
    assert.equal(await p.evaluate(()=>mp.roomCode),code)
    await mqtt.closed(p)
    assert.equal(await room.count(),0,"Guest kept discovering after joining")
    await mqtt.check(pages)
    return p
  }
  async function scan(from,to,button){
    await from.waitForSelector("#wifiCode:visible",{timeout:11000})
    await snap(from,button==="#wifiScan"?"wifi-invite":"wifi-response")
    await to.evaluate(src=>window.showQR(src),await from.evaluate(()=>$("wifiCode").toDataURL()))
    await to.tap(button)
  }
  async function invitation(){
    // Issue the invitation nine minutes in the past. Both real join paths must still work.
    const issued=Date.now()-9*60000
    await host.evaluate(t=>{window.originalNow=Date.now;Date.now=()=>t},issued)
    try{
      await host.tap("#wifiInvite")
      await host.waitForSelector("#wifiCode:visible",{timeout:11000})
    }finally{await host.evaluate(()=>{Date.now=window.originalNow;delete window.originalNow})}
    assert.match(await host.locator("#wifiFeedback").textContent(),/10 分鐘內有效/)
    const link=await host.evaluate(()=>{
      const qr=$("wifiCode")
      const pixels=qr.getContext("2d").getImageData(0,0,qr.width,qr.height)
      return WifiQRCodec.read(pixels.data,qr.width,qr.height)?.data
    })
    const url=new URL(link)
    const expires=Number(url.hash.split(".")[1])
    assert.equal(expires-issued,10*60000)
    const atBoundary=await host.evaluate(({link,expires})=>{
      const now=Date.now
      try{
        Date.now=()=>expires-1
        if(WifiLink.parse(link).expires!==expires)return false
        Date.now=()=>expires
        try{WifiLink.parse(link)}catch(e){return e.message.includes("過期")}
        return false
      }finally{Date.now=now}
    },{link,expires})
    assert(atBoundary,"Invite should expire at exactly ten minutes")
    assert.equal(url.origin,"https://localhost")
    assert.equal(url.searchParams.get("wifi"),"1")
    assert.equal(url.searchParams.get("join"),"1")
    assert.equal(url.searchParams.get("v"),await host.locator('meta[name="build-version"]').getAttribute("content"))
    assert(!url.searchParams.has("room")&&!url.searchParams.has("privateProbe"))
    assert(/^#invite=[a-f0-9]{20}\.\d{13}\.[a-f0-9]{32}$/.test(url.hash),"Missing one-time invite")
    assert(!/WIFI1|a=ice-|a=fingerprint:|candidate:|\.local\b/.test(decodeURIComponent(link)),"Plaintext pairing details in link")
    await mqtt.listening(url.hash.slice("#invite=".length).split(".")[0])
    return link
  }
  async function byLink(name){
    const link=await invitation()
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
    await host.evaluate(()=>{window.cancelShare=false})
    await host.tap("#wifiShare")
    await host.waitForFunction(()=>!!window.shared)
    assert(await host.evaluate(link=>window.shared===link,link),"Share and QR must use the same invite")
    await host.tap("#wifiCopy")
    await host.waitForFunction(()=>window.copied===window.shared)
    await host.evaluate(()=>{window.noClipboard=true})
    await host.tap("#wifiCopy")
    await host.waitForSelector("#wifiLink:visible")
    assert(await host.evaluate(()=>$("wifiLink").value===window.shared))
    await host.evaluate(()=>{window.noClipboard=false})
    assert.equal(mqtt.count(),before,"Share or copy opened duplicate signalling connections")
    // A guest opening the URL can pair without the QR scanner or a cache download.
    const p=await open(name,link,false)
    await p.waitForFunction(()=>mp.welcomed,null,{timeout:24000})
    const address=new URL(p.url())
    assert(!address.hash&&!address.searchParams.has("join"),"Invite remained in the address bar")
    assert(!(await p.locator("#wifiPair").isVisible()))
    await mqtt.check(pages,link.split(".").pop())
    return p
  }
  for(const name of names.slice(1)){
    let p
    if(radar)p=await byRadar(name)
    else if(share)p=await byLink(name)
    else if(offline){
      p=await open(name)
      await chooseGame(p,!battle)
      await host.tap("#wifiInvite")
      await scan(host,p,"#wifiScan")
      await scan(p,host,"#wifiNext")
    }else{
      p=await open(name)
      await chooseGame(p,!battle)
      const started=await p.evaluate(()=>performance.timeOrigin)
      const link=await invitation()
      await scan(host,p,"#wifiScan")
      await p.waitForFunction(()=>mp.welcomed,null,{timeout:24000})
      assert.equal(await p.evaluate(()=>performance.timeOrigin),started,"In-game scan navigated away")
      assert(await p.evaluate(()=>!$("wifiPair").open&&$("wifiCode").hidden),"Guest was asked for a return code")
      assert.equal(await p.evaluate(()=>mp.roomCode),await host.evaluate(()=>mp.roomCode))
      await mqtt.check(pages,link.split(".").pop())
    }
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n,pages.length,{timeout:24000})
    console.log("Paired",pages.length)
  }
  const guest=pages[1]
  for(const p of pages){
    assert.deepEqual(await p.evaluate(()=>[homeBattle(),mp.battle]),[battle,battle])
    assert.equal((await p.locator("#roomGameTitle").innerText()).trim(),title)
    assert.equal(await p.locator("#ruleFight:visible, #ruleHide:visible").count(),0)
  }
  console.log("PASS matching game on all devices and fixed room game:",title)
  if(radar){
    const checkMap=name=>Promise.all(pages.map(p=>p.waitForFunction(name=>
      $("mpRoomMapName").textContent.includes(name)&&$("nearbyCard").textContent.includes(name),name,{timeout:6000})))
    await checkMap("隨機地圖")
    await host.tap("#mpRoomMap")
    await host.tap("#mpRoomMapPicker [data-map=office2]")
    await checkMap("辦公室")
    await host.tap("#mpRoomMap")
    await host.tap("#mpRoomMapPicker .randomMap")
    await checkMap("隨機地圖")
    console.log("PASS Wi-Fi radar, late guest, fixed and random room cards")
  }
  await switchPrompt(guest,1,'單人')
  await snap(guest,'wifi-switch-guest')
  await guest.tap('#wifiStay')
  await switchPrompt(guest,2,'地圖')
  await guest.keyboard.press('Escape')
  assert(!await guest.locator('#wifiSwitch').isVisible())
  console.log('PASS host and guest Wi-Fi switch prompt, stay and Escape')
  for(const p of pages){
    await p.waitForFunction(n=>mp.welcomed&&mp.players.length===n&&$("nearbySpots").children.length===n,pages.length,{timeout:24000})
    assert.deepEqual(await p.evaluate(()=>mp.players.map(x=>x.name)),names)
    const cameras=p===host?(offline?names.length-1:0):(share||radar?0:1)
    assert.equal(await p.evaluate(()=>held.length),cameras,"Unexpected number of scans")
    assert(await p.evaluate(()=>held.every(t=>t.readyState==="ended")&&connections.some(pc=>pc.connectionState==="connected")))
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
  console.log(radar?"PASS room discovery, visibility, private probes, no seats until tap, no camera or page reload":
    share?"PASS invite link, clipboard fallback, private signalling, socket cleanup and local WebRTC":
    offline?"PASS offline QR exchange, camera release and no public connections":
    "PASS single scan, lost join recovery, camera release, local WebRTC and socket cleanup")
  async function blockInternet(){
    // Block Internet access during play and for the next round. Keep LAN data alive.
    for(const p of pages){
      await p.route("**/*",r=>r.abort())
      await p.evaluate(()=>{
        window.WebSocket=class{constructor(){this.readyState=3;attempts++} close(){}}
        if(navigator.onLine){
          Object.defineProperty(navigator,"onLine",{value:false})
          window.dispatchEvent(new Event("offline"))
        }
      })
    }
  }
  if(handover){
    const mode=handover
    assert.equal(pages.length,3)
    const third=pages[2]
    const code=await host.evaluate(()=>mp.roomCode)
    const successor=await guest.evaluate(()=>mp.myId)
    const stall=p=>p.evaluate(()=>{warmRoundAssets=()=>new Promise(()=>{})})
    for(const p of pages)await p.waitForFunction(()=>mp.peer.links.size===2,null,{timeout:14000})
    await host.evaluate(()=>{
      mpAddBot(4)
      mpSetSeekerIds([mp.players.find(p=>p.bot).id])
      mpBroadcast(mpLobbyMsg())
    })
    await third.waitForFunction(fight=>mp.battle===fight&&mp.players.length===4,battle)
    await blockInternet()
    await mqtt.closed()
    if(mode==="host")await stall(host)
    if(mode==="guest")await stall(third)
    if(mode==="lobby"){
      await host.evaluate(()=>{if($("wifiVisible").checked)$("wifiVisible").click()})
      await guest.waitForFunction(()=>mp.peer.visible===false)
      await host.close()
      await guest.waitForFunction(()=>mp.isHost)
      assert(!await guest.locator("#wifiVisible").isChecked())
      await third.waitForFunction(id=>mp.hostId===id,successor)
    }
    const start=Date.now()
    await (mode==="lobby"?guest:host).tap("#mpStart")
    if(mode==="host"||mode==="guest"){
      await guest.waitForFunction(()=>mp.peer.prep?.count===2)
      assert(!await guest.evaluate(()=>$("autoJoinText").textContent.includes("尚未就緒")))
      if(mode==="guest")await host.close()
      await guest.waitForFunction(n=>$("autoJoinText").textContent.includes("尚未就緒："+n),names[mode==="guest"?2:0])
      const warn=Date.now()-start
      assert(warn>=9900&&warn<14500,"10s alert "+warn)
      if(mode==="guest")await guest.waitForFunction(()=>mp.isHost)
      await (mode==="guest"?third:host).waitForFunction(()=>!WifiGame.active()&&!G.multi)
      await guest.waitForFunction(()=>mp.isHost)
      await playing(guest)
      const elapsed=Date.now()-start
      assert(elapsed>=19900&&elapsed<24500,"20s removal "+elapsed)
      console.log("PASS",mode,"warning after",warn,"ms, started after",elapsed,"ms")
    }else{
      for(const p of pages)if(!p.isClosed())await playing(p)
      assert(Date.now()-start<10000)
    }
    if(mode==="battle"){
      await host.evaluate(()=>{
        duel.kills[0]=4
        duelSendState({...duel.hp,[mp.players[2].id]:13})
      })
      await third.waitForFunction(()=>duel.hp[mp.myId]===13)
      const before=await third.evaluate(()=>[mp.lastStart.round,duel.at,duel.hp[mp.myId],duel.kills])
      assert.equal(before[3][0],4)
      await host.close()
      await guest.waitForFunction(()=>mp.isHost&&G.multi)
      await third.waitForFunction(id=>mp.hostId===id&&mp.players.length===3,successor)
      assert.deepEqual(await third.evaluate(()=>[mp.lastStart.round,duel.at,duel.hp[mp.myId],duel.kills]),before)
      console.log("PASS host tab closed during battle, retained round, clock, HP and scores")
    }
    assert.equal(await guest.evaluate(()=>mp.roomCode),code)
    if(mode!=="guest"){
      await third.waitForFunction(id=>mp.hostId===id&&G.multi&&mp.players.length===3,successor)
      const id=await third.evaluate(()=>mp.myId)
      await third.evaluate(()=>{playerPos.x=.314;sendPlayerMotion()})
      await guest.waitForFunction(id=>Math.abs(mp.remotes[id]?.x-.314)<.02,id)
      await guest.evaluate(()=>{playerPos.x=-.628;sendPlayerMotion();if(duel)duelFlushMoves(.1)})
      await third.waitForFunction(()=>Math.abs(mp.remotes[mp.hostId]?.x+.628)<.02)
      await guest.evaluate(()=>mpEndGame(true,"測試","回到房間"))
      await third.waitForFunction(()=>mp.phase==="end")
      for(const p of [guest,third])await p.evaluate(()=>WifiGame.back())
      await third.waitForFunction(fight=>mp.phase==="lobby"&&mp.battle===fight,battle)
      await guest.tap("#mpStart")
      await playing(third)
      await guest.close()
      await third.waitForFunction(()=>mp.isHost&&mp.hostEpoch===2&&G.multi)
      assert.equal(await third.evaluate(()=>mp.roomCode),code)
      console.log("PASS offline movement, replay, second takeover in",title)
    }
    assert.deepEqual(errors,[])
    assert.equal(mqtt.count(),paired)
    console.log("PASS Wi-Fi takeover",mode)
    return
  }
  await switchPrompt(guest,1,'單人')
  await host.tap("#mpStart")
  for(const p of pages)await playing(p)
  if(radar){
    const map=await host.evaluate(()=>currentBase)
    assert.notEqual(map,"office2")
    for(const p of pages)assert.equal(await p.evaluate(()=>currentBase),map)
  }
  assert(!await guest.locator('#wifiSwitch').isVisible(),'Switch prompt covered gameplay')
  await mqtt.closed()
  await blockInternet()
  const gid=await guest.evaluate(()=>mp.myId)
  await guest.evaluate(()=>{playerPos.x=.314;sendPlayerMotion()})
  await host.waitForFunction(id=>Math.abs(mp.remotes[id]?.x-.314)<.02,gid,{timeout:7000})
  await host.evaluate(()=>{playerPos.x=-.628;sendPlayerMotion();if(duel)duelFlushMoves(.1)})
  for(const p of pages.slice(1))await p.waitForFunction(()=>Math.abs(mp.remotes[mp.hostId]?.x+.628)<.02,null,{timeout:7000})
  console.log("PASS Wi-Fi game start, mode sync and two-way movement")
  await host.evaluate(()=>mpEndGame(true,"測試","回到房間"))
  await Promise.all(pages.map(p=>p.waitForFunction(()=>mp.phase==="end")))
  await Promise.all(pages.map(p=>p.evaluate(()=>WifiGame.back())))
  for(const p of pages)await p.waitForFunction(()=>mp.phase==="lobby"&&!G.multi&&mp.welcomed)
  for(const p of pages)assert.equal(await p.evaluate(()=>mp.battle),battle)
  if(radar)for(const p of pages)assert.match(await p.locator("#mpRoomMapName").textContent(),/隨機地圖/)
  await host.tap("#mpStart")
  for(const p of pages)await playing(p)
  for(const p of pages)assert.equal(await p.evaluate(()=>attempts),0)
  assert.equal(mqtt.count(),paired,"Gameplay reopened signalling")
  console.log("PASS game results and same room replay in",title)
  await host.evaluate(()=>WifiGame.leave())
  await guest.waitForFunction(()=>mp.isHost&&mp.players.every(p=>p.id!=="wifiHost"))
  for(const p of pages.slice(2))await p.waitForFunction(()=>mp.hostId!=="wifiHost"&&!mp.isHost)
  for(const p of pages.slice(1).reverse())await p.evaluate(()=>WifiGame.leave())
  await guest.waitForFunction(()=>!WifiGame.active()&&!G.multi)
  if(radar)for(const p of pages)assert.equal(await p.locator(rooms).count(),0,"Stale listing after leaving")
  await guest.tap('nav [data-page="0"]')
  assert(await guest.locator("#mpGoChat").isVisible())
  await guest.setViewportSize({width:320,height:493})
  for(const [tab,label,target] of [[1,'單人',battle?'#soloHuman':'#btnHideMode'],[0,'多人','#mpCreate']]){
    await guest.tap('nav [data-page="3"]')
    await guest.tap('#nearbyCreate')
    await switchPrompt(guest,tab,label)
    await guest.tap('#wifiLeaveSwitch')
    assert(!await guest.evaluate(()=>WifiGame.active()||mp.roomCode||mp.transport==='wifi'))
    assert.equal(await guest.locator('.homeGrid').getAttribute('data-view'),String(tab))
    assert(await guest.locator(target).isVisible())
    assert(!await guest.locator('#wifiSwitch').isVisible())
  }
  console.log('PASS explicit leave switches directly to solo or multiplayer on a short screen')
  assert.deepEqual(errors,[])
  console.log("PASS host disconnect cleanup, return to public lobby")
 }catch(e){
  for(const p of pages)if(!p.isClosed()){
    const data=await p.evaluate(()=>[document.getElementById('nearbyNote')?.textContent,document.getElementById('wifiHelp')?.textContent,
      window.connection?.connectionState,window.connection?.iceConnectionState,window.connection?.signalingState,window.mp?.transport,window.mp?.players?.length,
      mp.hostId,mp.myId,mp.isHost,mp.phase,mp.hostEpoch,mp.peer?.electing,mp.peer?.prep,mp.peer?.links&&[...mp.peer.links].map(([id,l])=>[id,l.lost,l.claim?.epoch]),$("mpStatus").textContent,
      window.held?.map(t=>t.readyState)])
    console.error("Page state",data)
    await snap(p,"failed-"+pages.indexOf(p))
  }
  throw e
 }finally{await browser.close()}
}
module.exports={broker,doc,fileNames}
if(require.main===module)run().catch(e=>{console.error(e.stack?.slice(0,750));process.exitCode=1})
