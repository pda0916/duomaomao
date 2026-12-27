// node tests/home-run-route.cjs — play all seven adventure courses with the normal game controls.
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
    await p.goto(base+'index.html?openExternalBrowser=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    assert.doesNotMatch(await p.textContent('#runBest'),/過關/)
    await p.tap('#adventureEntry')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.evaluate(()=>{
      window.frames1=(count,dt=1/60)=>{
        for(let i=0;i<count;i++){
          lastT=performance.now()-dt*1000;animate()
          if(frameErrorShown)throw Error($('err').textContent)
        }
      }
      window.put=(x,y,z)=>{
        playerPos.set(x,y,z);player.group.position.copy(playerPos)
        G.grounded=true;G.climb=false;G.vy=G.airVX=G.airVZ=moveVel.x=moveVel.z=0
        runState().prevY=y
      }
      window.jumpFinish=(fps=60)=>{
        const r=runState(),base=r.arch.position
        if(r.pole||G.phase!=='play'||!G.grounded||Math.abs(playerPos.y-base.y)>.01||Math.hypot(moveVel.x,moveVel.z)<1.55)
          throw Error('Invalid run-up '+[playerPos.toArray(),moveVel.z,G.grounded])
        // One jump and immediately release all movement. No grab, climb or release input.
        pressJump()
        if(!r.pole||G.phase!=='play')throw Error('Missed finish jump '+playerPos.toArray())
        let peak=0
        for(let n=0;n<1.2*fps&&G.phase==='play';n++){
          frames1(1,1/fps)
          if(G.climb)throw Error('Flag jump unexpectedly started climbing')
          peak=Math.max(peak,playerPos.y-base.y)
        }
        if(!G.won||G.phase!=='end'||r.flagScore!==5000||peak<3.55)
          throw Error('Failed to auto-score at the peak '+[G.phase,r.flagScore,peak])
      }
      // Observe both effects frame by frame, including the last life.
      window.checkLoss=(kind,fps=60)=>{
        const r=runState(),lives=r.lives-1,stars=r.stars,body=player.group
        const hit=kind==='hit',notice=$('runFall'),frame=()=>frames1(1,1/fps)
        if(hit){
          const foe=r.foes.find(f=>f.obj.visible)
          r.immunity=0
          put(foe.obj.position.x,foe.y,foe.obj.position.z)
          frame()
        }else{
          for(let i=0;i<2*fps&&!HomeRun.falling;i++)frame()
        }
        keys.d=false
        if(!HomeRun[kind])throw Error("Never entered "+kind+" state at "+playerPos.toArray())
        const y=body.position.y,scale=body.scale.y
        let count=0,moved=false,vanished=false,shown=false
        while(HomeRun[kind]&&count<fps*2){
          if(G.phase!=='play'||r.lives!==lives||r.stars!==stars||!$('endWrap').classList.contains('hidden')||
              HomeRun[hit?'falling':'hit']||notice.classList.contains('hit')!==hit)
            throw Error("Competing state during "+kind+" "+[G.phase,r.lives,r.stars,notice.className])
          if(!body.visible||body.scale.y<scale*.8)vanished=true
          if(body.visible&&(hit?body.position.y>y+.05:body.position.y<y-.1))moved=true
          if(!notice.hidden&&/−1\s*命/.test(notice.textContent))shown=true
          frame()
          count++
        }
        if(count<fps*.36||HomeRun.hit||HomeRun.falling||!shown||!moved||!vanished)
          throw Error("Missing death effect "+JSON.stringify({kind,count,fps,shown,moved,vanished}))
        if(r.lives!==lives||r.stars!==stars||G.phase!==(lives?'play':'end')||!notice.hidden)
          throw Error("Bad "+kind+" result "+[G.phase,r.lives,r.stars])
        if(lives&&(!body.visible||!G.grounded||Math.hypot(...r.checkpoint.map((v,i)=>v-playerPos.getComponent(i)))>.01))
          throw Error("Missed checkpoint respawn "+playerPos.toArray())
      }
    })
    const tap=id=>p.tap('#'+id)
    // Every selectable course must have an input-only route to the top at both frame rates.
    // Keep fixed-position contact checks separate from these full playthroughs.
    const traverse=async (fps,branch='direct')=>p.evaluate(({fps,branch})=>{
      const r=runState(),p=playerPos
      const initialLives=r.lives,initialScore=r.score
      const landed=new Set()
      const info=()=>[...p.toArray().map(n=>n.toFixed(2)),r.stars,r.lives,r.at,G.phase,$("runTip").textContent].join(" ")
      const advance=(n=1)=>{
        frames1(n,1/fps)
        // Finishing by double-jumping over a broken moving platform is not a landing test.
        if(G.grounded)for(const {box} of r.slides){
          if(Math.abs(p.y-box.maxY)<.01&&p.x>=box.minX&&p.x<=box.maxX&&p.z>=box.minZ&&p.z<=box.maxZ)
            landed.add(box)
        }
        const extra=Math.floor((r.credit+r.stars)/20)+Math.floor(r.score/10000)-Math.floor(initialScore/10000)
        if(r.lives!==initialLives+extra)throw Error("Unexpected hit or bonus "+info())
      }
      const go=(key,goal,action)=>{
        if(r.pole)throw Error('Pole activated before jumping '+info())
        const axis=key==='w'||key==='s'?'z':'x',dir=key==='a'||key==='w'?-1:1
        keys[key]=true
        if(action==='jump')pressJump()
        if(action==='climb')pressClimb()
        let left=Math.ceil((2+Math.abs(goal-p[axis]))*fps)
        while((goal-p[axis])*dir>.012&&G.phase!=='end'){
          if(!left--)throw Error("Stopped short of "+key+" "+goal+" "+info())
          advance()
        }
        keys[key]=false
      }
      const rest=()=>advance(Math.ceil(.30*fps))
      const fire=()=>{
        const before=r.shotKills
        if(!HomeRun.fire())throw Error('Could not shoot '+info())
        advance(Math.ceil(fps*.35))
        if(r.shotKills!==before+1)throw Error('Missed shot '+info()+' '+JSON.stringify(r.foes.filter(f=>f.obj.visible).map(f=>f.obj.position.toArray())))
      }
      const checkpoint=n=>{if(r.at!==n)throw Error("Missed checkpoint "+n+" "+info())}
      if(r.number===1){
        if(branch==='pans'){
          go('s',27.67);rest()
          go('d',8.92);rest()
          go('s',28.07);go('s',28.87,'jump');rest()
          go('w',28.39);go('w',26.24,'jump');rest()
          go('d',10.44);rest()
          go('w',25.85);go('w',23.19,'jump');go('w',20.4,'jump');go('w',17.78,'jump');go('w',10.3,'jump');rest()
          if(r.items[9].obj.visible||!G.grounded||Math.abs(p.y-3.98)>.03)throw Error("Pan shortcut "+info())
          return info()
        }
        // Cross the kitchen bar and dining table before turning toward the living room.
        go('w',25);go('w',22.40,'jump');go('w',19.60,'jump');go('w',10.34);rest()
        checkpoint(1)
        if(branch.startsWith('stairs')){
          go('d',-2.10);go('d',.12,'jump');go('d',3.20,'jump');go('d',6.20,'jump');go('d',10.60,'jump');rest()
          if(branch==='stairsJump'){
            // A double jump skips a tread. Previously we lost a life just above the arrow.
            go('w',5.55);go('w',4.82,'jump');go('w',2.12,'jump');rest()
            if(!G.grounded||Math.abs(p.y-.76)>.03)throw Error('Missed arrow step '+info())
            go('a',6.05);rest();go('w',.10);rest()
          }else if(branch==='stairsWalk'){
            // Walk past the arrow to the lower landing and turn left without jumping.
            go('w',.12);rest()
            if(!G.grounded)throw Error('Missed lower landing '+info())
            go('a',6.05);rest()
          }else{
            go('w',2.80);rest();go('a',8.90);go('a',6.72,'jump');rest();go('w',.10,'jump');rest()
          }
        }else{
          if(branch==='entry'){
            go('w',4.36);rest();go('a',-7.95);go('a',-9.55,'jump');rest()
            go('w',2.65);rest();go('a',-11.74,'jump');rest();go('w',.26);rest()
          }else{
            go('w',.10);rest()
          }
          go('d',1.00);go('d',3.62,'jump');go('d',5.80,'jump');rest()
        }
        if(branch==='entry'||branch.startsWith('stairs')){
          if(r.items[branch==='entry'?8:9].obj.visible||!G.grounded||Math.abs(p.y-1.48)>.01)
            throw Error('Missed '+branch+' pickup or living room landing '+info())
          if(branch==='stairsWalk'){
            // Both bottom treads must be safe, but stepping off the far edge still costs one life.
            go('d',11.20);rest();go('w',-1.50);rest()
            if(!G.grounded||p.z>=-1.4)throw Error('Missed bottom tread '+info())
            // Turning at the very end should also connect to the pad bridge.
            go('w',-1.95);rest();go('a',6.05);rest()
            if(!G.grounded||Math.abs(p.y-1.48)>.01)throw Error('Gap at late turn '+info())
            go('d',11.20);rest()
            keys.w=true
            checkLoss('falling',fps)
            keys.w=false
          }
          return info()
        }
        go('w',-5.34);rest()
        go('a',-3.27);rest()
        checkpoint(2)
        go('w',-6.85);go('w',-9.64,'jump');go('w',-12.49,'jump');go('w',-14.87,'jump');rest()
        checkpoint(3)
        if(branch==='sofa'){
          go('w',-18.06);rest()
          go('d',1.32);rest()
          go('w',-21.86);rest()
          go('d',2.89);rest();go('w',-22.58);go('w',-26.02,'jump');rest()
          go('d',4.54);go('d',6.24,'jump');rest()
          go('w',-27.04);go('w',-27.86,'climb');rest()
          go('w',-29.28,'jump');rest()
          // Land beside the pole, walk around it, and run up from the front of the platform.
          go('a',2.83);go('a',1.40,'jump');rest()
          go('s',-27.01);rest();go('a',.65);rest()
        }else{
          go('d',-.88);go('d',1.45,'jump');go('d',4.12,'jump');go('d',6.39,'jump');rest()
          go('w',-16.20);go('w',-17.65,'climb');rest()
          checkpoint(4)
          go('a',6.00);rest()
          go('w',-22.99);rest()
          go('a',5.79);go('a',3.03,'jump');go('a',.69,'jump');rest()
        }
        go('w',-27.26)
      }else if(r.number===2){
        // Number keys, ruler, copier trampoline, filing wall and moving trays.
        go('w',-.95);go('w',-3.60,'jump');go('w',-6.50,'jump');go('w',-8.60,'jump');rest()
        checkpoint(1)
        go('a',-6.90);rest()
        go('w',-14);go('w',-15.29,'climb');rest()
        checkpoint(2)
        go('d',-6.15);go('d',-3.17,'jump');go('d',-.23,'jump');go('d',2.34,'jump');rest()
        go('w',-18.62);go('w',-22.38,'jump');rest()
        checkpoint(3)
        go('a',1.54);go('a',-1.24,'jump');go('a',-4.18,'jump');go('a',-6.10,'jump');rest()
        go('w',-28.87);rest()
        go('d',-5.98);go('d',-3.22,'jump');go('d',-.78,'jump');rest()
        go('w',-30.54)
      }else if(r.number===3){
        go('w',4.95);go('w',3.23,'jump');rest()
        go('w',1.55,'jump');rest();go('w',.11,'jump');rest()
        checkpoint(1);fire()
        go('d',-10.61);go('d',-8.26,'jump');rest();checkpoint(2);fire()
        go('d',-2.54);rest();fire();go('d',1.72);rest();fire()
        go('d',7.76);rest();checkpoint(3)
        go('w',-4.60);rest();fire()
        go('d',8.42);go('d',10.71,'jump');rest()
        go('d',11.44);go('d',13.22,'jump');rest()
        go('w',-7.24);go('w',-8.95,'jump');rest();checkpoint(4)
        go('a',9.82);go('a',8.18,'jump');rest();go('a',7.54)
      }else if(r.number===4){
        go('w',6.31);rest()
        go('a',12.16);go('a',9.77,'jump');rest();checkpoint(1);fire()
        go('w',3.66);rest();go('a',9.18);go('a',7.92,'jump');rest()
        go('a',7.47);go('a',6.11,'jump');rest()
        go('w',2.69);rest();fire();go('w',1.10);rest();checkpoint(2)
        go('a',5.16,'jump');rest();go('w',.1,'jump');rest();fire()
        go('a',3.15,'jump');rest();go('a',2.55);go('a',.29,'jump');rest();fire()
        go('a',-1.01);go('a',-3.26,'jump');rest()
        go('a',-4.13);go('a',-5.88,'jump');rest();rest();checkpoint(3)
        go('w',-3.47);rest();fire();go('a',-6.55);go('a',-7.70,'jump');rest();fire()
        go('a',-8.20);go('a',-9.49,'jump');rest();rest();checkpoint(4)
        go('w',-6.08);rest();go('a',-10.92,'jump');rest()
        go('a',-11.62,'jump');go('a',-13.10,'jump');rest();rest();go('w',-7.81)
      }else if(r.number===5){
        // Across both rows of vendor roofs, turning twice at the rear stalls.
        go('w',5.61);fire()
        go('w',4.90);go('w',2.26,'jump');rest();fire()
        go('w',1.28);go('w',-1.37,'jump');rest();checkpoint(1);fire()
        go('w',-2.34);go('w',-5.02,'jump');rest()
        go('w',-5.91);go('w',-7.82,'jump');rest();rest();checkpoint(2);fire()
        go('a',4.26);go('a',1.93,'jump');rest();fire()
        go('a',1.08);go('a',-2.02,'jump');rest()
        go('a',-2.95);go('a',-5.56,'jump');rest();checkpoint(3)
        go('s',-7.29);go('s',-5.02,'jump');rest();fire()
        go('s',-4.13);go('s',-1.41,'jump');rest();checkpoint(4);fire()
        go('s',-.51);go('s',2.24,'jump');rest()
        go('s',3.11);go('s',5.42,'jump')
      }else if(r.number===6){
        // Courtyard stairs, west wall, terracotta roofs and the bell arcade.
        go('w',8.1);go('w',6.25,'jump');rest();fire()
        go('w',5.72);go('w',3.33,'jump');rest()
        go('d',-9.02);rest();go('w',-.73);rest();checkpoint(1);fire()
        go('w',-1.04);go('w',-2.01,'jump');go('w',-3.88,'jump');rest();fire()
        go('a',-9.43);go('a',-10.7,'jump');rest()
        go('a',-10.99);rest()
        pressClimb();keys.w=true
        for(let i=0;i<fps*4&&G.climb;i++)advance()
        keys.w=false;rest()
        go('a',-12.18);rest();go('w',-5.82);fire()
        go('w',-6.12);go('w',-8.18,'jump');rest()
        go('d',-11.22);fire();go('d',-11);go('d',-10.1,'jump');go('d',-7.8,'jump');rest()
        go('d',-5.59);rest();checkpoint(2)
        go('s',-6.55);rest();fire()
        go('d',-4.29);rest();go('s',-5.97);go('s',-3.76,'jump');rest()
        go('d',-1.7);go('d',.19,'jump');rest();fire()
        go('d',.74);go('d',1.77,'jump');go('d',3.34,'jump');rest()
        go('d',6.12);rest();checkpoint(3);fire()
        go('d',6.62);go('d',8.73,'jump');advance(Math.ceil(fps*.72));checkpoint(4)
        go('w',-4.25);go('w',-6.05,'jump');rest()
        go('w',-6.38);go('w',-7.30,'jump');go('w',-8.05,'jump');advance(Math.ceil(fps*.96))
        go('w',-8.62)
      }else if(r.number===7){
        // Shop roofs, station, bus lane, west deck, taxi and a real 101 wall climb.
        go('w',7.84);fire();go('w',5.07);go('w',3.38,'jump');rest();fire()
        go('w',2.83);go('w',1.65,'jump');go('w',.13,'jump');rest()
        go('w',-1.54);fire();go('w',-1.64);go('w',-2.67,'jump');go('w',-5.30,'jump');rest()
        checkpoint(1);fire();go('a',11.62);go('a',8.18,'jump');rest()
        go('s',-2.31);fire();go('s',2.05);fire();go('s',5.06);rest();checkpoint(2)
        go('a',6.23);go('a',4.79,'jump');rest();fire()
        go('a',4.26);go('a',2.89,'jump');rest()
        go('s',5.97);rest();checkpoint(3)
        go('a',2.23);go('a',-.37,'jump');rest();fire()
        go('a',-1.06);go('a',-3.11,'jump');rest()
        go('w',5.69);rest()
        go('a',-4.00);go('a',-5.1,'jump');go('a',-7.62,'jump');rest();fire()
        go('w',2.14);rest();checkpoint(4)
        go('d',-6.32);go('d',-4.04,'jump');rest()
        go('s',2.64);rest();go('d',-3.57);go('d',-2.54,'jump');go('d',-1.23,'jump');rest()
        go('w',2.05);rest();checkpoint(5)
        pressClimb();keys.w=true
        for(let i=0;i<fps*16&&G.climb;i++)advance()
        keys.w=false;rest()
        go('w',.24)
      }else throw Error('Add a playable route for course '+r.number)
      if(r.number>=3&&(r.stars!==10||r.at!==r.checks.length||r.foes.length!==r.number+2||r.shotKills!==r.foes.length))
        throw Error('Incomplete new course '+info()+' kills '+r.shotKills)
      if(branch==='direct'&&landed.size!==r.slides.length)throw Error('Missed moving platform '+info())
      jumpFinish(fps)
      advance(fps)
      return {won:G.won,stars:r.stars,lives:r.lives,score:r.score,stage:r.number,seconds:r.time,details:info()}
    },{fps,branch})
    const entry=()=>p.evaluate(()=>{
      const r=runState()
      return [r.number,r.lives,r.stars,r.credit,r.score,G.phase]
    })
    for(const fps of [60,30]){
      const goal=await traverse(fps)
      console.log(fps,'fps home',goal)
      assert(goal.stage===1&&goal.won&&goal.score===5000&&goal.lives===3&&goal.stars>=5,goal.details)
      assert(await p.isVisible('#runNext'))
      await tap('runNext')
      const officeStart=[2,goal.lives,0,goal.stars,goal.score,'play']
      assert.deepEqual(await entry(),officeStart)
      const office=await traverse(fps)
      console.log(fps,'fps office',office)
      assert(office.stage===2&&office.won&&office.score===10000&&office.lives===4+Math.floor((goal.stars+office.stars)/20)&&office.stars>=5,office.details)
      const covered=new Set([goal.stage,office.stage])
      let previous=office
      for(let n=3;n<=7;n++){
        await tap('runNext')
        assert.deepEqual(await entry(),[n,previous.lives,0,(goal.stars+office.stars+(n-3)*10)%20,previous.score,'play'])
        const result=await traverse(fps)
        console.log(fps,'fps course',n,result)
        assert(result.stage===n&&result.won&&result.score===n*5000,result.details)
        covered.add(result.stage)
        previous=result
      }
      await tap('btnEndMenu')
      await tap('adventureEntry')
      assert.equal(covered.size,await p.locator('#runPicker .runChoice').count(),'A selectable course lacks an input-only route at '+fps+' fps')
      await tap('runLoop')
      assert.deepEqual(await entry(),[1,previous.lives,0,(goal.stars+office.stars+50)%20,previous.score,'play'])
      await tap('configBtn')
      await tap('menuBack')
      await tap('adventureEntry')
      await tap('runOffice')
      assert.deepEqual(await entry(),officeStart)
      // Take one hit on the ruler, then walk off the starting platform.
      await p.evaluate(fps=>{
        const r=runState()
        const enemy=r.foes[0],lives=r.lives
        put(enemy.x,enemy.y,enemy.z)
        frames1(2,1/fps)
        if(HomeRun.hit||HomeRun.falling||r.lives!==lives)throw Error('Spawn immunity lost')
        checkLoss('hit',fps)
        for(let n=r.lives;n>0;n--){
          keys.d=true
          checkLoss('falling',fps)
        }
        frames1(60)
      },fps)
      assert.equal(await p.textContent('#btnAgain'),'從第一關重來')
      assert.deepEqual(await entry(),[2,0,0,goal.stars,goal.score,'end'])
      await tap('btnAgain')
      assert.deepEqual(await entry(),[1,3,0,0,0,'play'])
      assert(await p.evaluate(()=>!HomeRun.hit&&!HomeRun.falling&&$('runFall').hidden&&player.group.visible))
      console.log('PASS',fps,'fps office immunity, hit, fall, single deduction, delayed game over and clean restart')
    }
    for(const [branch,fps] of [['pans',60],['entry',60],['stairs',60],
      ['stairsJump',60],['stairsJump',30],['stairsWalk',60],['stairsWalk',30]]){
      console.log('PASS home branch',branch,fps,await traverse(fps,branch))
      await tap('configBtn')
      await tap('menuBack')
      await tap('adventureEntry')
      await p.waitForFunction(()=>window.HomeRun?.active)
    }
    const sofa=await traverse(60,'sofa')
    assert(sofa.won,sofa.details)
    console.log('PASS through coffee table, couch and window ledge',sofa.details)
    await tap('btnAgain')
    // Contact tests use fixed fixtures in the real scene, separate from the above traversal.
    const frames=n=>p.evaluate(n=>frames1(n),n)
    const state=()=>p.evaluate(()=>{
      const r=runState()
      return {p:playerPos.toArray(),stars:r.stars,lives:r.lives,phase:G.phase,won:G.won,at:r.at,save:JSON.parse(localStorage.getItem('homeRun.course.1'))}
    })
    await p.evaluate(()=>{
      put(-3.35,2.39,-5.96);frames1(2)
    })
    const fall=()=>p.evaluate(()=>{
      put(-1.81,2.38,-9.17);checkLoss('falling')
    })
    await fall()
    const recovered=await state()
    assert.equal(recovered.lives,2)
    assert.deepEqual(recovered.p,[-3.35,2.39,-5.96])
    const loot=await p.evaluate(()=>{
      const r=runState()
      put(-6.50,2.57,-6.05);frames1(26)
      const {obj,box}=r.ferry
      put(obj.position.x,box.maxY,obj.position.z)
      const x=playerPos.x
      frames1(22)
      return [r.treasure,r.chest.userData.lid.rotation.x,r.lives,Math.abs(obj.position.x-playerPos.x),Math.abs(x-playerPos.x),r.stars]
    })
    assert(loot[0]&&loot[1]<-1&&loot[2]===3&&loot[3]<.01&&loot[4]>.01&&loot[5]===2,JSON.stringify(loot))
    const stomp=await p.evaluate(()=>{
      const r=runState(),enemy=r.foes[0]
      put(enemy.obj.position.x,3.02,enemy.z)
      r.immunity=0
      G.vy=-2;G.grounded=false
      frames1(4)
      if(HomeRun.hit||HomeRun.falling)throw Error('Stomp counted as a hit')
      return [r.stomps,enemy.obj.visible,G.vy,r.lives]
    })
    assert(stomp[0]===1&&!stomp[1]&&stomp[2]>0&&stomp[3]===3,JSON.stringify(stomp))
    for(const expected of [2,1,0]){
      const lives=await p.evaluate(()=>{
        checkLoss('hit')
        return runState().lives
      })
      assert.equal(lives,expected)
    }
    await frames(66)
    assert.equal(await p.textContent('#endTitle'),'生命用完了')
    assert.equal(await p.textContent('#btnAgain'),'從第一關重來')
    const lost=await state()
    assert(!lost.won&&lost.phase==='end'&&lost.save.stars>=4,JSON.stringify(lost))
    console.log('PASS missed jumps, respawn at checkpoint, chest, moving platform, stomp, game over and prior record')
    await tap('btnAgain')
    const reset=await state()
    assert.deepEqual([reset.lives,reset.stars,reset.at,reset.p,reset.phase],[3,0,0,[-3,3.42,26.1],'play'])
    assert.equal(await p.textContent('#btnAgain'),'再玩一次')
    assert.match(await p.textContent('#runBonus'),/20/)
    const take=i=>p.evaluate(i=>{
      const {x,y,z}=runState().items[i].obj.position
      put(x,y-.32,z);frames1(2)
    },i)
    for(let i=0;i<5;i++)await take(i)
    assert.equal((await state()).lives,3)
    await fall()
    const afterLoss=await state()
    assert.deepEqual([afterLoss.stars,afterLoss.lives],[5,2])
    await take(4)
    assert.equal((await state()).lives,2)
    assert.equal((await state()).stars,5)
    await fall();await fall()
    await frames(60)
    assert.equal((await state()).lives,0)
    assert.equal(await p.textContent('#btnAgain'),'從第一關重來')
    await tap('btnAgain')
    console.log('PASS no early or duplicate star rewards after respawn, zero lives resets to 1-1')
    const fullStars=()=>p.evaluate(()=>{
      const r=runState(),initialLives=r.lives
      for(const [i,s] of r.items.entries()){
        const {x,y,z}=s.obj.position
        put(x,y-.32,z);frames1(2)
        const expected=initialLives+Math.floor((r.credit+i+1)/20)
        if(s.obj.visible||r.stars!==i+1||r.lives!==expected)
          throw Error('Missed star or wrong award '+[r.number,i+1,r.credit,r.stars,r.lives,expected])
        if(expected>initialLives&&!$('runBonus').textContent.includes('+1 命'))throw Error('Missing star bonus')
        if($('runLives').textContent!==r.lives+' 命')throw Error('Wrong life count')
      }
    })
    const finishWithRunUp=()=>p.evaluate(()=>{
      const {x,y,z}=runState().arch.position
      put(x,y,z+2.25);frames1(2)
      keys.w=true
      for(let i=0;i<90&&playerPos.z>z+1.29;i++)frames1(1)
      jumpFinish()
      frames1(53)
    })
    await fullStars()
    await finishWithRunUp()
    assert.equal((await state()).lives,3)
    assert.equal(await p.textContent('#btnAgain'),'再玩一次')
    assert.equal((await state()).save.stars,10)
    await tap('runNext')
    assert.deepEqual(await entry(),[2,3,0,10,5000,'play'])
    await fullStars()
    await take(9)
    assert.deepEqual(await entry(),[2,4,10,10,5000,'play'])
    await finishWithRunUp()
    assert.deepEqual(await entry(),[2,5,10,10,10000,'end'])
    await tap('runNext')
    assert.deepEqual(await entry(),[3,5,0,0,10000,'play'])
    await traverse(60)
    assert.deepEqual(await entry(),[3,5,10,0,15000,'end'])
    console.log('PASS 20 stars and 10000 pole points give one life each, both carried into the jungle')
    await tap('btnEndMenu')
    await tap('adventureEntry')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await finishWithRunUp()
    assert((await state()).won&&(await state()).stars===0)
    await tap('btnEndMenu')
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.1')).seconds),4.5)
    await p.reload()
    await p.waitForFunction(()=>window.gameReady)
    const officeBest=await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.course.2')))
    assert(officeBest.won&&officeBest.stars>=5)
    assert.equal(await p.textContent('#runBest'),'全過關 ★ '+(60+officeBest.stars)+'/70')
    console.log('PASS all stars, optional collectibles, return to menu and progress after reload')
    await p.evaluate(()=>{
      const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,'#12ab9e@7f7fff']))
      localStorage.setItem('dm.outfits.1',JSON.stringify({0:{art}}))
    })
    await tap('adventureEntry')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await tap('configBtn')
    await p.tap('#optionHelp summary')
    await p.selectOption('.runPaint select','0')
    const color=()=>p.evaluate(()=>Object.values(paintParts).every(part=>part.solid==='#12ab9e@7f7fff'))
    assert(await color())
    await tap('menuBack')
    await tap('adventureEntry')
    await tap('runHome')
    await p.waitForFunction(()=>window.HomeRun?.active)
    assert(await color())
    console.log('PASS choose and restore a locally painted character')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
