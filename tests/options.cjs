// Offline Edge touch regression. Run node tests/options.cjs.
const run=require('./grenade.cjs'), assert=require('node:assert/strict')

function controls(){
  return {
    solo(){startHide();updatePrompt()},
    reset(){goMenu()},
    paused:()=>paused
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[0], session=await page.context().newCDPSession(page)
  const opts=page.locator('#options'), help=opts.locator('details#optionHelp')
  const note=help.locator('#optionNote'), scroll=opts.locator('#optionScroll')
  const resume=opts.locator('#resumeGame')

  // A locator tap can scroll an offscreen button into view. Check actual screen
  // coordinates and hit testing first and activate the button at those coordinates.
  async function button(){
    const point=await resume.evaluate(el=>{
      const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      if(!r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||
         el.disabled||!el.contains(document.elementFromPoint(x,y)))return null
      return {x,y}
    })
    assert(point,'Resume must be visible and unobstructed without scrolling')
    return point
  }
  async function open(solo){
    await page.locator('#configBtn').tap()
    assert(await opts.isVisible())
    assert.equal(await a('paused'),solo,'Only the solo game should pause')
    assert.equal(await help.evaluate(el=>el.open),false,'Rules should start collapsed')
    assert.equal(await note.count(),1)
    assert(!await note.isVisible())
    assert.equal(await scroll.evaluate(el=>el.scrollTop),0)
    return button()
  }
  async function close(){
    const {x,y}=await button()
    await page.touchscreen.tap(x,y)
    await opts.waitFor({state:'hidden',timeout:2500})
    assert.equal(await a('paused'),false)
  }
  async function check(solo,width,height){
    await page.setViewportSize({width,height})
    await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
    await open(solo)
    await help.locator(':scope > summary').tap()
    assert(await note.isVisible())
    assert.match(await note.innerText(),solo?/躲藏|躲貓貓/:/擊殺|對戰/)
    await button()
    // Open the nested tips too, so both screen sizes have scrollable content.
    const tips=note.locator('details:not([open]) > summary')
    if(await tips.count())await tips.first().tap()
    await scroll.evaluate(el=>{el.scrollTop=0})
    const fixed=await button()
    const {x,y,width:w,height:h}=await scroll.boundingBox()
    assert(await scroll.evaluate(el=>el.scrollHeight>el.clientHeight),'Missing settings overflow')
    const touch=(type,fraction)=>session.send('Input.dispatchTouchEvent',{type,
      touchPoints:fraction==null?[]:[{x:x+w*.12,y:y+h*fraction,id:1}]})
    await touch('touchStart',.78)
    for(const f of [.68,.56,.44,.32,.2])await touch('touchMove',f)
    await touch('touchEnd')
    await page.waitForFunction(()=>document.getElementById('optionScroll').scrollTop>0,null,{timeout:2500})
    assert.deepEqual(await button(),fixed,'Scrolling the rules moved the resume button')
    await close()
    await open(solo)
    await close()
    console.log('PASS',solo?'solo hide':'multiplayer battle',width,height,'settings, touch scroll, resume, reopen')
  }
  await a('solo')
  for(const [w,h] of [[390,668],[320,544]])await check(true,w,h)
  await a('reset')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  for(const [w,h] of [[390,668],[320,544]])await check(false,w,h)
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
