// Isolated desk with real map geometry, temporary identity and two portrait phones.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:28000,polling:100})
const tap=(page,id)=>page.locator('#'+id).tap()
const state=()=>{
  const round=v=>Math.round(v*10000)
  const boxes=MESH_COLLIDERS.map(b=>[b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ].map(round))
  if(!boxes.length||!boxes.every(b=>b.every(Number.isFinite)))throw Error('Invalid colliders')
  return [currentBase,mp.mapName,ROOM.x,ROOM.z,ROOM.h,activeStation.spawn,activeStation.entry,boxes]
}

async function play(host,a,b,battle){
  const phones=[a,b],both=fn=>Promise.all(phones.map(fn))
  const game=battle?'battle':'hide'
  await both(p=>p.locator('#gameShelf button[data-game='+game+']').tap())
  await tap(a,'quickMap')
  await a.locator('#mapChips [data-map='+(battle?'chronocat':'home')+']').tap()
  assert.equal(await a.getAttribute('.homeGrid','data-view'),'0')
  await tap(a,'mpCreate')
  await wait(a,()=>mp.welcomed&&pcManager()&&mp.roomCode&&pcSession.chronoMap)
  const code=await a.evaluate(()=>mp.roomCode)
  const desk=host.frame({url:'https://duomaomao-'+code+'.test/'})
  assert(desk)
  const card=b.locator('.mpRoomCard').filter({hasText:code})
  if(!battle){
    // A cached page can still share existing maps, but cannot prepare a
    // scene its copy of the game does not contain.
    await b.evaluate(()=>{
      const stringify=JSON.stringify
      window.oldPage=true
      JSON.stringify=(value,...args)=>{
        if(window.oldPage&&value?.join&&value.chronoMap===1){
          value={...value}
          delete value.chronoMap
        }
        return stringify(value,...args)
      }
      const status=mpStatus
      mpStatus=(message,error)=>{
        if(error)window.lastError=message
        return status(message,error)
      }
    })
    await card.tap()
    await both(p=>wait(p,()=>mp.players.length===2&&pcSession.chronoMap===false))
    await a.evaluate(()=>selectMap('office2'))
    await both(p=>wait(p,()=>mp.mapName==='辦公室'))
    await a.evaluate(()=>selectMap('chronocat'))
    assert.equal(await a.evaluate(()=>pcLobbyView().mapName),'辦公室')
    // Bypass the local guard to verify the room validates a stale edit too.
    const seq=await a.evaluate(()=>{
      const seq=pcSession.editSeq+1
      mpSend({type:'pcCommand',op:'edit',edits:[{op:'map',seq,value:'chronocat'}]})
      return seq
    })
    await wait(a,n=>pcSession.editSeq===n,seq)
    assert.equal(await desk.evaluate(()=>currentBase),'office2')
    await tap(b,'mpLeave')
    await wait(b,()=>!mp.roomCode&&!pcSession)
    await wait(a,()=>mp.players.length===1&&pcSession.chronoMap)
    await tap(a,'mpRoomMap')
    await a.locator('#mpRoomMapPicker [data-map=chronocat]').tap()
    await wait(a,()=>mp.mapName==='大叮噹')
    await b.evaluate(code=>{window.lastError='';pcEnter(code)},code)
    await wait(b,()=>!pcSession&&window.lastError?.includes('大叮噹'))
    assert.equal(await a.evaluate(()=>mp.players.length),1)
    await b.evaluate(()=>{window.oldPage=false})
    console.log('PASS mixed page versions, shared old map, stale map edit and outdated join rejected')
  }
  await wait(b,code=>Array.from(document.querySelectorAll('.mpRoomCard')).some(node=>
    node.textContent.includes(code)&&node.textContent.includes('大叮噹')),code)
  await card.tap()
  await both(p=>wait(p,()=>mp.players.length===2&&mp.mapName==='大叮噹'&&pcSession.chronoMap))
  await tap(a,'mpStart')
  const peers=[desk,a,b]
  await Promise.all(peers.map(p=>wait(p,fight=>G.multi&&currentBase==='chronocat'&&
    G.phase===(fight?'seekPhase':'hidePhase')&&!!duel===fight,battle)))
  const [server,hostView,guestView]=await Promise.all(peers.map(p=>p.evaluate(state)))
  assert.deepEqual(server.slice(0,2),['chronocat','大叮噹'])
  assert.deepEqual(hostView,server)
  assert.deepEqual(guestView,server)
  console.log('PASS',game,'大叮噹: desktop engine and two portrait phones agree on room, spawns and',server.at(-1).length,'colliders')
  await desk.evaluate(()=>{
    if(duel){duel.kills=[1,0];duelScore()}
    else {mp.phaseEndsAt=mpHostNow()-1;mpCatchUpTimer();mpEndGame(false,'躲的人贏了！','測試局時間到')}
  })
  await both(p=>wait(p,code=>mp.roomCode===code&&mp.phase==='lobby'&&!G.multi&&
    G.phase==='menu'&&mp.mapName==='大叮噹'&&$('mpRoomBox').classList.contains('show'),code))
  await tap(b,'mpLeave')
  await wait(a,()=>mp.players.length===1)
  await tap(a,'mpLeave')
  await both(p=>wait(p,()=>!mp.roomCode&&!pcSession))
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
    const a=await mobile(browser,broker,'Host',{width:390,height:700},errors)
    const b=await mobile(browser,broker,'Guest',{width:320,height:510},errors)
    await play(host.page,a,b,false)
    await play(host.page,a,b,true)
    assert.deepEqual(errors,[])
  }catch(error){
    if(errors.length)console.error(errors)
    throw error
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
