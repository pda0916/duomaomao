// Regression for retired Adventure co-op. Load the real transport, intercept
// sockets before they can leave the browser, and serve only local files.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')

async function run(){
  const launch=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'msedge'}
  const browser=await chromium.launch({...launch,args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:320,height:560},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(40000)
    await page.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.slice('/duomaomao/'.length)
      if(!file)return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(file==='assets/xiaobai-menu.webp'||/^(arena|xiaobai-home|home-run|home-run-art|run-studio|run-paint-model|run-events|run-cast|run-missions)\.(js|css)$/.test(file))
        return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await page.addInitScript(()=>{
      if(!localStorage.getItem('hideSeekName')){
        localStorage.setItem('hideSeekName','小白')
        localStorage.setItem('homeRun.hero.小白','0')
        localStorage.setItem('homeRun.tree1.1','{"won":true,"focus":15,"stars":100}')
      }
      window.saveAccess=[]
      for(const op of ['setItem','getItem','removeItem']){
        const original=Storage.prototype[op]
        Storage.prototype[op]=function(key,...args){
          if(key.startsWith('homeRun.')&&!key.startsWith('homeRun.hero.'))saveAccess.push([op,key])
          return original.call(this,key,...args)
        }
      }
      window.sockets=[]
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
    async function fresh(){
      await page.locator('#xbPlay').waitFor()
      assert(await page.evaluate(()=>!!window.Arena&&!!pcInbox&&!mpLobbyActive&&!window.RunCrew&&!window.RunLink))
      assert.equal(await page.locator('#xbCoop,#runOnline,#runCreate').count(),0)
      assert.deepEqual(await page.evaluate(()=>runSoloData.records()),{})
      assert.equal(await page.evaluate(()=>runSoloData.progress().n),1)
      assert.deepEqual(await page.evaluate(()=>[sockets,saveAccess]),[[],[]])
    }
    await page.goto(base+'?run=2468.1234567890abcdef',{timeout:120000})
    await fresh()
    await page.tap('#xbMissions')
    await page.locator('#xbQuestList button').first().waitFor()
    await page.locator('#xbQuestTabs button').last().tap()
    assert.match(await page.locator('#xbQuestList b').last().innerText(),/^4-5/)
    // A global touchmove guard must allow the last card to scroll into view.
    const box=await page.locator('#xbQuestList').boundingBox()
    const cdp=await page.context().newCDPSession(page)
    for(let i=0;i<9;i++)await cdp.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height*(.91-i*.098)}]
    })
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await page.waitForFunction(()=>document.getElementById('xbQuestList').scrollTop>0)
    await cdp.detach()
    await page.tap('#xbQuestClose')
    await page.tap('#xbLevels')
    await page.locator('#runPicker[open]').waitFor()
    assert.equal(await page.locator('#runPicker button[data-course]:enabled').count(),20)
    await page.tap('#runCancel')
    await fresh()
    await page.evaluate(()=>{
      runSoloData.save({won:true,stars:28,homeRoutes:runSoloData.BOTH},1)
      runSoloData.remember(2,null)
    })
    assert.equal(await page.evaluate(()=>runSoloData.progress().n),2)
    assert.deepEqual(await page.evaluate(()=>[sockets,saveAccess]),[[],[]])
    await page.reload({timeout:120000})
    await fresh()
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.tree1.1')).stars),100)
    // Positive control. The same instrumented browser can still open a lobby.
    await page.tap('#xbRecords')
    await page.waitForFunction(()=>mpLobbyActive&&sockets.length>0)
    assert.equal(await page.locator('#xbBoards button').count(),2)
    assert.deepEqual(errors,[])
    console.log('PASS Adventure ignores old invites and saves, all stages accessible, reload resets progress, only classic lobby connects')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
