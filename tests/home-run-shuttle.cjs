// Run with node tests/home-run-shuttle.cjs. The route suite separately lands
// on every board by jumping. Here isolate the rider for one complete cycle.
const assert=require("node:assert/strict")
const fs=require("node:fs"),path=require("node:path")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,".."),base="https://localhost/duomaomao/"
const html=require("./painted-lobby.cjs")().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const game=fs.readFileSync(path.join(root,"home-run.js"),"utf8")
  .replace("window.HomeRun={","window.runState=()=>level;window.HomeRun={")

function ride({n,count}){
  HomeRun.exit(false)
  stopMapBgm()
  G.phase=G.mode="menu"
  startTestCourse(n)
  const r=runState()
  if(r.slides.length!==count)throw Error("Unexpected board count in course "+n)
  for(const [i,s] of r.slides.entries()){
    const {obj,box,axis,item,origin,amp,rate}=s
    const pos=obj.position,star=r.items[item]?.obj.position
    const check=(ok,why)=>{if(!ok)throw Error("Course "+n+" board "+i+" "+why)}
    const near=(a,b)=>Math.abs(a-b)<.001
    check(star&&Number.isFinite(rate)&&rate>0&&Math.abs(amp)>.1,"missing star or movement")
    for(const fps of [30,60]){
      const dt=1/fps,period=Math.ceil(fps*2*Math.PI/rate)
      const step=()=>{HomeRun.beforeMove(dt);r.time+=dt}
      // Start slightly off centre. Snapping the player to the middle would
      // hide the loss of lateral control even if the board itself moved.
      const x=.04,z=-.04
      playerPos.set(pos.x+x,box.maxY,pos.z+z)
      G.grounded=true;G.climb=false
      const offset=star[axis]-pos[axis]
      let low=Infinity,high=-Infinity
      for(let frame=0;frame<period;frame++){
        step()
        low=Math.min(low,pos[axis]);high=Math.max(high,pos[axis])
        check(near(pos.x,(box.minX+box.maxX)/2)&&near(pos.z,(box.minZ+box.maxZ)/2),"collision box drifted")
        check(near(star[axis]-pos[axis],offset),"star drifted")
        check(near(playerPos.x,pos.x+x)&&near(playerPos.z,pos.z+z),"rider slipped at "+fps+" fps")
        check(near(supportHeight(playerPos.x,playerPos.z,box.maxY+.01,true),box.maxY),"lost floor")
      }
      check(low<origin-.9*Math.abs(amp)&&high>origin+.9*Math.abs(amp),"did not reverse")
      // On takeoff the feet can still be exactly on the top surface.
      G.grounded=false
      const airborne=playerPos.clone()
      for(let j=0;j<period/4;j++)step()
      check(playerPos.distanceTo(airborne)<.001,"dragged an airborne player")
    }

    // Local play time stops during a death. Compare a moving spectator view
    // with the same room times observed by a rider on another local clock.
    const dt=1/60,team=r.team={clock:1}
    const sample=()=>{HomeRun.beforeMove(dt);return pos[axis]}
    const a=sample()
    team.clock+=Math.PI/(2*rate)
    const b=sample()
    team.clock+=Math.PI/(2*rate)
    const c=sample()
    check(Math.max(a,b,c)-Math.min(a,b,c)>.1,"ignored room clock")
    r.time+=1.37
    r.loss={};G.grounded=true
    playerPos.set(pos.x,box.maxY,pos.z)
    const fallen=playerPos.clone()
    team.clock=1
    check(near(sample(),a),"death froze room clock")
    team.clock+=Math.PI/(2*rate)
    check(near(sample(),b),"death diverged from room clock")
    team.clock+=Math.PI/(2*rate)
    check(near(sample(),c),"death de-synced")
    check(playerPos.distanceTo(fallen)<.001,"dragged a defeated player")
    r.loss=r.team=null
  }
}

async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--disable-background-networking"]})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:"block",viewport:{width:320,height:510}})
    const errors=[]
    p.on("pageerror",e=>errors.push(e.message))
    await p.route("**/*",r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split("/").pop()
      if(file==="index.html")return r.fulfill({contentType:"text/html; charset=utf-8",body:html})
      if(file==="home-run.js")return r.fulfill({contentType:"text/javascript",body:game})
      if(file==="home-run-art.js")return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem("hideSeekName","測試小白")
      localStorage.setItem('homeRun.hero.測試小白','0')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==="animate"?0:frame(fn)
    })
    await p.goto(base+"index.html?classicRun=1",{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    await p.tap('nav [data-page="1"]')
    await p.tap("#adventureEntry")
    await p.tap("#runSolo")
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.evaluate(ride,{n:10,count:1})
    for(const [i,count] of [1,1,1,2,2,2,3].entries())await p.evaluate(ride,{n:i+14,count})
    assert.deepEqual(errors,[])
    console.log("PASS courses 10 and 14–20: 13 moving boards, 30/60 fps carry, stars, airborne release and co-op death clock")
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
