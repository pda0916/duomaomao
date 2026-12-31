// node tests/home-run-online.cjs
// Two isolated portrait touch browsers, a disposable desk and the local relay
// from room-rematch. Never enter the public room directory or use a live key.
const assert=require('node:assert/strict')
const path=require('node:path')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const {boot,read,args}=require('../server/run.cjs')
const {testKey,namespace,relay,mobile}=require('./room-rematch.cjs')
const rules=16,goal=120,legacyArrival=96,healthScale=2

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
  const atJunction=await p.evaluate(()=>!HomeRun.assistEntry())
  assert.equal(await p.isDisabled('#runCreate'),joined||atJunction)
  assert.equal(await p.locator('#runOnline .runHostSetup').count(),joined?0:1)
  assert.equal(await p.locator('#runOnline #runStage').count(),1)
  assert.equal(await p.locator((joined?'#runWaitingRoom':'.runHostSetup')+' #runStage').count(),1)
  assert.match(await p.innerText('#runOnline .runFind .roomHeading'),/加入朋友的房間/)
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
  await tap(p,'xbCoop')
  await p.waitForSelector('#runCreate')
  await wait(p,()=>!!pcDirectory)
  await roomControls(p)
  assert.equal(await p.innerText('#runHostTitle'),'我的進度')
  assert.equal(await p.innerText('#runCreate'),'邀請好友幫忙')
  assert(await p.evaluate(()=>{
    const host=document.querySelector('.runHostSetup')
    return host.contains($('runStage'))&&host.contains($('runCreate'))&&
      $('runStage').getBoundingClientRect().bottom<=$('runCreate').getBoundingClientRect().top&&
      $('runCreate').getBoundingClientRect().bottom<=$('runRoomList').getBoundingClientRect().top
  }))
  assert.equal(await pageTab(p,0).getAttribute('aria-pressed'),'true')
  assert(await pageTab(p,1).isHidden())
  assert(await pageTab(p,2).isHidden())
  await fixedStage(p)
  assert.equal(await p.locator('#runOnline :is(#runJoinCode,#runJoin,input[inputmode="numeric"])').count(),0)
  assert.doesNotMatch(await p.textContent('#runOnline'),/用房號加入|四位房號/)
}
async function fixedStage(p){
  assert.equal(await p.locator('#runStagePicker,#runOnline select,#runOnline [data-course],#runMapList [data-course]').count(),0)
  assert(await p.evaluate(()=>{
    const node=$('runStage'),n=RunCrew.room?.level??runSoloData.progress().n
    return node.tagName==='DIV'&&!node.onclick&&!node.querySelector('button')&&
      $('runStagePhoto').getAttribute('src')===HomeRun.courseThumb(n)&&
      $('runStageName').textContent.includes(HomeRun.courseNames()[n-1])
  }))
}

// The launcher and the co-op lobby must both follow the same solo save.
// Seed an unfinished stage via the real data API, not by overriding the
// room's stage or changing what the desk reports to its two clients.
async function setTrail(p,level,seed,bits='0'.repeat(30),keys=0,boss=false){
  await p.evaluate(({level,seed,bits,keys,boss})=>{
    for(let i=1;i<level;i++)if(!runSoloData.read(i).won)
      runSoloData.save({won:true,stars:36,bestFlag:0,treasure:false,...(i===1?{homeRoutes:3}:{})},i,false)
    runSoloData.remember(level,null)
    runSoloData.saveTrail(level,{seed,bits,keys,boss,at:Date.now(),done:false,elapsed:7})
    document.dispatchEvent(new Event('runprogresschange'))
  },{level,seed,bits,keys,boss})
  assert.equal(await p.evaluate(()=>HomeRun.assistEntry()?.level),level)
}
const wait=(p,fn,arg)=>p.waitForFunction(fn,arg,{timeout:23000,polling:65})
const readSolo=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('homeRun.course.')||k.startsWith('homeRun.tree1.'))
  .sort().map(k=>[k,localStorage.getItem(k)]))

