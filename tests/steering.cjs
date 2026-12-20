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
      return {x:playerPos.x,z:playerPos.z,yaw:camYaw,face:playerFace,joy:joyId,look:lookId,
        viewX:view.x,hidden:!!G.hiddenSpot,
        trigger:duel?duel.trigger:hideShots.trigger}
    },
    oneSecond(fps){
      for(let i=0;i<fps;i++)updatePlayer(1/fps)
      return camYaw
    }
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[0],session=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const down=(...p)=>touch('touchStart',...p),move=(...p)=>touch('touchMove',...p)
  const end=()=>touch('touchEnd'),step=(frames=12)=>a('step',frames)
  const pad={x:94,y:560,id:1},push=(dx,dy)=>({x:pad.x+dx,y:pad.y+dy,id:1})
  const still=s=>assert(Math.hypot(s.x,s.z)<.001,'Steering should turn in place: '+JSON.stringify(s))
  const straight=s=>assert(Math.abs(s.yaw)<.001,'Unexpected turn: '+JSON.stringify(s))

  async function steer(dx,dy){
    await a('lane')
    await down(pad);await move(push(dx,dy))
    const s=await step()
    assert.notEqual(s.joy,null)
    await end()
    assert.equal((await step(0)).joy,null)
    return s
  }
  async function manual(fire){
    const button=await a('lane'),right=fire?button:{x:274,y:366,id:2},held=push(74,0)
    await down(pad);await move(held);await down(held,right)
    if(!fire)await move(held,{...right,x:right.x+32})
    const before=await step(0),id=fire?before.trigger:before.look
    assert(Number.isInteger(id)&&id!==before.joy,'Missing second pointer')
    if(!fire)assert(before.yaw<-.01,'Right swipe did not aim')
    const s=await step()
    assert.equal(s.yaw,before.yaw,'Stick turned while the other thumb was aiming')
    assert(s.x*Math.cos(s.yaw)-s.z*Math.sin(s.yaw)>.05,'Expected camera-relative strafe')
    // CDP touchEnd lifts every finger. Release only the right pointer first.
    await page.locator(fire?'#btnAction':'#game canvas').first().dispatchEvent('pointerup',
      {pointerType:'touch',pointerId:id,button:0,bubbles:true})
    const resumed=await step()
    assert.equal(resumed.joy,before.joy)
    assert(resumed.yaw<s.yaw-.01,'Releasing the right thumb did not restore steering')
    await end()
  }
  async function check(mode){
    const left=await steer(-74,0),right=await steer(74,0),light=await steer(24,0)
    still(left);still(right);still(light)
    assert(left.yaw>.01&&right.yaw<-.01,'Stick turn direction')
    assert(light.yaw<0&&light.yaw>right.yaw,'Partial stick should turn more slowly')
    assert(left.viewX<0&&right.viewX>0,'The camera should follow the turn')
    const forward=await steer(4,-74)
    straight(forward);assert(forward.z<-.05,'Forward with a small thumb wobble')
    const diagonal=await steer(55,-55)
    assert(diagonal.yaw<-.01&&diagonal.z<-.05,'Expected forward motion while turning')
    const reverse=await steer(0,74)
    straight(reverse)
    assert(reverse.z>.05&&Math.cos(reverse.face)<-.99,'Backing up must preserve facing')
    await manual(false);await manual(true)
    for(const [key,sign] of [['a',-1],['d',1]]){
      await a('lane')
      await page.keyboard.down(key)
      const s=await step()
      await page.keyboard.up(key)
      straight(s);assert(sign*s.x>.05,'Keyboard '+key+' must strafe')
    }
    console.log('PASS',mode,'steering, speed, forward turn, reverse, aim, held fire, release and keyboard')
  }
  await a('hide')
  await a('lane')
  assert((await step(65)).hidden,'Expected automatic hiding')
  await down(pad);await move(push(74,0))
  const hidden=await step(24)
  still(hidden)
  assert(hidden.hidden&&hidden.yaw<0&&hidden.viewX>0,'Looking around must not leave hiding')
  await move(push(0,-74))
  const walking=await step()
  assert(!walking.hidden&&walking.x>.05,'Expected to walk toward the new heading')
  await end();await a('menu')
  await a('seek')
  await check('solo seeker')
  const rates=[]
  for(const fps of [30,60,120]){
    await a('lane')
    await down(pad);await move(push(74,0))
    const angle=await a('oneSecond',fps)
    await end()
    assert.equal((await step()).yaw,angle,'Turning continued after release')
    rates.push(angle)
  }
  assert(Math.max(...rates)-Math.min(...rates)<.001,'Turn speed changed with FPS')
  console.log('PASS hider, camera, release and frame-independent turning')
  await a('menu')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  await check('multiplayer battle')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
