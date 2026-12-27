// Portrait home and room actions with local fixtures only. Run from the project root.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core'),fs=require('node:fs')
;(async()=>{
const b=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
try{
const p=await b.newPage({viewport:{width:360,height:580},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:"block",userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"})
const html=fs.readFileSync('index.html','utf8').replaceAll("new THREE.WebGLRenderer(","new window.NoGpu(")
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
const game=async id=>{
  // The real directory renews active rooms while the user is deciding.
  await p.evaluate(()=>{for(const room of Object.values(mpRooms))room.ts=Date.now()})
  await p.tap('#gameShelf [data-game='+id+']')
}
assert(await p.locator('#gameShelf button:disabled').isVisible())
assert.match(await p.locator('#gameShelf button:disabled').innerText(),/新遊戲\s*敬請期待/)
assert.equal(await p.getAttribute('#gameShelf [data-game=hide]','aria-pressed'),'true')
assert(await p.isVisible('#perfectTitle')&&!await p.isVisible('#killTitle'))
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
    return panel.scrollWidth<=panel.clientWidth+1&&[...document.querySelectorAll('.mpRoomCard,.mpAvaRow,#mpGoChat,#quickMap')].every(el=>{
      const r=el.getBoundingClientRect()
      return r.left>=left&&r.right<=right&&(!el.classList.contains('mpRoomCard')||el.scrollWidth<=el.clientWidth+1)
    })
  }))
  assert(await p.evaluate(()=>$('quickMap').querySelector('img').naturalWidth>0))
  assert((await p.locator('#pcHealth').boundingBox()).y<(await p.locator('#mpCreate').boundingBox()).y)
}
await game('battle')
assert(await p.isVisible('#killTitle')&&!await p.isVisible('#perfectTitle'))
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
assert.equal(await p.locator('#mapChips .mapPick:visible').count(),13)
await game('battle')
assert.equal(await p.locator('#mapChips .mapPick:visible').count(),19)
assert.equal(await p.getAttribute('#catalogShuffle','aria-pressed'),'false')
await game('hide')
assert.equal(await p.getAttribute('#catalogShuffle','aria-pressed'),'true')
await p.tap('nav [data-page="0"]')
await p.evaluate(()=>{
  renderRanks({kind:'hide',page:0,total:4,rows:['小白','湯圓','小傑','阿明'].map((name,i)=>({name,rank:i+1,count:30-i*6}))})
  $('perfectSection').scrollIntoView({block:'start'})
})
await shot('ranks')
await game('battle')
await p.reload()
await p.waitForSelector('#bootCover',{state:'detached',timeout:12000})
assert.equal(await p.getAttribute('#gameShelf [data-game=battle]','aria-pressed'),'true')
assert(await p.isVisible('#killTitle'))
assert.deepEqual(errors,[])
console.log('PASS compact lobby, map thumbnail, room counts, join, rejoin, bot seats, spectate, full, expiry, random map')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
