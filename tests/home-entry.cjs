// The retired preview link must open the regular lobby and preserve invitations.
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
    const errors=[],trialRequests=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(12000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(file.startsWith("comic-home"))trialRequests.push(file)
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
    for(const suffix of ['', '?cover=2', '?comic=1']){
      await open(suffix)
      assert(!await p.isVisible('#comicHome'))
      assert(await p.isVisible('#gameShelf')&&await p.isVisible('.soloPanel'))
      assert(await p.isHidden('#mpSection'))
      assert.equal(await p.getAttribute('nav [data-page="1"]','aria-pressed'),'true')
      assert.deepEqual(await p.evaluate(()=>attempts),[])
    }
    await p.tap('#gameShelf [data-game="battle"]')
    await p.tap('nav [data-page="0"]')
    assert(await p.isVisible('#mpCreate'))
    await open('')
    assert(await p.isVisible('#soloGhost'))
    assert.equal(await p.getAttribute('#gameShelf [data-game="battle"]','aria-pressed'),'true')
    for(const [suffix,code] of [['?room=2468','2468'],['?comic=1#room=7890','7890']]){
      await open(suffix)
      assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
      assert.deepEqual(await p.evaluate(()=>attempts),[[code,true]])
    }
    await open('?run=2468.1234567890abcdef')
    await p.locator('#runOnline').waitFor({state:'visible'})
    assert.equal(await p.getAttribute('#adventureEntry','aria-pressed'),'true')
    assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
    assert.deepEqual(await p.evaluate(()=>attempts),[])
    assert.deepEqual(trialRequests,[])
    assert.deepEqual(errors,[])
    console.log('PASS solo default, shared and retired links, game preference, room and co-op invitations')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
