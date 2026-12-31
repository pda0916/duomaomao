// Portrait home and room actions with local fixtures only. Run from the project root.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core'),fs=require('node:fs')
;(async()=>{
const b=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
try{
const p=await b.newPage({viewport:{width:360,height:580},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:"block",userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"})
const html=require('./partial-lobby.cjs')().replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
await p.route('**/*',r=>r.request().url()==="https://localhost/"?r.fulfill({body:html,contentType:'text/html;charset=utf-8'}):r.abort())
await p.addInitScript(()=>{
 window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement("canvas")}render(){}setSize(){}setPixelRatio(){}}
 const raf=requestAnimationFrame.bind(window)
 window.requestAnimationFrame=f=>f.name==="animate"?0:raf(f)
 window.WebSocket=class{constructor(){this.readyState=3}close(){}}
})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.goto('https://localhost/',{timeout:35000})
await p.waitForSelector('#bootCover',{state:'detached',timeout:12000})
const checkRoomEntry=async()=>{
  assert.equal(await p.getAttribute('.homeGrid','data-view'),'0')
  assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
  assert(await p.isVisible('#mpCreate'))
  assert(await p.isHidden('nav [data-page="1"]')&&await p.isHidden('.soloPanel'))
}
await checkRoomEntry()
const shot=async id=>{
 if(process.env.HOME_SHOTS)await p.screenshot({path:process.env.HOME_SHOTS+id+'.png'})
}
await p.evaluate(()=>{
  clearInterval(mpLobbyTimer)
  $('mpName').value='小白'
  $('pcHealth').textContent='● 伺服器在線'
  $('pcHealth').style.color='#89f3d1'
  $('arenaWait').hidden=true
  window.mockRoom=(name,id,players,battle=false,phase="lobby")=>({
    hostName:name,seekerName:'小鬼',players,phase,mapName:stationMaps[id].name,battle,ts:Date.now()
  })
  mpRooms={'2356':mockRoom('小湯圓','onepiece',3),'6284':mockRoom('阿傑','yangmei',5),'4421':mockRoom('小林','market',4,true)}
  mpRenderRoomList()
  window.joined=[]
  mpJoinRoom=code=>joined.push(code)
  $('mpChatLog').dispatchEvent(new CustomEvent('chatincoming',{detail:3}))
})
const cards=p.locator('.mpRoomCard')
const hub=p.locator('nav [data-page="3"]')
const checkPresence=async()=>{
  assert.equal(await p.locator('#lobbyHub > section:first-child').getAttribute('id'),'visitPanel')
  assert.equal(await p.locator('#lobbyHub > section:last-child').getAttribute('id'),'mpChatWrap')
  assert(await p.isVisible('#visitPanel #mpChatState'))
  assert.equal(await p.innerText('#visitTitle'),'玩家上線紀錄')
  assert.equal(await p.locator('#visitPanel #onlineRoster').count(),1)
  assert.equal(await p.locator('#mpChatWrap :is(#mpChatState,#onlineRoster,#visitCount)').count(),0)
  assert(await p.locator('#visitPanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
    el.getBoundingClientRect().bottom<=document.getElementById('perfectSection').getBoundingClientRect().top))
}
const checkHub=async battle=>{
  await hub.tap()
  for(const id of ['perfectSection','myBook','mpChatWrap','rankPanel'])assert(await p.isVisible('#lobbyHub #'+id))
  await checkPresence()
  assert(!await p.isVisible('#hubAdventure'))
  assert.equal(await p.isVisible('#killTitle'),battle)
  assert.equal(await p.isVisible('#perfectTitle'),!battle)
  assert(!await p.isVisible('#mpSection'))
  await shot(battle?'hub-battle':'hub-hide')
}
const game=async id=>{
  // The real directory renews active rooms while the user is deciding.
  await p.evaluate(()=>{for(const room of Object.values(mpRooms))room.ts=Date.now()})
  await p.tap('#gameShelf [data-game='+id+']')
}
assert(await p.locator('#adventureEntry').isEnabled())
assert.match(await p.locator('#adventureEntry').innerText(),/小白大冒險\s*1-1\s*我家/)
assert.equal(await p.getAttribute('#gameShelf [data-game=hide]','aria-pressed'),'true')
assert.equal(await hub.getAttribute('aria-controls'),'lobbyHub')
assert.match(await hub.textContent(),/紀錄.*聊天/)
assert.equal(await hub.getAttribute('data-unread'),'3')
assert(!await p.isVisible('#lobbyHub'))
assert.equal(await p.locator('#nearbyPanel,#wifiWait,#wifiSwitch').count(),0)
for(const [width,height,visible] of [[320,510,1],[360,580,2],[390,675,2]]){
  await p.setViewportSize({width,height})
  await p.waitForTimeout(180)
  const pos=await cards.nth(visible-1).boundingBox()
  console.log(width,height,pos)
  await shot('home-'+width)
  assert(pos&&pos.y+pos.height<=height)
  assert.equal(await p.textContent('#mpRoomCount'),'（2）')
  assert(await p.evaluate(()=>{
    const panel=$('mpSection')
    const {left,right}=panel.getBoundingClientRect()
    const nav=document.querySelector('.homeGrid nav')
    return nav.scrollWidth<=nav.clientWidth+1&&panel.scrollWidth<=panel.clientWidth+1&&[...document.querySelectorAll('.mpRoomCard,.mpAvaRow,#quickMap')].every(el=>{
      const r=el.getBoundingClientRect()
      return r.left>=left&&r.right<=right&&(!el.classList.contains('mpRoomCard')||el.scrollWidth<=el.clientWidth+1)
    })
  }))
  assert(await p.evaluate(()=>$('quickMap').querySelector('img').naturalWidth>0))
  assert((await p.locator('#pcHealth').boundingBox()).y<(await p.locator('#mpCreate').boundingBox()).y)
}
await game('battle')
await checkRoomEntry()
assert(!await p.isVisible('#lobbyHub'))
assert.equal(await p.textContent('#mpRoomCount'),'（1）')
assert.equal(await cards.count(),1)
assert.match(await cards.first().innerText(),/小林/)
await shot('battle')
assert.equal(await p.inputValue('#mpName'),'小白')
assert.equal(await p.evaluate(()=>localStorage.lobbyGame),'battle')
await game('hide')
assert((await cards.first().innerText()).includes('小湯圓'))
assert(!(await cards.first().innerText()).includes('小鬼'))
await cards.first().tap()
assert.deepEqual(await p.evaluate(()=>joined),['2356'])
await p.evaluate(()=>{
  const room=mockRoom
  mpRooms={
    '1111':room('全滿','home',8),
    '2222':room('小小小小小小小小小小小小','infinity',4,true,'seekPhase'),
    '3333':{...room('彩色貓','office2',8),members:[{bot:true}]},
    '4444':room('阿森','marvelhq',4,false,'seekPhase'),
    '5555':room('藍色貓','home',8,true,'seekPhase'),
    '6666':room('已結束','home',1,false,'end'),
    '7777':{...room('已過期','home',1),ts:Date.now()-15000}
  }
  localStorage.setItem('pcRejoin',JSON.stringify({code:'5555',pass:'local-test',ts:Date.now()}))
  mpRenderRoomList()
})
await shot('states')
const actions=()=>cards.evaluateAll(list=>list.map(b=>b.querySelector('.mpRoomCardTag').firstChild.nodeValue))
assert.equal(await p.textContent('#mpRoomCount'),'（2）')
assert.deepEqual(await actions(),['加入 ›','躲藏 ›','已滿'])
assert(await cards.last().isDisabled())
assert((await cards.first().innerText()).includes('電腦讓位'))
await game('battle')
assert.deepEqual(await actions(),['重連 ›','觀戰 ›'])
assert.equal(await p.textContent('#mpRoomCount'),'（1）')
await game('hide')
assert(await p.evaluate(()=>{const el=document.querySelector('.mpRoomCard');mpRenderRoomList();return el===document.querySelector('.mpRoomCard')}))
await p.evaluate(()=>{
  mpRooms={};mpRenderRoomList()
  shuffleMaps.classic=true;renderMapChips()
})
assert.equal(await p.textContent('#mpRoomCount'),'（0）')
assert.equal(await p.textContent('#quickMap strong'),'隨機地圖')
await p.tap('#quickMap')
assert.equal(await p.getAttribute('.homeGrid','data-view'),'2')
assert.equal(await p.locator('#mapChips .mapPick:visible').count(),14)
assert.equal(await p.locator('#mapChips .mapPick[data-map=chronocat]').isVisible(),true)
await game('battle')
assert.equal(await p.locator('#mapChips .mapPick:visible').count(),20)
assert.equal(await p.getAttribute('#catalogShuffle','aria-pressed'),'false')
await game('hide')
assert.equal(await p.getAttribute('#catalogShuffle','aria-pressed'),'true')
await checkHub(false)
await p.evaluate(()=>{
  mpEnsureName()
  runSoloData.save({won:true,stars:10,seconds:43.2,bestFlag:5000,treasure:true},1)
  runSoloData.save({won:true,stars:8,seconds:62.3,bestFlag:3000},2)
  runSoloData.save({won:true,stars:7,seconds:82.4,bestFlag:1000},3)
  runSoloData.save({stars:5},4)
})
await game('adventure')
assert.equal(await p.getAttribute('.homeGrid','data-view'),'3')
assert(await p.isVisible('#hubAdventure'))
assert(await p.isVisible('#rankPanel'))
assert.equal(await p.innerText('#rankTitle'),'小白大冒險排行榜')
assert.equal(await p.evaluate(()=>ranks.board),'adventure')
assert(!await p.isVisible('#clearedCourses'))
await p.tap('#clearedDetails summary')
await p.locator('#clearedCourses li').first().waitFor({state:'visible'})
assert.equal(await p.locator('#clearedCourses li').count(),3)
assert.equal(await p.innerText('#hubStars'),'25')
assert.equal(await p.innerText('#hubClears'),'3 / 20')
assert.equal(await p.locator('#clearedCourses .scoreScene img').count(),3)
assert.equal(await p.locator('#clearedCourses .scoreCourse .star').first().innerText(),'10/120')
assert.match(await p.locator('#clearedCourses li').first().getAttribute('aria-label'),/我家.*10\/120.*寶箱/)
assert.equal(await p.locator('#hubClearBar').evaluate(el=>el.style.getPropertyValue('--score')),'15%')
assert.doesNotMatch(await p.innerText('#hubAdventure'),/[\u4e00-\u9fff]/)
await p.tap('#clearedDetails summary')
await checkPresence()
await shot('hub-adventure')
// Use the real refresh, page and reply handlers without opening a connection.
const me={rank:11,name:'小白',count:3,stars:25}
const leaders=['十二個字的暱稱也要看得清','湯圓','小傑','阿明','小藍','咪咪','糯米','彩色貓','小宇','跳跳']
  .map((name,i)=>({name,rank:i+1,count:20-i,stars:2400-i*120}))
const rankReply=async(button,page,rows,total)=>{
  const sent=await p.evaluate(({button,page,rows,total,me})=>{
    const old=[window.Arena,pcInbox,mpChatAnyReady,mpChatPublish]
    let message
    try{
      window.Arena??={root:'fixture/',random:()=>crypto.randomUUID().replaceAll('-','')}
      pcInbox='fixture/inbox'
      mpChatAnyReady=()=>true
      mpChatPublish=m=>{message=m;return 1}
      ranks.visible=true
      $(button).click()
      if(message)receiveRanks({kind:'rankPage',request:message.request,
        result:{kind:'adventure',page,total,rows,me}})
      return message
    }finally{[window.Arena,pcInbox,mpChatAnyReady,mpChatPublish]=old}
  },{button,page,rows,total,me:total?me:null})
  assert.deepEqual([sent.kind,sent.board,sent.name,sent.page],['rankReq','adventure',me.name,page])
  return sent.request
}
const firstRequest=await rankReply('rankRefresh',0,leaders,11)
const adventurers=p.locator('#adventureList .rankRow')
assert.equal(await adventurers.count(),10)
assert.match(await adventurers.first().textContent(),/十二個字的暱稱也要看得清/)
assert.match(await adventurers.first().locator('.rankValue').textContent(),/20/)
assert.match(await adventurers.first().locator('.rankStars').textContent(),/2,?400/)
assert.equal(await p.innerText('#adventureMine'),'#11')
assert.equal(await p.getAttribute('#adventureMine','aria-label'),'第 11 名')
assert.equal(await p.locator('#adventureList .rankMeter').count(),10)
assert.equal(await adventurers.first().evaluate(el=>el.style.getPropertyValue('--score')),'100%')
assert(await p.isDisabled('#rankPrev'))
for(const [width,height] of [[320,510],[390,675]]){
  await p.setViewportSize({width,height})
  await p.evaluate(()=>$('rankPanel').scrollIntoView({block:'start'}))
  assert(await p.locator('#rankPanel,.rankHead,#adventureList .rankRow').evaluateAll(
    els=>els.every(el=>el.scrollWidth<=el.clientWidth+1)))
  await shot('ranks-adventure-'+width)
}
await rankReply('rankNext',1,[me],11)
await p.evaluate(request=>receiveRanks({kind:'rankPage',request,
  result:{kind:'adventure',page:0,total:0,rows:[],me:null}}),firstRequest)
assert.equal(await adventurers.count(),1)
assert.match(await p.textContent('#adventureList .isMe'),/小白.*3.*25/)
assert.equal(await p.innerText('#rankPage'),'2 / 2')
assert(await p.isDisabled('#rankNext'))
await p.evaluate(()=>$('perfectSection').scrollIntoView({block:'start'}))
await shot('ranks-adventure-mine')
await rankReply('rankPrev',0,[],0)
assert.equal(await adventurers.count(),0)
assert(!await p.isVisible('#rankPages'))
assert.equal(await p.innerText('#adventureMine'),'—')
assert.equal(await p.getAttribute('#adventureMine','aria-label'),'尚未上榜')
await shot('ranks-adventure-empty')
await game('hide')
assert(!await p.isVisible('#adventureMine'))
assert(!await p.isVisible('#adventureList'))
assert.equal(await p.evaluate(()=>ranks.board),'hide')
assert.equal(await p.innerText('#rankTitle'),'累計戰績排行榜')
await p.evaluate(()=>{
  renderRanks({kind:'hide',page:0,total:4,rows:['小白','湯圓','小傑','阿明'].map((name,i)=>({name,rank:i+1,count:30-i*6}))})
  $('rankPanel').scrollIntoView({block:'start'})
})
await shot('ranks')
await game('battle')
await p.reload()
await p.waitForSelector('#bootCover',{state:'detached',timeout:12000})
assert.equal(await p.getAttribute('#gameShelf [data-game=battle]','aria-pressed'),'true')
await checkRoomEntry()
await checkHub(true)
assert.deepEqual(errors,[])
console.log('PASS compact lobby, map thumbnail, rooms, game switches, adventure ranks, paging and personal clears')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
