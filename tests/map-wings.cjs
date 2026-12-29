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

  function inspect(id){
    applyMap(id,null)
    check(id===currentBase,'cannot switch to '+id)
    const [ox,oz]=mapArtBounds[id]||[16,12]
    const increase=ROOM.x*ROOM.z/(ox*oz)-1
    check(increase>=.4-1e-6,'area +'+increase*100+'%')
    const runs=parkourWings[id][4],blocks=wingBlocks(id)
    const solids=MESH_COLLIDERS.filter(c=>c.wing)
    check(solids.length===blocks.length&&colliders.filter(c=>c.wing).length===blocks.length,'wrong collider count')
    const art=[]
    activeStation.root.traverse(o=>{
      if(!o.userData.wing)return
      check(o.isInstancedMesh&&o.visible,'invisible wing')
      for(let i=0;i<o.count;i++){
        const m=new THREE.Matrix4()
        o.getMatrixAt(i,m)
        art.push(m.elements)
      }
    })
    check(art.length===blocks.length,'wrong instance count '+art.length+'/'+blocks.length)
    for(const {x,z,h,size} of blocks){
      const r=size/2
      const at=x+','+z
      check(Math.abs(x)+r<ROOM.x&&Math.abs(z)+r<ROOM.z,'out of bounds '+at)
      check(Math.abs(x)-r>=ox||Math.abs(z)-r>=oz,'occupies old layout '+at)
      check(solids.some(c=>close(c.minX,x-r)&&close(c.maxX,x+r)&&close(c.minZ,z-r)&&close(c.maxZ,z+r)&&
        close(c.minY,0)&&close(c.maxY,h)&&c.standable),'no collider '+at)
      check(art.some(m=>close(m[12],x)&&close(m[13],h/2)&&close(m[14],z)&&close(m[0],size)&&
        close(m[5],h)&&close(m[10],size)),'art/physics mismatch '+at)
      const obstruction=MESH_COLLIDERS.find(c=>c.minX<x+r-.01&&c.maxX>x-r+.01&&c.minZ<z+r-.01&&c.maxZ>z-r+.01&&
        c.maxY>h+.02&&c.minY<h+BODY_HEIGHT-.02)
      check(!obstruction,'obstructed surface '+at+' by '+(obstruction?.impactLabel||obstruction?.mesh?.name))
      for(const u of [-r+.12,0,r-.12])for(const v of [-r+.12,0,r-.12]){
        check(place(x+u,h,z+v,0,1),'invalid footing '+at+' @ '+u+','+v)
      }
      check(Math.min(playerMaxY(),overheadCeiling(x,z,h))>h+.9,'jump ceiling '+at)
    }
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
    return {count:blocks.length,rows:runs.length,area:Math.round(increase*100)}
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

  // No position edits between take-off from the floor and the final landing.
  function run([x,z,dx,dz,heights],fps){
    const span=Math.hypot(dx,dz),ux=dx/span,uz=dz/span
    const label=x+','+z+' @ '+fps+' FPS '
    check(place(x-ux*1.08,0,z-uz*1.08,ux,uz),'blocked run-up '+label+' '+pos())
    for(let i=0;i<heights.length;i++){
      const distance=()=>(x-playerPos.x)*ux+(z-playerPos.z)*uz+i*span
      keys.w=true
      if(i)for(let n=0;n<fps/2&&distance()>span-.16;n++)updatePlayer(1/fps)
      check(G.grounded,'lost footing '+label+i+' '+pos())
      pressJump()
      check(!G.grounded&&G.vy>0,'jump refused '+label+i)
      for(let n=0;n<fps*1.5&&!G.grounded;n++){
        keys.w=distance()>.08
        updatePlayer(1/fps)
      }
      keys.w=false
      check(G.grounded&&close(playerPos.y,heights[i])&&Math.abs(distance())<.53,
        'missed platform '+label+i+' '+pos()+' target '+[x+i*dx,heights[i],z+i*dz])
    }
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
        for(const row of parkourWings[id][4])run(row,fps)
      }
      return stats
    },
    inspect,
    prepareTouch(){
      applyMap('home',null)
      const [x,z]=parkourWings.home[4][0]
      check(place(x,0,z-1.08,0,1),'touch launch')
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
    return joyId===null&&G.grounded&&Math.abs(playerPos.y-parkourWings.home[4][0][4][0])<.001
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
    await page.goto('https://localhost/')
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
          console.log(mode,id,'+'+stats.area+'%',stats.count+' platforms',stats.rows+' runs')
        }catch(e){console.error(mode,id,e.message.split('\n')[0]);errors.push(e.message)}
      }
    }
    for(const id of ids)if(results[id])assert.deepEqual(await page.evaluate(id=>testWings.inspect(id),id),results[id])
    await touchJump(page)
    assert.deepEqual(errors,[])
    console.log('PASS: 30/60 FPS continuous runs, ground access, collision, re-entry, touch jump,',navigation?'baked':'live','navigation')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
