// Phone portrait framing and paint hit tests using the game's two offline clients.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')

function controls(){
  const view=()=>[camYaw,eyeTilt,G.hideDistTarget,playerFace,...playerPos.toArray()]
  return {
    ready(solo){
      if(solo){selectMap('office2');startHide()}
      playerPos.set(2.1,0,2.4)
      player.group.position.copy(playerPos)
      playerFace=player.group.rotation.y=Math.PI
      hideHere();mobileHud();updatePrompt()
      camYaw=0;eyeSm=eyeTilt=-.37;G.hideDistTarget=1.8
      return view()
    },
    view,zoomOut(){zoomBy(16)},
    pose({n,style,yaw=0,wall=false}){
      applyMyStyle(style)
      G.pose=n;camYaw=yaw;G.climb=player.climbing=wall
      G.climbNX=wall?1:0;G.climbNZ=0
      playerFace=player.group.rotation.y=wall?-Math.PI/2:Math.PI
      applyPoseInstant(player,n)
      if(wall)animateKid(player,false,0,2,0,n)
    },
    frame(){
      fitCamera();updatePrompt()
      $('ghostRange').textContent='鬼 2.5 m'
      $('ghostRadar').hidden=false
      followView(2)
      camera.updateMatrixWorld()
      const p=new THREE.Vector3(),box=new THREE.Box3()
      for(const mesh of playerPaintMeshes){
        const attr=mesh.geometry.attributes.position
        for(let i=0;i<attr.count;i++){
          p.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld).project(camera)
          box.expandByPoint(p.set((1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2,p.z))
        }
      }
      const {x,y}=box.getCenter(p)
      const direction=camera.getWorldDirection(p)
      return {left:box.min.x,top:box.min.y,right:box.max.x,bottom:box.max.y,
        dx:direction.x,dy:direction.y,part:raycastPlayer(x,y)?.object.userData.paintPart,
        touch:document.elementFromPoint(x,y)===renderer.domElement,
        minY:$('paintActionRow').getBoundingClientRect().bottom,maxY:$('moves').getBoundingClientRect().top,
        minX:$('fpPlayers').getBoundingClientRect().right,maxX:$('ghostRadar').getBoundingClientRect().left}
    },
    wallInk(style){
      // Paint the outward side once in the zombie pose. Check the same side after every switch.
      const remote=G.multi&&!mp.isHost?mp.remotes.a:null
      const kid=remote?remote.kid:player,set=remote?remote.paintSet:paintParts
      kid.setStyle(style)
      kid.climbing=true
      kid.group.rotation.y=-Math.PI/2
      const surfaces=[]
      kid.body.traverse(m=>{
        if(m.isMesh&&(m.material===set.head.material||m.material===set.torso.material))surfaces.push(m)
      })
      const ray=new THREE.Raycaster(),out=new THREE.Vector3(1,0,0)
      ray.ray.direction.set(-1,0,0)
      const front=(m,dy=0)=>{
        m.getWorldPosition(ray.ray.origin).add(out)
        ray.ray.origin.y+=dy
        return ray.intersectObject(m,false)[0]
      }
      animateKid(kid,false,0,2,0,1)
      if(!remote){
        resetPaintSet(set)
        $('paintSize').value=$('paintSize').max
        $('paintSize').dispatchEvent(new Event('input',{bubbles:true}))
        selectPaintColor('#ef2030',null,true)
        for(const m of surfaces)stampHit(front(m))
        if(G.multi){mpPaintAcc=-Infinity;mpSendPaint()}
      }
      for(const pose of [1,0,2,0,3,0,4,0,1]){
        for(let frame=0;frame<32;frame++){
          animateKid(kid,false,0,1/30,0,pose)
          if(Math.cos(kid.body.rotation.y)>-.999)throw Error('Flipped during pose '+pose)
        }
        for(const m of surfaces){
          const tex=m.material.map
          tex.updateMatrix()
          // The head tilts between poses, so the mark moves vertically on screen.
          const visible=[0,-.02,.02].some(dy=>{
            const uv=tex.transformUv(front(m,dy).uv)
            const pixel=tex.image.getContext('2d').getImageData(uv.x*tex.image.width,uv.y*tex.image.height,1,1).data
            return pixel[0]-pixel[1]>90
          })
          if(!visible)throw Error('Lost red paint in pose '+pose+' '+style)
        }
      }
      return surfaces.length
    },
    inkReady(){return Object.values(mp.remotes.a.paintSet).every(p=>!p.pending)},
    moving(speed){moveVel.x=speed;followView(2);return paintFrontZoom},
    exit(){goMenu()}
  }
}

async function scenario({a,b,send,pages,epoch}){
  const p=pages[0],tap=id=>p.locator('#'+id).tap({timeout:5000})
  function check(f){
    const info=JSON.stringify(f)
    assert(f.left>=f.minX+3&&f.right<=f.maxX-3&&f.top>=f.minY+6&&f.bottom<=f.maxY-6,info)
    assert(f.touch,info)
  }
  for(const solo of [true,false]){
    if(!solo){
      const config={epoch,map:'office2',hide:true}
      await b('setup',{...config,host:false})
      await a('setup',{...config,host:true})
      await send(a,b);await send(b,a)
    }
    const initial=await a('ready',solo)
    await tap('btnDrawMain')
    await tap('btnPoseMain')
    await tap('poseBtn2')
    assert(await p.locator('#poseTray').isHidden())
    for(const [width,height] of [[320,480],[360,552],[390,668],[390,800]]){
      await p.setViewportSize({width,height})
      for(const style of ['U','X']){
        for(const n of [0,1,3,4,2]){
          await a('pose',{n,style})
          const f=await a('frame')
          check(f)
          if(n===2){
            assert(f.dy<-.95&&f.bottom-f.top>.72*(f.maxY-f.minY),JSON.stringify(f))
            assert.equal(f.part,'torso')
          }
        }
        await a('pose',{n:2,style,yaw:Math.PI/2})
        check(await a('frame'))
      }
    }
    await a('pose',{n:2,style:'U',wall:true})
    const wall=await a('frame')
    check(wall)
    assert(wall.dx<-.95,JSON.stringify(wall))
    for(const style of ['U','X']){
      assert.equal(await a('wallInk',style),2)
      if(!solo){
        await send(a,b)
        await pages[1].waitForFunction(()=>window.testNet.inkReady())
        assert.equal(await b('wallInk',style),2)
      }
    }
    await a('pose',{n:2,style:'U'})
    const near=await a('frame')
    assert(await p.locator('#paintZoomResetBtn').isHidden())
    assert(await p.locator('#paintZoomInBtn').isHidden())
    // Drive the pinch/wheel path. Close and reopen the palette to frame the
    // character again without relying on the hidden camera shortcuts.
    await a('zoomOut')
    const far=await a('frame')
    assert.equal((await a('view'))[2],4.5)
    assert(far.bottom-far.top<(near.bottom-near.top)*.5)
    await tap('paintDoneBtn')
    assert.deepEqual(await a('view'),initial)
    await tap('btnDrawMain')
    const zoom=await a('frame')
    check(zoom)
    assert(Math.abs(near.top-zoom.top)<1)
    assert.equal(await a('moving',1),false)
    assert.equal(await a('moving',0),true)
    await tap('paintDoneBtn')
    assert.deepEqual(await a('view'),initial)
    console.log('PASS',solo?'solo':'multi','portrait paint framing, both styles, five poses, wall, turn, zoom, movement and restore')
    if(solo)await a('exit')
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
