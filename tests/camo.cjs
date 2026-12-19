// Two game clients, real climbing surface, paint packets and WebGL lighting.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  let dir,target,kid,set
  function snapshot(){return Object.values(set).map(p=>p.solid)}
  function frame(hidden){
    kid.group.visible=!hidden
    camera.position.copy(target).addScaledVector(dir,mp.isHost?1.37:2.24)
    if(!mp.isHost)camera.position.add(new THREE.Vector3(dir.z*.36,.18,-dir.x*.36))
    camera.lookAt(target);camera.fov=55;camera.updateProjectionMatrix();camera.updateMatrixWorld()
    renderer.render(scene,camera)
    const gl=renderer.getContext(),data=new Uint8Array(4)
    gl.readPixels(gl.drawingBufferWidth>>1,gl.drawingBufferHeight>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,data)
    return Array.from(data).slice(0,3)
  }
  return {
    wing(){
      activeStation.root.updateWorldMatrix(true,true)
      const col=MESH_COLLIDERS.find(c=>c.mesh?.material?.color?.getHexString()==='2e7f86'&&c.mesh.position.x>.5)
      if(!col)throw Error('Missing wing on '+currentBase)
      const m=col.mesh
      dir=new THREE.Vector3(0,0,1).transformDirection(m.matrixWorld)
      const mid=m.localToWorld(new THREE.Vector3(.32,-.18,0))
      const ray=new THREE.Raycaster(mid.clone().add(dir),dir.clone().negate())
      const hit=ray.intersectObject(m)[0]
      target=hit.point.clone().addScaledVector(dir,CLING_GAP)
      const pos=target.clone();pos.y-=BODY_CENTER
      kid=mp.isHost?player:mp.remotes.a.kid
      set=mp.isHost?paintParts:mp.remotes.a.paintSet
      Object.assign(G,{phase:'seekPhase',grounded:true,mpFound:false})
      if(mp.isHost){
        playerPos.copy(pos)
        Object.assign(G,{climb:true,climbBox:col,climbNX:dir.x,climbNZ:dir.z})
        G.hiddenSpot=makeFreeSpot(pos.x,pos.z,0)
        mpPaintAcc=-Infinity;mp.paintSent=null
      }
      kid.group.position.copy(pos)
      kid.group.rotation.y=Math.atan2(-dir.x,-dir.z)
      kid.group.visible=true
      applyPoseInstant(kid,0)
      if(!mp.isHost){
        Object.assign(mp.remotes.a,{hasState:true,hidden:true,climb:true,x:pos.x,y:pos.y,z:pos.z,face:kid.group.rotation.y})
        mpUpdateRemotes(.016)
      }
      for(const id of ['toast','palette','paintActionRow'])$(id).style.display='none'
      return {mode:G.mode,role:G.mpRole,base:currentBase,scale:kid.group.scale.y}
    },
    paint(){
      $('autoCamoBtn').click()
      return {colors:snapshot(),match:G.camoMatch}
    },
    sample(){
      const wall=frame(true),body=frame(false)
      return {wall,body,colors:snapshot(),error:Math.max(...body.map((c,i)=>Math.abs(c-wall[i]))),
        shader:renderer.info.programs.every(p=>p.diagnostics?.runnable!==false)}
    },
    change(){
      const panel=box(3,3,.05,0x3372ae,0,1.5,0)
      activeStation.root.add(panel)
      G.climbBox={mesh:panel}
      G.climbNX=0;G.climbNZ=1
      playerPos.set(0,.55,.025+CLING_GAP)
      player.group.position.copy(playerPos)
      mpPaintAcc=-Infinity
      hideHere()
      return snapshot()
    },
    manual(){
      selectPaintColor('#ff0066',null,true)
      stampPartUV('head',{x:.5,y:.5})
      playerPos.x+=.2
      hideHere()
      const parts=mpPaintSnapshot(set)
      return [parts.head.startsWith('data:image/jpeg'),parts.torso,set.head.camoNormal.length(),autoCamoSpotKey]
    },
    standing(){
      const c=document.createElement('canvas');c.width=c.height=16
      const ctx=c.getContext('2d')
      ctx.fillStyle='#976634';ctx.fillRect(0,0,16,16)
      const panel=G.climbBox.mesh
      panel.material.color.set(0xffffff)
      panel.material.map=new THREE.CanvasTexture(c)
      panel.material.map.colorSpace=THREE.SRGBColorSpace
      G.climb=false;G.climbBox=null
      player.group.position.copy(playerPos)
      applyAutoCamo(true)
      const result=snapshot()
      resetPaintSet(set)
      return [result,Object.values(set).every(p=>!p.solid&&p.camoNormal.length()===0)]
    }
  }
}
async function scenario({a,b,both,send,epoch,pages}){
  const map='vale',hide=true
  await b('setup',{host:false,map,epoch,hide})
  await a('setup',{host:true,map,epoch,hide})
  await send(a,b);await send(b,a)
  const viewsReady=await both('wing')
  assert(viewsReady.every(v=>Math.abs(v.scale-.266*80/70)<1e-6))
  console.log(viewsReady)
  const {colors,match}=await a('paint')
  assert.equal(colors.length,10)
  assert(colors.every(c=>c?.startsWith('#2e7f86@')),JSON.stringify(colors))
  assert.equal(match,1)
  const paint=(await send(a,b)).find(m=>m.type==='paint')
  const bytes=Buffer.byteLength(JSON.stringify(paint))
  console.log('paint JSON bytes',bytes)
  assert(bytes<500)
  const views=await both('sample')
  for(let i=0;i<2;i++){
    const {wall,body,error,shader}=views[i]
    console.log(i?'seeker':'hider',{wall,body,error,shader})
    if(process.env.SHOT_PREFIX)await pages[i].screenshot({path:process.env.SHOT_PREFIX+(i?'-seeker.png':'-hider.png')})
    assert.deepEqual(views[i].colors,colors)
    assert(shader&&error<=36&&wall[1]>wall[0]+15)
  }
  const blue=await a('change')
  assert(blue.every(c=>c.startsWith('#3372ae@')))
  assert.deepEqual(await a('manual'),[true,blue[1],0,null])
  const [wood,reset]=await a('standing')
  assert(wood.every(c=>c.startsWith('#976634@')),JSON.stringify(wood))
  assert(reset)
  console.log('PASS wall contact, texture, adaptive paint, manual override, reset and remote color')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
