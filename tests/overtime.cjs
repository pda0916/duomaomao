// node tests/overtime.cjs — two offline clients, real battle packets and virtual clocks.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at}){
  return {
    reset:()=>mpBackToLobbyLocal(),
    emptyLane:()=>{
      for(const d of [...duel.drops,...duel.supplies])d.until=duel.at+241000
    },
    clock:at,
    frame:()=>duelTick(.02),
    timer:()=>{
      duelHud()
      return [$('battleClock').textContent,$('battlePhase').textContent,bgmIntensity(),$('reviveClock').hidden]
    },
    reconnect:id=>mpStampTimerMsg(mpRejoinStartMsg(id,mp.lastStates[id],!!mp.foundIds[id],true)),
    hit:([by,victim,amount])=>{
      const hp={...duel.hp}
      if(!duelDamage(hp,by,victim,amount))throw Error('Hit rejected: '+by+' -> '+victim)
      duelSendState(hp,{by,victim,k:1,impact:true})
    },
    view:()=>({
      phase:G.phase,at:duel.at,left:duelTime(),extra:!!duel.overtime,
      ready:duelReady(),kills:duel.kills,hp:duel.hp
    }),
    spawned:id=>{
      const p=duelPos(id),[x,z]=duel.starts[id]
      return Math.hypot(p.x-x,p.z-z)<.01&&!mp.foundIds[id]&&(id!==mp.myId||!G.mpFound)
    }
  }
}

async function scenario({a,b,both,epoch,send}){
  // Ghosts a,c versus humans b,d. Both clients keep the original battle epoch.
  let fightAt,round=0
  async function start(){
    if(round)await both('reset')
    await both('drain')
    const config={map:'home',epoch:epoch+round++*300000}
    await b('setup',{...config,host:false})
    await a('setup',{...config,host:true})
    const msg=(await send(a,b)).find(m=>m.type==='start')
    assert(msg?.battle)
    fightAt=msg.fightAt
    assert.equal(fightAt-msg.hostNow,3000)
    assert.equal(msg.endsAt-fightAt,180000)
    await send(b,a)
    await both('flat')
    await both('emptyLane')
    await step(0)
    await active(false,180000,[0,0])
  }
  async function step(ms){
    await both('clock',ms)
    await a('frame')
    const packets=await send(a,b)
    await b('frame')
    return packets
  }
  async function hit(by,victim,amount=20){
    await a('hit',[by,victim,amount])
    return send(a,b)
  }
  async function active(extra,left,kills){
    const [host,guest]=await both('view')
    assert.deepEqual(guest,host,'battle state must agree on both screens')
    assert.equal(host.phase,'seekPhase')
    assert.equal(host.at,fightAt,'overtime must preserve the packet time origin')
    assert.equal(host.extra,extra)
    assert.equal(host.ready,true)
    assert.equal(host.left,left)
    assert.deepEqual(host.kills,kills)
    return host.hp
  }
  async function ended(packets,winner,kills,extra){
    const result=packets.find(m=>m.type==='end')
    assert(result,'missing result packet')
    assert.equal(result.seekerWon,winner)
    for(const view of await both('view')){
      assert.equal(view.phase,'end')
      assert.equal(view.extra,extra)
      assert.deepEqual(view.kills,kills)
    }
  }

  await start()
  await step(5000)
  await hit('b','a')
  await step(15000)
  assert.equal((await active(false,165000,[0,1])).a,20,'normal respawns still work')
  await step(119999)
  assert.deepEqual(await b('timer'),['1:01','對戰',2,true])
  await step(120000)
  assert.deepEqual(await b('timer'),['1:00','最後一分鐘',3,true])
  await step(179999)
  await active(false,1,[0,1])
  await ended(await step(180000),false,[0,1],false)
  console.log('PASS 180 seconds, normal respawn and regulation win without overtime')

  await start()
  await step(176000)
  await hit('d','a',7)
  await hit('a','b')
  await hit('d','c')
  await step(179999)
  assert.deepEqual(await active(false,1,[1,1]),{a:13,b:0,c:0,d:20})
  const transition=await step(180000)
  assert(!transition.some(m=>m.type==='end'))
  assert.deepEqual(await active(true,60000,[1,1]),{a:13,b:20,c:20,d:20})
  assert.deepEqual(await b('timer'),['1:00','延長賽',3,true])
  for(const id of ['b','c'])assert.deepEqual(await both('spawned',id),[true,true])
  await step(184000)
  await hit('a','b')
  await b('receive',transition.filter(m=>m.type==='battleState'))
  await step(194001)
  assert.equal((await active(true,45999,[2,1])).b,0,'overtime death cannot respawn')
  const restore=await a('reconnect','b')
  assert(restore.overtime&&restore.endsAt===fightAt+240000)
  await b('receive',[restore])
  assert.equal((await active(true,45999,[2,1])).b,0,'reconnecting cannot restore a life')
  assert.deepEqual(await b('timer'),['0:46','延長賽',3,true])
  // Drop the last damage packet. The result must still carry the final score.
  await a('hit',['c','d',20])
  await a('drain')
  await ended(await step(194020),true,[3,1],true)
  console.log('PASS synchronized overtime, spawn once, keep survivor HP, no respawn and early team wipe')

  for(const tie of [false,true]){
    await start()
    await step(180000)
    await active(true,60000,[0,0])
    await step(189000)
    await hit('b','c')
    if(tie)await hit('a','d')
    const kills=tie?[1,1]:[0,1]
    await step(239999)
    await active(true,1,kills)
    await ended(await step(240000),tie?null:false,kills,true)
  }
  console.log('PASS 60-second overtime limit, win by kills and final draw')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
