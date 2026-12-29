// node tests/throw-narration.cjs — check throw cues independently of audio playback.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls(){
  let count=0
  return {
    listen(){
      const voice=window.MatchNarration,say=voice.say
      voice.say=function(id,...args){
        if(id==='throw')count++
        return say.call(this,id,...args)
      }
    },
    count:()=>count,
    aiming:()=>!!duel.throwAim,
    solo(){
      mpLeaveRoom()
      goMenu()
      startSoloBattle(false,'home')
      window.MapIntro?.stop()
    }
  }
}

async function scenario({a,b,both,send,epoch,map,pages}){
  await both('listen')
  await b('setup',{host:false,map,epoch})
  await a('setup',{host:true,map,epoch})
  assert((await send(a,b)).some(m=>m.type==='start'&&m.battle))
  await send(b,a)
  await both('flat')
  const guest=pages[1].locator('#btnGrenade')
  await both('tick',-50)
  await pages[1].keyboard.press('g')
  await both('tick',50)
  await send(a,b)
  await b('tick',50)
  assert(await guest.isEnabled())
  const touch={pointerId:17,pointerType:'touch',button:0}
  for(const event of ['pointercancel','lostpointercapture']){
    await guest.dispatchEvent('pointerdown',touch)
    assert(await b('aiming'))
    await guest.dispatchEvent(event,touch)
    assert(!await b('aiming'))
    await guest.dispatchEvent('pointerup',touch)
  }
  assert(!(await b('drain')).some(m=>m.type==='battleThrow'))
  assert.deepEqual(await both('count'),[0,0],'countdown, preview and cancelled throws')

  await guest.tap({timeout:5000})
  const request=(await send(b,a)).find(m=>m.type==='battleThrow')
  assert(request)
  await a('receive',[request])
  assert.deepEqual(await both('count'),[0,0],'remote throw and guest still awaiting confirmation')
  const confirmed=(await send(a,b)).filter(m=>m.type==='battleGrenade')
  assert.equal(confirmed.length,1)
  assert.deepEqual(await both('count'),[0,1],'guest confirmation')
  await b('receive',confirmed)
  await b('receive',[{...confirmed[0],n:2,at:confirmed[0].at-1}])
  assert.deepEqual(await both('count'),[0,1],'duplicate and previous round')

  await pages[0].keyboard.press('g')
  assert((await send(a,b)).some(m=>m.type==='battleGrenade'&&m.by==='a'))
  await pages[0].keyboard.press('g')
  assert.deepEqual(await both('count'),[1,1],'host throw, cooldown and silent remote')

  await a('solo')
  await a('tick',50)
  await pages[0].locator('#btnGrenade').tap({timeout:5000})
  assert.equal(await a('count'),2,'solo throw')
  console.log('PASS grenade narration on confirmed local throws only (guest, host, solo)')
}

run(controls,scenario).catch(error=>{console.error(error);process.exitCode=1})
