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
      if(G.mode==='adventure'&&G.phase==='play'){
        // The renderer is stubbed here, so update projection inputs manually.
        camera.updateMatrixWorld(true)
        const hero=playerPos.clone()
        hero.y+=BODY_HEIGHT/2
        hero.project(camera)
        if(!(Math.abs(hero.x)<1&&Math.abs(hero.y)<1&&Math.abs(hero.z)<1))
          throw Error('Adventure player off screen '+JSON.stringify(hero))
      }
      return {mode:G.mode,map:currentBase,phase:G.phase,x:playerPos.x,y:playerPos.y,z:playerPos.z,air:G.airJump,
        camera:camera.position.toArray(),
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
    // Use the front of a real platform to test touch and keyboard climbing.
    const faceLedge=()=>p.evaluate(()=>{
      playerPos.set(6.55,3.36,-16.22)
      player.group.position.copy(playerPos)
      playerFace=Math.PI
      camYaw=camYawSm=0
      specSnap=true
      eyeTilt=eyeSm=moveVel.x=moveVel.z=G.vy=G.airVX=G.airVZ=G.jumpT=0
      G.grounded=true;G.airJump=G.climb=false
      return playerPos.y
    })
    const original=()=>p.evaluate(()=>[homeBattle(),homeMapId(),currentBase,MESH_COLLIDERS.length,ROOM.x,ROOM.h,ROOM.z])
    const checkHUD=async lives=>{
      assert.equal(await p.getAttribute('#runHearts','aria-label'),'剩餘 '+lives+' 條命')
      assert.equal(await p.innerText('#runLives'),lives+' 命')
      assert((await p.innerText('#runBonus')).trim())
      const size=await p.evaluate(()=>{
        const ids=['.runLevel','#runStars','#runHearts','#configBtn','#runBonus']
        if($('runTip').textContent)ids.push('#runTip')
        const rects=ids.map(id=>document.querySelector(id).getBoundingClientRect())
        for(const [i,r] of rects.entries()){
          if(r.width<16||r.height<16||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)
            throw Error(ids[i]+' is too small or clipped '+JSON.stringify(r))
          for(let j=0;j<i;j++){
            const a=rects[j]
            if(a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top)
              throw Error(ids[i]+' overlaps '+ids[j]+' '+JSON.stringify([r,a]))
          }
        }
        return [rects[2].width,rects[2].height].map(Math.round)
      })
      assert(size[0]>=24&&size[1]>=18,'Life counter size '+size.join('×'))
      return size
    }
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
      assert(start.grounded&&start.camera[1]>start.y+.8&&start.camera[2]>start.z+1.5,JSON.stringify(start))
      assert(await p.isVisible('#runHUD')&&await p.isHidden('#btnAction')&&await p.isHidden('#battleHUD'))
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      const lifeSize=await checkHUD(3)
      const stick={...await target('joy'),id:1},forward={...stick,y:stick.y-78}
      const jump=await target('btnJump'),climb=await target('btnClimb')
      assert(stick.x<width*.4&&stick.y>height*.6&&climb.x<jump.x&&jump.y>height*.6)
      await target('configBtn')
      // Move on the starting platform with no manual camera steering. Pushing
      // left or right should move across the course without spinning the view.
      for(const [dx,dz] of [[1,0],[-1,0],[0,-1],[0,1]]){
        const before=await step()
        await touch('touchStart',stick)
        await touch('touchMove',{...stick,x:stick.x+55*dx,y:stick.y+55*dz})
        const moved=await step(13)
        assert(moved.pad!==null&&moved.grounded&&Math.abs(moved.yaw-start.yaw)<.05,JSON.stringify(moved))
        const x=moved.x-before.x,z=moved.z-before.z
        assert(x*dx+z*dz>.14&&Math.abs(x*dz-z*dx)<.035,JSON.stringify({dx,dz,x,z}))
        await touch('touchEnd')
        await step(16)
      }
      const before=await step()
      const view={id:2,x:width*.62,y:height*.49}
      await touch('touchStart',stick)
      await touch('touchStart',stick,view)
      await touch('touchMove',forward,{...view,x:view.x+44,y:view.y-70})
      const moving=await step(10)
      assert(moving.pad!==null&&moving.pad!==moving.look)
      assert(moving.z<before.z-.08&&Math.abs(moving.x-before.x)<.04,JSON.stringify(moving))
      await touch('touchEnd')
      await step(16)
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      await touch('touchStart',forward,jump)
      const up=await step(5)
      assert(up.pad!==null&&!up.grounded&&up.air&&up.y>start.y+.1&&up.z<moving.z,JSON.stringify(up))
      await touch('touchEnd')
      await tap('btnJump')
      const higher=await step(6)
      assert(!higher.air&&!higher.grounded&&higher.y>up.y+.1)
      assert.equal(higher.pad,null)
      assert.equal(higher.look,null)
      const gripAt=await faceLedge()
      await tap('btnClimb')
      assert((await step()).climb)
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      const raised=await step(32)
      assert(raised.climb&&raised.y>gripAt+.2&&raised.visible,JSON.stringify(raised))
      await touch('touchEnd')
      await tap('btnClimb')
      assert(!(await step()).climb)
      // Exercise each nonzero count and check it also fits with the respawn tip.
      for(const lives of [2,1]){
        await p.evaluate(()=>{playerPos.set(-8,.05,3);G.grounded=false;G.vy=-1})
        assert.equal((await step(2)).phase,'play')
        await checkHUD(lives)
      }
      await tap('configBtn')
      await p.tap('#optionHelp summary')
      assert(await p.isVisible('#optionHelp[open] #optionNote'))
      assert.match(await p.textContent('#optionNote'),/星星|顆星|平台/)
      const frozen=await step()
      assert(frozen.paused)
      assert.deepEqual(await step(10),frozen)
      await target('resumeGame')
      await tap('resumeGame')
      assert(!(await step()).paused)
      // Use a fresh run to check keyboard controls independently of the fall.
      await quit()
      assert.deepEqual(await original(),prior)
      await game('adventure')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      const fresh=await step(2)
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      await checkHUD(3)
      await p.keyboard.down('ArrowRight')
      const right=await step(12)
      assert(right.x>fresh.x+.12&&Math.abs(right.z-fresh.z)<.02,JSON.stringify(right))
      await p.keyboard.up('ArrowRight')
      await step(16)
      await p.keyboard.down('w')
      assert((await step(12)).z<fresh.z-.12)
      await p.keyboard.up('w')
      await p.keyboard.press('Space')
      assert((await step(3)).air)
      await faceLedge()
      await p.keyboard.press('r')
      assert((await step()).climb)
      await p.keyboard.press('Escape')
      assert((await step()).paused)
      await p.keyboard.press('Escape')
      await quit()
      assert.deepEqual(await original(),prior)
      console.log('PASS',width,height,'portrait, lives',lifeSize.join('×'),'HUD, 4-way course movement, two-thumb double jump, climb/release, pause, keyboard and room restore')
    }
    assert.deepEqual(scripts.sort(),['home-run-art.js','home-run.js'],'Load once, even after replay')
    // Only the course uses auto-follow. Original modes keep independent look
    // gestures and keyboard jump after returning from the course.
    const checkOriginalInput=async()=>{
      const {width,height}=p.viewportSize()
      const stick={...await target('joy'),id:1},forward={...stick,y:stick.y-68}
      const view={id:2,x:width*.62,y:height*.49}
      const before=await step()
      await touch('touchStart',stick)
      await touch('touchStart',stick,view)
      await touch('touchMove',forward,{...view,x:view.x+44,y:view.y-70})
      const moving=await step(6)
      assert(moving.pad!==null&&moving.look!==null&&moving.pad!==moving.look)
      assert(moving.tilt>before.tilt+.1&&moving.yaw<before.yaw-.1,JSON.stringify({before,moving}))
      await touch('touchMove',forward,{...view,y:view.y+68})
      assert((await step()).tilt<before.tilt-.1)
      await touch('touchEnd')
      await p.keyboard.press('Space')
      assert((await step(3)).air)
    }
    await game('hide')
    await p.tap('nav [data-page="1"]')
    await tap('btnHideMode')
    const hide=await step()
    assert(!hide.playing&&hide.mode==='hide'&&hide.phase==='hidePhase'&&hide.map==='office2')
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#btnDrawMain'))
    await checkOriginalInput()
    await quit()
    await game('battle')
    await p.tap('nav [data-page="1"]')
    await tap('soloHuman')
    await p.waitForFunction(()=>mp.soloBattle&&!!duel)
    assert(!(await step()).playing)
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#battleHUD'))
    await p.evaluate(()=>{duel.at=mpHostNow()-200})
    await checkOriginalInput()
    await quit()
    assert.deepEqual(errors,[])
    console.log('PASS original solo hide-and-seek and water battle still launch with their own HUDs')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
