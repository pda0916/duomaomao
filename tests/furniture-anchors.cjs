// node tests/furniture-anchors.cjs — apply real layout changes before a solo run.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  .replace('  switchWorld(base);','  switchWorld(base);addFineProps(activeStation.root,base);')
const game=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('r.seed=r.team?.seed??','r.seed=r.team?.seed??12??')
  .replace('function starRoutes(r){','function starRoutes(r){r.landmarks=r.spots.slice();')
  .replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')

function checkLayout(){
  function check(ok,why){if(!ok)throw Error(currentBase+' '+why)}
  function at(v,x,z,label){
    check(Math.hypot(v.x-x,v.z-z)<.00001,label+' '+[v.x,v.z]+' expected '+[x,z])
  }
  function pos(obj){return obj.getWorldPosition(new THREE.Vector3())}
  function pad(xyz,x,z,label){at({x:xyz[0],z:xyz[2]},x,z,label)}
  function star(r,name,x,z){
    // The route planner moves stars away from keys. Test the authored
    // furniture offset first, then the relocated collectible in the scene.
    const i=r.landmarks.findIndex(spot=>spot[0]===name)
    check(i>=0,'missing '+name)
    pad(r.landmarks[i].slice(1),x,z,name+' route')
    const [label,a,,b]=r.spots[i]
    check(label==='探索小徑'&&Math.hypot(a-x,b-z)>.01,name+' star should move off key area')
    at(pos(r.items[i].obj),a,b,name+' star')
  }
  function support(id,x,y,z){
    check(MESH_COLLIDERS.some(c=>c.itemId===id&&x>=c.minX-.02&&x<=c.maxX+.02&&
      z>=c.minZ-.02&&z<=c.maxZ+.02&&Math.abs(c.maxY-y)<.04),id+' support')
  }
  function start(n,overrides){
    goMenu()
    const original=defaultItemState
    defaultItemState=base=>Object.assign(original(base),overrides)
    try{startTestCourse(n)}finally{defaultItemState=original}
    const r=runState()
    check(r?.number===n&&r.enhanced,'stage '+n)
    r.immunity=300
    return r
  }

  // Positive quarter turns send local +X toward world -Z.
  const turn=Math.PI/2
  let r=start(1,{tv2:{x:-2,z:-2,rot:turn},windowseat:{x:0,z:-4,rot:turn},fridge2:{x:1,z:3,rot:turn}})
  const {keys,gates,beds,vent}=r.house,drawer=r.root.getObjectByName('homeTvDrawer')
  at(pos(drawer),-1.22,-2.341,'drawer')
  at(keys[0],-1.22,-2.616,'drawer trigger')
  at(pos(keys[0].obj),-1.22,-2.426,'key on handle')
  check(r.bossGate&&gates.length===0,'gate opened before boss')
  pad(r.cabinet.portal,-1.99,-2.856,'TV portal')
  const tv=r.root.getObjectByName('homeRun-tv2')
  at(pos(tv.children.find(o=>o.isMesh)),-2,-1.887,'TV screen')
  star(r,'電視櫃左端',-3.2,-1.976)
  support('tv2',-3.2,.587,-1.976)
  star(r,'窗邊沙發',.28,-4)
  at(keys[1],.28,-4,'sofa trigger')
  check(activeStation.root.getObjectByName('windowseat').getObjectByName('fine-home'),'missing sofa details')
  check(Math.abs(supportHeight(.28,-4.45,1.4,true)-.6685)<.002,'floating rotated sofa')
  pad(beds[1].base,.28,-4,'sofa spring')
  pad(vent.base,1.158,1.605,'fan')
  pad(vent.target,1.158,2.705,'fan landing')
  pad(r.cabinet.loft,.898,2.985,'fridge portal')
  at(keys[2],-.192,2.83,'fridge key')
  const dt=1/60
  function tick(x,y,z){
    playerPos.set(x,y,z)
    r.house.update(playerPos,dt)
  }
  for(let i=0;i<20;i++)tick(-4.46,0,-3.92)
  check(keys[0].obj.visible&&drawer.position.x===0,'stale drawer trigger')
  for(let i=0;i<20;i++)tick(-1.22,0,-2.616)
  check(!keys[0].obj.visible&&drawer.position.x>.2,'moved drawer does not open')
  at(pos(drawer),-1.22,-2.341-drawer.position.x,'rotated slide')
  tick(.28,.669,-4)
  tick(-.192,0,2.83)
  check(r.house.count===3,'key collection at changed coordinates')

  r=start(2,{meetingTable:{x:4,z:-2,rot:turn},printer:{x:1,z:5,rot:turn}})
  const face=activeStation.wallGroup.getObjectByName('officeBoardFace')
  const tray=activeStation.wallGroup.getObjectByName('officeEraserTray')
  check(face&&tray&&tray.parent===face.parent,'whiteboard and tray must move together')
  const bounds=obj=>new THREE.Box3().setFromObject(obj)
  const panel=bounds(face),[shelf,...erasers]=tray.children,rail=bounds(shelf)
  check(Math.abs(rail.min.z-panel.max.z)<.0001&&Math.abs(rail.min.y-panel.min.y)<.0001&&
    rail.min.x>=panel.min.x&&rail.max.x<=panel.max.x,'tray detached from board')
  check(shelf.userData.noCollider&&erasers.length===4,'decorative tray with four erasers')
  for(const eraser of erasers){
    const box=bounds(eraser)
    check(eraser.userData.noCollider&&Math.abs(box.min.y-rail.max.y)<.0001&&
      box.min.x>=rail.min.x&&box.max.x<=rail.max.x&&box.min.z>=rail.min.z&&box.max.z<=rail.max.z,
      'eraser not supported by tray')
  }
  star(r,'投影長桌',3.21,-2)
  support('meetingTable',3.21,.774,-2)
  const first=r.journey.keys[0]
  at(first,2.58,-2.5,'office trigger')
  at(pos(first.obj),2.58,-2.5,'office item')
  pad(r.journey.vent.base,.96,3.065,'printer fan')
  pad(r.journey.vent.target,1,4.585,'printer landing')
  r.journey.update(playerPos.set(first.x,first.y,first.z),dt)
  check(!first.obj.visible&&r.journey.count===1,'office collection')

  // Move an authored arena support, then reapply the same map.
  r=start(7)
  const bus=activeStation.cover[46],old=bus.x
  try{
    bus.x+=.35
    r=start(7)
    star(r,'公車車頂',bus.x,bus.z)
    support('cover-46',bus.x,bus.y+bus.h,bus.z)
    at(r.journey.keys[0],bus.x+.51,bus.z+.81,'bus key')
  }finally{bus.x=old}

  r=start(1)
  at(pos(r.root.getObjectByName('homeTvDrawer')),-4.735,-3.92,'default after replay')
  star(r,'窗邊沙發',.46,-5.8)
  check(!frameErrorShown,'uncaught frame exception')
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
      localStorage.setItem('hideSeekName','家具測試')
      localStorage.setItem('homeRun.hero.家具測試','0')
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
    await page.evaluate(checkLayout)
    assert.deepEqual(errors,[])
    console.log('PASS moved and rotated home furniture, office props, arena supports, item triggers and clean replay')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
