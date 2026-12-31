// node tests/battle-maps.cjs [index.html] — two offline Edge clients, no server.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')
const maps=['harbor','market','canyon','park','bunker','taipei']

function hooks({at}){
  const check=(ok,detail)=>{if(!ok)throw Error(currentBase+': '+detail)}
  function chooseBattleMap(id){
    document.querySelector('#gameShelf button[data-game="battle"]').click()
    runTab(2)
    const choice=$('mapChips').querySelector('button[data-map="'+id+'"]')
    check(choice&&!choice.disabled,'missing battle choice '+id)
    choice.click()
    check(homeBattle()&&homeMapId()===id&&document.querySelector('.homeGrid').dataset.view==='0','battle map did not return to multiplayer')
  }
  function inspect(){
    check(duel&&G.phase==='seekPhase'&&mp.battle,'battle failed to start')
    check(activeStation?.root.visible&&activeStation.id===currentBase,'wrong active station')
    check($('detail').value==='high'&&renderer.shadowMap.enabled,'arena did not preserve fine shadows')
    check(moonLight.shadow.mapSize.x>=2048,'shadow quality dropped')
    const points=Object.values(duel.starts)
    const used=[]
    function clear(x,z){
      check(Number.isFinite(x)&&Number.isFinite(z),'non-finite position')
      const p={x,y:0,z}
      collide(p,.115,0)
      check(Math.hypot(p.x-x,p.z-z)<.001,'blocked position '+[x,z])
      check(used.every(([a,b])=>Math.hypot(x-a,z-b)>=.619),'overlap at '+[x,z])
      used.push([x,z])
    }
    for(const {id} of mp.players){
      const [x,z]=duel.starts[id],p=duelPos(id)
      clear(x,z)
      check(Math.hypot(p.x-x,p.z-z)<.01&&Math.abs(p.y)<.025,'spawn mismatch '+id)
      check((mpIsSeekerId(id)?-z:z)>ROOM.z*.6,'wrong team side '+id)
    }
    for(const d of duel.drops)clear(d.x,d.z)
    for(const d of duel.supplies){
      check(d.places.length===3&&d.x===d.places[0][0]&&d.z===d.places[0][1],'invalid supply slots')
      for(const [x,z] of d.places)clear(x,z)
    }
    const cover=MESH_COLLIDERS.filter(c=>c.minY<.28&&c.maxY>.3&&
      c.minX>-ROOM.x&&c.maxX<ROOM.x&&c.minZ>-ROOM.z&&c.maxZ<ROOM.z)
    check(cover.length>0,'map has no interior cover')
    for(const side of [-1,1]){
      const from=new THREE.Vector3(0,SHOT_Y,9.84*side),dir=new THREE.Vector3(0,0,-side)
      const range=waterRange(from,dir,12)
      const spawn=new THREE.Vector3(0,SHOT_Y,ROOM.z*.82*side)
      const full=waterRange(spawn,dir,12)
      check(Math.abs(full-range-(ROOM.z*.82-9.84))<.01,'spawn lane to cover obstructed '+full)
      check(range>1.5&&range<5,'missing spawn cover '+range)
      check(duelBlocked(from,new THREE.Vector3(0,SHOT_Y,0)),'AI can see through spawn cover')
    }
    return {base:currentBase,room:[ROOM.x,ROOM.z],name:activeStation.name,
      cover:cover.map(c=>[c.minX,c.maxX,c.minZ,c.maxZ]),
      starts:duel.starts,players:points.length,guns:duel.drops.map(d=>[d.k,d.x,d.z]),
      supplies:duel.supplies.map(d=>d.places)}
  }
  function routes(){
    // duelRoute returns its best partial path on failure. Check the actual
    // endpoint against pickup range, including all alternate supply sites.
    const starts=Object.values(duel.starts)
    const goals=[...starts,...duel.drops.map(d=>[d.x,d.z]),...duel.supplies.flatMap(d=>d.places)]
    for(const [x,z] of goals){
      const [sx,sz]=starts.find(([,v])=>z<0?v>0:v<0)
      const path=duelRoute({x:sx,y:0,z:sz},{x,y:0,z})
      const [tx,tz]=path.at(-1)||[sx,sz]
      check(Math.hypot(x-tx,z-tz)<.62,'unreachable '+[x,z]+' from '+[sx,sz]+' ended '+[tx,tz])
    }
    return goals.length
  }
  function highRoutes(){
    const before=playerPos.clone(),{grounded,climb,jumpT,vy}=G
    try{
      Object.assign(G,{grounded:true,climb:false,jumpT:0,vy:0})
      duelDeckRoute({x:0,z:ROOM.z*.82,y:0},{x:0,z:0,y:1})
      const routes=duel.deckStairs
      check(routes.length===(['park','taipei'].includes(currentBase)?4:2),'stair count')
      for(const {x,foot,top,bridge} of routes){
        const city=currentBase==='taipei'
        const goal={x:city?x:bridge?0:x,z:city&&bridge?0:top.z,y:top.y+top.h}
        const path=duelDeckRoute({x:bridge?Math.sign(x)*2:0,z:ROOM.z*.82*Math.sign(foot),y:0},goal)
        check(path?.some(([u,v])=>u===x&&v===foot),'bot missed stair entrance')
        playerPos.set(x,0,foot)
        for(const [u,v] of [[x,top.z],[goal.x,goal.z]]){
          const dx=u-playerPos.x,dz=v-playerPos.z,n=Math.ceil(Math.hypot(dx,dz)/.055)
          for(let i=0;i<n;i++)movePlayerBy(dx/n,dz/n)
        }
        check(playerPos.distanceTo(new THREE.Vector3(goal.x,goal.y,goal.z))<.05,'blocked staircase '+[x,foot])
        if(city){
          const center=bridge||top
          playerPos.set(center.x-2.4,0,0)
          for(let j=0;j<96;j++)movePlayerBy(.05,0)
          check(Math.abs(playerPos.x-center.x-2.4)<.01&&playerPos.y===0,'underpass blocked')
        }else if(bridge){
          check(supportHeight(0,0,.22)===0,'water lane blocked')
          playerPos.set(0,0,1.6);movePlayerBy(0,-3.2)
          check(Math.abs(playerPos.z+1.6)<.01&&playerPos.y===0,'could not walk under bridge')
        }
      }
    }finally{playerPos.copy(before);Object.assign(G,{grounded,climb,jumpT,vy})}
  }
  return {
    highRoutes,
    detailSettings:()=>{
      check(duel.crowded&&mp.players.length===8,'expected a full arena')
      const picker=$('detail'),regular=prefs.detail
      picker.value='low';picker.onchange()
      check(!renderer.shadowMap.enabled&&prefs.arenaDetail==='low','manual low setting ignored')
      check(prefs.detail===regular,'changed normal map preference')
      picker.value='high';picker.onchange()
      check(renderer.shadowMap.enabled&&prefs.arenaDetail==='high','manual high setting ignored')
    },
    solo:({id,ghost})=>{
      $('mpName').value='Test a'
      chooseBattleMap(id)
      $('soloSize').value='4'
      startSoloBattle(ghost,homeMapId())
      check(mp.soloBattle&&!!mpIsSeekerId(mp.myId)===ghost,'wrong solo team')
      return inspect()
    },
    bots:()=>{
      const clock=Date.now
      try{
        for(let ms=20;ms<=1000;ms+=20){
          Date.now=()=>duel.at+ms
          duelTick(.02)
        }
        return Object.entries(mp.botStates).map(([id,p])=>{
          const [x,z]=duel.starts[id]
          return Math.hypot(p.x-x,p.z-z)
        })
      }finally{Date.now=clock}
    },
    classic:({id,seek})=>{
      if(mp.soloBattle)leaveSoloBattle()
      chooseBattleMap(id)
      document.querySelector('#gameShelf button[data-game="hide"]').click()
      if(seek)startSeek()
      else startHide()
      check($('detail').value===prefs.detail&&moonLight.shadow.mapSize.x===2048,'arena settings leaked')
      const result={base:currentBase,mode:G.mode,battle:!!duel}
      goMenu()
      return result
    },
    sharedSolo:()=>{
      const classic=sharedMapId
      chooseBattleMap('office2')
      startSoloBattle(true,homeMapId())
      check(currentBase==='office2','shared arena unavailable')
      leaveSoloBattle()
      check(currentBase===classic,'solo setting leaked to classic')
      check(!Object.values(stationMaps).some(w=>w.artReady),'field still loaded')
    },
    lobby:epoch=>{
      // setup() normally starts immediately after selecting home and enabling
      // battle. Pause just that last call to exercise the real lobby first.
      const start=mpHostStart
      try{
        mpHostStart=()=>{}
        window.testNet.setup({host:true,map:'home',epoch})
      }finally{mpHostStart=start}
      check(mp.battle&&mp.phase==='lobby','expected the battle lobby')
    },
    select:id=>{
      if(!mp.battle)duelChoice(true)
      selectMap(id)
      check(selectedMapId===id&&currentBase===id,'host could not select '+id)
      return stationMaps[id].name
    },
    hideRoom:()=>{
      // Simulate a legacy room switching back to hide-and-seek.
      duelChoice(false)
      mpBroadcast(mpLobbyMsg())
      mpRenderRoomMapPicker()
      return {base:currentBase,selected:selectedMapId,battle:mp.battle,
        names:[...$('mpRoomMapPicker').querySelectorAll('button')].map(b=>b.textContent.trim())}
    },
    guestMap:()=>({battle:mp.battle,name:mp.mapName}),
    start:()=>mpHostStart(),
    inspect,routes,
    rejoin:()=>{
      const m=mpRejoinStartMsg('b',null,false,true)
      return {base:m.base,battle:m.battle,mapName:m.mapName,starts:m.starts}
    },
    pickup:()=>{
      for(const [ms,d] of [[100,duel.drops[7]],[200,duel.supplies[0]]]){
        at(ms)
        playerPos.set(d.x,d.y,d.z)
        duelGearTick()
      }
    },
    gear:()=>({gun:duel.gear.a,shield:duel.buffs.a?.[0]-duel.at,
      slot:duel.supplies[0].slot,cooldown:duel.supplies[0].until-duel.at})
  }
}

