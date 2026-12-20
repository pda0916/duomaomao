// Run node tests/solo-maps.cjs. Local touch controls with two isolated players.
const run=require('./grenade.cjs')
const assert=require('node:assert/strict')
function hooks(){
  return {
    home:()=>goMenu(),
    state:()=>({
      view:document.querySelector('.homeGrid').dataset.view,
      current:currentBase,mode:G.mode,classic:$('classicMapName').textContent,
      battle:$('soloMapName').textContent,room:mp.roomCode,roomMap:mp.mapName
    }),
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
  await tab(1)
  await tap(classic)
  assert.equal(await p.locator('#classicMapPicker button').count(),9)
  assert.equal(await p.locator('#classicMapPicker .bigFields').count(),0)
  assert.equal(await p.locator(classic).getAttribute('aria-expanded'),'true')
  assert.equal((await a('state')).view,'1')
  await tap(classic)
  assert(await p.locator('#classicMapPicker').isHidden())
  await tap(battle)
  assert.equal(await p.locator('#soloMapPicker button').count(),13)
  await tap(choice('solo','park'))
  await tap(classic)
  await tap(choice('classic','office2'))
  const chosen=await a('state')
  assert.equal(chosen.view,'1')
  assert.equal(chosen.classic,'辦公室')
  assert.equal(chosen.battle,'夏日水樂園')
  assert(await p.locator('#classicMapPicker').isHidden())
  await p.reload()
  await tab(1)
  const saved=await a('state')
  assert.equal(saved.classic,chosen.classic);assert.equal(saved.battle,chosen.battle)
  await tap(classic)
  assert.equal(await p.locator(choice('classic','office2')).getAttribute('aria-pressed'),'true')
  await tap(battle)
  assert(await p.locator('#classicMapPicker').isHidden())
  await tab(2)
  assert.equal((await a('state')).view,'2')
  await tab(1)
  assert(await p.locator('#soloMapPicker').isHidden())
  for(const [btn,mode] of [['#btnHideMode','hide'],['#btnSeekMode','seek']]){
    await tap(btn)
    const state=await a('state')
    assert.equal(state.current,'office2');assert.equal(state.mode,mode)
    await a('home')
  }
  console.log('PASS inline pickers, saved selections, separate map page and both classic roles')
  await b('setup',{host:false,map:'home',epoch})
  await a('host',epoch)
  await send(a,b)
  await both('drain')
  const before=await both('state')
  for(const [i,page] of pages.entries()){
    await tab(1,page)
    await tap(classic,page)
    await tap(choice('classic','vale'),page)
    const now=await (i?b:a)('state')
    assert.equal(now.view,'1')
    for(const key of ['room','roomMap','current'])assert.equal(now[key],before[i][key],key)
    assert(!((await (i?b:a)('drain')).some(m=>m.type==='lobby'||m.type==='pcCommand')))
    await tap('#btnHideMode',page)
    assert.equal((await (i?b:a)('state')).current,'vale')
  }
  console.log('PASS host and guest change solo maps locally, selection applies after leaving room')
}
run(hooks,scenario).catch(err=>{console.error(err);process.exitCode=1})
