// Run node tests/seek-countdown.cjs with Edge. Both phones use the same simulated room clock.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls({advance}){
  const cues=[],sound=combatSound
  combatSound=(key,pos,volume,rate)=>{
    if(key==='ready'||key==='go')cues.push([key,volume,rate])
    sound(key,pos,volume,rate)
  }
  function draw(ms=0){
    advance(ms)
    updateTimers(.016)
    updatePrompt()
    hideSight()
    const box=id=>$(id).getBoundingClientRect()
    const badge=box('readyCount'),digit=box('readySeconds')
    const hits=['btnAction','fpPlayers','configBtn','joy','fpTop'].filter(id=>{
      const r=box(id)
      return badge.left<r.right&&badge.right>r.left&&badge.top<r.bottom&&badge.bottom>r.top
    })
    return {count:badge.width?$('readySeconds').textContent:'',label:$('readyLabel').textContent,
      guide:box('aimGuide').width,pick:hideShots.choice,fire:hideCanFire(),sight:box('crosshair').width,
      timer:G.timeLeft,phase:G.phase,toast:$('toast').textContent,cues,hits,
      fits:badge.left>=0&&badge.right<=innerWidth&&badge.top>=0&&badge.bottom<=innerHeight&&
        (!digit.width||$('readySeconds').scrollWidth<=$('readySeconds').clientWidth+1)}
  }
  return {draw,render:()=>animate(),duplicate:()=>mpSetPhase('seekPhase',mp.timeLeft,mp.phaseEndsAt),
    reset:()=>{mpLeaveRoom();goMenu();return draw()},
    solo:()=>{startSeek();return draw()}}
}
async function scenario({a,b,epoch,pages,send}){
  const phone=pages[1],prefix=process.env.SEEK_SHOTS
  const setup={map:'office2',epoch,hide:true}
  await b('setup',{host:false,...setup})
  await a('setup',{host:true,...setup})
  await send(a,b)
  assert.equal((await a('draw')).count,'')
  const first=await b('draw')
  assert.equal(first.count,'30')
  assert.equal(first.label,'找人倒數')
  assert(!first.guide&&!first.fire&&!first.sight&&!first.cues.length)
  for(const [width,height,scale] of [[390,670,1],[320,544,1],[320,460,1.4]]){
    await phone.setViewportSize({width,height})
    await phone.evaluate(scale=>document.getElementById('hud').style.setProperty('--buttonScale',scale),scale)
    await phone.waitForTimeout(250)
    const s=await b('draw')
    if(prefix){
      await b('render')
      await phone.waitForTimeout(120)
      await b('render')
      await phone.waitForTimeout(150)
      await phone.screenshot({path:prefix+'-'+height+'.png'})
    }
    assert(s.fits&&!s.hits.length,JSON.stringify({width,height,s}))
  }
  await phone.locator('#btnAction').tap({timeout:6000})
  assert.equal((await b('draw',999)).pick,1)
  assert.equal((await b('draw',1)).count,'29')
  await phone.keyboard.press('e')
  assert.equal((await b('draw')).pick,2)
  assert.equal((await b('draw',19000)).count,'10')
  assert.equal((await b('draw',1000)).count,'9')
  await phone.emulateMedia({reducedMotion:'reduce'})
  for(const sec of [3,2,1]){
    const s=await b('draw',sec===3?6000:1000)
    assert.equal(s.count,String(sec))
    assert(!s.fire&&s.fits&&!s.hits.length)
    assert.equal((await b('draw')).cues.length,4-sec)
  }
  assert.equal((await b('draw',999)).count,'1')
  const go=await b('draw',1)
  assert.equal(go.count,'')
  assert.equal(go.phase,'seekPhase')
  assert.equal(go.timer,180)
  assert(go.fire&&go.sight&&go.toast==='開始找人！')
  if(prefix){
    await b('render')
    await phone.waitForTimeout(130)
    await phone.screenshot({path:prefix+'-start.png'})
  }
  await b('duplicate')
  assert.deepEqual((await b('draw')).cues,[
    ['ready',.19,1],['ready',.19,1.08],['ready',.19,1.16],['go',.36,undefined]])
  assert.equal((await b('reset')).count,'')
  const solo=await b('solo')
  assert(solo.fire&&!solo.count)
  console.log('PASS 30s seeker countdown, portrait layout, touch and keyboard swaps, 3-2-1 audio, start, hider and solo')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
