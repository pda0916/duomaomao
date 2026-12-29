// Run node tests/shield-combat.cjs. Two offline portrait clients share the game's packets.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function hooks({at}){
  const events=[]
  combatSound=key=>events.push(key)
  return {
    at,
    feedback:()=>events.splice(0).filter(k=>['hit','hurt','kill','shield'].includes(k)),
    hostX(x){
      const p=mp.isHost?playerPos:mp.remotes.a
      p.x=x
    },
    lane(){
      const host=mp.isHost
      camYaw=host?Math.PI:0
      camera.position.set(0,SHOT_Y,host?-.5:3.5)
      camera.lookAt(0,SHOT_Y,host?3:0)
      camera.updateMatrixWorld()
      for(const id of ['c','d'])Object.assign(mp.remotes[id],{x:5,z:0})
      for(const r of Object.values(mp.remotes))r.motion=null
    },
    pickup(id){
      const {x,z}=duelPos(id)
      Object.assign(duel.supplies[0],{x,z,until:0})
      duelGearTick()
    },
    auto(){
      prefs.autoFire=true
      duelAim()
      prefs.autoFire=false
      return $('crosshair').classList.contains('onTarget')
    },
    lock(){
      scopeWater(true)
      const id=duel.lockId
      scopeWater(false)
      return id
    },
    resolve(){advanceWater(.5)},
    stats:()=>[duel.hp.a,duel.hp.b,duelShieldMs('a'),duelShieldMs('b'),...duel.kills],
    blast(){
      grenadeImpact({by:'a',ghost:true,path:{land:new THREE.Vector3(0,.055,3)}})
    },
    bot(){
      mp.botStates.c={x:1,y:0,z:0,face:0}
      duelBot('c',.02)
      return duel.ai.c.tracking
    }
  }
}

async function scenario({a,b,both,send,epoch,map,pages}){
  await b('setup',{host:false,epoch,map})
  await a('setup',{host:true,epoch,map})
  await send(a,b);await send(b,a)
  await both('flat');await both('tick',1000);await both('lane')
  await send(a,b);await send(b,a)
  const check=async(...v)=>assert.deepEqual(await both('stats'),[v.concat(0,0),v.concat(0,0)])
  const resolve=async()=>{
    await both('resolve')
    await send(a,b)
  }
  await a('pickup','b');await send(a,b)
  await check(20,20,0,30000)
  // A shielded guest can fire manually, keep their shield and hurt the host.
  await pages[1].locator('#btnAction').tap({timeout:3000})
  assert((await send(b,a)).some(m=>m.type==='battleSwing'))
  await resolve()
  await check(19,20,0,30000)
  assert.deepEqual(await both('feedback'),[['hurt'],['hit']])
  // The host can return fire, and a direct grenade hit also leaves the guest unharmed.
  assert(await a('auto'))
  assert((await send(a,b)).some(m=>m.type==='battleJet'))
  await a('blast');await resolve()
  await check(19,20,0,30000)
  assert.deepEqual(await both('feedback'),[['shield'],['shield']])
  await pages[1].locator('#btnGrenade').tap({timeout:3000})
  assert((await send(b,a)).some(m=>m.type==='battleThrow'))
  assert((await send(a,b)).some(m=>m.type==='battleGrenade'))
  // At the current 20 HP center damage a direct hit ends this scenario.
  // Step one meter from the blast for 10 damage, then return to the firing lane.
  await both('hostX',-1)
  await both('tick',4000);await send(a,b)
  await both('hostX',0);await both('feedback')
  await check(9,20,0,27000)
  // Both shielded: auto fire and scoped lock still work in both directions.
  await a('pickup','a');await send(a,b)
  assert.deepEqual(await both('auto'),[true,true])
  assert((await send(b,a)).some(m=>m.type==='battleSwing'))
  assert((await send(a,b)).some(m=>m.type==='battleJet'))
  await resolve()
  await check(9,20,30000,27000)
  assert.deepEqual(await both('feedback'),[['shield','shield'],['shield','shield']])
  assert.deepEqual(await both('lock'),['b','a'])
  await both('lane')
  // The guest's shield expires first. The shielded host still does damage.
  await both('at',31000)
  assert(await a('auto'));await send(a,b);await resolve()
  await check(9,19,3000,0)
  assert.deepEqual(await both('feedback'),[['hit'],['hurt']])
  await a('pickup','b')
  assert.equal(await a('bot'),'b')
  console.log('PASS shield: portrait manual fire, grenade, mutual auto fire, lock, damage, expiry and AI')
}
run(hooks,scenario).catch(e=>{console.error(e);process.exitCode=1})
