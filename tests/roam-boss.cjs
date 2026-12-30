// node tests/roam-boss.cjs — solo guardian attacks on the actual campaign stages.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const script=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:script})
      if(file==='home-run-art.js')return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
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
    const kinds=new Set()
    for(let n=1;n<=20;n++){
      const result=await page.evaluate(n=>{
        if(n>1){goMenu();HomeRun.start(n)}
        const r=runState(),b=r.boss,ui=$('runBonus')
        function check(ok,message){if(!ok)throw Error('1-'+n+' '+message)}
        function frames(count=1){
          for(let i=0;i<count;i++){lastT=performance.now()-1000/30;animate()}
          if(frameErrorShown)throw Error($('err').textContent)
        }
        check(r.number===n&&currentBase===runSoloData.courses[n][0]&&b,'missing stage or guardian')
        const {kind,move,power}=b.spec
        if(n>=10){
          const [name,,id]=window.runBosses[n]
          const display=r.world.home.getObjectByProperty('uuid',b.obj.uuid)
          check(b.name===name&&b.obj.userData.runFigure===id&&!display,'wrong figure or reused display object')
          check(b.hasStep&&b.glow.length>0&&b.obj.children.some(m=>m.userData.bossJoint&&!m.userData.bossJoint.step),'missing pose rig')
          const size=new THREE.Box3().setFromObject(b.obj,true).getSize(new THREE.Vector3())
          check(size.y>1.5&&size.y<1.95&&size.x>.3&&size.z>.18,'invalid figurine dimensions '+size.toArray())
        }
        // Isolate the encounter. Find a clear patch of real floor large enough
        // for the avatar, the water shot and a charging guardian.
        function lane(){
          for(let x=-ROOM.x+1;x<ROOM.x-1;x+=.5)for(let z=-ROOM.z+3;z<ROOM.z-1;z+=.5){
            if(r.doors?.some(([a,,c])=>Math.hypot(a-x,c-z)<1))continue
            if(MESH_COLLIDERS.some(o=>o.maxY>.05&&o.minY<1.55&&o.minX<x+.54&&o.maxX>x-.54&&
              o.minZ<z+.57&&o.maxZ>z-2.55))continue
            if([0,1,2].every(d=>Math.abs(supportHeight(x,z-d,.12,true))<.05))return [x,z]
          }
          throw Error('no clear floor in stage '+n)
        }
        const [x,z]=lane()
        for(const f of r.foes)f.obj.visible=false
        r.chest.visible=false
        for(const a of r.pickups)a.obj.visible=false
        for(const a of r.items)a.obj.visible=false
        HomeRun.resolvePickup('ammo',0,true)
        playerPos.set(x,0,z);G.grounded=true;G.vy=0;G.climb=false;r.immunity=0
        for(let i=0;i<15;i++)HomeRun.resolvePickup('star',i,true)
        frames(2)
        check(r.stars===15&&!b.active,'early boss')
        HomeRun.resolvePickup('star',15,true)
        frames()
        check(r.stars===16&&b.active&&b.obj.visible&&b.hp===b.max,'16-star arrival')
        b.obj.position.set(x,0,z-2)
        const lives=r.lives
        for(let i=0;i<60&&!b.skill?.group.visible;i++)frames()
        const a=b.skill
        check(a?.group.visible&&!a.fired&&ui.dataset.cast?.includes(move),'missing wind-up '+move)
        check(a.parts.length===(kind==='wave'||kind==='rush'?1:power)&&a.parts.some(p=>p.mesh.visible),'attack graphics')
        check(r.lives===lives&&!r.loss,'premature damage')
        // The clock must stop the attack but still let the player shoot.
        r.pickups[1].kind='freeze'
        HomeRun.resolvePickup('ammo',1,true)
        const clock=r.time-r.ghostFreeze,origin=b.obj.position.clone()
        camera.position.set(x,.73,z+.35)
        camera.lookAt(x,.73,b.obj.position.z);camera.updateMatrixWorld(true)
        HomeRun.aimAt(innerWidth/2,innerHeight/2)
        check(HomeRun.fire(),'water shot blocked')
        frames(4)
        check(b.hp===b.max-1,'water shot missed '+kind)
        check(!a.fired&&a.group.visible&&b.obj.position.equals(origin)&&
          Math.abs(r.time-r.ghostFreeze-clock)<.001,'attack moved during freeze')
        r.freezeUntil=0
        for(let i=0;i<70&&!r.loss;i++)frames()
        check(a.fired&&!ui.dataset.cast,'attack never released')
        check(r.loss?.hit&&r.lives===lives-1,'missed damage '+kind)
        check(kind==='rush'?origin.distanceTo(b.obj.position)>1:a.hit,'damage source '+kind)
        HomeRun.resolveBoss(0)
        check(!b.hp&&!b.active&&!b.obj.visible&&!b.marker.visible&&!a.group.visible&&!ui.dataset.cast,'cleanup')
        check(r.lives===lives,'defeat reward')
        return [b.name,kind,move]
      },n)
      kinds.add(result[1])
      console.log('PASS',n,...result)
    }
    assert.deepEqual([...kinds].sort(),['fan','orbit','rush','strike','wave'])
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1000));process.exitCode=1})
