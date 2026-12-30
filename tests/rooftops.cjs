// node tests/rooftops.cjs [index.html] — offline, two portrait clients.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
  const pos=()=>({height:Math.round(playerPos.y*1000),held:G.climb,standing:G.grounded})
  function place(x,y,z,nx,nz){
    playerPos.set(x,y,z);player.group.position.copy(playerPos)
    playerFace=player.group.rotation.y=Math.atan2(-nx,-nz)
    camYaw=camYawSm=Math.atan2(nx,nz)
    eyeSm=eyeTilt=0
    Object.assign(G,{grounded:true,climb:false,vy:0,jumpT:0,airVX:0,airVZ:0})
    moveVel.x=moveVel.z=0
    updateCamera(.016);updatePrompt()
  }
  function walk([fps=60,seconds=4,stop=false]=[]){
    for(let i=0;i<fps*seconds;i++){
      updatePlayer(1/fps)
      if(playerPos.y>playerMaxY()+.0001)throw Error(currentBase+' over ceiling')
      if(stop&&!G.climb)break
    }
    return pos()
  }
  function up(fps,stop=false,seconds=4){
    pressClimb()
    if(!G.climb)throw Error(currentBase+' failed to grip at '+playerPos.toArray())
    keys.w=true
    const end=walk([fps,seconds,stop])
    keys.w=false;updatePlayer(1/fps)
    return end
  }
  return {
    start(){
      at(12000);prefs.autoFire=false;duelTick(.016);fitCamera()
      applyMap('market',null)
    },
    sync(){sendPlayerMotion(true)},
    other(id){return duelPos(id).y},
    street(side){place(side*4.54,0,side*-2.65,0,side)},
    walk,
    bell(){
      let count=0
      for(const side of [-1,1])for(const [nx,nz] of [[0,1],[0,-1],[-1,0],[1,0]])for(const fps of [20,60,120]){
        place(side*4.54+nx*.92,2.76,-side*5.02+nz*.92,nx,nz)
        const roof=up(fps),tip=up(fps)
        if(roof.height!==5010||tip.height!==5445||roof.held||tip.held||!roof.standing||!tip.standing)
          throw Error(JSON.stringify({side,nx,nz,fps,roof,tip}))
        keys.d=true;walk([fps,.4]);keys.d=false
        if(playerPos.y>=5.44)throw Error('Stuck on tower')
        count++
      }
      return count
    },
    fields(){
      const result=[]
      for(const [id,x,y,z,nx,nz] of [
        ['park',7.47,1.92,1.19,1,0],['park',-6.42,1.92,-1.19,1,0],
        ['canyon',13.25,0,5.55,0,-1],['home',-4.475,0,5.45,0,-1],['harbor',5.57,1.6,.74,-1,0]
      ]){
        applyMap(id,null);place(x,y,z,nx,nz)
        result.push(up(60,true,5))
      }
      // No climbing through the warehouse roof or above the old outside boundary.
      place(9.12,0,0,1,0);result.push(up(60,false,8))
      applyMap('market',null);place(0,0,ROOM.z-.15,0,-1)
      result.push(up(60,false,7))
      return result
    },
    tower(){
      applyMap('taipei',null)
      return [[1,0],[-1,0],[0,1],[0,-1]].map(([nx,nz])=>{
        place(nx*2,0,nz*2,nx,nz)
        return up(60,true,24)
      })
    },
    maps(){
      const results=[]
      for(const id of Object.keys(stationMaps)){
        applyMap(id,null)
        const tops=MESH_COLLIDERS.filter(c=>c.standable).map(c=>c.maxY).concat(SURFACES.map(s=>s.top))
        const max=Math.max(...tops)
        if(!tops.length||!Number.isFinite(max)||max>playerMaxY()+.0001)throw Error(id+' invalid top '+max+' / '+playerMaxY())
        // Every map has room for a full double jump over its original standing surfaces.
        if(playerMaxY()-max<1.65)throw Error(id+' insufficient sky clearance')
        // Drop onto an exposed high surface using the normal gravity and support checks.
        let landed=false
        for(const c of MESH_COLLIDERS.filter(c=>c.standable).sort((a,b)=>b.maxY-a.maxY)){
          const x=(c.maxX+c.minX)/2,z=(c.maxZ+c.minZ)/2,y=c.maxY
          if(y<max-.7||Math.abs(x)>ROOM.x-.12||Math.abs(z)>ROOM.z-.12||overheadCeiling(x,z,y)<y+1.65)continue
          const point={x,z}
          collide(point,.115,y)
          if(Math.hypot(point.x-x,point.z-z)>.01)continue
          place(x,Math.min(playerMaxY(),y+.04),z,0,1)
          G.grounded=false;walk([60,.25])
          if(!G.grounded||Math.abs(playerPos.y-y)>.01)continue
          pressJump()
          let peak=y,second=false
          for(let k=0;k<120&&!G.grounded;k++){
            if(!second&&G.vy<=0){pressJump();second=true}
            updatePlayer(1/60)
            peak=Math.max(peak,playerPos.y)
          }
          if(!second||!G.grounded||peak-y<1.64||peak-y>1.66||peak>=playerMaxY()-.001)
            throw Error(id+' jump clipped '+JSON.stringify({x,y,z,peak,ceiling:ROOM.h}))
          landed=true;break
        }
        if(!landed)throw Error('No high landing in '+id)
        results.push([id,ROOM.h,+max.toFixed(3)])
      }
      return results
    }
  }
}

