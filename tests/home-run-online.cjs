// node tests/home-run-online.cjs
// Two isolated portrait touch browsers, a disposable desk and the local relay
// from room-rematch. Never enter the public room directory or use a live key.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,read,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')

const tap=(p,id)=>p.locator('#'+id).tap()
const pageTab=(p,n)=>p.locator('nav [data-page="'+n+'"]')
async function roomControls(p,joined=false){
  const ids=['mpAvatarBtn','mpName','mpGoChat','runCreate','runRefresh','runRoomList']
  // The short viewport scrolls vertically. Controls must stay within the
  // horizontal bounds, including the player name beside the avatar.
  const invalid=await p.evaluate(ids=>ids.filter(id=>{
    const elements=document.querySelectorAll('#'+id)
    if(elements.length!==1)return true
    const el=elements[0],r=el.getBoundingClientRect()
    return !r.width||!r.height||r.left<-.5||r.right>innerWidth+.5||getComputedStyle(el).visibility==='hidden'
  }),ids)
  assert.deepEqual(invalid,[],'Missing, duplicated or off-screen adventure lobby controls')
  assert.equal(await pageTab(p,3).getAttribute('id'),'mpGoChat')
  assert(await p.evaluate(()=>{
    const [avatar,name]=['mpAvatarBtn','mpName'].map(id=>$(id).getBoundingClientRect())
    return avatar.right<=name.left&&name.top<avatar.bottom&&avatar.top<name.bottom
  }),'The shared nickname row overlaps or wraps')
  assert.equal(await p.isDisabled('#runCreate'),joined)
  if(!joined)assert(await p.isEditable('#mpName'))
}
async function joinedCard(p,code,host,map,count){
  await roomControls(p,true)
  assert.equal((await p.innerText('#runCreate')).trim(),'已在房間 '+code)
  assert.match(await p.innerText('#runRoomCount'),/^\s*[（(]0[）)]\s*$/)
  const card=p.locator('#runRoomList .mpRoomCard')
  assert.equal(await card.count(),1,'The public listing must not duplicate our room')
  assert(await card.isDisabled())
  const tag=card.locator('.mpRoomCardTag[data-state="mine"]')
  assert.match(await tag.innerText(),/已加入/)
  assert.equal((await tag.locator('small').innerText()).replace(/\s/g,''),count+'/4')
  assert.equal(await card.locator('.mpRoomCardTop strong').textContent(),host)
  assert.equal(await card.locator('.mpRoomCardTop small').textContent(),'#'+code)
  assert.equal(await card.locator('.mapName').textContent(),map)
  assert((await p.innerText('#runRoomCode')).includes(code))
  assert((await p.innerText('#runStageName')).includes(map))
  assert(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Joined card overflows on a narrow phone')
}
async function coOp(p){
  const view=await p.getAttribute('.homeGrid','data-view')
  await tap(p,'adventureEntry')
  assert.equal(await p.getAttribute('.homeGrid','data-view'),view)
  if(view!=='0')await pageTab(p,0).tap()
  await p.waitForSelector('#runCreate')
  await roomControls(p)
  assert.equal(await pageTab(p,0).getAttribute('aria-pressed'),'true')
  assert.equal(await p.locator('#runOnline select').count(),0)
  assert.equal(await p.locator('button#runStage').getAttribute('aria-controls'),'runStagePicker')
  assert.equal(await p.getAttribute('#runStage','aria-expanded'),'false')
  assert(await p.isHidden('#runStagePicker'))
  assert.equal(await p.locator('#runOnline :is(#runJoinCode,#runJoin,input[inputmode="numeric"])').count(),0)
  assert.doesNotMatch(await p.textContent('#runOnline'),/用房號加入|四位房號/)
}
async function chooseStage(p,from,to){
  const name=await p.inputValue('#mpName')
  const trigger=p.locator('#runStage'),picker=p.locator('#runStagePicker')
  assert.equal(await trigger.evaluate(b=>b.value),String(from))
  await trigger.tap()
  await picker.waitFor({state:'visible'})
  assert.equal(await trigger.getAttribute('aria-expanded'),'true')
  const cards=picker.locator('.fieldChoices button[data-course]:enabled')
  assert.equal(await cards.count(),20)
  assert.deepEqual(await cards.evaluateAll(list=>list.filter(b=>b.textContent.includes("魔王"))
    .map(b=>Number(b.dataset.course))),Array.from({length:16},(_,i)=>i+5))
  assert.deepEqual(await cards.evaluateAll(buttons=>buttons.map(b=>{
    const n=Number(b.dataset.course),label=b.textContent.replace(/\s/g,'')
    return [n,b.classList.contains('sel'),b.getAttribute('aria-pressed'),
      b.querySelector('img')?.getAttribute('src')===HomeRun.courseThumb(n),
      label.includes(HomeRun.courseNames()[n-1].replace(/\s/g,'')),
      label.includes(String(n)),label.includes((n+(n>10?1:2))+'隻小鬼')]
  })),Array.from({length:20},(_,i)=>[i+1,i+1===from,String(i+1===from),true,true,true,true]))
  await picker.locator('button[data-course="'+to+'"]').tap()
  await picker.waitFor({state:'hidden'})
  assert.equal(await trigger.getAttribute('aria-expanded'),'false')
  assert.equal(await trigger.evaluate(b=>b.value),String(to))
  assert(await p.evaluate(n=>document.getElementById('runStagePhoto').getAttribute('src')===HomeRun.courseThumb(n)&&
    document.getElementById('runStageName').textContent.includes(HomeRun.courseNames()[n-1])&&
    document.getElementById('runEnemies').textContent.includes(String(n+(n>10?1:2))),to))
  assert.equal(await pageTab(p,0).getAttribute('aria-pressed'),'true')
  assert.equal(await p.inputValue('#mpName'),name)
}
const wait=(p,fn,arg)=>p.waitForFunction(fn,arg,{timeout:23000,polling:65})
const readSolo=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('homeRun.course.'))
  .sort().map(k=>[k,localStorage.getItem(k)]))

