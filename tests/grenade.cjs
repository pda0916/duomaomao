// Offline multiplayer regression test. Run with node tests/grenade.cjs from the project directory.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const file=process.argv[2]||path.join(__dirname,'..','index.html')
const map=process.env.MAP||'yangmei'

// Insert test accessors into an in-memory copy. Both clients run the game's own
// start, network dispatch, equipment, shooting, collision and revival code.
function install(){
  function roundTrip(m){
    if(m.type==="start"){m.wireIds=m.players.map(p=>p.id);m.wireAt=m.fightAt}
    const packet=mpEncodePlay(mpEnvelope(m));
    if(m.type==="battleGrenade"&&packet.length!==30)throw Error("Expected 30 bytes")
    if(m.type==="battleThrow"&&packet.length!==19)throw Error("Expected 19 bytes")
    if(m.type==="battleState"&&typeof packet==='string')throw Error("Not encoded "+m.type)
    if(typeof packet==='string')return mpUnpackPlay(JSON.parse(packet)).msg
    const before=mp.myId
    mp.myId='e'
    try{return JSON.parse(JSON.stringify(mpDecodeFrame(packet).msg))}finally{mp.myId=before}
  }
  const outgoing=[]
  let now=Date.now()
  const at=ms=>{now=duel.at+ms}
  const setup=({host,epoch,map})=>{
    Date.now=()=>now
    now=epoch
    Object.assign(mp,{myId:host?'a':'b',hostId:'a',isHost:host,phase:'lobby',
      roomCode:'1234',welcomed:true,transport:'test'})
    mp.players=['a','b','c','d'].map((id,slot)=>({id,slot,wire:2,host:id==='a',name:'Test '+id}))
    mpSetSeekerIds(['a','c'])
    const conn={open:true,send:m=>outgoing.push(roundTrip(m))}
    if(host){
      mp.conns.b=conn
    }else mp.hostConn=conn
    mpShowRoomBox()
    renderMpPlayers()
    if(host){selectMap(map);duelChoice(true);mpHostStart()}
  }

  function position(){
    const points={a:[0,0],b:[0,3],c:[1,0],d:[-.5,0]}
    for(const [id,[x,z]] of Object.entries(points)){
      if(id===mp.myId)playerPos.set(x,0,z)
      else Object.assign(mp.remotes[id],{x,y:0,z,hasState:true})
      const kid=id===mp.myId?player:mp.remotes[id].kid
      kid.group.position.set(x,0,z)
    }
    camera.position.set(0,.19,3.5);camera.lookAt(0,0,0);camera.updateMatrixWorld()
  }
  function tick(time){
    at(time);duelTick(.02);duelHud();duelAim()
  }
  window.testNet={
    setup,tick,position,
    flat:()=>{
      // Isolate a level test lane and keep weapon drops out of the way.
      MESH_COLLIDERS.length=0;SURFACES.length=0
      for(const d of duel.drops)d.until=duel.at+120000
      prefs.autoFire=false;position()
      return [0,.5,1,1.5,1.99,2,2.5].map(grenadeDamage)
    },
    wall:()=>{
      MESH_COLLIDERS.push({minX:-1,maxX:1,minZ:1.3,maxZ:1.4,minY:0,maxY:2})
      const p=grenadePath({x:0,y:0,z:3},Math.PI,3)
      MESH_COLLIDERS.pop()
      return p.land.z
    },
    revive:()=>{
      const hp={...duel.hp};duelDamage(hp,'a','b',20)
      duelSendState(hp,{by:'a',victim:'b',k:1,impact:true})
    },
    uncover:()=>{MESH_COLLIDERS.pop()},
    cover:()=>MESH_COLLIDERS.push({minX:.45,maxX:.5,minZ:-1,maxZ:1,minY:0,maxY:2}),
    effect:()=>{
      const g=duel.bombs[0]
      return {pin:g?.pin.parent===scene,danger:g?.danger,trail:g?.tail.visible,
        landed:g?.landed,flash:g?.cloud?.count,notice:$("grenadeNotice").textContent,
        pooled:duel.bombArt.pool.length}
    },
    status:()=>({hp:duel.hp,kills:duel.kills,score:duel.playerKills.b,
      bombs:duel.bombs.length,land:duel.bombs[0]?.path.land,remaining:grenadeLeft('b'),
      shown:$("grenadeCount").textContent,disabled:grenadeButton.disabled,hidden:grenadeButton.hidden}),
    rejoin:()=>mpRejoinStartMsg('b',null,false,true).throws.b,
    drain:()=>outgoing.splice(0),
    receive:messages=>messages.forEach(m=>mp.isHost?mpHostHandle(m,'b'):mpDispatch(m,'a'))
  }
}
async function run(){
  const raw=fs.readFileSync(file,'utf8')
  const marker='function updateCamera(dt){'
  assert(raw.includes(marker))
  const html=raw.replace(marker,()=>';('+install.toString()+')();\n'+marker)
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking']})
  const errors=[],pages=[]
  try{
    async function client(){
      const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'})
      pages.push(p);p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
      await p.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
      await p.addInitScript(()=>{
        window.WebSocket=class{constructor(){this.readyState=3}close(){}}
        const frames=window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame=fn=>fn.name==='animate'?0:frames(fn)
      })
      await p.goto('https://localhost/')
      assert(await p.evaluate(()=>!!window.testNet),'Test setup failed: '+errors.join(' '))
      return (method,arg)=>p.evaluate(([name,arg])=>window.testNet[name](arg),[method,arg])
    }
    const a=await client(),b=await client()
    const both=(name,arg)=>Promise.all([a(name,arg),b(name,arg)])
    const send=async(src,dest)=>{
      const batch=await src('drain')
      if(batch.length)await dest('receive',batch)
      return batch
    }
    const epoch=Date.now()
    await b('setup',{host:false,map,epoch})
    await a('setup',{host:true,map,epoch})
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start?.battle,'No battle start packet')
    assert.equal(start.fightAt-start.hostNow,3000)
    assert.equal(start.endsAt-start.fightAt,120000)
    await send(b,a)
    const button=pages[1].locator('#btnGrenade')
    const step=async t=>{await both('tick',t);await send(a,b);await b('tick',t)}
    assert.deepEqual((await both('flat'))[0],[10,8,5,3,1,0,0])
    assert((await a('wall'))>=1.4)
    await step(-500)
    assert((await b('status')).disabled)
    await pages[1].keyboard.press('g')
    assert(!(await b('drain')).some(m=>m.type==='battleThrow'))
    let first
    for(let i=0;i<3;i++){
      const t=i*2000+50
      await step(t)
      if(i===1)await pages[1].keyboard.press('g')
      else await button.tap({timeout:3000})
      const batch=await send(b,a)
      const request=batch.find(m=>m.type==='battleThrow')
      assert(request,'throw request missing')
      first||=request
      await a('receive',[request])
      const sent=await send(a,b)
      assert.equal(sent.filter(m=>m.type==='battleGrenade').length,1)
      await b('receive',sent.filter(m=>m.type==='battleGrenade'))
      await step(t+100)
      for(const s of await both('status')){
        assert.equal(s.remaining,2-i);assert.equal(s.bombs,1)
        if(!i)assert(Math.abs(s.land.z)<.01)
      }
      const flight=await both('effect')
      assert(flight.every(f=>f.pin&&f.trail))
      assert(flight[0].danger&&!flight[1].danger)
      await step(t+750)
      assert((await both('effect')).every(f=>f.landed&&f.pin&&!f.trail))
      await step(t+1070)
      const blast=await both('effect')
      assert(blast.every(f=>!f.pin&&f.flash>0&&f.flash<=64))
      if(i===0)assert.deepEqual(blast.map(f=>f.notice),['被手榴彈炸中','手榴彈命中'])
      await step(t+1850)
      assert((await both('effect')).every(f=>f.pooled===1))
      const [s,g]=await both('status')
      console.log('throw',i+1,s.hp,s.kills,g.shown)
      assert.deepEqual(s.hp,g.hp)
      assert.equal(s.hp.a,Math.max(0,20-(i+1)*10))
      assert.equal(s.hp.c,20-(i+1)*5)
      assert.equal(s.hp.b,20);assert.equal(s.hp.d,20)
      assert.equal(s.bombs,0);assert.equal(g.shown,String(2-i))
    }
    assert.equal((await b('status')).disabled,true)
    assert.equal(await a('rejoin'),3)
    await a('receive',[{...first,n:4}])
    assert.equal((await a('status')).bombs,0)
    assert.equal((await a('status')).score,1)
    await a('revive');await send(a,b);await step(6500)
    assert((await b('status')).hidden)
    await step(16000)
    await both('position')
    await a('receive',[first])
    assert.equal((await a('status')).bombs,0)
    assert.equal((await b('status')).shown,'3')
    await both('cover')
    await button.tap({timeout:3000})
    await send(b,a);await send(a,b)
    await step(17500)
    const [h,g]=await both('status')
    assert.equal(h.hp.a,10);assert.equal(h.hp.c,5)
    assert.equal(g.shown,'2');assert.deepEqual(g.hp,h.hp)
    await both('uncover')
    await button.tap({timeout:3000})
    await send(b,a);await send(a,b);await step(19000)
    for(const state of await both('status')){
      assert.deepEqual(state.kills,[1,3])
      assert.equal(state.hp.a,0);assert.equal(state.hp.c,0)
      assert.equal(state.score,3)
    }
    assert.deepEqual(errors,[])
    console.log('PASS prep, touch, desktop, falloff, friendly fire, cover, duplicates, capacity, respawn, warning, blast, hit feedback and reuse')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
