// Offline portrait battle camera regression. Run node tests/climb-view.cjs.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')
function controls({at}){
  function sample(n=1){
    for(let i=0;i<n;i++){updatePlayer(1/60);updateCamera(1/60)}
    camera.updateMatrixWorld()
    const points=[0,BODY_CENTER,BODY_HEIGHT].map(d=>playerPos.clone().add(new THREE.Vector3(0,d,0)).project(camera).toArray())
    return {points,climbing:G.climb,visible:player.group.visible,zoom:duel.zoom,fov:camera.fov,baseFov,
      yaw:camYaw,tilt:eyeTilt,x:playerPos.x,y:playerPos.y,joy:joyId,look:lookId,held:!!waterHeld()}
  }
  function face(angle){
    camYaw=angle;eyeTilt=eyeSm=0
    return sample(3)
  }
  return {
    prepare(){
      at(12000);prefs.autoFire=false;duelTick(.016)
      applyMap('market',null)
      playerPos.set(-3.11,0,-2.56)
      player.group.position.copy(playerPos)
      playerFace=player.group.rotation.y=Math.PI
      camYaw=0;eyeTilt=eyeSm=0
      Object.assign(G,{climb:false,grounded:true,vy:0,jumpT:0})
      moveVel.x=moveVel.z=0
      fitCamera();updateCamera(.016);duelHud();updatePrompt()
      scopeWater(true);waterFov(1)
    },
    sample,face,
    extremes(){
      const result=[]
      for(const y of [0,1.35,G.climbTop-.02,playerMaxY()-.05])
        for(const d of [.55,1.5,4.5])for(const pitch of [-1.04,0,1.04]){
          G.hideDistTarget=G.hideDist=d;eyeSm=eyeTilt=pitch;playerPos.y=y
          updateCamera(.016)
          result.push({y,d,pitch,...sample(0)})
        }
      G.hideDistTarget=G.hideDist=1.5;playerPos.y=1.2
      face(Math.PI)
      return result
    },
    edge(){
      const t={nx:0,nz:1,ax:0,az:-ROOM.z,top:ROOM.h,col:null}
      playerPos.set(0,.12,-ROOM.z+.13)
      setClimbSurface(t);beginClimbContact(t);G.climbStartT=0
      face(Math.PI);fadeBlockers(1)
      const back=Array.from(faded.keys()).some(m=>fieldDetails.has(m.geometry)&&m.material.opacity<.1)
      face(0);fadeBlockers(1)
      return {back,front:faded.size}
    },
    maps(){
      const ids=Object.keys(stationMaps)
      for(const id of ids){
        applyMap(id,null)
        for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const ax=-ROOM.x*nx,az=-ROOM.z*nz
          playerPos.set(ax+nx*.12,1,az+nz*.12)
          const t={nx,nz,ax,az,top:ROOM.h,col:null}
          setClimbSurface(t);beginClimbContact(t)
          const v=sample(1)
          if(!v.visible||v.points.some(([x,y,z])=>Math.abs(x)>.9||Math.abs(y)>.9||Math.abs(z)>1))throw Error(id+' clipped')
          if(Math.sin(v.yaw)*nx+Math.cos(v.yaw)*nz<.99)throw Error(id+' flipped view')
        }
      }
      return ids.length
    }
  }
}
async function scenario({a,b,send,pages,epoch}){
  await b('setup',{host:false,epoch,map:'home'})
  await a('setup',{host:true,epoch,map:'home'})
  await send(a,b);await send(b,a)
  const check=s=>{
    assert(s.climbing&&s.visible&&s.zoom===0&&Math.abs(s.fov-s.baseFov)<.01,JSON.stringify(s))
    for(const [x,y,z] of s.points)assert(Math.abs(x)<.85&&Math.abs(y)<.83&&Math.abs(z)<1,JSON.stringify(s))
  }
  for(const [i,f] of [a,b].entries()){
    const p=pages[i],height=i?544:668,width=i?320:390
    await p.setViewportSize({width,height})
    const session=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const tap=id=>p.locator('#'+id).tap({timeout:5000})
    await f('prepare')
    await tap('btnClimb')
    const start=await f('sample',19)
    check(start);assert(Math.abs(start.yaw)<.01)
    const pad={x:70,y:height-92,id:1},up={...pad,y:pad.y-64},look={x:width-98,y:height*.49,id:2}
    await touch('touchStart',pad);await touch('touchMove',up)
    await touch('touchStart',up,look)
    await touch('touchMove',up,{...look,x:look.x+28,y:look.y-55})
    const raised=await f('sample',47)
    check(raised)
    assert(raised.y>start.y+.45&&raised.tilt>.1&&raised.yaw<-.08&&raised.joy!==raised.look,JSON.stringify(raised))
    await touch('touchEnd')
    await f('face',0)
    await p.keyboard.down('d')
    const right=await f('sample',13)
    await p.keyboard.up('d')
    assert(right.x>raised.x+.1,'toward wall')
    await f('face',Math.PI)
    await p.keyboard.down('d')
    const back=await f('sample',13)
    await p.keyboard.up('d')
    assert(back.x<right.x-.1,'looking back')
    check(back)
    for(const s of await f('extremes'))check(s)
    const rect=await p.locator('#btnAction').boundingBox()
    await touch('touchStart',{x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:3})
    const fire=await f('sample',2);check(fire);assert(fire.held)
    await touch('touchEnd')
    const sent=await f('drain')
    assert(sent.some(m=>m.type===(i?'battleSwing':'battleJet')),JSON.stringify(sent.map(m=>m.type)))
    await tap(i?'btnJump':'btnClimb')
    assert(!(await f('sample',3)).climbing)
    console.log('PASS',width,height,i?'guest':'host','grip, orbit, thumb movement, aim, strafe, fire and release')
  }
  assert.deepEqual(await b('edge'),{back:true,front:0})
  assert.equal(await b('maps'),13)
  console.log('PASS four wall directions on all 13 maps')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
