// node tests/map-wings.cjs [--live] — real game inputs/physics, no GPU or remote services.
// --live isolates layout changes before tools/build-navigation.cjs has been run.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')

function install(navigation){
  const check=(ok,label)=>{if(!ok)throw Error(currentBase+' '+label)}
  const close=(a,b)=>Math.abs(a-b)<.001
  const pos=()=>playerPos.toArray().map(n=>n.toFixed(2)).join(',')
  function place(x,y,z,dx,dz){
    keys.w=false
    playerPos.set(x,y,z)
    player.group.position.copy(playerPos)
    camYaw=camYawSm=Math.atan2(-dx,-dz)
    moveVel.x=moveVel.z=0
    Object.assign(G,{grounded:true,climb:false,airJump:false,vy:0,jumpT:0,airVX:0,airVZ:0})
    collide(playerPos,duel?.10*SIZE_RATIO:WALK_RADIUS,y)
    return close(playerPos.x,x)&&close(playerPos.z,z)&&close(supportHeight(x,z,y+.09,!duel),y)
  }

  // Probe the original floor material itself, not the implicit y=0 physics plane.
  // A detached border or a gap at a corner must fail even if it can be walked on.
  function floorFootprint(id,ox,oz){
    const root=activeStation.root,ground=[]
    root.updateMatrixWorld(true)
    root.traverse(o=>{
      check(!o.userData.wing&&o.name!=='outer-'+id,'old platform or rim '+o.name)
      if(o.isMesh&&o.material?.map?.userData?.groundSurface)ground.push(o)
    })
    check(![...MESH_COLLIDERS,...colliders].some(c=>c.wing),'obsolete wing collision')
    check(ground.length===1,'expected one original textured floor, found '+ground.length)
    const floor=ground[0],tex=floor.material.map
    if(battleOnly(id)){
      check(ROOM.x===19&&ROOM.z===15,'field dimensions changed')
      check(tex.image.width===ROOM.x*160&&tex.image.height===ROOM.z*160,'stretched floor texture')
    }
    const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,.14)
    function axes(old,now){
      const pts=[.034]
      for(const side of [-1,1]){
        pts.push(side*(now-.04),side*(old-.025))
        if(now>old)pts.push(side*(old+.025),side*((now+old)/2))
      }
      return pts
    }
    let samples=0
    for(const x of axes(ox,ROOM.x))for(const z of axes(oz,ROOM.z)){
      ray.ray.origin.set(x,.075,z)
      const hits=ray.intersectObject(floor,false)
      check(hits.length&&hits.every(h=>h.uv&&h.point.y<=.01&&h.point.y>=-.05),'floor gap '+x+','+z)
      samples++
    }
    return samples
  }

  function verifyCover(id){
    if(!battleOnly(id))return 0
    if(id==='harbor'){
      const trucks=activeStation.cover.filter(c=>c.type==='truck')
      check(trucks.length===2,'missing warehouse truck')
      for(const c of trucks){
        const group=activeStation.root.getObjectByName(id+'-'+c.i)
        const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
        for(const [dx,dz] of [[0,-1.31],[.13,0],[-.583,-.43],[.583,-.71],[.15,.73],[0,1.36]]){
          const x=c.x+dx,z=c.z+dz*Math.sign(c.x)
          ray.ray.origin.set(x,2,z)
          const y=ray.intersectObject(group,true)[0]?.point.y
          check(close(supportHeight(x,z,2,true),y)&&place(x,y,z,0,1),'truck artwork and footing differ at '+[x,z,y])
        }
      }
    }
    const moved=activeStation.cover.filter(c=>c.art)
    check(moved.length>=4,'missing relocated cover')
    for(const c of moved){
      const group=activeStation.root.getObjectByName(id+'-'+c.i)
      const label=c.type+' ('+c.x+','+c.z+')'
      check(group,'missing artwork '+label)
      const box=new THREE.Box3().setFromObject(group)
      check(!box.isEmpty()&&box.min.x<c.x&&box.max.x>c.x&&box.min.z<c.z&&box.max.z>c.z,'misplaced artwork '+label)
      check(MESH_COLLIDERS.some(k=>k.coverType===c.type&&close(k.minX,c.x-c.w/2)&&
        close(k.maxX,c.x+c.w/2)&&close(k.minZ,c.z-c.d/2)&&close(k.maxZ,c.z+c.d/2)&&close(k.maxY,c.h)),
        'misplaced collision '+label)
      check(place(c.x,c.h,c.z,0,1),'cannot stand on '+label)
    }
    return moved.length
  }

  function verifyShades(){
    const shades=activeStation.root.children.filter(o=>o.name.startsWith("taipei-shade-"))
    const posts=activeStation.cover.filter(c=>c.type==="shadePost")
    check(shades.length===5&&posts.length===5,'expected five shades')
    check(new Set(shades.map(m=>m.geometry)).size===1,'unshared canopy geometry')
    for(const {x,z,i} of posts){
      const shade=shades.find(m=>m.name==="taipei-shade-"+i)
      check(shade&&shade.castShadow&&shade.material.alphaTest>0,'missing perforated shade '+i)
      const bounds=new THREE.Box3().setFromObject(shade)
      check(close(bounds.min.y,0)&&close(shade.position.x,x)&&close(shade.position.z,z),'detached shade '+i)
      check(!place(x+.035,0,z,1,0),'post not solid '+i)
      for(const dx of [-.78,.78]){
        for(const dz of [-.66,0,.66])check(place(x+dx,0,z+dz,1,0),'blocked under shade '+i)
        const ray=new THREE.Raycaster(new THREE.Vector3(x+dx,4,z),new THREE.Vector3(0,-1,0))
        const hit=ray.intersectObject(shade)[0]
        check(hit&&Math.abs(supportHeight(x+dx,z,2.45)-hit.point.y)<.12,'roof height '+i)
      }
      check(!duelSpawnPool().some(([a,b])=>Math.hypot(x-a,z-b)<.27),'spawn in post '+i)
    }
  }

  function verifyModelContacts(id){
    for(const c of MESH_COLLIDERS){
      const m=c.mesh
      if(!m?.isMesh)continue
      const box=m.children.length?new THREE.Box3().setFromObject(m):
        m.geometry.boundingBox.clone().applyMatrix4(contactFrame(m))
      for(const axis of ['x','y','z']){
        const suffix=axis.toUpperCase()
        check(close(box.min[axis],c['min'+suffix])&&close(box.max[axis],c['max'+suffix]),
          'misaligned collision '+(c.itemId||m.name)+' '+axis)
      }
    }
    for(const prop of mapProps){
      const center=prop.group.getWorldPosition(new THREE.Vector3()),b=prop.col
      check(close((b.minX+b.maxX)/2,center.x)&&close((b.minZ+b.maxZ)/2,center.z)&&
        close(b.minY,center.y)&&b.top===b.maxY&&SURFACES.includes(b)&&colliders.includes(b)&&MESH_COLLIDERS.includes(b),
        'split contact '+prop.id)
    }
    if(id==='chronocat')for(const key of ['stack-1','stack1','maker','owl','door','ball','tickcat']){
      const proxy=MESH_COLLIDERS.find(b=>b.itemId===key&&b.mesh?.parent===activeStation.chronoShell)
      const group=mapItemById(id,key).groups[0]
      check(proxy&&close(group.position.x,(proxy.minX+proxy.maxX)/2)&&close(group.position.z,(proxy.minZ+proxy.maxZ)/2)&&
        close(proxy.mesh.rotation.y,group.rotation.y),'orphan proxy '+key)
    }
  }
  function inspect(id){
    applyMap(id,null)
    check(id===currentBase,'cannot switch to '+id)
    verifyModelContacts(id)
    const [ox,oz]=mapArtBounds[id]||[16,12]
    const increase=ROOM.x*ROOM.z/(ox*oz)-1
    check(increase>=.4-1e-6,'area +'+increase*100+'%')
    const samples=floorFootprint(id,ox,oz),moved=verifyCover(id)
    if(id==='taipei')verifyShades()
    const nav=ghostNavigation(),entry=navigation?.maps[id]
    check(navigation?entry&&nav.baked===entry:!nav.baked,'stale baked layout')
    const verify=(grid,baked)=>{
      check(grid.blocked.length>0,'missing navigation grid')
      if(navigation){
        const cells=unpackNavigation(baked,grid.blocked.length)
        check(cells&&cells.every((n,i)=>n===grid.blocked[i]),'stale grid')
      }
    }
    duelRoute({x:0,z:0},{x:1,z:1})
    verify(nav.battle,entry?.battle)
    check(duelSpawnPool().length>8&&(!navigation||nav.spawns===entry.spawns),'missing spawns')
    if(!battleOnly(id)){
      ghostFloorPath(nav,0,[0,0],[1,1])
      verify(nav.grids[0],entry?.floors[0])
    }
    // Width and object count alone cannot detect a moved prop. Independently
    // derive the blocked cells and spawn list from the live collision boxes.
    if(navigation){
      window.GameAssets.navigation=null
      try{
        const live=ghostNavigation()
        duelRoute({x:0,z:0},{x:1,z:1})
        verify(live.battle,entry.battle)
        duelSpawnPool()
        check(live.spawns.length===entry.spawns.length&&live.spawns.every((p,i)=>p===entry.spawns[i]),'stale spawns')
        if(!battleOnly(id)){
          ghostFloorPath(live,0,[0,0],[1,1])
          verify(live.grids[0],entry.floors[0])
        }
      }finally{window.GameAssets.navigation=navigation}
    }
    return {samples,moved,area:Math.round(increase*100)}
  }

  // Find a real doorway from the old floor on both sides. A continuous wall
  // must fail even if there is ample room to spawn on its far side.
  function walkOut(id,side,fps){
    const [ox,oz]=mapArtBounds[id]||[16,12]
    for(let i=0;i<(oz-.2)*10;i++){
      const z=Math.ceil(i/2)*.2*(i%2?1:-1)
      if(!place(side*(ox-.45),0,z,side,0))continue
      keys.w=true
      for(let j=0;j<fps;j++){
        const before=playerPos.x
        updatePlayer(1/fps)
        if(!G.grounded||playerPos.y>.22||Math.abs(playerPos.x-before)>4/fps)break
        if(playerPos.x*side>=ox+.78){keys.w=false;return}
        if(j>3&&Math.abs(playerPos.x-before)<1e-5)break
      }
    }
    throw Error(id+' no walkable exit at x='+side*ox+' @ '+fps)
  }

  // A lane centred on the former obstacle should admit a full-speed player on
  // three tracks spanning 1.1 m. Check the ground first, then
  // jump along the same path. No player coordinate edits during a traversal.
  const lanes={
    home:[0,0],office2:[.8,0],canyon:[-3.62,3.28],harbor:[-1.77,2.22],
    park:[4.54,8.48],market:[-5.27,-.33],bunker:[11.37,-3.8],taipei:[4.55,8.65]
  }
  function runLane(id,fps){
    if(!lanes[id])return
    const [x,z]=lanes[id]
    for(const offset of [-.55,.55,0]){
      const cx=x+offset
      check(place(cx,0,z+1.2,0,-1),'blocked start of lane '+pos())
      keys.w=true
      for(let tick=0;tick<fps*2&&playerPos.z>z-1.2;tick++){
        updatePlayer(1/fps)
        check(G.grounded&&close(playerPos.y,0)&&close(playerPos.x,cx),'lane obstruction '+pos())
      }
      keys.w=false
      check(playerPos.z<=z-1.2,'blocked lane '+pos())
    }
    check(place(x,0,z+1.2,0,-1),'blocked take-off '+pos())
    keys.w=true
    pressJump()
    check(!G.grounded&&G.vy>0,'jump refused')
    for(let tick=0;tick<fps*2&&!G.grounded;tick++){
      keys.w=playerPos.z>z-.48
      updatePlayer(1/fps)
    }
    keys.w=false
    check(G.grounded&&close(playerPos.y,0)&&playerPos.z<z+.15,'failed landing '+pos()+' @ '+fps)
  }

  startSeek()
  window.MapIntro?.stop()
  window.GameAssets={navigation}
  window.testWings={
    battle(){
      startSoloBattle(false,'home')
      window.MapIntro?.stop()
      Date.now=()=>duel.at+12000
      duelTick(.016)
      check(duelReady(),'battle not ready')
    },
    test(id){
      const stats=inspect(id)
      for(const fps of [30,60]){
        for(const side of [-1,1])walkOut(id,side,fps)
        runLane(id,fps)
      }
      return stats
    },
    inspect,
    prepareTouch(){
      applyMap('home',null)
      check(place(0,0,1.28,0,-1),'touch launch')
      fitCamera()
    }
  }
  return Object.keys(stationMaps)
}

