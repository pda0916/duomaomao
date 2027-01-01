// node tests/entry-guards.cjs — real launcher, tabs and room cards, no public rooms.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({viewport:{width:320,height:510},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    let fallback=false
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(15000)
    await p.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.slice(new URL(base).pathname.length)
      if(!file||file==='index.html')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'})
      if(fallback&&file==='xiaobai-home.js')return r.abort()
      if(['xiaobai-home.js','xiaobai-home.css','assets/xiaobai-menu.webp'].includes(file))
        return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      localStorage.setItem('homeRun.hero.小白','0')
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
    async function open(){
      await p.goto(base,{timeout:60000})
      await p.waitForFunction(()=>window.gameReady&&window.assetBoot.ready)
      await p.locator('#bootCover').waitFor({state:'detached'})
    }
    const snapshot=()=>p.evaluate(()=>[G.phase,mp.roomCode,mp.welcomed,pcSession===window.savedSession])
    async function assertMultiplayer(game){
      await p.locator('#mpCreate').waitFor()
      assert.equal(await p.getAttribute('#menuWrap','data-home-game'),game)
      assert.equal(await p.getAttribute('.homeGrid','data-view'),'0')
      assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
      assert.deepEqual(await p.locator('#menuWrap nav [data-page]:visible').evaluateAll(tabs=>tabs.map(t=>t.dataset.page)),['0','2','3'])
      assert(await p.isHidden('.soloPanel'))
      // A stale call from a previous layout must never expose a solo start.
      await p.evaluate(()=>runTab(1))
      assert.equal(await p.getAttribute('.homeGrid','data-view'),'0')
      assert(await p.isVisible('#mpCreate'))
      assert(await p.isHidden('.soloPanel'))
      assert(await p.isHidden('nav [data-page="1"]'))
    }
    const blocked=async selector=>{
      const before=await snapshot()
      await p.tap(selector)
      await p.locator('#roomNotice[open]').waitFor()
      assert.deepEqual(await snapshot(),before,selector+' changed the active room')
      const canLeave=selector==='#xbBack'&&before[2]
      assert.equal(await p.isVisible('#roomNoticeLeave'),canLeave)
      assert.equal(await p.innerText('#roomNoticeOK'),canLeave?'留在房間':'知道了')
      await p.tap('#roomNoticeOK')
      await p.locator('#roomNotice').waitFor({state:'hidden'})
      assert.deepEqual(await snapshot(),before)
    }
    await open()
    const games=[['#xbHide','hide'],['#xbBattle','battle']]
    for(const [entry,game] of games){
      await p.tap(entry)
      await assertMultiplayer(game)
      for(const pending of [false,true]){
        await p.evaluate(pending=>{
          Object.assign(mp,{phase:'lobby',battle:homeBattle(),roomCode:pending?null:'2468',welcomed:!pending})
          // Test each guard independently, including the moment before the code arrives.
          window.savedSession=pcSession=pending?{code:'8642',since:Date.now()}:null
          mpRooms['4321']={hostName:'朋友',mapName:'我家',battle:homeBattle(),phase:'lobby',players:1,ts:Date.now()}
          mpRenderRoomList()
        },pending)
        await blocked('#mpRoomList .mpRoomCard[aria-label*="4321"]')
        await blocked('#xbBack')
        assert(await p.isHidden('#xbPlay'))
        assert(await p.isVisible('#mpSection'))
        await p.evaluate(()=>{
          mp.roomCode=null;mp.welcomed=false;pcSession=null
          delete mpRooms['4321']
        })
      }
      assert.equal(await p.innerText('#xbBack'),'回首頁')
      assert((await p.locator('#xbBack').boundingBox()).height>=44)
      const host=game==='hide'
      await p.evaluate(host=>{
        Object.assign(mp,{roomCode:'2928',welcomed:true,myId:'a',players:[
          {id:'a',host,name:'小白',slot:0},{id:'b',host:!host,name:'朋友',slot:1}]})
        window.left=[]
        pcSession={link:{direct:()=>false,relay:m=>left.push(m),close:()=>left.push('closed')}}
        mpShowRoomBox()
        history.replaceState({},'','?room=2928')
        localStorage.setItem('duomaomaoSession','test')
      },host)
      await p.locator('#xbBack').scrollIntoViewIfNeeded()
      if(process.argv.includes('--shots'))await p.screenshot({path:path.join(root,'../back-'+game+'.png')})
      await p.tap('#xbBack')
      await p.keyboard.press('Escape')
      await p.locator('#roomNotice').waitFor({state:'hidden'})
      await p.tap('#xbBack')
      await p.touchscreen.tap(5,6)
      await p.locator('#roomNotice').waitFor({state:'hidden'})
      assert.deepEqual(await p.evaluate(()=>left),[])
      await p.tap('#xbBack')
      await p.locator('#roomNoticeLeave').waitFor()
      assert.equal(await p.innerText('#roomNoticeCode'),'#2928')
      assert.equal((await p.innerText('#roomNoticeText')).includes('接任房主'),host)
      assert(await p.locator('#roomNotice').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
      if(process.argv.includes('--shots'))await p.screenshot({path:path.join(root,'../leave-'+game+'.png'),animations:'disabled'})
      await p.tap('#roomNoticeLeave')
      await p.locator('#xbPlay').waitFor()
      assert.deepEqual(await p.evaluate(()=>[left,mp.roomCode,pcSession,mp.welcomed,location.search,
        localStorage.getItem('duomaomaoSession'),$('roomNotice').open]),[['leave','closed'],null,null,false,'',null,false])
      await p.tap(entry)
      await p.tap('#xbBack')
      await p.locator('#xbPlay').waitFor()
      if(host)await p.setViewportSize({width:390,height:720})
    }
    console.log('PASS host and guest, stay, Escape, backdrop, direct leave, invite cleanup and pending connection guards')

    // The last selection was battle. Block the launcher and exercise the base lobby.
    fallback=true
    await open()
    assert(await p.isHidden('#xbPlay'))
    await assertMultiplayer('battle')
    for(const [,game] of games){
      await p.tap('#gameShelf button[data-game="'+game+'"]')
      await assertMultiplayer(game)
    }
    assert.deepEqual(errors,[])
    console.log('PASS fallback lobby also exposes only multiplayer, maps and records for both classic games')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
