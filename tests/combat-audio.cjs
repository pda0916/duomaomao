// Run node tests/combat-audio.cjs. Two offline Edge clients, silent sound spies.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function hooks({at}){
  const sounds=[]
  combatSound=key=>{sounds.push(key)}
  ensureAudio=()=>null
  return {
    at,
    sounds:()=>sounds.splice(0),
    prepare(){
      at(1000)
      duel.hp.a=2
      duel.gear.b=2
      duel.gear.c=7
      duel.sentHeight=playerPos.y
      camera.position.set(0,SHOT_Y,3.5)
      camera.lookAt(0,SHOT_Y,0)
      camera.updateMatrixWorld()
    },
    fire(){duelPress();duelPress()}, // second press is inside the cooldown
    impact:()=>advanceWater(.25),
    replay:m=>duelReceive(m),
    relay:m=>mpGuestRelayMsg('',m),
    bot(){
      mp.botStates.c={x:1,y:0,z:0,face:0}
      duelBot('c',.01)
      duel.ai.c.wait=0
      duelBot('c',.01)
    },
    hide:()=>startHide()
  }
}

async function scenario({a,b,both,send,epoch,map}){
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  assert.deepEqual(await both('sounds'),[['ready'],['ready']])
  await both('flat');await both('prepare');await both('drain')
  const packets=async(client,...types)=>{
    const batch=await client('drain')
    assert.deepEqual(batch.map(m=>m.type),types)
    return batch[0]
  }
  const silent=async()=>assert.deepEqual(await both('sounds'),[[],[]])
  // The guest predicts its own shot. Only authoritative HP changes confirm hits.
  let last
  for(const lethal of [false,true]){
    await both('at',lethal?2000:1000)
    await b('fire')
    const shot=await packets(b,'battleSwing')
    await a('receive',[shot,shot])
    await packets(a) // the sender must not receive its own jet
    assert.deepEqual(await both('sounds'),[['shot2'],['shot2']])
    await b('impact')
    await silent()
    await a('impact')
    last=await packets(a,'battleState')
    assert.equal(last.hp.a,lethal?0:1)
    await b('receive',[last])
    assert.deepEqual(await both('sounds'),lethal
      ? [['hurt','pop'],['kill','pop']]
      : [['hurt'],['hit']])
    await both('replay',last)
    await silent()
    await packets(a);await packets(b)
  }

  // The same datagram may arrive via the direct and relay transports.
  await both('at',16000)
  await a('tick',16000);await send(a,b)
  await both('position');await both('sounds');await both('drain')
  let jet
  for(const [action,k] of [['fire',1],['bot',7]]){
    await a(action)
    jet=await packets(a,'battleJet')
    const envelope={from:'a',mid:'a-'+(900+k),msg:jet}
    await b('relay',envelope);await b('relay',envelope)
    assert.deepEqual(await both('sounds'),[['shot'+k],['shot'+k]])
    await packets(b)
  }
  await both('hide')
  await b('receive',[jet,last])
  await silent()
  console.log('PASS local, remote and bot shots, damage, knockout, duplicates, no sound packets or stale audio')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
