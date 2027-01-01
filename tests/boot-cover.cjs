// Real game HTML on a loopback origin. No public lobby, service worker or external assets.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path")
const {createServer}=require("node:http")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,"..")
const ua="Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/501.0]"
const mime={html:"text/html",js:"text/javascript",css:"text/css",json:"application/json",webp:"image/webp"}
async function scenario(browser,mode){
 const invite=mode==="invite",errors=[],requests=[]
 const target=invite?"assets/navigation.json":mode==="audio"?"detail-audio.js":mode==="early"?"assets/narration.pack":"assets/yangmei.pack"
 let release,arrive,valid=invite||mode==="broken"||mode==="early"
 const gate=new Promise(r=>release=r),arrived=new Promise(r=>arrive=r)
 const server=createServer(async(req,res)=>{
   const file=new URL(req.url,"http://localhost").pathname.slice(1)||"index.html"
   if(!/^(index\.html|[a-z-]+\.(?:js|css)|assets\/xiaobai-menu\.webp|assets\/[a-z0-9]+\.(?:pack|bin|json))$/.test(file))
     return res.writeHead(404).end()
   const src=path.join(root,file)
   if(!fs.existsSync(src))return res.writeHead(404).end()
   requests.push(file)
   const body=fs.readFileSync(src)
   if(file===target&&mode!=="broken"){
     arrive();await gate
     // Fail both the hashed URL and any alternate URL. Keep the length unchanged
     // on the corrupt pack to ensure the real content check is what fails.
     if(!valid&&mode==="audio")return res.writeHead(503).end()
     if(!valid)body[0]^=1
   }
   const type=mime[file.split(".").pop()]||"application/octet-stream"
   res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"}).end(body)
 })
 const p=await browser.newPage({userAgent:ua,isMobile:true,hasTouch:true,viewport:{width:320,height:510},serviceWorkers:"block"})
 const wait=fn=>p.waitForFunction(fn,null,{polling:100,timeout:60000})
 p.on("pageerror",e=>errors.push(e.message))
 await p.addInitScript(mode=>{
   if(mode==="broken"){
     const get=HTMLCanvasElement.prototype.getContext
     HTMLCanvasElement.prototype.getContext=function(type,...args){
       return type.startsWith("webgl")?null:get.call(this,type,...args)
     }
   }
   // In-app browsers can lack persistent storage or pause animation frames.
   if(mode==="invite")Object.defineProperty(window,"caches",{get(){throw Error("no cache")}})
   localStorage.setItem('hideSeekName','小白')
   localStorage.setItem('homeRun.hero.小白','0')
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=f=>mode==="invite"||f.name==="animate"?0:raf(f)
   window.WebSocket=class{constructor(){this.readyState=3}close(){}}
   window.percentages=[]
   const observer=new MutationObserver(records=>{
     for(const r of records)if(r.target.id==="bootPercent"){
       const value=parseInt(r.target.textContent,10)
       if(Number.isFinite(value)&&value!==percentages.at(-1))percentages.push(value)
     }
     if(window.assetBoot?.ready)observer.disconnect()
   })
   observer.observe(document,{subtree:true,childList:true})
 },mode)
 try{
   await new Promise(r=>server.listen(0,"127.0.0.1",r))
   const url="http://127.0.0.1:"+server.address().port+"/"
   const suffix=invite?"?wifi=1&join=1#invite=0123456789abcdef0123."+(Date.now()+600000)+".0123456789abcdef0123456789abcdef":"?fbclid=test"
   await p.goto(url+suffix,{waitUntil:"commit"})
   if(mode==="broken"){
     await wait(()=>document.querySelector("#bootRetry:not([hidden])"))
     assert.equal(await p.evaluate(()=>!!window.gameReady||!!window.assetBoot.ready),false)
     assert(await p.locator("#bootHint").isVisible())
     console.log("PASS visible retry on game initialization failure")
     return
   }
   await Promise.race([arrived,new Promise((_,reject)=>setTimeout(()=>reject(Error("No "+target)),50000).unref())])
   if(mode==="audio"){
     assert(await p.isVisible("#bootCover"))
     assert.match(await p.innerText("#bootPercent"),/^\d{1,2}%$/)
     assert(!await p.evaluate(()=>!!window.assetBoot.ready))
     release()
     await wait(()=>document.querySelector("#bootRetry:not([hidden])"))
     assert(!await p.evaluate(()=>percentages.includes(100)))
     valid=true
     await p.tap("#bootRetry")
   }else{
     await wait(()=>window.assetBoot.ready&&!document.querySelector("#bootCover"))
     assert(await p.evaluate(()=>!GameAssets.backgroundReady&&GameAssets.essentialBytes<1000000))
     assert(await p.isVisible("#xbHide"))
     if(mode==="early"){
       // Selecting a game aborts map prefetch, but must not cancel live instructions.
       await p.tap("#xbHide")
       await p.evaluate(()=>{GameAssets.cancel(); window.mpLobbyPaused=true})
       // The small adventure bank must decode even with the large narrator
       // still blocked, and the level's own warm-up must share the request.
       await p.evaluate(()=>GameAssets.warmMissions())
       await wait(()=>!!GameAssets.missionVoice)
       const durations=await p.evaluate(async()=>{
         const {audio,clips}=GameAssets.missionVoice
         const ctx=new AudioContext(),lengths=[]
         try{
           for(let n=1;n<=20;n++){
             const [at,bytes]=clips['mission'+n]
             const sample=await ctx.decodeAudioData(await audio.slice(at,at+bytes,'audio/mpeg').arrayBuffer())
             lengths.push(sample.duration)
           }
         }finally{await ctx.close()}
         return lengths
       })
       assert(durations.every(s=>s>1&&s<12))
       assert.equal(requests.filter(f=>f==="assets/missions.pack").length,1)
       console.log("PASS independent cached bank with 20 decodable mission clips")
       release()
       await wait(()=>!!GameAssets.narration?.clips.guideGate)
       assert.equal(requests.filter(f=>f===target).length,1)
       assert(!await p.evaluate(()=>!!GameAssets.backgroundReady))
       assert.deepEqual(errors,[])
       console.log("PASS fast entry retains narration while map preloading is paused")
       return
     }
     release()
     if(mode==="pack"){
       const end=Date.now()+20000
       while(requests.filter(f=>f===target).length<2&&Date.now()<end)await p.waitForTimeout(100)
       assert(requests.filter(f=>f===target).length>=2)
       valid=true
     }
   }
   // The download of the whole optional library can take longer than startup.
   await p.waitForFunction(()=>!!(window.assetBoot.ready&&window.GameAssets?.backgroundReady&&window.SceneBank&&window.WaterBank),null,{polling:200,timeout:240000})
   const visible=selector=>p.isVisible(selector)
   assert(await p.evaluate(()=>!!(window.gameReady&&window.GameAssets?.navigation&&window.Arena&&window.WifiOffline)))
   assert(await p.evaluate(()=>!window.Wifi&&!window.WifiGame&&!window.WifiLink&&!window.WifiQR&&!window.HomeRunWifi))
   const percents=await p.evaluate(()=>percentages)
   assert(percents.includes(100)&&percents.some(n=>n>0&&n<100),JSON.stringify(percents))
   const expected=fs.readdirSync(path.join(root,"assets")).filter(f=>/\.(pack|bin|json)$/.test(f))
   expected.push("xiaobai-menu.webp")
   await wait(()=>document.querySelector("#xiaobaiHome:not([hidden])"))
   assert(await visible("#xbHide"))
   assert.deepEqual(new Set(requests.filter(f=>f.startsWith("assets/"))),new Set(expected.map(f=>"assets/"+f)))
   if(mode==="pack"||invite){
     const count=requests.length
     assert.equal(await p.evaluate(async()=>{
       const ctl=new AbortController()
       let decoded=0
       for(const [id] of runSoloData.courses.slice(1)){
         const img=await GameAssets.cinema(id,ctl.signal)
         if(img?.naturalWidth===960&&img.naturalHeight===540)decoded++
       }
       return decoded
     }),20)
     assert.equal(requests.slice(count).filter(f=>f.endsWith(".pack")).length,0,"cinema requested another download")
   }
   assert.equal(new Set(requests.filter(f=>f.startsWith("assets/vista"))).size,20)
   assert.equal(await p.evaluate(()=>Object.values(GameAssets.effectsHD.clips).flat().length),34)
   assert.equal(requests.filter(f=>f==="assets/finishes.pack").length,1)
   assert.deepEqual(await p.evaluate(()=>{
     const {ids,light,material}=GameAssets.finishes
     return [new Set(ids).size,light.width,light.height,material.width,material.height]
   }),[20,1920,1536,1024,1024])
   for(const file of ["detail-audio.js","scene-bank.js","water-bank.js","map-intro.css","wifi-offline.js","xiaobai-home.js","xiaobai-home.css"])
     assert(requests.includes(file),"missing "+file)
   if(invite){
     // A retired Wi-Fi link must leave the regular lobby accessible even with
     // requestAnimationFrame paused. Avoid Playwright's frame-based stability check.
     await p.evaluate(()=>{document.getElementById("xbHide").click();runTab(0)})
     assert.equal(await p.locator(".homeGrid").getAttribute("data-view"),"0")
     assert(await p.isVisible("#mpCreate"))
     const count=requests.length
     assert(await p.evaluate(async()=>!!(await GameAssets.pack(GameAssets.extraFiles[0]))))
     assert.equal(requests.slice(count).filter(f=>f.endsWith(".pack")).length,0,"lost session-only pack")
   }else{
     await p.tap("#xbHide")
     assert.equal(await p.getAttribute("#menuWrap","data-home-game"),"hide")
     assert(await p.isHidden('nav button[data-page="1"]'))
     for(const n of [2,0]){
       await p.tap('nav button[data-page="'+n+'"]')
       assert.equal(await p.locator(".homeGrid").getAttribute("data-view"),String(n))
     }
   }
   assert.deepEqual(errors,[])
   console.log("PASS",mode,"320 x 510,",percents.length,"progress updates;",expected.length,"files ready in background after entry")
 }catch(e){
   console.error(mode,await p.evaluate(()=>[window.gameReady,window.assetBoot?.ready,document.getElementById("bootLabel")?.textContent,document.getElementById("bootSize")?.textContent,window.percentages.slice(-6)]),errors.slice(0,2),requests.slice(-8))
   throw e
 }finally{release();await p.close();server.close();server.closeAllConnections()}
}
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--enable-unsafe-swiftshader","--mute-audio","--disable-background-networking","--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]})
 try{
   for(const mode of ["early","audio","pack","invite","broken"])await scenario(browser,mode)
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
