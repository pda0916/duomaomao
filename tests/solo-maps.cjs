// Run node tests/solo-maps.cjs. Local touch controls with two isolated players.
const run=require('./grenade.cjs')
const assert=require('node:assert/strict')
function hooks(){
  return {
    home:()=>goMenu(),
    state:()=>({
      view:document.querySelector('.homeGrid').dataset.view,
      rounded:player.ghost.scale.x>1,paintable:player.head.children[0].material===paintParts.head.material,
      current:currentBase,mode:G.mode,classic:$('classicMapName').textContent,
      battle:$('soloMapName').textContent,room:mp.roomCode,roomMap:mp.mapName,roomBattle:!!mp.battle
    }),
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
  const choice=(mode,id)=>'#'+mode+'MapPicker button[data-map="'+id+'"]'
  const classic='#classicMapChange',battle='#soloMapChange'
  const game=async key=>{
    const before=(await a('state')).view
    await tap('#gameShelf button[data-game="'+key+'"]')
    assert.equal((await a('state')).view,before,'selecting a game must keep the active tab')
    if(before==='1'){
      assert.equal(await p.locator(classic).isVisible(),key==='hide')
      assert.equal(await p.locator(battle).isVisible(),key==='battle')
    }
  }
  await tab(1)
  await game('hide')
  await tap(classic)
  await tap('#classicMapPicker .randomMap')
  assert.match((await a('state')).classic,/隨機/)
  await tap(classic)
  assert.equal(await p.locator('#classicMapPicker button').count(),15)
  assert.equal(await p.locator('#classicMapPicker .bigFields').count(),0)
  assert.equal(await p.locator(classic).getAttribute('aria-expanded'),'true')
  assert.equal((await a('state')).view,'1')
  await tap(choice('classic','chronocat'))
  assert.equal((await a('state')).classic,'小叮噹')
  assert(await p.locator('#classicMapPicker').isHidden())
  await game('battle')
  await tap(battle)
  assert.equal(await p.locator('#soloMapPicker button').count(),21)
  await tap(choice('solo','chronocat'))
  assert.equal((await a('state')).battle,'小叮噹')
  await tap(battle)
  await tap(choice('solo','park'))
  await game('hide')
  await tap(classic)
  await tap(choice('classic','office2'))
  const chosen=await a('state')
  assert.equal(chosen.view,'1')
  assert.equal(chosen.classic,'辦公室')
  assert.equal(chosen.battle,'雨林遺跡')
  assert(await p.locator('#classicMapPicker').isHidden())
  await p.evaluate(()=>localStorage.setItem('hideSeekName','Test a'))
  await p.reload()
  await tab(1)
  const saved=await a('state')
  assert.equal(saved.classic,chosen.classic);assert.equal(saved.battle,chosen.battle)
  await tap(classic)
  assert.equal(await p.locator(choice('classic','office2')).getAttribute('aria-pressed'),'true')
  await game('battle')
  await tap(battle)
  assert(await p.locator('#classicMapPicker').isHidden())
  await tab(2)
  assert.equal((await a('state')).view,'2')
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
  assert.equal(await visible(),20)
  await game('hide')
  assert.equal(await visible(),14)
  assert(await p.locator(card('chronocat')).isVisible())
  assert.match(await p.locator(card('chronocat')).textContent(),/小叮噹.*大雄的書房.*水管空地.*時光隧道/)
  assert(await p.locator(card('market')).isHidden())
  await game('battle')
  assert.equal(await visible(),20)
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
    assert.equal(src,await p.locator(choice('solo',id)+' img').getAttribute('src'))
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
  assert.equal((await a('state')).battle,'鐘樓小鎮')
  assert.equal((await a('state')).classic,'辦公室')
  await tap('#quickMap')
  await tap('#catalogShuffle')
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
  await tab(1)
  assert(await p.locator('#soloMapPicker').isHidden())
  await game('hide')
  for(const [btn,mode] of [['#btnHideMode','hide'],['#btnSeekMode','seek']]){
    await tap(btn)
    const state=await a('state')
    assert(!state.rounded&&state.paintable)
    assert.equal(state.current,'office2');assert.equal(state.mode,mode)
    await a('home')
  }
  console.log('PASS inline pickers, saved selections, separate map page and both classic roles')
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
  await tap(classic)
  await tap('#classicMapPicker .randomMap')
  let prev=(await a('state')).current
  for(const btn of ['#btnSeekMode','#btnHideMode']){
    await tap(btn)
    const next=(await a('state')).current
    assert.notEqual(next,prev)
    assert(await p.evaluate(()=>!battleOnly(currentBase)))
    prev=next
    await a('home')
  }
  await game('battle')
  await tap(battle)
  await tap('#soloMapPicker .randomMap')
  for(const btn of ['#soloGhost','#soloHuman']){
    await tap(btn)
    await p.waitForFunction(()=>mp.soloBattle&&duel)
    const next=(await a('state')).current
    assert.notEqual(next,prev)
    prev=next
    await p.evaluate(()=>{leaveSoloBattle();goMenu()})
  }
  console.log('PASS random map picks, both solo modes and roles')
  await b('setup',{host:false,map:'home',epoch})
  await a('host',epoch)
  await send(a,b)
  await both('drain')
  await tab(2,pages[1])
  assert.equal(await pages[1].locator('#mapChips button:visible:disabled').count(),20)
  await a('switchMode',false)
  await send(a,b)
  await tab(2)
  assert.equal(await p.locator('#mapChips button:visible:enabled').count(),14)
  assert(await p.locator(card('market')).isDisabled())
  await tap(card('chronocat'))
  await send(a,b)
  assert.equal((await a('state')).roomMap,'小叮噹')
  assert.equal((await b('state')).roomMap,'小叮噹')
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
  await a('switchMode',false)
  await send(a,b)
  await both('drain')
  const before=await both('state')
  assert(before.every(s=>!s.roomBattle&&s.roomMap===before[0].roomMap))
  for(const [i,page] of pages.entries()){
    await tab(1,page)
    await tap(classic,page)
    await tap(choice('classic','vale'),page)
    const now=await (i?b:a)('state')
    assert.equal(now.view,'1')
    for(const key of ['room','roomMap','current'])assert.equal(now[key],before[i][key],key)
    assert(!((await (i?b:a)('drain')).some(m=>m.type==='lobby'||m.type==='pcCommand')))
    await tap('#btnHideMode',page)
    const playing=await (i?b:a)('state')
    assert.equal(playing.current,'vale')
    assert(playing.rounded&&playing.paintable)
  }
  console.log('PASS host and guest change solo maps locally, selection applies after leaving room')
}
run(hooks,scenario).catch(err=>{console.error(err);process.exitCode=1})
