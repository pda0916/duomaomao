// node tests/home-run-online.cjs
// Two isolated portrait touch browsers, a disposable desk and the local relay
// from room-rematch. Never enter the public room directory or use a live key.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,read,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const rules=process.argv.includes('--previous')?8:process.argv.includes('--v9')?9:
  process.argv.includes('--v10')?10:process.argv.includes('--v11')?11:process.argv.includes('--v12')?12:
  process.argv.includes('--v13')?13:14
const goal=rules>=12?120:20,arrival=rules>=12?96:16,healthScale=rules>=13?2:1

async function advertiseDesk(p){
  if(rules<14)await p.evaluate(runRules=>{
    const dir=campaignTransport.directory
    campaignTransport.directory=()=>({...dir(),runRules})
  },rules)
}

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
    .map(b=>Number(b.dataset.course))),Array.from({length:20},(_,i)=>i+1))
  assert.deepEqual(await cards.evaluateAll(buttons=>buttons.map(b=>{
    const n=Number(b.dataset.course),label=b.textContent.replace(/\s/g,'')
    return [n,b.classList.contains('sel'),b.getAttribute('aria-pressed'),
      b.querySelector('img')?.getAttribute('src')===HomeRun.courseThumb(n),
      label.includes(HomeRun.courseNames()[n-1].replace(/\s/g,'')),
      label.includes(String(n)),label.includes((2*[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10][n])+'隻小鬼')]
  })),Array.from({length:20},(_,i)=>[i+1,i+1===from,String(i+1===from),true,true,true,true]))
  await picker.locator('button[data-course="'+to+'"]').tap()
  await picker.waitFor({state:'hidden'})
  assert.equal(await trigger.getAttribute('aria-expanded'),'false')
  assert.equal(await trigger.evaluate(b=>b.value),String(to))
  assert(await p.evaluate(n=>document.getElementById('runStagePhoto').getAttribute('src')===HomeRun.courseThumb(n)&&
    document.getElementById('runStageName').textContent.includes(HomeRun.courseNames()[n-1])&&
    document.getElementById('runEnemies').textContent.includes(String(2*[0,3,4,5,6,7,7,7,7,8,8,8,8,9,9,9,9,9,9,10,10][n])),to))
  assert.equal(await pageTab(p,0).getAttribute('aria-pressed'),'true')
  assert.equal(await p.inputValue('#mpName'),name)
}
const wait=(p,fn,arg)=>p.waitForFunction(fn,arg,{timeout:23000,polling:65})
const readSolo=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('homeRun.course.')||k.startsWith('homeRun.tree1.'))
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
    if(file==='home-run-coop.js')body=body.replace('function correctPursuit(sample){','window.testCorrection=correctPursuit;function correctPursuit(sample){')
    return r.fulfill({contentType:'text/javascript',body})
  })
  // An existing solo record must not be consumed or replaced by co-op.
  await p.evaluate(()=>{
    localStorage.setItem('homeRun.course.1',JSON.stringify({won:false,stars:2}))
    localStorage.setItem('homeRun.tree1.1',JSON.stringify({won:false,stars:2}))
    localStorage.setItem('homeRun.team.highest','14')
  })
  await advertiseDesk(p)
  await coOp(p)
  return p
}

