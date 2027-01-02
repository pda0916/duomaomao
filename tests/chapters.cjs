// Independent 60 Hz stage checks. Use actual trigger positions and collisions; skip travel and simulate the last boss hit.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,"..")
const {chromium}=require(require.resolve('playwright-core',{paths:[root]}))
const base='https://localhost/duomaomao/'
const html=require(root+'/tests/painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=fs.readFileSync(root+'/home-run.js','utf8').replace('window.HomeRun={','window.runState=()=>level;window.missionHit=resolveBoss;window.HomeRun={')
async function run(){
 const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge',args:['--mute-audio','--disable-background-networking']})
 try{
 const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:390,height:780},deviceScaleFactor:1})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))

 await p.route('**/*',r=>{
  const url=new URL(r.request().url()),file=url.pathname.split('/').pop()
  if(!url.href.startsWith(base))return r.abort()
  if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
  if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
  const src=path.join(root,file)
  if(fs.existsSync(src)&&file&&/\.(?:js|css)$/.test(file))return r.fulfill({path:src})
  return r.abort()
 })
 await p.addInitScript(()=>{
  localStorage.setItem('hideSeekName','測試小白')
  localStorage.setItem('homeRun.tree1.1','{\"won\":true,\"stars\":120}')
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
 await p.goto(base+'index.html?openExternalBrowser=1',{timeout:120000})
 await p.waitForFunction(()=>window.gameReady,null,{timeout:120000})
 for (const file of ['home-run-art','run-cast','run-events','run-missions','home-run']) await p.addScriptTag({url:base+file+'.js'})
 const stages=process.env.STAGES?.split(',').map(Number)||Array.from({length:20},(_,i)=>i+1)
 for(const n of stages){
   if(process.env.STAGES)await p.evaluate(n=>prepareCourse(n),n)
   const result=await p.evaluate(n=>{
     const check=(condition,note)=>{if(!condition)throw Error(runCode(n)+' '+note)}
     if(HomeRun.active)HomeRun.exit(false)
     stopMapBgm(); G.phase=G.mode='menu'
     check(runSoloData.canPlay(n),'locked after clearing previous stages')
     HomeRun.start(n)
     const r=runState(),m=r.mission,hp=r.boss.hp
     const hud=document.querySelector('#chapterQuest')
     check(r.items.length===120&&r.stars===0&&!m.done,'fresh start')
     check(document.querySelector('.runLevel b').textContent===(1+Math.floor((n-1)/5))+'-'+(1+(n-1)%5),'number')
     check(document.querySelectorAll('#chapterQuest').length===1,'one mission panel')
     check(!runSoloData.read(1).stars||n!==1,'old save imported')
     missionHit(0)
     check(r.boss.hp===hp&&!r.boss.active&&!r.journey.gates.length,'guard early hit')
     const how=hud.querySelector('.questHow'),receipt=hud.querySelector('.questPickup')
     check(how.innerText.includes(m.instruction())&&m.instruction().length>3,'no opening instruction')
     hud.firstChild.click()
     const list=hud.querySelector('#missionSteps')
     check(list.innerText.includes(RunMissions.info(n).brief)&&list.querySelector('button'),'missing explanation')
     hud.firstChild.click()
     check(!list.getClientRects().length,'checklist did not close')
     const step=()=>HomeRun.tick(1/60)
     const land=(pos,y=0)=>{
       playerPos.copy(pos);playerPos.y+=y
       G.grounded=!y;G.vy=0;G.climb=false
       r.prevY=playerPos.y+.1;r.floor=pos.y
     }
     r.heroIndex=3
     let frames=0,checkKeys=false,reset=false
     while(!m.done&&frames++<3900){
       check(!r.boss.active&&!r.gateClear,'boss / gate before completion')
       const target=m.target(),label=m.hint()
       check(m.instruction()&&!/undefined|null|NaN/.test(m.instruction()),'missing step for '+label)
       const enemy=r.foes.find(f=>f.questEnemy&&f.obj.visible)
       if(enemy){
         land(enemy.obj.position,.455)
       }else if(target){
         const stomp=target.name==='幽靈'
         land(target,stomp?.46:label.includes('光圈')?.32:0)
       }else{
         const s=r.items.find(i=>!i.taken)
         if(s)land(s.obj.position,-.3)
       }
       step()
       const use=hud.querySelector('.questAction')
       if(n===8&&receipt.textContent.includes('3/3'))check(how.textContent.includes('安裝齒輪')||how.textContent.includes('旗子'),'missing repair guidance')
       if(n===1&&r.journey.count===3&&!checkKeys){
         checkKeys=true;missionHit(0)
         check(!m.done&&!r.boss.active&&r.boss.hp===hp,'third key bypassed rescue')
         check(receipt.innerText.includes('3/3')&&how.innerText.includes('打開籠子')&&how.innerText.includes('神明桌'),'missing rescue guidance')
       }
       if(!use.hidden){
         const before=m.hint()
         use.click()
         const after=m.hint()
         use.click()
         check(after===m.hint(),'repeat tap before update changed state')
         if(n===6)check(before!==after,'clock did not advance')
       }
       if(n===10&&!reset&&m.hint().includes('秒')){
         reset=true
         const a=playerPos.clone()
         a.y=20;land(a)
         for(let i=0;i<3610;i++)m.tick(1/60)
         check(!m.done&&!m.hint().includes('秒'),'sprint timeout retry')
       }
     }
     check(m.done,'stuck '+m.hint()+' '+hud.textContent+' '+JSON.stringify([m.target()?.name,r.stomps,r.stars]))
     check(n!==1||checkKeys,'missing key check')
     check(n!==10||reset,'sprint did not start')
     check(!document.getElementById('runEncounter'),'event still active')
     check(getComputedStyle(hud).display==='none'&&hud.querySelector('.questAction').hidden,'mission covering boss bar')
     if([1,8,20].includes(n)){
       const kind=n===8?'bolt':'snow'
       const actor=r.root.getObjectByName('chapter-mission').children.find(o=>o.userData.companion===kind)
       check(actor?.visible&&actor.userData.questMarkers.every(o=>!o.visible),'missing rescued companion')
     }
     for(let j=0;j<100&&!r.boss.active;j++)step()
     check(r.boss.active&&r.boss.hp>0,'boss did not appear')
     check(!r.journey.gates.length,'portal before defeat')
     missionHit(0)
     check(!r.boss.hp&&r.journey.gates.length===1,'no passage')
     // Open both branches on the real first clear, so the full run can visit
     // every stage without seeding any completion records.
     if(n===1){
       for(const star of r.items){
         if(r.stars>=20)break
         if(!star.taken){land(star.obj.position,-.3);step()}
       }
       check(r.stars>=20,'collect stars before entering the portal')
     }
     land(new THREE.Vector3(...r.journey.gates[0]))
     for(let i=0;i<55&&!r.junction&&G.phase==='play';i++)step()
     check(n===20?G.won&&G.phase==='end':r.junction&&r.junction.pads.length>0,'exit')
     if(n<20)check(r.junction.pads.every(pad=>runSoloData.canPlay(pad.n)),'locked jump destination')
     for(const [merge,a,b] of [[6,4,5],[11,9,10],[16,14,15],[19,17,18]]){
       const won=runSoloData.records()
       check(runSoloData.canPlay(merge)===!!(won[a]&&won[b]),'branch gate '+runCode(merge))
     }
     check(!document.querySelector('#chapterQuest'),'panel cleanup')
     check(localStorage.getItem('homeRun.tree1.1')==='{"won":true,"stars":120}','data modified')
     return [runCode(n),RunMissions.info(n).title,r.stomps,r.stars,frames]
   },n)
   console.log('PASS',...result)
 }
 if(!process.env.STAGES){
   // A short portrait viewport needs room for the joystick and the whole task list.
   await p.setViewportSize({width:320,height:480})
   await p.evaluate(()=>{
     if(HomeRun.active)HomeRun.exit(false)
     G.phase=G.mode='menu';startTestCourse(5)
   })
   const fold=p.locator('#missionFold'),list=p.locator('#missionSteps')
   await fold.tap()
   const box=await list.boundingBox()
   if(!box||box.y+box.height>(await p.locator('#joy').boundingBox()).y)throw Error('checklist covered joystick')
   const cdp=await p.context().newCDPSession(p)
   const touch=(type,dy)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dy?[{x:box.x+40,y:box.y+dy}]:[]})
   await touch('touchStart',box.height-10)
   for(let i=1;i<=6;i++)await touch('touchMove',box.height-10-(box.height-20)*i/6)
   await touch('touchEnd')
   await p.waitForFunction(()=>document.querySelector('#missionSteps').scrollTop>0,null,{timeout:3000})
   await fold.tap()
   if(await list.isVisible())throw Error('list reopened after touch scroll')
   console.log('PASS 320x480 touch scroll, checklist and joystick separation')
 }
 if(errors.length)throw Error(errors.join('\n'))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
