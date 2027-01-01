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
      window.traffic=[]
      window.WebSocket=class{
        constructor(url){
          sockets.push(url)
          this.readyState=1
          // Acknowledge MQTT connection only. The directory never replies.
          queueMicrotask(()=>{this.onopen();this.onmessage({data:new Uint8Array([32,2,0,0])})})
        }
        send(packet){
          if([3,8].includes(packet[0]>>4))traffic.push(new TextDecoder().decode(packet))
        }
        close(){this.readyState=3;this.onclose?.()}
      }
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
    async function solo(){
      await page.locator('#xbPlay').waitFor()
      assert(await page.evaluate(()=>!!window.Arena&&!!pcInbox&&!mpLobbyActive&&!window.RunCrew&&!window.RunLink))
      assert.equal(await page.locator('#xbStage,#xbCoop,#runOnline,#runCreate').count(),0)
      await page.waitForFunction(()=>traffic.some(p=>p.includes(mpLobbyTopic())))
      assert(await page.evaluate(()=>sockets.every(url=>MP_BROKERS.includes(url))&&traffic.some(p=>p.includes(pcInbox+'+'))))
      assert(await page.evaluate(()=>!pcSession&&!mp.roomCode&&!Object.keys(mpRooms).length&&!chatHistory.request&&
        traffic.every(p=>!p.includes(mpChatTopic())&&!p.includes(Arena.root+'text/')&&!p.includes(Arena.root+'post'))))
      assert.deepEqual(await page.evaluate(()=>saveAccess),[])
    }
    async function fresh(){
      await solo()
      assert.equal(await page.innerText('#xbPlay'),'開始冒險')
      assert.deepEqual(await page.evaluate(()=>runSoloData.records()),{})
      assert.equal(await page.evaluate(()=>runSoloData.progress().n),1)
      assert.equal(await page.evaluate(()=>runSoloData.hasAlly('snow')),false)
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
    // Wait for inertial scrolling to settle so a tap isn't consumed braking it.
    await page.locator('#xbQuestList').evaluate(element=>new Promise(resolve=>{
      let y=element.scrollTop,still=0
      function check(){
        still=y===element.scrollTop?still+1:0
        y=element.scrollTop
        if(still>5)resolve()
        else requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    }))
    await page.tap('#xbQuestClose')
    await page.locator('#xbQuestBook').waitFor({state:'hidden'})
    await page.tap('#xbLevels')
    await page.locator('#runPicker[open]').waitFor()
    assert.deepEqual(await page.locator('#runPicker button[data-course]:enabled').evaluateAll(nodes=>nodes.map(b=>+b.dataset.course)),[1])
    assert.match(await page.innerText('#runCourse3'),/1-1 集 20 星過關/)
    // Neither a direct selection nor a stale pointer may skip the first stage.
    assert.deepEqual(await page.evaluate(async()=>{
      runSoloData.remember(20,{lives:9})
      HomeRun.selectCourse(20)
      HomeRun.start(20)
      await openAdventure("branch",20)
      return [document.getElementById("runPicker").open,runSoloData.progress().n,G.phase]
    }),[true,1,'menu'])
    await page.tap('#runCancel')
    await fresh()
    await page.evaluate(()=>{
      runSoloData.recruit('snow')
      runSoloData.save({won:true,stars:28,seconds:55,homeRoutes:runSoloData.BOTH},1)
      runSoloData.remember(2,null)
    })
    assert.equal(await page.evaluate(()=>runSoloData.progress().n),2)
    await solo()
    await page.reload({timeout:120000})
    async function resumed(){
      await solo()
      assert.match(await page.innerText('#xbPlay'),/繼續冒險\s*1-2\s*辦公室/)
      assert.deepEqual(await page.evaluate(()=>[runSoloData.progress().n,runSoloData.records()[1].stars,runSoloData.hasAlly('snow')]),[2,28,true])
    }
    async function rename(name){
      await page.tap('#xbProfile')
      await page.fill('#xbName',name)
      await page.tap('#xbSaveName')
      await page.tap('#xbIdentityBack')
      assert.equal(await page.innerText('#xbNickname'),name)
    }
    await resumed()
    await rename('新玩家')
    await fresh()
    await page.evaluate(()=>{
      localStorage.setItem('dm.campaign.1.舊選關', JSON.stringify({
        version:2,started:true,focus:17,carry:{lives:7},crossing:false,records:{},allies:['snow']
      }))
    })
    await rename('舊選關')
    assert.deepEqual(await page.evaluate(()=>{
      const {n,entry}=runSoloData.progress()
      return [n,entry,runSoloData.hasAlly('snow'),runSoloData.canPlay(17)]
    }),[1,null,true,false])
    await rename('小白')
    await resumed()
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.tree1.1')).stars),100)
    // Positive control. The same instrumented browser can still open a lobby.
    await page.tap('#xbRecords')
    await page.waitForFunction(()=>mpLobbyActive&&traffic.some(p=>p.includes(mpChatTopic())))
    assert.equal(await page.locator('#xbBoards button').count(),2)
    assert.deepEqual(errors,[])
    console.log('PASS retired invites ignored, locked starts blocked, stale focus corrected, nickname isolation and directory')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
