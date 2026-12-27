// node tests/home-run.cjs — offline portrait input and mode isolation, no public rooms.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[],scripts=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
    p.setDefaultTimeout(15000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file.startsWith('home-run'))scripts.push(file)
      if(['home-run.js','home-run-art.js','wifi.css'].includes(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      localStorage.setItem('hideSeekMaps.v2',JSON.stringify({selected:'office2'}))
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      // Advance the game only when asked. The browser still handles actual touch events and layout.
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await p.goto(base+'index.html?openExternalBrowser=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const session=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const tap=id=>p.locator('#'+id).tap()
    const game=name=>p.locator('#gameShelf button[data-game='+name+']').tap()
    const step=(count=1)=>p.evaluate(count=>{
      for(let i=0;i<count;i++){lastT=performance.now()-1000/60;animate()}
      if(frameErrorShown)throw Error($('err').textContent)
      return {mode:G.mode,map:currentBase,phase:G.phase,y:playerPos.y,z:playerPos.z,air:G.airJump,
        grounded:G.grounded,climb:G.climb,pad:joyId,look:lookId,tilt:eyeTilt,yaw:camYaw,
        playing:!!window.HomeRun?.active,visible:player.group.visible,paused}
    },count)
    const target=id=>p.evaluate(id=>{
      const el=$(id),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      if(!r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||
         !el.contains(document.elementFromPoint(x,y)))throw Error('Inaccessible '+id+' '+JSON.stringify(r))
      return {x,y,id:2}
    },id)
    const quit=async()=>{
      await tap('configBtn')
      await tap('menuBack')
      await p.waitForFunction(()=>G.phase==='menu'&&!paused&&!window.HomeRun?.active)
      assert(await p.isHidden('#runHUD'))
      assert(await p.isVisible('#gameShelf'))
      assert.equal(await p.inputValue('#mpName'),'測試小白')
    }
    // Use a clear aisle and the fridge face as reproducible fixtures. Keep the level colliders.
    const position=fridge=>p.evaluate(fridge=>{
      playerPos.set(fridge?-2.275:.85,0,fridge?5.43:5.3)
      player.group.position.copy(playerPos)
      playerFace=fridge?0:Math.PI
      camYaw=camYawSm=fridge?Math.PI:0
      eyeTilt=eyeSm=moveVel.x=moveVel.z=G.vy=G.airVX=G.airVZ=G.jumpT=0
      G.grounded=true;G.airJump=G.climb=false
    },fridge)
    const original=()=>p.evaluate(()=>[homeBattle(),homeMapId(),currentBase,MESH_COLLIDERS.length])
    const prior=await original()
    assert.equal(prior[2],'office2')
    assert.deepEqual(scripts,[],'Loaded adventure before touching the card')
    for(const [width,height] of [[320,510],[390,675]]){
      await p.setViewportSize({width,height})
      await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
      await game('adventure')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      const start=await step(2)
      assert(start.playing&&start.map==='home'&&start.mode==='adventure'&&start.visible,JSON.stringify(start))
      assert(await p.isVisible('#runHUD')&&await p.isHidden('#btnAction')&&await p.isHidden('#battleHUD'))
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      assert.equal(await p.getAttribute('#runHearts','aria-label'),'3 顆心')
      assert(await p.evaluate(()=>{
        const [level,stars,settings]=['.runLevel','#runStars','#configBtn'].map(s=>document.querySelector(s).getBoundingClientRect())
        return level.left>=0&&level.right<stars.left&&stars.right<settings.left&&settings.right<=innerWidth
      }),'Level name, star counter and settings must fit side by side')
      const stick={...await target('joy'),id:1},forward={...stick,y:stick.y-78}
      const jump=await target('btnJump'),climb=await target('btnClimb')
      assert(stick.x<width*.4&&stick.y>height*.6&&climb.x<jump.x&&jump.y>height*.6)
      await target('configBtn')
      await position(false)
      const before=await step()
      const view={id:2,x:width*.62,y:height*.49}
      await touch('touchStart',stick)
      await touch('touchStart',stick,view)
      await touch('touchMove',forward,{...view,x:view.x+44,y:view.y-70})
      const moving=await step(10)
      assert(moving.pad!==null&&moving.look!==null&&moving.pad!==moving.look)
      assert(moving.tilt>before.tilt+.1&&moving.yaw<before.yaw-.1&&moving.z<before.z-.08,JSON.stringify(moving))
      await touch('touchMove',forward,{...view,y:view.y+68})
      assert((await step()).tilt<before.tilt-.1)
      await touch('touchEnd')
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      await touch('touchStart',forward,jump)
      const up=await step(5)
      assert(up.pad!==null&&!up.grounded&&up.air&&up.y>.1,JSON.stringify(up))
      await touch('touchEnd')
      await tap('btnJump')
      const higher=await step(6)
      assert(!higher.air&&!higher.grounded&&higher.y>up.y+.1)
      assert.equal(higher.pad,null)
      assert.equal(higher.look,null)
      await position(true)
      await tap('btnClimb')
      assert((await step()).climb)
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      const raised=await step(32)
      assert(raised.climb&&raised.y>.2&&raised.visible,JSON.stringify(raised))
      await touch('touchEnd')
      await tap('btnClimb')
      assert(!(await step()).climb)
      await tap('configBtn')
      assert.match(await p.textContent('#optionNote'),/顆星/)
      const frozen=await step()
      assert(frozen.paused)
      assert.deepEqual(await step(10),frozen)
      await target('resumeGame')
      await tap('resumeGame')
      assert(!(await step()).paused)
      await position(false)
      await p.keyboard.down('w')
      assert((await step(12)).z<5.15)
      await p.keyboard.up('w')
      await p.keyboard.press('Space')
      assert((await step(3)).air)
      await position(true)
      await p.keyboard.press('r')
      assert((await step()).climb)
      await p.keyboard.press('Escape')
      assert((await step()).paused)
      await p.keyboard.press('Escape')
      await quit()
      assert.deepEqual(await original(),prior)
      console.log('PASS',width,height,'portrait, two-thumb movement and camera, double jump, climb/release, pause, keyboard, return')
    }
    assert.deepEqual(scripts.sort(),['home-run-art.js','home-run.js'],'Load once, even after replay')
    await game('hide')
    await p.tap('nav [data-page="1"]')
    await tap('btnHideMode')
    const hide=await step()
    assert(!hide.playing&&hide.mode==='hide'&&hide.phase==='hidePhase'&&hide.map==='office2')
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#btnDrawMain'))
    await quit()
    await game('battle')
    await p.tap('nav [data-page="1"]')
    await tap('soloHuman')
    await p.waitForFunction(()=>mp.soloBattle&&!!duel)
    assert(!(await step()).playing)
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#battleHUD'))
    await quit()
    assert.deepEqual(errors,[])
    console.log('PASS original solo hide-and-seek and water battle still launch with their own HUDs')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
