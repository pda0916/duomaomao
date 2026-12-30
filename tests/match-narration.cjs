// node tests/match-narration.cjs — two portrait touch clients, offline packet relay.
// Check cue dispatch independently of decoding, audio permissions and playback cooldowns.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at,advance}){
  const cues=[]
  function frame(ms=0){
    advance(ms)
    updateTimers(.016)
    updateTimers(.016)
    if(duel)duelHud()
    return G.phase
  }
  return {
    listen(){
      const voice=window.MatchNarration, say=voice.say
      voice.say=function(id,...args){cues.push(id);return say.call(this,id,...args)}
    },
    take:()=>cues.splice(0),
    central(){mp.transport='central'},
    frame,clock:at,
    reset(){
      // The fixture suspends the render loop, so finish the winner reveal manually.
      finishWinnerZoom()
      if(!$('winnerShotWrap').hidden)$('winnerShotWrap').click()
      mpLeaveRoom();goMenu();testNet.drain();cues.length=0
    },
    solo(mode){
      if(mode==='hide')startHide()
      else if(mode==='seek')startSeek()
      else startSoloBattle(false,'home')
      window.MapIntro?.stop()
    },
    expire(){gSetTimeLeft(0);return frame()},
    delayedOpening(){startSeekerPhase();frame()},
    prepare(){cycleHideGun();enterPaintMode();$('paintDoneBtn').click();$('paintDoneBtn').click()},
    pose(){setMove(0);setMove(2);return G.pose},
    jump(){pressJump();pressJump();pressJump();return G.grounded},
    climb(){
      playerPos.set(0,1,-ROOM.z+.12)
      playerFace=Math.PI
      Object.assign(G,{climb:false,grounded:false,vy:0,jumpT:0})
      pressClimb()
      const latched=G.climb
      pressClimb()
      return [latched,G.climb]
    },
    hideBurst(){
      const jet=hit=>showHideWater(player,hidePoint(playerPos),new THREE.Vector3(0,0,1),.7,1,hit,null)
      keys.e=true
      jet(false);jet(false)
      stopHideRepeat()
      jet(true);jet(false)
      keys.e=false
      stopHideRepeat()
    },
    battleBurst(){
      keys.e=true
      for(const ms of [800,1600]){at(ms);duelPress()}
      keys.e=false
    },
    weapon(){
      Object.assign(duel.drops[0],{x:0,y:0,z:3,k:3,until:0})
      duelGearTick()
      return [duelShownGun(),duel.gear.b]
    },
    equip(){duelGearTick();duelGearTick();return duelShownGun()},
    clearLane(){for(const drop of duel.drops)drop.until=duel.at+250000},
    caught(){caughtBySeeker('Test');caughtBySeeker('Test');advance(1600)},
    found(){hideSoloFound(hiders[0]);hideSoloFound(hiders[0])},
    find(){mpConfirmHideHit('b','a')},
    end:won=>mpEndGame(won,'Test','Test'),
    hit([by,victim,amount=20,k=1,previousKills]){
      if(previousKills!=null)duel.playerKills[by]=previousKills
      const hp={...duel.hp}
      if(!duelDamage(hp,by,victim,amount))throw Error('Hit rejected '+by+' -> '+victim)
      duelSendState(hp,{by,victim,k,impact:true})
    },
    power(k){
      // Place a pickup on B's lane. Keep its next spawn clear of all players.
      Object.assign(duel.supplies[k],{x:0,z:3,until:0,places:[[8,9]]})
      if(k===4)duel.hp.b=8
      if(k===5)duel.throws.b=3
      duelGearTick()
      if(!mp.isHost&&!duel.supplyPending[k])throw Error('Missing pickup preview '+k)
    }
  }
}

