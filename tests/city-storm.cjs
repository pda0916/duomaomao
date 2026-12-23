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
  },quit(){goMenu()},sunny(){
    at(0);weather.update();renderer.render(scene,camera)
  },visit(){
  weather.clear()
  const m=weather.prepare('marvelcity'),result=[]
  camera.position.set(0,mp.myId==='a'?5:1.3,6);camera.lookAt(0,camera.position.y+1,0)
  for(let sec=0;sec<=180;sec++){
    if(duel)at(sec*1000)
    else{
      G.phase=mp.phase=sec<30?'hidePhase':'seekPhase'
      mp.phaseEndsAt=mpHostNow()+((sec<30?30:210)-sec)*1000
    }
    weather.update()
    const rain=m.material.uniforms.rain.value
    result.push([weather.amount.value,rain,m.visible])
    if(rain===1&&result[sec-1]?.[1]!==1)renderer.render(scene,camera)
  }
  return result
 }}
}
run(controls,async({a,b,both,send,pages,epoch})=>{
 for(const hide of [false,true]){
 const config={epoch,map:'marvelcity',hide}
 await b('setup',{...config,host:false});await a('setup',{...config,host:true})
 await send(a,b);await send(b,a)
 const [host,guest]=await both('visit')
 if(process.env.SHOT&&!hide)for(let i=0;i<2;i++)await pages[i].screenshot({path:process.env.SHOT+i+'.png'})
 assert.deepEqual(host,guest)
 const start=host.findIndex(r=>r[0]>0)-1
 console.log('onset',start,[0,10,22,40,66].map(i=>host[start+i]))
 if(!hide){
 if(process.env.SHOT){await a('sunny');await pages[0].screenshot({path:process.env.SHOT+'clear.png'})}
 const [x,y]=await both('measure',start)
 console.log('Storm RMS',x)
 assert.deepEqual(x,y)
 assert(x[0]===0&&x[1]>0&&x[2]>x[1]&&x[3]>x[2]&&x[4]<x[3]&&x[5]===0)
 }
 assert(start>=65&&start<=100)
 assert.deepEqual([0,10,22,40,66].map(i=>host[start+i]),[[0,0,false],[1,0,false],[1,.28,true],[1,1,true],[0,0,false]])
 await both('quit')
 }
}).catch(e=>{console.error(e);process.exitCode=1})