async function touchJump(page){
  await page.evaluate(()=>testWings.prepareTouch())
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const box=await page.locator('#btnJump').boundingBox()
  assert(box,'missing jump control')
  const stick={x:64,y:450,id:1}
  await touch('touchStart',{...stick,y:530})
  await touch('touchMove',stick)
  await touch('touchStart',stick,{x:box.x+box.width/2,y:box.y+box.height/2,id:2})
  assert(await page.evaluate(()=>joyId!==null&&inputVector().y>.9&&!G.grounded&&G.vy>0),'simultaneous stick and jump')
  await page.evaluate(()=>{for(let i=0;i<34;i++)updatePlayer(1/60)})
  await touch('touchEnd')
  assert(await page.evaluate(()=>{
    for(let i=0;i<30;i++)updatePlayer(1/60)
    return joyId===null&&G.grounded&&Math.abs(playerPos.y)<.001&&playerPos.z<.65
  }),'touch landing')
  await cdp.detach()
}

async function main(){
  const navigation=process.argv.includes('--live')?null:require('../assets/navigation.json')
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:620},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}getPixelRatio(){return this.ratio}
        render(){}
      }
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:raf(fn)
      localStorage.setItem('hideSeekName','測試小白')
    })
    await page.goto('https://localhost/',{timeout:90000})
    const ids=await page.evaluate(install,navigation)
    assert.equal(ids.length,20)
    const ordinary=await page.evaluate(()=>Object.keys(stationMaps).filter(id=>!battleOnly(id)))
    assert.equal(ordinary.length,14)
    const results={}
    for(const [mode,maps] of [['seek',ordinary],['battle',ids]]){
      if(mode==='battle')await page.evaluate(()=>testWings.battle())
      for(const id of maps){
        try{
          const stats=await page.evaluate(id=>testWings.test(id),id)
          if(results[id])assert.deepEqual(stats,results[id])
          results[id]=stats
          console.log(mode,id,'+'+stats.area+'%',stats.samples+' floor probes',stats.moved+' relocated cover')
        }catch(e){console.error(mode,id,e.message.split('\n')[0]);errors.push(e.message)}
      }
    }
    for(const id of ids)if(results[id])assert.deepEqual(await page.evaluate(id=>testWings.inspect(id),id),results[id])
    await page.evaluate(()=>{
      // On mobile the previous visit may already have been unloaded.
      applyMap('chronocat',{theme:'chronocat',stack1:{x:2.8,z:13.8,rot:Math.PI/2}})
      const b=MESH_COLLIDERS.find(c=>c.itemId==='stack1'&&c.mesh?.parent===activeStation.chronoShell)
      if(!b||Math.abs(b.minX-2.09)>.001||Math.abs(b.maxZ-14.775)>.001||
          supportHeight(2.8,13.8,.94)<.92||supportHeight(1.53,15.33,.94)>.05)throw Error('story book collider did not move')
    })
    await touchJump(page)
    assert.deepEqual(errors,[])
    console.log('PASS: 30/60 FPS wide lanes, ground coverage, collision, re-entry, touch jump,',navigation?'baked':'live','navigation')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