async function playing(p,level){
  await wait(p,level=>RunCrew.room?.phase==='play'&&G.phase==='play'&&runState()?.team&&
    !HomeRun.waiting&&runState().number===level&&runState().explore,level)
}
async function checkHeroes(a,b){
  await Promise.all([a,b].map(p=>wait(p,()=>{
    const other=RunCrew.room.people.find(v=>v.id!==RunCrew.room.me)
    return scene.getObjectByName('run-friend-'+other.id)?.getObjectByName('runHeroSuit')?.visible===false
  })))
  const [host,guest]=await Promise.all([a,b].map(p=>p.evaluate(()=>{
    const r=runState(),room=r.team.room,other=room.people.find(v=>v.id!==room.me)
    const peer=scene.getObjectByName('run-friend-'+other.id)
    // Compare the actual headgear, not just two identical roster snapshots.
    const gear=model=>model.getObjectByName('runHeroHat')?.children[0]?.geometry.attributes.position.count
    const hat=model=>model.getObjectByName('runHeroHat')?.visible
    // Compare the pixels on all six rendered surfaces, including the JPEG
    // and both sides' individual hands. Badges are hidden for custom suits.
    const suit=model=>{
      const pixels=[]
      model.traverse(o=>{
        const c=o.material?.map?.image
        if(c?.getContext)pixels.push([...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data].join(','))
      })
      return pixels.sort()
    }
    return {role:r.heroIndex,seat:r.team.heroIndex,mine:gear(player.head),peer:gear(peer),hat:hat(player.head),peerHat:hat(peer),
      suit:suit(player.group),peerSuit:suit(peer)}
  })))
  assert.deepEqual([host.role,host.seat,guest.role,guest.seat],[3,3,2,2])
  assert(host.mine>0&&guest.mine>0&&host.mine!==guest.mine)
  assert.deepEqual([host.peer,guest.peer],[guest.mine,host.mine])
  assert.deepEqual([host.hat,guest.hat,host.peerHat,guest.peerHat],[true,false,false,true])
  for(const phone of [host,guest])assert.equal(new Set(phone.suit).size,6)
  assert.notDeepEqual(host.suit,guest.suit)
  assert.deepEqual([host.peerSuit,guest.peerSuit],[guest.suit,host.suit])
}