async function scenario({a,b,send,pages,epoch}){
  await b('setup',{host:false,epoch,map:'home'})
  await a('setup',{host:true,epoch,map:'home'})
  await send(a,b);await send(b,a)
  const on=height=>({height,held:false,standing:true})
  for(const [i,f] of [a,b].entries()){
    const p=pages[i],width=i?320:390,height=i?544:668
    await p.setViewportSize({width,height})
    const cdp=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const pad={x:70,y:height-92,id:1},up={...pad,y:pad.y-64}
    const ascend=async()=>{
      await p.locator('#btnClimb').tap({timeout:5000})
      assert((await f('walk',[60,.1])).held)
      await touch('touchStart',pad);await touch('touchMove',up)
      const state=await f('walk',[60,5])
      await touch('touchEnd')
      await f('walk',[60,.3])
      return state
    }
    await f('start')
    await f('street',i?-1:1)
    assert.deepEqual(await ascend(),on(2760))
    assert.deepEqual(await ascend(),on(5010))
    assert.deepEqual(await ascend(),on(5445))
    console.log('PASS',width,height,'street to cafe, roof and spire')
  }
  await b('sync');await send(b,a)
  assert(Math.abs(await a('other','b')-5.445)<.011,'guest summit height')
  await a('sync');await send(a,b)
  assert(Math.abs(await b('other','a')-5.445)<.011,'host summit height')
  assert.equal(await b('bell'),24)
  const hang={height:3991,held:true,standing:true}
  assert.deepEqual(await a('fields'),[on(4170),on(4170),on(3150),on(2650),on(3220),{...hang,height:5991},hang])
  assert.deepEqual(await a('tower'),Array(4).fill(on(10400)))
  const maps=await b('maps')
  assert.deepEqual(Object.fromEntries(maps.map(([id,height])=>[id,height])),{
    home:5.82,office2:5,vale:5.6,marvelhq:5.6,marvelcity:6.8,yangmei:5,marvelspace:5.7,
    onepiece:5.8,infinity:8.6,budokai:9,sanctuary:10,mugen:7.6,hunter:10,chronocat:11,canyon:6.5,harbor:6.5,park:7.4,market:8.6,bunker:5.15,taipei:14
  })
  console.log('PASS 24 bell approaches, 6 fields, 20 high double jumps and ceilings',JSON.stringify(maps))
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
