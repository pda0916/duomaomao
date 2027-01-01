// Public links go to Adventure, while rooms and level links still open directly.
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
      // Also cover Safari's plain URL. The full adventure test exercises LINE's redirect.
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
    })
    const errors=[],comicRequests=[]
    const homeFiles=['xiaobai-home.js','xiaobai-home.css','assets/xiaobai-menu.webp']
    let missing='',failed=false
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(12000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      const rel=url.pathname.slice(new URL(base).pathname.length)
      if(file.startsWith('comic-home'))comicRequests.push(file)
      if(homeFiles.includes(rel)){
        if(rel===missing){failed=true;return r.abort()}
        return r.fulfill({path:path.join(root,rel)})
      }
      if(/^(home-run|run-studio|run-paint-model|run-events|run-cast|run-missions)[\w-]*\.(js|css|html|svg)$/.test(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      localStorage.setItem('homeRun.hero.小白','0')
      localStorage.setItem('homeRun.tree1.1','{"won":true,"focus":15,"stars":100}')
      window.saveAccess=[]
      for(const op of ['setItem','getItem','removeItem']){
        const native=Storage.prototype[op]
        Storage.prototype[op]=function(key,...args){
          if(key.startsWith('homeRun.')&&!key.startsWith('homeRun.hero.'))saveAccess.push(key)
          return native.call(this,key,...args)
        }
      }
      window.sockets=[]
      window.attempts=[]
      window.WebSocket=class{constructor(url){sockets.push(url);this.readyState=3}close(){}}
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
    async function classicLobby(game){
      await p.locator('#mpCreate').waitFor({state:'visible'})
      assert.equal(await p.getAttribute('#menuWrap','data-home-game'),game)
      assert.equal(await p.getAttribute('.homeGrid','data-view'),'0')
      assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
      assert.match(await p.innerText('nav [data-page="0"]'),/房間/)
      assert.equal(await p.isVisible('#battleDraw'),game==='battle'&&!!missing)
      assert(await p.isHidden('nav [data-page="1"]')&&await p.isHidden('.soloPanel'))
      for(const tab of [0,2,3])assert(await p.isVisible('nav [data-page="'+tab+'"]'))
    }
    for(const suffix of ['', '?cover=2', '?comic=1','?xiaobai=1']){
      await open(suffix)
      await p.locator('#xbPlay').waitFor({state:'visible'})
      if(!suffix)assert.equal(p.url(),base)
      assert.match(await p.title(),/小白大冒險/)
      assert.equal(await p.locator('#xiaobaiHome').count(),1)
      assert(!await p.isVisible('#comicHome'))
      assert(await p.isVisible('#xbHide')&&await p.isVisible('#xbBattle'))
      assert.equal(await p.locator('#xbStage').count(),0)
      assert.equal(await p.innerText('#xbPlay'),'開始冒險')
      assert.equal(await p.evaluate(()=>runSoloData.progress().n),1)
      assert(await p.isHidden('#mpSection'))
      assert.deepEqual(await p.evaluate(()=>attempts),[])
    }
    await p.tap('#xbBattle')
    await classicLobby('battle')
    // A cached battle preference must not take over the main adventure screen.
    await open('')
    await p.locator('#xbPlay').waitFor({state:'visible'})
    assert.equal(await p.evaluate(()=>localStorage.getItem('lobbyGame')),'battle')
    console.log('PASS regular, shared and retired home links and saved battle preference')
    for(const file of homeFiles){
      missing=file
      failed=false
      await open('')
      assert(failed,'did not request '+missing)
      await classicLobby('battle')
      assert(await p.isHidden('#xiaobaiHome'))
      assert.equal(await p.getAttribute('#gameShelf [data-game="battle"]','aria-pressed'),'true')
      await p.tap('#gameShelf [data-game="hide"]')
      await classicLobby('hide')
      await p.tap('#gameShelf [data-game="battle"]')
      await classicLobby('battle')
      // Even without the launcher the Adventure shelf must expose solo play.
      await p.tap('#adventureEntry')
      await p.tap('nav [data-page="1"]')
      await p.locator('#runSolo').waitFor({state:'visible'})
      assert(await p.isHidden('#runOnline'))
      await p.tap('#gameShelf [data-game="battle"]')
      await classicLobby('battle')
    }
    missing=''
    console.log('PASS fallback lobby remains usable when JS, CSS or artwork cannot load')
    for(const suffix of ['?roam=1','?homeTrial=1','?homeStar=1','?xiaobai=1&homeExplore=1']){
      await open(suffix)
      await p.locator('#runSolo').waitFor({state:'visible'})
      assert.equal(await p.isVisible('#runTrial'),suffix!=='?roam=1',suffix)
      assert(await p.isHidden('#xiaobaiHome'))
      assert.deepEqual(await p.evaluate(()=>attempts),[])
    }
    for(const [suffix,code] of [['?room=2468&from=chat','2468'],['?comic=1&from=chat#room=7890&keep=yes','7890']]){
      await open(suffix)
      assert(await p.isHidden('#xiaobaiHome'))
      assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
      assert(await p.isHidden('nav [data-page="1"]')&&await p.isHidden('.soloPanel'))
      assert.deepEqual(await p.evaluate(()=>attempts),[[code,true]])
      await p.locator('#autoJoinHome').waitFor({state:'visible'})
      // The launcher is allowed to arrive after auto-join starts. It must
      // attach the back control without replacing the invitation screen.
      await p.locator('#xbBack').waitFor({state:'visible'})
      assert(await p.isHidden('#xiaobaiHome'))
      await p.tap('#autoJoinHome')
      await p.locator('#xbPlay').waitFor({state:'visible'})
      assert(await p.isHidden('#autoJoinOverlay'))
      const url=new URL(p.url()),hash=new URLSearchParams(url.hash.slice(1))
      assert(!url.searchParams.has('room')&&!hash.has('room'))
      assert.equal(url.searchParams.get('from'),'chat')
      if(suffix.includes('#room'))assert.equal(hash.get('keep'),'yes')
      await p.reload({timeout:45000})
      await p.locator('#xbPlay').waitFor({state:'visible'})
      assert.deepEqual(await p.evaluate(()=>attempts),[])
    }
    await open('?run=2468.1234567890abcdef')
    // Retired co-op invitations no longer connect, even with an old save.
    await p.locator('#xbPlay').waitFor({state:'visible'})
    assert.equal(await p.locator('#runOnline,#xbCoop').count(),0)
    assert(await p.evaluate(()=>!window.RunCrew&&!window.RunLink))
    assert(await p.evaluate(()=>!playerBook.readHeroArt(runHeroes.index)))
    assert(await p.isHidden('#runStudio'))
    assert.deepEqual(await p.evaluate(()=>runSoloData.records()),{})
    await p.evaluate(()=>{
      runSoloData.remember(1,null)
      runSoloData.save({won:true,stars:29,seconds:47},1)
    })
    assert.deepEqual(await p.evaluate(()=>saveAccess),[])
    assert.deepEqual(await p.evaluate(()=>attempts),[])
    assert(await p.evaluate(()=>!pcSession&&!mp.roomCode&&!mpLobbyActive&&sockets.every(url=>MP_BROKERS.includes(url))))
    await open('')
    await p.locator('#xbPlay').waitFor({state:'visible'})
    assert.match(await p.innerText('#xbPlay'),/繼續冒險\s*1-1\s*我家/)
    assert.equal(await p.evaluate(()=>runSoloData.records()[1].stars),29)
    assert.deepEqual(await p.evaluate(()=>saveAccess),[])
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.tree1.1')).stars),100)
    assert.deepEqual(comicRequests,[])
    assert.deepEqual(errors,[])
    console.log('PASS legacy levels, direct invitations, cancellation, return to home and reload')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