// Stub only the studio UI in these no-GPU clients. Exercise the real first-use
// gate and save callback, including cancellation before a room exists.
async function setupDrawings(p){
  await p.evaluate(()=>{
    window.createRunPaintModel=()=>{}
    window.openRunStudio=options=>{window.pendingDrawing=options}
    window.saveDrawing=index=>{
      const c=document.createElement('canvas')
      c.width=c.height=256
      const ctx=c.getContext('2d')
      const base=runSoloData.name==='Guest'?0xb01430:0x146cb0
      const color=i=>'#'+(base+(index<<12)+i*3).toString(16)
      ctx.fillStyle=color(0)
      ctx.fillRect(0,0,c.width,c.height)
      const art={head:c.toDataURL('image/jpeg',.88)}
      ;['torso','armL','armR','legL','legR'].forEach((key,i)=>art[key]=color(i+1)+'@7f7f7f')
      if(index===3)art.hat=true
      playerBook.saveHeroArt(index,art)
    }
  })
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
        if(msg.op==='getArt'&&window.delayPeerDrawing)return true
        if(msg.op==='art')window.drawingUploads=(window.drawingUploads||0)+1
        if(window.dropMove&&msg.op==='move'){
          window.dropMove=false
          return true
        }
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
  if(rules>=10)await holdClaim(a,'star',6)
  await holdClaim(b,'ammo',1)
  // A previous selection without a drawing must still gate room creation and joining.
  const previousHero=(p,index)=>p.evaluate(i=>{
    // Resolve the edited nickname before restoring its saved selection.
    $("mpName").blur()
    mpEnsureName()
    runHeroes.select(i)
  },index)
  await both(setupDrawings)
  await Promise.all([previousHero(a,1),previousHero(b,0)])
  await tap(a,'runCreate')
  await wait(a,()=>window.pendingDrawing?.index===1&&!RunCrew.connected)
  await a.evaluate(()=>{
    window.pendingDrawing=null
    saveDrawing(1);saveDrawing(3)
  })
  assert.equal(await a.evaluate(()=>RunCrew.connected),false,'Saving after cancelling must not create a room')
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
  await wait(b,()=>window.pendingDrawing?.index===0&&!RunCrew.connected)
  await b.evaluate(()=>{
    window.delayPeerDrawing=true
    saveDrawing(2);saveDrawing(3);runHeroes.select(3)
    window.pendingDrawing.next()
    window.pendingDrawing=null
  })
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2))
  for(const p of [a,b])assert((await p.innerText('#runWaitingRoom .gameGoal')).includes(' '+goal+' 顆星'))
  const others=await b.evaluate(()=>RunCrew.room)
  assert.equal(others.host,me)
  assert.notEqual(others.me,me)
  assert.deepEqual(others.people.map(e=>e.name),['Host','Guest'])
  assert.deepEqual(others.people.map(e=>e.hero),[1,3])
  await wait(desk,()=>pcStatus().rooms.some(r=>r.mode==='adventure'&&r.people===2))
  await both(p=>joinedCard(p,code,'Host','我家',2))
  assert.equal(await b.inputValue('#mpName'),'Guest')
  // 星寶 leads while 跳跳 can still lose lives and enter spectator mode.
  // Tapping a card in the waiting room opens the studio for that character.
  async function confirmHero(p,index){
    await p.tap('#runHeroes button[data-hero="'+index+'"]')
    await p.waitForFunction(i=>window.pendingDrawing?.index===i,index)
    await p.evaluate(()=>{
      runHeroes.select(window.pendingDrawing.index)
      window.pendingDrawing=null
    })
  }
  await Promise.all([confirmHero(a,3),confirmHero(b,2)])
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
  // A guest may have a notice open when the host starts playing.
  const notice=b.locator('#roomNotice[open]')
  await pageTab(b,1).tap()
  await notice.waitFor({timeout:3000})
  assert.match(await notice.locator('p').innerText(),/切換分頁/)
  await b.touchscreen.tap(8,8)
  await notice.waitFor({state:'hidden',timeout:2000})
  assert.equal(await pageTab(b,0).getAttribute('aria-pressed'),'true')
  await b.tap('#gameShelf [data-game=hide]')
  await notice.waitFor({timeout:3000})
  assert.match(await notice.locator('p').innerText(),/切換遊戲/)
  assert.equal(await notice.locator('#roomNoticeCode').innerText(),'#'+code)
  assert.equal(await b.getAttribute('#adventureEntry','aria-pressed'),'true')
  await tap(a,'runStart')
  await both(p=>playing(p,1))
  assert(!await notice.isVisible())
  console.log('PASS room notice stays in co-op, dismisses on backdrop and closes at game start')
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().lives)),[3,3])
  console.log('PASS automatic adventure listing and tap to join, 390×675 and 320×510 portrait touch, two ready players')

  // Inspect the other phone's rendered replica, not only the sent position.
  await Promise.all([separated(a,others.me),separated(b,me)])
  assert(await b.evaluate(id=>{
    window.delayPeerDrawing=false
    const peer=scene.getObjectByName('run-friend-'+id)
    return peer.getObjectByName('runHeroSuit').visible&&!peer.getObjectByName('runHeroHat').visible
  },me))
  await checkHeroes(a,b)
  const uploads=await both(p=>p.evaluate(()=>window.drawingUploads))
  console.log('PASS first-use drawing, cancelled creation, tap to join, six teammate textures and optional hats after a lost reply')
  const quick=process.argv.includes('--home')
  const roster=async p=>p.evaluate(()=>{
    const r=runState()
    return {
      stars:r.markers,seed:r.team.seed,enhanced:r.enhanced,secret:r.journey?.gates,
      bonus:r.bonus.kind,loot:r.pickups.map(k=>[k.kind,k.obj.position.x,k.obj.position.z]),
      foes:r.foes.map(f=>[f.kind,f.x,f.z]),boss:r.boss?.max
    }
  })
  async function layout(){
    const [x,y]=await both(roster)
    assert(x.enhanced&&y.enhanced&&x.secret.length===2&&y.secret.length===2)
    assert.equal(x.stars.length,goal)
    assert.deepEqual(await both(p=>p.evaluate(()=>[runState().goal,RunCrew.starGoal])),[[goal,goal],[goal,goal]])
    assert.equal(x.foes.length,await a.evaluate(()=>runPatrolCount(runState().number)))
    assert.equal(x.loot.length,await a.evaluate(()=>RunCrew.maxAmmo))
    assert.deepEqual(x,y,'All clients must see identical pickups, stars, ghosts and bosses')
    assert.deepEqual(await both(p=>p.evaluate(()=>RunCrew.strongBoss)),[rules>=13,rules>=13])
    assert.deepEqual(await both(p=>p.evaluate(()=>RunCrew.clearGates)),[rules>=14,rules>=14])
    if(rules>=14)for(const [gx,gy,gz] of x.secret)for(const [sx,sy,sz] of x.stars){
      assert(Math.abs(sy-.3-gy)>1.2||Math.hypot(sx-gx,sz-gz)>=2.8-1e-6,
        'A co-op star is too close to a secret passage')
    }
    assert.equal(x.boss,await a.evaluate(()=>runGuardians[runState().number].legacyMax)*healthScale)
    if(rules>=13)await both(async p=>assert(await p.evaluate(()=>{
      // Either seat may choose 小白, including after changing hosts.
      const r=runState(),pos=playerPos
      return !r.stars&&r.markers.every(([x,y,z])=>Math.abs(y-pos.y-.3)>.5||Math.hypot(x-pos.x,z-pos.z)>2)
    }),'A co-op spawn is within automatic star pickup range'))
    return x.seed
  }
  async function take(p,kind,index){
    await p.evaluate(([kind,index])=>RunCrew.take(kind,index),[kind,index])
    await both(c=>wait(c,([kind,index])=>{
      const r=runState()
      const item=kind==='star'?r.items[index]:kind==='ammo'?r.pickups[index]:r.bonus
      return item.taken&&(kind!=='star'||!item.obj.visible)
    },[kind,index]))
  }
  async function gather(stopAt,fromEnd=false){
    const guestOut=await b.evaluate(()=>runState().fallen)
    // Send short runs of consecutive pickups, alternating ownership. Wait
    // for both phones (including spectators) before the next run.
    for(let i=0;i<stopAt;i+=6){
      const ids=Array.from({length:Math.min(stopAt-i,6)},(_,k)=>fromEnd?goal-1-i-k:i+k)
      await Promise.all((guestOut?[a]:[a,b]).map((p,seat)=>p.evaluate(ids=>{
        for(const i of ids)if(!runState().items[i].taken)RunCrew.take('star',i)
      },ids.filter(i=>guestOut||i%2===seat))))
      await both(p=>wait(p,ids=>ids.every(i=>runState().items[i].taken&&!runState().items[i].obj.visible),ids))
    }
  }
  async function victory(){
    await gather(goal)
    await both(p=>wait(p,()=>RunCrew.room?.phase==='result'&&G.phase==='end'&&G.won))
    await both(p=>p.waitForSelector('#endWrap:not(.hidden)'))
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().stars)),[goal,goal])
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().items.filter(i=>i.taken&&!i.obj.visible).length)),[goal,goal])
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().score)),[1000,1000])
    assert(await b.isDisabled('#runNext'))
    await a.waitForTimeout(690)
  }
  assert.equal(await a.evaluate(()=>RunCrew.room.rules),rules)
  const initial=await layout()
  assert(await a.isVisible('#btnClimb')&&await b.isVisible('#btnJump'))
  await wait(a,()=>RunCrew.roamPlayers().length===2)
  await both(p=>p.evaluate(()=>{runState().immunity=999}))
  // Assign the two water guns before the movement test. Either kitchen
  // path can otherwise cross the second, randomly positioned gun.
  await take(a,'ammo',0)
  await take(b,'ammo',2)
  await both(p=>wait(p,()=>runState().ammo===60&&!runState().unarmed))
  // Run on the real kitchen floor. Even at > 8 m separation a walk
  // must not be clamped by the old shared-camera leash.
  await Promise.all([stand(a,.85,0,4.24),stand(b,-1.46,0,-4.2)])
  await both(p=>wait(p,()=>{
    const positions=RunCrew.roamPlayers()
    return positions.length===2&&positions[0].distanceTo(positions[1])>8
  }))
  assert(await a.evaluate(()=>{
    const z=playerPos.z
    for(let i=0;i<12;i++)if(RunCrew.step(0,.025)!==1)return false
    return playerPos.z>z+.25&&!runState().limited
  }))
  // Both phones can ask for the same pickup. The desk grants it once.
  await both(p=>p.evaluate(()=>{RunCrew.take('star',6);RunCrew.take('ammo',1)}))
  await both(p=>wait(p,()=>runState().items[6].taken&&!runState().items[6].obj.visible&&runState().pickups[1].taken))
  if(rules>=10)await a.evaluate(()=>window.releaseClaim())
  await b.evaluate(()=>window.releaseClaim())
  await both(p=>wait(p,()=>runState().ammo===60&&!runState().unarmed))
  await take(b,'bonus',0)
  await both(p=>wait(p,()=>runState().stars===runState().items.filter(i=>i.taken).length))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().treasure)),[false,true])
  await a.evaluate(()=>{runState().foes[0].obj.visible=false;RunCrew.kill(0)})
  await wait(b,()=>!runState().foes[0].obj.visible)
  // Ignore the first extra kill update on a legacy connection. The next
  // regular movement sample must still retire the same opponent on both sides.
  await b.evaluate(drop=>{
    window.dropMove=drop
    runState().foes[5].obj.visible=false;RunCrew.kill(5)
  },rules<10)
  await wait(a,()=>!runState().foes[5].obj.visible)
  assert.equal(await b.evaluate(()=>window.dropMove),false)
  console.log('PASS free movement >8m apart, identical stage seed and random picks, contested star, chest, ghost')
  await both(p=>p.evaluate(()=>RunCrew.take('star',18)))
  await both(p=>wait(p,()=>runState().items[18].taken))
  await gather(10)
  await both(p=>wait(p,()=>runState().stars>=11&&runState().stars===runState().items.filter(i=>i.taken).length))
  const collected=p=>p.evaluate(()=>runState().items.flatMap((item,i)=>item.taken?[i]:[]))
  const beforeContact=await collected(a)
  assert.deepEqual(await collected(b),beforeContact)
  // Replay contacts on the real patrol route. A guest can respawn without
  // losing shared progress, then spectate while the host finishes alone.
  async function contact(lastLife){
    await b.evaluate(lastLife=>{
      const r=runState(),f=r.foes.find(f=>f.obj.visible&&!f.faded)
      r.lives=lastLife?1:2
      r.immunity=r.shieldUntil=r.freezeUntil=r.magnetUntil=0
      playerPos.copy(f.obj.position);player.group.position.copy(playerPos)
      r.floor=r.prevY=playerPos.y
      G.grounded=true;G.climb=G.airJump=false
      moveVel.x=moveVel.z=G.vy=0
    },lastLife)
  }
  await contact(false)
  await wait(b,()=>runState().lives===1&&!runState().loss&&runState().immunity>0)
  // A ghost may pass right over an uncollected star. Check every saved ID,
  // allowing a legitimate new pickup at the point of contact.
  const afterContact=await collected(b)
  assert(beforeContact.every(i=>afterContact.includes(i)))
  await both(p=>wait(p,ids=>runState().stars===ids.length&&ids.every(i=>runState().items[i].taken),afterContact))
  await contact(true)
  await both(p=>wait(p,id=>RunCrew.room.out.includes(id)&&RunCrew.roamPlayers().length===1,others.me))
  assert(await b.evaluate(()=>runState().fallen&&runState().waiting))
  await a.evaluate(()=>{runState().foes[4].obj.visible=false;RunCrew.kill(4)})
  await wait(b,()=>!runState().foes[4].obj.visible)
  console.log('PASS v'+rules+' 60-shot pickup and doubled patrol removals for host, guest and spectator')
  await take(a,'star',19)
  await victory()
  assert.deepEqual(await both(p=>p.evaluate(()=>window.drawingUploads)),uploads,'Movement and pickups must never resend art')
  assert.deepEqual(await both(readSolo),solo)
  if(quick)return
  await tap(a,'runNext')
  await wait(b,()=>!!window.releaseOffice)
  await both(p=>wait(p,()=>RunCrew.room?.phase==='loading'&&HomeRun.waiting))
  assert.deepEqual(await both(frozenAmmo),[60,60])
  await b.evaluate(()=>window.releaseOffice())
  await both(p=>playing(p,2))
  await Promise.all([separated(a,others.me),separated(b,me)])
  await checkHeroes(a,b)
  await both(p=>wait(p,()=>runState().lives>0&&runState().ammo===60&&runState().stars===0&&!runState().fallen))
  await both(p=>wait(p,()=>runState().foes.every(f=>f.obj.visible)))
  console.log('PASS ghost contact, respawn, spectator, revived guest, independent ammo through loading')
  // A delayed pursuit from an older host used to snap the ghost onto a guest.
  const atDoor=await both(p=>p.evaluate(()=>runState().lives))
  await both(p=>wait(p,()=>runState().time>4))
  await both(async p=>assert(await p.evaluate(()=>{
    const r=runState(),red=r.foes.find(f=>f.kind==='chase'),pos=red.obj.position
    const before=pos.clone(),[x,y,z]=r.checkpoint
    testCorrection([red.index,...playerPos.toArray().map(c=>Math.round(c*100))])
    return pos.equals(before)&&!r.loss&&!r.fallen&&
      Math.hypot(playerPos.x-x,playerPos.z-z)<1.2&&r.foes.every(f=>{
        const v=f.obj.position
        return Math.abs(v.y-y)>=1||Math.hypot(v.x-x,v.z-z)>=1.8
      })
  })))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().lives)),atDoor)
  console.log('PASS both Office spawn seats after immunity and stale red ghost correction')
  assert.notEqual(await layout(),initial)
  await victoryWithCarry()
  async function victoryWithCarry(){
    await both(p=>p.evaluate(()=>{runState().immunity=999}))
    await gather(arrival)
    const officeHP=26*healthScale
    await both(p=>wait(p,max=>runState().boss?.active&&runState().boss.hp===max,officeHP))
    // A late pursuit packet during a jump must not move the marked impact.
    // The same correction must still work after the animation finishes.
    await both(async p=>assert(await p.evaluate(()=>{
      const b=runState().boss,pos=b.obj.position,before=pos.clone(),show=b.show
      const sample=[-1,Math.round(pos.x*100),Math.round(pos.y*100)+125,Math.round(pos.z*100)]
      try{
        b.show={group:{visible:true}}
        testCorrection(sample)
        if(!pos.equals(before))return false
        b.show.group.visible=false
        testCorrection(sample)
        return pos.distanceTo(before)>1
      }finally{
        b.show=show
        pos.copy(before)
      }
    })))
    const lives=await both(p=>p.evaluate(()=>runState().lives))
    // On older desks the second stage has no boss. Drop one guest hit
    // update and require a subsequent pose to catch the host up.
    await b.evaluate(drop=>{window.dropMove=drop;RunCrew.bossHit()},rules<11)
    await both(p=>wait(p,max=>runState().boss.hp===max-1,officeHP))
    await both(p=>p.evaluate(max=>{for(let i=0;i<max/2-1;i++)RunCrew.bossHit()},officeHP))
    await both(p=>wait(p,()=>runState().boss.hp===1))
    await both(p=>p.evaluate(()=>RunCrew.bossHit()))
    await both(p=>wait(p,()=>runState().boss.hp===0&&!runState().boss.active))
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().lives)),lives.map(n=>n+1))
    console.log('PASS v'+rules+' two shooters, new office guardian, shared damage, one life reward')
    await gather(goal)
    await both(p=>wait(p,n=>G.phase==='end'&&G.won&&runState().stars===n,goal))
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().score)),[2000,2000])
    await a.waitForTimeout(900)
    await tap(a,'runBackRoom')
    await both(p=>wait(p,()=>RunCrew.room?.phase==='lobby'))
  }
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
  console.log('PASS next stage, return to waiting room, host succession and cleanup')
  assert.deepEqual(await both(p=>p.evaluate(()=>[localStorage.getItem('homeRun.team.highest'),
    localStorage.getItem('homeRun.team.highest.v7')])),[['14','15'],['14','15']])

  // Skipping straight to the final map must not require solo clears, nor
  // unlock anything in the solo save for either the host or their guest.
  await advertiseDesk(a)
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
  await tap(a,'runStart')
  await both(p=>playing(p,20))
  const finale=await layout()
  await both(p=>p.evaluate(()=>{runState().immunity=999}))
  await a.evaluate(()=>{runState().foes[19].obj.visible=false;RunCrew.kill(19)})
  await wait(b,()=>!runState().foes[19].obj.visible)
  // Start with high IDs to check arbitrary collection order on old desks.
  await gather(arrival-1,true)
  await both(p=>wait(p,n=>runState().stars===n&&!runState().boss.active,arrival-1))
  await take(a,'star',goal-arrival)
  await both(p=>wait(p,()=>runState().boss?.active))
  await a.evaluate(()=>RunCrew.bossHit())
  await both(p=>wait(p,max=>runState().boss.hp===max-1,80*healthScale))
  await victory()
  await both(async p=>{
    await p.waitForSelector('#runFinale',{state:'visible',timeout:10000})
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
  assert.notEqual(await layout(),finale)
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().score)),[1000,1000])
  await both(async p=>{await tap(p,'configBtn');await tap(p,'menuBack')})
  await wait(desk,()=>pcStatus().online===0&&pcStatus().rooms.length===0)
  assert.deepEqual(await both(readSolo),solo)
  console.log('PASS shared '+goal+'-star victory, '+arrival+'-star boss, gated loading, optional boss and carry to 1-1')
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
