// Offline multiplayer regression test. Run with node tests/grenade.cjs from the project directory.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const file=process.argv[2]||path.join(__dirname,'..','index.html')
const map=process.env.MAP||'yangmei'

// Insert test accessors into an in-memory copy. Both clients run the game's own
// start, network dispatch, equipment, shooting, collision and revival code.
function install(extra){
  function roundTrip(m){
    if(m.type==="start"){m.wireIds=m.players.map(p=>p.id);m.wireAt=m.fightAt||m.hostNow}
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
  const setup=({host,epoch,map,hide=false})=>{
    Date.now=()=>now
    now=epoch
    Object.assign(mp,{myId:host?'a':'b',hostId:'a',isHost:host,phase:'lobby',
      roomCode:'1234',welcomed:true,transport:'test'})
    mp.players=['a','b','c','d'].map((id,slot)=>({id,slot,wire:2,host:id==='a',name:'Test '+id}))
    $('mpName').value='Test '+mp.myId
    mpSetSeekerIds(hide?['b']:['a','c'])
    const conn={open:true,send:m=>outgoing.push(roundTrip(m))}
    if(host){
      mp.conns.b=conn
    }else mp.hostConn=conn
    mpShowRoomBox()
    renderMpPlayers()
    if(host){selectMap(map);duelChoice(!hide);mpHostStart()}
  }

  function position(offset=1,ax=0){
    const points={a:[ax,0],b:[0,3],c:[offset,0],d:[-.5,0]}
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
    setup,tick,position,flank:()=>position(1,-1),
    flat:()=>{
      // Isolate a level test lane and keep weapon drops out of the way.
      MESH_COLLIDERS.length=0;SURFACES.length=0
      for(const d of duel.drops)d.until=duel.at+180000
      for(const d of duel.supplies)d.until=duel.at+180000
      prefs.autoFire=false;position(1.6)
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
    names:()=>['a','b'].map(id=>duel.headBars.get(id)?.label.textContent),
    shield:time=>{
      if(time!=null)at(time)
      duelHud();duelHeadHealth()
      return {ms:duelShieldMs(mp.myId),phase:$("battlePhase").textContent,
        protected:duel.headBars.get('a')?.el.classList.contains('shielded')}
    },
    testHits:()=>{
      // Both teams respawned. A direct water hit and a point-blank blast must be harmless.
      const rev=duel.rev
      duelPublish('a','b',1);duelPublish('b','a',1)
      grenadeImpact({by:'b',ghost:false,path:{land:new THREE.Vector3(0,.055,0)}})
      return {updates:duel.rev-rev,spawn:mpRejoinStartMsg('b',null,false,true).revive.b-duel.at}
    },
    uncover:()=>{MESH_COLLIDERS.pop()},
    cover:()=>MESH_COLLIDERS.push({minX:.45,maxX:.5,minZ:-1,maxZ:1,minY:0,maxY:2}),
    effect:()=>{
      const g=duel.bombs[0]
      return {pin:g?.pin.parent===scene,danger:g?.danger,trail:g?.tail.visible,
        travel:g&&g.path.fly+g.path.drop,tenth:g?.tenth,beat:g?.beat,
        landed:g?.landed,flash:g?.cloud?.count,notice:$("grenadeNotice").textContent,
        pooled:duel.bombArt.pool.length}
    },
    dodge:()=>{
      const self={x:0,y:0,z:0,face:0},ai={path:[],stuck:0}
      const move=grenadeDodge('a',self,ai)
      const team=grenadeDodge('d',self,{path:[]})
      const friend=grenadeDodge('b',self,{path:[]})
      const away=grenadeDodge('c',{x:1,y:0,z:0},{path:[]})
      return {move:!!move,team:!!team,friend:!!friend,away:away?.x}
    },
    escape:()=>{
      // The bot must dodge even if the thrower is eliminated during flight.
      at(30000);position();colliders.length=0
      hostGrenade('b',{face:Math.PI,range:3,n:duel.throws.b+1,at:duel.at})
      const g=duel.bombs[0],v=mp.botStates.c={x:.2,y:0,z:0,face:0}
      Object.assign(duel.hp,{a:20,b:0,c:20,d:0})
      delete duel.ai.c
      const land=30000+Math.ceil(g.path.fly+g.path.drop)
      for(let ms=0;ms<1500;ms+=20){at(land+ms);advanceGrenades();duelBot('c',.02)}
      at(land+1499);advanceGrenades()
      playerPos.x=-3
      at(land+1500);advanceGrenades()
      return {distance:Math.hypot(v.x,v.z),hp:duel.hp.c,self:duel.hp.a,exploded:!!g.cloud}
    },
    status:()=>({hp:duel.hp,kills:duel.kills,score:duel.playerKills.b,
      bombs:duel.bombs.length,land:duel.bombs[0]?.path.land,remaining:grenadeLeft('b'),
      shown:$("grenadeCount").textContent,disabled:grenadeButton.disabled,hidden:grenadeButton.hidden}),
    rejoin:()=>mpRejoinStartMsg('b',null,false,true).throws.b,
    drain:()=>outgoing.splice(0),
    receive:messages=>messages.forEach(m=>mp.isHost?mpHostHandle(m,'b'):mpDispatch(m,'a'))
  }
  if(extra)Object.assign(window.testNet,extra({at,advance:ms=>{now+=ms;tickTasks(ms/1000)}}))
}
async function run(extra,scenario){
  const raw=require('./partial-lobby.cjs')(file)
  const marker='function updateCamera(dt){'
  assert(raw.includes(marker))
  const html=raw.replace(marker,()=>';('+install.toString()+')('+(extra?.toString()||'')+');\n'+marker)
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
    if(scenario){
      await scenario({a,b,both,send,epoch,map,pages})
      assert.deepEqual(errors,[])
      return
    }
    await b('setup',{host:false,map,epoch})
    await a('setup',{host:true,map,epoch})
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start?.battle,'No battle start packet')
    assert.equal(start.fightAt-start.hostNow,3000)
    assert.equal(start.endsAt-start.fightAt,180000)
    await send(b,a)
    const button=pages[1].locator('#btnGrenade')
    const step=async t=>{await both('tick',t);await send(a,b);await b('tick',t)}
    assert.deepEqual((await both('flat'))[0],[20,16,10,6,2,0,0])
    assert((await a('wall'))>=1.4)
    await step(-500)
    for(const page of pages){
      assert(await page.locator('#aimGuide').isVisible())
      assert(await page.locator('#readyCount').isVisible())
      assert.equal(await page.locator('#readySeconds').innerText(),'1')
    }
    for(const s of await both('shield'))assert.equal(s.ms,0)
    assert((await b('status')).disabled)
    await pages[1].keyboard.press('g')
    assert(!(await b('drain')).some(m=>m.type==='battleThrow'))
    let first
    for(let i=0;i<3;i++){
      const t=i*3100+50
      await step(t)
      if(i===0)for(const page of pages){
        assert(await page.locator('#aimGuide').isHidden())
        assert(await page.locator('#readyCount').isHidden())
      }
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
      assert(flight.every(f=>f.tenth===undefined))
      const land=t+Math.ceil(flight[0].travel)
      const before=await a('status')
      await step(land+1)
      const justLanded=await both('effect')
      assert(justLanded.every(f=>f.landed&&f.pin&&!f.trail&&f.tenth===15&&f.beat===0),JSON.stringify(justLanded))
      assert(!(await a('dodge')).move)
      await step(land+501)
      assert((await both('effect')).every(f=>f.tenth===10&&f.beat===1))
      const dodge=await a('dodge')
      assert(dodge.move&&!dodge.team&&!dodge.friend&&dodge.away>.99)
      await step(land+1499)
      assert((await both('effect')).every(f=>f.tenth===1&&f.beat===4&&!f.flash))
      for(const s of await both('status'))assert.deepEqual(s.hp,before.hp)
      await step(land+1500)
      const blast=await both('effect')
      assert(blast.every(f=>!f.pin&&f.flash>0&&f.flash<=64))
      if(i===0)assert.deepEqual(blast.map(f=>f.notice),['被手榴彈炸中','手榴彈命中'])
      assert(!(await a('dodge')).move)
      await step(land+2350)
      assert((await both('effect')).every(f=>f.pooled===1))
      const [s,g]=await both('status')
      console.log('throw',i+1,s.hp,s.kills,g.shown)
      assert.deepEqual(s.hp,g.hp)
      assert.equal(s.hp.a,0)
      assert.equal(s.hp.c,20-(i+1)*4)
      assert.equal(s.hp.b,20);assert.equal(s.hp.d,20)
      assert.equal(s.bombs,0);assert.equal(g.shown,String(2-i))
    }
    assert.equal((await b('status')).disabled,true)
    assert.equal(await a('rejoin'),3)
    await a('receive',[{...first,n:4}])
    assert.equal((await a('status')).bombs,0)
    assert.equal((await a('status')).score,1)
    await a('revive');await send(a,b);await step(9400)
    assert((await b('status')).hidden)
    await step(20000)
    for(const page of pages){
      assert(await page.locator('#aimGuide').isHidden())
      assert(await page.locator('#readyCount').isHidden())
    }
    await both('position')
    for(const s of await both('shield'))assert.deepEqual(s,{ms:3000,phase:'無敵 3 秒',protected:true})
    assert.deepEqual(await both('names'),[['','Test b'],['Test a','']])
    await a('receive',[first])
    assert.equal((await a('status')).bombs,0)
    assert.equal((await b('status')).shown,'3')
    await both('flank')
    await both('cover')
    await button.tap({timeout:3000})
    await send(b,a);await send(a,b)
    for(const s of await both('shield',21000))assert.equal(s.phase,'無敵 2 秒')
    for(const s of await both('shield',22999))assert.deepEqual(s,{ms:1,phase:'無敵 1 秒',protected:true})
    assert.deepEqual(await a('testHits'),{updates:0,spawn:20000})
    await step(23000)
    for(const s of await both('shield'))assert.deepEqual(s,{ms:0,phase:'對戰',protected:false})
    const [h,g]=await both('status')
    assert.equal(h.hp.a,10);assert.equal(h.hp.c,8)
    assert.equal(g.shown,'2');assert.deepEqual(g.hp,h.hp)
    await both('uncover')
    await button.tap({timeout:3000})
    await send(b,a);await send(a,b);await step(26000)
    for(const state of await both('status')){
      assert.deepEqual(state.kills,[1,3])
      assert.equal(state.hp.a,0);assert.equal(state.hp.c,0)
      assert.equal(state.score,3)
    }
    const escape=await a('escape')
    assert(escape.exploded&&escape.distance>=2&&escape.hp===20&&escape.self===20,JSON.stringify(escape))
    console.log('Bot and player escaped before the blast',escape)
    assert.deepEqual(errors,[])
    console.log('PASS prep, touch, desktop, falloff, friendly fire, cover, duplicates, capacity, respawn, 3000ms shield, countdown, 1500ms fuse, dodge, blast, hit feedback and reuse')
  }finally{await browser.close()}
}
module.exports=run
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})
