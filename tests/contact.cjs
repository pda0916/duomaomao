// Offline collision checks using the same map meshes, player movement and climb controls as the game.
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict')
function installContacts(){
  function set(x,y,z,angle){
    Object.assign(G,{phase:'seekPhase',mode:'hide',multi:false,mpFound:false,hiddenSpot:null,grounded:true,checking:false,pose:0,standTimer:0,climb:false,climbStartT:0,jumpT:0,vy:0,airVX:0,airVZ:0})
    playerPos.set(x,y,z);playerFace=angle;player.group.rotation.y=angle;player.group.position.copy(playerPos)
    player.group.visible=true;moveVel.x=moveVel.z=joyVec.x=joyVec.y=0
    applyPoseInstant(player,0)
  }
  function tick(n,x=0,y=0){
    Object.assign(joyVec,{x,y})
    for(let i=0;i<n;i++){G.standTimer=0;updatePlayer(.016)}
    joyVec.x=joyVec.y=0
  }
  function draw(cx,cy,cz){
    camera.position.copy(playerPos).add(new THREE.Vector3(cx,cy,cz));camera.lookAt(playerPos.clone().add(new THREE.Vector3(0,.25,0)))
    camera.fov=61;camera.updateProjectionMatrix();camera.updateMatrixWorld()
    renderer.render(scene,camera)
  }
  function dist(c){
    // The probe approaches from +X. Plain box covers have no curved outline.
    if(!c.shape)return +(playerPos.x-c.maxX).toFixed(4)
    const q=hideSide(c,playerPos.x,playerPos.z,playerPos.y)
    return q?+q.dist.toFixed(4):null
  }
  window.contactTests={
    setup(){
      selectMap('vale');startHide()
      $('toast').style.display='none'
      return [MESH_COLLIDERS.length,MESH_COLLIDERS.filter(c=>c.shape).length]
    },
    sizes(){
      return [player,seeker,...hiders].map(k=>k.group.scale.y)
    },
    fixedProps(){
      // Revisit each map after switching away. Its props keep one collider and a landing surface.
      let count=0
      for(const [map,world] of Object.entries(stationMaps)){
        if(world.battleOnly)continue
        const old=activeStation,previous=old.root
        applyMap(map,null)
        if(activeStation!==world||!world.root)throw Error(map+' not activated')
        if(old!==world&&!old.battleOnly&&(old.root||previous.parent))throw Error(old.id+' not released')
        for(const prop of mapProps){
          const {x,z}=prop.group.position
          const solid=c=>c.mesh===prop.group
          const top=s=>s.top===prop.h&&s.minX<=x&&s.maxX>=x&&s.minZ<=z&&s.maxZ>=z
          if(colliders.filter(solid).length!==1||MESH_COLLIDERS.filter(solid).length!==1||!SURFACES.some(top)){
            throw Error(map+' / '+prop.id+' has missing or duplicate collision geometry')
          }
          count++
        }
      }
      applyMap('home',null)
      const box=mapProps.find(p=>p.id==='books'),{x,z}=box.group.position
      set(x,box.h+.25,z,0)
      G.grounded=false
      tick(60)
      return {count,grounded:G.grounded,height:playerPos.y,top:box.h}
    },
    castleFloor(){
      applyMap('infinity',null)
      set(0,0,-3,0)
      camera.position.set(0,3.1,-3)
      fadeBlockers(.2)
      // The ray also clips a separate display stand upstairs. Count only architecture.
      const hits=[...faded],building=activeStation.colliderGroup
      const count=hits.filter(([m])=>building.getObjectById(m.id)).length
      clearFade()
      return {count,restored:hits.every(([m,original])=>m.material===original)}
    },
    gate(){
      const x=-2.65,z=8.95,r=Math.SQRT1_2
      const col=MESH_COLLIDERS.find(c=>c.mesh.geometry?.type==='CylinderGeometry'&&Math.abs(c.maxY-2.9)<.01&&Math.abs((c.minX+c.maxX)/2-x)<.01&&Math.abs((c.minZ+c.maxZ)/2-z)<.01)
      if(!col)throw Error('Missing gate pillar')
      set(x-.41,.6,z+.41,Math.PI*.75)
      movePlayerBy(.37,-.37)
      const walk=dist(col)
      pressClimb();tick(21)
      let maxError=0
      for(let i=0;i<155;i++){
        tick(1,1,0)
        maxError=Math.max(maxError,Math.abs(dist(col)-climbBodyGap()))
      }
      tick(45,0,1)
      const climbed=playerPos.y,still=dist(col)
      for(let i=1;i<=5;i++){G.pose=i;tick(22);maxError=Math.max(maxError,Math.abs(dist(col)-climbBodyGap()))}
      G.pose=0;tick(20)
      draw(1.28,.26,-.24)
      return {walk,maxError,climbed,still,on:G.climb&&G.climbBox===col,pos:playerPos.toArray()}
    },
    exhibit(){
      const x=-4.6,z=6.1
      set(x-.84,.55,z-.64,Math.atan2(.84,.64))
      for(let i=0;i<24;i++)movePlayerBy(.023,.0175)
      const start=playerPos.toArray()
      pressClimb()
      const saved=G.climbBox
      tick(22);tick(19,0,1)
      const end=playerPos.toArray()
      draw(-.45,.21,-1.06)
      return {start,end,top:saved?.maxY,type:saved?.mesh.geometry?.type,on:G.climb,side:saved?.shape?dist(saved):null}
    },
    crest(){
      tick(22,0,1)
      const next=findClimbTarget()
      const col=next?.col
      return {pos:playerPos.toArray(),on:G.climb,cur:dist(G.climbBox),top:next?.top,side:col?.shape?dist(col):null}
    },
    platform(){
      const x=-4.6,z=6.1
      const front=MESH_COLLIDERS.find(c=>c.mesh.geometry?.type==='CylinderGeometry'&&Math.abs(c.maxY-.18)<.01&&Math.abs((c.minX+c.maxX)/2-x)<.01&&Math.abs((c.minZ+c.maxZ)/2-z)<.01)
      if(!front)throw Error('Missing display platform')
      const corner=supportHeight(x-1.85,z+1.85,.2,true)
      const old=supportHeight(x-1.85,z+1.85,.2,false)
      set(x-1.93,0,z+1.93,Math.PI*.75)
      camYaw=-Math.PI*.25
      tick(9,0,1)
      const before=playerPos.toArray()
      tick(26,0,1)
      return {corner,old,before,after:playerPos.toArray(),gap:dist(front)}
    },
    fullMap(){
      // This test raycasts individual meshes in hide mode. Large battle
      // maps have compound covers and are exercised in map-views.cjs.
      return Object.keys(stationMaps).filter(id=>!battleOnly(id)).map(map=>{
        applyMap(map,null)
        if(currentBase!==map)throw Error('Unexpected fallback for '+map)
        const live=MESH_COLLIDERS.filter(c=>c.mesh?.isMesh&&c.maxY>.55&&c.minY<.2&&c.maxX-c.minX>.12&&c.maxZ-c.minZ>.12)
        const hit=[],measured=[]
        // Start on open floor and walk toward a real wall or pillar with all neighbours present.
        for(const c of live.sort((a,b)=>Number(!!b.shape)-Number(!!a.shape))){
          if(hit.length>=4)break
          const midX=(c.minX+c.maxX)/2,midZ=(c.minZ+c.maxZ)/2
          for(const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]){
            const x=midX+nx*((c.maxX-c.minX)/2+.36),z=midZ+nz*((c.maxZ-c.minZ)/2+.36)
            if(Math.abs(x)>ROOM.x-.2||Math.abs(z)>ROOM.z-.2||supportHeight(x,z,.24,true)>.02)continue
            if(MESH_COLLIDERS.some(b=>b.minY<BODY_HEIGHT-.01&&b.maxY>.02&&x>b.minX-.09&&x<b.maxX+.09&&z>b.minZ-.09&&z<b.maxZ+.09))continue
            set(x,0,z,Math.atan2(-nx,-nz))
            movePlayerBy(-nx*.55,-nz*.55)
            const target=findClimbTarget()
            if(target?.col!==c)continue
            pressClimb();tick(20)
            if(!G.climb||G.climbBox!==c)continue
            // Verify the visible mesh independently of the collision outline.
            const ray=new THREE.Raycaster(),dir=new THREE.Vector3(-G.climbNX,0,-G.climbNZ)
            let gap=Infinity
            for(let i=1;i<=22;i++){
              ray.set(new THREE.Vector3(playerPos.x,playerPos.y+i*.02,playerPos.z),dir)
              const nearest=ray.intersectObject(c.mesh,false)[0]
              if(nearest)gap=Math.min(gap,nearest.distance)
            }
            measured.push(+gap.toFixed(3))
            if(gap>=.028&&gap<.085)hit.push(c.mesh.geometry.type)
            break
          }
        }
        return {map,count:hit.length,distances:measured.join('/'),types:hit.join('/')}
      })
    },
    diagonal(rounded){
      // A 6 cm wall at 45 degrees. Cross the empty corner of its broad-phase box first.
      const mesh=new THREE.Mesh(rounded?new THREE.RoundedBoxGeometry(3,2,.06,3,.01):new THREE.BoxGeometry(3,2,.06),new THREE.MeshBasicMaterial())
      mesh.position.y=1;mesh.rotation.y=Math.PI/4
      MESH_COLLIDERS=[];SURFACES=[];colliders=[]
      addMeshColliders(mesh)
      const r=Math.SQRT1_2
      set(.94,0,.46,-Math.PI*.75)
      movePlayerBy(-.25,-.25)
      const free=[playerPos.x,playerPos.z]
      movePlayerBy(-1.4,-1.4)
      const walk=(playerPos.x+playerPos.z)*r-.03
      pressClimb();tick(25);tick(35,1)
      const cling=(playerPos.x+playerPos.z)*r-.03
      const held=G.climb
      pressClimb();tick(20)
      return {free,walk,cling,held,release:!G.climb&&playerPos.x+playerPos.z>0}
    },
    maps(){
      return Object.keys(stationMaps).map(map=>{
        applyMap(map,null,false,battleOnly(map))
        if(currentBase!==map)throw Error('Unexpected fallback for '+map)
        const cols=MESH_COLLIDERS.slice(),surfaces=SURFACES,legacy=colliders
        // Float32 box geometry can put the base a few nanometres below zero.
        const suitable=c=>c.maxY-c.minY>.42&&c.minY>=-.00001&&c.maxY<ROOM.h&&c.maxX<ROOM.x-.6&&c.minX>-ROOM.x+.6&&c.maxZ<ROOM.z-.6&&c.minZ>-ROOM.z+.6&&c.maxX-c.minX>.16&&c.maxZ-c.minZ>.16
        const c=cols.find(c=>c.shape&&suitable(c))||cols.find(c=>(c.itemId==='stack1'||c.coverType)&&suitable(c))
        if(!c)throw Error(map+' missing contact probe')
        const result={map,count:cols.filter(c=>c.shape).length}
        MESH_COLLIDERS=[];SURFACES=[];colliders=[]
        set(.5,0,ROOM.z-.35,0);movePlayerBy(0,.7)
        result.wall=+(ROOM.z-playerPos.z).toFixed(4)
        pressClimb();tick(21);result.cling=+(ROOM.z-playerPos.z).toFixed(4)
        if(c){
          MESH_COLLIDERS=[c]
          const x=(c.minX+c.maxX)/2,z=(c.minZ+c.maxZ)/2
          set(c.maxX+.32,Math.max(0,c.minY),z,-Math.PI/2);movePlayerBy(x-playerPos.x,0)
          result.walk=dist(c);pressClimb();tick(26);result.hold=dist(c);result.type=c.mesh?.geometry.type??c.coverType
        }
        MESH_COLLIDERS=cols;SURFACES=surfaces;colliders=legacy
        return result
      })
    }
  }
}
;(async()=>{
 const raw=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8')
 const html=raw.replace('function updateCamera(dt){',()=>';('+installContacts.toString()+')();\nfunction updateCamera(dt){')
 const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking']})
 try{
  const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true})
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,180))})
  await p.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
  await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}};const raf=requestAnimationFrame;window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)})
  await p.goto('https://localhost/')
  const run=(name,arg)=>p.evaluate(([n,arg])=>window.contactTests[n](arg),[name,arg])
  console.log(await run('setup'))
  const sizes=await run('sizes')
  assert(sizes.length>2&&sizes.every(s=>Math.abs(s-.266*80/70)<1e-6),JSON.stringify(sizes))
  const gate=await run('gate');console.log('Pillar',gate)
  if(process.env.SHOT_PREFIX)await p.screenshot({path:process.env.SHOT_PREFIX+'-gate.png'})
  const exhibit=await run("exhibit");console.log("Exhibit",exhibit)
  if(process.env.SHOT_PREFIX)await p.screenshot({path:process.env.SHOT_PREFIX+"-exhibit.png"})
  const crest=await run("crest");console.log("crest",crest)
  const platform=await run('platform');console.log('Platform',platform)
  const maps=await run('maps');console.table(maps)
  const full=await run('fullMap');console.table(full)
  const props=await run('fixedProps');console.log('Fixed props',props)
  assert(props.count>0&&props.grounded&&Math.abs(props.height-props.top)<.001)
  const walls=[await run('diagonal'),await run('diagonal',true)];console.log('Diagonal walls',walls)
  const floor=await run('castleFloor');console.log('Castle floor occlusion',floor)
  assert(floor.count>0&&floor.count<10&&floor.restored)
  assert.deepEqual(errors,[])
  assert(exhibit.on&&Math.abs(exhibit.side-.056)<.008)
  assert(crest.on&&crest.pos[1]>exhibit.top&&Math.abs(crest.cur-.056)<.008)
  assert(full.every(m=>m.count>=1))
  for(const wall of walls){
    assert(wall.held&&wall.release&&Math.abs(wall.free[0]-.69)<.001&&Math.abs(wall.free[1]-.21)<.001)
    assert(Math.abs(wall.walk-.0891)<.001&&Math.abs(wall.cling-.056)<.001)
  }
  assert(gate.on&&gate.maxError<.008&&gate.climbed>1.2&&Math.abs(gate.walk-.0891)<.005)
  assert(platform.corner===0&&platform.old>.1&&platform.before[1]===0&&platform.after[1]>.35)
  assert.equal(maps.length,20)
  for(const m of maps)assert(m.wall===.0891&&m.cling===.056&&m.walk===.0891&&m.hold===.056,JSON.stringify(m))
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
