// node tests/map-pets.cjs — offline portrait, real map geometry and walk cycles.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const html=require('./painted-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const base='https://localhost/duomaomao/'

function checkMap({id,mode,stage}){
  const verify=(ok,reason)=>{if(!ok)throw Error(mode+' '+id+' '+reason)}
  if(stage){
    if(stage!==1)startTestCourse(stage)
    verify(HomeRun.exploring&&G.mode==='adventure','wrong course')
  }else{
    mp.battle=mode==='battle'
    applyMap(id,null)
    G.mode='hide'
    G.phase=mp.battle?'seekPhase':'hidePhase'
    if(mp.battle){
      // Account for all eight spawn seats, guns and supply positions.
      mp.players=Array.from({length:8},(_,slot)=>({id:'test-'+slot,slot,weaponKit:1}))
      mpSetSeekerIds(mp.players.slice(4).map(p=>p.id))
      const msg={spawns:{}}
      duelPrepare(msg)
      verify(msg.drops.length===19&&msg.supplies.length===6&&msg.supplies.every(s=>s.places.length),
        'expected 19 gun drops and 6 rotating supplies')
      duel={starts:msg.spawns,drops:msg.drops,supplies:msg.supplies}
      mp.players=[];mpSetSeekerIds([])
    }
  }
  verify(currentBase===id,'map changed')
  const bounds=()=>JSON.stringify(MESH_COLLIDERS.map(b=>[b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ]))
  const before=bounds(),counts=[SURFACES.length,colliders.length,SPOTS.length]
  const dt=1/(stage?60:30)
  mapPets.update(dt)
  const groups=[]
  scene.traverse(o=>{if(o.name==='mapPets')groups.push(o)})
  verify(groups.length===1&&groups[0].visible,'missing or duplicated pet group')
  const group=groups[0],pets=group.children.slice()
  verify(pets.map(p=>p.userData.petKind).sort().join(',')==='cat,cat,dog,dog','wrong pet roster')
  const starts=pets.map(p=>p.position.clone()),distance=pets.map(()=>0)
  const previous=starts.map(p=>p.clone())
  const view=new THREE.PerspectiveCamera(75,320/510,.04,60)
  view.position.set(0,6,0)
  view.rotation.x=-Math.PI/2
  const moving=pets.map(()=>({stride:0,head:0}))
  const boxes=MESH_COLLIDERS.filter(b=>b.minY<.43&&b.maxY>.08)
  const spawn=stage?HomeRun.homeCamera.checkpoint:[...MAP_SPAWN[id]]
  const pickups=duel?[...duel.drops.map(d=>[d.x,d.z]),...duel.supplies.flatMap(s=>s.places)]:[]
  for(let i=0;i<Math.round(20/dt);i++){
    if(mode==='hide'&&i===300){G.mode='seek';G.phase='play'}
    mapPets.update(dt,view)
    for(const [j,pet] of pets.entries()){
      const pos=pet.position,{x,y,z}=pos
      verify(pet.parent===group&&group.visible,'pet disappeared')
      verify(pos.distanceTo(previous[j])<1.8*dt,'jumped between frames '+j+' at '+i)
      previous[j].copy(pos)
      if(id==='home'&&pet.visible){
        const [body,lf,rf,lr,rr]=pet.children
        const steps=[lf,rf,lr,rr].map(o=>o.rotation.x)
        if(steps[0]>.2&&steps[1]<-.2&&steps[2]<-.2&&steps[3]>.2)moving[j].stride|=1
        if(steps[0]<-.2&&steps[1]>.2&&steps[2]>.2&&steps[3]<-.2)moving[j].stride|=2
        const head=body.children[0]
        moving[j].head=Math.max(moving[j].head,Math.abs(head.rotation.y))
      }
      if(i%3)continue
      verify(Math.abs(x)<ROOM.x&&Math.abs(z)<ROOM.z&&Math.abs(y)<.085,'off floor '+j+' '+pos.toArray())
      verify(!boxes.some(b=>x>b.minX-.25&&x<b.maxX+.25&&z>b.minZ-.25&&z<b.maxZ+.25),'inside solid '+j+' '+pos.toArray())
      verify(!pets.slice(j+1).some(p=>pos.distanceTo(p.position)<.48),'overlapping pets')
      verify(Math.hypot(x-spawn[0],z-spawn.at(-1))>1.2,'entered spawn')
      if(duel)verify(Object.values(duel.starts).every(([a,b])=>Math.hypot(x-a,z-b)>.8),'entered a team spawn')
      verify(pickups.every(([a,b])=>Math.hypot(x-a,z-b)>.25),'crossed a gun or supply point')
      distance[j]=Math.max(distance[j],pos.distanceTo(starts[j]))
    }
  }
  verify(distance.every(d=>d>.25),'stationary animals '+distance)
  if(id==='home')verify(moving.every(m=>m.stride===3&&m.head>.1),'no paw or head animation '+JSON.stringify(moving))
  verify(bounds()===before&&[SURFACES.length,colliders.length,SPOTS.length].every((n,i)=>counts[i]===n),
    'decorative movement changed gameplay geometry')
  if(stage)goMenu()
  else{duel=null;G.mode=G.phase='menu';mp.battle=false}
  mapPets.update(dt)
  verify(!scene.getObjectByName('mapPets')?.visible,'visible on menu')
  return id
}

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({viewport:{width:320,height:510},deviceScaleFactor:1,
      isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      localStorage.setItem('hideSeekName','小白')
      localStorage.setItem('homeRun.hero.小白','0')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:raf(fn)
    })
    await page.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const file=new URL(url).pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({body:html,contentType:'text/html; charset=utf-8'})
      if(['home-run.js','home-run-art.js'].includes(file))return r.fulfill({path:path.join(__dirname,'..',file)})
      return r.abort()
    })
    await page.goto(base+'index.html?roam=1')
    await page.waitForFunction(()=>window.gameReady)
    const {maps,classic,courses}=await page.evaluate(()=>{
      const maps=Object.keys(stationMaps)
      return {maps,classic:maps.filter(id=>!stationMaps[id].battleOnly),courses:runSoloData.courses.slice(1).map(c=>c[0])}
    })
    assert.equal(maps.length,20)
    assert.equal(classic.length,14)
    assert.deepEqual([...courses].sort(),[...maps].sort())
    for(const [mode,ids] of [['hide',classic],['battle',maps],['adventure',courses]]){
      if(mode==='adventure'){
        await page.tap('#runSolo')
        await page.waitForFunction(()=>window.HomeRun?.exploring)
      }
      for(const [i,id] of ids.entries())
        await page.evaluate(checkMap,{id,mode,stage:mode==='adventure'?i+1:0})
      console.log('PASS',mode,ids.length,'maps, 2 cats and 2 dogs, motion, floor, clearance, colliders and cleanup')
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1})
