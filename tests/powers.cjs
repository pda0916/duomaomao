// node tests/powers.cjs — two offline Edge clients. Optional SHOT_PREFIX for screenshots.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')
function hooks({at}){
  return {
    count:()=>duel.supplies.map(d=>d.places.length),
    maps:()=>Object.keys(stationMaps).map(map=>{
      applyMap(map,null)
      const msg={spawns:{}}
      duelPrepare(msg)
      const used=[...Object.values(msg.spawns),...msg.drops.map(d=>[d.x,d.z])]
      for(const d of msg.supplies)for(const [x,z] of d.places){
        if(used.some(([a,b])=>Math.hypot(a-x,b-z)<.649))throw Error('Overlapping pickups: '+map)
        used.push([x,z])
      }
      return [map,msg.supplies.length]
    }),
    stage:()=>{
      for(const [k,d] of duel.supplies.entries()){
        Object.assign(d,{x:(k%3-1)*.89,y:0,z:k<3?.8:1.95,until:0})
      }
      for(const id of ['c','d']){
        const r=mp.remotes[id]
        r.x=r.kid.group.position.x=3.5
      }
    },
    place:({k,time})=>{
      at(time)
      Object.assign(duel.supplies[k],{x:0,z:3,until:0})
      duelGearTick()
      return duel.supplies[k].until-mpHostNow()
    },
    hit:n=>duelDamage({...duel.hp},'a','b',n),
    fire:()=>duelPublish('b','a',1),
    spend:n=>{duel.throws.b=(duel.throws.b||0)+n},
    ammo:()=>{grenadeControls(true);return Number($('grenadeCount').textContent)},
    wound:n=>{duel.hp.b=n},
    remaining:k=>buffLeft('b',k),
    timers:()=>{drawBattlePowers();return Array.from($('powerStatus').children,tag=>tag.textContent)},
    at,
    state:()=>({
      hp:duel.hp.b,speed:speedBoost('b'),left:grenadeLeft('b'),immune:duelShieldMs('b'),
      hidden:concealed('b'),fire:buffLeft('b',2)>0,other:duel.hp.a
    }),
    draw:(wide=false)=>{
      const kid=mp.myId==='b'?player:mp.remotes.b.kid
      if(wide){camera.position.set(0,2.05,4.52);camera.lookAt(0,.3,1.8)}
      else{camera.position.set(0,1.1,4.75);camera.lookAt(0,.24,2.5)}
      camera.fov=wide?80:61;camera.updateProjectionMatrix();camera.updateMatrixWorld()
      kid.group.visible=true
      duel.nextRadar=0
      duelHud();drawBattlePowers();duelHeadHealth();updateBattleRadar(performance.now())
      renderer.render(scene,camera)
      return {visible:kid.group.visible,shield:duel.fx.get('b').groups[0]?.visible,
        enemies:radarLayer.querySelectorAll('[href="#radarEnemy"]').length,
        gauge:!duel.headBars.get('b')?.el.hidden,fade:!!duel.fx.get('b').translucent,
        seconds:duel.headBars.get('b')?.seconds,climb:$('btnClimb').innerText}
    },
    kill:()=>{const hp={...duel.hp};duelDamage(hp,'a','b',30);duelSendState(hp,{by:'a',victim:'b',k:1})}
  }
}
async function scenario({a,b,both,send,epoch,map,pages}){
  const prefix=process.env.SHOT_PREFIX
  const snap=async name=>{if(prefix)await pages[1].screenshot({path:prefix+'-'+name+'.png'})}
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  const count=await a('count')
  assert(count.length===6&&count.every(n=>n>=1))
  await both('flat');await both('stage');await both('tick',300)
  await send(a,b)
  await both('draw',true);await snap('items')
  async function pickup(k,time,available=true){
    await b('at',time)
    const delay=await a('place',{k,time})
    if(available)assert(delay>=20000&&delay<=30000,'supply '+k+': '+delay)
    else assert(delay<0)
    await send(a,b)
    const [host,guest]=await both('state')
    assert.deepEqual(host,guest)
    return host
  }
  async function checkTimer(k,time,left){
    await both('at',time)
    assert.deepEqual(await both('remaining',k),[left,left])
  }
  assert.equal((await pickup(0,1000)).immune,10000)
  for(const v of await both('draw'))assert(v.shield&&v.visible&&v.seconds===10&&v.climb==='爬',JSON.stringify(v))
  await snap('shield')
  assert(!(await a('hit',10)))
  assert.equal((await pickup(1,1100)).speed,1.5)
  await checkTimer(1,1100,20000)
  assert.deepEqual(await b('timers'),['閃電鞋 20 秒'])
  await pickup(2,1200,false)
  assert.equal((await a('state')).fire,false)
  await both('draw');await snap('double')
  await both('at',10999)
  assert(!(await a('hit',1)))
  await both('at',11000)
  assert(await a('hit',1))
  assert.equal((await a('state')).speed,1.5)
  assert((await pickup(2,11500)).fire)
  await checkTimer(2,11500,15000)
  assert.deepEqual(await b('timers'),['閃電鞋 10 秒','狂暴火焰 15 秒'])
  await a('fire');await send(a,b)
  assert.equal((await b('state')).other,18)
  await pickup(3,12000,false) // Both timed slots are occupied.
  await checkTimer(1,21099,1)
  await checkTimer(1,21100,0)
  assert.equal((await a('state')).speed,1)
  assert((await pickup(3,21100)).hidden)
  await checkTimer(3,21100,10000)
  assert.deepEqual(await b('timers'),['狂暴火焰 6 秒','隱形藥水 10 秒'])
  const [foe,self]=await both('draw')
  assert(!foe.visible&&!foe.gauge&&self.visible&&self.fade)
  await snap('cloak')
  await checkTimer(2,26499,1)
  await checkTimer(2,26500,0)
  await checkTimer(3,31099,1)
  await checkTimer(3,31100,0)
  assert.deepEqual(await b('timers'),[])
  console.log('PASS host/guest and HUD: speed 20s, double damage 15s, cloak 10s, exact expiry and two-slot limit')
  const revealed=await a('draw')
  assert(revealed.visible&&!(await b('draw')).fade)
  assert.equal(revealed.enemies,foe.enemies+1)
  await both('at',31500);await a('fire');await send(a,b)
  assert.equal((await b('state')).other,17)
  await pickup(4,32000,false);await pickup(5,32100,false)
  await both('wound',8)
  assert.equal((await pickup(4,32200)).hp,18)
  for(const spent of [3,2,1]){
    await both('spend',spent)
    assert.equal(await b('ammo'),3-spent)
    assert.equal((await pickup(5,32600-spent*100)).left,3)
    assert.equal(await b('ammo'),3)
  }
  await pickup(5,32600,false)
  console.log('PASS grenades refill from 0, 1, 2 to 3 on both clients, no pickup when full')
  await pickup(1,33500)
  await a('kill');await send(a,b)
  for(const v of await both('state'))assert(v.hp===0&&v.speed===1)
  const maps=await a('maps')
  assert(maps.length&&maps.every(([,size])=>size===6),JSON.stringify(maps))
  console.log('All six drops on',maps.map(([name])=>name).join(', '))
  console.log('PASS six powers, cooldowns, ally/enemy views, shield expiry, stacking cap, ammo, death and climb')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