async function phone(browser,broker,name,viewport,errors){
  const p=await mobile(browser,broker,name,viewport,errors)
  await p.emulateMedia({reducedMotion:'no-preference'})
  // mobile() also serves legacy room tests with the fallback lobby. Opt
  // these two clients into the real launcher on a clean local navigation.
  for(const file of ['xiaobai-home.js','xiaobai-home.css','assets/xiaobai-menu.webp'])
    await p.route('https://localhost/'+file+'*',r=>r.fulfill({path:path.resolve(__dirname,'..',file)}))
  await p.evaluate(name=>localStorage.setItem('homeRun.hero.'+name,'0'),name)
  await p.reload({timeout:45000})
  await p.waitForSelector('#xbCoop')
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
  // Legacy course and team records must not override campaign progress.
  await p.evaluate(()=>{
    localStorage.setItem('homeRun.course.1',JSON.stringify({won:false,stars:2}))
    localStorage.setItem('homeRun.tree1.1',JSON.stringify({won:false,stars:2}))
    localStorage.setItem('homeRun.team.highest','14')
  })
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

// Detect unwanted studio openings. Co-op must allow both default and painted heroes.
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

async function selectHero(p,index){
  const button=p.locator('#runHeroCards button[data-hero="'+index+'"]')
  await button.tap()
  assert.equal(await button.getAttribute('aria-pressed'),'true')
  assert(await p.evaluate(i=>runHeroes.index===i&&!window.pendingDrawing&&!$('runStudio')?.open,index))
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
    // This race is only staged during the first assist. Later rooms use
    // fresh links and must never hold the same star for a second time.
    let held=true
    RunLink.connect=(...args)=>{
      const link=connect(...args),send=link.send
      link.send=(msg,motion)=>{
        if(msg.op==='getArt'&&window.delayPeerDrawing)return true
        if(msg.op==='art')window.drawingUploads=(window.drawingUploads||0)+1
        if(msg.op==='take'&&msg.kind==='key'&&window.dropKey){window.dropKey=false;return true}
        if(msg.op==='win'&&window.dropWin){window.dropWin=false;return true}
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
    window.copiedInvite=window.sharedInvite=null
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
  // A helper with a different personal stage must use the host's course.
  await setTrail(b,3,504,'f'+'0'.repeat(29),1)
  await fixedStage(b)
  assert.equal(await b.innerText('#runStageAction'),'鑰匙 1/3')
  const guestSolo=await readSolo(b)
  await a.evaluate(()=>{
    const directory=campaignTransport.directory
    const old={code:'4321',hostName:'Legacy',rules:14,level:3,players:1,invite:'0123456789abcdef'}
    campaignTransport.directory=()=>({...directory(),runs:[old],at:Date.now()})
    RunCrew.refreshRooms()
    campaignTransport.directory=directory
  })
  assert.equal(await a.locator('#runRoomList .mpRoomCard').count(),0,'Free-choice rooms must not be joinable')
  // Resolve a deliberately held progress lookup after leaving. No late
  // create request is allowed to pull the player out of the launcher.
  await a.evaluate(()=>{
    const lookup=playerBook.awaitProgress
    playerBook.awaitProgress=()=>new Promise(done=>{
      window.resumeLookup=()=>{playerBook.awaitProgress=lookup;done()}
    })
  })
  await tap(a,'runCreate')
  await wait(a,()=>!!window.resumeLookup)
  assert(await a.isDisabled('#runCreate'))
  await tap(a,'xbBack')
  await a.evaluate(()=>window.resumeLookup())
  await a.waitForSelector('#xbCoop')
  assert(!await a.evaluate(()=>RunCrew.connected))
  await coOp(a)
  await fixedStage(a)
  console.log('PASS fixed solo progress, filtered legacy rooms, cancellable pre-flight sync')
  await holdClaim(a,'star',6)
  await holdClaim(b,'ammo',1)
  // Create and join with plain outfits, then switch to saved paintings in the room.
  await both(p=>p.evaluate(()=>{$('mpName').blur();mpEnsureName()}))
  await both(setupDrawings)
  await a.evaluate(()=>saveDrawing(3))
  await b.evaluate(()=>{window.delayPeerDrawing=true;saveDrawing(2)})
  await Promise.all([selectHero(a,1),selectHero(b,0)])
  await both(async p=>assert(await p.evaluate(()=>!playerBook.readHeroArt(runHeroes.index))))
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
  await card.tap()
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2))
  await both(async p=>{
    assert(await p.evaluate(()=>!window.pendingDrawing&&!$('runStudio')?.open))
    assert(await p.evaluate(()=>RunCrew.sharedKeys&&RunCrew.assist))
    const text=await p.innerText('#runWaitingRoom .gameGoal')
    assert.match(text,/3 把鑰匙.*魔王.*密道.*房主/)
  })
  const others=await b.evaluate(()=>RunCrew.room)
  assert.equal(others.host,me)
  assert.notEqual(others.me,me)
  assert.deepEqual(others.people.map(e=>e.name),['Host','Guest'])
  assert.deepEqual(others.people.map(e=>e.hero),[1,0])
  await wait(desk,()=>pcStatus().rooms.some(r=>r.mode==='adventure'&&r.people===2))
  await both(p=>joinedCard(p,code,'Host','我家',2))
  assert.equal(await b.inputValue('#mpName'),'Guest')
  // 星寶 leads while 跳跳 can still lose lives and enter spectator mode.
  await Promise.all([selectHero(a,3),selectHero(b,2)])
  await both(p=>wait(p,()=>[3,2].every((hero,i)=>
    RunCrew.room?.people[i]?.hero===hero&&
    document.querySelectorAll('#runPlayers .runPlayer')[i]?.innerText.includes(window.runHeroes.list[hero].name))))
  await both(fixedStage)
  assert.deepEqual(await both(p=>p.evaluate(()=>RunCrew.assistOwner)),[true,false])
  assert.equal(others.ownerId,me)
  assert.equal(others.level,1)
  assert.equal(await b.innerText('#runStageAction'),'房主進度')
  assert.match(await b.innerText('#runEnemies'),/Host/)
  console.log('PASS joined phones share the host stage and only the owner may update it')
  // A guest may have a notice open when the host starts playing.
  const notice=b.locator('#roomNotice[open]')
  assert(await pageTab(b,2).isHidden())
  await pageTab(b,3).tap()
  await b.waitForSelector('#lobbyHub')
  await pageTab(b,0).tap()
  await b.waitForSelector('#runWaitingRoom')
  assert.equal(await pageTab(b,0).getAttribute('aria-pressed'),'true')
  await tap(b,'xbBack')
  await notice.waitFor({timeout:3000})
  assert.match(await notice.locator('p').innerText(),/回到首頁/)
  assert.equal(await notice.locator('#roomNoticeCode').innerText(),'#'+code)
  assert.equal(await b.getAttribute('#adventureEntry','aria-pressed'),'true')
  await tap(a,'runStart')
  await both(p=>playing(p,1))
  assert(!await notice.isVisible())
  console.log('PASS records preserve room membership and exit notice closes at game start')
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
  console.log('PASS unpainted heroes can host and join, waiting-room selection syncs six textures and hats after a lost reply')
  const quick=process.argv.includes('--home')
  const roster=async p=>p.evaluate(()=>{
    const r=runState()
    return {
      stars:r.markers,seed:r.team.seed,enhanced:r.enhanced,secret:r.journey?.gates,
      bonus:r.bonus.kind,loot:r.pickups.map(k=>[k.kind,k.obj.position.x,k.obj.position.z]),
      foes:r.foes.map(f=>[f.kind,f.x,f.z]),boss:r.boss?.max
    }
  })
  async function layout(stars=0,keys=0){
    // Measure the visible widgets, including their background and padding,
    // in both the full and the toolbar-constrained portrait viewport.
    await both(async p=>{
      const overlap=await p.evaluate(()=>{
        const ids=['runHearts','runStars','gateGuide']
        const rects=ids.map(id=>$(id).getBoundingClientRect())
        return ids.filter((id,i)=>{
          const r=rects[i]
          return !r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||
            rects.some((s,j)=>i!==j&&r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top)
        })
      })
      assert.deepEqual(overlap,[],'Clipped or overlapping life, star and team key indicators')
    })

    const [x,y]=await both(roster)
    assert(x.enhanced&&y.enhanced&&x.secret.length===0&&y.secret.length===0)
    assert.equal(x.stars.length,goal)
    assert.deepEqual(await both(p=>p.evaluate(()=>[runState().goal,RunCrew.starGoal])),[[goal,goal],[goal,goal]])
    assert.equal(x.foes.length,await a.evaluate(()=>runPatrolCount(runState().number)))
    assert.equal(x.loot.length,await a.evaluate(()=>RunCrew.maxAmmo))
    assert.deepEqual(x,y,'All clients must see identical pickups, stars, ghosts and bosses')
    await both(async p=>{
      assert(await p.evaluate(()=>RunCrew.strongBoss&&RunCrew.clearGates&&RunCrew.assist&&RunCrew.bossGate&&runState().sharedKeys))
      assert.equal(await p.evaluate(()=>runState().journey.count),keys)
      assert((await p.innerText('#gateGuide')).includes('全隊 '+keys+'/3'))
    })
    assert.equal(x.boss,await a.evaluate(()=>runGuardians[runState().number].legacyMax)*healthScale)
    await both(async p=>assert(await p.evaluate(stars=>{
      // Either seat may choose 小白, including after changing hosts.
      const r=runState(),pos=playerPos
      return r.stars===stars&&r.markers.every(([x,y,z])=>Math.abs(y-pos.y-.3)>.5||Math.hypot(x-pos.x,z-pos.z)>.9)
    },stars),'A co-op spawn has changed the saved stars or is in automatic pickup range'))
    return x.seed
  }
  async function take(p,kind,index){
    await p.evaluate(([kind,index])=>RunCrew.take(kind,index),[kind,index])
    await both(c=>wait(c,([kind,index])=>{
      const r=runState()
      const item=kind==='star'?r.items[index]:kind==='ammo'?r.pickups[index]:kind==='key'?r.journey.keys[index]:r.bonus
      return item.taken&&(!['star','key'].includes(kind)||!item.obj.visible)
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
  async function throughGate(runner){
    // Both the full-star route and the early exit must wait for a real gate
    // crossing. The arriving runner can be either the guest or the host.
    await both(async p=>assert(await p.evaluate(()=>G.phase==='play'&&!G.won&&RunCrew.room.phase==='play')))
    await both(async p=>{
      assert.equal(await p.evaluate(()=>runState().journey.count),3)
      assert.equal(await p.evaluate(()=>RunCrew.room.phase),'play')
      assert.equal(await p.evaluate(()=>runState().boss.hp),0)
      assert.deepEqual(await p.evaluate(()=>runState().journey.gates),[await p.evaluate(()=>RunCrew.room.gate)])
    })
    assert.match(await runner.innerText('#gateGuide'),/全隊 3\/3\s+密道開啟/)
    const id=await runner.evaluate(()=>RunCrew.room.me)
    await stand(runner,...await runner.evaluate(()=>runState().journey.gates[0]))
    await both(p=>wait(p,()=>RunCrew.room?.phase==='result'&&G.phase==='end'&&G.won))
    await both(async p=>{
      const room=await p.evaluate(()=>RunCrew.room)
      assert.equal(room.winner,id)
      assert.deepEqual(room.taken.filter(t=>t.kind==='key').map(t=>t.index).sort(),[0,1,2])
    })
  }
  async function victory(){
    await gather(goal)
    await both(async p=>assert(await p.evaluate(()=>!runState().boss.active&&runState().journey.gates.length===0),
      'A full star trail cannot trigger the boss or unlock the passage'))
    for(const index of [0,1,2])await take(a,'key',index)
    await both(p=>wait(p,()=>runState().boss.active&&runState().journey.gates.length===0))
    assert.match(await a.innerText('#gateGuide'),/全隊 3\/3\s+打魔王/)
    const max=await a.evaluate(()=>runState().boss.max)
    for(let hp=max;hp>0;hp-=20){
      await a.evaluate(count=>{for(let n=0;n<count;n++)RunCrew.bossHit()},Math.min(hp,20))
      await both(p=>wait(p,remain=>runState().boss.hp===remain,Math.max(0,hp-20)))
    }
    await throughGate(a)
    await both(p=>wait(p,()=>RunCrew.room?.phase==='result'&&G.phase==='end'&&G.won))
    await both(p=>p.waitForSelector('#endWrap:not(.hidden)'))
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().stars)),[goal,goal])
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().items.filter(i=>i.taken&&!i.obj.visible).length)),[goal,goal])
    await both(async p=>assert(await p.evaluate(()=>runState().score>=1000)))
    await a.waitForTimeout(690)
  }
  assert.equal(await a.evaluate(()=>RunCrew.room.rules),rules)
  await layout()
  assert(await a.isVisible('#btnClimb')&&await b.isVisible('#btnJump'))
  await wait(a,()=>RunCrew.roamPlayers().length===2)
  await both(p=>p.evaluate(()=>{runState().immunity=999}))
  {
    await b.evaluate(()=>{window.dropKey=true})
    await take(b,'key',1)
    assert.equal(await b.evaluate(()=>window.dropKey),false)
    await both(p=>p.evaluate(()=>{RunCrew.take('key',0);RunCrew.take('key',0)}))
    await both(p=>wait(p,()=>runState().journey.count===2&&!runState().journey.keys[0].obj.visible))
    for(const p of [a,b])assert.match(await p.innerText('#gateGuide'),/全隊 2\/3\s+還缺 1 把/)
    console.log('PASS shared keys recover a lost claim and count competing touches once')
  }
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
  await a.evaluate(()=>window.releaseClaim())
  await b.evaluate(()=>window.releaseClaim())
  await both(p=>wait(p,()=>runState().ammo===60&&!runState().unarmed))
  await take(b,'bonus',0)
  await both(p=>wait(p,()=>runState().stars===runState().items.filter(i=>i.taken).length))
  assert.deepEqual(await both(p=>p.evaluate(()=>runState().treasure)),[false,true])
  await a.evaluate(()=>{runState().foes[0].obj.visible=false;RunCrew.kill(0)})
  await wait(b,()=>!runState().foes[0].obj.visible)
  await b.evaluate(()=>{runState().foes[5].obj.visible=false;RunCrew.kill(5)})
  await wait(a,()=>!runState().foes[5].obj.visible)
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
  await a.evaluate(()=>{window.dropWin=true})
  await victory()
  assert.equal(await a.evaluate(()=>window.dropWin),false)
  assert.deepEqual(await both(p=>p.evaluate(()=>window.drawingUploads)),uploads,'Movement and pickups must never resend art')
  async function backHome(n){
    await both(async p=>{
      assert(await p.isEnabled('#runNext'))
      assert(await p.isHidden('#btnAgain')&&await p.isHidden('#runBackRoom')&&await p.isHidden('#btnEndMenu'))
      assert.match(await p.innerText('#runNext'),/首頁/)
    })
    assert(await a.evaluate(n=>runSoloData.read(n).won&&runSoloData.trail(n).done&&
      (n===20||runSoloData.progress().junction?.from===n),n))
    assert.deepEqual(await readSolo(b),guestSolo,'Helping a friend must not overwrite my solo trail')
    // The host can leave first. A confirmed win is still visible to guests.
    await tap(a,'runNext')
    await a.waitForSelector('#xbCoop')
    await wait(desk,()=>pcStatus().rooms.length===0)
    await tap(b,'runNext')
    await b.waitForSelector('#xbCoop')
    await both(p=>wait(p,()=>!RunCrew.connected&&G.phase==='menu'&&!HomeRun.active))
  }
  await backHome(1)
  assert.equal(await a.evaluate(()=>runSoloData.read(1).homeRoutes),3)
  if(quick)return
  await both(coOp)
  assert(await a.isDisabled('#runCreate'),'A junction needs a solo route choice before more help')
  assert.equal(await a.innerText('#runStageAction'),'待選路')
  await setTrail(a,2,929,'9'+'0'.repeat(29),4)
  await fixedStage(a)
  assert.equal(await a.innerText('#runStageAction'),'鑰匙 1/3')
  await tap(a,'runCreate')
  await wait(a,()=>RunCrew.room?.phase==='lobby'&&RunCrew.room.level===2)
  await gateOfficeReady(b)
  await b.locator('#runRoomList a.mpRoomCard').filter({hasText:'辦公室'}).tap()
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2&&RunCrew.room.level===2))
  const officeIDs=await both(p=>p.evaluate(()=>RunCrew.room.me))
  await tap(a,'runStart')
  await wait(b,()=>!!window.releaseOffice)
  await both(p=>wait(p,()=>RunCrew.room?.phase==='loading'&&HomeRun.waiting))
  await both(frozenAmmo)
  await b.evaluate(()=>window.releaseOffice())
  await both(p=>playing(p,2))
  await Promise.all([separated(a,officeIDs[1]),separated(b,officeIDs[0])])
  await checkHeroes(a,b)
  await both(p=>wait(p,()=>runState().lives>0&&!runState().fallen&&runState().foes.every(f=>f.obj.visible)))
  assert.equal(await layout(2,1),929)
  for(const p of [a,b]){
    assert.deepEqual(await collected(p),[0,3])
    assert(await p.evaluate(()=>runState().journey.keys[2].taken))
  }
  console.log('PASS both phones resume the same owner seed, keys and star IDs at Office')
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
  await officeVictory()
  async function officeVictory(){
    await both(p=>p.evaluate(()=>{runState().immunity=999}))
    // Two real key contacts before any combat, no star threshold.
    for(const [p,i] of [[a,0],[b,1]]){
      await stand(p,...await p.evaluate(i=>{
        const {x,y,z}=runState().journey.keys[i]
        return [x,y,z]
      },i))
      await both(c=>wait(c,i=>runState().journey.keys[i].taken,i))
    }
    await both(async p=>assert(await p.evaluate(()=>runState().stars<96&&runState().journey.gates.length===0)))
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
    await b.evaluate(()=>RunCrew.bossHit())
    await both(p=>wait(p,max=>runState().boss.hp===max-1,officeHP))
    await both(p=>p.evaluate(max=>{for(let i=0;i<max/2-1;i++)RunCrew.bossHit()},officeHP))
    await both(p=>wait(p,()=>runState().boss.hp===1))
    await both(p=>p.evaluate(()=>RunCrew.bossHit()))
    await both(p=>wait(p,()=>runState().boss.hp===0&&!runState().boss.active))
    assert.deepEqual(await both(p=>p.evaluate(()=>runState().lives)),lives.map(n=>n+1))
    console.log('PASS v'+rules+' two shooters, new office guardian, shared damage, one life reward')
    {
      const gates=await both(p=>p.evaluate(()=>runState().journey.gates))
      assert.deepEqual(gates[0],gates[1])
      assert.equal(gates[0].length,1,'Simultaneous hits must produce one common exit')
      await throughGate(b)
      const collected=await both(p=>p.evaluate(()=>runState().stars))
      assert.equal(collected[0],collected[1])
      assert(collected[0]<goal)
      console.log('PASS real office key contacts and guest gate crossing win for both phones without all stars')
    }
    await backHome(2)
  }
  assert.equal(await a.evaluate(()=>runSoloData.read(2).bossDefeated),true)
  await both(coOp)
  await setTrail(a,20,468,'f'.repeat(24)+'0'.repeat(6),2,true)
  await fixedStage(a)
  await tap(a,'runCreate')
  await wait(a,()=>RunCrew.room?.phase==='lobby'&&RunCrew.room.level===20)
  const lastRoom=await a.evaluate(()=>RunCrew.room)
  const direct=await copyInvite(a,lastRoom.code,lastRoom.invite)
  await selectHero(b,0)
  await b.goto(direct,{timeout:45000})
  await both(p=>wait(p,()=>window.RunCrew?.room?.phase==='lobby'&&RunCrew.room.people.length===2))
  assert(await b.isHidden('#xiaobaiHome')&&await b.isHidden('#runStudio'))
  assert(!new URL(b.url()).searchParams.has('run'),'An invitation must be consumed once')
  assert.equal(await b.evaluate(()=>RunCrew.room.people.find(p=>p.id===RunCrew.room.me).hero),0)
  await both(p=>joinedCard(p,lastRoom.code,'Host','無限城',2))
  await tap(a,'runLeave')
  await both(p=>wait(p,()=>!RunCrew.connected&&!RunCrew.room))
  await fixedStage(b)
  assert.match(await b.innerText('#runStageName'),/雨林遺跡/)
  assert.deepEqual(await readSolo(b),guestSolo)
  console.log('PASS direct invitation bypasses paint, original host leaving does not transfer ownership or progress')
  await tap(a,'runCreate')
  await wait(a,()=>RunCrew.room?.phase==='lobby'&&RunCrew.room.level===20)
  const finaleRoom=b.locator('#runRoomList a.mpRoomCard').filter({hasText:await a.innerText('#runRoomCode')})
  await finaleRoom.tap()
  await both(p=>wait(p,()=>RunCrew.room?.people.length===2&&RunCrew.room.level===20))
  await tap(a,'runStart')
  await both(p=>playing(p,20))
  const finale=await layout(legacyArrival,1)
  assert.equal(finale,468)
  await both(p=>p.evaluate(()=>{runState().immunity=999}))
  await both(p=>wait(p,()=>runState().boss.hp===runState().boss.max&&!runState().boss.active&&runState().journey.keys[1].taken))
  await a.evaluate(()=>{runState().foes[19].obj.visible=false;RunCrew.kill(19)})
  await wait(b,()=>!runState().foes[19].obj.visible)
  {
    await take(a,'key',0)
    await take(b,'key',2)
    await both(p=>wait(p,()=>runState().boss.active))
    await a.evaluate(()=>RunCrew.bossHit())
    await both(p=>wait(p,()=>runState().boss.hp===runState().boss.max-1))
    await take(b,'ammo',0)
    await take(a,'bonus',0)
    const before=await a.evaluate(()=>({round:RunCrew.room.round,markers:runState().markers}))
    const stars=await collected(a)
    await both(p=>p.evaluate(()=>RunCrew.finish(false)))
    await both(p=>wait(p,()=>RunCrew.room.phase==='result'&&G.phase==='end'&&!G.won))
    assert.match(await a.innerText('#runNext'),/繼續本關.*無限城/)
    assert(await b.isDisabled('#runNext'))
    await tap(a,'runNext')
    await both(p=>playing(p,20))
    await both(p=>p.evaluate(()=>{runState().immunity=999}))
    await both(async p=>{
      const r=await p.evaluate(()=>{
        const c=runState(),room=RunCrew.room
        return {round:room.round,seed:RunCrew.seed,markers:c.markers,stars:c.stars,keys:c.journey.count,lives:c.lives,
          restored:c.journey.keys.every(k=>k.obj.visible)&&c.pickups.every(k=>!k.taken)&&!c.bonus.taken&&
            !c.treasure&&!c.fallen&&c.foes[19].obj.visible&&room.taken.every(v=>v.kind==='star')}
      })
      assert.deepEqual(r,{round:before.round+1,seed:finale,markers:before.markers,stars:stars.length,keys:0,lives:3,restored:true})
      assert.deepEqual(await collected(p),stars)
      await wait(p,max=>!runState().boss.active&&runState().boss.hp===max&&!runState().journey.gates.length,80*healthScale)
    })
    console.log('PASS team wipe stays in 1-20, restores exact stars without life awards and resets boss, keys, loot and patrols')
  }
  await victory()
  await both(async p=>{
    await p.waitForSelector('#runFinale',{state:'visible',timeout:10000})
    await tap(p,'runFinaleSkip')
    await p.waitForSelector('#runFinale',{state:'detached'})
    assert(await p.isVisible('#runNext'))
  })
  await backHome(20)
  assert.equal(await a.evaluate(()=>runSoloData.progress().loop),true)
  await coOp(a)
  assert(await a.isDisabled('#runCreate'))
  assert.equal(await a.innerText('#runStageAction'),'已破關')
  await pageTab(a,3).tap()
  await a.waitForSelector('#lobbyHub #mpChatWrap')
  await pageTab(a,0).tap()
  await roomControls(a)
  await tap(b,'xbBattle')
  await b.waitForSelector('#mpCreate')
  assert(await b.isVisible('#mpAvatarBtn')&&await pageTab(b,3).isVisible())
  assert.equal(await b.inputValue('#mpName'),'Guest')
  assert(await b.isHidden('#runCreate'))
  assert.deepEqual(await readSolo(b),guestSolo)
  console.log('PASS assisted finale, home return, completed host can still help friends, unchanged guest progress')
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
