// Deliver the lobby, holding back the inline 3D engine like a slow first visit.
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
     const timer=window.setTimeout
     window.setTimeout=(fn,ms,...args)=>{
       if(ms===15000&&!window.assetBoot){window.slowConnection=fn;return 0}
       return timer(fn,ms,...args)
     }
     const raf=requestAnimationFrame.bind(window)
     window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
     window.WebSocket=class{constructor(){this.readyState=3}close(){}}
   })
   await p.route("**/*",r=>r.request().url()===url?r.continue():r.abort())
   await p.goto(url,{waitUntil:"commit"})
   await p.waitForFunction(()=>!!window.assetBoot?.activate,null,{timeout:8000})
   assert(!await p.isVisible("#bootCover"))
   assert(await p.isVisible("#mpName"))
   assert(await p.isDisabled("#mpCreate"))
   await p.fill("#mpName","小白測試")
   if(process.env.EARLY_SCREENSHOT)await p.screenshot({path:process.env.EARLY_SCREENSHOT})
   await p.evaluate(()=>window.slowConnection())
   assert(!await p.isVisible("#bootCover"))
   assert(await p.isVisible("#homeWait button"))
   for(const i of [1,2,3,0,1]){
     await p.tap('nav [data-page="'+i+'"]')
     assert.equal(await p.getAttribute(".homeGrid","data-view"),String(i))
   }
   await p.tap('#gameShelf [data-game="battle"]')
   assert(await p.isVisible('#soloBattle')&&!await p.isVisible('#btnHideMode'))
   assert(await p.isDisabled('#soloHuman'))
   assert(!await p.evaluate(()=>!!window.gameReady))
   release()
   await p.waitForSelector("#bootCover",{state:"detached",timeout:20000})
   assert.equal(await p.getAttribute(".homeGrid","data-view"),"1")
   assert(await p.isVisible(".soloPanel"))
   assert(await p.isVisible('#soloBattle')&&await p.isEnabled('#soloHuman'))
   assert.equal(await p.evaluate(()=>homeBattle()),true)
   await p.tap('nav [data-page="0"]')
   assert.equal(await p.inputValue("#mpName"),"小白測試")
   assert.equal(await p.evaluate(()=>localStorage.getItem("hideSeekName")),"小白測試")
   assert(await p.isEnabled("#mpCreate"))
   assert.deepEqual(errors,[])
   console.log("PASS early lobby at",Buffer.byteLength(html.slice(0,cut)),"bytes, preserved nickname and tab after core loaded without optional scripts")
 }finally{release();await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