async function phone(browser,broker,name,viewport,errors){
  const p=await mobile(browser,broker,name,viewport,errors)
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.evaluate(()=>{
    Object.defineProperty(navigator,'share',{value:async data=>{window.sharedInvite=data.url}})
    Object.defineProperty(navigator,'canShare',{value:data=>!!data?.url})
  })
  const scripts=['home-run.js','home-run-art.js','home-run-link.js','home-run-coop.js','home-run-friends.js']
  await p.route('**/home-run*.js*',r=>{
    const u=new URL(r.request().url()),file=u.pathname.slice(1)
    if(u.origin!=='https://localhost'||!scripts.includes(file))return r.abort()
    let body=read(file)
    if(file==='home-run.js')body=body.replace('window.HomeRun={start','window.runState=()=>level;window.HomeRun={start')
    return r.fulfill({contentType:'text/javascript',body})
  })
  // An existing solo record must not be consumed or replaced by co-op.
  await p.evaluate(()=>{
    localStorage.setItem('homeRun.course.1',JSON.stringify({won:false,stars:2}))
    localStorage.setItem('homeRun.team.highest','14')
  })
  await coOp(p)
  return p
}

async function playing(p,level){
  await wait(p,level=>RunCrew.room?.phase==='play'&&G.phase==='play'&&runState()?.team&&
    !HomeRun.waiting&&runState().number===level,level)
  await p.waitForSelector('#runSight',{state:'visible'})
  assert.deepEqual(await p.evaluate(()=>[runState().sightX,runState().sightY]),[.5,.36],
    'A co-op spawn must initialize the shot ray before the first tap')
  assert(await p.isVisible('#btnAction'))
  assert(await p.isVisible('#btnClimb'))
}

async function checkHeroes(a,b){
  const [host,guest]=await Promise.all([a,b].map(p=>p.evaluate(()=>{
    const r=runState(),room=r.team.room,other=room.people.find(v=>v.id!==room.me)
    const peer=scene.getObjectByName('run-friend-'+other.id)
    // Compare the actual headgear, not just two identical roster snapshots.
    const gear=model=>model.getObjectByName('runHeroGear')?.children[0]?.geometry.attributes.position.count
    const suit=model=>model.getObjectByName('runHeroSuit')?.parent.material.color.getHexString()
    return {role:r.heroIndex,seat:r.team.heroIndex,mine:gear(player.head),peer:gear(peer),
      suit:suit(player.group),peerSuit:suit(peer)}
  })))
  assert.deepEqual([host.role,host.seat,guest.role,guest.seat],[3,3,2,2])
  assert(host.mine>0&&guest.mine>0&&host.mine!==guest.mine)
  assert.deepEqual([host.peer,guest.peer],[guest.mine,host.mine])
  assert(host.suit&&guest.suit&&host.suit!==guest.suit)
  assert.deepEqual([host.peerSuit,guest.peerSuit],[guest.suit,host.suit])
}

async function forward(p){
  const stick=await p.evaluate(()=>{
    const r=$('joy').getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+r.height/2,id:1}
  })
  const session=await p.context().newCDPSession(p)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const z=await p.evaluate(()=>playerPos.z)
  try{
    await touch('touchStart',stick)
    await touch('touchMove',{...stick,y:stick.y-65})
    await wait(p,z=>playerPos.z<z-.66,z)
  }finally{
    await touch('touchEnd')
    await session.detach()
  }
  return z
}

// Stage runners on the real first-stage platforms. Movement, contact and
// award processing still run through the regular game loop on both phones.
async function stand(p,x,y,z){
  await p.evaluate(pos=>{
    const r=window.runState?.()
    playerPos.set(...pos)
    player.group.position.copy(playerPos)
    if(r)r.floor=r.prevY=playerPos.y
    G.grounded=true;G.climb=G.airJump=false
    moveVel.x=moveVel.z=G.vy=0
  },[x,y,z])
}

async function standPair(a,b,ax,bx,y,z){
  await Promise.all([stand(a,ax,y,z),stand(b,bx,y,z)])
  await Promise.all([a,b].map((p,i)=>wait(p,([x,y,z])=>{
    const id=RunCrew.room.people.find(v=>v.id!==RunCrew.room.me).id
    const peer=scene.getObjectByName('run-friend-'+id)
    return peer?.visible&&Math.hypot(peer.position.x-x,peer.position.y-y,peer.position.z-z)<.05
  },[i?ax:bx,y,z])))
}

