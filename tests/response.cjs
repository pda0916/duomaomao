// Two Edge pages, deterministic clock and explicit packet delivery, no public rooms.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at,advance}){
  return {
    at,advance,
    drop:k=>Object.assign(duel.drops[0],{x:0,y:0,z:3,k,until:0}),
    gear:()=>[playerHand.weaponId,+$('btnAction').dataset.water,duel.gear.b,duel.models[0].visible],
    walk:id=>mpHostHandle({type:'state',x:0,y:0,z:3,face:0,tick:Date.now()},id),
    pickup:()=>mpHostHandle({type:'battlePickup',index:0,at:duel.at},'c'),
    self:()=>[duel.gear[mp.myId],$('btnClimb').textContent,$('btnClimb').classList.contains('pickupReady')],
    walkHere:()=>playerPos.set(0,0,3),
    seek:()=>{
      MESH_COLLIDERS.length=0;SURFACES.length=0;colliders.length=0
      G.phase=mp.phase='seekPhase'
      performance.now=()=>Date.now()
      for(const [id,x] of Object.entries({a:.4,b:0,c:5,d:-5})){
        if(id===mp.myId)playerPos.set(x,0,0)
        else{
          const r=mp.remotes[id]
          Object.assign(r,{x,y:0,z:0,hasState:true})
          r.kid.group.position.set(x,0,0)
          mp.lastStates[id]={x,y:0,z:0}
        }
      }
      return G.mpRole
    },
    slap:()=>{$('btnAction').dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerType:'touch'}))},
    hit:()=>[!!mp.foundIds.a,(mp.myId==='a'?player:mp.remotes.a.kid).flattenT||0]
  }
}
async function scenario({a,b,both,send,epoch,map,pages}){
  async function start(hide){
    await b('setup',{host:false,epoch,map,hide})
    await a('setup',{host:true,epoch,map,hide})
    assert((await send(a,b)).some(m=>m.type==='start'&&!!m.battle===!hide))
    await send(b,a)
    await both('drain')
  }
  await start(false)
  await both('flat')
  await both('drop',2)
  await b('tick',-500)
  await pages[1].keyboard.press('r')
  assert(!(await b('drain')).some(m=>m.type==='battlePickup'))
  await a('at',1000)
  await a('pickup')
  assert((await a('gear'))[3])
  await a('walk','b')
  await a('tick',1000)
  await b('tick',1000)
  assert.deepEqual(await b('self'),[1,'撿起',true])
  assert.deepEqual(await b('gear'),[1,1,1,true],'Walking over a drop must not preview it')
  assert.equal((await a('gear'))[2],1,'Movement alone must not change guns on the host')
  assert(!(await b('drain')).some(m=>m.type==='battlePickup'))
  await pages[1].locator('#btnClimb').tap({timeout:3000})
  await b('tick',1005)
  assert.deepEqual(await b('gear'),[2,2,1,false],'Preview before receiving the host result')
  await b('tick',1020)
  await a('at',1080)
  const packets=await send(b,a)
  assert.equal(packets.filter(m=>m.type==='battlePickup').length,1)
  assert.equal(packets.filter(m=>m.type==='state').length,1)
  assert.equal((await a('gear'))[2],2,'Host should pick up on receipt, before the next tick')
  await b('at',1160);await send(a,b);await b('tick',1160)
  assert.deepEqual(await b('gear'),[2,2,2,false])

  // A rival reaches the same gun first. The preview rolls back on confirmation.
  await both('drop',3)
  await b('tick',1200)
  assert.deepEqual(await b('gear'),[2,2,2,true])
  await pages[1].keyboard.press('r')
  await b('tick',1210)
  assert.deepEqual(await b('gear'),[3,3,2,false])
  await a('at',1200);await a('walk','c');await a('pickup');await send(a,b);await b('tick',1280)
  assert.deepEqual(await b('gear'),[2,2,2,false])
  await b('drop',4);await b('tick',1500)
  await pages[1].keyboard.press('r');await b('tick',1500)
  assert.deepEqual(await b('gear'),[4,4,2,false])
  for(const t of [2301,2321]){
    await b('tick',t)
    assert.deepEqual(await b('gear'),[2,2,2,true],'No confirmation should restore the gun and drop')
  }
  await a('drop',4);await a('walkHere');await a('tick',2500)
  assert.deepEqual(await a('self'),[1,'撿起',true])
  await pages[0].keyboard.press('r');await a('tick',2520)
  assert.deepEqual(await a('self'),[4,'撿起',false])
  console.log('PASS manual touch and R pickup only, host, guest, rival and timeout rollback')

  await Promise.all(pages.map(p=>p.reload()))
  await start(true)
  assert.deepEqual(await both('seek'),['hider','seeker'])
  await b('slap')
  const input=await b('drain')
  assert.deepEqual(input.map(m=>m.type),['swing','foundClaim'])
  assert.equal(input[1].targetId,'a')
  await a('advance',80)
  await a('receive',input)
  const result=await a('drain')
  assert(result.some(m=>m.type==='found'&&m.by==='b'&&m.id==='a'))
  await b('advance',160)
  assert.deepEqual(await b('hit'),[false,0],'Do not flatten without confirmation')
  await b('receive',result)
  assert.deepEqual(await b('hit'),[true,3],'Late result should take effect immediately on the seeker')
  await a('advance',149)
  assert.deepEqual(await a('hit'),[true,0])
  await a('advance',2)
  assert.deepEqual(await a('hit'),[true,3],'Early result waits only for the arm to come down')
  console.log('PASS slap claim on press, seeker sees flattening at 160ms simulated RTT, hider at local impact')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
