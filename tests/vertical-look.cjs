// Offline two-thumb camera regression. Run node tests/vertical-look.cjs.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')

function controls(){
  const box=()=>mapProps.find(p=>p.id==='books')
  const state=()=>({
    y:camera.getWorldDirection(new THREE.Vector3()).y,
    z:playerPos.z,yaw:camYaw,zoom:G.hideDistTarget,
    pad:joyId,look:lookId,touches:Object.keys(lookPointers).length,
    stick:inputVector().mag,shot:hideShots.next
  })
  return {
    start(mode){
      if(mode==='hide')startHide()
      else startSeek()
      updatePrompt()
      // Isolate the solo camera checks. Multiplayer uses the real map colliders.
      MESH_COLLIDERS=[];colliders=[];SURFACES=[];COLLIDER_TOPS=[]
    },
    lane(byBox){
      if(byBox){
        const p=box().group.position
        playerPos.set(p.x-.42,0,p.z+.48)
      }else playerPos.set(0,0,0)
      player.group.position.copy(playerPos)
      moveVel.x=moveVel.z=camYaw=eyeTilt=eyeSm=0
      playerFace=Math.PI
      G.hideDist=G.hideDistTarget=1.5
      for(let i=0;i<60;i++)updateCamera(1/60)
      return state()
    },
    box(){
      const prop=box()
      if(!prop.group.visible)throw Error('Expected visible storage box')
      prop.group.updateWorldMatrix(true,true)
      camera.updateMatrixWorld()
      const point=new THREE.Box3().setFromObject(prop.group).getCenter(new THREE.Vector3())
      const pt=point.project(camera)
      return {x:(pt.x+1)*innerWidth/2,y:(1-pt.y)*innerHeight/2,id:2}
    },
    props:()=>mapProps.map(p=>({id:p.id,pos:p.group.position.toArray()})),
    step(frames){
      for(let i=0;i<frames;i++){updatePlayer(1/60);updateCamera(1/60)}
      return state()
    },
    menu(){goMenu()}
  }
}

async function scenario({a,b,send,epoch,pages}){
  const page=pages[0],session=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  for(const [width,height] of [[390,800],[320,544]]){
    await page.setViewportSize({width,height})
    await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
    const pad={x:Math.round(width*.25),y:Math.round(height*.72),id:1}
    const right={x:Math.round(width*.62),y:Math.round(height*.46),id:2}
    const distance=height<600?180:210
    for(const mode of ['hide','seek']){
      await a('start',mode)
      for(const rightFirst of [false,true])for(const up of [true,false]){
        const label=[width,height,mode,rightFirst?'look first':'stick first',up?'up':'down'].join(' ')
        const before=await a('lane')
        const order=(left,view)=>rightFirst?[view,left]:[left,view]
        const start=order(pad,right)
        await touch('touchStart',start[0])
        await touch('touchStart',...start)
        const held=await a('step',0)
        assert(held.pad!=null&&held.look!=null&&held.pad!==held.look,label+' needs separate fingers')
        const sign=up?-1:1
        const walking={...pad,y:pad.y+sign*74}
        for(let i=1;i<=5;i++){
          const swipe={...right,y:right.y+sign*distance*i/5}
          await touch('touchMove',...order(walking,swipe))
          await a('step',2)
        }
        const after=await a('step',18)
        assert.equal(after.pad,held.pad,label)
        assert.equal(after.look,held.look,label)
        assert.equal(after.zoom,before.zoom,label+' changed zoom')
        assert(Math.abs(after.yaw-before.yaw)<.01,label+' turned horizontally')
        assert(sign*(after.z-before.z)>.15,label+' stopped the player')
        const detail=label+' view.y '+before.y.toFixed(3)+' -> '+after.y.toFixed(3)
        if(up)assert(after.y>.08&&after.y-before.y>.3,detail)
        else assert(after.y<-.55&&before.y-after.y>.2,detail)
        await touch('touchEnd')
        const released=await a('step',12)
        assert.equal(released.pad,null,label)
        assert.equal(released.look,null,label)
        assert.equal(released.touches,0,label)
        assert.equal(released.stick,0,label)
        assert.equal(released.shot,before.shot,label+' swipe fired a shot')
        assert(Math.abs(released.y-after.y)<.1,label+' pitch jumped on release')
        console.log('PASS',detail)
      }
      await a('menu')
    }
  }
  const config={map:'home',hide:true,epoch}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  assert(await page.evaluate(()=>G.multi&&G.mode==='hide'))
  const initial=await a('props'),guest=await b('props')
  assert(initial.some(p=>p.id==='books')&&guest.some(p=>p.id==='books'))
  const start=await a('lane',true)
  const box=await a('box'),pad={x:78,y:397,id:1}
  await touch('touchStart',pad)
  await touch('touchStart',pad,box)
  await page.waitForTimeout(375)
  assert.deepEqual(await a('props'),initial,'Holding a box with the other thumb on the stick')
  await touch('touchMove',{...pad,y:315},{...box,y:box.y-175})
  const walking=await a('step',26)
  assert(walking.y>.08&&walking.z<start.z-.15,'Cannot look up while walking past a box')
  await touch('touchEnd')
  assert.deepEqual(await a('props'),initial,'Walking moved the box')
  const stopped=await a('lane',true)
  const stationary=await a('box')
  await touch('touchStart',stationary)
  await page.waitForTimeout(375)
  await touch('touchMove',{...stationary,x:stationary.x-90,y:stationary.y-45})
  const turned=await a('step',18)
  assert(Math.abs(turned.yaw-stopped.yaw)>.1,'Holding a box blocked camera rotation')
  assert.deepEqual(await a('props'),initial,'Dragging after a long press moved the box')
  await touch('touchEnd')
  assert.deepEqual(await a('props'),initial,'Releasing a long press moved the box')
  assert(!(await a('drain')).some(m=>m.type==='propMove'),'Local drag broadcast a prop position')
  // Exercise both receiver paths with the old client message format.
  const legacy=initial.map(({id})=>({type:'propMove',id,x:.78,z:-2.4}))
  await a('receive',legacy.map(m=>({...m,from:'b'})))
  await b('receive',legacy.map(m=>({...m,from:'a'})))
  assert.deepEqual(await a('props'),initial,'Host accepted a legacy prop move')
  assert.deepEqual(await b('props'),guest,'Guest accepted a legacy prop move')
  assert(!(await a('drain')).some(m=>m.type==='propMove'),'Host relayed a legacy prop move')
  console.log('PASS multiplayer camera over fixed props, stationary long press, legacy packets ignored')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