// This 13 m countertop has a clear lane: there is no wall to stop the leader.
async function together(leader,follower){
  const phones=[leader,follower],both=fn=>Promise.all(phones.map(fn))
  await standPair(leader,follower,-3.25,-2.35,4.61,20.52)
  const sessions=await both(p=>p.context().newCDPSession(p))
  const touch=(i,type,...touchPoints)=>sessions[i].send('Input.dispatchTouchEvent',{type,touchPoints})
  const left=async i=>{
    const stick=await phones[i].evaluate(()=>{
      const b=$('joy').getBoundingClientRect()
      return {id:1,x:b.left+b.width/2,y:b.top+b.height/2}
    })
    await touch(i,'touchStart',stick)
    const held={...stick,x:Math.max(1,stick.x-64)}
    await touch(i,'touchMove',held)
    return held
  }
  const positions=()=>both(p=>p.evaluate(()=>playerPos.x))
  const inFrame=()=>both(p=>p.evaluate(async()=>{
    // Stubbed rendering doesn't update the camera matrix, so use the last
    // game view and project the real teammate mesh on each phone.
    for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
    camera.updateMatrixWorld(true)
    const id=RunCrew.room.people.find(v=>v.id!==RunCrew.room.me).id
    const peer=scene.getObjectByName('run-friend-'+id)
    for(const body of [player.group,peer]){
      if(!body?.visible)throw Error('Invisible runner')
      for(const y of [.02,.70]){
        const v=body.position.clone()
        v.y+=y;v.project(camera)
        if(!v.toArray().every(n=>Math.abs(n)<1))
          throw Error('Runner outside '+innerWidth+'x'+innerHeight+' '+body.name+' '+v.toArray())
      }
    }
  }))
  try{
    const stick=await left(0)
    await wait(leader,()=>playerPos.x< -6.4)
    await leader.waitForTimeout(350)
    const [front,back]=await positions()
    assert(Math.abs(back+2.35)<.05,'Idle teammate dragged away')
    assert(back-front>3.5&&back-front<4.6,'Unexpected team separation '+(back-front))
    assert.match(await leader.innerText('#runTeamInfo'),/等隊友靠近/)
    await inFrame()
    // Keep the stick held as the second thumb jumps at the boundary.
    const jump=await leader.locator('#btnJump').boundingBox()
    await touch(0,'touchStart',stick,{id:2,x:jump.x+jump.width/2,y:jump.y+jump.height/2})
    await wait(leader,()=>!G.grounded&&playerPos.y>4.8)
    await inFrame()
    await wait(leader,()=>G.grounded)
    assert(Math.abs((await positions())[0]-front)<.08,'Jumping let the leader bypass the limit')
    await left(1)
    await wait(follower,()=>playerPos.x< -3.65)
    await touch(1,'touchEnd')
    await wait(leader,x=>playerPos.x<x-.7,front)
    await touch(0,'touchEnd')
    await leader.waitForTimeout(260)
    await inFrame()
    // Each player turns independently. Neither should orbit the other offscreen.
    await both(async(p,i)=>{
      const {width,height}=p.viewportSize()
      const view={id:2,x:width*.6,y:height*.44}
      await touch(i,'touchStart',view)
      await touch(i,'touchMove',{...view,x:view.x+(i?-1:1)*width*.34})
      await touch(i,'touchEnd')
      assert(Math.abs(await p.evaluate(()=>camYaw))>.25)
    })
    await leader.waitForTimeout(330)
    await inFrame()
    await wait(leader,()=>$('runTeamInfo').textContent.includes('合作'))
    await both(p=>tap(p,'runRecenter'))
    console.log('PASS both phones keep runners in view, stop at '+(back-front).toFixed(2)+' m, jump, catch up and orbit')
  }finally{
    await Promise.all(sessions.map(s=>s.detach()))
  }
}

function separated(p,id){
  return wait(p,id=>{
    const g=scene.getObjectByName('run-friend-'+id)
    return g&&Math.abs(g.position.y-playerPos.y)<.1&&
      Math.hypot(g.position.x-playerPos.x,g.position.z-playerPos.z)>.39
  },id)
}

// Delay one real contact until the other player wins the same pickup.
// This exercises the race without depending on exact relay timing.
async function holdClaim(p,kind,index){
  await p.evaluate(([kind,index])=>{
    const connect=RunLink.connect
    RunLink.connect=(...args)=>{
      const link=connect(...args),send=link.send
      let held=true
      link.send=(msg,motion)=>{
        if(held&&msg.op==='take'&&msg.kind===kind&&msg.index===index){
          window.releaseClaim=()=>{held=false;send(msg,motion)}
          return true
        }
        return send(msg,motion)
      }
      return link
    }
  },[kind,index])
}

async function fall(p,remaining){
  // Drop off the current platform. Use the game's own fall, deduction,
  // invulnerability reset, respawn and final spectator transition.
  await p.evaluate(()=>{
    playerPos.y=-.1
    G.grounded=G.climb=false
    G.vy=-1
  })
  await wait(p,n=>runState()?.lives===n&&!runState().loss&&
    (n?G.grounded:runState().fallen&&HomeRun.waiting),remaining)
}

