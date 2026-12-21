// Offline mobile clients. Run node tests/grenade-shake.cjs with Edge and playwright-core.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')

function controls({at}){
  let impact
  return {
    throwFromGuest(){
      at(6000)
      hostGrenade('b',{n:1,at:duel.at,face:Math.PI,range:2})
    },
    ready(){
      const p=duel.bombs[0].path
      impact=6000+p.fly+p.drop+GRENADE_FUSE
    },
    solo(){
      goMenu()
      $('soloSize').value='1'
      startSoloBattle(true)
      MESH_COLLIDERS.length=0;SURFACES.length=0
      playerPos.set(0,0,0)
      return mp.soloBattle
    },
    local({range,count=1}){
      clearGrenades()
      at(20000)
      for(let i=0;i<count;i++){
        addGrenade({by:mp.myId,n:(duel.bombSeen[mp.myId]||0)+1,at:duel.at,time:mpHostNow(),
          origin:[0,0,0],face:0,range})
      }
      const p=duel.bombs[0].path
      impact=20000+p.fly+p.drop+GRENADE_FUSE
    },
    frame(ms){
      at(impact+ms)
      advanceGrenades()
      const view=battleView()
      return {steady:view===camera,kick:duel.blastKick,hp:duel.hp[mp.myId]}
    },
    checkAim(){
      const snapshot=()=>[camYaw,eyeTilt,...camera.quaternion.toArray(),waterSight(true),waterSight('grenade')]
      const before=snapshot(),view=battleView()
      duelHeadHealth(view);renderer.render(scene,view)
      const after=snapshot()
      duel.gear[mp.myId]=7
      duelPress()
      const d=duel.jets.at(-1).dir
      at(impact+300)
      advanceGrenades()
      duelPress()
      return {before,after,delta:view.quaternion.angleTo(camera.quaternion),
        shots:duel.jets.length,difference:d.distanceTo(duel.jets.at(-1).dir)}
    }
  }
}

async function scenario({a,b,both,send,pages,epoch,map}){
  await pages[0].setViewportSize({width:320,height:544})
  await pages[1].setViewportSize({width:390,height:668})
  for(const p of pages)await p.emulateMedia({reducedMotion:'no-preference'})
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  await both('flat')
  await both('tick',6000)
  await a('throwFromGuest')
  await send(a,b)
  await both('ready')
  for(const s of await both('frame',-10))assert(s.steady)
  const [near,far]=await both('frame',100)
  assert(!near.steady&&!far.steady&&near.kick>far.kick&&far.kick>0)
  assert.deepEqual([near.hp,far.hp],[15,20])
  for(const s of await both('checkAim')){
    assert.deepEqual(s.before,s.after)
    assert(s.delta>.02&&s.delta<.06)
    assert.equal(s.shots,2)
    assert(s.difference<1e-6)
  }
  for(const s of await both('frame',350))assert(s.steady)
  console.log('PASS multiplayer blast, stable aim and follow-up shot, damage, return to neutral')
  assert(await a('solo'))
  async function sample(range,count=1,time=100){
    await a('local',{range,count})
    return a('frame',time)
  }
  const one=await sample(1)
  assert(!one.steady)
  assert.deepEqual(await sample(1,3),one)
  const light=await sample(3)
  assert(!light.steady&&light.kick<one.kick)
  assert((await sample(4)).steady)
  assert((await sample(1,1,400)).steady)
  await pages[0].emulateMedia({reducedMotion:'reduce'})
  assert((await sample(1)).steady)
  console.log('PASS solo, overlap cap, distance limit, delayed explosion and reduced motion')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
