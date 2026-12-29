// node tests/whistle-narration.cjs — portrait touch, local host and guest.
// Count voice requests separately from the short distance-dependent whistle.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({advance}){
  let voices=0,tones=0,tail=0
  const gaps=[]
  return {
    listen(){
      const channel=window.MatchNarration,say=channel.say,whistle=sfxWhistle
      channel.say=function(id,...args){
        if(id==='whistle'){
          voices++
          gaps.push(args[1]-tail)
        }
        return say.call(this,id,...args)
      }
      sfxWhistle=function(...args){
        tones++
        const stop=OscillatorNode.prototype.stop
        OscillatorNode.prototype.stop=function(at){tail=at;return stop.call(this,at)}
        try{return whistle(...args)}finally{OscillatorNode.prototype.stop=stop}
      }
    },
    counts:()=>[voices,tones],
    gaps:()=>gaps,
    frame(ms=0){
      advance(ms)
      updateTimers(.016)
      updateTimers(.016)
      mobileHud()
      return G.phase
    },
    tryWhistle(){blowWhistle()},
    otherHider({x,z}){mpHostHandle({type:'whistle',x,z},'c')},
    caught(){G.mpFound=true;mobileHud()},
    solo(){
      mpLeaveRoom()
      goMenu()
      startHide()
      window.MapIntro?.stop()
      voices=tones=0
    },
    battle(){
      goMenu()
      startSoloBattle(false,'home')
      window.MapIntro?.stop()
      voices=tones=0
    }
  }
}

async function scenario({a,b,both,send,epoch,pages}){
  await both('listen')
  await pages[0].setViewportSize({width:320,height:540})
  const tap=()=>pages[0].locator('#btnWhistle').tap({timeout:6000})
  const room={map:'home',hide:true,epoch}
  await b('setup',{...room,host:false})
  await a('setup',{...room,host:true})
  assert((await send(a,b)).some(m=>m.type==='start'&&!m.battle))
  await send(b,a)
  assert.deepEqual(await both('frame'),['hidePhase','hidePhase'])
  await tap()
  assert.deepEqual(await both('counts'),[[0,0],[0,0]],'no whistle before search')
  assert(!(await a('drain')).some(m=>m.type==='whistle'))

  await both('frame',30000)
  await send(a,b)
  assert.deepEqual(await both('frame'),['seekPhase','seekPhase'])
  await b('tryWhistle')
  await tap()
  const packets=(await a('drain')).filter(m=>m.type==='whistle')
  assert.equal(packets.length,1,'one notification for a host playing as hider')
  assert.equal(packets[0].from,'a')
  assert.deepEqual(await both('counts'),[[1,1],[0,0]],'caller only, seeker cannot whistle')
  await b('receive',[...packets,...packets])
  assert.deepEqual(await b('counts'),[1,1],'one cue for a seeker even on packet retransmission')
  assert.deepEqual(await both('gaps'),[[0],[0]],'host and seeker voice use their own final tone end')
  await b('receive',[{...packets[0],from:'b'}])
  assert.deepEqual(await b('counts'),[1,1],'self echo')
  await a('otherHider',packets[0])
  assert.equal((await a('counts'))[0],1,'other hiders do not hear the voice line')
  await b('caught')
  await b('receive',[{...packets[0],from:'c'}])
  assert.equal((await b('counts'))[0],1,'spectators do not hear the voice line')
  await a('caught')
  await a('tryWhistle')
  assert.equal((await a('counts'))[0],1,'caught hider cannot whistle')
  console.log('PASS whistle caller, searching seeker, duplicates, spectators and other hiders')

  await a('solo')
  assert.equal(await a('frame'),'hidePhase')
  await tap()
  assert.deepEqual(await a('counts'),[0,0])
  assert.equal(await a('frame',30000),'seekPhase')
  await tap()
  assert.deepEqual(await a('counts'),[1,1],'solo hider gets both tone and voice')
  assert.deepEqual(await a('gaps'),[0,0],'solo voice uses the final tone end')
  await a('battle')
  await a('tick',50)
  await a('tryWhistle')
  assert.deepEqual(await a('counts'),[0,0],'no whistle in water battle')
  console.log('PASS solo search and battle isolation')
}

run(controls,scenario).catch(error=>{console.error(error);process.exitCode=1})
