// node tests/train-ride.cjs — two isolated portrait clients and offline audio.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
  function tick(ms){
    at(ms)
    const t=weather.trainTime()
    activeStation.motion.forEach(f=>f(t))
    weather.update()
    return t
  }
  return {
    inspect(){
      playerPos.set(0,.2,-1)
      const home=playerPos.clone(),rot=camera.quaternion.clone(),n=MESH_COLLIDERS.length
      let peak=0,rayError=0
      const result=[]
      for(let ms=0;ms<=6400;ms+=50){
        tick(ms)
        const view=trainRide.frame(camera)
        peak=Math.max(peak,view.quaternion.angleTo(camera.quaternion))
        rayError=Math.max(rayError,view.getWorldDirection(new THREE.Vector3()).distanceTo(camera.getWorldDirection(new THREE.Vector3())))
        if(ms%800===0)result.push(...trainRide.sway.toArray())
      }
      const stable=rot.equals(camera.quaternion)&&playerPos.equals(home)&&n===MESH_COLLIDERS.length
      const fixed=()=>trainRide.frame(camera)===camera
      const rolling=!fixed()
      playerPos.y=2.34
      const roof=!fixed()
      G.climb={};const climb=fixed();G.climb=null
      paintMode=true;const paint=fixed();paintMode=false
      duel.scope=true;const zoom=fixed();duel.scope=false
      playerPos.x=5
      return {stable,peak,rayError,rolling,roof,paint,climb,zoom,platform:fixed(),result}
    },
    reduced(){
      playerPos.set(0,.2,-1)
      tick(4200)
      return trainRide.frame(camera)===camera&&trainRide.sway.lengthSq()===0
    },
    async audio(x){
      // Measure the actual train bus, independently of music and rain.
      const ctx=new OfflineAudioContext(1,16000*7,16000)
      playerPos.set(x,0,-1)
      trainRide.move(0)
      const track=trainRide.track(ctx)
      track.update()
      const out=await ctx.startRendering()
      track.stop()
      const data=out.getChannelData(0)
      let peak=0,total=0
      for(let i=0;i<data.length;i++){
        peak=Math.max(peak,Math.abs(data[i]))
        total+=data[i]**2
      }
      function energy(t){
        let sum=0,j=Math.round(t*16000)
        for(let i=0;i<640;i++)sum+=data[j+i]**2
        return sum
      }
      let pulses=0
      for(let i=1;i<=8;i++){
        const t=i*.8
        if(energy(t)>1.5*energy(t+.32)&&energy(t+.135)>1.5*energy(t+.32))pulses++
      }
      return {peak,rms:Math.sqrt(total/data.length),pulses}
    },
    lifecycle(){
      weather.clear()
      const ctx=new OfflineAudioContext(1,64000,16000)
      Object.defineProperty(ctx,'state',{value:'running'})
      const create=ctx.createBufferSource.bind(ctx)
      let starts=0,stops=0
      ctx.createBufferSource=()=>{
        const src=create(),start=src.start.bind(src),stop=src.stop.bind(src)
        src.start=(...a)=>{if(src.buffer.duration>6)starts++;start(...a)}
        src.stop=()=>{if(src.buffer.duration>6)stops++;stop()}
        return src
      }
      const original=audioCtx,enabled=soundOn
      try{
        audioCtx=ctx;soundOn=true
        tick(8000);tick(120000)
        const counts=[starts,stops]
        soundOn=false;tick(121000);counts.push(stops)
        soundOn=true;tick(122000);pausePageMusic();counts.push(stops)
        tick(123000);applyMap('home',null);counts.push(starts,stops)
        return counts
      }finally{audioCtx=original;soundOn=enabled}
    }
  }
}
async function scenario({a,b,both,send,pages,epoch}){
  const config={epoch,map:'mugen'}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  const [host,guest]=await both('inspect')
  assert.deepEqual(host.result,guest.result)
  for(const s of [host,guest]){
    assert(s.rolling&&s.roof&&s.stable&&s.climb&&s.paint&&s.zoom&&s.platform,JSON.stringify(s))
    assert(s.peak>.004&&s.peak<.0081&&s.rayError<1e-6)
  }
  await pages[1].emulateMedia({reducedMotion:'reduce'})
  assert(await b('reduced'))
  console.log('PASS travel, reduced motion, platform, roof, climbing, aiming, paint, peak degrees',host.peak*180/Math.PI)
  const inside=await a('audio',0),outside=await a('audio',9)
  console.log({inside,outside})
  assert(inside.peak<.6&&inside.rms>.01&&outside.rms<inside.rms*.55&&inside.pulses===8)
  assert.deepEqual(await a('lifecycle'),[1,0,1,2,3,3])
  console.log('PASS rail rhythm and attenuation, weather transition, mute, pause and map exit')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
