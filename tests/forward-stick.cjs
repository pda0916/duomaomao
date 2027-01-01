// Short portrait viewport with two real touch pointers. Run node tests/forward-stick.cjs.
const assert=require('node:assert/strict'),run=require('./grenade.cjs')

function controls(){
  function step(n){
    for(let i=0;i<n;i++){
      if(G.mode==='adventure')HomeRun.beforeMove(1/60)
      updatePlayer(1/60);updateCamera(1/60)
    }
    const view=camera.getWorldDirection(new THREE.Vector3())
    return {x:playerPos.x,z:playerPos.z,yaw:camYaw,pitch:eyeTilt,face:playerFace,body:player.group.rotation.y,
      viewX:view.x,viewY:view.y,pad:joyId,look:lookId,fire:duel?duel.trigger:hideShots.trigger,climbing:G.climb}
  }
  return {
    step,
    style(value){
      if(value)window.MoveStyle.set(value)
      return window.MoveStyle.get()
    },
    start(mode){
      if(mode==='hide')startHide()
      if(mode==='seek')startSeek()
      if(mode==='adventure'){
        const art=Object.fromEntries(Object.keys(paintParts).map(key=>[key,'#f0f0f0@7f7fff']))
        playerBook.saveHeroArt(runHeroes.index,art)
        HomeRun.start(1)
      }
      updatePrompt()
      return duel?'battle':G.mode
    },
    menu(){goMenu()},
    lane(){
      // Isolate ground motion without changing the shared collider lists.
      MESH_COLLIDERS=[];colliders=[];SURFACES=[];COLLIDER_TOPS=[]
      playerPos.set(0,0,0);player.group.position.copy(playerPos)
      playerFace=player.group.rotation.y=Math.PI
      moveVel.x=moveVel.z=camYaw=camYawSm=eyeTilt=eyeSm=0
      specSnap=true;updateCamera(1/60)
      return step(0)
    },
    wall(){
      const t={nx:0,nz:1,ax:0,az:-ROOM.z,top:ROOM.h,col:null}
      playerPos.set(0,1,-ROOM.z+.13)
      setClimbSurface(t);beginClimbContact(t);G.climbStartT=0
    }
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[0],session=await page.context().newCDPSession(page)
  await page.setViewportSize({width:320,height:544})
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const down=(...p)=>touch('touchStart',...p),move=(...p)=>touch('touchMove',...p)
  const pad={x:80,y:396,id:1},look={x:218,y:240,id:2}
  const push=(x,y)=>({...pad,x:pad.x+x,y:pad.y+y})
  const step=(n=18)=>a('step',n)
  async function release(){
    await touch('touchEnd')
    const s=await step(0)
    assert(s.pad==null&&s.look==null&&s.fire==null,'Stuck thumb after release')
  }
  async function stick(x,y){
    await a('lane')
    await down(pad);await move(push(x,y))
    const s=await step()
    assert.notEqual(s.pad,null)
    await release()
    return s
  }
  function forward(s){
    assert(Math.cos(s.face-s.yaw)<-.999&&Math.cos(s.body-s.yaw)<-.99,'Player turned away from camera heading '+JSON.stringify(s))
  }
  async function aim(x,y,sign){
    const initial=await a('lane'),held=push(x,y)
    const order=(l,r)=>sign>0?[l,r]:[r,l]
    await down(order(pad,look)[0]);await down(...order(pad,look))
    await move(...order(held,{...look,x:look.x+48*sign,y:look.y-90*sign}))
    const drag=await step(0),s=await step(24)
    assert(s.pad!=null&&s.look!=null&&s.pad!==s.look)
    assert(s.yaw*sign<-.05&&s.pitch*sign>.05,'Missing right-thumb rotation or pitch')
    assert((s.viewX-initial.viewX)*sign>.03&&(s.viewY-initial.viewY)*sign>.03,'Camera did not follow the drag')
    assert.equal(s.yaw,drag.yaw,'Stick added rotation during aim')
    const side=s.x*Math.cos(s.yaw)-s.z*Math.sin(s.yaw)
    const back=s.x*Math.sin(s.yaw)+s.z*Math.cos(s.yaw)
    assert(x?side*Math.sign(x)>.1&&Math.abs(back)<.01:back*Math.sign(y)>.1&&Math.abs(side)<.01,
      'Movement should follow the new camera heading '+JSON.stringify(s))
    forward(s)
    await release()
  }
  async function keyboard(){
    for(const [key,sign] of [['a',-1],['ArrowRight',1]]){
      await a('lane')
      await page.keyboard.down(key)
      const s=await step()
      await page.keyboard.up(key)
      assert(s.yaw===0&&s.x*sign>.1&&Math.abs(s.z)<.001,'Keyboard strafe changed for '+key)
    }
  }
  async function check(mode){
    assert.equal(await a('start',mode),mode)
    assert.equal(await a('style','turn'),'turn')
    for(const sign of [-1,1]){
      const turn=await stick(sign*74,0)
      assert(turn.yaw*sign<-.05&&Math.hypot(turn.x,turn.z)<.001,'Expected in-place turn in '+mode)
      const curve=await stick(sign*54,-54)
      assert(curve.yaw*sign<-.05&&curve.z<-.1,'Diagonal should move and turn in '+mode)
    }
    const back=await stick(0,74)
    assert(back.z>.1&&back.yaw===0)
    await keyboard()
    await aim(74,0,1)
    if(mode==='battle'||mode==='seek'){
      await a('lane')
      const r=await page.locator('#btnAction').boundingBox()
      const fire={x:r.x+r.width/2,y:r.y+r.height/2,id:2}
      await down(fire);await down(fire,pad);await move(fire,push(-74,0))
      const held=await step()
      assert(held.fire!=null&&held.x<-.1&&held.yaw===0,'Holding fire should allow strafe')
      await release()
    }
    assert.equal(await a('style','strafe'),'strafe')
    for(const [x,y] of [[74,0],[-74,0],[0,-74],[0,74],[54,-54],[-54,54]]){
      const s=await stick(x,y)
      assert(s.yaw===0&&s.pitch===0,'Stick rotated camera in '+mode)
      assert(x?s.x*Math.sign(x)>.1:Math.abs(s.x)<.001,'Unexpected lateral motion')
      assert(y?s.z*Math.sign(y)>.1:Math.abs(s.z)<.001,'Unexpected longitudinal motion')
      forward(s)
    }
    await aim(0,-74,1);await aim(0,74,-1);await aim(-74,0,-1)
    await keyboard()
    console.log('PASS',mode,'turn, strafe, diagonal, reverse, facing, two-thumb aim and keyboard')
  }

  await check('hide');await a('menu')
  await check('seek');await a('menu')
  await page.evaluate(()=>localStorage.setItem('hideSeekName','Test'))
  await page.reload()
  assert.equal(await a('style'),'strafe','Lost the selected style on reload')
  for(const script of ['home-run-art.js','home-run.js'])await page.addScriptTag({path:require.resolve('../'+script)})
  await check('adventure');await a('menu')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  await check('battle')
  await a('style','turn');await a('lane');await a('wall')
  await down(pad);await move(push(74,0))
  const wall=await step()
  assert(wall.climbing&&wall.x>.1&&wall.yaw===0,'Wall traversal turned the view')
  await release()
  console.log('PASS saved style and lateral wall traversal')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
