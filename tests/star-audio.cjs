// Run with node tests/star-audio.cjs. Isolated Web Audio, no game server or speakers.
const {chromium}=require("playwright-core")
const path=require("node:path")
const assert=require("node:assert/strict")

async function examine(){
  const check=(ok,why)=>{if(!ok)throw Error(why)}
  Object.assign(window,{soundOn:true,paused:false,currentBase:"home",prefs:{motionVolume:100,listen:"phone"}})
  const d=DetailAudio,starts=[],rates=[]
  let clock=0,active=0,max=0,coins=0
  const ctx=window.audioCtx=new OfflineAudioContext(2,48000*20,48000)
  // Offline rendering runs faster than the game clock. Pause at every hit
  // to let real ended events release the voice slots, just as on the phone.
  Object.defineProperties(ctx,{state:{value:"running"},currentTime:{get:()=>clock}})
  for(const fn of ["createOscillator","createBufferSource"]){
    const create=ctx[fn].bind(ctx)
    ctx[fn]=()=>{
      const node=create(),start=node.start.bind(node)
      node.start=(...args)=>{
        starts.push(args[0])
        if(node.buffer)coins++
        max=Math.max(max,++active)
        node.addEventListener("ended",()=>active--)
        start(...args)
      }
      if(node.frequency){
        const to=node.frequency.exponentialRampToValueAtTime.bind(node.frequency)
        node.frequency.exponentialRampToValueAtTime=(hz,t)=>{rates.push(hz);to(hz,t)}
      }
      return node
    }
  }
  const decode=ctx.decodeAudioData.bind(ctx)
  let loaded
  ctx.decodeAudioData=(...args)=>loaded=decode(...args)
  const play=i=>d.starRun(i,i,120,i%20===0)
  for(const [obj,key] of [[window,"paused"],[window,"soundOn"],[prefs,"motionVolume"]]){
    const old=obj[key];obj[key]=key==="paused"?true:0
    check(!play(1)&&starts.length===0,key+" played while muted")
    obj[key]=old
  }
  // The first hit works before decoding the coin layer.
  check(play(1)&&starts.length===2&&starts[1]-starts[0]>=.06,"missing second bell strike")
  await loaded
  d.reset()
  check(d.cue("star",.5),"legacy star cue")
  d.reset()
  const attempt=i=>{const n=starts.length;check(play(i),"lost pickup "+i);return starts.length-n}
  const stops=Array.from({length:121},(_,i)=>ctx.suspend(.2+i*.155))
  const rendered=ctx.startRendering()
  const hits=[]
  for(let i=1;i<=120;i++){
    await stops[i-1]
    clock=.2+(i-1)*.155
    hits.push(attempt(i))
    await ctx.resume()
  }
  await stops.at(-1)
  check(hits[0]===2&&hits[4]===3&&hits[9]===4&&hits[19]===4&&hits[119]===5,
    "missing streak, coin, life or full-set accent")
  clock=.2+120*.155
  const before=starts.length
  for(let i=1;i<=120;i++)play(i)
  const burst=starts.length-before
  check(burst>3&&burst<=10,"unbounded magnet burst "+burst)
  await ctx.resume()
  const output=await rendered
  let peak=0
  for(let ch=0;ch<2;ch++)for(const sample of output.getChannelData(ch))peak=Math.max(peak,Math.abs(sample))
  const varying=new Set(rates.map(Math.round)).size
  check(peak>.05&&peak<.65,"unexpected peak "+peak)
  check(Math.max(...rates)<2100&&varying>30,"shrill or repetitive")
  check(max<=14&&coins>0,"unbounded voices or no coin layer")
  const first=output.getChannelData(0).subarray(9600,16800)
  const rms=Math.sqrt(first.reduce((s,v)=>s+v*v,0)/first.length)
  check(rms>.032,"ordinary star too quiet "+rms)
  return {hits:hits.length,burst,peak:peak.toFixed(3),max,coins,varying,rms:rms.toFixed(4)}
}

async function run(){
  const browser=await chromium.launch({channel:"msedge",args:["--mute-audio"]})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:490}})
    const errors=[]
    page.on("pageerror",e=>errors.push(e.message))
    await page.addScriptTag({path:path.join(__dirname,"..","detail-audio.js")})
    const result=await page.evaluate(examine)
    assert.deepEqual(errors,[])
    console.log("PASS 120 pickups, motion mute, pause, reset, legacy, magnet burst",result)
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
