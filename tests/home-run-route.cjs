// node tests/home-run-route.cjs — offline game simulation and 1-1 playthrough.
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
    const errors=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
    p.setDefaultTimeout(15000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,file),'utf8').replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')})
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
    await p.tap('#adventureEntry')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.evaluate(()=>{
      window.frames1=(count,dt=1/60)=>{
        for(let i=0;i<count;i++){
          lastT=performance.now()-dt*1000;animate()
          if(frameErrorShown)throw Error($('err').textContent)
        }
      }
    })
    // Play from the real spawn to the gate with movement, jump and climb inputs only.
    const tap=id=>p.tap('#'+id)
    const frames=(n,dt)=>p.evaluate(([n,dt])=>frames1(n,dt),[n,dt])
    const state=()=>p.evaluate(()=>{
      const r=runState()
      return {p:playerPos.toArray(),stars:r.stars,hearts:r.hearts,phase:G.phase,won:G.won,climb:G.climb,
        tip:$('runTip').textContent,save:JSON.parse(localStorage.getItem('homeRun.1'))}
    })
    for(const fps of [60,30]){
      await p.keyboard.down('w')
      await frames(110*fps/60,1/fps)
      const desk=await state()
      assert(desk.p[1]>1&&desk.stars===3,JSON.stringify(desk))
      await tap('btnJump')
      await frames(98*fps/60,1/fps)
      const seat=await state()
      assert(seat.stars===5&&seat.p[2]<-6,JSON.stringify(seat))
      await tap('btnClimb')
      await frames(2*fps,1/fps)
      await p.keyboard.up('w')
      const goal=await state()
      assert(goal.won&&goal.phase==='end'&&goal.hearts===3&&goal.save.stars===5,JSON.stringify(goal))
      assert(await p.isVisible('#btnAgain'))
      assert.match(await p.textContent('#runBest'),/過關.*5\/10/)
      console.log('PASS '+fps+' fps: trampoline, book jump, sofa, climbing, 5 stars and saved win')
      await tap('btnAgain')
      const fresh=await state()
      assert(fresh.phase==='play'&&fresh.stars===0&&fresh.hearts===3,JSON.stringify(fresh))
    }

    // Isolate out-of-order pickups, enemy contacts and alternative routes in the same live scene.
    await p.evaluate(()=>{
      window.put=(x,y,z)=>{
        playerPos.set(x,y,z);player.group.position.copy(playerPos)
        G.grounded=true;G.climb=false;G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        runState().prevY=y
      }
      put(.46,1.45,-6.39);frames1(2)
    })
    const locked=await state()
    assert(locked.phase==='play'&&locked.tip.includes('還差 5'),JSON.stringify(locked))
    const hit=()=>p.evaluate(()=>{
      const r=runState(),enemy=r.foes[1]
      r.immunity=0
      put(enemy.x+enemy.range*Math.sin(r.time*2.25),0,enemy.z)
      frames1(1)
      return [r.hearts,playerPos.z]
    })
    assert.deepEqual(await hit(),[2,.47])
    const loot=await p.evaluate(()=>{
      const r=runState()
      put(-2.83,.59,-3.06);frames1(26)
      const {obj,box}=r.ferry
      put(obj.position.x,box.maxY,obj.position.z)
      const x=playerPos.x
      frames1(24)
      return [r.treasure,r.chest.userData.lid.rotation.x,r.hearts,Math.abs(obj.position.x-playerPos.x),Math.abs(x-playerPos.x),r.stars]
    })
    assert(loot[0]&&loot[1]<-1&&loot[2]===3&&loot[3]<.01&&loot[4]>.01&&loot[5]===2,JSON.stringify(loot))
    const stomp=await p.evaluate(()=>{
      const r=runState(),enemy=r.foes[0]
      put(enemy.obj.position.x,1.62,enemy.z)
      G.vy=-2;G.grounded=false
      frames1(4)
      return [r.stomps,enemy.obj.visible,G.vy,r.hearts]
    })
    assert(stomp[0]===1&&!stomp[1]&&stomp[2]>0&&stomp[3]===3,JSON.stringify(stomp))
    for(const expected of [2,1,0])assert.equal((await hit())[0],expected)
    await frames(62)
    const lost=await state()
    assert(!lost.won&&lost.phase==='end'&&lost.save.stars===5,JSON.stringify(lost))
    console.log('PASS locked gate, hits, respawn, chest, moving platform, stomp, game over and prior record')
    await tap('btnAgain')
    const missed=await p.evaluate(()=>{
      const r=runState(),missed=[]
      for(const [i,s] of r.items.entries()){
        const {x,y,z}=s.obj.position
        put(x,Math.max(0,y-.28),z);frames1(2)
        if(s.obj.visible)missed.push(i)
      }
      put(.46,1.45,-6.39);frames1(51)
      return missed
    })
    assert.deepEqual(missed,[])
    assert.equal((await state()).save.stars,10)
    await tap('btnEndMenu')
    await p.reload()
    await p.waitForFunction(()=>window.gameReady)
    assert.match(await p.textContent('#runBest'),/過關.*10\/10/)
    console.log('PASS all stars, return to menu and progress after reload')
    await p.evaluate(()=>{
      const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,'#12ab9e@7f7fff']))
      localStorage.setItem('dm.outfits.1',JSON.stringify({0:{art}}))
    })
    await tap('adventureEntry')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await tap('configBtn')
    await p.tap('#optionHelp summary')
    await p.selectOption('.runPaint select','0')
    const color=()=>p.evaluate(()=>Object.values(paintParts).every(part=>part.solid==='#12ab9e@7f7fff'))
    assert(await color())
    await tap('menuBack')
    await tap('adventureEntry')
    await p.waitForFunction(()=>window.HomeRun?.active)
    assert(await color())
    console.log('PASS choose and restore a locally painted character')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
