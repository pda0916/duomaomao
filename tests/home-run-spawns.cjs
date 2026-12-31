// node tests/home-run-spawns.cjs — real four-seat placement on every adventure surface.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const game=read('home-run.js')
  .replace('r.seed=r.team?.seed??(Math.random()*4294967296>>>0);','r.seed=37;')
  .replace('window.HomeRun={','window.runState=()=>level;window.stepGhosts=dt=>RoamGhosts.tick(level,dt);window.HomeRun={')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:game})
      if(['home-run-art.js','home-run-friends.js'].includes(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      localStorage.setItem('homeRun.hero.測試小白','0')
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
    await p.goto(base+'index.html?openExternalBrowser=1&classicRun=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    await p.tap('nav [data-page="1"]')
    await p.tap('#adventureEntry')
    await p.tap('#runSolo')
    await p.waitForFunction(()=>window.HomeRun?.active)
    await p.addScriptTag({url:base+'home-run-friends.js'})
    let sites=0
    for(let n=1;n<=20;n++){
      sites+=await p.evaluate(n=>{
        if(n>1){
          HomeRun.exit(false)
          stopMapBgm()
          G.phase=G.mode='menu'
          HomeRun.start(n)
        }
        const r=runState(),people=['p1','p2','p3','p4'].map(id=>({id}))
        if(n===1){
          const friends=RunFriends.create({root:r.root,people,me:"p1"})
          const [x,y,z]=r.checkpoint
          // P2 and P3 arrive too close together, P4 jumps over P1.
          friends.move("p2",[x-.22,y,z+.55,0,1,3])
          friends.move("p3",[x+.10,y,z+.55,0,1,3])
          friends.move("p4",[x,y+1,z,0,2,3])
          friends.separate(1/60,people,r)
          friends.tick(1/60,r)
          if(friends.position("p2").distanceTo(friends.position("p3"))<.459)
            throw Error("Teammate interpolation must preserve spacing")
          if(Math.hypot(playerPos.x-x,playerPos.z-z)>.001||friends.position("p4").distanceTo(playerPos)>1.001)
            throw Error("An overhead jump must not push the runner below")
          friends.move("p2",[x,y,z,0,8,2])
          friends.move("p3",[x,y,z,0,16,0])
          friends.separate(1/30,people,r)
          if(Math.hypot(playerPos.x-x,playerPos.z-z)>.001)
            throw Error("A down or eliminated runner must not push")
          friends.move("p2",[x,y,z,0,0,2])
          RunFriends.place(r,{people,me:"p1"},friends)
          if(Math.hypot(playerPos.x-x,playerPos.z-z)<.46)
            throw Error("Respawn must avoid a teammate standing on the checkpoint")
          friends.dispose()
        }
        const points=[r.checkpoint,...r.checks]
        for(const [at,point] of points.entries()){
          const [x,y,z]=point,seats=[]
          r.checkpoint=point
          r.at=at
          for(const {id} of people){
            // Each phone can spawn before hearing the first teammate pose.
            playerPos.set(x,y,z)
            RunFriends.place(r,{me:id,people},null)
            const pos=playerPos.clone()
            const fail=why=>{throw Error('Course '+n+' checkpoint '+at+' '+id+' at '+pos.toArray()+': '+why)}
            const floor=supportHeight(pos.x,pos.z,y+.025,true)
            if(!(Math.abs(pos.y-y)<.025&&Math.abs(floor-pos.y)<.025))fail('wrong surface at '+floor)
            if(overheadCeiling(pos.x,pos.z,pos.y)<pos.y)fail('blocked overhead')
            collide(playerPos,WALK_RADIUS,pos.y)
            if(playerPos.distanceTo(pos)>.001)fail('collider moved player to '+playerPos.toArray())
            for(const prev of seats){
              if(Math.hypot(prev.x-pos.x,prev.z-pos.z)<.46)fail('overlap with '+prev.toArray())
            }
            seats.push(pos)
          }
        }
        return points.length
      },n)
    }
    assert.equal(sites,111)
    assert.deepEqual(errors,[])
    console.log('PASS 20 courses, '+sites+' starts and checkpoints, 4 distinct supported seats each')
    // The campaign uses a different map scale and independent co-op seats.
    await p.evaluate(()=>history.replaceState(null,'',location.pathname))
    for(let n=1;n<=20;n++){
      await p.evaluate(n=>{
        goMenu()
        HomeRun.start(n)
        const r=runState(),[x,y,z]=r.checkpoint,people=['p1','p2','p3','p4'].map(id=>({id}))
        const seats=people.map(({id})=>{
          playerPos.set(x,y,z)
          RunFriends.place(r,{me:id,people},null)
          if(Math.hypot(playerPos.x-x,playerPos.z-z)>1.2)throw Error('Outside spawn on '+n+' '+id)
          return playerPos.clone()
        })
        if(!r.explore||r.foes.length!==runPatrolCount(n))throw Error('Bad patrol count '+n)
        // Exercise the real co-op dash schedule, then a guardian at respawn.
        r.team={clock:0,roamPlayers:()=>seats}
        const lives=r.lives
        for(let i=0;i<450;i++){
          r.time=r.team.clock=i/30
          if(i===270)r.stars=16
          stepGhosts(1/30)
          if(r.loss||r.lives!==lives||r.enemyShot?.owner)throw Error('Targeted seat on '+n)
          const unsafe=o=>Math.abs(o.y-y)<1&&Math.hypot(o.x-x,o.z-z)<1.8-1e-6
          if(r.foes.some(f=>unsafe(f.obj.position))||r.boss.active&&unsafe(r.boss.obj.position))
            throw Error('Enemy in co-op spawn '+n+' at '+r.time)
        }
        r.team=null
      },n)
    }
    assert.deepEqual(errors,[])
    console.log('PASS 20 campaign starts, 4 co-op seats per map, patrols and guardians')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
