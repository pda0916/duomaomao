// Real WebGL for the editor, deterministic game tick and an offline local profile.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..')
const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
const url='https://localhost/duomaomao/index.html'
async function checkCrown(p){
  const result=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.style.cssText='position:fixed;top:0;left:0;width:256px;height:256px'
    document.body.appendChild(canvas)
    let model
    await new Promise(resolve=>{model=createRunPaintModel({canvas,index:0,onChange:s=>s.ready&&resolve()})})
    const pointer=(type,y)=>canvas.dispatchEvent(new PointerEvent('pointer'+type,{clientX:128,clientY:y,pointerId:2,button:0}))
    // Tilt down to expose the pole, then brush the very top on a white base.
    model.setTools({tool:'rotate'})
    pointer('down',100);pointer('up',178)
    model.setTools({tool:'brush',color:'#1b2440',size:36})
    pointer('down',27);pointer('up',27)
    const art=model.snapshot()
    model.undo()
    const erased=model.snapshot().head
    model.redo()
    const restored=model.snapshot().head
    model.dispose()
    canvas.remove()
    // A small old-style JPEG with unpainted spaces between all 32 triangles.
    const c=document.createElement('canvas')
    c.width=c.height=256
    const g=c.getContext('2d')
    g.fillStyle='#1b2440';g.fillRect(0,0,256,256)
    g.fillStyle='white'
    for(let x=0;x<=256;x+=8){
      g.beginPath();g.moveTo(x-4,0);g.lineTo(x+4,0);g.lineTo(x,256/22);g.fill()
    }
    const old=c.toDataURL('image/jpeg',.88)
    g.fillStyle='#1b2440';g.fillRect(0,0,256,256)
    g.fillStyle='white';g.fillRect(0,0,256,3)
    const highlight=c.toDataURL()
    const read=async (url,n,studio)=>{
      const set=makePaintSet(n)
      await new Promise(done=>studio?applyStudioPaint(set,'head',{head:url},done):applyPaintData(set.head,url,done))
      const data=set.head.ctx.getImageData(0,0,n,Math.floor(n/22)).data
      let peak=0
      for(let i=0;i<data.length;i+=4)peak=Math.max(peak,data[i])
      return peak
    }
    return {erased,redo:restored===art.head,raw:await read(art.head,256,false),
      local:await read(old,512,true),peer:await read(old,256,true),
      original:await read(old,256,false),white:await read(highlight,512,true)}
  })
  assert.equal(result.erased,'#ffffff@7f7f7f')
  assert(result.redo)
  assert(result.raw<60&&result.local<80&&result.peer<80,JSON.stringify(result))
  assert(result.original>230&&result.white===255,JSON.stringify(result))
  console.log('PASS painted crown, undo/redo, local and remote legacy repair, white highlight and hide paint isolation')
}
async function main(){
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,serviceWorkers:'block',viewport:{width:320,height:480},
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Line/14.0.0'})
    const errors=[]
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    p.setDefaultTimeout(45000)
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','遊戲彩繪測試')
      localStorage.setItem('homeRun.hero.遊戲彩繪測試','0')
      window.WebSocket=class{constructor(){this.readyState=3} close(){}}
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setSize(){} setPixelRatio(r){this.ratio=r} getPixelRatio(){return this.ratio} render(){}
      }
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    let launcher=false
    await p.route('**/*',route=>{
      const file=new URL(route.request().url()).pathname.split('/').pop()
      if(file==='index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(launcher&&['xiaobai-home.js','xiaobai-home.css','xiaobai-menu.webp'].includes(file))
        return route.fulfill({path:path.join(root,file.endsWith('.webp')?'assets':'',file)})
      if(/^(?:home-run(?:-art)?|run-studio|run-paint-model)\.(?:js|css)$/.test(file))
        return route.fulfill({path:path.join(root,file)})
      return route.abort()
    })
    async function lobby(){
      await p.goto(url,{timeout:90000})
      await p.waitForSelector('#bootCover',{state:'detached'})
      await p.tap('#adventureEntry')
      await p.tap('nav [data-page="1"]')
    }
    const tap=s=>p.tap('#runStudio '+s)
    const screenshot=async name=>{
      if(!process.env.PAINT_SHOTS)return
      await p.waitForTimeout(300)
      await p.screenshot({path:path.join(process.env.PAINT_SHOTS,name+'.png')})
    }
    const tool=key=>tap('[data-tool='+key+']')
    const empty=()=>p.isDisabled('#rsSave')
    const box=()=>p.locator('#runStudio canvas.rs-view').boundingBox()
    const fits=async()=>{
      const info=await p.evaluate(()=>{
        const dlg=$('runStudio')
        return {overflow:dlg.scrollHeight-dlg.clientHeight,clipped:[...dlg.querySelectorAll('button, input')].filter(el=>{
          const b=el.getBoundingClientRect()
          return b.width&&(b.x<0||b.y<0||b.bottom>innerHeight+.5||b.right>innerWidth+.5)
        }).map(b=>b.outerHTML.slice(0,75))}
      })
      assert.deepEqual(info,{overflow:0,clipped:[]})
    }
    await lobby()
    await screenshot('heroes')
    assert.equal(await p.locator('#runHeroCards [data-painted=no]').count(),4)
    await p.tap('#runSolo')
    await p.waitForSelector('#runStudio .rs-view')
    assert(await empty())
    await fits()
    const hat=()=>p.getAttribute('#rsHat','aria-pressed')
    assert.equal(await hat(),'false')
    assert.equal(await p.locator('#runHeroCards .heroHat[visibility="visible"]').count(),0)
    await tap('#rsHat')
    assert.equal(await hat(),'true')
    assert.equal(await p.locator('.rs-cards .heroHat[visibility="visible"]').count(),2)
    assert(await empty(),'a cap by itself does not count as a drawing')
    await tap('#rsUndo')
    assert.equal(await hat(),'false')
    const b=await box(),x=b.x+b.width/2,y=b.y+b.height*.53
    await p.touchscreen.tap(x,y)
    assert(!await empty())
    await tap('#rsUndo');assert(await empty())
    await tap('#rsRedo');assert(!await empty())
    await tap('[data-part="2"]')
    await tap('.rs-cards button:nth-child(2)')
    assert(await p.isVisible('.rs-alert'))
    await tap('#rsCancel')
    assert.equal(await p.getAttribute('.rs-cards button:first-child','aria-pressed'),'true')
    await tap('#rsFlip')
    await tool('brush')
    await tap('[data-ink="#ff375e"]')
    await p.mouse.move(x-4,y-2);await p.mouse.down();await p.mouse.move(x+4,y+5,{steps:4});await p.mouse.up()
    await tap('#rsEraser');await p.touchscreen.tap(x+2,y+3)
    await tap('#rsUndo')
    await tap('#rsFlip')
    await tool('sticker')
    await fits()
    await p.touchscreen.tap(x,y)
    await tap('#rsClear');await tap('.rs-ok')
    assert(await empty())
    await tap('#rsUndo')
    assert(!await empty())
    await tool('rotate');await tap('[data-turn="1"]');await tap('[data-turn="0"]')
    await tap('#rsSave')
    await p.waitForFunction(()=>window.HomeRun?.active&&G.phase==='play'&&!paintParts.torso.pending)
    const art=await p.evaluate(()=>playerBook.readHeroArt(0))
    assert.equal(art.hat,undefined)
    assert.equal(await p.evaluate(()=>player.head.getObjectByName('runHeroHat').visible),false)
    assert.match(art.torso,/^data:image\/jpeg;base64,/)
    assert.equal(art.armL,art.armR)
    assert.equal(art.armL,'#16d2b1@7f7f7f')
    assert.equal(await p.evaluate(()=>paintParts.armL.solid),art.armL)
    assert.equal(await p.evaluate(()=>playerBook.readHeroArt(1)),null)
    console.log('PASS compact portrait, first play, tap fill, brush, flip, sticker, undo, cancel and automatic start')
    await p.setViewportSize({width:390,height:724})
    await lobby()
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(0)),art)
    await p.tap('#runHeroCards [data-hero="0"]')
    await p.waitForSelector('#rsSave:enabled')
    await fits()
    await tap('.rs-cards button:nth-child(4)')
    assert(await empty())
    assert.equal(await hat(),'false')
    await tap('#rsHat')
    await tool('sticker')
    await tap('.rs-stamps button:nth-child(4)')
    const spot=await box()
    await p.touchscreen.tap(spot.x+spot.width/2,spot.y+spot.height*.54)
    await tap('#rsSave')
    assert.equal(await p.evaluate(()=>runHeroes.index),3)
    assert.equal(await p.locator('#runHeroCards [data-painted=yes]').count(),2)
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(0)),art)
    assert.match(await p.evaluate(()=>playerBook.readHeroArt(3).torso),/^data:image\/jpeg/)
    assert.equal(await p.evaluate(()=>playerBook.readHeroArt(3).hat),true)
    await lobby()
    await p.tap('#runHeroCards [data-hero="3"]')
    await p.waitForSelector('#rsSave:enabled')
    assert.equal(await hat(),'true')
    assert.equal(await p.locator('#runHeroCards .heroHat[visibility="visible"]').count(),2)
    await tap('#rsHat')
    await tap('#rsSave')
    assert.equal(await p.evaluate(()=>playerBook.readHeroArt(3).hat),undefined)
    await p.tap('#runHeroCards [data-hero="2"]')
    await p.waitForSelector('#runStudio .rs-view')
    assert(await empty())
    await tap('#rsBack')
    assert.equal(await p.evaluate(()=>!!window.HomeRun?.active),false)
    assert.equal(await p.evaluate(()=>playerBook.readHeroArt(2)),null)
    assert.equal(await p.evaluate(()=>runHeroes.index),3,'cancel keeps selected hero')
    await p.tap('[data-game="battle"]')
    assert.equal(await p.getAttribute('.homeGrid','data-view'),'0')
    assert(await p.isHidden('nav [data-page="1"]')&&await p.isHidden('.soloPanel'))
    const drawTeam=async i=>{
      const role=i===4?'human':'ghost'
      await p.tap(launcher?'#xbIdentity [data-xb-role="'+role+'"]':'#battleDraw [data-team-art="'+i+'"]')
      await p.waitForSelector('#rsSave:enabled')
      assert.equal(await p.locator('#runStudio .rs-cards button').count(),2)
      assert.equal(await p.isVisible('#rsHat'),false)
      assert.equal((await p.textContent('#runStudio .rs-cards [aria-pressed="true"]')).trim(),i===4?'人隊':'鬼隊')
      await fits()
    }
    await p.waitForSelector('#mpSection #battleDraw')
    await screenshot('teams')
    await drawTeam(4)
    await tap('[data-part="1"]')
    await tap('[data-part="3"]')
    await tap('#rsSave')
    const human=await p.evaluate(()=>playerBook.readHeroArt(4))
    assert.notEqual(human.torso,human.head)
    assert.equal(human.legL,human.torso)
    assert.equal(await p.evaluate(()=>playerBook.readHeroArt(5)),null)
    await p.waitForSelector('#mpSection #battleDraw')
    await drawTeam(5)
    assert.equal(await p.locator('#runStudio [data-part]').count(),3)
    await tap('.rs-colors button:nth-child(2)')
    await tap('[data-part="0"]')
    await tap('.rs-colors button:nth-child(5)')
    await tap('[data-part="1"]')
    await tool('sticker')
    const robe=await box()
    await p.touchscreen.tap(robe.x+robe.width*.5,robe.y+robe.height*.65)
    await screenshot('ghost')
    await tap('#rsSave')
    const ghost=await p.evaluate(()=>playerBook.readHeroArt(5))
    assert.match(ghost.torso,/^data:image\/jpeg/)
    assert.notEqual(ghost.armL,ghost.armR)
    assert.equal(ghost.head,'#ffffff@7f7f7f')
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(4)),human)
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(0)),art)
    assert.equal(await p.evaluate(()=>runHeroes.index),3)
    await p.setViewportSize({width:320,height:480})
    await drawTeam(4)
    await tap('.rs-cards button:nth-child(2)')
    await p.waitForSelector('#rsSave:enabled')
    await fits()
    await tap('#rsBack')
    for(const id of [5,4]){
      // Exercise multiplayer outfit selection and cleanup without a public room.
      await p.evaluate(id=>{
        Object.assign(mp,{isHost:true,myId:'local',battle:true,phase:'lobby',players:[
          {id:'local',slot:0,name:mpName(),host:true,style:myStyle},
          {id:'friend',slot:1,name:'隊友',style:'U'}
        ]})
        mpSetSeekerIds([id===5?'local':'friend'])
        mpHostStart()
      },id)
      await p.waitForFunction(()=>!!duel&&!paintParts.torso.pending)
      assert(await p.evaluate(()=>G.multi&&!mp.soloBattle))
      assert.equal(await p.evaluate(()=>player.ghost.visible),id===5)
      if(id===5)assert(await p.evaluate(()=>player.ghostPaint.torso.material.map===paintParts.torso.tex))
      else assert.equal(await p.evaluate(()=>paintParts.torso.solid),human.torso)
      await p.evaluate(()=>mpBackToLobbyLocal())
      await p.waitForSelector('#mpSection #battleDraw')
      assert(await p.evaluate(()=>player.ghostPaint.torso.material.map==null&&paintParts.torso.tex.offset.x===0))
    }
    await drawTeam(5)
    await tap('#rsClear')
    await tap('.rs-ok')
    await tap('#rsSave')
    assert(await p.evaluate(()=>isDefaultBattleArt(playerBook.readHeroArt(5))))
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(4)),human)
    await p.tap('[data-game="hide"]')
    assert(!await p.isVisible('#battleDraw'))
    console.log('PASS fallback battle lobby, team-specific save and live rendering, reset and mode isolation')
    await checkCrown(p)
    // When the launcher loads, the profile owns both team editors.
    launcher=true
    await p.goto(url,{timeout:90000})
    await p.waitForSelector('#bootCover',{state:'detached'})
    await p.tap('#xbBattle')
    await p.waitForSelector('#mpCreate')
    assert(await p.isHidden('#battleDraw'))
    await p.tap('#xbBack')
    await p.tap('#xbProfile')
    await drawTeam(4)
    await tap('#rsBack')
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(4)),human)
    await drawTeam(5)
    await tap('[data-part="1"]')
    await tap('#rsSave')
    // This fixture uses NoGpu, so inspect the profile's saved state. The
    // full launcher tests exercise the WebGL portrait.
    await p.waitForSelector('#xbIdentity [data-xb-role="ghost"][data-painted="yes"]')
    assert.equal(await p.innerText('#xbIdentity [data-xb-role="ghost"] small'),'已彩繪')
    assert(await p.evaluate(()=>!isDefaultBattleArt(playerBook.readHeroArt(5))))
    assert.deepEqual(await p.evaluate(()=>playerBook.readHeroArt(4)),human)
    await p.tap('#xbIdentityBack')
    await p.tap('#xbBattle')
    await p.waitForSelector('#mpCreate')
    assert(await p.isHidden('#battleDraw'))
    console.log('PASS both team editors in the home profile, no duplicate editor in the battle lobby')
    assert.deepEqual(errors,[])
    console.log('PASS separate designs after reload, re-edit, cancel empty and switch hero')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
