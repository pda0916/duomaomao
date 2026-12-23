const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
 return {async measure(start){
    const previous=audioCtx,enabled=soundOn,levels=[]
    try{
      soundOn=true
      for(const offset of [0,10,22,40,56,66]){
        weather.clear()
        const ctx=audioCtx=new OfflineAudioContext(1,16000,16000)
        Object.defineProperty(ctx,'state',{value:'running'})
        at((start+offset)*1000)
        weather.update()
        const data=(await ctx.startRendering()).getChannelData(0)
        levels.push(Math.sqrt(data.reduce((sum,v)=>sum+v*v,0)/data.length))
      }
      return levels
    }finally{weather.clear();audioCtx=previous;soundOn=enabled}
  },visit(){
  weather.clear()
  const m=weather.prepare('vale'),result=[]
  camera.position.set(0,1.25,10);camera.lookAt(0,2,0)
  for(let sec=0;sec<=180;sec++){
    at(sec*1000);weather.update()
    const snow=m.material.uniforms.flakes.value
    result.push([weather.amount.value,snow,m.visible])
    if(snow===1&&result[sec-1]?.[1]!==1)renderer.render(scene,camera)
  }
  return result
 }}
}
run(controls,async({a,b,both,send,pages,epoch})=>{
 const config={epoch,map:'vale'}
 await b('setup',{...config,host:false});await a('setup',{...config,host:true})
 await send(a,b);await send(b,a)
 const [host,guest]=await both('visit')
 if(process.env.SHOT)await pages[0].screenshot({path:process.env.SHOT})
 assert.deepEqual(host,guest)
 const start=host.findIndex(r=>r[0]>0)-1
 console.log('onset',start,[0,10,22,40,66].map(i=>host[start+i]))
 const [x,y]=await both('measure',start)
 console.log('Wind RMS',x)
 assert.deepEqual(x,y)
 assert(x[0]===0&&x[1]>0&&x[2]>x[1]&&x[3]>x[2]&&x[4]<x[3]&&x[5]===0)
 assert(start>=65&&start<=100)
 assert.deepEqual([0,10,22,40,66].map(i=>host[start+i]),[[0,0,false],[1,0,false],[1,.28,true],[1,1,true],[0,0,false]])
}).catch(e=>{console.error(e);process.exitCode=1})
