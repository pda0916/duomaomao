// node tests/room-startup.cjs [--recover] — local broker, disposable identity, no RTC.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const recover=process.argv.includes('--recover')

// Skipping server artwork must not change the layout used for simulation.
function layout(){
  const result={}
  for(const id of Object.keys(stationMaps)){
    const world=ensureStation(id)
    result[id]={
      bounds:MAP_BOUNDS[id],spawn:MAP_SPAWN[id],base:MAP_BASES[id],
      items:MAP_ITEMS[id].map(o=>[o.id,o.defX,o.defZ,o.cw,o.cd,o.collider,o.tops]),
      props:world.props.map(o=>[o.id,o.group.position.x,o.group.position.z,o.w,o.d,o.h])
    }
    if(world!==activeStation&&!world.battleOnly)releaseStation(id)
  }
  return result
}

async function test(host,phone){
  const status=()=>host.evaluate(()=>pcStatus())
  const standby=()=>host.waitForFunction(()=>pcStatus().startup.standby==='ready',
    null,{timeout:60000,polling:150})
  await standby()
  const initial=await status()
  assert.deepEqual(initial.rooms,[],'A standby must not count as a public room')
  assert.equal(initial.online,0)
  assert.equal(await phone.evaluate(()=>pcDirectory.rooms.length),0)
  const engine=host.frames().find(f=>f.parentFrame()===host.mainFrame())
  const maps=await engine.evaluate(layout)
  assert(Object.keys(maps).length>=13)
  assert.deepEqual(maps,await phone.evaluate(layout))
  console.log('PASS matching server and phone map layouts',Object.keys(maps).length)

  let dropped=false
  if(recover){
    // The navigation succeeds but there is no engine to acknowledge the port.
    // Install after the first standby is ready to affect only its replacement.
    await host.route(/^https:\/\/duomaomao-\d{4}\.test\/$/,route=>{
      dropped=true
      return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
    },{times:1})
  }
  async function create(warm=true){
    const before=await status()
    if(warm)assert.equal(before.startup.standby,'ready')
    await phone.evaluate(()=>{
      const button=$('mpCreate'),box=$('mpRoomBox')
      window.attempt={}
      button.addEventListener('click',()=>{
        const start=performance.now()
        const observer=new MutationObserver(()=>{
          if(!mp.welcomed||!box.classList.contains('show'))return
          observer.disconnect()
          attempt.elapsed=Math.round(performance.now()-start)
        })
        observer.observe(box,{attributes:true,attributeFilter:['class']})
      },{capture:true,once:true})
      // The normal click listener has already begun the request. Try again
      // immediately, before the broker can return a challenge or a room.
      button.addEventListener('click',()=>{
        const first=pcSession
        for(let i=0;i<10;i++){mpCreateRoom();pcEnter()}
        attempt.single=!!first&&pcSession===first&&button.disabled
      },{once:true})
    })
    await phone.locator('#mpCreate').tap()
    await phone.waitForFunction(()=>attempt.elapsed!==undefined&&pcManager()&&mp.roomCode)
    const result=await phone.evaluate(()=>({...attempt,code:mp.roomCode,count:mp.players.length}))
    assert(result.single)
    assert.equal(result.count,1)
    assert.match(result.code,/^\d{4}$/)
    await host.waitForFunction(()=>pcStatus().rooms.some(r=>r.people===1))
    const after=await status()
    assert.equal(after.online,1)
    assert.equal(after.rooms.filter(r=>r.people).length,1)
    assert(after.rooms.length<=before.rooms.length+1,'Duplicate room created')
    assert.equal(after.startup.warmHits,before.startup.warmHits+Number(warm))
    assert.equal(after.startup.retries,before.startup.retries+Number(!warm))
    console.log('PASS',warm?'warm':'automatic retry','tap to room visible',result.elapsed,'ms, server seat',after.startup.lastSeatMs,'ms')
  }
  async function leave(){
    await phone.locator('#mpLeave').tap()
    await phone.waitForFunction(()=>!mp.roomCode&&!pcSession&&!$('mpCreate').disabled)
    await host.waitForFunction(()=>pcStatus().online===0)
  }
  await create()
  if(recover){
    await host.waitForFunction(n=>pcStatus().startup.failures>n,initial.startup.failures,
      {timeout:45000,polling:200})
    assert(dropped)
  }
  await standby()
  const refill=await status()
  assert.equal(refill.rooms.length,1)
  assert.equal(refill.online,1)
  assert(await phone.evaluate(()=>mp.welcomed&&pcManager()))
  console.log('PASS standby replenished with host still connected',refill.startup)
  await leave()
  if(recover){
    // Keep the next refill pending until a new create has claimed it.
    // It must be replaced without a second tap or a second public room.
    await host.route(/^https:\/\/duomaomao-\d{4}\.test\/$/,async route=>{
      await host.waitForFunction(()=>pcStatus().rooms.some(r=>r.phase==='loading'),null,{timeout:12000})
      await route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
    },{times:1})
  }
  await create()
  await leave()
  if(recover){
    await create(false)
    await leave()
  }
}

async function run(){
  const errors=[],server=relay(errors)
  let host,browser
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    host=await boot({testKey,namespace,brokers:[broker],errors})
    await host.page.evaluate(()=>{window.RTCPeerConnection=undefined})
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await host.page.waitForFunction(()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const phone=await mobile(browser,broker,'Host',{width:390,height:660},errors)
    await test(host.page,phone)
    assert.deepEqual(errors,[])
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