async function jumpToFlag(p){
  // Jump from ordinary ground on the approach side of the pole. The first
  // two stages head north, the final one heads west along the upper gallery.
  // A regular contact must be worth less than a well-timed trampoline jump.
  const direction=await p.evaluate(()=>{
    const r=runState(),goal=r.arch.position,pad=r.finishPad
    const x=(goal.x-pad.x)/pad.distance,z=(goal.z-pad.z)/pad.distance
    playerPos.copy(goal);playerPos.x-=.88*x;playerPos.z-=.88*z
    camYaw=camYawSm=0
    r.floor=r.prevY=playerPos.y
    player.group.position.copy(playerPos)
    G.grounded=true;G.climb=G.airJump=false
    moveVel.x=moveVel.z=G.airVX=G.airVZ=G.vy=0
    return {x,z}
  })
  await wait(p,()=>HomeRun.nearPole)
  const [stick,jump]=await p.evaluate(()=>['joy','btnJump'].map((id,i)=>{
    const rect=$(id).getBoundingClientRect()
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2,id:i+1}
  }))
  const toward={...stick,x:Math.max(1,stick.x+65*direction.x),y:stick.y+65*direction.z}
  const session=await p.context().newCDPSession(p)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  try{
    await touch('touchStart',stick)
    await touch('touchMove',toward)
    await touch('touchStart',toward,jump)
    await wait(p,()=>runState().flagScore>0)
  }finally{
    await touch('touchEnd')
    await session.detach()
  }
  const score=await p.evaluate(()=>runState().flagScore)
  assert(score>0&&score<5000,'Regular jump must score at contact: '+score)
  return score
}

// Hold only the guest's second-stage acknowledgement. Keep the real desk,
// loading screen and game loop running until both clients have been checked.
async function gateOfficeReady(p){
  await p.evaluate(()=>{
    const connect=RunLink.connect
    RunLink.connect=(...args)=>{
      const link=connect(...args),send=link.send
      link.send=(msg,motion)=>{
        if(msg.op==='ready'&&RunCrew.room?.level===2){
          window.releaseOffice=()=>{link.send=send;send(msg,motion)}
          return true
        }
        return send(msg,motion)
      }
      return link
    }
  })
}

async function frozenAmmo(p){
  return p.evaluate(async()=>{
    const r=runState(),ammo=r.ammo
    for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)
    if(!r.waiting||r!==runState()||r.ammo!==ammo)throw Error('Ammo changed while waiting')
    return ammo
  })
}

async function copyInvite(p,code,invite){
  // Keep the actual copied URL in this browser, never the OS clipboard.
  assert.doesNotMatch(await p.textContent('#runOnline'),/複製房號/)
  await p.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{
      configurable:true,value:{writeText:async text=>{window.copiedInvite=text}}
    })
  })
  await tap(p,'runCopy')
  await wait(p,()=>!!window.copiedInvite)
  const url=new URL(await p.evaluate(()=>window.copiedInvite))
  assert.match(invite,/^[a-f0-9]{16}$/)
  assert.equal(url.searchParams.get('run'),code+'.'+invite)
  assert.equal(url.searchParams.get('openExternalBrowser'),'1')
  assert.deepEqual([...url.searchParams.keys()].sort(),['openExternalBrowser','run','v'])
  await tap(p,'runShare')
  await wait(p,()=>!!window.sharedInvite)
  assert.equal(await p.evaluate(()=>window.sharedInvite),url.href)
  // Only the query travels into the test game. Its isolated origin, broker
  // and the mock routes set by mobile() must also apply after navigation.
  return 'https://localhost/'+url.search
}

