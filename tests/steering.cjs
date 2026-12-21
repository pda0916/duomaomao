// Offline portrait touch and keyboard regression. Run node tests/steering.cjs.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')

function controls(){
  return {
    seek(){startSeek();updatePrompt()},
    hide(){startHide();updatePrompt()},
    menu(){goMenu()},
    lane(){
      // Don't clear the map's shared collider table between rounds.
      MESH_COLLIDERS=[];colliders=[];SURFACES=[];COLLIDER_TOPS=[]
      playerPos.set(0,0,0);player.group.position.copy(playerPos)
      moveVel.x=moveVel.z=camYaw=eyeTilt=eyeSm=0
      playerFace=Math.PI
      const r=$('btnAction').getBoundingClientRect()
      return {x:r.left+r.width/2,y:r.top+r.height/2,id:2}
    },
    step(frames){
      for(let i=0;i<frames;i++){updatePlayer(1/60);updateCamera(1/60)}
      const view=camera.getWorldDirection(new THREE.Vector3())
      return {x:playerPos.x,z:playerPos.z,yaw:camYaw,pitch:eyeTilt,face:playerFace,joy:joyId,look:lookId,
        viewX:view.x,hidden:!!G.hiddenSpot,
        trigger:duel?duel.trigger:hideShots.trigger}
    },
    oneSecond(fps){
      for(let i=0;i<fps;i++)updatePlayer(1/fps)
      return {x:playerPos.x,z:playerPos.z,yaw:camYaw}
    }
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[0],session=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const down=(...p)=>touch('touchStart',...p),move=(...p)=>touch('touchMove',...p)
  const end=()=>touch('touchEnd'),step=(frames=12)=>a('step',frames)
  const pad={x:94,y:560,id:1},push=(dx,dy)=>({x:pad.x+dx,y:pad.y+dy,id:1})
  const look={x:274,y:366,id:2}
  function sideways(from,to){
    const dx=to.x-from.x,dz=to.z-from.z
    assert.equal(to.yaw,from.yaw,'Stick changed the heading')
    assert.equal(to.pitch,from.pitch,'Stick changed the pitch')
    assert(dx*Math.cos(to.yaw)-dz*Math.sin(to.yaw)>.05,'Expected camera-relative strafe')
    assert(Math.abs(dx*Math.sin(to.yaw)+dz*Math.cos(to.yaw))<.005,'Strafe drifted forward')
  }

  async function steer(dx,dy){
    await a('lane')
    await down(pad);await move(push(dx,dy))
    const s=await step()
    assert.notEqual(s.joy,null)
    assert.equal(s.yaw,0,'Joystick turned the camera')
    assert.equal(s.pitch,0,'Joystick tilted the camera')
    await end()
    assert.equal((await step(0)).joy,null)
    return s
  }
  async function manual(fire){
    const button=await a('lane'),right=fire?button:look,held=push(74,0)
    await down(pad);await move(held);await down(held,right)
    // Aim up and right on the canvas, down and left while holding fire.
    const sign=fire?-1:1
    await move(held,{...right,x:right.x+32*sign,y:right.y-40*sign})
    const before=await step(0),id=fire?before.trigger:before.look
    assert(Number.isInteger(id)&&id!==before.joy,'Missing second pointer')
    assert(before.yaw*sign<-.01&&before.pitch*sign>.01,'Second thumb did not aim on both axes')
    const s=await step()
    sideways(before,s)
    // CDP touchEnd lifts every finger. Release only the right pointer first.
    await page.locator(fire?'#btnAction':'#game canvas').first().dispatchEvent('pointerup',
      {pointerType:'touch',pointerId:id,button:0,bubbles:true})
    const resumed=await step()
    assert.equal(resumed.joy,before.joy)
    assert((fire?resumed.trigger:resumed.look)==null,'Right thumb remained active after release')
    sideways(s,resumed)
    await end()
  }
  async function check(mode,armed=true){
    const left=await steer(-74,0),right=await steer(74,0),light=await steer(24,0)
    assert(left.x<-.05&&right.x>.05&&Math.abs(left.z)+Math.abs(right.z)<.001)
    assert(light.x>0&&light.x<right.x,'Partial push should strafe more slowly')
    const forward=await steer(0,-74),reverse=await steer(0,74)
    assert(forward.z<-.05&&reverse.z>.05&&Math.abs(forward.x)+Math.abs(reverse.x)<.001)
    if(armed)for(const s of [left,right,reverse])assert(Math.cos(s.face)<-.99,'Gun must stay forward')
    for(const sign of [-1,1]){
      const diagonal=await steer(55*sign,-55*sign)
      assert(diagonal.x*sign>.05&&diagonal.z*sign<-.05,'Diagonal movement')
      assert(Math.hypot(diagonal.x,diagonal.z)<=right.x+.001,'Diagonal speed boost')
    }
    await manual(false)
    if(armed)await manual(true)
    for(const [key,sign] of [['a',-1],['d',1]]){
      await a('lane')
      await page.keyboard.down(key)
      const s=await step()
      await page.keyboard.up(key)
      assert.equal(s.yaw,0);assert(sign*s.x>.05,'Keyboard '+key+' must strafe')
    }
    console.log('PASS',mode,'strafe, speed, diagonals, reverse, two-thumb aim, release and keyboard')
  }
  await a('hide')
  await a('lane')
  assert((await step(65)).hidden,'Expected automatic hiding')
  await down(look);await move({...look,x:look.x+48,y:look.y-48})
  const hidden=await step(24)
  assert(hidden.hidden&&hidden.yaw<0&&hidden.pitch>0&&hidden.viewX>0,'Looking around must not leave hiding')
  assert(Math.hypot(hidden.x,hidden.z)<.001)
  await end()
  await down(pad);await move(push(74,0))
  const walking=await step()
  assert(!walking.hidden,'Strafing must leave hiding')
  sideways(hidden,walking)
  await end()
  await check('solo hider',false)
  await a('menu')
  await a('seek')
  await check('solo seeker')
  const rates=[]
  for(const fps of [30,60,120]){
    await a('lane')
    await down(pad);await move(push(74,0))
    const s=await a('oneSecond',fps)
    await end()
    assert(s.x>1&&Math.abs(s.z)<.001&&s.yaw===0)
    assert.equal((await step()).yaw,0,'Turning after release')
    rates.push(s.x)
  }
  assert(Math.max(...rates)-Math.min(...rates)<.04,'Strafe distance changed with FPS')
  console.log('PASS looking while hidden, release and consistent strafe distance at 30/60/120 fps')
  await a('menu')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  await check('multiplayer battle')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
