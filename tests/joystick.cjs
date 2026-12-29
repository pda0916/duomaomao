// Edge touch regression, offline. Run node tests/joystick.cjs
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  function rect(id){
    const r=$(id).getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width}
  }
  return {
    solo(){startSeek();updatePrompt()},
    size(n){prefs.joy=n;saveControls()},
    pace({map,shoes}){
      // Use a clear lane. Measure actual ground displacement once the
      // acceleration has settled, using the map's normal speed multiplier.
      const lane=[currentBase,MESH_COLLIDERS,colliders,SURFACES],start=playerPos.clone()
      const buff=duel?.buffs[mp.myId]
      try{
        currentBase=map
        MESH_COLLIDERS=[];colliders=[];SURFACES=[]
        if(shoes)duel.buffs[mp.myId]=[0,mpHostNow()+20000,0,0]
        playerPos.set(0,0,0)
        moveVel.x=moveVel.z=0
        for(let i=0;i<40;i++)updatePlayer(1/60)
        const {x,z}=playerPos
        for(let i=0;i<6;i++)updatePlayer(1/60)
        return Math.hypot(playerPos.x-x,playerPos.z-z)*10
      }finally{
        [currentBase,MESH_COLLIDERS,colliders,SURFACES]=lane
        playerPos.copy(start);player.group.position.copy(start)
        moveVel.x=moveVel.z=0
        if(shoes){
          if(buff)duel.buffs[mp.myId]=buff
          else delete duel.buffs[mp.myId]
        }
      }
    },
    state:()=>({
      id:joyId,v:inputVector(),base:rect('joy'),buttons:['btnJump','btnClimb','btnAction'].map(rect),
      camera:[camYaw,eyeTilt],zoom:G.hideDistTarget,look:Object.keys(lookPointers).length,
      props:mapProps.map(p=>p.group.position.toArray()),shot:hideShots.next,fire:!!waterHeld(),jump:!G.grounded,
      canvas:renderer.domElement.hasPointerCapture(joyId||0)
    }),
    pause(){settings()},
    resume(){resumePlay()},
    reset(){goMenu()},
    blur(){window.dispatchEvent(new Event('blur'))}
  }
}
async function scenario({a,b,both,send,pages,epoch}){
  const page=pages[0],session=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const down=(...p)=>touch('touchStart',...p),move=(...p)=>touch('touchMove',...p)
  const end=()=>touch('touchEnd'),cancel=()=>touch('touchCancel')
  const state=()=>a('state'),pt=(x,y,id=1)=>({x,y,id})
  const close=(x,y)=>assert(Math.abs(x-y)<1,JSON.stringify([x,y]))
  const resize=async(width,height)=>{
    await page.setViewportSize({width,height})
    await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))))
  }
  function origin(s,p){
    assert.notEqual(s.id,null,'no joystick')
    close(s.base.x,p.x);close(s.base.y,p.y);assert.equal(s.v.mag,0)
  }
  async function idle(){
    const s=await state()
    assert.equal(s.id,null);assert.equal(s.v.mag,0);assert.equal(s.look,0);assert(!s.fire)
    assert(!await page.isVisible('#joyRun'))
  }
  await a('solo')
  const left=pt(142,550),right=pt(274,412,2)
  async function checkPace(battle){
    await down(left)
    const radius=(await state()).base.w/2-8
    async function expectSpeed(map,target,shoes=false){
      const actual=await a('pace',{map,shoes})
      assert(Math.abs(actual-target)<.055,JSON.stringify({map,target,actual,shoes,battle}))
    }
    await move(pt(left.x,left.y-radius*.5))
    await move(pt(left.x,left.y-radius*.115))
    assert.equal((await state()).v.mag,0)
    await move(pt(left.x,left.y-radius*.135))
    assert((await state()).v.mag>0)
    for(const [push,speed] of [[.25,.6],[.50,1.4],[.75,2],[1,2.8]]){
      await move(pt(left.x,left.y-radius*push))
      await expectSpeed('home',speed)
      assert.equal(await page.isVisible('#joyRun'),push===1)
    }
    const hint=await page.locator('#joyRun').boundingBox(),knob=await page.locator('#joyKnob').boundingBox()
    assert(hint.y+hint.height<knob.y,'Run hint should clear the moving thumb')
    for(const [push,visible] of [[.87,true],[.80,false],[.87,false],[.94,true]]){
      await move(pt(left.x,left.y-radius*push))
      await a('pace',{map:'home'})
      assert.equal(await page.isVisible('#joyRun'),visible,'Hint jitter at '+push)
    }
    await move(pt(left.x+radius,left.y-radius))
    await expectSpeed('home',2.8)
    assert(await page.isVisible('#joyRun'))
    await expectSpeed('office2',2.8)
    await expectSpeed('onepiece',2.9)
    if(battle){
      await expectSpeed('canyon',3.4)
      await expectSpeed('canyon',5.1,true)
      await expectSpeed('home',4.2,true)
    }
    await end();await idle()
    console.log('PASS',battle?'water battle':'hide-and-seek','touch pace, diagonal cap, map top speeds')
  }
  await checkPace(false)
  for(const size of [70,100,135]){
    await a('size',size)
    const before=await state()
    for(const p of [left,pt(18,777),pt(before.base.x+8,before.base.y)]){
      await down(p)
      const s=await state()
      origin(s,p);assert.equal(s.look,0);assert.deepEqual(s.props,before.props);assert.deepEqual(s.buttons,before.buttons)
      await move(pt(p.x,p.y-2));assert.equal((await state()).v.mag,0)
      await move(pt(p.x,p.y-s.base.w*.2))
      const half=await state()
      assert(half.v.y>0&&half.v.mag<1)
      await move(pt(310,p.y))
      const full=await state()
      assert(full.v.x>.99);assert.deepEqual(full.camera,before.camera);assert.deepEqual(full.props,before.props)
      await a('pace',{map:'home'})
      const badge=await page.locator('#joyRun').boundingBox()
      assert(badge&&badge.x>=0&&badge.x+badge.width<=390&&badge.y>=0&&badge.y+badge.height<=800)
      await end();await idle();assert.deepEqual((await state()).base,before.base)
    }
    await down(left);await end()
    assert.equal((await state()).shot,before.shot,'left touch must not fire')
  }
  console.log('PASS floating origin, edges, old joystick area, scaling, dead zone, speed and no stray shot')
  // The enlarged pad must not claim a right-hand swipe just left of centre.
  const largeSolo=await state(),middleSolo=pt(161,largeSolo.base.y,2)
  await down(middleSolo);await move(pt(102,middleSolo.y-64,2))
  const soloLook=await state()
  assert.equal(soloLook.id,null)
  assert.equal(soloLook.look,1)
  assert.notDeepEqual(soloLook.camera,largeSolo.camera)
  await cancel();await idle()
  await a('size',100)
  for(const first of [left,right]){
    await down(first)
    await down(first,first===left?right:left)
    const before=await state()
    origin(before,left);assert.equal(before.look,1);assert(before.canvas)
    await move(pt(142,473),pt(302,378,2))
    const after=await state()
    assert(after.v.y>.99);assert.notDeepEqual(after.camera,before.camera)
    assert.equal(after.zoom,before.zoom);assert.equal(after.look,1)
    await cancel();await idle()
  }
  // LINE can change the height during a two-thumb strafe in hide-and-seek.
  await resize(320,544)
  const walk=pt(78,398),side=pt(162,398),aimSolo=pt(240,245,2)
  await down(aimSolo);await down(aimSolo,walk);await move(aimSolo,side)
  const initialSolo=await state()
  assert(initialSolo.v.x>.99&&initialSolo.look===1)
  await resize(320,606)
  await move(pt(186,190,2),side)
  const resizedSolo=await state()
  assert.equal(resizedSolo.id,initialSolo.id)
  assert(resizedSolo.v.x>.99&&resizedSolo.look===1)
  assert.notDeepEqual(resizedSolo.camera,initialSolo.camera)
  assert.equal(resizedSolo.zoom,initialSolo.zoom)
  close(resizedSolo.base.x,walk.x);close(resizedSolo.base.y,walk.y)
  await cancel();await idle()
  await resize(390,800)
  console.log('PASS solo strafe, independent free look, large pad and LINE height change')
  for(const op of ['blur','pause','rotate']){
    await down(left);await move(pt(142,490))
    if(op==='rotate'){
      await page.setViewportSize({width:800,height:390})
      await page.waitForFunction(()=>joyId===null)
    }else await a(op)
    await idle();await cancel()
    if(op==='pause')await a('resume')
  }
  const landscape=pt(264,292)
  await down(landscape);origin(await state(),landscape);await end()
  await page.setViewportSize({width:390,height:800})
  await page.waitForFunction(()=>innerWidth===390)
  await a('reset')
  console.log('PASS both thumb orders, camera independence, pause, cancellation, rotation and blur')
  await b('setup',{host:false,map:'home',epoch})
  await a('setup',{host:true,map:'home',epoch})
  await send(a,b);await send(b,a);await both('flat');await both('tick',4000)
  await checkPace(true)
  // Right-hand swipes can start just left of the centre line, and pass
  // through the whole pad. Their job must not depend on the other thumb.
  const middle=pt(179,534,2),cross=pt(48,607,2)
  for(const p of [middle,right]){
    const initial=await state()
    await down(p);await move(cross)
    const s=await state()
    assert.equal(s.id,null,'camera swipe took the joystick')
    assert.equal(s.v.mag,0);assert.notDeepEqual(s.camera,initial.camera)
    assert.equal(s.zoom,initial.zoom)
    await end();await idle()
  }
  // The left finger missed the base. It must not force a pinch, even if
  // it arrived before the right thumb or is the third finger on the screen.
  for(const miss of [pt(164,575),pt(82,413),pt(145,395)]){
    for(const first of [right,miss]){
      await down(first);await down(first,first===right?miss:right)
      const held=await state()
      await move(miss,pt(318,369,2))
      const aimed=await state()
      assert.notDeepEqual(aimed.camera,held.camera,'missed pad froze camera')
      assert.equal(aimed.zoom,held.zoom,'unexpected pinch')
      assert.equal(aimed.v.mag,0)
      await cancel();await idle()
    }
  }
  await down(left);await down(left,right)
  const pair=await state(),extra=pt(64,587,3)
  await down(left,right,extra)
  await move(pt(142,467),pt(303,363,2),extra)
  const moving=await state()
  assert.equal(moving.id,pair.id);assert(moving.v.y>.99)
  assert.equal(moving.look,1);assert.equal(moving.zoom,pair.zoom)
  assert.notDeepEqual(moving.camera,pair.camera)
  await cancel();await idle()
  await down(right);await a('blur');await idle();await cancel()
  await down(right);await down(right,pt(109,250))
  const pinch=await state()
  await move(pt(318,430,2),pt(79,242))
  assert.notEqual((await state()).zoom,pinch.zoom,'intentional pinch unavailable')
  await cancel();await idle()
  console.log('PASS central and crossing swipes, missed and extra left touches, blur and intentional pinch')
  // Reproduce LINE's changing browser chrome without rotating the phone.
  for(const [w,h] of [[320,544],[390,668],[430,762]]){
    await resize(w,h)
    const pad=pt(Math.round(w*.23),Math.round(h*.73)),view=pt(Math.round(w*.57),Math.round(h*.46),2)
    await down(view);await down(view,pad)
    const start=await state()
    origin(start,pad)
    const run=pt(pad.x,pad.y-90),turn=pt(view.x-60,view.y-15,2)
    await move(run,turn)
    await resize(w,h+56)
    const stretched=await state()
    assert.equal(stretched.id,start.id);assert(stretched.v.y>.99)
    close(stretched.base.x,pad.x);close(stretched.base.y,pad.y)
    assert.notDeepEqual(stretched.camera,start.camera)
    // A cancellation for just the moving thumb must not transfer control.
    await page.locator('#game canvas').first().dispatchEvent('pointercancel',
      {pointerType:'touch',pointerId:stretched.id,bubbles:true})
    await move(run,pt(35,Math.round(h*.7),2))
    const free=await state()
    assert.equal(free.id,null);assert.equal(free.v.mag,0);assert.equal(free.look,1)
    assert.notDeepEqual(free.camera,stretched.camera);assert.equal(free.zoom,start.zoom)
    await cancel();await idle()
  }
  await resize(390,800)
  await a('size',135)
  const large=await state()
  const edge=pt(161,large.base.y,2)
  await down(edge);await move(pt(112,large.base.y-80,2))
  const swipe=await state()
  assert.equal(swipe.id,null);assert.notDeepEqual(swipe.camera,large.camera)
  await cancel();await idle()
  await a('size',100)
  await page.keyboard.down('a');assert((await state()).v.x<-.99)
  await page.keyboard.up('a');await idle()
  console.log('PASS three portrait sizes, height changes, left release, large pad and keyboard')
  const before=await state(),[jump,,fire]=before.buttons
  const trigger=pt(fire.x,fire.y,2),jumping=pt(jump.x,jump.y,3)
  await down(trigger);await down(trigger,left)
  const held=await state()
  origin(held,left);assert(held.fire)
  const up=pt(left.x,left.y-85),aim=pt(fire.x+20,fire.y-20,2)
  await move(aim,up)
  await down(aim,up,jumping)
  const s=await state()
  assert(s.v.y>.99);assert(s.fire);assert(s.jump)
  assert.notDeepEqual(s.camera,held.camera);assert.equal(s.zoom,held.zoom)
  // The fire button scales down while pressed. Jump and climb must stay put.
  assert.deepEqual(s.buttons.slice(0,2),before.buttons.slice(0,2))
  await end();await idle()
  assert.deepEqual((await state()).buttons,before.buttons)
  console.log('PASS multiplayer run, drag-fire, jump and stable button positions')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
