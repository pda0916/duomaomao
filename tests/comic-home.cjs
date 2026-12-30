// node tests/comic-home.cjs — mobile taps against the real lobby and solo game handlers.
// The fixture has no GPU, game server or external network.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  // Keep invitation parsing and joining intact up to the server connection.
  .replace('function pcEnter(code="",auto=false){','$& window.attempts.push([code,auto]);return;')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({
      viewport:{width:390,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block',
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'
    })
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(12000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(/^(comic|home-run)[\w-]*\.(js|css|html|svg)$/.test(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      window.attempts=[]
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.shadowMap={};this.domElement=document.createElement('canvas')}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:frame(f)
    })
    async function open(suffix){
      await p.goto(base+suffix,{timeout:45000})
      await p.waitForFunction(()=>window.gameReady&&window.assetBoot.ready)
      await p.locator('#bootCover').waitFor({state:'detached'})
    }
    await open('')
    assert(!await p.isVisible('#comicHome'))
    assert(await p.isVisible('#gameShelf')&&await p.isVisible('#mpSection'))
    for(const [suffix,code] of [['?room=2468','2468'],['?comic=1#room=7890','7890']]){
      await open(suffix)
      assert.deepEqual(await p.evaluate(()=>attempts),[[code,true]])
      assert(!await p.isVisible('#comicHome'),'invite must bypass the mode picker')
    }
    console.log('PASS default lobby, query and hash room invitations')

    await open('?comic=1')
    const cards=p.locator('#comicHome [data-comic-game]')
    await cards.first().waitFor()
    assert.deepEqual(await cards.evaluateAll(list=>list.map(el=>el.dataset.comicGame)),['hide','battle','adventure'])
    for(const [width,height] of [[320,568],[390,780]]){
      await p.setViewportSize({width,height})
      for(const card of await cards.all()){
        await card.tap({trial:true})
        const box=await card.boundingBox()
        assert(box.x>=-1&&box.x+box.width<=width+1,'card clipped at '+width)
      }
    }
    const action=id=>p.locator('#comicHome [data-comic-action="'+id+'"]')
    const sound=action('sound')
    const initial=await p.evaluate(()=>soundOn)
    for(const expected of [!initial,initial]){
      await sound.tap()
      assert.equal(await p.evaluate(()=>soundOn),expected)
      assert.equal(await sound.getAttribute('aria-pressed'),String(expected))
    }
    await action('settings').tap()
    for(const [control,pref] of [['runVoice','runVoice'],['aimAssist','assist'],['aimFire','autoFire']]){
      const toggle=p.locator('#comicSettings [data-pref="'+control+'"]')
      const value=await toggle.isChecked()
      for(const expected of [!value,value]){
        await toggle.tap()
        assert.equal(await p.isChecked('#'+control),expected)
        assert.equal(await p.evaluate(key=>JSON.parse(localStorage.seekControls2)[key],pref),expected)
      }
    }
    await p.tap('#comicSettings [data-comic-action="close"]')
    await action('wifi').tap()
    assert(await p.isVisible('#comicConnection'))
    await p.evaluate(()=>document.getElementById('pcHealth').textContent='測試中的連線')
    assert.equal(await p.textContent('#comicHealth'),'測試中的連線')
    await action('online').tap()
    assert(await p.isVisible('#mpSection'))
    assert.deepEqual(await p.evaluate(()=>attempts),[])
    await p.tap('#comicBack')
    await cards.first().tap()
    await p.tap('#comicChoices .gh-close')
    assert(!await p.isVisible('#comicChoices'))
    const choose=async(game,tab)=>{
      await p.tap('#comicHome [data-comic-game="'+game+'"]')
      await p.tap('#comicChoices [data-comic-page="'+tab+'"]')
      assert.equal(await p.getAttribute('#menuWrap','data-home-game'),game)
      assert.equal(await p.getAttribute('.homeGrid','data-view'),String(tab))
      assert(!await p.isVisible('#comicChoices'))
      assert(await p.isVisible('#comicBack'))
    }
    await choose('battle',2)
    await p.locator('#mapChips [data-map="home"]').waitFor()
    await p.tap('#comicBack')
    await cards.last().tap()
    await p.tap('#comicChoices .gh-close')
    await action('rank').tap()
    assert.equal(await p.getAttribute('#menuWrap','data-home-game'),'battle','cancelling must not select a new mode')
    await p.locator('#rankPanel').waitFor()
    await p.tap('#comicBack')
    await action('chat').tap()
    await p.locator('#mpChatWrap').waitFor()
    await p.tap('#comicBack')
    console.log('PASS narrow portrait, saved settings, connection status, dismissal and map catalog')
    for(const game of ['hide','battle','adventure']){
      await choose(game,0)
      await p.locator(game==='adventure'?'#runCreate':'#mpCreate').waitFor()
      assert.deepEqual(await p.evaluate(()=>attempts),[],'choosing multiplayer must not create a room')
      await p.tap('#comicBack')
      await cards.first().waitFor()
    }
    console.log('PASS all three multiplayer lobbies and return to comic home')
    await action('rank').tap()
    await p.locator('#hubAdventure').waitFor()
    await p.tap('#comicBack')
    for(const [game,button] of [['hide','#btnHideMode'],['battle','#soloHuman'],['adventure','#runSolo']]){
      await choose(game,1)
      await p.tap(button)
      if(game==='hide')await p.waitForFunction(()=>G.mode==='hide'&&G.phase==='hidePhase'&&!G.multi)
      if(game==='battle')await p.waitForFunction(()=>mp.soloBattle&&!!duel)
      if(game==='adventure')await p.waitForFunction(()=>window.HomeRun?.exploring)
      assert(!await p.isVisible('#comicHome')&&!await p.isVisible('#comicBack'))
      assert.deepEqual(await p.evaluate(()=>attempts),[])
      console.log('PASS playable solo '+game)
      if(game!=='adventure'){
        await p.evaluate(()=>mp.soloBattle?leaveSoloBattle():goMenu())
        if(!await cards.first().isVisible())await p.tap('#comicBack')
        await cards.first().waitFor()
      }
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
