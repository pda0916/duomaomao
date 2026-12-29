// Offline two-client pickup regression. Hold encoded packets for 150 ms each way.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function hooks({at}){
  const send=mpSend
  let priority
  mpSend=(m,urgent)=>{if(m.type==='state')priority=urgent;return send(m,urgent)}
  return {
    at,battle:()=>{mp.battle=true},
    spend:()=>{duel.hp.b=7;duel.throws.b=3},
    raw:()=>({hp:duel.hp.b,throws:duel.throws.b,buffs:duel.buffs,slots:duel.supplies,rev:duel.powerRev}),
    frame:([t,k,mode])=>{
      at(t)
      const {x,z}=duel.supplies[k]
      playerPos.set(x,mode==='high' ? .5 : 0,z)
      G.climb=mode==='climb'
      priority=false
      if(mode==='due'){mp.stateAcc=.5;mpUpdateRemotes(.016)}
      if(mode==='wall'){
        playerPos.x+=.45
        MESH_COLLIDERS.push({minX:x+.2,maxX:x+.25,minY:0,maxY:2,minZ:z-.5,maxZ:z+.5})
      }
      try{duelGearTick()}finally{if(mode==='wall')MESH_COLLIDERS.pop()}
      duelHud();drawBattlePowers();grenadeControls(true)
      return {priority,visible:duel.supplyArt[k].visible,ms:buffLeft('b',k),speed:speedBoost('b'),
        hp:shownBattleHp('b'),ammo:grenadeLeft('b'),hud:+$('grenadeCount').textContent}
    },
    rival:k=>{
      const {x,z}=duel.supplies[k]
      mpHostHandle({type:'state',x,y:0,z,face:0,tick:Date.now()},'c')
    },
    kill:()=>{const hp={...duel.hp};duelDamage(hp,'a','b',20);duelSendState(hp,{by:'a',victim:'b',k:1})}
  }
}

async function scenario({a,b,both,send,epoch}){
  const map=process.env.MAP||'market'
  await a('battle')
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  assert.equal((await send(a,b)).find(m=>m.type==='start')?.base,map)
  await send(b,a);await both('drain')
  const frame=(...args)=>b('frame',args)
  for(const args of [[-100,1],[100,4],[200,5],[300,0,'climb'],[400,0,'high'],[500,0,'wall']])
    assert((await frame(...args)).visible,'Invalid pickup '+args)
  assert.deepEqual(await b('drain'),[],'Prep, full health/ammo, climbing, height and walls')
  await both('spend')

  async function preview(t,k){
    const before=await b('raw'),view=await frame(t,k,k===1?'due':null)
    assert(!view.visible,'Drop must disappear on contact: '+k)
    assert(view.priority,'Use priority delivery even when movement was already due')
    const batch=await b('drain')
    assert.deepEqual(batch.map(m=>m.type),['state'],'Exactly one ordinary motion on contact')
    if(k<4)assert.equal(view.ms,[30000,60000,45000,30000][k],'Full duration before host confirmation')
    if(k===1)assert.equal(view.speed,1.5)
    if(k===4)assert.equal(view.hp,17)
    if(k===5)assert.deepEqual([view.ammo,view.hud],[3,3])
    for(const dt of [16,48,149])assert(!(await frame(t+dt,k)).visible)
    assert.deepEqual(await b('drain'),[],'No per-frame retry')
    assert.deepEqual(await b('raw'),before,'Preview changed authoritative data')
    return batch
  }
  let first
  for(const [t,k] of [[1000,1],[1600,4],[2200,5],[2800,2]]){
    const request=await preview(t,k)
    await a('at',t+150)
    if(k===2)await a('rival',k)
    await a('receive',request)
    const ack=await a('drain'),power=ack.find(m=>m.type==='battlePower')
    assert.equal(power?.slots[k]?.[2],k===2?'c':'b','Host must resolve on receipt')
    assert(!(await frame(t+299,k)).visible)
    await b('at',t+300)
    if(k===4){
      await b('receive',ack.filter(m=>m.type==='battleState'))
      assert.equal((await frame(t+300,k)).hp,17,'Health arriving first must not double the heal')
    }
    await b('receive',ack)
    const view=await frame(t+300,k),raw=await a('raw')
    assert(!view.visible)
    if(k===1)assert.equal(view.ms,59850)
    if(k===4)assert.equal(raw.hp,17)
    if(k===5)assert.equal(raw.throws,4)
    if(k===2)assert.equal(view.ms,0,'Rival won, cancel predicted fire')
    first??=power
    await b('receive',[power,first,{...first,at:first.at-1,rev:power.rev+1}])
    assert.deepEqual(await b('raw'),raw,'Host/guest agreement after duplicate, stale and previous-round packets')
  }
  // Drop the motion entirely. Remaining over the same item must not restart the preview.
  await preview(3400,3)
  for(const t of [5901,5920]){
    const view=await frame(t,3)
    assert(view.visible&&view.ms===0,'Timeout must restore the item and remove cloak')
  }
  assert.deepEqual(await b('drain'),[])
  await preview(6100,0)
  await a('at',6250);await a('kill');await b('at',6400);await send(a,b)
  const dead=await frame(6400,0)
  assert(dead.visible&&dead.hp===0&&dead.ms===0&&dead.speed===1,'Death cancels pickup and boosts')
  console.log('PASS',map,'300 ms RTT, single motion, six supplies, confirmation, race, replay, timeout, death and eligibility')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
