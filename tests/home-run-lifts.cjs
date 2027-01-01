// node tests/home-run-lifts.cjs. The route suite uses actual jump inputs.
// These focused contact tests isolate each deck for an entire duty cycle.
const assert=require("node:assert/strict")
const fs=require("node:fs"),path=require("node:path")
const {chromium}=require("playwright-core")
const root=path.resolve(__dirname,".."),base="https://localhost/duomaomao/"
const html=require("./painted-lobby.cjs")().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
const game=fs.readFileSync(path.join(root,"home-run.js"),"utf8")
  .replace("window.HomeRun={","window.runState=()=>level;window.HomeRun={")

function verify(n){
  HomeRun.exit(false)
  stopMapBgm()
  G.phase=G.mode="menu"
  startTestCourse(n)
  const r=runState(),counts=[0,0],near=(a,b)=>Math.abs(a-b)<.0001
  function check(ok,message){if(!ok)throw Error("Course "+n+" "+message)}
  for(const s of r.decks){
    const {obj,box,amp,rate}=s,x=obj.position.x,z=obj.position.z
    const height=()=>supportHeight(x,z,box.maxY+.01,true)
    const enter=()=>{
      G.climb=false;G.grounded=true;G.vy=0
      playerPos.set(x,box.maxY,z)
    }
    counts[amp?0:1]++
    check(near(height(),box.maxY),"no landing")
    // A clear centre alone can hide a clipped corner or an obstructed
    // low point. Check the full swept volume, including horizontal decks.
    for(const c of MESH_COLLIDERS){
      if(c===box)continue
      const rail=r.slides.find(s=>s.box===c)
      const midX=rail?.axis==="x"?rail.origin:(c.maxX+c.minX)/2
      const midZ=rail?.axis==="z"?rail.origin:(c.maxZ+c.minZ)/2
      const dx=(c.maxX-c.minX)/2+(rail?.axis==="x"?Math.abs(rail.amp):0)
      const dz=(c.maxZ-c.minZ)/2+(rail?.axis==="z"?Math.abs(rail.amp):0)
      check(midX+dx<=box.minX+.001||midX-dx>=box.maxX-.001||
        midZ+dz<=box.minZ+.001||midZ-dz>=box.maxZ-.001||
        c.maxY<=box.minY-amp+.001||c.minY>=box.maxY+amp-.001,"obstructed travel")
    }
    for(const fps of [30,60]){
      const dt=1/fps
      const step=()=>{HomeRun.beforeMove(dt);r.time+=dt}
      enter()
      if(amp){
        const frames=Math.ceil(fps*2*Math.PI/rate)
        let low=Infinity,high=-Infinity,offsets
        for(let i=0;i<frames;i++){
          step()
          low=Math.min(low,box.maxY);high=Math.max(high,box.maxY)
          check(near(box.maxY,playerPos.y)&&near(height(),playerPos.y),"feet slipped")
          check(near(box.minY,obj.position.y),"mesh/collider mismatch")
          if(!i)offsets=s.riders.map(v=>v.y-box.maxY)
          for(const [j,rider] of s.riders.entries())check(near(rider.y-box.maxY,offsets[j]),"cargo slipped")
        }
        check(high-low>1.95*amp,"did not reverse")
        G.grounded=false
        const jump=playerPos.clone()
        for(let i=0;i<frames/3;i++)step()
        check(jump.distanceTo(playerPos)<.0001,"carried after takeoff")
        r.team={clock:0,slideTime:Math.PI/(2*rate)}
        r.loss={}
        step()
        check(near(box.maxY,s.origin+amp),"missed shared clock while spectating")
        r.team.slideTime+=Math.PI/rate
        step()
        check(near(box.maxY,s.origin-amp),"wrong shared height")
        r.team=r.loss=null
      }else{
        G.grounded=false
        for(let i=0;i<fps;i++)step()
        check(!s.elapsed,"triggered in midair")
        G.grounded=true
        for(let i=0;i<2*fps-1;i++)step()
        check(obj.visible&&near(height(),box.maxY),"dropped early")
        check(obj.userData.meter.scale.x<.03,"countdown missing")
        step()
        check(!obj.visible&&!MESH_COLLIDERS.includes(box)&&height()<box.maxY-.01,"invisible solid")
        updatePlayer(dt)
        check(playerPos.y<box.maxY,"no fall after expiry")
        playerPos.y=box.minY
        for(let i=0;i<2*fps+2;i++)step()
        check(!obj.visible,"reappeared inside player")
        playerPos.set(...r.checkpoint)
        step()
        check(obj.visible&&near(height(),box.maxY)&&MESH_COLLIDERS.filter(c=>c===box).length===1,"bad restoration")
      }
    }
  }
  return counts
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
    for(let n=8;n<=20;n++){
      const counts=await p.evaluate(verify,n)
      assert.deepEqual(counts,[n===9||n===12?0:1,n===8?0:1])
    }
    assert.deepEqual(errors,[])
    console.log("PASS 11 lifts and 12 timed decks at 30/60 fps, co-op clock, release and restoration")
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
