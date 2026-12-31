// Run node tests/central.cjs. Local WebSocket broker, disposable identity, real RTC.
// Use --eight for a full room, --relay to disable WebRTC. GPU drawing is disabled.
// Use --maps for dedicated arenas, immediate start, rejoin and weapon version checks.
// Add --shield to --eight to check respawn protection with live water shots.
const {boot,read,args}=require('../server/run.cjs')
const assert=require('node:assert/strict'),{chromium}=require('playwright-core')
const {once}=require('node:events')
const {testKey,namespace,relay:localRelay}=require('./room-rematch.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const {kty,x,y,crv}=testKey
const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';').replace('duomaomao/pda0916/pc1/',namespace)
const relay=process.argv.includes('--relay'),eight=process.argv.includes('--eight')
function install(){
  const moves=[],states=[],sample=mpMotionSample,receive=duelReceive
  let releaseEdits,compact=false,heldMotion
  mpMotionSample=(r,m,...extra)=>{
    const ok=sample(r,m,...extra)
    if(ok&&m.run&&m.tick&&m.from!==mp.myId)moves.push(Date.now()-m.tick)
    return ok
  }
  duelReceive=m=>{states.push(m.rev);return receive(m)}
  window.api={
    view:()=>({status:$("mpStatus").textContent,health:$("pcHealth").textContent,mode:mp.battle,players:mp.players.map(p=>[p.name,p.role,p.host]),phase:mp.phase,room:mp.roomCode,connected:mp.welcomed,active:!!pcSession?.link,ready:pcSession?.link?.direct(),server:mp.hostId,manager:pcManager(),ping:mp.relaySample?.ms,rooms:Object.keys(mpRooms),map:mp.mapName,err:mp.isHost,duel:!!duel,kills:duel?.kills,hp:duel?.hp,rev:duel?.rev,id:mp.myId,used:duel?.throws,received:moves.length,count:states.length}),
    create:([name,game])=>{
      localStorage.setItem("homeRun.hero."+name,"0")
      $('gameShelf').querySelector('button[data-game="'+game+'"]').click()
      if(name==='P0')myAvatar=document.createElement('canvas').toDataURL('image/jpeg')
      $("mpName").value=name;$("mpCreate").click()
    },
    quickEdits:()=>{
      // Keep the server unaware of the taps until all local UI checks are done.
      const c=pcSession.link,send=c.send.bind(c),deliver=c.deliver,queue=[]
      c.send=(d,...args)=>{
        if(typeof d==='string'&&JSON.parse(d).msg?.op==='edit')queue.push(d)
        else send(d,...args)
      }
      c.deliver=d=>{
        if(typeof d==='string'&&JSON.parse(d).msg?.keepPhotos)compact=true
        deliver(d)
      }
      releaseEdits=()=>{
        c.send=send
        // Newest first, duplicated, then the stale requests.
        send(queue.at(-1))
        for(const d of queue)send(d)
        return queue.length
      }
      const slot=n=>document.querySelector('.mpPlayer[style*="order: '+n+';"]')
      const times=[]
      function tap(el,check){
        const t=performance.now()
        el.click()
        times.push(+(performance.now()-t).toFixed(2))
        if(!check())throw Error('No synchronous feedback at tap '+times.length)
      }
      tap(slot(7),()=>slot(7).querySelector('.mpBotAvatar'))
      tap(slot(7).querySelector('.mpBotAvatar'),()=>slot(7).classList.contains('mpEmpty'))
      tap(slot(8),()=>slot(8).querySelector('.mpBotAvatar'))
      tap(slot(4),()=>slot(4).querySelector('.mpBotAvatar'))
      tap(slot(8).querySelector('.mpSetSeeker'),()=>slot(8).querySelector('.seeker'))
      tap(slot(4).querySelector('.mpBotAvatar'),()=>slot(4).classList.contains('mpEmpty'))
      return times
    },
    flush:()=>releaseEdits(),
    lobbyView:()=>({bots:Array.from(document.querySelectorAll('#mpPlayers .mpBotTag'),el=>+el.parentElement.style.order),
      photos:document.querySelectorAll('#mpPlayers img.mpAva').length,pending:pcSession.edits?.length,compact}),
    clearBot:()=>document.querySelector('#mpPlayers .mpBotAvatar').click(),
    join:([name,code])=>{localStorage.setItem("homeRun.hero."+name,"0");$("mpName").value=name;mpJoinRoom(code,false)},
    start:()=>$("mpStart").click(),map:()=>selectMap("yangmei"),
    add:n=>mpAddBot(n),seeker:i=>mpSetSeeker(mp.players[i].id),
    fake:()=>mpSend({type:'pcCommand',op:'mode',value:false}),
    leave:()=>mpLeaveRoom(""),fire:()=>{
      const canThrow=grenadeAvailable()
      duelPress();tossGrenade()
      return {canThrow,pending:!!duel.pendingBomb}
    },
    lane:()=>{
      for(let x=-3;x<=3;x+=.25)for(let z=-3;z<=3;z+=.25){
        if(MESH_COLLIDERS.some(c=>c.minY<.46&&c.maxY>.03&&x>c.minX-.5&&x<c.maxX+.5&&z>c.minZ-1.7&&z<c.maxZ+1.7))continue
        if([...duel.drops,...duel.supplies].every(d=>Math.abs(d.x-x)>.8||Math.abs(d.z-z)>2))return {x,z}
      }
    },
    place:({x,z})=>{playerPos.set(x,0,z);sendPlayerMotion()},
    takeShield:()=>{
      const d=duel.supplies[0]
      playerPos.set(d.x,d.y,d.z);sendPlayerMotion()
      return mp.myId
    },
    shieldExpiry:id=>duel.buffs[id]?.[0],
    pickup:async()=>{
      const d=duel.drops.find(d=>!d.until&&d.k!==duel.gear[mp.myId])
      playerPos.set(d.x,d.y,d.z)
      const start=performance.now()
      duelGearTick()
      const shown=playerHand.weaponId,preview=performance.now()-start
      while(duel.gear[mp.myId]!==d.k&&performance.now()-start<5000)
        await new Promise(r=>setTimeout(r,5))
      return {want:d.k,shown,gear:duel.gear[mp.myId],preview,confirmed:performance.now()-start}
    },
    gun:id=>duel.gear[id],
    directed:()=>mpSend({type:"battleSwing",at:duel.at,seq:++duel.seq,face:0,pitch:0}),
    shield:id=>({ms:duelShieldMs(id),spawn:duel.revive[id],hp:duel.hp[id]}),
    move:()=>{const p=playerPos.clone();G.moving=true;window.motion=setInterval(()=>{playerPos.x=p.x+.1*Math.sin(Date.now()*.006);sendPlayerMotion()},70)},
    stop:()=>clearInterval(window.motion),
    remote:id=>{
      const r=mp.remotes[id]
      return {tick:r?.motion?.tick,position:r?.kid.group.position.toArray()}
    },
    delayMove:id=>{
      // Hold only one genuine movement packet, after RTC or relay decoding.
      // Don't interfere with scores, room management, or heartbeats.
      const link=pcSession.link,deliver=link.deliver
      link.deliver=data=>{
        const m=data instanceof Uint8Array&&mpDecodeFrame(data)?.msg
        if((m?.type==='state'&&m.from===id)||(m?.type==='battleMoves'&&m.rows.some(row=>row[0]===id))){
          link.deliver=deliver
          heldMotion={data,id,tick:mp.remotes[id].motion.tick,gaps:mpNetworkStats().gaps}
        }else deliver(data)
      }
    },
    missing:()=>!!heldMotion&&mpNetworkStats().gaps>heldMotion.gaps&&
      mp.remotes[heldMotion.id].motion.tick>heldMotion.tick,
    releaseMove:()=>{
      const {data,id,gaps}=heldMotion,r=mp.remotes[id]
      const raw=()=>[r.motion.tick,r.x,r.y,r.z]
      const before=raw(),pending=mpNetworkStats().gaps
      pcSession.link.deliver(data)
      return {before,after:raw(),gaps,pending,repaired:mpNetworkStats().gaps}
    },
    breakRTC:()=>{
      // Model loss of the RTC transport, leaving relay and the seat intact.
      window.savedRTC=window.RTCPeerConnection
      window.RTCPeerConnection=undefined
      pcSession.link.resetRTC()
    },
    restoreRTC:()=>{window.RTCPeerConnection=window.savedRTC}
  }
}
function localRTC(disable){
  if(disable)window.RTCPeerConnection=undefined
  else window.RTCPeerConnection=class extends RTCPeerConnection{
    constructor(options){super({...options,iceServers:[]})}
  }
}
async function run(){
  const errors=[],server=localRelay(errors)
  let host,client
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    host=await boot({testKey,namespace,brokers:[broker],errors})
    await host.page.evaluate(localRTC,relay)
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await host.page.waitForFunction(()=>pcStatus().brokers===1)
    client=await chromium.launch({channel:'msedge',args})
    await exercise(host,client,broker)
  }finally{
    if(client)await client.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
async function exercise(host,client,broker){
  const list=[],errors=host.errors
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('function updateCamera(dt){',()=>';('+install.toString()+')();\nfunction updateCamera(dt){')
    .replace('function mpChatPublishPresence(via){','function mpChatPublishPresence(via){return;')
    .replace('function mpChatRequestHistory(idx){','function mpChatRequestHistory(idx){return;')
    .replaceAll('duomaomao/pda0916/',namespace)
    .replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
  assert(html.includes(broker)&&lib.includes(namespace)&&lib.includes(x))
  const status=()=>host.page.evaluate(()=>pcStatus())
  const call=(i,op,value)=>list[i].evaluate(([op,v])=>api[op](v),[op,value])
  const view=i=>call(i,'view')
  const check=async(i,fn,reason,limit=17000)=>{
    const end=Date.now()+limit
    let v
    do{v=await view(i);if(fn(v))return v;await wait(150)}while(Date.now()<end)
    throw Error(reason+' '+JSON.stringify(v))
  }
  async function diagnostics(path){
    const guest=list[1],hud=guest.locator('#netDebugHud')
    assert(await hud.isHidden())
    await guest.tap('#configBtn')
    await guest.tap('#netDebug')
    await guest.tap('#resumeGame')
    const info=await hud.innerText()
    console.log('Guest network HUD',info)
    assert(info.includes(path))
    assert.match(info,/RTT \d+ ms.*抖動 \d+ ms.*間隔 \d+ ms.*缺口 \d+/)
    await guest.tap('#configBtn')
    await guest.tap('#netDebug')
    await guest.tap('#resumeGame')
    assert(await hud.isHidden())
  }
  async function advancing(from,to){
    const id=(await view(from)).id
    const initial=(await call(to,'remote',id)).tick||0
    await list[to].waitForFunction(([id,t])=>api.remote(id).tick>t,[id,initial],{timeout:6000})
    assert((await call(to,'remote',id)).position.every(Number.isFinite))
  }
  async function add(i){
    const p=list[i]=await client.newPage({viewport:{width:390,height:790},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    p.on('pageerror',e=>{if(errors.length<12){errors.push(e.message);console.error('client',i,String(e.stack).slice(0,370))}})
    await p.route('**/*',r=>{
      if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:html})
      if(r.request().url().includes('arena.js'))return r.fulfill({contentType:'text/javascript',body:lib})
      return r.abort()
    })
    await p.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await p.addInitScript(localRTC,relay)
    await p.addInitScript(broker=>{
      window.WebSocket=class extends WebSocket{
        constructor(url,...args){
          if(url!==broker)throw Error('Only the local test broker is allowed')
          super(url,...args)
        }
      }
      window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    },broker)
    await p.goto('https://localhost/',{timeout:45000})
    await p.tap('nav [data-page="0"]')
  }
  try{
    await Promise.all([add(0),add(1),add(2)])
    console.log('Service',await status())
    await call(0,'create',['P0','battle'])
    const a=await check(0,v=>v.connected&&v.manager&&v.mode,'create battle')
    console.log('Lobby',a.room,a.server,a.players.length,a.err)
    // A room created through the new game shelf stays in that game, even
    // if its captain sends an old client's change-mode command.
    await list[0].locator('#gameShelf button[data-game=hide]').tap()
    assert(await list[0].evaluate(()=>homeBattle()&&$('roomGameTitle').textContent==='水槍對戰'))
    await call(0,'fake')
    if(process.argv.includes('--paint')){
      await require('./battle-paint-online.cjs')({list,call,check,room:a.room,relay,errors})
      return
    }
    if(process.argv.includes('--maps')){
      await call(1,'join',['P1',a.room])
      await check(1,v=>v.connected&&v.mode,'second player')
      assert(await list[1].evaluate(()=>homeBattle()),'Direct join did not adopt the host game')
      await check(0,v=>v.players.length===2,'roster')
      const pick=(id,start=false)=>list[0].evaluate(([id,start])=>{
        $('mpRoomMap').click()
        const choice=$('mpRoomMapPicker').querySelector('button[data-map="'+id+'"]')
        if(!choice)throw Error('Missing '+id)
        choice.click()
        if(start)$('mpStart').click()
      },[id,start])
      for(const [id,name] of [['harbor','鋼鐵倉庫'],['market','鐘樓小鎮'],['canyon','黃沙古城'],['park','雨林遺跡'],['bunker','血戰迴廊']]){
        await pick(id)
        for(const i of [0,1])await check(i,v=>v.mode&&v.map===name,name)
        await pick('home')
        for(const i of [0,1])await check(i,v=>v.mode&&v.map==='我家','restore home')
        console.log('PASS both clients confirmed',name,'and restored home')
      }
      // Map and Start are sent within a single browser task.
      await pick('market',true)
      for(const i of [0,1]){
        await check(i,v=>v.duel&&v.map==='鐘樓小鎮','immediate battle start')
        assert.deepEqual(await list[i].evaluate(()=>[currentBase,duel.drops.length,duel.supplies.length,pcSession.weaponKit]),['market',19,6,true])
      }
      await list[1].reload({timeout:45000})
      await call(1,'join',['P1',a.room])
      await check(1,v=>v.duel&&v.map==='鐘樓小鎮','battle rejoin')
      assert.deepEqual(await list[1].evaluate(()=>[currentBase,duel.drops.length]),['market',19])
      // A cached phone cannot deserialize new models during a round. Before
      // the next round, mixed rooms can still play the original loadout.
      await list[2].evaluate(()=>{
        const encode=JSON.stringify
        JSON.stringify=(value,...args)=>{
          if(value?.join&&value.weaponKit===1){value={...value};delete value.weaponKit}
          return encode(value,...args)
        }
      })
      await call(2,'join',['P2',a.room])
      await check(2,v=>!v.active&&v.status.includes('新水槍'),'old client rejected mid-round')
      await call(2,'create',['P2','battle'])
      const mixed=await check(2,v=>v.connected&&v.manager&&v.mode,'old client creates room')
      await call(1,'leave')
      await list[1].reload({timeout:45000})
      await call(1,'join',['P1',mixed.room])
      await check(1,v=>v.connected&&v.room===mixed.room,'new client joins old client')
      await check(2,v=>v.players.length===2,'mixed room ready')
      await call(2,'start')
      for(const i of [1,2]){
        await check(i,v=>v.duel,'mixed battle start')
        assert.deepEqual(await list[i].evaluate(()=>[pcSession.weaponKit,duel.drops.map(d=>d.k)]),[false,[2,3,4,4,3,2,5,7,6]])
      }
      assert.deepEqual(errors,[])
      console.log('PASS fixed game, rapid map/start, 19 drops, guest rejoin, legacy warning and mixed-room fallback')
      return
    }
    assert.equal(a.server,'~pc');assert.equal(a.err,false)
    await check(1,v=>v.rooms.includes(a.room),'list')
    const card=list[1].locator('.mpRoomCard').filter({hasText:a.room})
    assert.equal(await card.count(),0,'A battle room appeared in hide-and-seek')
    await list[1].locator('#gameShelf button[data-game=battle]').tap()
    await card.waitFor({state:'visible'})
    if(process.argv.includes('--bot-seats')){
      await check(0,v=>v.mode,'battle')
      for(let i=1;i<=7;i++)await call(0,'add',i)
      await check(0,v=>v.players.length===8,'fill')
      await call(0,'seeker',7)
      await check(0,v=>v.players[7][1]==='seeker','assign')
      await list[1].waitForFunction(c=>[...document.querySelectorAll('.mpRoomCard')].some(b=>b.textContent.includes(c)&&b.textContent.includes('電腦讓位')),a.room,{timeout:20000})
      await call(1,'join',['P1',a.room])
      await check(1,v=>v.connected,'replace')
      for(const i of [0,1]){
        const v=await check(i,v=>v.players.some(p=>p[0]==='P1'),'sync')
        assert.equal(v.players.length,8)
        assert.deepEqual(v.players[7].slice(0,2),['P1','seeker'])
        assert.equal(v.manager,i===0)
      }
      await call(2,'join',['P2',a.room])
      await check(2,v=>v.connected,'second replacement')
      for(const i of [0,1,2]){
        const v=await check(i,v=>v.players.some(p=>p[0]==='P2'),'second sync')
        assert.equal(v.players.length,8)
        assert.deepEqual(v.players[6].slice(0,2),['P2','hider'])
        assert.equal(v.players[7][0],'P1')
      }
      await call(0,'start')
      for(const i of [0,1,2])await check(i,v=>v.duel,'start')
      assert.deepEqual(errors,[])
      console.log('PASS full lobby: 2 replacements, both teams, manager, listing and battle start')
      return
    }
    await list[0].evaluate(()=>{document.getElementById('mpChatInput').value='isolated test';document.getElementById('mpChatSend').click()})
    await list[1].waitForFunction(()=>document.body.textContent.includes('isolated test')&&document.querySelector('.mpChatMsg')?.textContent.includes('isolated test'),null,{timeout:10000})
    await call(1,'join',['P1',a.room]);await check(1,v=>v.connected,'join')
    await call(1,'fake');await wait(950);assert.equal((await view(0)).mode,true)
    await check(0,v=>v.players.length===2,'roster')
    const times=await call(0,'quickEdits')
    await wait(500)
    assert.deepEqual((await call(0,'lobbyView')).bots,[8])
    assert.equal((await view(1)).players.length,2)
    assert.equal(await call(0,'flush'),6)
    for(const i of [0,1]){
      await check(i,v=>v.players.length===3&&v.mode&&v.players[2][1]==='seeker','fast lobby edits')
      const ui=await call(i,'lobbyView')
      assert.deepEqual(ui.bots,[8]);assert.equal(ui.photos,1);assert.equal(ui.pending,0)
    }
    console.log('Lobby taps to DOM (ms), held 500ms, reversed and duplicated',times,await call(0,'lobbyView'))
    await call(0,'clearBot')
    await check(1,v=>v.players.length===2,'remove')
    await call(0,'map')
    await check(1,v=>v.mode&&v.map.includes("楊梅"),'battle & map')
    await call(2,'create',['P2','hide'])
    const other=await check(2,v=>v.connected&&v.manager&&!v.mode,'room 2')
    assert.notEqual(other.room,a.room)
    await list[2].evaluate(()=>{api.add(1);document.getElementById('mpStart').click()})
    await check(2,v=>v.phase==='hidePhase','hide')
    console.log('2 rooms, hide running',await status())
    if(eight){
      for(let i=3;i<9;i+=2)await Promise.all([add(i),add(i+1)])
      for(let i=3;i<9;i++)await call(i,'join',['P'+i,a.room])
      await check(0,v=>v.players.length===8,'full room')
      for(const i of [2,3,4])await call(0,'seeker',i)
      await check(0,v=>v.players.filter(p=>p[1]==='seeker').length===4,'4v4')
    }else{
      await call(0,'add',2)
      await check(1,v=>v.players.length===3,'bot duel')
    }
    const indices=list.map((_,i)=>i).filter(i=>i!==2)
    await call(0,'start')
    await Promise.all(indices.map(i=>check(i,v=>v.duel&&v.phase==='seekPhase','duel '+i)))
    if(!relay)await Promise.all(indices.map(i=>check(i,v=>v.ready,'WebRTC direct '+i,34000)))
    await wait(3400)
    if(eight){
      const picked=await call(1,'pickup')
      console.log('Pickup on guest (ms)',picked)
      assert.equal(picked.shown,picked.want)
      assert.equal(picked.gear,picked.want)
      const guest=(await view(1)).id
      await Promise.all(indices.map(i=>list[i].waitForFunction(([id,k])=>api.gun(id)===k,[guest,picked.want],{timeout:5000})))
      const lane=await call(0,'lane')
      await call(0,'place',{x:lane.x,z:lane.z-1})
      await call(1,'place',{x:lane.x,z:lane.z+1})
      await wait(500);await call(0,'directed')
      const target=(await view(1)).id
      await Promise.all(indices.map(i=>check(i,v=>v.hp[target]===19,'water shot '+i,5000)))
      console.log('Hit confirmed on all 8 clients')
      const protectedId=await call(8,'takeShield')
      await Promise.all(indices.map(i=>list[i].waitForFunction(id=>api.shieldExpiry(id)>Date.now(),protectedId,{timeout:5500})))
      const ends=await Promise.all(indices.map(i=>call(i,'shieldExpiry',protectedId)))
      assert.equal(new Set(ends).size,1)
      console.log('All 8 clients received the same shield expiry')
      if(process.argv.includes('--shield')){
        for(let j=0;j<25&&(await view(0)).hp[target];j++){
          await wait(560);await call(0,'directed')
        }
        await check(1,v=>v.hp[target]===0,'knockout',3000)
        await check(1,v=>v.hp[target]===20,'respawn',13000)
        await call(1,'place',{x:lane.x,z:lane.z+1})
        await wait(350)
        const shields=await Promise.all(indices.map(i=>call(i,'shield',target)))
        assert(shields.every(s=>s.spawn===shields[0].spawn&&s.ms>0&&s.ms<=3000&&s.hp===20))
        for(let j=0;j<3;j++){
          await call(0,'directed');await wait(560)
          const s=await call(1,'shield',target)
          assert(s.ms>0&&s.hp===20&&s.spawn===shields[0].spawn)
        }
        await wait(Math.max(0,shields[0].spawn+3100-Date.now()))
        await call(0,'directed')
        await Promise.all(indices.map(i=>check(i,v=>v.hp[target]===19,'vulnerable again '+i,5000)))
        console.log('All 8 clients saw one shield window, 3 protected shots, then 19 HP')
      }
    }
    for(const i of indices){
      await call(i,'move')
      const shot=await call(i,'fire')
      assert(shot.canThrow&&shot.pending,'throw input '+i+' '+JSON.stringify(shot))
    }
    await wait(3900)
    const views=await Promise.all(indices.map(async i=>{await call(i,'stop');return view(i)}))
    console.log('Active',await status(),views.map(v=>[v.ready,v.ping,v.received,v.rev]))
    for(const v of views){
      assert(v.received>2,'missing movement')
      assert(v.used[v.id]>=1,'grenades '+JSON.stringify(v))
      assert.equal(v.players.length,eight?8:3)
      assert.equal(v.err,false)
      assert.deepEqual(v.kills,views[0].kills)
    }
    await Promise.all([call(0,'move'),call(1,'move')])
    await diagnostics(relay?'中繼':'直連')
    await call(1,'delayMove',views[0].id)
    await list[1].waitForFunction(()=>api.missing(),null,{timeout:5000})
    const late=await call(1,'releaseMove')
    assert.deepEqual(late.after,late.before,'late movement rewound the latest remote')
    assert.equal(late.repaired,late.pending-1,'late movement should fill one gap')
    console.log('PASS movement sequence gap, delayed delivery, no rewind',late.gaps,late.pending,late.repaired)
    if(!relay){
      await call(1,'breakRTC')
      await check(1,v=>!v.ready&&v.connected&&v.id===views[1].id,'guest fallback')
      await Promise.all([advancing(0,1),advancing(1,0)])
      await diagnostics('中繼')
      await call(1,'restoreRTC')
      await check(1,v=>v.ready&&v.id===views[1].id,'guest return to direct',35000)
      await Promise.all([advancing(0,1),advancing(1,0)])
      await diagnostics('直連')
      console.log('PASS guest RTC loss, relay fallback and automatic RTC renegotiation on the same seat')
    }
    await call(1,'stop')
    await list[1].reload({timeout:40000})
    await call(1,'join',['P1',a.room])
    await check(1,v=>v.duel&&v.id===views[1].id,'reconnect')
    await call(1,'move')
    await Promise.all([advancing(0,1),advancing(1,0)])
    await Promise.all([call(0,'stop'),call(1,'stop')])
    console.log('PASS bidirectional motion after full page reconnect')
    await call(0,'leave')
    await check(1,v=>v.manager&&v.duel&&v.players.length===views.length+(eight?-1:0),'transfer')
    const b=await view(2)
    assert.equal(b.room,other.room);assert.equal(b.mode,false)
    assert.deepEqual(errors,[])
    console.log('PASS creator left, reconnect, role validation, independent rooms, game state, bots')
  }finally{console.log('Closing',await status())}
}
run().catch(err=>{console.error(err);process.exit(1)})
