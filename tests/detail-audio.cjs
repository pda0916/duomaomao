// Run with node tests/detail-audio.cjs. Real Web Audio graph, no public room.
const {chromium}=require("playwright-core")
const path=require("node:path"),assert=require("node:assert/strict")
async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio","--autoplay-policy=no-user-gesture-required"]})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:490}})
    const errors=[],html=require("./partial-lobby.cjs")().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
    page.on("pageerror",e=>errors.push(e.message))
    await page.route("**/*",r=>r.request().url()==="https://localhost/"?r.fulfill({contentType:"text/html",body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}} setPixelRatio(){} setSize(){} render(){}}
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
      const start=AudioBufferSourceNode.prototype.start
      window.events=[]
      AudioBufferSourceNode.prototype.start=function(...a){
        if(this.buffer?.duration>14&&this.buffer.duration<14.3)events.push(a.slice(1))
        return start.apply(this,a)
      }
    })
    await page.goto("https://localhost/")
    await page.addScriptTag({path:path.join(__dirname,"..","detail-audio.js")})
    await page.evaluate(()=>{ensureAudio()})
    await page.waitForFunction(()=>DetailAudio.cue("jump"))
    await page.evaluate(async()=>{
      const d=DetailAudio,a=audioCtx,check=(ok,why)=>{if(!ok)throw Error(why)}
      const delay=n=>new Promise(resolve=>setTimeout(resolve,n))
      const music=d.output(a,"music"),bus=d.output(a,"motion")
      check(music!==bus&&music!==a.destination,"separate buses")
      playerPos.set(0,0,0);MESH_COLLIDERS.length=0
      for(const [base,mat] of Object.entries({home:"tile",canyon:"sand",onepiece:"wood",marvelspace:"metal",park:"grass"})){
        currentBase=base;check(d.surface()===mat,base)
        d.cue("step");d.cue("step")
        check(events.at(-1)[0]!==events.at(-2)[0],base+" repeated")
      }
      d.reset();currentBase="marvelhq"
      const beforeLand=events.length
      check(d.cue("land",1)&&d.cue("step")&&events.length===beforeLand+1,"fallback metal landing")
      d.reset()
      check(d.cue("step")&&events.length===beforeLand+2,"metal cooldown after reset")
      currentBase="park"
      MESH_COLLIDERS.push({minX:1,maxX:1.5,minY:0,maxY:2,minZ:-2,maxZ:2})
      check(d.occlusion(3,.38,0)>.5&&!d.occlusion(-3,.38,0),"occlusion")
      d.reset()
      d.cue("danger",1,{x:1,y:0,z:1})
      check(d.tempo()>0,"danger tempo")
      d.combat("boom",{x:2,z:0},.7,1,.8)
      await delay(130)
      check(music.gain.value<.8,"duck")
      await delay(300);d.tick();await delay(420)
      check(music.gain.value>.95,"recover")
      for(const name of ["jump","double","land","climb","stomp","spring","life","flag","win","found","chest"]){
        d.reset();const n=events.length
        check(d.cue(name,5000)&&events.length>n,name)
      }
      for(let n=1;n<=7;n++){
        d.reset();const count=events.length
        d.combat("shot"+n,null,.49,1,0)
        check(events.length===count+1,"local water weapon "+n)
      }
      d.reset()
      const before=events.length
      for(let i=0;i<50;i++)d.cue("step")
      check(events.length-before===12,"bounded voices")
      d.reset()
      G.phase="hidePhase";G.mode="hide"
      settings()
    })
    await page.locator("#soundMix summary").tap()
    await page.locator("#listen").selectOption("phones")
    await page.evaluate(()=>{
      for(const id of ["motion","battle","ambient"]){
        const el=$(id+"Volume")
        el.value="0";el.dispatchEvent(new Event("input",{bubbles:true}))
      }
    })
    const box=await page.locator("#resumeGame").boundingBox()
    assert(box&&box.y>=0&&box.y+box.height<491,"resume in view")
    await page.locator("#resumeGame").tap()
    await page.waitForTimeout(280)
    assert.deepEqual(await page.evaluate(()=>{
      const d=DetailAudio
      return [paused,JSON.parse(localStorage.seekControls2).listen,d.cue("step"),
        ...["motion","ambient","battle"].map(id=>d.output(audioCtx,id).gain.value<.005)]
    }),[false,"phones",false,true,true,true])
    assert.deepEqual(errors,[])
    console.log("PASS 320x490 touch, saved output, three bus mutes, seven guns, samples, wall, duck/recovery and voice cap")
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
