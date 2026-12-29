// Two isolated browser clients. Supply deterministic samples for layout and
// cadence checks; central.cjs checks the live server and connection paths.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')

function controls(){
  let reads=0
  const read=mpNetworkStats
  mpNetworkStats=()=>{reads++;return read()}
  return {
    sample({direct,ms,stats}){
      pcSession={link:{direct:()=>direct}}
      // Keep the synthetic stream fresh even if tapping and layout take
      // several seconds on a busy test host. Explicitly age the stale case.
      const timestamp=()=>performance.now()-(ms==null?9000:0)
      mp.relaySample={get at(){return timestamp()},ms:ms??12}
      mp.moveStreams=stats.gaps==null?null:[{gaps:1},{gaps:stats.gaps-1}]
      for(const r of Object.values(mp.remotes))r.playout=null
      mp.remotes[mp.hostId].playout={
        get measuredAt(){return timestamp()},interval:stats.intervalMs??50,
        jitter:stats.jitterMs??8,buffer:stats.bufferMs??100
      }
    },
    frame(t){if(t===100)mp.frameStart=0;mpTrackFrames(t);return reads},
    solo(){pcSession=null;goMenu();startHide();updatePrompt()}
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[1],toggle=page.locator('#netDebug'),hud=page.locator('#netDebugHud')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  const ok=async id=>page.locator('#'+id).evaluate(el=>{
    const r=el.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
    return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.contains(target)
  })
  for(const [width,height] of [[320,510],[390,675]]){
    await page.setViewportSize({width,height})
    await b('sample',{direct:true,ms:37,stats:{intervalMs:50,jitterMs:7.2,bufferMs:96,gaps:3}})
    await page.tap('#configBtn')
    assert(await ok('netDebug')&&!await toggle.isChecked()&&await hud.isHidden())
    await toggle.tap()
    assert(await ok('resumeGame'))
    assert.match(await page.innerText('#connectionInfo'),/直連.*往返 37 ms/)
    assert.equal(await page.innerText('#netBuffer'),'96 ms')
    await page.tap('#resumeGame')
    assert.match(await hud.innerText(),/直連.*RTT 37 ms.*抖動 7 ms.*間隔 50 ms.*缺口 3/)
    const start=await b('frame',100)
    await b('sample',{direct:false,ms:897,stats:{intervalMs:1090,jitterMs:235,gaps:3201}})
    assert.equal(await b('frame',900),start)
    assert.equal(await b('frame',1100),start+1)
    assert.match(await hud.innerText(),/中繼.*RTT 897 ms.*缺口 3201/)
    const issues=await hud.evaluate(el=>{
      const rect=el.getBoundingClientRect(),issues=[]
      if(getComputedStyle(el).pointerEvents!=='none'||rect.bottom>innerHeight||
         el.scrollWidth>el.clientWidth||!rect.height)issues.push('overlay')
      for(const id of ['joy','btnJump','btnClimb','btnAction','btnGrenade']){
        const r=document.getElementById(id).getBoundingClientRect()
        if(r.bottom>rect.top&&r.left<rect.right&&r.right>rect.left)issues.push(id)
      }
      return issues
    })
    assert.deepEqual(issues,[])
    await b('sample',{direct:false,ms:null,stats:{intervalMs:null,jitterMs:null,gaps:null}})
    await b('frame',2100)
    assert.match(await hud.innerText(),/中繼.*RTT —.*抖動 —.*間隔 —.*缺口 —/)
    await page.tap('#configBtn')
    await toggle.tap()
    await page.tap('#resumeGame')
    assert(await hud.isHidden())
    assert.equal(await b('frame',3100),start+3,'disabled diagnostics should not poll')
    console.log('PASS',width,height,'touch, resume, direct/relay, 1 Hz diagnostics and stale samples')
  }
  await page.tap('#configBtn')
  await toggle.tap()
  await page.tap('#resumeGame')
  await b('solo')
  assert(await hud.isHidden())
  await page.tap('#configBtn')
  assert(await toggle.isHidden())
  console.log('PASS solo hides multiplayer diagnostics')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
