// node tests/roam-narration.cjs — verify event dispatch, independently of audio decoding.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')

function exercise({n,gate}){
  goMenu()
  const log=[],voice=window.HomeRunNarration,say=voice.say
  voice.say=function(id,...args){
    log.push(id)
    return say.call(this,id,...args)
  }
  try{
    HomeRun.start(n)
    const r=runState()
    function check(ok,label){
      if(!ok)throw Error('Stage '+n+' '+label+' '+JSON.stringify({t:r?.time,stars:r?.stars,log}))
    }
    function count(id){return log.filter(v=>v===id).length}
    function frames(amount){
      for(let i=0;i<amount;i++){lastT=performance.now()-1000/30;animate()}
      check(!frameErrorShown,'script error')
    }
    function stand([x,y,z],amount=6){
      playerPos.set(x,y,z);player.group.position.copy(playerPos)
      moveVel.x=moveVel.z=G.jumpT=G.vy=G.airVX=G.airVZ=0
      G.climb=G.airJump=false;G.grounded=true
      r.floor=r.prevY=y;r.airTime=0
      frames(amount)
    }
    check(r?.branch&&r.number===n&&G.phase==='play','expected solo game')
    r.immunity=300
    // Isolate notifications from the random placement of stars, chests and enemies.
    // Resolve the pickups through the same methods as the game and team acknowledgments.
    r.chest.visible=false
    for(const item of [...r.pickups,...r.items,...r.foes])item.obj.visible=false
    frames(62)
    check(count('map'+n)===1&&log.filter(id=>/^map\d+$/.test(id)).length===1,'opening')
    for(const [i,kind] of ['water','wings'].entries()){
      check(!count(kind),'early '+kind)
      HomeRun.resolvePickup('ammo',i,true)
      HomeRun.resolvePickup('ammo',i,true)
      check(count(kind)===1,'single '+kind)
    }
    const s=r.journey
    for(let i=0;i<3;i++){
      const {x,y,z}=s.keys[i]
      stand(n===1?[[-2.1,0,-3.92],[.46,.669,-5.8],[-2.1,0,5.1]][i]:[x,y,z])
      check(s.count===i+1&&count('key1')===1&&count('portal')===Number(i===2),'key '+(i+1))
    }
    check(!count('win'),'opening a portal should not complete a stage')
    if(gate){
      stand(s.gates[0],28)
      check(r.gateClear&&r.stars<20&&!count('boss'),'secret clear')
    }else{
      stand(r.checkpoint)
      for(let i=0;i<20;i++){
        HomeRun.resolvePickup('star',i,true)
        HomeRun.resolvePickup('star',i,true)
        frames(2)
        check(count('half')===Number(i>=9),'halfway')
        check(count('boss')===Number(i>=15),'guardian')
        if(i===15)check(r.boss.active,'guardian not present')
        if(i<19)check(!count('win'),'early victory')
      }
    }
    frames(5)
    check(G.won&&count('win')===1,'victory')
    check(count('map'+n)===1,'repeated opening')
    return log
  }finally{voice.say=say}
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,reducedMotion:'reduce',
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>{
      const url=route.request().url()
      if(!url.startsWith(base))return route.abort()
      const file=new URL(url).pathname.split('/').pop()
      if(file==='index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return route.fulfill({contentType:'text/javascript',body:game})
      if(file==='home-run-art.js')return route.fulfill({path:path.join(root,file)})
      return route.abort()
    })
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','旁白測試')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await page.goto(base+'index.html?roam=1')
    await page.waitForFunction(()=>window.gameReady)
    await page.tap('#runSolo')
    await page.waitForFunction(()=>window.HomeRun?.exploring)
    assert(await page.evaluate(()=>typeof window.HomeRunNarration?.say==='function'),'missing narration module')
    for(let n=1;n<=20;n++)await page.evaluate(exercise,{n,gate:false})
    console.log('PASS all 20 solo openings, water gun, wings, keys, portal, halfway, guardian and victory')
    await page.setViewportSize({width:390,height:675})
    for(const n of [1,2])await page.evaluate(exercise,{n,gate:true})
    assert.deepEqual(errors,[])
    console.log('PASS victory by secret passage in home and office, duplicate pickups and portrait touch')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
