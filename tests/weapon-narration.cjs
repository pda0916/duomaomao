// node tests/weapon-narration.cjs — two portrait clients, real pickup and battle packets.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({at}){
  const cues=[]
  const gear=()=>[duelShownGun(),duel.gear[mp.myId]]
  function drop([id,k]){
    const d=duel.drops.find(d=>d.k===k)
    if(!d)throw Error('Missing weapon '+k)
    Object.assign(d,{x:0,y:0,z:id==='b'?3:0,until:0})
    duelGearTick()
    return gear()
  }
  return {
    at,drop,
    listen(){
      const voice=window.MatchNarration,say=voice.say
      voice.say=function(id,...args){
        if(id.startsWith('gun')||id==='weapon')cues.push(id)
        return say.call(this,id,...args)
      }
    },
    take:()=>cues.splice(0),
    enable(){
      const start=mpHostStart
      mpHostStart=()=>{for(const p of mp.players)p.weaponKit=1;start()}
    },
    central(){mp.transport='central'},
    equip(){duelGearTick();duelGearTick();return gear()},
    rejoinState:()=>mpRejoinStartMsg('b',null,false,true),
    solo(){
      mpLeaveRoom()
      goMenu()
      startSoloBattle(false,'yangmei')
      window.MapIntro?.stop()
      at(5000)
      MESH_COLLIDERS.length=0;SURFACES.length=0
      playerPos.set(0,0,0)
      for(const d of [...duel.drops,...duel.supplies])d.until=duel.at+DUEL_MS
    },
    async playback(){
      // Keep each voice active until stopped, regardless of browser autoplay policy.
      const original=audioCtx,assets=window.GameAssets,playing=new Map(),events={}
      const clips={battle:[1,1],gun02:[2,1],gun03:[3,1],gun04:[4,1],gun05:[5,1],gun06:[6,1]}
      const flush=()=>new Promise(resolve=>setTimeout(resolve,0))
      const pick=async k=>{drop(['solo',k]);await flush()}
      const check=name=>{events[name]=[...playing.keys()]}
      let finishDecode
      MatchNarration.reset()
      try{
        window.GameAssets={narration:{clips,audio:{slice:id=>({arrayBuffer:async()=>id})}}}
        audioCtx={state:'running',currentTime:1,
          decodeAudioData:async k=>{
            if(k===6)await new Promise(resolve=>{finishDecode=resolve})
            return {k,duration:3}
          },
          createBufferSource(){return {
            context:audioCtx,connect(){},disconnect(){},
            start(){playing.set(this.buffer.k,this)},
            stop(){playing.delete(this.buffer.k)}
          }}
        }
        soundOn=true;prefs.runVoice=true
        MatchNarration.say('battle')
        await pick(2);await pick(3)
        check('announcement')
        const opening=playing.get(1)
        playing.delete(1);opening.onended()
        await flush();check('latestOnly')
        await pick(2);check('quickSwap')
        $('runVoice').checked=false;$('runVoice').onchange()
        check('muteNow')
        await pick(4);check('mutedPickup')
        $('runVoice').checked=true;$('runVoice').onchange()
        await pick(5);check('unmute')
        await pick(6);await pick(3)
        finishDecode();await flush();check('staleDecode')
        MatchNarration.stop()
        soundOn=false
        await pick(2);check('masterMute')
        return events
      }finally{
        MatchNarration.reset()
        audioCtx=original;window.GameAssets=assets
      }
    }
  }
}

async function scenario({a,b,both,send,epoch,pages}){
  const cue=k=>'gun'+String(k).padStart(2,'0')
  await pages[0].setViewportSize({width:320,height:540})
  await both('listen')
  await a('enable')
  await b('setup',{host:false,map:'yangmei',epoch})
  await b('central')
  await a('setup',{host:true,map:'yangmei',epoch})
  assert((await send(a,b)).some(m=>m.type==='start'&&m.battle))
  await send(b,a)
  await both('flat')
  await both('at',5000)
  await both('equip')
  assert.deepEqual(await both('take'),[[],[]],'spawn')

  assert.deepEqual(await b('drop',['b',17]),[17,1])
  await both('at',5900)
  assert.deepEqual(await b('equip'),[1,1],'unconfirmed preview expires')
  assert.deepEqual(await both('take'),[[],[]],'unconfirmed preview silent')
  await both('flat')
  let previous=[]
  for(let k=2;k<=17;k++){
    assert.deepEqual(await b('drop',['b',k]),[k,k-1])
    assert.deepEqual(await both('take'),[[],[]],'preview '+k)
    await a('drop',['b',k])
    const packets=(await send(a,b)).filter(m=>m.type==='battleState')
    assert(packets.length,'confirmation '+k)
    assert.deepEqual(await b('equip'),[k,k])
    assert.deepEqual(await both('take'),[[],[cue(k)]],'recipient only '+k)
    await b('receive',[...packets,...previous])
    assert.deepEqual(await b('equip'),[k,k])
    assert.deepEqual(await both('take'),[[],[]],'duplicate and stale packets '+k)
    previous=packets
  }
  await b('receive',[await a('rejoinState')])
  assert.deepEqual(await b('equip'),[17,17])
  assert.deepEqual(await both('take'),[[],[]],'restored equipment')
  await both('flat')
  await a('revive')
  await send(a,b)
  await a('tick',15901)
  await send(a,b)
  await b('tick',15901)
  assert.deepEqual(await b('equip'),[1,1])
  assert.deepEqual(await both('take'),[[],[]],'respawn')
  await both('flat')
  assert.deepEqual(await a('drop',['a',5]),[5,5])
  await send(a,b)
  await b('equip')
  assert.deepEqual(await both('take'),[[cue(5)],[]],'guest ignores another player’s pickup')

  await pages[0].bringToFront()
  await a('solo')
  for(let k=2;k<=17;k++){
    assert.deepEqual(await a('drop',['solo',k]),[k,k])
    await a('equip')
    assert.deepEqual(await a('take'),[cue(k)],'solo '+k)
  }
  assert.deepEqual(await a('playback'),{
    announcement:[1],latestOnly:[3],quickSwap:[2],muteNow:[],mutedPickup:[],
    unmute:[5],staleDecode:[3],masterMute:[]
  })
  console.log('16 solo and multiplayer pickup cues, replay, restore, respawn, swap and mute passed')
}

run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
