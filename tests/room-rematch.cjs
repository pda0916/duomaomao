// node tests/room-rematch.cjs — real room engine and two portrait touch clients.
// Disposable identity, memory-only storage, no external broker or RTC.
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {wsServer:WebSocketServer}=require('playwright-core/lib/utilsBundle')
const {boot,read,args}=require('../server/run.cjs')
const testKey=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})
const {kty,x,y,crv}=testKey,namespace='duomaomao/qa/'+crypto.randomUUID()+'/'
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';')
  .replace('duomaomao/pda0916/pc1/',namespace)

// Only the QoS 0 messages and single-level wildcard subscriptions used by the game.
function relay(errors){
  const server=new WebSocketServer({host:'127.0.0.1',port:0,path:'/mqtt'})
  server.on('connection',ws=>{
    ws.topics=new Set()
    ws.on('error',e=>errors.push(e.message))
    ws.on('message',packet=>{
      try{
        const kind=packet[0]>>4
        if(kind===1)return ws.send(Buffer.from([32,2,0,0]))
        if(kind===12)return ws.send(Buffer.from([208,0]))
        let i=1
        while(packet[i++]&128){}
        function topic(){
          const len=packet.readUInt16BE(i)
          i+=2
          const name=packet.toString('utf8',i,i+len)
          i+=len
          assert(name.startsWith(namespace),'Unexpected topic outside test namespace')
          return name
        }
        if(kind===8||kind===10){
          const id=packet.readUInt16BE(i),grants=[]
          i+=2
          while(i<packet.length){
            const name=topic()
            if(kind===8){ws.topics.add(name);i++;grants.push(0)}
            else ws.topics.delete(name)
          }
          ws.send(Buffer.from([kind===8?144:176,2+grants.length,id>>8,id&255,...grants]))
        }else if(kind===3){
          const parts=topic().split('/')
          const match=pattern=>{
            const filter=pattern.split('/')
            return filter.length===parts.length&&filter.every((v,n)=>v==='+'||v===parts[n])
          }
          for(const peer of server.clients)
            if(peer.readyState===1&&[...peer.topics].some(match))peer.send(packet)
        }
      }catch(e){errors.push(e.message);ws.terminate()}
    })
  })
  return server
}

async function mobile(browser,broker,name,viewport,errors){
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    .replaceAll('duomaomao/pda0916/',namespace)
    .replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
  assert(html.includes(broker)&&lib.includes(namespace)&&lib.includes(x))
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,serviceWorkers:'block'})
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>errors.push(name+' '+e.message))
  await page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
  await page.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.origin!=='https://localhost')return r.abort()
    if(u.pathname==='/')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(u.pathname==='/arena.js')return r.fulfill({contentType:'text/javascript',body:lib})
    return r.abort()
  })
  await page.addInitScript(({broker,name})=>{
    window.RTCPeerConnection=undefined
    window.WebSocket=class extends WebSocket{
      constructor(url,...args){
        if(url!==broker)throw Error('Only the local test broker is allowed')
        super(url,...args)
      }
    }
    window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    localStorage.setItem('hideSeekName',name)
    localStorage.setItem('homeRun.hero.'+name,'0')
  },{broker,name})
  await page.goto('https://localhost/',{timeout:45000})
  // The infinite Start pulse never passes Playwright's stability check.
  await page.addStyleTag({content:'#mpStart{animation:none!important}'})
  await page.tap('nav [data-page="0"]')
  await page.waitForFunction(()=>window.gameReady&&pcDirectory)
  return page
}

// Compare identity, seat and side, including non-contiguous bot seats.
function roster(){
  return mp.players.map(p=>({id:p.id,slot:p.slot,name:p.name,bot:!!p.bot,
    seeker:mpIsSeekerId(p.id),host:!!p.host})).sort((a,b)=>a.slot-b.slot)
}
const tap=(page,id)=>page.locator('#'+id).tap()
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:22000,polling:100})

// Save only game messages on the first host. A delayed retransmission can have
// a different message ID from the copy that was processed in the first round.
function rememberRound(){
  const link=pcSession.link,send=link.send.bind(link),deliver=link.deliver
  const saved={}
  link.send=(packet,...rest)=>{
    if(typeof packet==='string'&&packet.startsWith('{')&&JSON.parse(packet).msg?.op==='start')
      saved.command=packet
    return send(packet,...rest)
  }
  link.deliver=packet=>{
    if(typeof packet==='string'&&packet.startsWith('{')){
      const env=JSON.parse(packet)
      if(['start','end'].includes(env.msg?.type))saved[env.msg.type]=env
    }
    deliver(packet)
  }
  window.retryPrevious=()=>{
    link.send=send
    link.deliver=deliver
    if(!saved.command||!saved.start||!saved.end)throw Error('Incomplete first round')
    for(const env of [saved.start,saved.end])deliver(JSON.stringify({...env,mid:env.mid+'-late'}))
    send(saved.command)
    send('resync')
    return pcSession.lobbyMid
  }
}

