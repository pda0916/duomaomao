// Run node tests/state-traffic.cjs. Two offline pages send real binary frames.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls({at}){
  const packets=[]
  const support=on=>{mp.deltaPeers=new Set(on?['a','b','c','d']:[])}
  return {
    support,
    begin(){
      at(1000)
      testNet.position()
      MESH_COLLIDERS.length=0;SURFACES.length=0
      for(const d of [...duel.supplies,...duel.drops])d.x=100
      if(mp.isHost)mpBroadcast=m=>{
        if(!['battleState','battlePower'].includes(m.type))return
        const bytes=mpEncodePlay(mpEnvelope(m))
        packets.push(typeof bytes==='string'?bytes:[...bytes])
      }
    },
    collect:()=>packets.splice(0),
    accept(list){
      let accepted=0
      for(const bytes of list){
        const env=typeof bytes==='string'?mpUnpackPlay(JSON.parse(bytes)):mpDecodeFrame(Uint8Array.from(bytes))
        if(env?.msg){mpDispatch(env.msg,env.from);accepted++}
      }
      return accepted
    },
    state:()=>({hp:duel.hp,rev:duel.rev,gear:duel.gear,revive:duel.revive,kills:duel.kills,
      playerKills:duel.playerKills,buffs:duel.buffs,ammo:duel.throws.b||0,power:duel.powerRev,
      drops:duel.drops.map(d=>d.until||0),supplies:duel.supplies.map(d=>[d.until||0,d.slot,d.by]),overtime:duel.overtime}),
    hit(n=1){
      const hp={...duel.hp}
      if(!duelDamage(hp,'a','b',n))throw Error('hit unexpectedly blocked')
      duelSendState(hp,{by:'a',victim:'b',k:1,impact:true})
    },
    item(k){
      const d=k<0?duel.drops.find(d=>d.k!==1):duel.supplies[k]
      Object.assign(d,{x:0,y:0,z:3})
      duelGearTick()
      d.x=100
      if(!d.until)throw Error('pickup not registered')
    },
    spend(){duel.throws.b=2},
    respawn(){at(12000);duelRespawns()},
    tick(){duelTick(.5)},
    overtime(){at(DUEL_MS+1);duel.kills=[1,1];duelScore()}
  }
}
async function scenario({a,b,both,send,epoch,map}){
  await b('setup',{host:false,epoch,map})
  await a('support',true)
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  await both('begin')
  const same=async(removed=false)=>{
    const [host,guest]=await both('state')
    // Death clears buffs locally. The authoritative power revision follows on the next sync.
    if(removed){assert.deepEqual(guest.buffs,{});assert.equal(guest.power+1,host.power);delete host.power;delete guest.power}
    assert.deepEqual(guest,host)
  }
  const relay=async(expected,removed=false)=>{
    const list=await a('collect')
    assert.deepEqual(list.map(p=>typeof p==='string'?'json':p[1]>>4),expected)
    assert.equal(await b('accept',list),list.length)
    await same(removed)
    return list
  }
  await a('tick');await relay([5])
  for(let i=0;i<3;i++)await a('tick')
  assert.deepEqual(await a('collect'),[])
  await a('tick');await relay([5])
  await a('hit')
  const [hit]=await relay([12])
  assert.equal(hit.length,26)
  assert.equal(await b('accept',[hit]),0)
  await a('hit');await a('hit')
  const [lost,next]=await a('collect')
  assert.equal(await b('accept',[next,next.slice(0,-1)]),0)
  await a('tick');await relay([5])
  assert.equal(await b('accept',[lost,next]),0)
  console.log('PASS 26-byte hit, quiet cadence, gap, duplicate, out-of-order and complete repair')
  await a('item',-1);await relay([12])
  await a('item',4);await relay([13,12])
  await both('spend')
  await a('item',5);await relay([13])
  await a('item',1);await relay([13])
  await a('item',2);await a('collect')
  await a('tick');await relay(['json',5])
  await a('hit',20);await relay([12],true)
  await a('tick');await relay(['json',5])
  await a('respawn');await relay([12])
  await a('tick');await relay(['json',5])
  console.log('PASS weapon, healing, grenade refill, buffs, missed pickup, death and respawn')
  await a('support',false)
  await a('tick');await relay([5])
  await a('tick');await relay([5])
  await a('support',true)
  await a('overtime');await relay([5])
  console.log('PASS mixed-version fallback and overtime checkpoint')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
