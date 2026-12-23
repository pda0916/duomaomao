// Two portrait clients with real game codecs and private, offline delivery.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')
function hooks({advance}){
  let encoded=0
  const jpeg=mpPaintCanvas.toDataURL.bind(mpPaintCanvas)
  mpPaintCanvas.toDataURL=(...args)=>{encoded++;return jpeg(...args)}
  return {
    timers(n){
      for(let i=0;i<n;i++){
        advance(1000)
        mpUpdateTimers(1)
      }
    },
    edit(name){mp.players.find(p=>p.id==='c').name=name},
    name(){return mp.players.find(p=>p.id==='c').name},
    ping(){mpSend({type:'ping',t0:Date.now()})},
    draw(which){
      encoded=0
      if(which==='reset')resetPaintSet(paintParts)
      if(which==='all'||which==='armL'){
        selectPaintColor(which==='all'?'#ff0000':'#0099ff',null,true)
        for(const key of Object.keys(paintParts)){
          if(which==='all'||key===which)stampPartUV(key,{x:.3,y:.45})
        }
      }
      if(which==='rejoin')mp.paintSent=null
      mpPaintAcc=mp.paintFullAt=-Infinity
      mpSendPaint()
      return encoded
    }
  }
}
async function scenario({a,b,both,epoch,send}){
  const config={epoch,map:'home',hide:true}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a);await both('drain')
  await a('timers',12)
  const timers=(await send(a,b)).filter(m=>m.type==='timer')
  assert.equal(timers.length,12)
  assert.equal(timers.filter(m=>m.players).length,1)
  assert.equal(timers.filter(m=>m.gunPicks).length,6)
  assert(!timers[0].players.some(p=>'avatar' in p))
  async function heartbeat(){
    await b('ping');await send(b,a)
    return (await send(a,b)).filter(m=>m.type==='timer')
  }
  assert.deepEqual(await heartbeat(),[])
  await a('edit','Updated')
  await a('timers',1)
  const lost=(await a('drain')).find(m=>m.type==='timer')
  assert(lost.players&&lost.rosterRev>timers[0].rosterRev)
  assert.equal((await heartbeat()).length,1)
  assert.equal(await b('name'),'Updated')
  assert.deepEqual(await heartbeat(),[])
  await b('edit','Stale')
  assert.equal((await heartbeat()).length,1)
  assert.equal(await b('name'),'Updated')
  // A guest with no revision field receives the standard full roster.
  await a('receive',[{type:'ping',t0:epoch}])
  assert((await send(a,b)).some(m=>m.type==='timer'&&m.players))
  console.log('PASS one roster per 12 idle timers, lost change, local mismatch, legacy repair and gun cadence')
  for(const [mode,encodes,count] of [['all',6,6],['armL',1,1],['same',0,0],['rejoin',0,6],['reset',0,6]]){
    assert.equal(await a('draw',mode),encodes,mode)
    const packet=(await send(a,b)).find(m=>m.type==='paint')
    assert.equal(Object.keys(packet?.parts||{}).length,count,mode)
    if(mode==='armL')assert.deepEqual(Object.keys(packet.parts),['armL'])
    if(mode==='reset')assert(Object.values(packet.parts).every(v=>v==='#ffffff@7f7f7f'))
  }
  console.log('PASS six painted textures, one re-encode for one changed arm, cached reconnect and reset')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
