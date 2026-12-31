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
      if(/^(home-run|run-studio|run-paint-model)[\w-]*\.(js|css|html|svg)$/.test(file))return r.fulfill({path:path.join(root,file)})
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
    for(const suffix of ['', '?cover=2', '?comic=1','?xiaobai=1']){
      await open(suffix)
      await p.locator('#xbPlay').waitFor({state:'visible'})
      if(!suffix)assert.equal(p.url(),base)
      assert.match(await p.title(),/小白大冒險/)
      assert.equal(await p.locator('#xiaobaiHome').count(),1)
      assert(!await p.isVisible('#comicHome'))
      assert(await p.isVisible('#xbHide')&&await p.isVisible('#xbBattle'))
      assert.match(await p.innerText('#xbStage'),/1-1\s*我家/)
      assert(await p.isHidden('#mpSection'))
      assert.deepEqual(await p.evaluate(()=>attempts),[])
    }
    await p.tap('#xbBattle')
    assert(await p.isVisible('#soloGhost'))
    await p.tap('nav [data-page="0"]')
    assert(await p.isVisible('#mpCreate'))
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
      await p.locator('#soloGhost').waitFor({state:'visible'})
      assert(await p.isHidden('#xiaobaiHome'))
      assert.equal(await p.getAttribute('nav [data-page="1"]','aria-pressed'),'true')
      assert.equal(await p.getAttribute('#gameShelf [data-game="battle"]','aria-pressed'),'true')
      await p.tap('#adventureEntry')
      await p.locator('#runSolo').waitFor({state:'visible'})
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
    for(const [suffix,code] of [['?room=2468','2468'],['?comic=1#room=7890','7890']]){
      await open(suffix)
      assert(await p.isHidden('#xiaobaiHome'))
      assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
      assert.deepEqual(await p.evaluate(()=>attempts),[[code,true]])
    }
    await open('?run=2468.1234567890abcdef')
    await p.locator('#runOnline').waitFor({state:'visible'})
    assert(await p.isHidden('#xiaobaiHome'))
    assert.equal(await p.getAttribute('#adventureEntry','aria-pressed'),'true')
    assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
    assert.deepEqual(await p.evaluate(()=>attempts),[])
    assert.deepEqual(comicRequests,[])
    assert.deepEqual(errors,[])
    console.log('PASS legacy level links and direct room and co-op invitations')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