function validate(s,id,count,kit){
  assert.equal(s.base,id)
  assert.equal(s.players,count)
  assert.deepEqual(s.room,[19,15])
  const classic=[2,3,4,4,3,2,5,7,6]
  assert.deepEqual(s.guns.slice(0,9).map(g=>g[0]),classic)
  assert.deepEqual(s.guns.slice(9).map(g=>g[0]).sort((a,b)=>a-b),kit?[8,9,10,11,12,13,14,15,16,17]:[])
  assert(s.guns.slice(0,3).every(g=>g[2]>0)&&s.guns.slice(3,6).every(g=>g[2]<0))
  assert(s.guns.slice(6,9).every(g=>Math.abs(g[2])<3),'middle guns outside midfield')
  if(id==='bunker'){
    const xs=s.guns.slice(6,9).map(g=>g[1])
    assert(Math.min(...xs)<-9&&Math.max(...xs)>9,'both outer lanes need a weapon')
  }
  assert.equal(s.supplies.length,6)
}

async function scenario({a,b,both,send,epoch,pages}){
  const names=new Set(),layouts=new Set()
  for(const [i,id] of maps.entries()){
    // Reload the intercepted page to isolate matches and retain saved choices.
    if(i)await Promise.all(pages.map(p=>p.reload()))
    const solo=await a('solo',{id,ghost:!!(i%2)})
    validate(solo,id,8,true)
    await a('detailSettings')
    await a('highRoutes')
    names.add(solo.name)
    layouts.add(JSON.stringify(solo.cover))
    assert.equal(await a('routes'),45)
    const moved=await a('bots')
    assert(moved.length===7&&moved.every(d=>d>.25),id+' bot displacement '+moved)
    for(const seek of [false,true]){
      const c=await a('classic',{id,seek})
      assert(!maps.includes(c.base)&&!c.battle&&c.mode===(seek?'seek':'hide'),JSON.stringify(c))
    }
    if(!i)await a('sharedSolo')
    await b('setup',{host:false,map:'home',epoch})
    await a('lobby',epoch)
    const name=await a('select',id)
    assert.equal(name,solo.name)
    await send(a,b)
    assert.deepEqual(await b('guestMap'),{battle:true,name})
    const hidden=await a('hideRoom')
    assert(!hidden.battle&&![hidden.base,hidden.selected].some(v=>maps.includes(v)),JSON.stringify(hidden))
    assert(hidden.names.length&&!hidden.names.includes(name),JSON.stringify(hidden.names))
    await send(a,b)
    const classic=await b('guestMap')
    assert(!classic.battle&&classic.name&&classic.name!==name,JSON.stringify(classic))
    await a('select',id)
    await a('start')
    const start=(await send(a,b)).find(m=>m.type==='start')
    assert(start?.battle&&start.base===id&&start.mapName===name,id+' start packet')
    const [host,guest]=await both('inspect')
    // Original testNet clients do not announce the new weapon set.
    validate(host,id,4,false)
    assert.deepEqual(host,guest)
    assert.deepEqual(host.cover,solo.cover)
    assert.deepEqual(host.starts,start.spawns)
    assert.equal(await a('routes'),31)
    await send(b,a)
    assert.deepEqual(await a('rejoin'),{base:id,battle:true,mapName:name,starts:host.starts})
    await a('pickup')
    await send(a,b)
    const [local,remote]=await both('gear')
    assert.deepEqual(local,remote)
    assert.equal(local.gun,7)
    assert.equal(local.shield,30200)
    assert(local.slot>0&&local.cooldown>=20200&&local.cooldown<=30200,JSON.stringify(local))
    console.log('PASS',id,name,'solo 4v4, classic exclusion, lobby, multiplayer 2v2, paths, pickups, rejoin data')
  }
  assert.equal(names.size,maps.length,'duplicate map name')
  assert.equal(layouts.size,maps.length,'duplicate collision layout')
}
run(hooks,scenario).catch(error=>{console.error(error);process.exitCode=1})
