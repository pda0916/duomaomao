// Run with node tests/knockout.cjs. Use the game's encoded battle state in two offline clients.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')

function controls({at,advance}){
  return {
    clock:at,
    shoot:n=>{for(let i=0;i<n;i++)duelPublish('a','b',1)},
    blast:()=>{
      Object.assign(duel.hp,{a:1,c:1})
      grenadeImpact({by:'b',ghost:false,path:{land:new THREE.Vector3(0,.055,0)}})
    },
    frame:ms=>{
      advance(ms);updateTweens(ms/1000)
      mpUpdateRemotes(.016);updateCamera(.016)
      return syncSpecBar()?.id||null
    },
    check:id=>{
      const kid=id===mp.myId?player:mp.remotes[id].kid
      return [duel.hp[id],kid.group.visible,kid.body.scale.y,kid.flattenT||0,hideShots.pops.size]
    },
    respawn:ms=>{at(ms);duelRespawns()},
    botSync:()=>mpApplyBotStates({c:{x:1,y:0,z:0}})
  }
}

async function scenario({a,b,both,epoch,send}){
  const config={map:'home',epoch}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  await both('flat');await both('clock',500)
  async function check(id,hp,pops){
    const expected=[hp,hp>0,1,0,pops]
    assert.deepEqual(await both('check',id),[expected,expected],id+' on host and guest')
  }

  await a('shoot',19);await send(a,b)
  await check('b',1,0)
  await a('shoot',1)
  const hit=await send(a,b)
  await b('receive',hit)
  await check('b',0,1)
  assert.deepEqual(await both('frame',120),[null,'b'],'Hold the view on the burst')
  assert.deepEqual(await both('frame',310),[null,'d'],'Follow the surviving teammate')
  await both('frame',300)
  await check('b',0,0)
  await a('respawn',10499);await send(a,b)
  await check('b',0,0)
  await a('respawn',10500);await send(a,b);await b('clock',10500)
  await check('b',20,0)
  assert.equal((await b('shield')).ms,3000)
  await b('receive',hit)
  await check('b',20,0)

  await both('clock',15000);await both('position')
  await a('blast');await send(a,b)
  await check('a',0,2);await check('c',0,2)
  await both('botSync');await check('c',0,2)
  await both('frame',700)
  await check('a',0,0);await check('c',0,0)
  for(const s of await both('status'))assert.deepEqual(s.kills,[1,2])
  await a('respawn',25000);await send(a,b)
  await check('a',20,0);await check('c',20,0)
  console.log('PASS water and grenade knockouts, duplicate packets, spectating, bot sync, scoring and respawn')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
