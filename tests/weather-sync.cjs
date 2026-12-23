// node tests/weather-sync.cjs — two touch browsers, local packets only.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
  return {
    forecast(){
      const before=weather.prepare(currentBase)
      const sample=()=>{
        weather.update()
        return [weather.amount.value,skyFill.color.getHex(),moonLight.intensity,weather.time.value]
      }
      const all=[]
      for(let ms=0;ms<=130000;ms+=500){
        if(duel)at(ms)
        else{
          G.phase=mp.phase=ms<30000?'hidePhase':'seekPhase'
          mp.phaseEndsAt=mpHostNow()+(ms<30000?30000:210000)-ms
        }
        all.push(sample())
      }
      weather.clear()
      const resume=sample()
      return {all,resume,same:before===weather.prepare(currentBase),id:mp.lastStart.round}
    },
    quit(){goMenu();return [weather.amount.value,scene.children.some(c=>c.name.startsWith('weather-'))]}
  }
}
async function scenario({a,b,both,send,epoch}){
  for(const hide of [true,false]){
    const config={epoch,map:hide?'mugen':'market',hide}
    await b('setup',{...config,host:false})
    await a('setup',{...config,host:true})
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start&&start.round)
    await send(b,a);await a('drain');await b('drain')
    const [host,guest]=await both('forecast')
    assert.deepEqual(guest,host)
    assert.equal(host.id,start.round)
    assert(host.same)
    assert.deepEqual(host.all.at(-1),host.resume)
    assert.equal(host.all[0][0]+host.resume[0],1)
    assert.equal(host.all.filter(f=>f[0]>0&&f[0]<1).length,19)
    for(const packet of await both('drain'))assert(!packet.some(m=>/weather/i.test(JSON.stringify(m))))
    for(const reset of await both('quit'))assert.deepEqual(reset,[0,false])
    console.log('PASS shared clock, ten-second fade, resume, cleanup',config.map)
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
