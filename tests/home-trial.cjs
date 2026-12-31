// node tests/home-trial.cjs — optional 1-1 trial. GPU=1 captures visual checks.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(',process.env.GPU?'new THREE.WebGLRenderer(':'new window.NoGpu(')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:844,height:390},deviceScaleFactor:1,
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
      if(['home-run.js','home-run-art.js'].includes(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      localStorage.setItem('homeRun.hero.測試小白','0')
      localStorage.setItem('homeRun.1',JSON.stringify({won:true,stars:5,seconds:4.5}))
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
    await p.goto(base+'index.html?homeTrial=1&classicRun=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const shot=async name=>{if(process.env.GPU)await p.screenshot({path:'../../outputs/try-'+name+'.png',timeout:30000})}
    await p.waitForSelector('#runTrial',{state:'visible'})
    await shot('start')
    await p.tap('#runTrial')
    await p.waitForFunction(()=>window.HomeRun?.trial)
    await p.evaluate(()=>{
      window.steps=(n,dt=1/60)=>{
        for(let i=0;i<n;i++){
          lastT=performance.now()-dt*1000
          animate()
          if(frameErrorShown)throw Error($('err').textContent)
        }
      }
      if(renderer.getContext){
        window.show=renderer.render.bind(renderer)
        renderer.render=()=>{}
      }
      steps(2)
    })
    if(process.env.GPU){
      for(const [name,pos] of [['bar',null],['table',[-3.5,2.69,10.7]],['rug',[-3.45,2.69,2.8]],['slide',[-3.45,3.44,-8.5]],['bridge',[-3.45,3.64,-15.62]],['book',[2.4,3.64,-16]],['goal',[2.4,4.75,-26.3]],['portrait',[-3.5,2.69,10.7]]]){
        if(name==='portrait'){
          await p.setViewportSize({width:390,height:844})
          await p.waitForFunction(()=>camera.aspect<1)
        }
        await p.evaluate(pos=>{
          if(pos){playerPos.set(...pos);runState().floor=pos[1];player.group.position.copy(playerPos);runState().tip=0;$('runTip').textContent="";HomeRun.view(3)}
          steps(1);show(scene,camera)
        },pos)
        await shot(name)
      }
    }else{
      const result=await p.evaluate(()=>{
        const log=[],saved=()=>localStorage.getItem('homeRun.course.1')
        const sentinel=JSON.stringify({won:true,stars:9,officeEntry:{lives:4}})
        localStorage.setItem('homeRun.course.1',sentinel)
        const pos=()=>playerPos.toArray().map(v=>+v.toFixed(2))
        const check=(ok,name)=>{if(!ok)throw Error([name,pos(),G.grounded,G.phase,runState()?.lives,log.slice(-3)].join(' / '))}
        for(const fps of [60,30]){
          const dt=1/fps,r=runState(),hero=playerPos
          const step=()=>{steps(1,dt);check(!r.loss&&r.lives>=3,'unexpected damage')}
          const reach=(axis,target,jump=false)=>{
            const dir=Math.sign(target-hero[axis])
            const key=axis==='z'?dir<0?'d':'a':dir<0?'w':'s'
            if(jump)pressJump()
            keys[key]=true
            for(let i=0;i<fps*4&&dir*(target-hero[axis])>.105&&!r.pole;i++)step()
            keys[key]=false
            for(let i=0;i<fps*.95&&(!G.grounded||i<fps*.2)&&!r.pole;i++)step()
            check(r.pole||Math.abs(target-hero[axis])<.32,'missed '+axis+target)
            log.push(pos().join(','))
          }
          const right=(z,j)=>reach('z',z,j)
          const bounce=()=>{
            check(G.grounded,'walking must not trigger a spring')
            pressJump()
            for(let i=0;i<fps;i++){
              const vy=G.vy
              step()
              if(vy<0&&G.vy>6)return
            }
            check(false,'no landing bounce')
          }
          right(23.25);right(21.55,true);right(13.45)
          right(11.12);right(8.25,true)
          right(5.5)
          if(fps===30){
            reach('x',-6.58)
            keys.d=true
            for(let i=0;i<fps&&!r.ride;i++)step()
            keys.d=false;check(r.ride,'enter tube')
            for(let i=0;i<fps*2&&r.ride;i++)step()
            check(!r.ride&&hero.z<-4,'exit tube')
            reach('x',-3.45)
          }else{
            right(-.81);bounce();right(-4.4)
          }
          right(-9.12)
          right(-11.7,true);right(-15.53,true)
          reach('x',-1.1);reach('x',1.8,true);reach('x',2.4)
          right(-16.79);right(-19.41,true);right(-22.6,true);right(-25.5,true);right(-26.31)
          check(HomeRun.springReady,'last spring')
          bounce();right(-28.33)
          check(G.phase==='end'&&G.won&&r.flagScore>0&&$('runNext').hidden,'flag')
          check(saved()===sentinel,'overwrote solo save')
          HomeRun.restart()
          check(HomeRun.trial&&playerPos.z>25,'trial restart')
        }
        return log
      })
      console.log('PASS spring + tunnel at 60/30 fps, trial finish, replay, no save changes',result.length)
      const cdp=await p.context().newCDPSession(p)
      const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      const finger={id:1,x:100,y:300},right={...finger,x:178}
      const jump=await p.locator('#btnJump').boundingBox()
      const thumb={id:2,x:jump.x+jump.width/2,y:jump.y+jump.height/2}
      await touch('touchStart',finger)
      await touch('touchMove',right)
      await p.evaluate(()=>steps(14))
      await touch('touchStart',right,thumb)
      await p.evaluate(()=>steps(6))
      assert(await p.evaluate(()=>playerPos.z<25&&G.vy>0&&G.airJump&&camYaw===Math.PI/2))
      await touch('touchEnd')
      assert(await p.isHidden('#btnAction')&&await p.isHidden('#btnClimb'))
      await p.evaluate(()=>{
        HomeRun.restart()
        keys.a=true
        runState().lives=1
        for(let i=0;i<380&&G.phase!=='end';i++)steps(1)
        keys.a=false
        if(G.phase!=='end'||G.won||JSON.parse(localStorage.getItem('homeRun.course.1')).stars!==9)throw Error('trial loss')
        goMenu()
      })
      await p.tap('#runSolo')
      await p.waitForFunction(()=>window.HomeRun?.active)
      assert(await p.evaluate(()=>!HomeRun.trial&&camYaw===0&&!document.body.classList.contains('homeTrial')))
      assert(await p.isVisible('#btnAction')&&await p.isVisible('#btnClimb'))
      console.log('PASS touch run and jump, loss preserves save, original controls restored')
    }
    assert.deepEqual(errors,[])
    console.log('PASS trial start')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,850));process.exitCode=1})
