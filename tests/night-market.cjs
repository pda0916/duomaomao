const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
 return {async visit(){
  const m=activeStation.root.getObjectByName('yangmei-shoppers')
  const n=MESH_COLLIDERS.length
  const ctx=new OfflineAudioContext(1,24000,24000)
  Object.defineProperty(ctx,'state',{value:'running'})
  const original=audioCtx,enabled=soundOn
  const stalls=activeStation.root.userData.yangmeiVendors
  const keepers=activeStation.root.getObjectByName('yangmei-vendors')
  if(stalls.length!==12||!keepers?.isInstancedMesh||!keepers.userData.noCollider)throw Error('missing vendors')
  // Sample the actual instance transforms at the staggered blink/gesture peaks.
  // Walkers are culled near the camera, so inspect from outside their lanes.
  const originalCamera=camera.position.clone()
  camera.position.set(14,5,14)
  activeStation.motion.forEach(f=>f(0))
  const rest=keepers.instanceMatrix.array.slice()
  const nods=new Set(),waving=new Set(),vendorEyes=new Set(),walkerEyes=new Set()
  for(let i=2;i<24;i++){
   const period=3.16+(i*13%17)*.132
   for(const t of [period*30+1.11-i*1.819,2+(i*7.083)%25+1.35]){
    activeStation.motion.forEach(f=>f(t))
    const vendors=keepers.instanceMatrix.array,walk=m.instanceMatrix.array
    for(let j=0;j<keepers.count*16;j+=16){
     const h=vendors[j+5]
     if(h>.004&&h<.005)vendorEyes.add(j)
     if(Math.abs(vendors[j+1]-rest[j+1])>.002&&Math.abs(rest[j+5])>.09)waving.add(j)
    }
    for(let j=0;j<m.count*16;j+=16){
     if(walk[j+5]>.002&&walk[j+5]<.0032)walkerEyes.add(j)
     if(Math.abs(walk[j+9])>.018&&walk[j+5]>.11)nods.add(j)
    }
   }
  }
  camera.position.copy(originalCamera)
  if(vendorEyes.size!==20||walkerEyes.size!==24||waving.size<10||nods.size<12)
   throw Error('missing market gestures '+[vendorEyes.size,walkerEyes.size,waving.size,nods.size])
  let starts=0,stops=0,clock=0,voice
  Object.defineProperty(ctx,'currentTime',{get:()=>clock})
  const calls=[]
  const create=ctx.createBufferSource.bind(ctx)
  ctx.createBufferSource=()=>{
   const src=create(),start=src.start.bind(src),stop=src.stop.bind(src)
   src.start=(...args)=>{
    if(src.loop){starts++;start();return}
    if(voice)throw Error('overlapping stall calls')
    const slot=Math.round(args[1]/3.2)
    const rate=src.buffer.sampleRate
    if(!src.buffer.getChannelData(0).subarray(Math.round(rate*args[1]),Math.round(rate*(args[1]+args[2]))).some(v=>Math.abs(v)>.02))throw Error('empty audio')
    voice=src;calls.push(slot)
    start(...args)
   }
   src.stop=()=>{stops++;stop()}
   return src
  }
  weather.clear()
  audioCtx=ctx;soundOn=true
  const layer=weather.prepare('yangmei')
  const frames=[]
  for(const t of [1,5,78,128,165]){
   at(t*1000)
   activeStation.motion.forEach(f=>f(t))
   weather.update()
   frames.push(m.instanceMatrix.array[14])
   if(weather.amount.value||layer.visible)throw Error('rain')
  }
  for(let i=0;i<100&&!starts;i++){await new Promise(r=>setTimeout(r,25));weather.update()}
  for(const s of stalls){
   playerPos.set(s.x+Math.sin(s.angle)*1.1,0,s.z+Math.cos(s.angle)*1.1)
   clock+=30
   for(let i=0;i<120&&!voice;i++){
    weather.update()
    if(!voice){await new Promise(r=>setTimeout(r,25));clock+=.2}
   }
   if(!voice||calls.at(-1)!==s.i)throw Error('wrong vendor at '+s.name+' '+calls)
   clock+=1;weather.update()
   if(s.i!==11){
    voice.onended();voice=null
    clock+=3;weather.update()
    if(voice)throw Error('missing cooldown')
   }
  }
  const out=await ctx.startRendering()
  soundOn=false;weather.update()
  audioCtx=original;soundOn=enabled
  camera.position.set(0,1.38,8.6);camera.lookAt(0,1,2)
  renderer.render(scene,camera)
  return [m.count,new Set(frames).size,n===MESH_COLLIDERS.length,starts,stops,out.getChannelData(0).some(v=>Math.abs(v)>.001),calls.length]
 }}
}
run(controls,async({a,b,both,send,pages,epoch})=>{
 const config={epoch,map:'yangmei'}
 await b('setup',{...config,host:false});await a('setup',{...config,host:true})
 await send(a,b);await send(b,a)
 const results=await both('visit')
 console.log(results)
 if(process.env.SHOT)await pages[0].screenshot({path:process.env.SHOT})
 for(const r of results){assert(r[0]>240);assert.deepEqual(r.slice(1),[5,true,1,2,true,12])}
}).catch(e=>{console.error(e);process.exitCode=1})
