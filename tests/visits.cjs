// Run node tests/visits.cjs. Uses an isolated topic, disposable identity and separate database.
const {boot,read,openVisits}=require('../server/run.cjs')
const {chromium}=require('playwright-core')
const crypto=require('node:crypto'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const {testKey,namespace,relay}=require('./room-rematch.cjs')
const {kty,x,y,crv}=testKey
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';').replace('duomaomao/pda0916/pc1/',namespace)
// Roster tests exercise the actual lobby and transports without drawing two 3D scenes.
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(').replaceAll('duomaomao/pda0916/',namespace)
const visitFile=path.join(os.tmpdir(),'qa-'+crypto.randomUUID()+'.sqlite')
function checkDurations(){
  // Upgrade a v252 database without changing its key or losing the existing login.
  const {DatabaseSync}=require('node:sqlite'),old=new DatabaseSync(visitFile)
  const salt=crypto.randomBytes(32),id='u0',t=Date.now()-900000
  const key=crypto.createHmac('sha256',salt).update(id).digest('hex')
  old.exec('CREATE TABLE settings(id INTEGER PRIMARY KEY,salt BLOB NOT NULL);CREATE TABLE visits(player TEXT PRIMARY KEY,name TEXT NOT NULL,login INTEGER NOT NULL,seen INTEGER NOT NULL)')
  old.prepare('INSERT INTO settings VALUES(1,?)').run(salt)
  old.prepare('INSERT INTO visits VALUES(?,?,?,?)').run(key,'Before',t,t+6000)
  old.close()
  let db=openVisits(visitFile)
  const lookup=()=>db.page(id,0,t+15000).rows[0]
  const tag=lookup().tag
  assert.equal(typeof tag,'string')
  assert(tag&&tag!==id&&tag!==key)
  assert(!JSON.stringify(lookup()).includes(key))
  assert.equal(lookup().me,1)
  assert.equal(lookup().totalMs,6000)
  const heartbeat=ms=>db.record([{id,name:'After'}],t+ms)
  heartbeat(21000);heartbeat(21000);heartbeat(14000)
  assert.equal(lookup().login,t)
  assert.equal(lookup().totalMs,21000)
  heartbeat(36001)
  assert.equal(lookup().login,t+36001)
  assert.equal(lookup().totalMs,21000)
  heartbeat(41001);db.close()
  db=openVisits(visitFile)
  assert.equal(lookup().tag,tag,'same viewer and player across rename and restart')
  assert.equal(lookup().totalMs,26000)
  assert.equal(db.page(id,0,t+100000).online,0)
  heartbeat(100000);heartbeat(112500)
  assert.equal(lookup().totalMs,38500)
  db.close()
  console.log('PASS migration, duplicate, stale, 15s boundary, offline gap, restart, totals')
}
function checkPages(db,now){
  const page=(n,filter,search)=>db.page('u0',n,now,filter,search)
  const all=page(0),tail=page(1),live=page(0,'online'),away=page(0,'offline')
  assert.equal(all.more,true)
  assert.equal(tail.more,false)
  assert.equal(tail.rows.at(-1).name,'Guest22')
  assert.equal(new Set([...all.rows,...tail.rows].map(p=>p.tag)).size,23)
  assert.deepEqual(live.rows,[all.rows[0]])
  assert.equal(away.rows.length,20)
  assert.equal(away.more,true)
  assert.equal(page(1,'offline').rows.length,2)
  const match=page(0,'offline','eSt22')
  assert.deepEqual(match.rows,[tail.rows.at(-1)])
  assert.equal(match.more,false)
  assert.deepEqual(page(0,'online','Guest22').rows,[])
  for(const result of [live,away,match,page(0,'all','%'),page(0,'all','_')]){
    assert.equal(result.total,23)
    assert.equal(result.online,1)
  }
  for(const literal of ['%','_'])assert.equal(page(0,'all',literal).rows.length,0)
  const other=db.page('u1',0,now,'offline','Guest22').rows[0]
  assert.notEqual(other.tag,match.rows[0].tag,'anonymous tags are scoped to one viewer')
  for(const row of [...all.rows,...tail.rows]){
    assert(row.tag&&!('player' in row)&&!('id' in row))
  }
  const thumbnail='data:image/jpeg;base64,/9j/2Q=='
  db.portrait('u22',thumbnail)
  const photo=(viewer='u0',known=[])=>db.page(viewer,0,now,'offline','Guest22',known).rows[0]
  const saved=photo()
  assert.equal(saved.avatar,thumbnail)
  assert(saved.avatarRev&&saved.avatarRev!==photo('u1').avatarRev)
  const cached=photo('u0',[saved.avatarRev])
  assert.equal(cached.avatarRev,saved.avatarRev)
  assert(!('avatar' in cached),'do not resend unchanged thumbnails')
  db.portrait('u22','https://invalid.invalid/')
  db.portrait('u22','data:image/jpeg;base64,'+'A'.repeat(1800))
  assert.deepEqual(photo(),saved,'reject external and oversized thumbnails')
  db.portrait('u22',null)
  assert.deepEqual(photo(),match.rows[0],'deleting a photo leaves visit times intact')
  console.log('PASS scoped tags, global counts, filters, literal and cross-page search, photo cache and removal')
}
async function checkDetails(a,wait){
  const summaries=a.locator('#onlineNames li button.visitSummary')
  const expanded=a.locator('#onlineNames li:has(button.visitSummary[aria-expanded="true"])')
  assert.equal(await summaries.count(),20)
  assert.equal(await expanded.count(),0)
  const names=summaries.filter({hasText:'Test A'})
  assert.equal(await names.count(),2)
  await names.first().click()
  assert.equal(await expanded.count(),1)
  assert(await expanded.locator('.visitDetail').isVisible())
  assert.equal(await expanded.locator('.visitDetail time').count(),2)
  assert.equal(await expanded.locator('.visitDurations strong').count(),2)
  const snapshot=()=>a.evaluate(()=>{
    const i=[...$('onlineNames').querySelectorAll('li')].findIndex(el=>
      el.querySelector('.visitSummary')?.getAttribute('aria-expanded')==='true')
    const el=$('onlineNames').querySelectorAll('li')[i]
    return {row:visits.data.rows[i],durations:[...el.querySelectorAll('.visitDurations strong')].map(v=>v.textContent),
      times:[...el.querySelectorAll('time')].map(v=>Date.parse(v.dateTime))}
  })
  const before=await snapshot()
  assert(before.row.tag)
  await a.waitForFunction(({tag,seen})=>visits.data?.rows.some(p=>p.tag===tag&&p.seen>seen),
    before.row,{timeout:35000})
  assert.equal(await names.count(),2)
  assert.equal(await expanded.count(),1)
  const after=await snapshot()
  assert.equal(after.row.tag,before.row.tag,'the same player stays open after refresh')
  assert.equal(after.row.login,before.row.login)
  assert(after.times.includes(after.row.login)&&after.times.includes(after.row.seen))
  assert.notDeepEqual(after.times,before.times)
  assert.notDeepEqual(after.durations,before.durations)
  await expanded.locator('.visitSummary').click()
  await wait(()=>!$('onlineNames').querySelector('.visitSummary[aria-expanded="true"]'))
  assert.equal(await a.locator('#onlineNames .visitDetail:visible').count(),0)
}
async function checkControls(a,wait){
  const click=id=>a.locator('#'+id).click()
  const firstPage=()=>wait(()=>visits.data?.page===0&&visits.data.rows.length===20&&
    visits.data.rows.filter(p=>p.name==='Test A').length===2)
  const secondPage=async()=>{
    await click('visitNext')
    await wait(()=>visits.data?.page===1&&visits.data.rows.length===5)
  }
  assert(await a.evaluate(()=>!visits.data.rows.some(p=>p.name==='Guest22')))
  await secondPage()
  const tag=await a.evaluate(()=>visits.data.rows.find(p=>p.name==='Guest22').tag)
  await click('visitSearchBtn')
  const search=a.locator('#visitSearch')
  await search.fill('Guest22')
  await wait(()=>visits.data?.page===0&&visits.data.rows.length===1&&visits.data.rows[0].name==='Guest22')
  assert.deepEqual(await a.evaluate(()=>[visits.data.total,visits.data.online,visits.data.rows[0].tag]),[25,2,tag])
  assert.equal(await a.locator('#onlineNames li.away').count(),1)
  await click('visitSearchClose')
  await firstPage()
  assert.equal(await search.inputValue(),'')
  assert(await search.isHidden())
  await secondPage()
  await click('visitOnline')
  await wait(()=>visits.data?.page===0&&visits.data.rows.length===2&&visits.data.rows.every(p=>p.name==='Test A'))
  assert.equal(await a.locator('#onlineNames li.away').count(),0)
  await click('visitOffline')
  await wait(()=>visits.data?.page===0&&$('onlineNames').querySelectorAll('li.away').length===20)
  await click('visitNext')
  await wait(()=>visits.data?.page===1&&visits.data.rows.length===3)
  await click('visitAll')
  await firstPage()
  console.log('PASS same-name expansion and time refresh, search reset, tab switching and pagination')
}
// Sample a decoded pixel so the test also works with resized/recompressed thumbnails.
function expectPhoto(page,selector,rgb){
  return page.waitForFunction(({selector,rgb})=>{
    const img=document.querySelector(selector)
    if(!img?.complete||!img.naturalWidth)return false
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0,1,1)
    const pixel=ctx.getImageData(0,0,1,1).data
    return rgb.every((v,i)=>Math.abs(pixel[i]-v)<15)
  },{selector,rgb},{timeout:35000,polling:200})
}
async function checkPhotos(a,c){
  const setPhoto=(page,color)=>page.evaluate(color=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=96
    const ctx=canvas.getContext('2d')
    ctx.fillStyle=color
    ctx.fillRect(0,0,96,96)
    mpSetAvatar(canvas.toDataURL('image/jpeg',.72))
  },color)
  await c.locator('#mpChatState').click()
  await c.waitForFunction(()=>visits.data?.rows.filter(p=>p.name==='Test A').length===2)
  const self='#onlineNames li:not(.away):has(em:not([hidden])) .visitIcon'
  const other='#onlineNames li:not(.away):has(em[hidden]) .visitIcon'
  const mine='#mpChatLog .mpChatMsg.mine .mpChatWho img'
  await Promise.all([setPhoto(a,'#f00'),setPhoto(c,'#00f')])
  await Promise.all([
    expectPhoto(a,self+' img',[255,0,0]),expectPhoto(c,other+' img',[255,0,0]),
    expectPhoto(c,self+' img',[0,0,255]),expectPhoto(a,other+' img',[0,0,255])
  ])
  // Seed a local message with the original photo without publishing chat text.
  await a.evaluate(()=>mpChatAdd({id:'avatar-test',from:mpChatId,name:mpName(),avatar:myAvatar,text:'Test',ts:Date.now()}))
  await expectPhoto(a,mine,[255,0,0])
  await setPhoto(a,'#0f0')
  await Promise.all([expectPhoto(a,self+' img',[0,255,0]),expectPhoto(c,other+' img',[0,255,0])])
  await a.evaluate(()=>$('mpAvatarRemove').click())
  await Promise.all([a.locator(self+' svg').waitFor(),c.locator(other+' svg').waitFor()])
  assert.equal(await a.locator(self+' img').count(),0)
  assert.equal(await c.locator(other+' img').count(),0)
  assert.equal(await a.locator('#mpChatLog .mpChatMsg.mine .mpChatText').textContent(),'Test')
  assert.equal(await a.locator(mine).count(),0,'removing a photo clears old messages too')
  await expectPhoto(a,other+' img',[0,0,255])
  await c.locator('#mpChatState').click()
  console.log('PASS same-name mobile and desktop photos, replacement, removal and old chat fallback')
}
async function checkMultiplayer(a,c,wait){
  // Both clients use the disposable host. Count attempted roster requests
  // across an entire refresh interval, including requests sent and cleared.
  await Promise.all([a,c].map(p=>p.locator('nav [data-page="0"]').click()))
  await a.evaluate(()=>{
    const publish=mpChatPublish
    window.pausedRosters=0
    mpChatPublish=(m,...args)=>{
      if(mpLobbyPaused&&['rosterReq','portrait'].includes(m?.kind))window.pausedRosters++
      return publish(m,...args)
    }
    $('mpCreate').click()
  })
  await wait(()=>mp.welcomed&&pcManager()&&mp.roomCode)
  await c.evaluate(code=>mpJoinRoom(code,false),await a.evaluate(()=>mp.roomCode))
  await wait(()=>mp.players.length===2)
  await a.evaluate(()=>$('mpStart').click())
  await wait(()=>G.multi&&mpLobbyPaused&&mp.phase==='hidePhase')
  await a.waitForTimeout(6500)
  assert(await a.evaluate(()=>G.multi&&mpLobbyPaused&&!mpLobbyTimer&&!visits.asked&&
    !visits.request&&!window.pausedRosters))
  await a.evaluate(()=>{
    mpBackToLobbyLocal()
    document.querySelector('nav [data-page="3"]').click()
    if($('onlineRoster').hidden)$('mpChatState').click()
  })
  await wait(()=>!mpLobbyPaused&&mpLobbyTimer&&visits.data?.page===0&&visits.data.total===25)
  console.log('PASS multiplayer pauses roster requests and resumes on return')
}
async function run(){
  // Reject capture code before launching either client, without asking for permission.
  for(const source of [html,lib])assert(!/\b(?:webkit)?getUserMedia\b/i.test(source),'lobby must not request microphone access')
  checkDurations()
  const db=openVisits(visitFile),now=Date.now()-600000
  // Give one offline name a deterministic place on the second page.
  db.record([{name:'Guest22',id:'u22'}],now-5000)
  db.record(Array.from({length:22},(_,i)=>({name:'Guest'+i,id:'u'+i})),now)
  db.record([{id:'u0',name:'Renamed'}],now+5000)
  assert.equal(db.page('u0',0,now+5000).rows[0].login,now)
  db.record([{id:'u0',name:'Renamed'}],now+30000)
  const r=db.page('u0',0,now+30000)
  assert.equal(r.online,1);assert.equal(r.rows[0].login,now+30000);assert.equal(r.rows[0].me,1)
  assert.equal(db.page('u0',1).rows.length,3)
  checkPages(db,now+30000)
  db.close()
  const errors=[],server=relay(errors)
  let host,b
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    const local=html.replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
    assert(local.includes(broker))
    host=await boot({testKey,namespace,visitFile,brokers:[broker],errors})
    await host.page.evaluate(()=>{window.RTCPeerConnection=undefined})
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await host.page.waitForFunction(()=>pcStatus().brokers===1)
    b=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
    async function open(width){
      const p=await b.newPage({viewport:{width,height:760},isMobile:width<600,hasTouch:true})
      await p.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
      p.on('pageerror',e=>host.errors.push(e.message))
      await p.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body:local}):r.request().url().includes('arena.js')?r.fulfill({contentType:'text/javascript',body:lib}):r.abort())
      await p.addInitScript(()=>{
        window.RTCPeerConnection=undefined
        localStorage.setItem('hideSeekName','Test A')
        localStorage.setItem('homeRun.hero.Test A','0')
        localStorage.setItem('homeRun.hero.Test B','0')
        window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
        const raf=window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
      })
      await p.goto('https://localhost/',{timeout:45000})
      const chat=p.locator('#mpChatWrap:visible, #mpChatBody:visible, #mpChatLog:visible, #mpChatInput:visible, #mpChatSend:visible')
      const tab=i=>p.locator('nav [data-page="'+i+'"]').click()
      await tab(1)
      assert(await p.locator('.soloPanel').isVisible())
      assert.equal(await chat.count(),0,'solo must hide the whole chat panel')
      await tab(0)
      if(width<800){
        await p.locator('#quickMap').click()
        assert.equal(await chat.count(),0,'quick map must hide the whole chat panel')
        await p.setViewportSize({width:844,height:390})
        assert(await p.locator('.homeGrid[data-view="2"] #mapSection').isVisible())
        assert.equal(await chat.count(),0,'rotating must not return to multiplayer')
        await p.setViewportSize({width,height:760})
      }
      await tab(1)
      await tab(2)
      assert(await p.locator('#mapSection').isVisible())
      assert.equal(await p.locator('#mapChips .mapPick:visible').count(),14,'only hide-and-seek maps are listed by default')
      assert.equal(await chat.count(),0,'map selection must hide the whole chat panel')
      await tab(0)
      assert.equal(await chat.count(),0,'room list must not duplicate the chat panel')
      await tab(3)
      assert(await p.locator('#lobbyHub #perfectSection').isVisible())
      assert.equal(await chat.count(),5,'records and chat must include the text log, input and send button')
      assert.equal(await p.locator('#voicePanel, #voiceJoin, #voiceMute, #voiceLeave').count(),0,'no voice controls in the lobby')
      return p
    }
    const [a,c]=await Promise.all([open(360),open(1024)])
    const wait=fn=>a.waitForFunction(fn,null,{timeout:35000})
    await wait(()=>pcDirectory&&mpChatPresence.size===2)
    assert(await a.locator('#onlineRoster').isHidden())
    await a.locator('#visitTitle').tap()
    await wait(()=>visits.data?.rows.filter(p=>p.name==='Test A').length===2)
    assert.equal(await a.locator('#mpChatState').getAttribute('aria-expanded'),'true')
    assert.equal(await a.innerText('#visitCount'),'在線 2 人')
    assert(await a.isVisible('#mpChatWrap #mpChatInput'))
    assert.equal(await a.locator('#onlineNames time').count(),40)
    assert.equal(await a.locator('#onlineNames .visitDurations strong').count(),40)
    assert.deepEqual(await a.evaluate(()=>[0,59999,3600000,90061000,360000000].map(visitDuration)),
      ['00:00:00','00:00:59','01:00:00','25:01:01','100:00:00'])
    assert(await a.evaluate(()=>$('onlineNames').scrollWidth<=$('onlineNames').clientWidth))
    await checkDetails(a,wait)
    await checkControls(a,wait)
    await checkPhotos(a,c)
    await c.evaluate(()=>{$('mpName').value='Test B';$('mpName').dispatchEvent(new Event('change'))})
    await wait(()=>visits.data?.rows.some(p=>p.name==='Test B'))
    if(process.env.QA_PNG)await a.locator('#visitPanel').screenshot({path:process.env.QA_PNG})
    await checkMultiplayer(a,c,wait)
    await c.close()
    await a.locator('#visitNext').click()
    await wait(()=>visits.data?.page===1&&visits.data.rows.length===5)
    await a.locator('#visitPrev').click()
    await wait(()=>visits.data?.page===0&&visits.data.online===1&&$('onlineNames').querySelector('.away')?.textContent.includes('Test B'))
    await expectPhoto(a,'#onlineNames li.away .visitIcon img',[0,0,255])
    assert(await a.evaluate(()=>$('onlineNames').querySelector('.away .visitDurations').textContent.includes('上次時長')))
    assert(await a.evaluate(()=>visits.data.rows.every(p=>p.totalMs>=p.seen-p.login)))
    await a.evaluate(()=>startSoloBattle(false))
    await wait(()=>mpLobbyPaused&&duel&&duelReady())
    await a.waitForTimeout(6500)
    assert(await a.evaluate(()=>!visits.asked&&!mpLobbyTimer))
    await a.evaluate(()=>{leaveSoloBattle();document.querySelector('nav [data-page="3"]').click()})
    await wait(()=>visits.data?.online===1)
    assert.deepEqual(host.errors,[])
    console.log('PASS persistence, same names, rename, live/offline, paging, pause and return')
  }finally{
    await b?.close()
    await host?.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{for(const ext of ['','-wal','-shm'])fs.rmSync(visitFile+ext,{force:true})})
