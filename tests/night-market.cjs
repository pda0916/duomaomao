const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
 return {async visit(){
  const m=activeStation.root.getObjectByName('yangmei-shoppers')
  const n=MESH_COLLIDERS.length
  const ctx=new OfflineAudioContext(1,24000,24000)
  Object.defineProperty(ctx,'state',{value:'running'})
  const original=audioCtx,enabled=soundOn
  let starts=0,stops=0
  const create=ctx.createBufferSource.bind(ctx)
  ctx.createBufferSource=()=>{
   const src=create(),start=src.start.bind(src),stop=src.stop.bind(src)
   src.start=()=>{starts++;start()}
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
  const out=await ctx.startRendering()
  soundOn=false;weather.update()
  audioCtx=original;soundOn=enabled
  camera.position.set(0,1.38,8.6);camera.lookAt(0,1,2)
  renderer.render(scene,camera)
  return [m.count,new Set(frames).size,n===MESH_COLLIDERS.length,starts,stops,out.getChannelData(0).some(v=>Math.abs(v)>.001)]
 }}
}
run(controls,async({a,b,both,send,pages,epoch})=>{
 const config={epoch,map:'yangmei'}
 await b('setup',{...config,host:false});await a('setup',{...config,host:true})
 await send(a,b);await send(b,a)
 const results=await both('visit')
 console.log(results)
 if(process.env.SHOT)await pages[0].screenshot({path:process.env.SHOT})
 for(const r of results){assert(r[0]>240);assert.deepEqual(r.slice(1),[5,true,1,1,true])}
}).catch(e=>{console.error(e);process.exitCode=1})
