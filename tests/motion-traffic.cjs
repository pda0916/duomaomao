// Offline, portrait mobile clients. Run node tests/motion-traffic.cjs.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function hooks({at,advance}){
  const start=mpHostStart,send=mpSend
  mpHostStart=()=>{
    mp.players.find(p=>p.id==='c').bot=true
    start()
  }
  let urgent=0
  mpSend=(m,priority)=>{
    if(m.type==='state'&&priority)urgent++
    return send(m,priority)
  }
  // Count the packets that survive the normal encode/decode round trip.
  // Drive only the network ticks so AI and physics cannot move an idle player.
  function sample(ms,frame){
    testNet.drain()
    const states=[],timers=[]
    for(let t=20;t<=ms;t+=20){
      advance(20)
      frame(.02)
      for(const m of testNet.drain()){
        if(m.type==='timer')timers.push({t,endsAt:m.endsAt,left:m.timeLeft})
        if(m.type==='state')states.push({...m,t})
      }
    }
    return {states,timers}
  }
  function local(dt){
    mpUpdateRemotes(dt)
    if(duel&&!mp.isHost)duelGearTick()
  }
  function bots(dt){
    mpSyncBots(dt)
    duelFlushMoves(dt)
  }
  return {
    ready:()=>{
      at(1000)
      testNet.flat()
    },
    playerTraffic:()=>{
      const step=ms=>sample(ms,local).states
      step(1200)
      const idle=step(4200)
      G.moving=true
      const moving=sample(1000,dt=>{playerPos.z-=dt;local(dt)}).states
      G.moving=false
      const stop=step(120)
      playerFace=.72
      const turn=step(120)
      if(duel)return {idle,moving,stop,turn}
      G.pose=2
      const pose=step(120)
      G.hiddenSpot={}
      const hide=step(120)
      return {idle,moving,stop,turn,pose,hide}
    },
    shoot:()=>{
      if(!duel)mpSetPhase('seekPhase',seekSecs())
      // Shoot in the same scheduling window as the previous motion.
      sendPlayerMotion()
      testNet.drain();urgent=0
      if(duel)playerPos.y=.55
      pressAction()
      return {urgent,packets:testNet.drain()}
    },
    pickup:()=>{
      // Make an item available under a stationary guest who just reported.
      playerPos.y=0
      sendPlayerMotion()
      testNet.drain();urgent=0
      Object.assign(duel.supplies[1],{x:playerPos.x,y:0,z:playerPos.z,until:0})
      duelGearTick()
      return {urgent,packets:testNet.drain()}
    },
    botTraffic:()=>{
      const st=mp.botStates.c
      const step=ms=>sample(ms,bots).states
      step(1200)
      const idle=step(4200)
      st.run=1
      const moving=sample(1000,dt=>{st.x+=dt;bots(dt)}).states
      st.run=0
      const stop=step(140)
      const hp={...duel.hp}
      duelDamage(hp,'b','c',DUEL_HP)
      duelSendState(hp,{by:'b',victim:'c',k:1})
      if(duel.hp.c!==0)throw Error('Bot was not eliminated')
      const dead=step(6200)
      advance(duel.revive.c-mpHostNow())
      duelRespawns()
      const revived=step(140)
      return {idle,moving,stop,dead,revived,spawn:duel.starts.c,hp:duel.hp.c}
    },
    hideTraffic:()=>sample(11000,mpUpdateTimers)
  }
}

function periodic(rows,ms,period,label){
  const times=rows.map(m=>m.t)
  assert(times.length>=Math.floor(ms/period)&&times.length<=Math.ceil(ms/period),
    label+' packet count '+times.length+' in '+ms+' ms')
  for(let i=1;i<times.length;i++)
    assert(Math.abs(times[i]-times[i-1]-period)<=period*.15,label+' gaps '+times)
}
function movement(result,label){
  const {moving,stop}=result
  assert(moving.length>=(label==='bot'?8:12),label+' moving cadence '+moving.length)
  assert(moving.every(m=>m.run),label+' running flag')
  assert(stop.some(m=>!m.run),label+' missing stop')
  if(label==='bot')return
  assert(moving.at(-1).z<moving[0].z-.75,label+' forward position')
  assert(result.turn.some(m=>Math.abs(m.face-.72)<.01),label+' stationary turn')
}

async function scenario({a,b,both,epoch,send,pages}){
  async function setup(hide){
    const map='home'
    await b('setup',{host:false,map,epoch,hide})
    await a('setup',{host:true,map,epoch,hide})
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start?.botStates.c)
    assert.equal(!!start.battle,!hide)
    await send(b,a)
    await both('drain')
  }
  await setup(false)
  await both('ready')
  const battle=await b('playerTraffic')
  const shot=await b('shoot'),pickup=await b('pickup')
  const bot=await a('botTraffic')
  await Promise.all(pages.map(p=>p.reload()))
  await setup(true)
  const hide=await a('playerTraffic')
  const {states,timers}=await a('hideTraffic')
  const seeker=await b('shoot')
  console.log('Packets', {battle:battle.idle.length,hide:hide.idle.length,
    bot:bot.idle.length,dead:bot.dead.length,hider:states.length,timers:timers.length})

  assert.deepEqual(shot.packets.map(m=>m.type),['state','battleSwing'])
  assert.equal(shot.packets[0].y,.55)
  assert.deepEqual(pickup.packets.map(m=>m.type),['state'])
  assert.equal(pickup.urgent,1)
  assert.deepEqual(seeker.packets.map(m=>m.type),['state','swing'])
  assert.equal(seeker.urgent,1)
  console.log('PASS firing height, immediate pickup and seeker shot position')

  for(const [label,result] of Object.entries({battle,hide,bot})){
    periodic(result.idle,4200,1000,label+' idle')
    movement(result,label)
  }
  assert(hide.pose.some(m=>m.pose===2))
  assert(hide.hide.some(m=>m.hidden&&m.pose===2))
  console.log('PASS stationary players, moving cadence, stopping, turning and pose')

  periodic(bot.dead,6200,2000,'eliminated bot')
  assert(bot.hp>0&&bot.revived.some(m=>m.from==='c'&&!m.found&&
    Math.hypot(m.x-bot.spawn[0],m.z-bot.spawn[1])<.01),'missing respawn position')
  periodic(states,11000,5000,'hidden bot')
  assert(states.every(m=>m.from==='c'&&m.hidden))
  periodic(timers,11000,1000,'hide timer')
  assert(timers.every(t=>t.endsAt===timers[0].endsAt)&&timers[0].left>timers.at(-1).left)
  console.log('PASS eliminated, respawned and hidden bots, steady timer corrections')
}
run(hooks,scenario).catch(err=>{console.error(err);process.exitCode=1})
