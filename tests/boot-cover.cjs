// Simulate a portrait Facebook webview without requiring a real account or public lobby.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,"..")
const html=fs.readFileSync(path.join(root,"index.html"),"utf8").replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const files=new Set(["game-assets.js","assets/navigation.json","wifi.css","arena.js","wifi-offline.js","wifi.js","wifi-game.js","wifi-link.js","water-bank.js","scene-bank.js","scene-audio.js"])
const ua="Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/501.0]"
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
 try{
  for(const mode of ["audio","wifi","frames","arena","assets","navigation","broken"]){
   const errors=[],held=[]
   let release,arrive
   const arrived=new Promise(r=>arrive=r)
   const gate=new Promise(r=>release=r)
   const p=await browser.newPage({userAgent:ua,isMobile:true,hasTouch:true,viewport:{width:320,height:493},serviceWorkers:"block"})
   const wait=fn=>p.waitForFunction(fn,null,{polling:100,timeout:23000})
   p.on("pageerror",e=>errors.push(e.message))
   await p.addInitScript(mode=>{
     window.NoGpu=class{constructor(){if(mode==="broken")throw Error("WebGL context unavailable");this.shadowMap={};this.domElement=document.createElement("canvas")}render(){}setSize(){}setPixelRatio(){}}
     const raf=requestAnimationFrame.bind(window)
     window.requestAnimationFrame=f=>mode==="frames"||f.name==="animate"?0:raf(f)
     window.WebSocket=class{constructor(){this.readyState=3}close(){}}
     window.addEventListener("DOMContentLoaded",()=>window.domFinished=true)
   },mode)
   await p.route("**/*",async r=>{
     const url=new URL(r.request().url()),name=url.pathname.slice(1)
     if(url.origin!=="https://localhost")return r.abort()
     if(!name)return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
     if(!files.has(name))return r.abort()
     if((mode==="audio"&&name==="water-bank.js")||(mode==="wifi"&&["wifi.css","wifi-offline.js"].includes(name))||
        (mode==="arena"&&name==="arena.js")||(mode==="assets"&&name==="game-assets.js")||
        (mode==="navigation"&&name==="assets/navigation.json")){
       held.push(name);arrive();await gate
     }
     if(!p.isClosed())await r.fulfill({path:path.join(root,name)}).catch(()=>{})
   })
   try{
     await p.goto("https://localhost/?fbclid=test",{waitUntil:"commit"})
     if(mode==="broken"){
       await wait(()=>document.querySelector("#bootRetry:not([hidden])"))
       assert.equal(await p.evaluate(()=>!!window.gameReady),false)
       assert(await p.locator("#bootHint").isVisible())
       console.log("PASS visible retry on game initialization failure")
       continue
     }
     if(mode==="navigation"||mode==="assets"){
       let timer
       try{await Promise.race([arrived,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("missing "+mode)),15000))])}
       finally{clearTimeout(timer)}
     }else await wait(()=>window.GameAssets?.navigation)
     await wait(()=>window.gameReady)
     await wait(()=>!document.querySelector("#bootCover"))
     if(mode==="navigation"||mode==="assets"){
       assert(!await p.evaluate(()=>!!window.GameAssets?.navigation))
     }
     if(mode!=="frames")assert(held.length,"no stalled download in "+mode)
     if(mode==="wifi")assert(!await p.evaluate(()=>window.domFinished))
     if(mode==="arena")assert(!await p.evaluate(()=>!!window.Arena))
     for(const n of [1,2,0]){
       const point=await p.locator('nav button[data-page="'+n+'"]').boundingBox()
       await p.touchscreen.tap(point.x+point.width/2,point.y+point.height/2)
       assert.equal(await p.locator(".homeGrid").getAttribute("data-view"),String(n))
     }
     if(mode==="wifi"){
       await p.locator('nav [data-page="3"]').tap()
       assert(await p.locator("#wifiWait").isVisible())
     }
     release()
     await wait(()=>window.domFinished&&window.Arena&&window.Wifi&&window.GameAssets?.navigation)
     if(mode==="wifi")await wait(()=>Wifi.quiet()&&document.getElementById("wifiWait").hidden)
     if(mode==="arena")assert(await p.evaluate(()=>pcInbox.startsWith(Arena.root+"out/")))
     assert.deepEqual(errors,[])
     console.log("PASS",mode,"menu interactive on 320 x 493")
   }catch(e){
     console.error(mode,await p.evaluate(()=>[window.gameReady,window.domFinished,document.getElementById("bootLabel")?.textContent,document.querySelector(".homeGrid")?.dataset.view]),errors.slice(0,2),held)
     throw e
   }finally{release();await p.close()}
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
