// node tests/roam-narration.cjs — verify event dispatch, independently of audio decoding.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={start','window.runState=()=>level;window.testLoss=lose;window.testBolt=updateAmmo;window.HomeRun={start')

function exercise({n,route}){
  goMenu()
  for(const k of Object.keys(localStorage))if(k.startsWith('homeRun.tree1.'))localStorage.removeItem(k)
  const log=[],voice=window.HomeRunNarration,say=voice.say
  voice.say=function(id,...args){
    log.push(id)
    return say.call(this,id,...args)
  }
  try{
    startTestCourse(n)
    const r=runState()
    function check(ok,label){
      if(!ok)throw Error('Stage '+n+' '+route+' '+label+' '+JSON.stringify({t:r?.time,stars:r?.stars,keys:r?.journey?.count,log}))
    }
    function count(id){return log.filter(v=>v===id).length}
    function stillPlaying(label){
      check(!r.gateClear&&!G.won&&!count('win')&&G.phase==='play',label)
    }
    function frames(amount){
      for(let i=0;i<amount;i++){lastT=performance.now()-1000/60;animate()}
      check(!frameErrorShown,'script error')
    }
    function stand([x,y,z],amount=12){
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
    if(n===1&&route==='keysFirst'){
      const f=r.foes[0],origin=playerPos.clone();
      origin.y+=.31;
      const fire=()=>{
        r.bolt.position.copy(origin);
        r.shots.push({from:origin,dir:new THREE.Vector3(0,0,-1),travel:0,start:r.time-.05});
        testBolt(r,playerPos);
      };
      f.obj.visible=true;f.obj.position.copy(playerPos);f.obj.position.z-=.52;
      f.armored=true;f.cracked=1;
      fire();
      check(f.cracked===2&&f.obj.visible&&!count("pop"),"no knockout line on armor");
      fire();
      check(!f.obj.visible&&count("pop")===1,"one line on water-gun knockout");
      fire();
      check(count("pop")===1,"no line on a miss");
    }
    const s=r.journey,missingKey=route==='starsFirst'
    check(s.gates.length===0&&!r.boss.active,'no initial passage')
    function collectKey(i){
      const {x,y,z}=s.keys[i]
      stand([x,y,z])
      check(s.count===i+1&&count('key1')===1&&count('key2')===Number(i>=1)&&!count('portal')&&count('boss')===Number(i===2),'key '+(i+1))
      stillPlaying('picking up a key should not complete a stage')
    }
    collectKey(0)
    collectKey(1)
    if(!missingKey)collectKey(2)
    if(route==='keysOnly'){
      check(r.stars===0&&!['ten','chain','sixty','hundred','allStars'].some(count),'unexpected star progress')
    }else{
      stand(r.checkpoint)
      check(r.goal===120&&r.items.length===120,'route size')
      const startLives=r.lives
      let chains=0
      for(let i=0;i<120;i++){
        HomeRun.resolvePickup('star',i,true)
        HomeRun.resolvePickup('star',i,true)
        if(i===119){
          check(r.seekingKeys&&r.trail.visible,'full stars must restore the exit guide')
          const hint=$('runTip').textContent
          check(hint.includes('120 星集滿')&&hint.includes(missingKey?'還缺「'+s.token+'」× 1':'擊敗魔王開啟密道'),'ending hint '+hint)
        }
        frames(2)
        check(r.stars===i+1,'duplicate star')
        check(!count('half')&&count('ten')===Number(i>=9),'ten-star prompt')
        if((i+1)%5===0&&i!==9&&(i+1)%20!==0)chains++
        check(r.streak===i+1&&count('chain')===chains,'chain dispatch and milestone priority')
        check(count('sixty')===Number(i>=59)&&count('hundred')===Number(i>=99)&&count('allStars')===Number(i>=119),'60, 100 and 120-star milestones')
        check(r.lives===startLives+Math.floor((i+1)/20),'life reward for each 20 stars')
        check(count('boss')===Number(!missingKey)&&r.boss.active===!missingKey,'guardian depends on keys')
        check(!count('guideGate')&&!count('findKeys'),'must not overlap allStars with a second voice')
        stillPlaying('stars alone should not complete a stage')
      }
      if(missingKey){
        check(!s.gates.length,'early passage')
        stillPlaying('gate must stay locked with only two relics')
        collectKey(2)
      }
    }
    check(!s.gates.length&&r.boss.active&&!count('defeat'),'boss before passage')
    const spot=r.bossGateAt()
    HomeRun.resolveBoss(0)
    HomeRun.resolveBoss(0)
    const gate=s.gates[0]
    check(gate&&s.gates.length===1&&gate.every((v,i)=>v===spot[i])&&count('defeat')===1,'defeat opens one gate')
    // A short visit must not count toward the next attempt. Use the live
    // game clock so a delayed browser frame cannot shorten the hold check.
    stand(gate,13)
    stillPlaying('short visit')
    stand(r.checkpoint,2)
    stand(gate,1)
    stillPlaying('gate entry')
    const entered=r.time
    for(let i=0;i<50&&!G.won;i++){
      frames(1)
      if(r.time-entered<.65)stillPlaying('gate cleared before 0.65 seconds')
    }
    check(r.gateClear&&r.time-entered>=.65&&r.time-entered<=.71,'gate hold duration')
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
      localStorage.setItem('homeRun.hero.旁白測試','0')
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
    if(!await page.isVisible('#runSolo')){
      await page.tap('#adventureEntry')
      await page.tap('nav [data-page="1"]')
    }
    await page.tap('#runSolo')
    await page.waitForFunction(()=>window.HomeRun?.exploring)
    assert(await page.evaluate(()=>typeof window.HomeRunNarration?.say==='function'),'missing narration module')
    for(let n=1;n<=20;n++)await page.evaluate(exercise,{n,route:'keysFirst'})
    console.log('PASS 20 solo openings, water gun, wings, keys, portal, chains, 10/60/100/120-star voice events, guardian, exit hint and timed gate victory')
    await page.setViewportSize({width:390,height:675})
    for(let n=1;n<=20;n++)await page.evaluate(exercise,{n,route:'starsFirst'})
    console.log('PASS 20 solo missing-relic hints, guardian gates and interrupted holds')
    for(const n of [1,2])await page.evaluate(exercise,{n,route:'keysOnly'})
    const warnings=await page.evaluate(()=>{
      const voice=window.HomeRunNarration,say=voice.say
      try{
        return [[0,3,true],[0,3,false],[3,3,true],[0,1,true]].map(([hero,lives,hit])=>{
          goMenu()
          HomeRun.start(1)
          const r=runState(),events=[]
          r.heroIndex=hero;r.lives=lives
          voice.say=id=>events.push(id)
          testLoss(r,hit?playerPos.clone():null)
          return [r.lives,events]
        })
      }finally{voice.say=say}
    })
    assert.deepEqual(warnings,[[2,['bump']],[2,['fall']],[3,[]],[0,[]]])
    console.log('PASS distinct hit and fall reactions with lives left, silent on invincible hero or last life')
    assert.deepEqual(errors,[])
    console.log('PASS home and office gate victories without stars, duplicate pickups and portrait touch')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
