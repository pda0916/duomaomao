const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
 return {visit(){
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
 assert(start>=65&&start<=100)
 assert.deepEqual([0,10,22,40,66].map(i=>host[start+i]),[[0,0,false],[1,0,false],[1,.28,true],[1,1,true],[0,0,false]])
}).catch(e=>{console.error(e);process.exitCode=1})
