// Run node tests/solo-maps.cjs. Local touch controls, no public rooms.
const run=require('./grenade.cjs')
const assert=require('node:assert/strict')
function hooks(){
  return {
    state:()=>({
      view:document.querySelector('.homeGrid').dataset.view,
      room:mp.roomCode,roomMap:mp.mapName,
      players:mp.players.length,bots:mp.players.filter(p=>p.bot).map(p=>p.slot)
    }),
    // Replace only the connection handshake. Use the real Create, room,
    // empty slot, team, map and start controls with an isolated host.
    localRoom:()=>{
      pcEnter=()=>{
        Object.assign(mp,{myId:'a',hostId:'a',isHost:true,welcomed:true,phase:'lobby',
          transport:'test',roomCode:'2468',battle:homeBattle(),shuffleMap:homeShuffle(),
          players:[{id:'a',host:true,slot:0,name:mpName(),style:myStyle}]})
        mpSetSeekerIds(['a'])
        useHostMap(homeMapId())
        mpShowRoomBox()
        renderMpPlayers()
      }
    },
    // Set up a different kind of room without exposing a game switch in its lobby.
    switchMode:on=>{duelChoice(on);adoptHomeGame(on);renderMpPlayers();mpBroadcast(mpLobbyMsg())},
    host:epoch=>{
      const start=mpHostStart
      try{
        mpHostStart=()=>{}
        testNet.setup({host:true,map:'home',epoch})
        selectMap('harbor')
      }finally{mpHostStart=start}
    }
  }
}
async function scenario({pages,a,b,send,epoch,both}){
  const p=pages[0],tap=(sel,page=p)=>page.locator(sel).tap({timeout:12000})
  const tab=(i,page=p)=>tap('nav [data-page="'+i+'"]',page)
  const choice=id=>'#mpRoomMapPicker button[data-map="'+id+'"]'
  const game=async key=>{
    const before=(await a('state')).view
    await tap('#gameShelf button[data-game="'+key+'"]')
    assert.equal((await a('state')).view,before,'selecting a game must keep the active tab')
    assert(await p.isHidden('nav [data-page="1"]')&&await p.isHidden('.soloPanel'))
  }
  const filter=key=>'#mapFilters [data-filter="'+key+'"]'
  const card=id=>'#mapChips [data-map="'+id+'"]'
  const visible=()=>p.locator('#mapChips button:visible').count()
  async function returned(name){
    assert.equal((await a('state')).view,'0','catalog selection must open multiplayer')
    assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
    assert(await p.isVisible('#mpCreate'))
    assert.equal(await p.innerText('#quickMap strong'),name)
    assert.equal(await visible(),0)
    assert(!(await a('state')).room,'selecting a map must not create a room')
  }
  for(const page of pages)await page.locator('#bootCover').waitFor({state:'detached'})
  await game('hide')
  await tap('#quickMap')
  await tap(card('office2'))
  await returned('辦公室')
  await game('battle')
  await tab(2)
  await tap(card('park'))
  await returned('雨林遺跡')
  await p.evaluate(()=>{localStorage.setItem('hideSeekName','Test a');localStorage.setItem('homeRun.hero.Test a','0')})
  await p.reload()
  await p.locator('#bootCover').waitFor({state:'detached'})
  await returned('雨林遺跡')
  await game('hide')
  await returned('辦公室')
  await tab(2)
  assert.equal(await p.getAttribute(card('office2'),'aria-pressed'),'true')
  await game('battle')
  assert.equal(await p.getAttribute(card('park'),'aria-pressed'),'true')
  assert.equal(await visible(),20)
  await game('hide')
  assert.equal(await visible(),14)
  assert(await p.locator(card('chronocat')).isVisible())
  assert.match(await p.locator(card('chronocat')).textContent(),/大叮噹.*大雄的書房.*水管空地.*時光隧道/)
  assert(await p.locator(card('market')).isHidden())
  await game('battle')
  assert.equal(await visible(),20)
  // Old room announcements and invitations contain display names, while
  // loadouts, stage progress and artwork must keep the original map IDs.
  const renamed=[
    [10,'chronocat','小叮噹','大叮噹'],
    [11,'marvelhq','漫威總部','英雄總部'],
    [12,'marvelcity','漫威城市','英雄城市'],
    [13,'marvelspace','漫威太空站','英雄太空站'],
    [14,'vale','寶可夢道館','小神奇寶貝道館'],
    [15,'onepiece','海賊王','海盜王'],
    [19,'mugen','鬼滅之刃・無限列車','魔鬼城・無限列車','無限列車'],
    [20,'infinity','鬼滅之刃・無限城','魔鬼城・無限城','無限城']
  ]
  for(const [n,id,old,title,stage=title] of renamed){
    assert((await p.locator(card(id)).innerText()).includes(title),id)
    assert.deepEqual(await p.evaluate(([n,old,title])=>[
      fieldByName(old)?.id,fieldByName(title)?.id,mapDisplayName(old),
      runSoloData.courses[n].slice(0,2)
    ],[n,old,title]),[id,id,title,[id,stage]])
  }
  console.log('PASS renamed map cards, adventure names and legacy room labels',renamed.length)
  assert.equal(new Set(await p.locator('#mapChips button').evaluateAll(nodes=>nodes.map(n=>n.dataset.map))).size,20)
  assert.equal(await p.locator('#mapChips img').count(),20)
  // Each theme should have its own offline poster in both the catalog and picker.
  const posters=new Set()
  for(const id of ['vale','onepiece','infinity','marvelhq','marvelcity','marvelspace','budokai','sanctuary','mugen','hunter','chronocat']){
    const img=p.locator(card(id)+' img')
    await img.evaluate(el=>el.decode())
    if(id==='chronocat'&&process.env.SOLO_MAP_PREVIEW)
      await p.locator(card(id)).screenshot({path:process.env.SOLO_MAP_PREVIEW})
    const src=await img.getAttribute('src')
    assert(src.startsWith('data:image/'))
    posters.add(src)
  }
  assert.equal(posters.size,11)
  for(const [key,n] of [['general',14],['battle',6],['all',20],['battle',6]]){
    await tap(filter(key))
    assert.equal(await visible(),n)
    assert.equal(await p.locator(filter(key)).getAttribute('aria-pressed'),'true')
  }
  await tap(card('market'))
  await returned('鐘樓小鎮')
  assert.equal(await p.locator(card('market')).getAttribute('aria-pressed'),'true')
  await tap('#quickMap')
  await tap('#catalogShuffle')
  await returned('隨機地圖')
  await game('hide')
  await returned('辦公室')
  await game('battle')
  await returned('隨機地圖')
  await tap('#quickMap')
  await tap(card('market')+' img')
  await returned('鐘樓小鎮')
  await game('hide')
  await tab(2)
  await tap('#catalogShuffle')
  await returned('隨機地圖')
  await tab(2)
  await tap(card('home')+' img')
  await returned('我家')
  await tap('#quickMap')
  await tap(card('office2'))
  await returned('辦公室')
  await game('battle')
  await returned('鐘樓小鎮')
  await tab(2)
  assert.equal(await visible(),20)
  console.log('PASS catalog returns to multiplayer, fixed and random picks, filters and separate game choices')
  // Exercise every draw bucket instead of hoping the new map comes up.
  assert.deepEqual(await p.evaluate(()=>{
    const random=Math.random
    try{
      return [false,true].map(battle=>{
        const count=battle?20:14,draws=new Set()
        for(let i=0;i<count;i++){
          Math.random=()=>(i+.5)/count
          draws.add(drawMap(battle,null))
          if(drawMap(battle,'chronocat')==='chronocat')throw Error('Repeated the previous map')
        }
        return [draws.size,draws.has('chronocat')]
      })
    }finally{Math.random=random}
  }),[[14,true],[20,true]])
  // A player can create a room alone, add a bot and start either game.
  await tab(0)
  await a('localRoom')
  for(const [mode,id,name] of [['hide','office2','辦公室'],['battle','market','鐘樓小鎮']]){
    await game(mode)
    await returned(name)
    assert(await p.isVisible('#mpBotHint'))
    await tap('#mpCreate')
    await p.locator('#mpRoomBox.show').waitFor()
    assert.equal((await a('state')).players,1)
    assert.equal(await p.innerText('#mpRoomMapName'),name)
    assert(await p.isDisabled('#mpStart'))
    assert.equal(await p.locator('#mpPlayers button.mpEmpty').count(),7)
    await tap('#mpPlayers button.mpEmpty[aria-label*="第 4 格"]')
    assert.deepEqual((await a('state')).bots,[3])
    assert(await p.isEnabled('#mpStart'))
    assert.match(await p.innerText('#mpStart'),/1 位電腦/)
    await tap('#mpRoomMap')
    assert.equal(await p.locator('#mpRoomMapPicker button').count(),mode==='battle'?21:15)
    assert.equal(await p.getAttribute(choice(id),'aria-pressed'),'true')
    assert.equal(await p.locator('#mpRoomMapPicker .bigFields').count(),mode==='battle'?1:0)
    assert(await p.evaluate(()=>[...document.querySelectorAll('#mpRoomMapPicker [data-map] img')].every(img=>{
      const id=img.closest('[data-map]').dataset.map
      return img.src===document.querySelector('#mapChips [data-map="'+id+'"] img').src
    })))
    await tap('#mpRoomMapPicker .randomMap')
    assert(await p.isHidden('#mpRoomMapPicker'))
    assert.match(await p.innerText('#mpRoomMapName'),/隨機/)
    await tap('#mpStart')
    await p.waitForFunction(()=>G.multi&&mp.phase!=='lobby')
    assert.equal(await p.evaluate(()=>!!duel),mode==='battle')
    assert.notEqual(await p.evaluate(()=>currentBase),id)
    if(mode==='hide')assert(await p.evaluate(()=>!battleOnly(currentBase)))
    await p.evaluate(()=>mpBackToLobbyLocal())
    await p.locator('#mpCreate').waitFor()
  }
  console.log('PASS single host starts either multiplayer game with a bot and a random room map')
  await b('setup',{host:false,map:'home',epoch})
  await a('host',epoch)
  await send(a,b)
  await both('drain')
  await tab(0)
  assert(await pages[1].isDisabled('#mpRoomMap'))
  assert.equal(await pages[1].locator('#mpPlayers button.mpEmpty').count(),0)
  await tap('#mpRoomMap')
  await tap(choice('park'))
  assert(await p.isHidden('#mpRoomMapPicker'))
  assert.equal((await a('state')).view,'0')
  await send(a,b)
  assert.equal(await pages[1].innerText('#mpRoomMapName'),'雨林遺跡')
  await tab(2,pages[1])
  assert.equal(await pages[1].locator('#mapChips button:visible:disabled').count(),20)
  await a('switchMode',false)
  await send(a,b)
  await tab(2)
  assert.equal(await p.locator('#mapChips button:visible:enabled').count(),14)
  assert(await p.locator(card('market')).isDisabled())
  await tap(card('chronocat'))
  await send(a,b)
  assert.equal((await a('state')).roomMap,'大叮噹')
  assert.equal((await b('state')).roomMap,'大叮噹')
  await tab(2)
  await a('switchMode',true)
  await send(a,b)
  assert.equal(await p.locator('#mapChips button:visible:enabled').count(),20)
  assert(await p.locator(card('chronocat')).isEnabled())
  assert(await pages[1].locator('#catalogShuffle').isDisabled())
  await tap('#catalogShuffle')
  assert.match(await p.locator('#mpRoomMapName').textContent(),/隨機/)
  await send(a,b)
  assert.match(await pages[1].locator('#mpRoomMapName').textContent(),/隨機/)
  assert.equal(await pages[1].locator('#catalogShuffle').getAttribute('aria-pressed'),'true')
  await tab(2)
  await tap(card('canyon'))
  assert.equal((await a('state')).roomMap,'黃沙古城')
  await send(a,b)
  assert.equal((await b('state')).roomMap,'黃沙古城')
  assert.equal(await pages[1].locator('#mpRoomMapName').textContent(),'黃沙古城')
  assert.equal(await pages[1].locator('#catalogShuffle').getAttribute('aria-pressed'),'false')
  await both('drain')
  console.log('PASS guest read-only, host mode limits, host selection synced')
}
run(hooks,scenario).catch(err=>{console.error(err);process.exitCode=1})