async function checkRoomFooter(page){
  assert.equal(await page.locator('#mpMapInfo, #mpSeekerRow, #mpStatus:visible').count(),0)
  assert(await page.locator('#mpLeave').isVisible())
  assert(await page.locator('#pcHealth').isVisible())
  assert(await page.locator('#mpVersion').isVisible())
  const gap=await page.evaluate(()=>$('pcHealth').getBoundingClientRect().top-$('mpRoomBox').getBoundingClientRect().bottom)
  assert(gap>=0&&gap<=12,'Room hints should not leave a blank area')
}

async function test(host,a,b,battle,rounds){
  const game=(p,fight)=>p.locator('#gameShelf button[data-game='+(fight?'battle':'hide')+']').tap()
  await game(a,battle)
  await game(b,!battle)
  if(battle){
    // Choose a battle-only map before creating the second room.
    await tap(a,'quickMap')
    await a.locator('#mapChips [data-map=market]').tap()
    await a.locator('nav [data-page="0"]').tap()
    assert.match(await a.locator('#quickMap strong').innerText(),/鐘樓小鎮/)
  }
  await tap(a,'mpCreate')
  await wait(a,()=>mp.welcomed&&pcManager()&&mp.roomCode)
  await checkRoomFooter(a)
  await a.evaluate(()=>mpStatus('測試連線錯誤',true))
  assert(await a.locator('#mpStatus.err').isVisible())
  await a.evaluate(()=>mpStatus('測試一般提示'))
  await checkRoomFooter(a)
  await a.evaluate(()=>mpStatus(''))
  const code=await a.evaluate(()=>mp.roomCode)
  assert.match(code,/^\d{4}$/)
  const engine=host.frame({url:'https://duomaomao-'+code+'.test/'})
  assert(engine,'missing local room frame')
  // Wait for the signed listing so a slow update cannot make the negative check pass.
  await wait(b,code=>pcDirectory?.rooms.some(r=>r.code===code),code)
  assert.equal(await b.evaluate(code=>!!pcDirectory.rooms.find(r=>r.code===code).battle,code),battle)
  const card=b.locator('.mpRoomCard').filter({hasText:code})
  assert.equal(await card.count(),0,'room leaked into the other game')
  await game(b,battle)
  await card.tap()
  console.log('PASS distinct room lists for',battle?'battle':'hide')
  await Promise.all([a,b].map(p=>wait(p,code=>mp.roomCode===code&&mp.welcomed&&mp.players.length===2,code)))
  const slot=n=>a.locator('#mpPlayers .mpPlayer[style*="order: '+n+';"]')
  await slot(3).tap()
  await slot(8).tap()
  await slot(8).locator('.mpSetSeeker').tap()
  if(!battle){
    await tap(a,'mpRoomMap')
    await a.locator('#mpRoomMapPicker [data-map=office2]').tap()
  }
  const name=battle?'鐘樓小鎮':'辦公室'
  await wait(b,name=>mp.mapName===name&&mp.players.length===4&&mp.seekerIds.length===2,name)
  let seats=await engine.evaluate(roster)
  assert.deepEqual(seats.filter(p=>p.bot).map(p=>p.slot),[2,7])
  assert.deepEqual(seats.filter(p=>p.seeker).map(p=>p.slot),[0,7])
  let clients=[a,b],cycle=0
  async function room(){
    await wait(engine,battle=>mp.phase==='lobby'&&!G.multi&&mp.battle===battle,battle)
    assert.deepEqual(await engine.evaluate(roster),seats)
    for(const [i,page] of clients.entries()){
      await wait(page,({code,cycle,name,battle})=>mp.welcomed&&mp.roomCode===code&&mp.phase==='lobby'&&
        pcSession?.cycle===cycle&&!G.multi&&G.phase==='menu'&&!duel&&mp.battle===battle&&mp.mapName===name&&
        !$('menuWrap').classList.contains('hidden')&&$('endWrap').classList.contains('hidden')&&
        $('mpRoomBox').classList.contains('show'),{code,cycle,name,battle})
      assert.deepEqual(await page.evaluate(roster),seats)
      assert.equal(await page.locator('#mpRoomCode').textContent(),code)
      assert.equal(await page.locator('#mpRoomMapName').textContent(),name)
      assert.equal(await page.locator('#mpPlayers .mpBotTag').count(),2)
      assert.equal(await page.locator('#mpStart').isVisible(),i===0)
      assert.equal(await page.locator('#roomGameTitle').innerText(),battle?'水槍對戰':'躲貓貓')
      assert.equal(await page.locator('#ruleHide, #ruleFight').count(),0)
      await checkRoomFooter(page)
      assert(await page.evaluate(()=>!frameErrorShown))
    }
  }
  async function start(){
    await tap(clients[0],'mpStart')
    const base=battle?'market':'office2'
    const phase=battle?'seekPhase':'hidePhase'
    await Promise.all([engine,...clients].map(page=>wait(page,({base,phase,battle})=>
      G.multi&&mp.phase===phase&&G.phase===phase&&currentBase===base&&!!duel===battle,{base,phase,battle})))
    const round=await engine.evaluate(()=>mp.lastStart.round)
    assert(round&&!rounds.has(round),'round identifier must be fresh')
    rounds.add(round)
    console.log('Started',rounds.size,base,clients.length,'human(s)')
    for(const page of clients){
      assert.deepEqual(await page.evaluate(()=>[mp.roomCode,mp.lastStart.round,G.mpFound,
        $('endWrap').classList.contains('hidden'),duel?.kills||null]),[code,round,false,true,battle?[0,0]:null])
      assert.deepEqual(await page.evaluate(roster),seats)
    }
    return round
  }
  async function finish(){
    // End only this test frame. Keep the real server broadcast and client result timers.
    await engine.evaluate(()=>{
      if(duel){
        duel.kills=[1,0]
        duelScore()
      }else{
        mp.phaseEndsAt=mpHostNow()-1
        mpCatchUpTimer()
        mpEndGame(false,'躲的人贏了！','測試局時間到')
      }
    })
    cycle++
    await Promise.all(clients.map(async page=>{
      await page.locator('#endWrap').waitFor({state:'visible'})
      assert.match(await page.locator('#btnEndMenu').textContent(),/回到房間/)
    }))
    await wait(engine,()=>mp.phase==='lobby')
    await tap(clients[0],'btnEndMenu')
  }
  await room()
  if(!battle){
    await a.evaluate(rememberRound)
    await start()
    await finish()
    // The guest makes no choice. Both clients should be back in this same room.
    await room()
    console.log('PASS automatic guest return, early host return, same room, map and teams')
    const mid=await a.evaluate(()=>retryPrevious())
    await wait(a,mid=>pcSession.lobbyMid>mid,mid)
    await room()
    console.log('PASS stale start, end and host Start command ignored')
    await start()
    await finish()
    await tap(b,'btnEndMenu')
    await room()
    console.log('PASS second hide round')
  }else{
    await start()
    await finish()
    await a.locator('#mpStart').waitFor({state:'visible'})
    assert(await b.locator('#endWrap').isVisible(),'guest should still be viewing the scoreboard')
    const round=await start()
    // The old result timeout must not pull the guest out of the next game.
    await b.waitForTimeout(5400)
    assert.deepEqual(await b.evaluate(()=>[mp.lastStart.round,mp.phase,G.multi]),[round,'seekPhase',true])
    await finish()
    await tap(b,'btnEndMenu')
    await room()
    console.log('PASS immediate battle rematch while guest views results, fresh score and timer')
  }

  await tap(a,'mpLeave')
  await wait(a,()=>!mp.roomCode&&!pcSession)
  await wait(b,()=>pcManager()&&mp.players.length===3)
  clients=[b]
  seats=seats.slice(1).map(p=>({...p,host:!p.bot}))
  await room()
  await start()
  await finish()
  await room()
  await tap(b,'mpLeave')
  await wait(b,()=>!mp.roomCode&&!pcSession)
  await host.waitForFunction(()=>!pcStatus().rooms.length,null,{timeout:32000,polling:250})
  // The browser can post the detach event after the host has reported zero rooms.
  if(!engine.isDetached())await host.waitForEvent('framedetached',{predicate:frame=>frame===engine,timeout:5000})
  assert(engine.isDetached())
  console.log('PASS successor starts a new round, last human leaves and empty room is deleted')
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
    const rounds=new Set()
    await test(host.page,...clients,false,rounds)
    await test(host.page,...clients,true,rounds)
    assert.deepEqual(errors,[])
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
module.exports={testKey,namespace,relay,mobile}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})
