// Adventure now has one player per stage. Test the solo start and mission sites.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..')
const {chromium}=require(require.resolve('playwright-core',{paths:[root]}))
const base='https://localhost/duomaomao/'
const html=require(root+'/tests/painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(root+'/home-run.js','utf8').replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')
async function run(){
 const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',args:['--mute-audio','--disable-background-networking']})
 try{
 const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:390,height:780},deviceScaleFactor:1})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{
  const url=new URL(r.request().url()),file=url.pathname.split('/').pop()
  if(!url.href.startsWith(base))return r.abort()
  if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
  if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
  const src=path.join(root,file)
  if(fs.existsSync(src)&&file&&/\.(?:js|css)$/.test(file))return r.fulfill({path:src})
  return r.abort()
 })
 await p.addInitScript(()=>{
  localStorage.setItem('hideSeekName','測試小白')
  window.WebSocket=class{constructor(){this.readyState=3}close(){}}
  window.NoGpu=class{
   constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
   setSize(w,h){this.domElement.width=w;this.domElement.height=h}
   setPixelRatio(n){this.ratio=n}
   getPixelRatio(){return this.ratio}
   render(){}
  }
  const frame=requestAnimationFrame.bind(window)
  window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
 })
 await p.goto(base+'index.html?openExternalBrowser=1',{timeout:120000})
 await p.waitForFunction(()=>window.gameReady,null,{timeout:120000})
 for (const file of ['home-run-art','run-cast','run-events','run-missions','home-run']) await p.addScriptTag({url:base+file+'.js'})
 let list=[]
 for(let n=1;n<=20;n++){
 const report=await p.evaluate(n=>{
   if(n>1) HomeRun.exit(false)
   stopMapBgm(); G.phase=G.mode='menu'; runHeroes.select(0)
   startTestCourse(n)
   const r=runState();HomeRun.tick(1/60)
   function sample(x,y,z){
     const h=supportHeight(x,z,y+.09,true),head=overheadCeiling(x,z,y)
     const q=new THREE.Vector3(x,y,z)
     collide(q,WALK_RADIUS,y)
     const dist=Math.hypot(q.x-x,q.z-z)
     return {x,y,z,h,head,dist,ok:dist<=.22&&Math.abs(h-y)<.07&&head>=y}
   }
   // Chapter markers share the existing expedition locations. On the first
   // map the rescue uses the floor by the shrine, the keys use the drawers.
   const sites=n===1?[r.spots.find(s=>s[0]==='神明桌前').slice(1,4)]:
     r.expedition.points.slice(0,5)
   sites.push(r.checkpoint)
   if(n===17)sites.push(r.expedition.landing)
   return sites.map(([x,y,z],i)=>({n,i,...sample(x,y,z)}))
 },n)
 list.push(...report)
 }
 const bad=list.filter(q=>!q.ok)
 if(errors.length||bad.length)throw Error(JSON.stringify({errors,bad}))
 console.log('PASS',list.length,'mission and spawn locations on 20 maps, floor support and clearance')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
