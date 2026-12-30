// node tests/room-random.cjs — local room engine, independent portrait clients.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')

const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:25000,polling:100})
const tap=(page,id)=>page.locator('#'+id).tap()
const label=page=>page.locator('#mpRoomMapName').innerText()

async function test(host,a,b,battle){
  const phones=[a,b]
  const game=battle?'battle':'hide'
  await Promise.all(phones.map(p=>p.locator('#gameShelf button[data-game='+game+']').tap()))
  await tap(a,'quickMap')
  await tap(a,'catalogShuffle')
  assert.equal(await a.getAttribute('.homeGrid','data-view'),'0')
  assert.match(await a.locator('#quickMap strong').innerText(),/隨機地圖/)
  await tap(a,'mpCreate')
  await wait(a,()=>mp.welcomed&&pcManager()&&mp.roomCode)
  const code=await a.evaluate(()=>mp.roomCode)
  const engine=host.frame({url:'https://duomaomao-'+code+'.test/'})
  assert(engine)
  const card=b.locator('.mpRoomCard').filter({hasText:code})
  const listing=await card.locator('.mapName').innerText()
  // Open an invitation while the guest's last selected game is the other one.
  // The query variant forces a fresh document even for a hash-only invitation.
  await b.locator('#gameShelf button[data-game='+(battle?'hide':'battle')+']').tap()
  assert.equal(await card.count(),0)
  const invite=battle?'?room=':'?via=link#room='
  await b.goto('https://localhost/'+invite+code,{timeout:45000})
  await Promise.all(phones.map(p=>wait(p,code=>mp.roomCode===code&&mp.welcomed&&mp.players.length===2,code)))
  for(const page of [engine,...phones])assert.equal(await page.evaluate(()=>mp.battle),battle)
  assert.equal(await b.locator('#gameShelf button[aria-pressed=true]').getAttribute('data-game'),game)
  console.log('PASS direct invitation',invite,game)
  const labels=await Promise.all(phones.map(label))
  console.log('Room listing and lobby labels:',[listing,...labels])
  for(const text of [...labels,listing])assert.match(text,/隨機地圖/)
  assert(await b.locator('#mpRoomMap').isDisabled())
  console.log('PASS host preselection, room listing and late guest')

  async function select(selector,name){
    await tap(a,'mpRoomMap')
    await a.locator('#mpRoomMapPicker '+selector).tap()
    await Promise.all(phones.map(p=>wait(p,name=>$('mpRoomMapName').textContent.includes(name),name)))
    assert.equal(await label(a),await label(b))
  }
  await select('[data-map=office2]','辦公室')
  await select('.randomMap','隨機地圖')
  // Re-selecting the previous fixed map must still clear the random flag.
  await select('[data-map=office2]','辦公室')
  await select('.randomMap','隨機地圖')
  console.log('PASS random and fixed choices reach both lobby screens')

  await tap(a,'mpStart')
  const peers=[engine,...phones]
  const phase=battle?'seekPhase':'hidePhase'
  await Promise.all(peers.map(p=>wait(p,({phase,battle})=>G.multi&&mp.phase===phase&&G.phase===phase&&!!duel===battle,{phase,battle})))
  const bases=await Promise.all(peers.map(p=>p.evaluate(()=>currentBase)))
  assert(bases.every(base=>base===bases[0]))
  assert(await engine.evaluate(battle=>!!stationMaps[currentBase]&&mapAllowed(currentBase,battle),battle))
  console.log('PASS one shared playable map:',game,bases[0])

  // Arm both clients before ending. The results auto-close after five seconds,
  // which can be shorter than a round trip to the test runner on a busy machine.
  await Promise.all(phones.map(p=>p.evaluate(()=>{
    window.sawRoomResult=false
    const result=$('endWrap')
    const observer=new MutationObserver(()=>{
      if(result.classList.contains('hidden'))return
      observer.disconnect()
      window.sawRoomResult=true
      $('btnEndMenu').click()
    })
    observer.observe(result,{attributes:true,attributeFilter:['class']})
  })))
  // End this isolated round early, retaining the real room reset and result broadcast.
  await engine.evaluate(()=>{
    if(duel){
      duel.kills=[1,0]
      duelScore()
      return
    }
    mp.phaseEndsAt=mpHostNow()-1
    mpCatchUpTimer()
    mpEndGame(false,'躲的人贏了！','測試局時間到')
  })
  await wait(engine,()=>mp.phase==='lobby')
  await Promise.all(phones.map(p=>wait(p,code=>window.sawRoomResult&&mp.roomCode===code&&mp.phase==='lobby'&&
    !G.multi&&G.phase==='menu'&&$('mpRoomBox').classList.contains('show'),code)))
  for(const page of phones)assert.match(await label(page),/隨機地圖/)
  await tap(a,'mpLeave')
  await wait(a,()=>!mp.roomCode&&!pcSession)
  await wait(b,()=>pcManager()&&mp.players.length===1)
  assert.equal(await b.evaluate(()=>mp.battle),battle)
  assert.match(await label(b),/隨機地圖/)
  await tap(b,'mpRoomMap')
  assert.equal(await b.locator('#mpRoomMapPicker .randomMap').getAttribute('aria-pressed'),'true')
  console.log('PASS rematch and successor retain random mode')
  await b.locator('#mpRoomMapPicker .randomMap').tap()
  await tap(b,'mpLeave')
  await wait(b,()=>!mp.roomCode&&!pcSession)
  await host.waitForFunction(()=>!pcStatus().rooms.length,null,{timeout:32000,polling:250})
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
    await wait(host.page,()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const clients=await Promise.all([
      mobile(browser,broker,'Host',{width:390,height:700},errors),
      mobile(browser,broker,'Guest',{width:320,height:568},errors)
    ])
    await test(host.page,...clients,false)
    await test(host.page,...clients,true)
    assert.deepEqual(errors,[])
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
