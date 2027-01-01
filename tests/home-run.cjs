// node tests/home-run.cjs — offline portrait input and mode isolation, no public rooms.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),base='https://localhost/duomaomao/'
const html=require('./painted-lobby.cjs')()
  .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
const adventure=fs.readFileSync(path.join(root,'home-run.js'),'utf8')
  .replace('window.HomeRun={','window.runState=()=>level;window.HomeRun={')

async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',
      viewport:{width:320,height:510},deviceScaleFactor:1,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[],scripts=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
    p.setDefaultTimeout(15000)
    await p.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const file=url.pathname.split('/').pop()
      if(file==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(file.startsWith('home-run'))scripts.push(file)
      if(file==='home-run.js')return r.fulfill({contentType:'text/javascript',body:adventure})
      if(['home-run-art.js','home-run-friends.js'].includes(file))return r.fulfill({path:path.join(root,file)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','測試小白')
      localStorage.setItem('homeRun.hero.測試小白','0')
      localStorage.setItem('hideSeekMaps.v2',JSON.stringify({selected:'office2'}))
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(w,h){this.domElement.width=w;this.domElement.height=h}
        setPixelRatio(n){this.ratio=n}
        getPixelRatio(){return this.ratio}
        render(){}
      }
      // Advance the game only when asked. The browser still handles actual touch events and layout.
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await p.goto(base+'index.html?openExternalBrowser=1&classicRun=1',{timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    const session=await p.context().newCDPSession(p)
    const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    const tap=id=>p.locator('#'+id).tap()
    const game=async (name,action='runSolo')=>{
      await p.locator('#gameShelf button[data-game='+name+']').tap()
      if(name!=='adventure'){
        assert.equal(await p.getAttribute('#menuWrap','data-home-game'),name)
        assert.equal(await p.getAttribute('nav [data-page="0"]','aria-pressed'),'true')
        assert(await p.isVisible('#mpCreate')&&await p.isHidden('nav [data-page="1"]'))
        return
      }
      await p.tap('nav [data-page="1"]')
      await p.waitForSelector('#runSolo')
      assert.equal(await p.getAttribute('#adventureEntry','aria-pressed'),'true')
      for(const n of [0,1,2,3]){
        const button=p.locator('nav [data-page="'+n+'"]')
        assert(await button.isVisible())
        assert.equal(await button.getAttribute('aria-pressed'),String(n===1))
      }
      assert(await p.isHidden('#runPicker')&&await p.isHidden('#mpSection'))
      await tap(action)
    }
    const step=(count=1)=>p.evaluate(count=>{
      for(let i=0;i<count;i++){lastT=performance.now()-1000/60;animate()}
      if(frameErrorShown)throw Error($('err').textContent)
      if(G.mode==='adventure'&&G.phase==='play'&&!HomeRun.falling&&!HomeRun.hit){
        // The renderer is stubbed here, so update projection inputs manually.
        camera.updateMatrixWorld(true)
        const hero=playerPos.clone()
        hero.y+=BODY_HEIGHT/2
        hero.project(camera)
        if(!(Math.abs(hero.x)<1&&Math.abs(hero.y)<1&&Math.abs(hero.z)<1))
          throw Error('Adventure player off screen '+JSON.stringify(hero))
      }
      return {mode:G.mode,map:currentBase,phase:G.phase,x:playerPos.x,y:playerPos.y,z:playerPos.z,air:G.airJump,
        camera:camera.position.toArray(),view:camera.getWorldDirection(new THREE.Vector3()).toArray(),
        grounded:G.grounded,climb:G.climb,pad:joyId,look:lookId,tilt:eyeTilt,yaw:camYaw,
        playing:!!window.HomeRun?.active,falling:!!window.HomeRun?.falling,hit:!!window.HomeRun?.hit,
        visible:player.group.visible,paused}
    },count)
    const target=id=>p.evaluate(id=>{
      const el=$(id),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      if(!r.width||!r.height||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||
         !el.contains(document.elementFromPoint(x,y)))throw Error('Inaccessible '+id+' '+JSON.stringify(r))
      return {x,y,id:2}
    },id)
    const checkBlaster=(where='hand')=>p.evaluate(where=>{
      const guns=[]
      player.group.traverse(o=>{if(o.name==='adventure-blaster')guns.push(o)})
      if(player.hand!==playerHand||playerHand.parent!==player.armL)throw Error('Original water gun grip replaced')
      if(where==='removed'){
        if(guns.length||scene.getObjectByName('adventure-blaster'))throw Error('Adventure blaster leaked into another mode')
        return
      }
      const {blaster,muzzle}=runState()
      if(guns.length!==1||guns[0]!==blaster||playerHand.visible)throw Error('Expected one dedicated adventure blaster')
      if(blaster.parent!==(where==='hand'?player.armL:player.group))throw Error('Blaster not carried on '+where)
      let modeled=false
      blaster.traverseVisible(o=>{if(o.isMesh&&o.geometry.attributes.position.count>0)modeled=true})
      if(!modeled||muzzle?.parent!==blaster)throw Error('Missing blaster model or muzzle')
    },where)
    const quit=async()=>{
      await tap('configBtn')
      await tap('menuBack')
      await p.waitForFunction(()=>G.phase==='menu'&&!paused&&!window.HomeRun?.active)
      await checkBlaster('removed')
      assert(await p.isHidden('#runHUD'))
      assert(await p.isHidden('#runFall'))
      assert(await p.isVisible('#gameShelf'))
      assert.equal(await p.inputValue('#mpName'),'測試小白')
    }
    // Reuse the original Home green block and climbing wall even when a
    // longer route starts elsewhere. Look input always starts due north here.
    const homePosition=([x,y,z])=>p.evaluate(([x,y,z])=>{
      playerPos.set(x,y,z)
      player.group.position.copy(playerPos)
      playerFace=Math.PI
      camYaw=camYawSm=0
      specSnap=true
      eyeTilt=eyeSm=moveVel.x=moveVel.z=G.vy=G.airVX=G.airVZ=G.jumpT=0
      G.grounded=true;G.airJump=G.climb=false
      return playerPos.y
    },[x,y,z])
    const faceLedge=()=>homePosition([6.55,3.36,-16.22])
    const north=async()=>{
      await homePosition([0,1,0])
      return step(36)
    }
    const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
    const heading=s=>Math.atan2(-s.view[0],-s.view[2])
    const vertical=s=>Math.asin(s.view[1])
    const checkOrbit=async()=>{
      const {width,height}=p.viewportSize()
      const drag=async(dx,dy)=>{
        const start={id:2,x:width*.56,y:height*.48}
        await touch('touchStart',start)
        await touch('touchMove',{...start,x:start.x+dx,y:start.y+dy})
        const moved=await step(3)
        assert(moved.look!==null&&moved.pad===null)
        await touch('touchEnd')
        return step(36)
      }
      await target('runRecenter')
      await tap('runRecenter')
      const front=await step(45)
      let swept=0,last=front
      // Compare the actual rendered camera direction across the wrap boundary,
      // not just an angle in the input handler.
      for(let n=0;n<18&&swept<Math.PI*2+1.05;n++){
        const turned=await drag(width*.34,0)
        const angle=delta(heading(last),heading(turned))
        assert(angle>.06,'Swipe stopped turning '+JSON.stringify({angle,swept}))
        swept+=angle;last=turned
      }
      assert(swept>=Math.PI*2+1.05,'Turned only '+swept+' radians')
      const up=await drag(0,-height*.13)
      assert(vertical(up)>vertical(last)+.04,'Vertical swipe did not look up')
      const down=await drag(0,height*.2)
      assert(vertical(down)<vertical(up)-.08,'Vertical swipe did not look down')
      const held=await step(65)
      assert(Math.abs(delta(heading(held),heading(down)))<.045&&Math.abs(vertical(held)-vertical(down))<.045,
        'Camera snapped back on release '+JSON.stringify({down,held}))
      const stick={...await target('joy'),id:1}
      await touch('touchStart',stick)
      await touch('touchMove',{...stick,y:stick.y-62})
      const forward=await step(14)
      await touch('touchEnd')
      const dx=forward.x-held.x,dz=forward.z-held.z
      assert(Math.hypot(dx,dz)>.16&&Math.abs(delta(Math.atan2(-dx,-dz),heading(held)))<.12,
        'Forward input ignored camera '+JSON.stringify({dx,dz,held}))
      await tap('runRecenter')
      const reset=await step(45)
      assert(Math.abs(delta(heading(reset),heading(front)))<.10&&Math.abs(vertical(reset)-vertical(front))<.11,
        'Recenter did not restore the route view '+JSON.stringify({front,reset}))
    }
    const original=()=>p.evaluate(()=>[homeBattle(),homeMapId(),currentBase,MESH_COLLIDERS.length,ROOM.x,ROOM.h,ROOM.z])
    const checkSpawn=(s,x,y,z)=>assert(s.grounded&&Math.hypot(s.x-x,s.y-y,s.z-z)<.01,JSON.stringify(s))
    const checkHUD=async lives=>{
      assert.equal(await p.getAttribute('#runHearts','aria-label'),'剩餘 '+lives+' 條命')
      assert.equal(await p.innerText('#runLives'),lives+' 命')
      assert((await p.innerText('#runBonus')).trim())
      const size=await p.evaluate(()=>{
        const ids=['.runLevel','#runStars','#runHearts','#configBtn','#runBonus','#runRecenter',
          '#joy','#btnJump','#btnClimb','#btnAction']
        if($('runTip').textContent)ids.push('#runTip')
        const rects=ids.map(id=>document.querySelector(id).getBoundingClientRect())
        for(const [i,r] of rects.entries()){
          const min=ids[i].startsWith('#btn')?40:16
          if(r.width<min||r.height<min||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)
            throw Error(ids[i]+' is too small or clipped '+JSON.stringify(r))
          for(let j=0;j<i;j++){
            const a=rects[j]
            if(a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top)
              throw Error(ids[i]+' overlaps '+ids[j]+' '+JSON.stringify([r,a]))
          }
        }
        return [rects[2].width,rects[2].height].map(Math.round)
      })
      assert(size[0]>=24&&size[1]>=18,'Life counter size '+size.join('×'))
      return size
    }
    const checkFiring=async()=>{
      const checkLaunch=()=>p.evaluate(()=>{
        // The event dispatches fire synchronously. Check before the next frame moves the hand.
        const {muzzle,shots,bolt}=runState()
        const tip=muzzle.getWorldPosition(new THREE.Vector3())
        if(!bolt.visible||!(bolt.position.distanceTo(tip)<.001))throw Error('Visible projectile missing at barrel')
        if(shots.length!==1||!(shots[0].from.distanceTo(tip)<.001))
          throw Error('Round did not leave the barrel '+JSON.stringify([shots[0]?.from,tip]))
        const axis=muzzle.getWorldDirection(new THREE.Vector3())
        if(!(axis.dot(shots[0].dir)>.9999))throw Error('Muzzle and projectile diverged at launch')
        return Math.atan2(shots[0].dir.x,shots[0].dir.z)
      })
      // Use the projectile's world direction, including the offset from the
      // camera to the hand. A turn must be visible on the actual avatar.
      const checkFacing=async heading=>{
        await step(12)
        const face=await p.evaluate(()=>player.group.rotation.y)
        assert(Math.abs(delta(face,heading))<.14,'Shooter facing away from shot '+JSON.stringify({face,heading}))
      }
      const weapons=()=>p.evaluate(()=>{
        const r=runState()
        return {kills:r.shotKills,shots:r.shots.length,
          first:r.foes[0].obj.visible,second:r.foes[1].obj.visible}
      })
      const meter=()=>p.evaluate(()=>{
        const {ammo,time,firedAt}=runState()
        return {ammo,time,firedAt,label:$('btnAction').innerText}
      })
      const checkRounds=async expected=>{
        const now=await meter()
        assert.equal(now.ammo,expected,'Unexpected ammunition '+JSON.stringify(now))
        assert.match(now.label,new RegExp('\\b'+expected+'\\s*發'))
        return now
      }
      const empty=await weapons()
      assert.deepEqual(empty,{kills:0,shots:0,first:true,second:true})
      assert.equal((await meter()).ammo,0)
      const action=await target('btnAction')
      await touch('touchStart',action)
      await touch('touchEnd')
      await step(3)
      assert.deepEqual(await weapons(),empty,'Firing while empty should not create a shot')
      // Use both real pickup collisions. Staying on a can grants 30 rounds only once.
      const pickup=index=>p.evaluate(index=>{
        const {x,y,z}=runState().pickups[index].obj.position
        return [x,supportHeight(x,z,y+.1,true),z]
      },index)
      await homePosition(await pickup(0))
      await step(45)
      const loaded=await checkRounds(30)
      await p.keyboard.press('Escape')
      assert((await step()).paused)
      await p.keyboard.press('e')
      await step(18)
      assert.deepEqual(await weapons(),empty,'Cannot shoot through the pause menu')
      assert.deepEqual(await meter(),loaded,'Pause must preserve ammunition')
      await p.keyboard.press('Escape')
      // Move left on the first bridge while the other thumb shoots.
      await homePosition([4.62,2.39,-5.96])
      await step(35)
      await checkRounds(30)
      const aim=async index=>{
        const pt=await p.evaluate(index=>{
          const v=runState().foes[index].obj.position.clone()
          v.y+=.30;v.project(camera)
          return {x:(1+v.x)*innerWidth/2,y:(1-v.y)*innerHeight/2,id:2}
        },index)
        await touch('touchStart',pt)
        await touch('touchEnd')
        await step(1)
        return pt
      }
      // An off-target tap must not select the nearest enemy.
      const {width,height}=p.viewportSize()
      const initial=await p.evaluate(()=>player.group.rotation.y)
      await p.touchscreen.tap(width*.91,height*.26)
      await p.keyboard.press('e')
      const heading=await checkLaunch()
      await checkRounds(29) // A miss still uses one round.
      await p.keyboard.press('e')
      await checkRounds(29) // Cooldown rejected the second press.
      assert(Math.abs(delta(initial,heading))>.25,'Expected a sideways shot')
      await checkFacing(heading)
      await step(10)
      assert.deepEqual(await weapons(),empty)
      const first=await aim(0)
      assert(await p.locator('#runSight.onTarget').count(),'Tap should align sights '+JSON.stringify(first))
      // A solid barrier between the player and the patrol stops the round.
      await p.evaluate(()=>MESH_COLLIDERS.push({minX:3.77,maxX:3.86,minY:0,maxY:12,minZ:-7,maxZ:-5}))
      await step()
      assert.equal(await p.locator('#runSight.onTarget').count(),0)
      await p.keyboard.press('e')
      await step(22)
      await p.evaluate(()=>{MESH_COLLIDERS.pop()})
      assert.deepEqual(await weapons(),empty)
      await checkRounds(28)
      const before=await step()
      const stick={...await target('joy'),id:1},left={...stick,x:Math.max(1,stick.x-58)}
      const button=await target('btnAction')
      await touch('touchStart',stick)
      await touch('touchMove',left)
      await touch('touchStart',left,button)
      const moving=await step(6)
      const diff=await p.evaluate(()=>{
        const r=runState(),v=r.foes[0].obj.position.clone()
        v.y+=.30;v.project(camera)
        return [( (1+v.x)/2-r.sightX)*innerWidth,((1-v.y)/2-r.sightY)*innerHeight]
      })
      await touch('touchMove',left,{...button,x:button.x+diff[0],y:button.y+diff[1]})
      assert.equal((await weapons()).shots,0)
      await touch('touchEnd')
      const movingShot=await checkLaunch()
      assert(moving.pad!==null&&moving.look===null&&moving.x<before.x-.03,JSON.stringify({moving,before}))
      await checkFacing(movingShot)
      await step(30)
      assert.deepEqual(await weapons(),{kills:1,shots:0,first:false,second:true})
      await checkRounds(27)
      // Use E against the second patrol. Neither shot may count as a stomp.
      await homePosition([-1.4,2.8,-14.99])
      await step(35)
      const second=await aim(1)
      assert(await p.locator('#runSight.onTarget').count(),'Second target '+JSON.stringify(second))
      await p.keyboard.press('e')
      await checkFacing(await checkLaunch())
      await step(33)
      await checkBlaster()
      assert.deepEqual(await weapons(),{kills:2,shots:0,first:false,second:false})
      assert.equal(await p.evaluate(()=>runState().bolt.visible),false)
      assert.equal(await p.evaluate(()=>runState().stomps),0)
      await checkRounds(26)
      await homePosition(await pickup(1))
      await step(30)
      await checkRounds(56)

      // Each hold has only one physical press. Three successive launches must
      // occur without key-repeat, and releasing must not fire a final round.
      for(const input of ['touch','keyboard']){
        const before=await meter()
        if(input==='touch')await touch('touchStart',button)
        else await p.keyboard.down('e')
        let last=await meter()
        for(let i=0;i<3;i++){
          const start=last.firedAt
          // Each sample is shorter than a shot cooldown, so it can see at most one launch.
          for(let j=0;j<3;j++){
            await step(6)
            const fired=(await meter()).firedAt>last.firedAt
            last=await checkRounds(last.ammo-Number(fired))
          }
          assert(last.firedAt>start,'Expected sustained fire with '+input)
        }
        assert(last.ammo<=before.ammo-3)
        if(input==='touch')await touch('touchEnd')
        else await p.keyboard.up('e')
        await step(24)
        assert.equal((await checkRounds(last.ammo)).firedAt,last.firedAt,'Release must stop firing immediately')
        assert.equal((await weapons()).shots,0)
      }
      // Falling onto this checkpoint again cannot refill the spent can.
      const saved=await meter()
      await p.evaluate(()=>{playerPos.set(-8,.05,3);G.grounded=false;G.vy=-1})
      assert((await step(2)).falling)
      const back=await step(75)
      checkSpawn(back,-3.35,2.39,-5.96)
      await checkRounds(saved.ammo)

      // Drain the real stack while holding the button, including the very last round.
      await touch('touchStart',button)
      const launches=await p.evaluate(()=>{
        const r=runState()
        let count=0
        for(let i=0;i<60*16&&r.ammo>0;i++){
          const before=r.firedAt
          lastT=performance.now()-1000/60;animate()
          if(r.firedAt!==before)count++
        }
        return count
      })
      assert.equal(launches,saved.ammo)
      const spent=await checkRounds(0)
      await step(24)
      await touch('touchEnd')
      await p.keyboard.press('e')
      await step(18)
      assert.equal((await checkRounds(0)).firedAt,spent.firedAt,'No more shots after the last round')
      assert.equal((await weapons()).shots,0)
    }
    const prior=await original()
    assert.equal(prior[2],'office2')
    assert.deepEqual(scripts,[],'Loaded adventure before touching the card')
    const checkUnlocks=async (expected,cleared=[],current=1)=>{
      await p.waitForSelector('#runPicker[open]')
      const rows=p.locator('#runCourseList .runChoice')
      assert.equal(await rows.count(),20)
      assert.equal(await p.textContent('#runClearCount'),'已過 '+cleared.length+' / 20 關')
      assert.deepEqual(await rows.evaluateAll(cards=>cards.flatMap((card,i)=>card.disabled?[]:[i+1])),expected)
      const choices=await rows.evaluateAll(cards=>cards.map(card=>{
        const note=card.querySelector('small'),badge=note.querySelector('.runStatus')
        const bounds=card.getBoundingClientRect()
        const fits=[card,card.querySelector('strong'),note,badge].every(el=>{
          if(!el)return false
          const r=el.getBoundingClientRect()
          return r.width>0&&r.height>0&&r.left>=bounds.left-1&&r.right<=bounds.right+1&&
            r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1&&el.scrollWidth<=el.clientWidth+1
        })
        return {state:card.dataset.state,label:badge?.textContent.trim(),note:note.textContent,
          current:card.getAttribute('aria-current'),fits}
      }))
      const labels={cleared:'已過關',available:'未過關',locked:'未解鎖'}
      for(const [i,choice] of choices.entries()){
        const n=i+1,state=cleared.includes(n)?'cleared':expected.includes(n)?'available':'locked'
        assert.equal(choice.state,state,'Solo picker state for 1-'+n)
        assert.equal(choice.label,labels[state],'Solo picker badge for 1-'+n)
        assert.equal(choice.current,n===current?'step':null,'Solo picker current step for 1-'+n)
        if(state==='locked')assert(choice.note.includes('通過 1-'+i+' 解鎖'),'Missing unlock condition for 1-'+n)
        assert(choice.fits,'Solo picker label is missing or clipped for 1-'+n)
      }
    }
    await game('adventure','runFirstMap')
    await checkUnlocks([1])
    assert.equal(await p.getAttribute('#runHome','aria-current'),'step')
    assert.equal(await p.textContent('#runCleared'),'本輪已過 0/20 關')
    assert.equal(await p.textContent('#runStarsBest'),'歷來 ★ 0 / 2400')
    assert.equal(await p.textContent('#runContinue'),'查看關卡')
    for(const [id,previous] of [['runOffice',1],['runCourse20',19]]){
      const choice=p.locator('#'+id)
      assert.match(await choice.textContent(),new RegExp('通過 1-'+previous+' 解鎖'))
      await choice.scrollIntoViewIfNeeded()
      const box=await choice.boundingBox()
      await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2)
      assert(await p.evaluate(()=>$('runPicker').open&&!HomeRun.active),'Locked course started')
    }
    await tap('runCancel')
    await tap('runContinue')
    await checkUnlocks([1])
    await tap('runHome')
    await p.waitForFunction(()=>HomeRun.active&&G.phase==='play')
    assert.equal(await p.evaluate(()=>runState().number),1)
    await quit()
    // A previous free-choice win survives a lost run. It opens its own
    // successor without granting any intervening wins or entry rewards.
    await p.evaluate(()=>{
      localStorage.setItem('homeRun.course.1',JSON.stringify({won:true,stars:5,officeEntry:null,entries:{}}))
      localStorage.setItem('homeRun.course.9',JSON.stringify({won:true,stars:8}))
    })
    for(const [id,number,map] of [['runOffice',2,'office2'],['runCourse9',9,'bunker'],['runCourse10',10,'chronocat']]){
      await game('adventure','runContinue')
      await checkUnlocks([1,2,9,10],[1,9])
      assert.equal(await p.textContent('#runContinue'),'查看關卡')
      assert.equal(await p.textContent('#runStarsBest'),'歷來 ★ 13 / 2400')
      assert.match(await p.textContent('#runCourse9'),/已過關.*8\/120/)
      await tap(id)
      await p.waitForFunction(()=>HomeRun.active&&G.phase==='play')
      assert.deepEqual(await p.evaluate(()=>{
        const r=runState()
        return [r.number,currentBase,r.lives,r.score,r.ammo,r.credit,r.stars]
      }),[number,map,3,0,0,0,0])
      await quit()
      assert.deepEqual(await p.evaluate(()=>{
        const {n,cleared}=runSoloData.progress()
        return [n,cleared,runSoloData.courses.slice(1).flatMap((_,i)=>runSoloData.read(i+1).won?[i+1]:[])]
      }),[1,0,[1,9]],'Replaying an unlocked map must not grant skipped wins')
      assert.deepEqual(await original(),prior)
    }
    await p.evaluate(()=>{
      localStorage.removeItem('homeRun.course.1')
      localStorage.removeItem('homeRun.course.9')
    })
    console.log('PASS first visit, locked taps, permanent replay, successor and isolated older wins')
    // A 19-course campaign's saves remain attached to their original maps.
    // No score or clear is assigned to the new chapter before playing it.
    const all=Array.from({length:20},(_,i)=>i+1)
    const legacy=await p.evaluate(()=>{
      const entry=n=>({lives:3+Math.floor(n/3),score:n*1000,credit:n,ammo:n*30})
      const run={won:true,stars:4,officeEntry:entry(2),entries:{}}
      for(let i=3;i<=19;i++)run.entries[i]=entry(i)
      localStorage.setItem('homeRun.course.1',JSON.stringify(run))
      for(let i=2;i<=18;i++)localStorage.setItem('homeRun.course.'+i,JSON.stringify({won:true,stars:i%10+1,bestFlag:100*i}))
      return run
    })
    await game('adventure','runContinue')
    await checkUnlocks(all,all.filter(n=>n!==10&&n!==20),20)
    assert.equal(await p.textContent('#runFirstName'),'1-20 無限城')
    assert.equal(await p.textContent('#runCleared'),'本輪已過 18/20 關')
    assert.match(await p.textContent('#runCourse11'),/英雄總部.*已過關.*1\/120/)
    const carry=await p.evaluate(()=>[10,11,12,20].map(n=>runSoloData.continuation(n)))
    assert.deepEqual(carry,[10,10,11,19].map(n=>legacy.entries[n]))
    assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('homeRun.course.1'))),legacy)
    await tap('runCancel')
    // A former all-clear is one course short. Keep its next round untouched
    // and offer the new course with its original predecessor's supplies.
    await p.evaluate(()=>{
      const key='homeRun.course.1',old=JSON.parse(localStorage.getItem(key))
      localStorage.setItem(key,JSON.stringify({...old,nextRound:{score:95000,lives:12}}))
      localStorage.setItem('homeRun.course.19',JSON.stringify({won:true,stars:10,bestFlag:5000}))
      runSoloData.save({slot:''})
      runSoloData.save({slot:''})
      updateRunBadge()
    })
    await tap('runContinue')
    await checkUnlocks(all,all.filter(n=>n!==10),10)
    assert.equal(await p.textContent('#runFirstName'),'1-10 大叮噹')
    assert(await p.isHidden('#runLoop'))
    assert(await p.evaluate(async()=>{
      const photo=$('runFirstPhoto')
      await photo.decode()
      return photo.naturalWidth>0&&photo.src===stationMaps.chronocat.thumb&&
        photo.src===HomeRun.courseThumb(10)&&photo.src===$('runCourse10').querySelector('img').src
    }))
    await tap('runCourse10')
    await p.waitForFunction(()=>HomeRun.active&&G.phase==='play')
    assert.deepEqual(await p.evaluate(()=>[runState().number,currentBase,runState().freePick,runState().carry]),[10,'chronocat',true,legacy.entries[10]])
    await quit()
    assert.deepEqual(await p.evaluate(()=>{
      runSoloData.save({won:true,stars:8},10)
      const {loop,cleared,entry}=runSoloData.progress()
      return [loop,cleared,entry,runSoloData.read(10).stars,runSoloData.read(11).bestFlag,runSoloData.read(20).bestFlag,runSoloData.continuation(20)]
    }),[true,20,{score:95000,lives:12},8,1000,5000,legacy.entries[19]])
    await p.evaluate(()=>{for(let i=1;i<=20;i++)localStorage.removeItem('homeRun.course.'+i)})
    console.log('PASS 19-course migration, portrait cover, skipped chapter, independent records and next round')
    for(const [width,height] of [[320,510],[390,675]]){
      await p.setViewportSize({width,height})
      await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
      await game('adventure')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      const spawn=await step(2)
      assert(spawn.playing&&spawn.map==='home'&&spawn.mode==='adventure'&&spawn.visible,JSON.stringify(spawn))
      checkSpawn(spawn,-3,3.42,26.1)
      await checkBlaster()
      assert.match(await p.textContent('.runLevel'),/1-1\s*我家/)
      await north()
      await checkOrbit()
      const start=await north()
      assert(start.grounded&&start.camera[1]>start.y+.8&&start.camera[2]>start.z+1.5,JSON.stringify(start))
      assert(await p.isVisible('#runHUD')&&await p.isVisible('#btnAction')&&await p.isHidden('#battleHUD'))
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      const lifeSize=await checkHUD(3)
      const stick={...await target('joy'),id:1},forward={...stick,y:stick.y-78}
      const jump=await target('btnJump'),climb=await target('btnClimb')
      assert(stick.x<width*.4&&stick.y>height*.6&&climb.x<jump.x&&jump.y>height*.6)
      await target('configBtn')
      // Move on the starting platform with no manual camera steering. Pushing
      // left or right should move across the course without spinning the view.
      for(const [dx,dz] of [[1,0],[-1,0],[0,-1],[0,1]]){
        const before=await step()
        await touch('touchStart',stick)
        await touch('touchMove',{...stick,x:stick.x+55*dx,y:stick.y+55*dz})
        const moved=await step(13)
        assert(moved.pad!==null&&moved.grounded&&Math.abs(moved.yaw-start.yaw)<.05,JSON.stringify(moved))
        const x=moved.x-before.x,z=moved.z-before.z
        assert(x*dx+z*dz>.14&&Math.abs(x*dz-z*dx)<.035,JSON.stringify({dx,dz,x,z}))
        await touch('touchEnd')
        await step(16)
      }
      const before=await step()
      const view={id:2,x:width*.62,y:height*.49}
      await touch('touchStart',stick)
      await touch('touchStart',stick,view)
      await touch('touchMove',forward,{...view,x:view.x+44,y:view.y-70})
      const moving=await step(10)
      assert(moving.pad!==null&&moving.pad!==moving.look)
      assert(moving.z<before.z-.08&&moving.tilt>before.tilt&&moving.yaw<before.yaw,JSON.stringify(moving))
      await touch('touchEnd')
      await step(16)
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      await touch('touchStart',forward,jump)
      const up=await step(5)
      assert(up.pad!==null&&!up.grounded&&up.air&&up.y>start.y+.1&&up.z<moving.z,JSON.stringify(up))
      await checkBlaster()
      await touch('touchEnd')
      await tap('btnJump')
      const higher=await step(6)
      assert(!higher.air&&!higher.grounded&&higher.y>up.y+.1)
      assert.equal(higher.pad,null)
      assert.equal(higher.look,null)
      const gripAt=await faceLedge()
      await tap('btnClimb')
      assert((await step()).climb)
      await touch('touchStart',stick)
      await touch('touchMove',forward)
      const raised=await step(32)
      assert(raised.climb&&raised.y>gripAt+.2&&raised.visible,JSON.stringify(raised))
      await checkBlaster('back')
      await touch('touchEnd')
      await tap('btnClimb')
      assert(!(await step()).climb)
      await checkBlaster()
      // Walk into the bridge patrol, then fall after respawning. Each effect
      // must fit a short phone screen and ignore competing touch gestures.
      for(const [kind,lives] of [['hit',2],['falling',1]]){
        let startLoss
        if(kind==='hit'){
          await homePosition([4.62,2.39,-5.96])
          await step(110)
          await p.keyboard.down('a')
          for(let i=0;i<24;i++){
            startLoss=await step(5)
            if(startLoss.hit||startLoss.falling)break
          }
          await p.keyboard.up('a')
        }else{
          await p.evaluate(()=>{playerPos.set(-8,.05,3);G.grounded=false;G.vy=-1})
          startLoss=await step(2)
        }
        assert(startLoss[kind]&&startLoss.phase==='play',JSON.stringify(startLoss))
        // Keep both thumbs active during the loss. Inputs must not rescue the
        // avatar, trigger a climb, or carry through to the next life.
        await touch('touchStart',stick)
        await touch('touchMove',forward)
        await touch('touchStart',forward,jump)
        await step(6)
        await touch('touchEnd')
        await touch('touchStart',climb)
        const middle=await step(10)
        await touch('touchEnd')
        assert(middle[kind]&&!middle.climb&&Math.hypot(middle.x-startLoss.x,middle.z-startLoss.z)<.01,JSON.stringify(middle))
        assert.equal(await p.locator('#runFall.hit').count(),kind==='hit'?1:0)
        const notice=p.locator('#runFall [role="status"]')
        assert(await notice.isVisible())
        assert.match(await notice.textContent(),/−1\s*命/)
        const box=await notice.boundingBox()
        assert(box.width>0&&box.height>0&&box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height,JSON.stringify(box))
        assert.equal(await p.innerText('#runLives'),lives+' 命')
        const respawn=await step(60)
        assert(!respawn.hit&&!respawn.falling&&respawn.phase==='play'&&respawn.visible&&!respawn.climb)
        assert(await p.isHidden('#runFall'))
        checkSpawn(respawn,-3,3.42,26.1)
        await checkBlaster()
        await checkHUD(lives)
      }
      await tap('configBtn')
      await p.tap('#optionHelp summary')
      assert(await p.isVisible('#optionHelp[open] #optionNote'))
      assert.match(await p.textContent('#optionNote'),/星星|顆星|平台/)
      const frozen=await step()
      assert(frozen.paused)
      assert.deepEqual(await step(10),frozen)
      await target('resumeGame')
      await tap('resumeGame')
      assert(!(await step()).paused)
      // Use a fresh run to check keyboard controls independently of the fall.
      await quit()
      assert.deepEqual(await original(),prior)
      await game('adventure')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      const fresh=await north()
      await checkBlaster()
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      await checkHUD(3)
      await p.keyboard.down('ArrowRight')
      const right=await step(12)
      assert(right.x>fresh.x+.12&&Math.abs(right.z-fresh.z)<.02,JSON.stringify(right))
      await p.keyboard.up('ArrowRight')
      await step(16)
      await p.keyboard.down('w')
      assert((await step(12)).z<fresh.z-.12)
      await p.keyboard.up('w')
      await p.keyboard.press('Space')
      assert((await step(3)).air)
      await faceLedge()
      await p.keyboard.press('r')
      assert((await step()).climb)
      await p.keyboard.press('Escape')
      assert((await step()).paused)
      await p.keyboard.press('Escape')
      await p.keyboard.press('r')
      assert(!(await step()).climb)
      await checkFiring()
      await quit()
      assert.deepEqual(await original(),prior)
      console.log('PASS',width,height,'Home spawn, lives',lifeSize.join('×'),'HUD, hit and fall notices, input lock, four directions, 360° look, two-thumb jump and firing, stacked 30-round pickups, cooldown, hold, release, pause, respawn and last shot, blaster grip, barrel launch, shot facing, climb, keyboard, lobby restore')
    }
    assert.deepEqual(scripts.sort(),['home-run-art.js','home-run.js'],'Load once, even after replay')
    // The shelf counts historical records. Only the active run determines the
    // highlighted chapter, starting lives and score, even after a replay.
    await p.evaluate(()=>{
      const entry=n=>({lives:3+Math.floor(n/2),score:3600*(n-1),credit:0,ammo:0})
      localStorage.setItem('homeRun.course.1',JSON.stringify({won:true,stars:8,officeEntry:entry(2),
        entries:{3:entry(3),4:entry(4),5:entry(5),6:entry(6),7:entry(7)}}))
      for(let i=2;i<=6;i++)localStorage.setItem('homeRun.course.'+i,JSON.stringify({won:true,stars:10}))
    })
    for(const [width,height] of [[320,510],[390,675]]){
      await p.setViewportSize({width,height})
      await tap('adventureEntry')
      assert.equal(await p.textContent('#runBest'),'單人 6/20 ★58')
      assert.equal(await p.textContent('#runStarsBest'),'歷來 ★ 58 / 2400')
      assert.equal(await p.textContent('#runCleared'),'本輪已過 6/20 關')
      assert.equal(await p.textContent('#runFirstName'),'1-7 台北 101')
      assert.equal(await p.textContent('#runFirstStats'),'6 命 · 120 星 · 14 隻小鬼 · 魔王 雲端塔靈 · 21,600 分')
      assert(await p.evaluate(()=>$('runFirstPhoto').src===stationMaps.taipei.thumb&&
        $('runFirstMap').scrollWidth<=$('runFirstMap').clientWidth&&$('runContinue').getBoundingClientRect().bottom<=innerHeight))
      await tap('runFirstMap')
      await checkUnlocks([1,2,3,4,5,6,7],[1,2,3,4,5,6],7)
      assert.equal(await p.locator('#runPicker [aria-current=step]').getAttribute('id'),'runCourse7')
      assert.equal(await p.textContent('#runContinue'),'繼續進度')
      assert(await p.isHidden('#runCatalog'))
      if(width===390){
        // Exercise a standalone viewport where the browser never pans the list.
        await p.evaluate(()=>$('runCourseList').addEventListener('touchmove',e=>e.preventDefault(),{passive:false}))
      }
      // Swipe actual thumbnails and labels, including locked courses. A wheel
      // event or assigning scrollTop would bypass the document touch guard.
      const background=()=>p.evaluate(()=>[scrollY,document.querySelector('#menuWrap .card').scrollTop,
        $('runPicker').scrollTop,$('runCancel').getBoundingClientRect().top])
      const behind=await background()
      for(const direction of [1,-1]){
        const remaining=()=>p.evaluate(d=>{
          const el=$('runCourseList')
          return d>0?el.scrollHeight-el.clientHeight-el.scrollTop:el.scrollTop
        },direction)
        let distance=await remaining(),locked=false
        assert(distance>1)
        for(let swipe=0;swipe<12&&distance>1;swipe++){
          const {x,y,end,disabled}=await p.evaluate(d=>{
            const picker=$('runCourseList'),top=picker.getBoundingClientRect().top+6
            const bottom=picker.getBoundingClientRect().bottom-12
            const textTarget=innerWidth===320?'.runChoice small .runStatus':'.runChoice small'
            const cards=[...picker.querySelectorAll(d>0?'.runChoice img':textTarget)]
            if(d>0)cards.reverse()
            for(const el of cards){
              const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
              const card=el.closest('button'),hit=document.elementFromPoint(x,y)
              if(y>top&&y<bottom&&(card.contains(hit)||(card.disabled&&hit===picker)))
                return {x,y,end:d>0?top:bottom,disabled:card.disabled}
            }
            throw Error('No swipe target visible in the solo picker')
          },direction)
          locked||=disabled
          await touch('touchStart',{id:1,x,y})
          for(let i=1;i<=6;i++)await touch('touchMove',{id:1,x,y:y+(end-y)*i/6})
          await p.waitForTimeout(100) // Hold before lifting to avoid a momentum fling.
          await touch('touchEnd')
          const next=await remaining()
          assert(next<distance,'Solo picker failed to scroll from '+(disabled?'locked':'playable')+' course')
          distance=next
          assert(await p.evaluate(()=>$('runPicker').open&&!HomeRun.active),'Swipe selected a course')
          assert.deepEqual(await background(),behind,'Swipe scrolled the lobby')
        }
        assert(locked&&distance<=1,'Could not scroll past locked courses to the end of the list')
        const edge=await p.locator(direction>0?'#runCourse20':'#runHome').boundingBox()
        const header=await p.locator('#runPicker header').boundingBox()
        assert(edge.y>=header.y+header.height&&edge.y+edge.height<=height,'Edge course is clipped')
        await target('runCancel')
      }
      await tap('runCancel')
      console.log('PASS',width,height,'Solo picker thumb and text swipes, locked courses, both ends and fixed lobby')
    }
    await p.setViewportSize({width:393,height:852})
    await p.evaluate(()=>{
      const save=JSON.parse(localStorage.getItem('homeRun.course.1'))
      for(const n of [8,9])save.entries[n]={lives:3,score:4000*(n-1),credit:0,ammo:0}
      localStorage.setItem('homeRun.course.1',JSON.stringify(save))
    })
    await tap('runContinue')
    // The carry data proves courses 7 and 8 were cleared even without star records.
    await checkUnlocks([1,2,3,4,5,6,7,8,9],[1,2,3,4,5,6,7,8],9)
    const list=p.locator('#runCourseList')
    const mid=await list.boundingBox()
    const ninth=await p.locator('#runCourse9[aria-current=step]').boundingBox()
    assert(Math.abs(ninth.y+ninth.height/2-mid.y-mid.height/2)<2,'Current course must open in the middle')
    const y=ninth.y+ninth.height/2,x=ninth.x+40
    const startTop=await list.evaluate(el=>el.scrollTop)
    await touch('touchStart',{id:1,x,y})
    await touch('touchMove',{id:1,x,y:y-90})
    await touch('touchMove',{id:1,x,y:y-150})
    assert(Math.abs(await list.evaluate(el=>el.scrollTop)-startTop-150)<2,'List must follow finger exactly once')
    await touch('touchMove',{id:1,x,y:y-80})
    await p.waitForTimeout(110)
    await touch('touchEnd')
    assert(Math.abs(await list.evaluate(el=>el.scrollTop)-startTop-80)<2,'Reversing direction should respond immediately')
    assert(await p.evaluate(()=>$('runPicker').open&&!HomeRun.active))
    await tap('runCourse9')
    assert.equal(await p.evaluate(()=>runState().number),9,'A normal tap after a drag must still select the course')
    assert.equal(await p.evaluate(()=>runState().score),32000,'Continue must use the existing score')
    await quit()
    console.log('PASS 393 852 course 9 centered, native pan blocked, drag, reverse, tap')
    for(const [office,name,stage] of [[{lives:4,score:5000},'1-2 辦公室','runOffice'],[null,'1-1 我家','runHome']]){
      await p.evaluate(officeEntry=>{
        const key='homeRun.course.1'
        localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),officeEntry,entries:{}}))
      },office)
      await tap('adventureEntry')
      assert.equal(await p.textContent('#runFirstName'),name)
      assert.equal(await p.textContent('#runCleared'),'本輪已過 '+(office?1:0)+'/20 關')
      assert(await p.isVisible('#runContinue'))
      assert.equal(await p.textContent('#runContinue'),office?'繼續進度':'查看關卡')
      assert.equal(await p.textContent('#runStarsBest'),'歷來 ★ 58 / 2400')
      await tap('runFirstMap')
      assert.equal(await p.locator('#runPicker [aria-current=step]').getAttribute('id'),stage)
      await checkUnlocks([1,2,3,4,5,6,7],[1,2,3,4,5,6],office?2:1)
      await tap('runCancel')
    }
    await p.evaluate(()=>{for(let i=2;i<=6;i++)localStorage.removeItem('homeRun.course.'+i)})
    console.log('PASS solo saves, picker, historical stars, replay, lost lives and small portrait')
    // Reload as a returning player. Check Office both over an existing office
    // scene and over a different lobby map, without completing the route here.
    await p.evaluate(()=>localStorage.setItem('homeRun.course.1',JSON.stringify({won:true,stars:6})))
    scripts.length=0
    await p.reload({timeout:45000})
    await p.waitForFunction(()=>window.gameReady)
    for(const [width,height,map] of [[320,510,'office2'],[390,675,'home']]){
      await p.setViewportSize({width,height})
      await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
      if(map==='home')await p.evaluate(()=>selectMap('home'))
      const lobby=await original()
      assert.equal(lobby[2],map)
      // Saved progress is opt-in. The main button still opens 1-1 without a picker.
      await game('adventure')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      assert.equal(await p.evaluate(()=>runState().number),1)
      assert(await p.isHidden('#runPicker'))
      await quit()
      await game('adventure','runContinue')
      await p.waitForSelector('#runPicker',{state:'visible'})
      assert.equal(await p.textContent('#runFirstName'),'1-2 辦公室')
      assert.equal(await p.getAttribute('#runOffice','aria-current'),'step')
      for(const id of ['runHome','runOffice','runCancel'])await target(id)
      await tap('runCancel')
      assert(await p.isHidden('#runPicker')&&await p.isVisible('#gameShelf'))
      assert.deepEqual(await original(),lobby)
      await game('adventure','runContinue')
      await tap('runOffice')
      await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play')
      const office=await step(2)
      assert(office.playing&&office.map==='office2'&&office.mode==='adventure'&&office.visible,JSON.stringify(office))
      checkSpawn(office,0,1,0)
      await checkBlaster()
      assert(office.grounded&&office.camera[1]>office.y+.8&&office.camera[2]>office.z+1.5,JSON.stringify(office))
      assert(await p.isHidden('#runPicker')&&await p.isVisible('#runHUD')&&await p.isHidden('#battleHUD'))
      assert.match(await p.textContent('.runLevel'),/1-2\s*辦公室/)
      assert.equal(await p.textContent('#starCount'),'0 / 10')
      await checkHUD(3)
      await checkOrbit()
      const takeoff=await step()
      const stick={...await target('joy'),id:1},right={...stick,x:stick.x+56}
      const jump=await target('btnJump'),climb=await target('btnClimb')
      assert(stick.x<width*.4&&climb.x<jump.x&&jump.y>height*.6)
      await touch('touchStart',stick)
      await touch('touchMove',right)
      await touch('touchStart',right,jump)
      const up=await step(10)
      assert(up.pad!==null&&up.air&&up.x>takeoff.x+.08&&up.y>takeoff.y+.1,JSON.stringify(up))
      await touch('touchEnd')
      await quit()
      assert.deepEqual(await original(),lobby)
      console.log('PASS',width,height,'Office picker, 1-2 HUD, 360° aim, two-thumb movement and restore to',map)
    }
    assert.deepEqual(scripts.sort(),['home-run-art.js','home-run.js'],'Load once on Office selection')
    await p.evaluate(()=>selectMap('office2'))
    assert.deepEqual(await original(),prior)
    // 1-15 starts on a refill. Neither the pickup nor the sight owns the trigger.
    for(const [width,height] of [[320,510],[393,852]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>startTestCourse(15,{lives:3,ammo:109}))
      const trigger=()=>p.evaluate(()=>{
        const r=runState()
        return {at:r.firedAt,held:!!r.drag,rounds:r.ammo,active:r.bolt.visible}
      })
      await step(30)
      assert.deepEqual(await trigger(),{at:-1,held:false,rounds:139,active:false})
      await p.touchscreen.tap(width*.69,height*.36)
      await step(24)
      assert.equal((await trigger()).at,-1,'Tapping the scene fired the gun')

      // A synthetic pointer has no OS capture. Release over a different element
      // while the joystick remains held, even if the target stops propagation.
      const point=(id,type,target='btnAction')=>p.evaluate(({id,type,target})=>{
        const node=$(target)
        node.addEventListener(type,e=>e.stopPropagation(),{once:true})
        node.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:id,pointerType:'touch',
          buttons:type==='pointerdown'?1:0,button:0,clientX:210,clientY:380}))
      },{id,type,target})
      const stopCheck=async(at,why)=>{
        await step(45)
        const state=await trigger()
        assert(!state.held&&!state.active&&state.at===at,why+' '+JSON.stringify(state))
      }
      for(const type of ['pointerup','pointercancel']){
        const stick={...await target('joy'),id:1}
        await touch('touchStart',stick)
        await point(461,'pointerdown')
        await step(20)
        const first=await trigger()
        assert(first.held&&first.at>0)
        await point(462,type,'hud')
        await step(18)
        const next=await trigger()
        assert(next.held&&next.at>first.at,'Another finger interrupted fire')
        await point(461,type,'hud')
        await stopCheck(next.at,'Still firing after off-button '+type)
        assert.notEqual(await p.evaluate(()=>joyId),null)
        await touch('touchEnd')
      }
      // Some mobile interruptions deliver only touchend. Leave a second,
      // unrelated touch on screen and omit pointerup and lostpointercapture.
      await point(463,'pointerdown')
      await step(20)
      const last=(await trigger()).at
      await p.evaluate(()=>{
        const t=new Touch({identifier:7,target:$('joy')})
        window.dispatchEvent(new TouchEvent('touchend',{touches:[t]}))
      })
      await stopCheck(last,'Stale touch kept repeating')
      await tap('btnAction')
      const single=await trigger()
      assert(single.at>last,'Tap did not fire after recovery')
      await stopCheck(single.at,'Tap repeated')
      // Real browser capture: drag off the button while holding, then lift.
      const button=await target('btnAction')
      await touch('touchStart',button)
      await touch('touchMove',{...button,x:width*.69,y:height*.36})
      await step(24)
      const held=await trigger()
      assert(held.held&&held.at>single.at,'Drag stopped a valid hold')
      await step(18)
      const burst=await trigger()
      assert(burst.at>held.at,'Hold did not repeat')
      await touch('touchEnd')
      await stopCheck(burst.at,'Burst continued after lift')
      await p.keyboard.down('e')
      await step(24)
      const key=await trigger()
      assert(key.at>burst.at,'Keyboard did not fire')
      await p.keyboard.up('e')
      await stopCheck(key.at,'E continued firing after keyup')
      await quit()
      console.log('PASS',width,height,'1-15 pickup, aim, two thumbs, outside release, cancellation and tap recovery')
    }
    // Warehouse, looking down the row of crates from the pallet after the lookout.
    for(const [width,height] of [[320,510],[390,844]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>startTestCourse(8,{lives:3,ammo:262}))
      await homePosition([2.34,.69,1.24])
      await p.evaluate(()=>{
        const r=runState()
        for(const f of r.foes.slice(0,6))f.obj.visible=false
        camYaw=camYawSm=Math.PI/2;eyeTilt=eyeSm=-.26
        r.floor=playerPos.y
        HomeRun.view(2)
      })
      await step(3)
      const sight=()=>p.evaluate(()=>{
        const r=runState(),b=$('runSight').getBoundingClientRect()
        if(Math.abs(b.left+b.width/2-r.sightX*innerWidth)>1||Math.abs(b.top+b.height/2-r.sightY*innerHeight)>1)
          throw Error('Displayed reticle and firing ray disagree')
        return [r.sightX,r.sightY]
      })
      const rest=[.5,.36]
      assert.deepEqual(await sight(),rest)
      await p.touchscreen.tap(width*.04,height*.19)
      assert.deepEqual(await sight(),rest,'Stray tap near left edge moved the sight')
      await p.touchscreen.tap(width*.72,height*.4)
      assert.notDeepEqual(await sight(),rest)
      const view={id:2,x:width*.76,y:height*.47}
      await touch('touchStart',view)
      await touch('touchMove',{...view,x:view.x-44,y:view.y+20})
      await touch('touchEnd')
      assert.deepEqual(await sight(),rest,'Turning must release previous tap aim')
      const fire=await target('btnAction')
      await touch('touchStart',fire)
      await touch('touchMove',{...fire,x:4,y:6})
      const [x,y]=await sight()
      assert(x>=.14&&x<.5&&y>=.22&&y<.36,'Firing drag escaped the play area')
      await touch('touchMove',{...fire,x:24,y:26})
      const [x2,y2]=await sight()
      assert(x2>x&&y2>y,'Reversing at the drag boundary must respond immediately')
      await touch('touchEnd')
      await step(130)
      assert.deepEqual(await sight(),rest,'Idle aim stuck after firing')
      const pt=await p.evaluate(()=>{
        const v=runState().foes[6].obj.position.clone()
        camYaw=camYawSm=Math.atan2(playerPos.x-v.x,playerPos.z-v.z);eyeTilt=eyeSm=-.26
        HomeRun.view(2);camera.updateMatrixWorld(true)
        v.y+=.3;v.project(camera)
        return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2]
      })
      await p.touchscreen.tap(...pt)
      await step()
      assert(await p.isVisible('#runSight.onTarget'),'Warehouse target '+pt)
      await tap('btnAction')
      await step(15)
      assert(await p.evaluate(()=>!runState().foes[6].obj.visible&&runState().shotKills===1))
      await quit()
      console.log('PASS',width,height,'Warehouse edge tap, camera, drag limit, idle recenter and aimed hit')
    }
    // Compare thumb travel, stopping distance and the original jump impulse
    // on the long countertop. No changes to the map or collision tests.
    for(const [width,height,fps] of [[320,510,30],[390,844,60]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>HomeRun.start(1))
      const pad=await p.evaluate(()=>{
        const b=$('joy').getBoundingClientRect()
        return {x:b.left+b.width/2,y:b.top+b.height/2,radius:b.width/2-8}
      })
      const stick={id:1,x:pad.x,y:pad.y}
      const checkRunHint=async running=>{
        assert.equal(await p.evaluate(()=>$('joy').classList.contains('running')),running)
        await p.waitForFunction(show=>$('joyRun').checkVisibility({opacityProperty:true,visibilityProperty:true})===show,
          running,{timeout:1500})
      }
      assert.equal((await p.textContent('#joyRun')).trim(),'奔跑')
      await checkRunHint(false)
      for(const [push,want] of [[.25,.6],[.50,1.4],[.75,2],[1,2.8]]){
        await homePosition([-3.25,4.61,20.52])
        await p.evaluate(()=>{camYaw=camYawSm=Math.PI/2})
        await touch('touchStart',stick)
        await touch('touchMove',{...stick,y:pad.y-pad.radius*push})
        const speed=await p.evaluate(fps=>{
          for(let i=0;i<fps*.7;i++)updatePlayer(1/fps)
          const start=playerPos.x
          for(let i=0;i<fps*.2;i++)updatePlayer(1/fps)
          if(!G.grounded||Math.abs(playerPos.z-20.52)>.01)throw Error('Left countertop')
          return (start-playerPos.x)*5
        },fps)
        assert(Math.abs(speed-want)<.06,JSON.stringify({push,want,speed}))
        if(push===.50||push===1)await checkRunHint(push===1)
        if(push===1){
          const launch=await p.evaluate(()=>{pressJump();return -G.airVX})
          assert(Math.abs(launch-1.7)<.01,'Ground boost changed jump impulse '+launch)
          const airborne=await p.evaluate(fps=>{
            for(let i=0;i<fps/2;i++)updatePlayer(1/fps)
            return !G.grounded&&Math.abs(moveVel.x+2)<.01
          },fps)
          assert(airborne,'Changed airborne steering')
        }
        await touch('touchEnd')
        await checkRunHint(false)
        if(push===.75){
          const drift=await p.evaluate(fps=>{
            const x=playerPos.x
            for(let i=0;i<fps/2;i++)updatePlayer(1/fps)
            return x-playerPos.x
          },fps)
          assert(drift>=0&&drift<.11,'Drifted after release '+drift)
        }
      }
      // Release from a run on the ground too, without jumping first.
      await homePosition([-3.25,4.61,20.52])
      await p.evaluate(()=>{camYaw=camYawSm=Math.PI/2})
      await touch('touchStart',stick)
      await touch('touchMove',{...stick,y:pad.y-pad.radius})
      await p.evaluate(fps=>{for(let i=0;i<fps*.45;i++)updatePlayer(1/fps)},fps)
      await checkRunHint(true)
      await touch('touchEnd')
      await checkRunHint(false)
      await quit()
      console.log('PASS adventure touch speed, run hint, braking and jump impulse at',fps,'FPS')
    }
    // Exercise the real projection with a full team on a tall climb.
    // The two-phone suites cover transport, stick movement and pushback.
    await p.addScriptTag({url:base+'home-run-friends.js'})
    for(const [width,height] of [[320,510],[390,844]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>startTestCourse(7,{lives:3,ammo:0}))
      await homePosition([0,.55,1])
      await p.evaluate(()=>{
        const r=runState(),people=['a','b','c','d'].map(id=>({id,name:id}))
        const team=RunFriends.create({root:r.root,people,me:'a'})
        r.team=team;r.floor=playerPos.y
        const peers=people.slice(1).map(({id})=>scene.getObjectByName('run-friend-'+id))
        try{
          for(const fps of [30,60])for(const rise of [0,8.94])for(const tilt of [1.2,-.82,0]){
            for(let i=0;i<fps;i++){
              team.move('b',[4.2,.55,1,0,0,3])
              team.move('c',[1,.55+rise,-1.3,0,4,3])
              team.move('d',[2.8,.55+rise/2,2,0,2,3])
              team.tick(1/fps,r)
              camYaw=camYawSm=i*2*Math.PI/fps;eyeTilt=eyeSm=tilt
              HomeRun.view(1/fps);camera.updateMatrixWorld(true)
              for(const g of [player.group,...peers]){
                if(!g.visible)throw Error('Missing runner '+g.name)
                for(const height of [0,.74]){
                  const v=g.position.clone();v.y+=height;v.project(camera)
                  if(!(Math.abs(v.x)<.95&&Math.abs(v.y)<.80&&Math.abs(v.z)<1))
                    throw Error('Clipped '+[fps,tilt,i,g.name,v.toArray()])
                }
              }
              if(camera.position.y<.159)throw Error('Camera beneath floor '+camera.position.y)
            }
          }
          // The far runner matters even if two people are closer.
          if(team.step(r,-.04,0)!==0)throw Error('Ignored farthest teammate')
          team.move('b',[4.2,.55,1,0,8,2])
          team.tick(1/30,r)
          if(peers[0].visible||!r.freeFlight)throw Error('Dying runner blocks group')
          team.tick(2.5,r)
          if(peers.some(g=>g.visible)||team.position('c'))throw Error('Stale runners block view')
        }finally{r.team=null;team.dispose()}
      })
      await quit()
      console.log('PASS',width,height,'four runners, full camera orbit, high climb, knocked out and stale players')
    }
    // Original modes keep independent look gestures and keyboard jump.
    const checkOriginalInput=async()=>{
      await checkBlaster('removed')
      const {width,height}=p.viewportSize()
      const stick={...await target('joy'),id:1},forward={...stick,y:stick.y-68}
      const view={id:2,x:width*.62,y:height*.49}
      const before=await step()
      await touch('touchStart',stick)
      await touch('touchStart',stick,view)
      await touch('touchMove',forward,{...view,x:view.x+44,y:view.y-70})
      const moving=await step(6)
      assert(moving.pad!==null&&moving.look!==null&&moving.pad!==moving.look)
      assert(moving.tilt>before.tilt+.1&&moving.yaw<before.yaw-.1,JSON.stringify({before,moving}))
      await touch('touchMove',forward,{...view,y:view.y+68})
      assert((await step()).tilt<before.tilt-.1)
      await touch('touchEnd')
      await p.keyboard.press('Space')
      assert((await step(3)).air)
    }
    // Enter the public multiplayer lobby, then start the simulation offline.
    await game('hide')
    await p.evaluate(()=>startHide())
    const hide=await step()
    assert(!hide.playing&&hide.mode==='hide'&&hide.phase==='hidePhase'&&hide.map==='office2')
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#btnDrawMain'))
    await checkOriginalInput()
    await quit()
    await game('battle')
    await p.evaluate(()=>startSoloBattle(false,homeMapId()))
    await p.waitForFunction(()=>mp.soloBattle&&!!duel)
    assert(!(await step()).playing)
    assert(await p.isHidden('#runHUD')&&await p.isVisible('#battleHUD'))
    await p.evaluate(()=>{duel.at=mpHostNow()-200})
    await checkOriginalInput()
    await quit()
    assert.deepEqual(errors,[])
    console.log('PASS multiplayer entries after adventure and independent classic HUDs and controls')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
