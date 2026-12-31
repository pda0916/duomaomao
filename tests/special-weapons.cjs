// Two touch clients using the real gun models, host shots and compact battle packets.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')
function hooks({at}){
  const packets=[]
  function stage(){
    at(1000)
    MESH_COLLIDERS.length=0
    SURFACES.length=0
    prefs.autoFire=false
    for(const d of [...duel.drops,...duel.supplies])d.until=duel.at+DUEL_MS
    if(mp.isHost)mpBroadcast=m=>{
      if(!['battleJet','battleState','battlePower'].includes(m.type))return
      const data=mpEncodePlay(mpEnvelope(m))
      packets.push(typeof data==='string'?data:[...data])
    }
  }
  function layout(points){
    for(const [id,[x,z]] of Object.entries({a:[0,0],b:[0,2],c:[3,-1],d:[-3,-1],...points})){
      const p=duelPos(id)
      Object.assign(p,{x,z,y:0,hasState:true})
      const kid=id===mp.myId?player:mp.remotes[id].kid
      kid.group.position.set(x,0,z)
    }
    for(const j of duel.jets)removeJet(j)
    duel.jets.length=0
    MESH_COLLIDERS.length=0
  }
  return {
    enable(){
      const start=mpHostStart
      mpHostStart=()=>{for(const p of mp.players)p.weaponKit=1;start()}
      mp.deltaPeers=new Set(['a','b','c','d'])
    },
    stage,layout,
    maps(){
      return Object.keys(stationMaps).map(map=>{
        applyMap(map,null)
        const m={spawns:{}}
        duelPrepare(m)
        const occupied=Object.values(m.spawns)
        for(const d of m.drops){
          if(!Number.isFinite(d.y)||occupied.some(([x,z])=>Math.hypot(x-d.x,z-d.z)<.649))throw Error('Bad spot '+map+' '+d.k)
          occupied.push([d.x,d.z])
        }
        return [map,m.drops.slice(9).map(d=>d.k),m.supplies.length]
      })
    },
    guide(){
      const box=document.createElement('div')
      showBattleRules(box)
      return [box.querySelectorAll('.gunGuide li svg').length,duel.buffSlots,duel.drops.length,
        Array.from({length:15},(_,i)=>hideKindForPick(i))]
    },
    collect:()=>packets.splice(0),
    accept(list){
      for(const bytes of list){
        const env=typeof bytes==='string'?mpUnpackPlay(JSON.parse(bytes)):mpDecodeFrame(Uint8Array.from(bytes))
        if(!env?.msg)throw Error('rejected frame '+bytes[1])
        mpDispatch(env.msg,env.from)
      }
    },
    check:()=>({hp:duel.hp,kills:duel.kills,playerKills:duel.playerKills,gear:duel.gear,
      statuses:duel.buffs,rev:duel.rev,powerRev:duel.powerRev}),
    health(hp){
      duelSendState({...duel.hp,...hp})
    },
    fire({k,time,face=0}){
      at(time)
      duel.gear.a=k
      duelSendState({...duel.hp})
      duelStrike('a',{at:duel.at,seq:(duel.seen.a||0)+1,face,pitch:0})
      return duel.jets.length
    },
    animate(n){
      for(let i=0;i<n;i++)advanceWater(.01)
      weaponFxTick(.016)
      return duel.jets.map(j=>j.bounces)
    },
    flySecond(){
      for(let i=0;i<60;i++)advanceWater(1/60)
      return duel.jets.length
    },
    effect(ms){
      at(ms)
      return [speedBoost('b'),weaponBound('b'),duel.buffs.b?.[6]>mpHostNow(),!!duel.push]
    },
    healAim(){
      duel.gear[mp.myId]=GUN.HEAL
      camera.position.set(0,SHOT_Y,-.5)
      camera.lookAt(0,SHOT_Y,3);camera.updateMatrixWorld()
      return [waterSight(false),duel.healingAim]
    },
    wall(w){MESH_COLLIDERS.push(w)},
    shield(){duel.buffs.b=[duel.at+60000,0,0,0,0,0,0];duel.powerRev++;sendPowers()},
    move(){
      const z=playerPos.z
      updatePlayer(.05)
      return playerPos.z-z
    }
  }
}
async function scenario({a,b,both,send,epoch,map}){
  await b('setup',{host:false,epoch,map})
  await a('enable')
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  await both('stage')
  const expected=[10,7,19,[1,2,3,4,5,6,7,1,2,3,4,5,6,7,1]]
  for(const s of await both('guide'))assert.deepEqual(s,expected)
  const relay=async()=>{
    const list=await a('collect')
    await b('accept',list)
    const [h,g]=await both('check')
    assert.deepEqual(g,h)
    return h
  }
  let time=1000
  const shoot=async(k,elapsed=1500,n=100)=>{
    time+=elapsed
    const count=await a('fire',{k,time})
    assert.equal(count,k===11?5:1,'projectile count '+k)
    await relay()
    await both('animate',n)
    return relay()
  }
  const layout=points=>both('layout',points)
  const heal=async extra=>{await a('health',{b:20,c:20,d:20,...extra});await relay()}
  await layout()
  assert.equal((await shoot(8)).hp.b,19)
  await shoot(8,380)
  assert.equal((await b('effect',time+1999))[0],.48)
  assert.equal((await b('effect',time+2000))[0],1)
  await layout({d:[1,2],c:[-1,2]})
  let s=await shoot(9,2100)
  assert.deepEqual(s.hp,{a:20,b:16,c:20,d:19})
  await both('wall',{minX:.4,maxX:.45,minY:0,maxY:2,minZ:1,maxZ:3})
  assert.equal((await shoot(9)).hp.d,19)
  await layout()
  await shoot(10)
  assert((await b('effect',time+1499))[1])
  assert(!(await b('effect',time+1500))[1])
  await shoot(10,1600)
  assert(!(await b('effect',time+1))[1],'bubble immunity')
  await layout({b:[0,1]})
  await heal()
  assert.equal((await shoot(11)).hp.b,15)
  assert.equal((await shoot(12)).hp.b,9)
  await layout({b:[2,1],d:[-2,1]})
  for(const z of [2,-2])await both('wall',{minX:-3,maxX:3,minY:0,maxY:2,minZ:z-.05,maxZ:z+.05})
  await shoot(13,1500,32)
  assert.deepEqual(await a('animate',1),[2])
  await both('animate',95)
  assert.deepEqual(await a('animate',1),[])
  await layout({b:[0,-1]})
  await both('wall',{minX:-3,maxX:3,minY:0,maxY:2,minZ:1.95,maxZ:2.05})
  assert.equal((await shoot(13)).hp.b,7,'bounce can hit a target behind the shooter')
  // A diagonal shot crosses z=0 at x=1.5 after its first bounce.
  // The second bounce is at (2.25,-1), the final wall at (3.75,1).
  const bank=async (points,cover)=>{
    await layout(points)
    for(const z of [1,-1])await both('wall',{minX:-5,maxX:5,minY:0,maxY:2,minZ:Math.min(z,1.05*z),maxZ:Math.max(z,1.05*z)})
    if(cover)await both('wall',cover)
    time+=1000
    assert.equal(await a('fire',{k:13,time,face:Math.atan2(.6,.8)}),1)
    await relay()
    assert.deepEqual(await both('flySecond'),[0,0])
    return (await relay()).hp
  }
  await heal()
  assert.deepEqual(await bank({b:[1.8,0],c:[1.125,.5],d:[2.1,-.8]}),{a:20,b:18,c:20,d:20},
    'first rebound clips the enemy with the ball edge, passing a teammate and stopping at the first hit')
  assert.equal((await bank({b:[3.93,.9]})).b,16,'second rebound hits the exposed part of an enemy at the final wall')
  assert.equal((await bank({b:[1.92,0]})).b,16,'clear miss outside the ball')
  assert.equal((await bank({b:[2.25,-1.12]})).b,16,'no damage on the other side of the wall')
  assert.equal((await bank({b:[1.8,0]},{minX:1.6,maxX:1.65,minZ:-.06,maxZ:.15,minY:0,maxY:2})).b,16,
    'no edge hit through cover beside the reflected path')
  assert.equal((await bank({b:[4.5,0]})).b,16,'no third rebound')
  assert.equal((await bank({b:[.675,.5]})).b,16,'unreflected shot keeps its original hit radius')
  await heal({b:9})
  await layout({d:[1,2],c:[-.6,2]})
  s=await shoot(14)
  assert.equal(s.hp.b,4)
  assert(s.hp.d<20&&s.hp.c===20&&s.hp.a===20)
  await layout()
  await heal()
  await both('wall',{minX:-2,maxX:2,minY:0,maxY:2,minZ:1,maxZ:1.1})
  assert.equal((await shoot(14)).hp.b,20,'blast through cover')
  await layout()
  await shoot(15)
  assert((await b('effect',time+3999))[2])
  assert(!(await b('effect',time+4000))[2])
  await layout({c:[0,1]})
  await heal({c:17})
  assert.deepEqual(await a('healAim'),[true,true])
  assert.equal((await shoot(16,4400)).hp.c,19)
  assert.equal((await shoot(16)).hp.c,20)
  assert.deepEqual(await a('healAim'),[true,false])
  assert.equal((await shoot(16)).hp.b,19)
  await shoot(17)
  assert((await b('effect',time))[3])
  assert(await b('move')>.1)
  await layout({d:[1,2]})
  await heal({b:1,d:1})
  s=await shoot(14)
  assert.equal(s.hp.b,0);assert.equal(s.hp.d,0)
  assert.equal(s.playerKills.a,2)
  await heal()
  await layout()
  time+=14000 // test the pickup shield after the respawn shield has expired
  await a('shield');await relay()
  assert.equal((await shoot(10)).hp.b,20)
  assert(!(await b('effect',time))[1])
  assert.equal((await bank({b:[1.5,0]})).b,20,'shield blocks a rebounding shot')
  console.log('PASS angled ricochet, second bounce, cover, shield and one hit per shot at 60 Hz')
  console.log('PASS 10 guns, impacts, healing aim, cooldowns, shield, cover, double KO and two-client sync')
  const all=await a('maps')
  assert.equal(all.length,20)
  for(const [map,guns,n] of all){
    assert.deepEqual(guns,[8,9,10,11,12,13,14,15,16,17],map)
    assert.equal(n,6,map)
  }
  console.log('PASS all 20 maps with ten unique new guns and six supplies each')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
