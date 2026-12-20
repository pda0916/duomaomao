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
    state:()=>({
      id:joyId,v:inputVector(),base:rect('joy'),buttons:['btnJump','btnClimb','btnAction'].map(rect),
      camera:[camYaw,eyeTilt],zoom:G.hideDistTarget,look:Object.keys(lookPointers).length,
      prop:!!(dragProp||propHold),shot:hideShots.next,fire:!!waterHeld(),jump:!G.grounded,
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
  function origin(s,p){
    assert.notEqual(s.id,null,'no joystick')
    close(s.base.x,p.x);close(s.base.y,p.y);assert.equal(s.v.mag,0)
  }
  async function idle(){
    const s=await state()
    assert.equal(s.id,null);assert.equal(s.v.mag,0);assert.equal(s.look,0);assert(!s.fire)
  }
  await a('solo')
  const left=pt(142,550),right=pt(274,412,2)
  for(const size of [70,100,135]){
    await a('size',size)
    const before=await state()
    for(const p of [left,pt(18,777),pt(before.base.x+8,before.base.y)]){
      await down(p)
      const s=await state()
      origin(s,p);assert.equal(s.look,0);assert(!s.prop);assert.deepEqual(s.buttons,before.buttons)
      await move(pt(p.x,p.y-2));assert.equal((await state()).v.mag,0)
      await move(pt(p.x,p.y-s.base.w*.2))
      const half=await state()
      assert(half.v.y>0&&half.v.mag<1)
      await move(pt(310,p.y))
      const full=await state()
      assert(full.v.x>.99);assert.deepEqual(full.camera,before.camera)
      await end();await idle();assert.deepEqual((await state()).base,before.base)
    }
    await down(left);await end()
    assert.equal((await state()).shot,before.shot,'left touch must not fire')
  }
  console.log('PASS floating origin, edges, old joystick area, scaling, dead zone, speed and no stray shot')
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