async function scenario({a,b,both,send,epoch,pages}){
  await both('listen')
  await pages[0].setViewportSize({width:320,height:540})
  async function check(stage,host,guest){
    assert.deepEqual(await both('take'),[host,guest],stage)
  }
  async function start(hide){
    const config={map:'home',hide,epoch:epoch+(hide?0:300000)}
    await b('setup',{...config,host:false})
    // Guest sees the server transport. Client A supplies game-generated packets in memory.
    await b('central')
    await a('setup',{...config,host:true})
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start&&!!start.battle===!hide)
    await send(b,a)
  }
  async function resend(type){
    const packets=(await send(a,b)).filter(m=>m.type===type)
    assert(packets.length,'Missing '+type+' packet')
    await b('receive',packets)
  }
  async function step(ms){
    await both('clock',ms)
    await a('frame')
    await send(a,b)
    await b('frame')
  }
  async function options(page){
    const tap=id=>page.locator('#'+id).tap({timeout:5000})
    const toggle=page.locator('#runVoice')
    await tap('configBtn')
    assert(await page.locator('#runVoiceOption').isVisible())
    assert(await toggle.isChecked())
    await tap('runVoice')
    assert(!await toggle.isChecked())
    await tap('runVoice')
    assert(await toggle.isChecked())
    await tap('resumeGame')
  }

  await start(true)
  await both('frame')
  await check('hider / waiting seeker',['hide'],['wait'])
  await both('prepare')
  await check('finish painting / choose a water gun',['paint'],['swap'])
  assert.deepEqual(await both('pose'),[2,0])
  assert.deepEqual(await both('jump'),[false,true])
  await check('changed pose, jump and double jump for active hider only',['pose','jump','jump'],[])
  await options(pages[1])
  await both('frame',30000)
  await send(a,b)
  await both('frame')
  await check('search starts once',['incoming'],['seek'])
  await a('find')
  await resend('found')
  await check('retransmitted find',['caught'],['found'])
  await a('end',true)
  await resend('end')
  await check('seeker wins',['loss'],['victory'])
  console.log('PASS multiplayer hide and seek, phase changes, captures and results')

  await both('reset')
  await start(false)
  await both('flat')
  await step(-50)
  await check('countdown',[],[])
  await step(50)
  await step(100)
  await check('battle starts once',['battle'],['battle'])
  await b('battleBurst')
  assert.equal((await send(b,a)).filter(m=>m.type==='battleSwing').length,2)
  await check('only the local shooter, once for a burst',[],['shoot'])
  await step(5000)
  await a('hit',['a','b',1])
  await resend('battleState')
  await check('first confirmed water hit',['splash'],[])
  await a('hit',['a','b',1])
  await resend('battleState')
  await check('subsequent hit',[],[])
  await a('hit',['a','b',2,0])
  await resend('battleState')
  await check('nonlethal grenade',[],['blastHit'])
  await a('hit',['a','b',11])
  await resend('battleState')
  await check('crossing 25 percent HP',[],['lowHP'])
  await a('hit',['a','b'])
  await resend('battleState')
  await check('retransmitted hit',['kill'],['down'])
  await step(15001)
  await check('guest respawn',[],['revive'])
  await step(20000)
  await a('hit',['b','a',20,1,2])
  await resend('battleState')
  await step(30001)
  await check('host respawn, third knockout',['down','revive'],['triple'])

  await both('flat')
  assert.deepEqual(await b('weapon'),[3,1])
  await check('weapon preview',[],[])
  assert.deepEqual(await a('weapon'),[1,3])
  await resend('battleState')
  assert.deepEqual(await both('equip'),[1,3])
  await check('confirmed weapon once for recipient only',[],['weapon'])
  await both('clearLane') // flat() only disables pickups until overtime.
  // Space pickups across the round to stay below the two simultaneous buff limit.
  const powers=['shield','speed','fireUp','invisible','heal','grenades']
  for(const [k,ms] of [32000,37000,65000,98000,105000,110000].entries()){
    await both('clock',ms)
    await b('power',k)
    await check('silent preview '+powers[k],[],[])
    await a('power',k)
    await resend('battlePower')
    await check('confirmed once, recipient only '+powers[k],[],[powers[k]])
  }
  console.log('PASS six confirmed pickups, no duplicate narration on preview or retransmission')
  await step(119999)
  await check('before last minute',[],[])
  await step(120001)
  await step(120100)
  await check('last minute',['minute'],['minute'])
  await step(180001)
  await step(180100)
  await check('overtime',['overtime'],['overtime'])
  await step(240001)
  await check('tied game',['draw'],['draw'])
  console.log('PASS multiplayer water battle, hit, revival, last minute, overtime and draw')

  await both('reset')
  await a('solo','hide')
  await b('solo','seek')
  await both('frame')
  await check('solo roles',['hide'],['seek'])
  await options(pages[0])
  assert.equal(await a('expire'),'seekPhase')
  await check('solo search',['incoming'],[])
  await b('hideBurst')
  await check('seeker burst once on miss, hit reserved for capture',[],['shoot'])
  await a('caught')
  await b('found')
  await check('solo capture',['caught'],['found'])
  assert.deepEqual(await both('expire'),['end','end'])
  await check('solo timeout',['victory'],['loss'])
  console.log('PASS solo hide and seek, both roles and portrait voice switch')

  await a('reset')
  await a('solo','hide')
  await a('delayedOpening')
  assert.deepEqual(await a('take'),['incoming'],'skip outdated hide prompt after phase change')

  await a('reset')
  await a('solo','battle')
  await a('tick',-50)
  assert.deepEqual(await a('take'),[])
  await a('tick',50)
  assert.deepEqual(await a('take'),['battle'])
  assert.deepEqual(await a('climb'),[true,false])
  assert.deepEqual(await a('take'),['climb'],'climbing, not releasing')
  await options(pages[0])
  await a('end',false)
  assert.deepEqual(await a('take'),['victory'])
  console.log('PASS solo water battle and portrait voice switch')
}

run(controls,scenario).catch(error=>{console.error(error);process.exitCode=1})
