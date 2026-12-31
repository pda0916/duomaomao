// Node 24, playwright-core and Edge. Run node tests/water.cjs [index.html].
// Each shot uses real map colliders and the normal action button. No services.
'use strict'
const {chromium}=require('playwright-core')
const fs=require('node:fs'), path=require('node:path')
const file=process.argv[2]||path.join(__dirname,'..','index.html')

function install(){
  window.waterQA=()=>{
    const cases=[
      {map:'vale',name:'31 m across the map',from:[-15.5,0,11.2],to:[15.5,0,11.2]},
      {map:'vale',name:'aim off target',from:[-15.5,0,11.2],to:[15.5,0,11.2],miss:4},
      {map:'vale',name:'front first, held fire and cooldown',from:[-15.5,0,11.2],to:[15.5,0,11.2],front:[.5,0,11.2]},
      {map:'vale',name:'seeker role revoked',from:[-15.5,0,11.2],to:[15.5,0,11.2],revoked:true},
      {map:'infinity',name:'outside wall',from:[10.5,0,-.5],wall:[-10.5,0,MAP_BOUNDS.infinity[1]-WALK_RADIUS],face:0},
      {map:'infinity',name:'2F slab',from:[-.8,0,.6],to:[-.8,1.9,-2.4],blocked:true},
      // Stand on the top edge of the sofa back (centre .74, height .94).
      {map:'home',name:'above the sofa',from:[.3,0,3.3],wall:[MAP_BOUNDS.home[0]-WALK_RADIUS,1.21,-3.45],face:Math.PI/2}
    ]
    const vec=(point,height=0)=>new THREE.Vector3(point[0],point[1]+height,point[2])
    const round=x=>Math.round(x*1000)/1000
    const requireTest=(value,message)=>{if(!value)throw Error(message)}
    const rows=[]
    let sent=[],broadcast=[],now=performance.now()
    // Drive client and host cooldowns without relying on browser/CPU speed.
    Object.defineProperty(performance,'now',{configurable:true,value:()=>now})
    // Keep local shot selection and host hit detection. Record the packets
    // that would have left the client, and skip remote effects and results UI.
    mpSend=(m,priority=false)=>{sent.push({...JSON.parse(JSON.stringify(m)),priority});return true}
    mpBroadcast=m=>broadcast.push(m)
    mpDirect=mpOnFound=mpCheckAllFound=()=>{}

    function reset(mode,phase,multi){
      gameTasks.length=tweens.length=0
      player.swingT=player.swingHitAt=0
      Object.assign(G,{mode,phase,multi,mpRole:multi?'seeker':null,mpFound:false,found:0,endPending:false,
        climb:false,climbBox:null,grounded:true,jumpT:0,standTimer:0,checking:false,
        hiddenSpot:null,painting:false,moving:false,vy:0,timeLeft:30})
      Object.assign(mp,{myId:'ghost',hostId:'host',isHost:false,welcomed:true,phase,lastStart:{round:'qa'},
        foundIds:{},lastStates:{},remotes:{},botStates:{},botGhostAi:{},players:[]})
      resetHideShots()
      sent=[];broadcast=[]
    }
    function place(p){
      const [x,y,z]=p
      playerPos.set(...p)
      collide(playerPos,WALK_RADIUS,y)
      requireTest(playerPos.distanceTo(vec(p))<.025&&Math.abs(supportHeight(x,z,y+.03,true)-y)<.035&&
        overheadCeiling(x,z,y)>y,'Obstructed test position '+p)
    }
    function target(test){
      reset('hide','hidePhase',false)
      place(test.from)
      if(test.front)place(test.front)
      if(test.to){place(test.to);return test.to}
      place(test.wall)
      playerFace=test.face
      pressClimb()
      requireTest(G.climb&&!G.climbBox,'Expected to grip the wall')
      const input=inputVector
      try{
        inputVector=()=>({mag:1,x:0,y:1})
        for(let i=0;i<400;i++)updatePlayer(.025)
      }finally{inputVector=input}
      requireTest(G.climb&&playerPos.y>(test.map==='home'?2.8:6),'Did not reach top of wall')
      return playerPos.toArray()
    }

    function touch(el,type,x,y,id){
      el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',
        pointerId:id,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y}))
    }
    function swipeRight(){
      const canvas=renderer.domElement
      touch(canvas,'pointerdown',210,280,7)
      touch(canvas,'pointermove',340,280,7)
      touch(canvas,'pointerup',340,280,7)
    }
    // Place the target in CSS pixels using the real shoulder camera, independently
    // of the game's target selection and shooting code.
    function phoneTarget(test){
      G.hideDist=G.hideDistTarget=test.zoom||1.5
      function view(){
        camYaw=0
        eyeSm=eyeTilt=test.pitch||0
        waterCamera(G.hideDist)
        camera.updateMatrixWorld()
      }
      view()
      if(test.swipe){
        // Measure the finished gesture first, then replay it without a frame
        // between the last pointermove and firing.
        swipeRight()
        requireTest(Math.abs(camYaw)>.2,'Swipe did not turn the camera')
        waterCamera(G.hideDist)
        camera.updateMatrixWorld()
      }
      const px=test.offset||0
      const eye=camera.position
      const dir=new THREE.Vector3(2*px/innerWidth,0,.5).unproject(camera).sub(eye).normalize()
      const point=eye.clone().addScaledVector(dir,test.depth)
      const projected=point.clone().project(camera)
      requireTest(Math.abs(projected.x*innerWidth/2-px)<.01&&Math.abs(projected.y)<.001,'Unexpected target projection')
      if(px)requireTest(camera.getWorldDirection(new THREE.Vector3()).cross(dir).length()*test.depth>SHOT_RADIUS,
        'Offset did not clear the normal hit radius')
      if(test.swipe)view()
      return [point.x,point.y-SHOT_Y,point.z]
    }
    function shoot(test,to,multi){
      reset('seek',multi?'seekPhase':'play',multi)
      playerPos.set(...test.from)
      player.group.position.copy(playerPos)
      if(test.phone)to=phoneTarget(test)
      const [human,front]=hiders
      for(const h of hiders){h.spot=null;h.found=false;h.flattenDone=false}
      human.spot=makeFreeSpot(to[0],to[2],0)
      human.spot.peek=to.slice()
      human.group.visible=true
      human.group.position.set(...to)
      if(test.front){
        // Deliberately list the farther hider first to check depth ordering.
        const [x,y,z]=test.front
        front.spot=makeFreeSpot(x,z,0)
        front.spot.peek=[x,y,z]
        front.group.visible=true
        front.group.position.set(x,y,z)
      }
      if(multi){
        const state={x:to[0],y:to[1],z:to[2],hidden:true,found:false,climb:test.wall?1:0}
        Object.assign(mp,{players:[{id:'ghost',role:'seeker'},{id:'hider',role:'hider'}],
          remotes:{hider:{...state,kid:human,hasState:true}},lastStates:{
            ghost:{x:playerPos.x,y:playerPos.y,z:playerPos.z},hider:state}})
        if(test.front){
          const [x,y,z]=test.front
          mp.players.push({id:'front',role:'hider'})
          mp.lastStates.front={x,y,z,hidden:true,found:false}
          mp.remotes.front={...mp.lastStates.front,kid:front,hasState:true}
        }
        mpSetSeekerIds(['ghost'])
      }
      prefs.assist=!!test.assist
      const origin=vec(test.from,SHOT_Y),aim=vec(to,SHOT_Y)
      const direction=aim.clone().sub(origin).normalize()
      const dist=origin.distanceTo(aim)
      const covered=waterRange(origin,direction,dist)<dist-.02
      requireTest(covered===!!test.blocked,'Unexpected cover on line of sight')
      if(!test.phone&&test.miss)aim.z-=test.miss
      if(!test.phone){
        camera.position.copy(origin)
        camera.lookAt(aim)
        camera.updateMatrixWorld()
      }
      playerFace=Math.atan2(aim.x-origin.x,aim.z-origin.z)
      if(test.revoked){
        // Prepare a real in-flight shot, then remove the shooter's role before delivery.
        if(multi)pressAction()
        const jet=sent.find(m=>m.type==='swing')?.jet
        resetHideShots()
        sent=[]
        G.mode='hide';G.phase='seekPhase';G.mpRole='hider'
        mpSetSeekerIds([])
        pressAction()
        requireTest(!sent.some(m=>m.type==='swing')&&!hideShots.jets.size&&!hideShots.next,
          'A hider could fire')
        if(!multi)return human.found
        requireTest(jet,'Missing in-flight shot')
        mp.isHost=true;mp.myId='host'
        mpReceiveHideShot('ghost',jet)
        requireTest(!broadcast.some(m=>m.type==='swing')&&!Object.keys(mp.foundIds).length,
          'Host accepted a non-seeker shot')
        return false
      }
      if(test.phone){
        if(test.swipe)swipeRight()
        touch($('btnAction'),'pointerdown',290,640,8)
        touch($('btnAction'),'pointerup',290,640,8)
      }else pressAction()
      if(!multi){
        const hit=!test.miss&&!test.blocked
        requireTest(hideShots.pops.size===(hit?1:0),'Unexpected number of water bursts')
        if(hit){
          const kid=test.front?front:human,mesh=[...hideShots.pops][0]
          requireTest(!kid.group.visible&&!kid.flattenT&&kid.body.scale.y===1,'Shot must remove a hider without squashing')
          requireTest(mesh.parent===scene&&mesh.position.distanceTo(hidePoint(kid.group.position))<.001,
            'Water burst missing at the hit position')
          updateTweens(.7)
          requireTest(!hideShots.pops.size&&!mesh.parent&&!kid.group.visible,'Water burst did not clear')
        }
      }
      if(test.front){
        if(!multi)requireTest(front.found&&!human.found,'First shot must hit only the nearer player')
        const shots=()=>sent.filter(m=>m.type==='swing')
        keys.e=true
        try{
          now+=duelWeapons[1].delay-1
          hideSight()
          requireTest(multi?shots().length===1:!human.found,'Fired during cooldown')
          now++
          hideSight()
        }finally{keys.e=false}
        if(!multi)return human.found
        requireTest(shots().length===2,'Held fire did not resume at cooldown expiry')
        const [a,b]=shots().map(s=>s.jet)
        requireTest(b.seq>a.seq,'Shot sequence did not advance')
        resetHideShots()
        mp.isHost=true;mp.myId='host'
        mpReceiveHideShot('ghost',a)
        requireTest(mp.foundIds.front&&!mp.foundIds.hider,'Host failed depth ordering')
        mpReceiveHideShot('ghost',b)
        requireTest(!mp.foundIds.hider,'Host ignored cooldown')
        now+=duelWeapons[1].delay
        mpReceiveHideShot('ghost',a)
        requireTest(!mp.foundIds.hider,'Duplicate shot counted twice')
        mpReceiveHideShot('ghost',b)
        return !!mp.foundIds.hider
      }
      if(!multi)return human.found
      requireTest(!mp.foundIds.hider,'Client decided a multiplayer hit before host confirmation')
      requireTest(!sent.some(m=>m.type==='foundClaim'),'Used legacy melee claim')
      const shots=sent.filter(m=>m.type==='swing')
      requireTest(shots.length===1&&shots[0].jet,'Expected one water shot')
      const motion=sent[sent.indexOf(shots[0])-1]
      requireTest(motion?.type==='state'&&motion.priority&&motion.x===playerPos.x&&
        motion.y===playerPos.y&&motion.z===playerPos.z,'Missing reliable position before shot')
      const jet=shots[0].jet
      const dir=new THREE.Vector3(jet.dx,jet.dy,jet.dz)
      requireTest([jet.x,jet.y,jet.z,jet.dx,jet.dy,jet.dz].every(Number.isFinite),'Non-finite jet')
      requireTest(Math.abs(dir.length()-1)<.0001,'Expected unit direction')
      if(!test.phone||!test.miss&&!test.blocked)
        requireTest(dir.dot(aim.clone().sub(origin).normalize())>.999,'Jet did not follow crosshair')
      requireTest(playerPos.distanceTo(new THREE.Vector3(jet.x,jet.y,jet.z))<.001,'Incorrect shot origin')
      // The server receives only the serialized shot and its own player states.
      resetHideShots()
      mp.isHost=true
      mp.myId='host'
      G.mpRole=null
      G.phase=mp.phase='seekPhase'
      mpReceiveHideShot('ghost',jet)
      return !!mp.foundIds.hider
    }
    for(const test of cases){
      applyMap(test.map,null)
      requireTest(currentBase===test.map,'Missing map '+test.map)
      const to=target(test)
      const expected=!test.miss&&!test.blocked&&!test.revoked
      for(const mode of ['solo','multi']){
        const row={map:test.map,name:test.name,mode,from:test.from,to:to.map(round),
          distance:round(vec(test.from).distanceTo(vec(to))),expected,issues:[]}
        try{
          row.caught=shoot(test,to,mode==='multi')
          if(row.caught!==expected)row.issues.push(expected?'Missed exposed player':'Unexpected hit')
        }catch(e){row.issues.push(e.message)}
        rows.push(row)
      }
    }
    // Fire down the same open 31 m lane without a victim. Keep the test hand
    // outside the muzzle correction radius to measure only projectile speed.
    const audio=[]
    combatSound=(key,pos,level)=>audio.push([key,!!pos,level])
    function weaponCase(k){
      reset('seek','seekPhase',true)
      const {delay,speed}=duelWeapons[k]
      mp.players=[{id:'ghost',role:'seeker'}]
      mpSetSeekerIds(['ghost'])
      playerPos.set(-15.5,0,11.2)
      player.group.position.copy(playerPos).y+=3
      camera.position.copy(hidePoint(playerPos))
      camera.lookAt(15.5,SHOT_Y,11.2)
      camera.updateMatrixWorld()
      hideShots.choice=k-1
      hideGunButton()
      const button=$('btnAction'),firing=()=>button.classList.contains('firing')&&button.querySelector('b').textContent==='連射中'
      audio.length=0
      touch(button,'pointerdown',290,640,8)
      requireTest(firing()&&hideShots.fireTimer!=null,'Missing continuous trigger feedback')
      requireTest(audio.length===1&&audio[0][0]==='shot'+k&&!audio[0][1]&&audio[0][2]===.49,'Wrong local sound')
      const shots=()=>sent.filter(m=>m.type==='swing')
      const mesh=[...hideShots.jets][0]
      requireTest(shots().length===1&&mesh&&hideShots.jets.size===1,'Missing local shot')
      requireTest(mesh.geometry===duelWeapons[k].jet.geometry,'Wrong water pattern')
      const origin=mesh.position.clone()
      updateTweens(.1)
      requireTest(Math.abs(mesh.position.distanceTo(origin)-speed*.1)<.01,'Unexpected projectile speed')
      now+=delay-1
      hideSight()
      requireTest(shots().length===1,'Fired before weapon cooldown')
      now++
      hideSight()
      requireTest(shots().length===2,'Missed weapon cooldown boundary')
      touch(button,k%2?'pointerup':'pointercancel',290,640,8)
      requireTest(!firing()&&hideShots.fireTimer==null&&button.querySelector('b').textContent==='發射','Stuck trigger')
      now+=delay
      hideSight()
      requireTest(shots().length===2,'Still firing on release')
      hideShots.choice=k%7
      updateTweens(4)
      requireTest(!mesh.parent&&!hideShots.jets.size&&audio.filter(([key])=>key==='splash').length===2,'Water impact cleanup')

      // Only the host's recorded selection may determine the gun and its cadence.
      // A client claiming another gun must not affect the rebroadcast.
      const [first,second]=shots().map(m=>({...m.jet,k:k===7?1:7}))
      resetHideShots()
      mp.isHost=true;mp.myId='host';G.mpRole=null
      mp.lastStates.ghost={x:playerPos.x,y:0,z:playerPos.z}
      hideShots.picks.set('ghost',k-1)
      const relayed=()=>broadcast.filter(m=>m.type==='swing')
      mpReceiveHideShot('ghost',first)
      requireTest(relayed().length===1&&relayed()[0].jet.k===k,'Wrong authoritative gun')
      const last=audio.at(-1)
      requireTest(last[0]==='shot'+k&&last[1]&&last[2]===.35,'Wrong remote sound')
      now+=delay-60 // Outside the host's allowance for network jitter.
      mpReceiveHideShot('ghost',second)
      requireTest(relayed().length===1,'Host accepted early shot')
      now+=60
      mpReceiveHideShot('ghost',second)
      requireTest(relayed().length===2&&relayed()[1].jet.k===k,'Wrong host shot cadence')
    }
    applyMap('vale',null)
    // Hide-and-seek keeps its original seven choices even when battle adds guns.
    requireTest(CLASSIC_GUN_COUNT===7&&hideKindForPick(7)===1,'Battle weapon leaked into hide-and-seek')
    for(let k=1;k<=CLASSIC_GUN_COUNT;k++){
      const row={map:'vale',name:duelWeapons[k].name,mode:'weapon profile',issues:[]}
      try{weaponCase(k)}catch(e){row.issues.push(e.message)}
      rows.push(row)
    }
    const phoneCases=[
      {name:'near',depth:2.3,zoom:.55},
      {name:'far',depth:22,zoom:4.5,pitch:.23},
      {name:'above',depth:6,pitch:1.2},
      {name:'assist 22 px',depth:8.2,offset:22,assist:true},
      {name:'far assist 22 px',depth:26,zoom:4.5,pitch:.23,offset:22,assist:true},
      {name:'near vertical overhead',depth:7,pitch:1.54,assist:true},
      {name:'steep downward angle',depth:3,pitch:-1.54,assist:true},
      {name:'unassisted 22 px',depth:8.2,offset:22,miss:true},
      {name:'clear miss',depth:8.2,offset:95,assist:true,miss:true},
      {name:'wall',depth:8.2,assist:true,blocked:true},
      {name:'swipe then fire before animation frame',depth:8.2,swipe:true}
    ]
    const room=ROOM,colliders=MESH_COLLIDERS
    try{
      ROOM={x:30,z:30,h:16}
      for(const test of phoneCases)for(const mode of ['solo','multi']){
        MESH_COLLIDERS=test.blocked?[{minX:-10,maxX:10,minY:0,maxY:16,minZ:-3,maxZ:-2.8}]:[]
        const row={map:'phone',name:test.name,mode,expected:!test.miss&&!test.blocked,issues:[]}
        try{
          row.caught=shoot({...test,phone:true,from:[0,2,0]},null,mode==='multi')
          if(row.caught!==row.expected)row.issues.push(row.expected?'Missed exposed player':'Unexpected hit')
        }catch(e){row.issues.push(e.message)}
        rows.push(row)
      }
    }finally{ROOM=room;MESH_COLLIDERS=colliders}
    return rows
  }
}

async function main(){
  const anchor='function updateCamera(dt){'
  const raw=fs.readFileSync(file,'utf8')
  if(!raw.includes(anchor))throw Error('Game insertion point missing')
  const html=raw.replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
    .replace('function ensureAudio(){','function ensureAudio(){return;')
    .replace('setTimeout(mpStartDiscovery,600);','')
    .replace('function animate(){','function animate(){return;')
    .replace(anchor,()=>';('+install.toString()+')();\n'+anchor)
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--mute-audio']})
  try{
    const p=await browser.newPage({serviceWorkers:'block',isMobile:true,hasTouch:true,viewport:{width:390,height:800}})
    p.on('pageerror',err=>console.error(err.stack))
    await p.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url()==='https://localhost/'?
      r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort())
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setPixelRatio(){}setSize(){}render(){}
      }
    })
    await p.goto('https://localhost/')
    const out=await p.evaluate(()=>window.waterQA())
    for(const r of out)console.log(r.issues.length?'FAIL':'PASS',JSON.stringify(r))
    const failed=out.filter(r=>r.issues.length).length
    console.log(file,'-',out.length-failed,'/',out.length,'passed')
    if(failed)process.exitCode=1
  }finally{
    await browser.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
