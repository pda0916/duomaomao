// Stream just the HTML lobby first. The player should see only the download screen.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path")
const {createServer}=require("node:http")
const {chromium}=require("playwright-core")
const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8")
  .replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const at=html.indexOf("assetBoot.activate=")
assert(at>0)
const cut=html.indexOf("</script>",at)+"</script>".length
async function run(){
 const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
 let release
 const gate=new Promise(r=>release=r)
 const server=createServer(async(req,res)=>{
   if(req.url!=="/"){res.writeHead(404);res.end();return}
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"})
   res.write(html.slice(0,cut))
   await gate
   res.end(html.slice(cut))
 })
 try{
   await new Promise(r=>server.listen(0,"127.0.0.1",r))
   const url="http://127.0.0.1:"+server.address().port+"/"
   const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:493},serviceWorkers:"block"})
   const errors=[]
   p.on("pageerror",e=>errors.push(e.message))
   await p.addInitScript(()=>{
     window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement("canvas")}render(){}setSize(){}setPixelRatio(){}}
     const raf=requestAnimationFrame.bind(window)
     window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
     window.WebSocket=class{constructor(){this.readyState=3}close(){}}
   })
   await p.route("**/*",r=>r.request().url()===url?r.continue():r.abort())
   await p.goto(url,{waitUntil:"commit"})
   await p.waitForFunction(()=>!!window.assetBoot?.activate,null,{timeout:8000})
   assert(await p.isVisible("#bootCover"))
   assert.match(await p.innerText("#bootPercent"),/^\d{1,2}%$/)
   assert(!await p.evaluate(()=>!!window.gameReady||!!window.assetBoot.ready))
   if(process.env.EARLY_SCREENSHOT)await p.screenshot({path:process.env.EARLY_SCREENSHOT})
   const before=await p.getAttribute(".homeGrid","data-view")
   await p.touchscreen.tap(120,218)
   await p.keyboard.press("Tab")
   assert(!await p.evaluate(()=>!!document.activeElement.closest(".homeGrid,#mpName,nav,#gameShelf")))
   assert.equal(await p.getAttribute(".homeGrid","data-view"),before)
   // Finish parsing, still withholding every external dependency. Core readiness
   // alone must not unlock the game, even when JavaScript itself succeeded.
   release()
   await p.waitForSelector("#bootRetry",{state:"visible",timeout:35000})
   assert(await p.isVisible("#bootCover"))
   assert(!await p.evaluate(()=>!!window.assetBoot.ready))
   assert.notEqual(await p.innerText("#bootPercent"),"100%")
   assert.deepEqual(errors,[])
   console.log("PASS only download screen at",Buffer.byteLength(html.slice(0,cut)),"bytes; missing assets keep the lobby locked")
 }finally{release();await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
