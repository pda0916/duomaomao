// Run node tests/aim-assist.cjs. Use the same two offline game clients as grenade.cjs.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at}){
  return {
    scale:()=>2/(innerHeight*camera.projectionMatrix.elements[5]),
    aim({dist=6,offset=0,assist=true,wall=false,shield=false,dead=false,auto=false}){
      at(1000)
      prefs.assist=assist
      prefs.autoFire=auto
      // Keep the sight level with the targets instead of aiming at their feet.
      camera.position.y=SHOT_Y
      camera.lookAt(0,SHOT_Y,0)
      camera.updateMatrixWorld()
      // Human b at (0,0,3), teammate d directly under the reticle, ghost a offset to the right.
      for(const [id,x,z] of [['a',offset,3-dist],['c',5,3],['d',0,2]]){
        Object.assign(mp.remotes[id],{x,y:0,z,hasState:true,motion:null})
      }
      duel.revive.a=shield?duel.at+500:0
      duel.hp.a=dead?0:20
      MESH_COLLIDERS.length=0
      if(wall)MESH_COLLIDERS.push({minX:-1,maxX:1,minZ:1,maxZ:1.2,minY:0,maxY:2})
      duelAim()
      return {red:$('crosshair').classList.contains('onTarget'),shot:waterSight(true).face,
        grenade:waterSight('grenade').face}
    },
    drag({near,assist}){
      followView(.016)
      prefs.assist=assist
      duel.nearSight=near
      const yaw=camYaw
      waterLook(4,0,{pointerType:'touch',timeStamp:1234})
      return Math.abs(camYaw-yaw)
    }
  }
}

async function scenario({a,b,both,send,epoch,map}){
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  await both('flat')
  await b('tick',1000)
  await b('drain')
  const aim=opts=>b('aim',opts)
  // Use the actual portrait projection, with the camera 0.5m behind the player.
  const scale=await b('scale'),radius=.18*80/70
  for(const dist of [2,6,11.8]){
    const unit=scale*(dist+.5)
    const offset=radius+Math.min(.22,10.5*unit)
    const v=await aim({dist,offset})
    assert(v.red,'Expected assist at '+dist+'m')
    assert(Math.abs(v.shot-Math.atan2(offset,-dist))<1e-6)
    assert(Math.abs(Math.sin(v.grenade))<1e-6,'Grenade should still fly straight')
    assert(!(await aim({dist,offset,assist:false})).red)
    assert(!(await aim({dist,offset:radius+Math.min(.26,13*unit)})).red)
  }
  assert((await aim({assist:false})).red)
  for(const opts of [{wall:true},{shield:true},{dead:true},{dist:12.1},{dist:-1}]){
    assert(!(await aim({...opts,auto:true})).red,JSON.stringify(opts))
  }
  assert(!(await b('drain')).some(m=>m.type==='battleSwing'))
  const v=await aim({offset:.275,auto:true})
  const shots=(await b('drain')).filter(m=>m.type==='battleSwing')
  assert(v.red&&shots.length===1&&Math.abs(shots[0].face-v.shot)<1e-6)
  const base=await b('drag',{near:false,assist:true})
  assert(Math.abs((await b('drag',{near:true,assist:true}))/base-.92)<1e-6)
  assert(Math.abs((await b('drag',{near:true,assist:false}))/base-1)<1e-6)
  console.log('PASS near/mid/far aim, fire direction, manual aim, grenade, team, walls, shield, death, range and drag')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
