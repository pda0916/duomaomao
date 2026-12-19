// Two Edge pages, deterministic clock and explicit packet delivery, no public rooms.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at,advance}){
  return {
    at,advance,
    drop:k=>Object.assign(duel.drops[0],{x:0,y:0,z:3,k,until:0}),
    nearby:x=>{duel.drops[0].x=x;return duelNearbyDrop('b',mpHostNow())},
    gear:()=>[playerHand.weaponId,+$('btnAction').dataset.water,duel.gear.b,duel.models[0].visible],
    rival:()=>mpHostHandle({type:'state',x:0,y:0,z:3,face:0,tick:Date.now()},'c'),
    checkPick:()=>{
      updatePrompt();hideSight()
      const hand=mp.isHost?mp.remotes.b.kid.hand:playerHand
      const gun=ensureHideGun(hand)
      return [hand.hideKind,hand.children.filter(c=>c===gun).length,hideShots.seq,hideShots.jets.size,
        $('btnAction').style.display==='none'?'hidden':$('btnAction').dataset.hideGun]
    },
    phase:()=>{
      mp.phaseEndsAt=Date.now()-1
      mpCatchUpTimer()
    },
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
          mp.lastStates[id]={x,y:0,z:id==='b' ? .32 : 0} // last reported position before strafing
        }
      }
      camera.position.set(0,SHOT_Y,0);camera.lookAt(.4,SHOT_Y,0)
      return G.mpRole
    },
    spray:()=>{$('btnAction').dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerType:'touch'}))},
    hit:()=>{
      const kid=mp.myId==='a'?player:mp.remotes.a.kid
      return [!!mp.foundIds.a,kid.group.visible,kid.flattenT||0,kid.body.scale.y,hideShots.pops.size]
    },
    replay:()=>mpOnFound('a','Runner','b'),
    finishPop:()=>{updateTweens(.7);mpUpdateRemotes(.01);updateCamera(.01)}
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
  await b('tick',1000)
  assert.deepEqual(await b('gear'),[2,2,1,false],'Preview before receiving the host result')
  await b('tick',1020)
  await a('at',1080)
  const packets=await send(b,a)
  assert.equal(packets.filter(m=>m.type==='state').length,1)
  assert.equal((await a('gear'))[2],2,'Host should pick up on receipt, before the next tick')
  await b('at',1160);await send(a,b);await b('tick',1160)
  assert.deepEqual(await b('gear'),[2,2,2,false])

  // A rival reaches the same gun first. The preview rolls back on confirmation.
  await both('drop',3)
  await b('tick',1200)
  assert.deepEqual(await b('gear'),[3,3,2,false])
  await a('at',1200);await a('rival');await send(a,b);await b('tick',1280)
  assert.deepEqual(await b('gear'),[2,2,2,false])
  await b('drop',4);await b('tick',1500)
  assert.deepEqual(await b('gear'),[4,4,2,false])
  for(const t of [2301,2321]){
    await b('tick',t)
    assert.deepEqual(await b('gear'),[2,2,2,true],'No confirmation should restore the gun and drop')
  }
  await b('drop',2)
  await b('tick',2400)
  assert.deepEqual(await b('gear'),[2,2,2,true],'Matching gun stays on the floor')
  await b('drop',3)
  assert.equal(await b('nearby',.63),-1)
  assert.equal(await b('nearby',.61),0)
  console.log('PASS pickup first tick, one motion, immediate host confirmation, rival and timeout rollback')

  await Promise.all(pages.map(p=>p.reload()))
  await start(true)
  assert.deepEqual(await both('checkPick'),[[1,1,0,0,'hidden'],[1,1,0,0,'pick']])
  await a('spray')
  assert.deepEqual(await a('drain'),[],'Hiders cannot pick a gun')
  for(let i=1;i<=8;i++){
    await b('spray')
    assert.deepEqual(await b('checkPick'),[i%7+1,1,0,0,'pick'])
  }
  const picks=await b('drain')
  assert.equal(picks.length,8)
  assert(picks.every((m,i)=>m.type==='swing'&&m.pick===i+1&&!m.jet))
  await a('receive',[picks[7],picks[1],picks[7]])
  assert.deepEqual(await a('checkPick'),[2,1,0,0,'hidden'])
  const confirm=await send(a,b)
  assert.equal(confirm.filter(m=>m.pick).length,1)
  await a('phase')
  await send(a,b)
  await a('receive',[{...picks[7],pick:9}])
  assert.deepEqual(await both('checkPick'),[[2,1,0,0,'hidden'],[2,1,0,0,'fire']])
  console.log('PASS all seven choices, wrap, independent pick counter, no prep shots or late changes')
  assert.deepEqual(await both('seek'),['hider','seeker'])
  await b('spray')
  const input=await b('drain')
  assert.deepEqual(input.map(m=>m.type),['state','swing'])
  assert.equal(input[0].z,0)
  assert(input[1].jet.dx>.999)
  await a('advance',80)
  await a('receive',input)
  const result=await a('drain')
  assert(result.some(m=>m.type==='found'&&m.by==='b'&&m.id==='a'))
  await b('advance',160)
  assert.deepEqual(await b('hit'),[false,true,0,1,0],'Wait for confirmation before the water burst')
  await b('receive',result)
  const burst=[true,false,0,1,1]
  assert.deepEqual(await both('hit'),[burst,burst],'Both views show a single burst and hide the unsquashed character')
  await both('replay')
  assert.deepEqual(await both('hit'),[burst,burst],'Retries must not double the burst')
  await both('finishPop')
  const gone=[true,false,0,1,0]
  assert.deepEqual(await both('hit'),[gone,gone],'A camera or motion update must not restore a hit character')
  console.log('PASS water burst, duplicate suppression and cleanup at 160ms simulated RTT')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
