// node tests/room-random.cjs — local room engine, independent portrait clients.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')

const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:25000,polling:100})
const tap=(page,id)=>page.locator('#'+id).tap()
const label=page=>page.locator('#mpRoomMapName').innerText()

async function test(host,a,b){
  await tap(a,'quickMap')
  await tap(a,'catalogShuffle')
  await a.locator('nav [data-page="0"]').tap()
  assert.match(await a.locator('#quickMap strong').innerText(),/隨機地圖/)
  await tap(a,'mpCreate')
  await wait(a,()=>mp.welcomed&&pcManager()&&mp.roomCode)
  const code=await a.evaluate(()=>mp.roomCode)
  const engine=host.frame({url:'https://duomaomao-'+code+'.test/'})
  assert(engine)
  const card=b.locator('.mpRoomCard').filter({hasText:code})
  const listing=await card.locator('.mapName').innerText()
  await card.tap()
  const phones=[a,b]
  await Promise.all(phones.map(p=>wait(p,code=>mp.roomCode===code&&mp.welcomed&&mp.players.length===2,code)))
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
  await Promise.all(peers.map(p=>wait(p,()=>G.multi&&mp.phase==='hidePhase'&&G.phase==='hidePhase')))
  const bases=await Promise.all(peers.map(p=>p.evaluate(()=>currentBase)))
  assert(bases.every(base=>base===bases[0]))
  assert(await engine.evaluate(()=>!!stationMaps[currentBase]&&mapAllowed(currentBase,false)))
  console.log('PASS one shared playable map:',bases[0])

  // End this isolated round early, retaining the real room reset and result broadcast.
  await engine.evaluate(()=>{
    mp.phaseEndsAt=mpHostNow()-1
    mpCatchUpTimer()
    mpEndGame(false,'躲的人贏了！','測試局時間到')
  })
  await Promise.all(phones.map(p=>p.locator('#endWrap').waitFor({state:'visible'})))
  await wait(engine,()=>mp.phase==='lobby')
  await Promise.all(phones.map(p=>tap(p,'btnEndMenu')))
  await Promise.all(phones.map(p=>wait(p,code=>mp.roomCode===code&&mp.phase==='lobby'&&
    !G.multi&&G.phase==='menu'&&$('mpRoomBox').classList.contains('show'),code)))
  for(const page of phones)assert.match(await label(page),/隨機地圖/)
  await tap(a,'mpLeave')
  await wait(b,()=>pcManager()&&mp.players.length===1)
  assert.match(await label(b),/隨機地圖/)
  await tap(b,'mpRoomMap')
  assert.equal(await b.locator('#mpRoomMapPicker .randomMap').getAttribute('aria-pressed'),'true')
  console.log('PASS rematch and successor retain random mode')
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
    await test(host.page,...clients)
    assert.deepEqual(errors,[])
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