async function test(desk,a,b){
  const both=fn=>Promise.all([fn(a),fn(b)])
  const solo=await both(readSolo)
  await a.fill('#mpName','選關中的玩家')
  await chooseStage(a,1,10)
  assert.match(await a.innerText('#runStageName'),/小叮噹/)
  await chooseStage(a,10,20)
  await chooseStage(a,20,1)
  await a.fill('#mpName','Host')
  console.log('PASS inline course picker, 20 thumbnails, selection, patrol counts and preserved nickname')
  await holdClaim(a,'star',6)
  await holdClaim(b,'ammo',1)
  const chooseHero=(p,index)=>p.tap('#runHeroes button[data-hero="'+index+'"]')
  await Promise.all([chooseHero(a,1),chooseHero(b,3)])
  await tap(a,'runCreate')
  await wait(a,()=>RunCrew.room?.phase==='lobby')
  const {code,me,invite}=await a.evaluate(()=>RunCrew.room)
  assert.match(code,/^[1-9][0-9]{3}$/)
  assert((await a.innerText('#runRoomCode')).includes(code))
  assert(await a.isDisabled('#runStart'))
  await joinedCard(a,code,'Host','我家',1)
  const link=await copyInvite(a,code,invite)
  const card=b.locator('#runRoomList a.mpRoomCard[href]')
  await card.waitFor({state:'visible'})
  const href=new URL(await card.evaluate(el=>el.href)),shared=new URL(link)
  assert.deepEqual([...href.searchParams],[...shared.searchParams])
  const details=await card.innerText()
  assert(details.includes(code)&&details.includes('Host')&&details.includes('我家'),details)
  assert.match(details,/1\s*\/\s*4/)
  assert(!(await b.locator('#mpRoomList').textContent()).includes(code))
  assert.equal(await b.evaluate(code=>!!mpRooms[code],code),false)
  await gateOfficeReady(b)
  await card.tap()
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2))
  const others=await b.evaluate(()=>RunCrew.room)
  assert.equal(others.host,me)
  assert.notEqual(others.me,me)
  assert.deepEqual(others.people.map(e=>e.name),['Host','Guest'])
  assert.deepEqual(others.people.map(e=>e.hero),[1,3])
  await wait(desk,()=>pcStatus().rooms.some(r=>r.mode==='adventure'&&r.people===2))
  await both(p=>joinedCard(p,code,'Host','我家',2))
  assert.equal(await b.inputValue('#mpName'),'Guest')
  // 星寶 leads while 跳跳 can still lose lives and enter spectator mode.
  await Promise.all([chooseHero(a,3),chooseHero(b,2)])
  await both(p=>wait(p,()=>[3,2].every((hero,i)=>
    RunCrew.room?.people[i]?.hero===hero&&
    document.querySelectorAll('#runPlayers .runPlayer')[i]?.innerText.includes(window.runHeroes.list[hero].name))))
  // Switching courses must update the existing room for both phones. No new
  // invite, player rejoin or game restart should be required.
  for(const [level,map] of [[10,'小叮噹'],[11,'漫威總部'],[13,'漫威太空站'],[1,'我家']]){
    assert(await a.isEnabled('#runStage'))
    assert(await b.isDisabled('#runStage'))
    await tap(a,'runStage')
    await a.tap('#runStagePicker button[data-course="'+level+'"]')
    await both(p=>wait(p,n=>RunCrew.room?.phase==='lobby'&&RunCrew.room.level===n,level))
    await both(p=>joinedCard(p,code,'Host',map,2))
    await both(async p=>assert.equal(await p.evaluate(()=>RunCrew.room.invite),invite))
  }
  console.log('PASS shared portrait lobby, joined count and host-only course changes on both phones')
  await tap(a,'runStart')
  await both(p=>playing(p,1))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().lives)),[3,3])
  console.log('PASS automatic adventure listing and tap to join, 390×675 and 320×510 portrait touch, two ready players')

  // Inspect the other phone's rendered replica, not only the sent position.
  await Promise.all([separated(a,others.me),separated(b,me)])
  await checkHeroes(a,b)
  console.log('PASS independent hero choices on create/join, waiting room changes, abilities and matching teammate headgear')
  const z=await forward(a)
  await wait(b,([id,z])=>{
    const g=scene.getObjectByName('run-friend-'+id)
    return g?.visible&&g.position.z>z-2&&g.position.z<z-.40
  },[me,z])
  await wait(a,()=>runState().ammo>0)
  await both(p=>wait(p,()=>!runState().pickups[0].obj.visible))
  assert.equal(await b.evaluate(()=>runState().ammo),0)
  // Record the outgoing path in the same event as firing, before the game
  // loop removes a fast projectile. Both phones should show that heading.
  const {width,height}=a.viewportSize()
  const before=await a.evaluate(()=>{
    $('btnAction').addEventListener('pointerup',()=>{
      const d=runState().shots[0]?.dir
      if(d)window.shotHeading=Math.atan2(d.x,d.z)
    },{once:true})
    const r=runState()
    return {face:player.group.rotation.y,ammo:r.ammo,label:r.counter.textContent}
  })
  assert.equal(before.ammo,30)
  assert.match(before.label,/^30\s*發$/)
  await a.touchscreen.tap(width*.91,height*.29)
  await tap(a,'btnAction')
  await wait(a,()=>Number.isFinite(window.shotHeading))
  const heading=await a.evaluate(()=>window.shotHeading)
  assert(Math.cos(before.face-heading)<Math.cos(.25),'Expected a sideways shot')
  assert.equal(await a.evaluate(()=>runState().ammo),29,'One shot must spend exactly one round')
  assert.match(await a.evaluate(()=>runState().counter.textContent),/^29\s*發$/)
  await both(p=>p.waitForFunction(([id,heading])=>{
    const g=id===RunCrew.room.me?player.group:scene.getObjectByName('run-friend-'+id)
    return g?.visible&&Math.cos(g.rotation.y-heading)>Math.cos(.14)
  },[me,heading],{timeout:2500,polling:30}))
  console.log('PASS touch shot turns both local and remote avatars towards the projectile')
  await a.evaluate(()=>{const r=runState();r.foes[0].obj.visible=false;r.team.kill(0)})
  await wait(b,()=>!runState().foes[0].obj.visible)
  assert.equal(await b.evaluate(()=>runState().shotKills),0)
  // Align the guest behind the host on the starting book. Wait until the
  // new positions have reached both phones, then push with the touch stick.
  await stand(b,-3,3.42,27.1)
  await stand(a,-3,3.42,26.38)
  await Promise.all([a,b].map((p,i)=>wait(p,([id,z])=>{
    const g=scene.getObjectByName('run-friend-'+id)
    return Math.abs(g.position.z-z)<.035&&Math.abs(g.position.x+3)<.035
  },i?[me,26.38]:[others.me,27.1])))
  await forward(b)
  await wait(a,()=>playerPos.z<26.2)
  await Promise.all([separated(a,others.me),separated(b,me)])
  const [front,back]=await both(p=>p.evaluate(()=>playerPos.z))
  assert(back-front>.37,'Guest must push the host ahead, not pass through')
  console.log('PASS separate spawns, touch push and two distinct player positions')
  await together(a,b)

  // Both are within reach, on opposite sides of the same star. Only the
  // guest gets credit, including after the delayed host request arrives.
  await Promise.all([stand(a,-3.33,4.01,22.82),stand(b,-2.03,4.01,22.82)])
  await wait(a,()=>!!window.releaseClaim)
  await stand(b,-2.67,4.01,22.82)
  await wait(b,()=>runState().stars===1)
  await a.evaluate(()=>window.releaseClaim())
  await both(p=>wait(p,()=>!runState().items[6].obj.visible))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().stars)),[0,1])

  // Running and jumping cost nothing. The host wins can #2 exactly once.
  assert.equal(await a.evaluate(()=>runState().ammo),29)
  await Promise.all([stand(b,-3.68,2.39,-5.96),stand(a,-2.35,2.39,-5.96)])
  await wait(b,()=>!!window.releaseClaim)
  await stand(a,-3.02,2.39,-5.96)
  await wait(a,()=>runState().ammo===59)
  await b.evaluate(()=>window.releaseClaim())
  await both(p=>wait(p,()=>!runState().pickups[1].obj.visible))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().ammo)),[59,0])
  await standPair(a,b,-2.35,-3.35,2.8,-14.99)
  await wait(b,()=>runState().ammo===30)
  await both(p=>wait(p,()=>runState().pickups.every(s=>!s.obj.visible)))
  console.log('PASS contested star and can, exclusive rewards, shared patrol removal')

  // Backtrack to the cleared bridge, far from the latest checkpoint.
  // Respawning must not strand a runner on the wrong side of the team limit.
  await standPair(a,b,3.25,2.45,2.39,-5.96)
  assert(await b.evaluate(()=>{
    const [x,,z]=runState().checkpoint
    return Math.hypot(playerPos.x-x,playerPos.z-z)>10
  }))
  await fall(b,2)
  const [host,guest]=await both(p=>p.evaluate(()=>playerPos.toArray()))
  const gap=Math.hypot(guest[0]-host[0],guest[2]-host[2])
  assert(gap>.39&&gap<4.6&&Math.abs(guest[1]-2.39)<.05,'Unsafe respawn '+guest)
  console.log('PASS distant checkpoint respawns beside a teammate on solid ground without overlap')
  await standPair(a,b,-2.35,-3.35,2.8,-14.99)
  for(const lives of [1,0])await fall(b,lives)
  await wait(b,()=>document.body.classList.contains('runWatching'))
  await wait(a,id=>RunCrew.room.out.includes(id)&&!scene.getObjectByName('run-friend-'+id)?.visible,others.me)
  await stand(a,-3.35,2.8,-14.99)
  const spectator=await frozenAmmo(b)
  assert.equal(spectator,30,'Spectator keeps only their own pickup')
  assert(await a.evaluate(()=>Math.hypot(playerPos.x+3.35,playerPos.z+14.99)<.02),
    'A spectator must not displace the active player on the checkpoint')
  assert.deepEqual(await both(p=>p.evaluate(()=>[runState().stars,runState().items[6].obj.visible])),[[0,false],[1,false]])
  assert.deepEqual(await a.evaluate(()=>[G.phase,runState().lives,HomeRun.waiting]),['play',3,false])
  const firstContact=await jumpToFlag(a)
  await both(p=>wait(p,()=>RunCrew.room?.phase==='result'&&G.phase==='end'&&G.won))
  const result=await a.evaluate(()=>RunCrew.room)
  assert.equal(result.winner,me)
  assert.equal(result.points,firstContact)
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().score)),[result.points,result.points])
  assert.deepEqual(await both(readSolo),solo)
  const carried=await both(frozenAmmo)
  assert.deepEqual(carried,[59,spectator])
  console.log('PASS three falls to spectator, teammate finishing jump, identical scores, no solo writes')

  assert(await b.isDisabled('#runNext'))
  assert(await b.isHidden('#runBackRoom'))
  await tap(a,'runNext')
  await both(p=>wait(p,()=>RunCrew.room?.phase==='loading'&&runState()?.number===2&&runState().prepared))
  assert.deepEqual(await both(frozenAmmo),carried,'Each ammo count must survive settlement and loading')
  await b.evaluate(()=>window.releaseOffice())
  await both(p=>playing(p,2))
  await Promise.all([separated(a,others.me),separated(b,me)])
  await checkHeroes(a,b)
  assert.deepEqual(await both(p=>p.evaluate(()=>[runState().credit,runState().stars,
    runState().items[6].obj.visible,runState().pickups.every(s=>s.obj.visible)])),[[0,0,true,true],[1,0,true,true]])
  for(const [i,p] of [a,b].entries()){
    await wait(p,()=>runState().time>.1)
    const next=await p.evaluate(()=>[currentBase,runState().score,runState().lives,runState().foes[0].obj.visible,
      runState().ammo])
    assert.equal(next[0],'office2')
    assert.equal(next[1],result.points)
    assert(next[2]>0&&next[3])
    assert.equal(next[4],carried[i],'Next stage keeps each player’s exact remaining rounds')
  }
  console.log('PASS individual 30-round pickups, shot cost, spectator and loading freeze, next-stage carry')
  const officeGoal=await a.evaluate(()=>runState().arch.position.toArray())
  const [,secondContact]=await Promise.all([
    stand(a,officeGoal[0]+.94,officeGoal[1],officeGoal[2]+.88),jumpToFlag(b)
  ])
  await both(p=>wait(p,()=>G.phase==='end'&&RunCrew.room?.phase==='result'&&G.won))
  assert.equal(await a.evaluate(()=>RunCrew.room.winner),others.me)
  assert.deepEqual(await both(p=>p.evaluate(()=>[RunCrew.room.points,runState().score])),
    Array.from({length:2},()=>[secondContact,firstContact+secondContact]))
  await tap(a,'runBackRoom')
  await both(p=>wait(p,()=>RunCrew.room?.phase==='lobby'&&!HomeRun.active))
  await tap(a,'runLeave')
  await wait(b,()=>RunCrew.room?.people.length===1&&RunCrew.room.host===RunCrew.room.me)
  assert(await b.isDisabled('#runStart'))
  await roomControls(a)
  assert.equal(await a.inputValue('#mpName'),'Host')
  await joinedCard(b,code,'Guest','辦公室',1)
  // The room is still the same instance even though its host and stage
  // have changed. Opening the original link must not require another tap.
  await a.goto(link,{timeout:45000})
  await both(p=>wait(p,()=>window.RunCrew?.room?.phase==='lobby'&&RunCrew.room.people.length===2))
  const joined=await a.evaluate(()=>RunCrew.room)
  assert.deepEqual([joined.code,joined.invite,joined.level,joined.host],[code,invite,2,others.me])
  assert(!new URL(a.url()).searchParams.has('run'),'Reload should not reopen a consumed invitation')
  assert(await a.isDisabled('#runStart'))
  assert(await b.isEnabled('#runStart'))
  assert.equal(await a.evaluate(()=>!!pcSession||!!mp.roomCode),false)
  await both(p=>joinedCard(p,code,'Guest','辦公室',2))
  await tap(a,'runLeave')
  await wait(b,()=>RunCrew.room?.people.length===1)
  console.log('PASS original shared link opens the same room after host handover and next stage')
  await tap(b,'runLeave')
  await wait(desk,()=>pcStatus().online===0&&pcStatus().rooms.length===0)
  await both(p=>wait(p,()=>!RunCrew.connected&&G.phase==='menu'&&!HomeRun.active&&!document.body.classList.contains('runTogether')))
  await both(p=>roomControls(p))
  assert(await b.isHidden('#lobbyHub'))
  await pageTab(b,3).tap()
  assert.equal(await pageTab(b,3).getAttribute('aria-pressed'),'true')
  await b.waitForSelector('#lobbyHub #perfectSection')
  await b.waitForSelector('#lobbyHub #mpChatWrap')
  assert(await b.isHidden('#runOnline'))
  assert.equal(await b.evaluate(()=>RunCrew.connected),false)
  await pageTab(b,0).tap()
  await b.waitForSelector('#runCreate')
  assert(await b.isHidden('#lobbyHub'))
  await roomControls(b)
  await b.tap('#gameShelf button[data-game="battle"]')
  await b.waitForSelector('#mpCreate')
  assert(await b.isVisible('#mpAvatarBtn')&&await pageTab(b,3).isVisible())
  assert.equal(await b.inputValue('#mpName'),'Guest')
  assert(await b.isHidden('#runCreate'))
  assert.deepEqual(await both(readSolo),solo)
  console.log('PASS next stage, revived teammate wins, return to waiting room, host succession and cleanup')
  assert.deepEqual(await both(p=>p.evaluate(()=>[localStorage.getItem('homeRun.team.highest'),
    localStorage.getItem('homeRun.team.highest.v7')])),[['14','15'],['14','15']])

  // Skipping straight to the final map must not require solo clears, nor
  // unlock anything in the solo save for either the host or their guest.
  await both(coOp)
  await chooseStage(a,1,2)
  await pageTab(a,2).tap()
  const maps=a.locator('#runMapList [data-course]')
  await maps.first().waitFor({state:'visible'})
  assert.equal(await maps.count(),20)
  assert.equal(await a.locator('#runMapList .mapChip.sel [data-course]').getAttribute('data-course'),'2')
  await a.tap('#runMapList [data-course="20"]')
  await a.waitForSelector('#runCreate')
  assert.equal(await pageTab(a,0).getAttribute('aria-pressed'),'true')
  assert.equal(await a.locator('#runStage').evaluate(b=>b.value),'20')
  assert.match(await a.innerText('#runStageName'),/無限城/)
  await tap(a,'runCreate')
  await wait(a,()=>RunCrew.room?.phase==='lobby'&&RunCrew.room.level===20)
  const finaleRoom=b.locator('#runRoomList .mpRoomCard').filter({hasText:await a.innerText('#runRoomCode')})
  await finaleRoom.waitFor({state:'visible'})
  assert.match(await finaleRoom.innerText(),/無限城/)
  await finaleRoom.tap()
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2&&RunCrew.room.level===20))
  // The inserted course and the former tenth both have 40 HP. Check the
  // actual scenes as well as the shared battle state on both devices.
  await tap(a,'runStage')
  await a.tap('#runStagePicker button[data-course="10"]')
  await both(p=>wait(p,()=>RunCrew.room?.level===10))
  await tap(a,'runStart')
  await both(p=>playing(p,10))
  await both(async p=>{
    assert.deepEqual(await p.evaluate(()=>{
      const r=runState()
      return [currentBase,r.name,r.boss.name,r.boss.hp,r.arch.visible,r.foes.length,r.items.length,r.pickups.length]
    }),['chronocat','小叮噹','小叮噹',40,false,12,10,5])
  })
  await both(p=>p.evaluate(()=>{for(let i=0;i<10;i++)RunCrew.bossHit()}))
  await both(p=>wait(p,()=>runState().boss.hp===20&&!runState().arch.visible))
  await both(p=>p.evaluate(()=>{for(let i=0;i<10;i++)RunCrew.bossHit()}))
  await both(p=>wait(p,()=>runState().boss.hp===0&&runState().arch.visible))
  const [cx,cy,cz]=await a.evaluate(()=>runState().arch.position.toArray())
  await Promise.all([stand(b,cx+.81,cy,cz+.88),jumpToFlag(a)])
  await both(p=>wait(p,()=>RunCrew.room?.phase==='result'&&G.won))
  assert.match(await a.innerText('#runNext'),/下一關.*漫威總部/)
  await tap(a,'runBackRoom')
  await both(p=>wait(p,()=>RunCrew.room?.phase==='lobby'&&!HomeRun.active))
  await tap(a,'runStage')
  await a.tap('#runStagePicker button[data-course="20"]')
  await both(p=>wait(p,()=>RunCrew.room?.level===20))
  console.log('PASS 小叮噹 on two phones, shared 40 HP boss, flag unlock and next stage 漫威總部')
  await tap(a,'runStart')
  await both(p=>playing(p,20))
  assert.deepEqual(await both(p=>p.evaluate(()=>currentBase)),['infinity','infinity'])
  // Land on opposite edges of the same hidden platform. Only one phone
  // should receive its extra life, even when the contacts overlap.
  const parcel=await a.evaluate(()=>{
    const {obj,y,kind}=runState().bonus
    if(kind!=='life')throw Error('Expected an extra life here')
    return {x:obj.position.x,y,z:obj.position.z}
  })
  await both(p=>stand(p,parcel.x+(p===a ? .26 : -.26),parcel.y,parcel.z))
  await both(p=>wait(p,()=>runState().bonus.taken&&!runState().bonus.obj.visible))
  assert.deepEqual((await both(p=>p.evaluate(()=>runState().lives))).sort(),[3,4])
  await both(p=>p.evaluate(()=>{
    const r=runState()
    if(r.boss.hp!==100||r.arch.visible||!r.foes[2].armored)throw Error('Incorrect finale')
    r.team.crack(2,1) // retransmission must not instantly kill this ghost
    r.team.crack(2,1)
    r.team.bossHit()
  }))
  await both(p=>wait(p,()=>runState().foes[2].cracked===2&&runState().foes[2].obj.visible&&runState().boss.hp===98))
  await a.evaluate(()=>{runState().foes[2].obj.visible=false;RunCrew.kill(2)})
  await wait(b,()=>!runState().foes[2].obj.visible)
  await both(p=>p.evaluate(()=>{for(let i=0;i<24;i++)RunCrew.bossHit()}))
  await both(p=>wait(p,()=>runState().boss.hp===50&&!runState().arch.visible))
  await both(p=>p.evaluate(()=>{for(let i=0;i<25;i++)RunCrew.bossHit()}))
  await both(p=>wait(p,()=>runState().boss.hp===0&&runState().arch.visible))
  console.log('PASS shared armor, exclusive hidden reward and 100 HP boss unlocking the flag on both phones')
  const [gx,gy,gz]=await a.evaluate(()=>runState().arch.position.toArray())
  const [,lastContact]=await Promise.all([stand(b,gx+.27,gy,gz-.98),jumpToFlag(a)])
  await both(async p=>{
    await p.waitForSelector('#runFinale',{state:'visible',timeout:10000})
    assert.deepEqual(await p.evaluate(()=>[G.phase,G.won,RunCrew.room.phase,RunCrew.room.points,runState().score]),
      ['end',true,'result',lastContact,lastContact])
    await tap(p,'runFinaleSkip')
    await p.waitForSelector('#runFinale',{state:'detached'})
    assert(await p.isVisible('#runNext'))
  })
  assert(await b.isDisabled('#runNext'))
  assert(await b.isHidden('#runBackRoom'))
  assert(await a.isEnabled('#runNext'))
  assert.match(await a.innerText('#runNext'),/下一輪.*我家/)
  assert.deepEqual(await both(readSolo),solo)
  await tap(a,'runNext')
  await both(p=>playing(p,1))
  assert.deepEqual(await both(p=>p.evaluate(()=>[runState().score,!!$('runFinale')])),
    [[lastContact,false],[lastContact,false]])
  console.log('PASS co-op finale, independent skips, host-only next round, scores carried and solo saves untouched')
  await both(async p=>{await tap(p,'configBtn');await tap(p,'menuBack')})
  await wait(desk,()=>pcStatus().online===0&&pcStatus().rooms.length===0)
  assert.deepEqual(await both(readSolo),solo)
  console.log('PASS direct selection of all 20 stages, final map launch on two phones, no solo progress required')
}

async function run(){
  const errors=[],server=relay(errors)
  let host,browser
  try{
    await once(server,'listening')
    const broker='ws://127.0.0.1:'+server.address().port+'/mqtt'
    host=await boot({testKey,namespace,brokers:[broker],errors})
    await host.page.evaluate(()=>{window.RTCPeerConnection=undefined})
    await host.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await wait(host.page,()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const [a,b]=await Promise.all([
      phone(browser,broker,'Host',{width:390,height:675},errors),
      phone(browser,broker,'Guest',{width:320,height:510},errors)
    ])
    await test(host.page,a,b)
    assert.deepEqual(errors,[])
  }catch(e){
    if(errors.length)console.error(errors)
    throw e
  }finally{
    if(browser)await browser.close()
    if(host)await host.browser.close()
    for(const peer of server.clients)peer.terminate()
    server.close()
  }
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})
