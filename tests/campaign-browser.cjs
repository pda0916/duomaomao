// node tests/campaign-browser.cjs — two isolated touch clients, real room engine,
// local MQTT relay and disposable SQLite. No public broker, real identity or mirror.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {chromium}=require('playwright-core')
const {boot,read,args}=require('../server/run.cjs')
const {testKey,namespace,relay}=require('./room-rematch.cjs')
const wait=(p,fn,arg)=>p.waitForFunction(fn,arg,{polling:120,timeout:32000})
const name='星星旅人',other='另一位旅人'
const stock={lives:3,credit:0,score:40,ammo:5}

// Keep the actual title screen open throughout. No visit to the room list,
// records page or manual sync action should be needed for a saved nickname.
async function phone(browser,broker,errors,initial=name){
  const {kty,x,y,crv}=testKey
  const lib=read('arena.js').replace(/const signingKey=.*?;/,'const signingKey='+JSON.stringify({kty,x,y,crv})+';')
    .replace('duomaomao/pda0916/pc1/',namespace)
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    .replaceAll('duomaomao/pda0916/',namespace)
    .replace(/var MP_BROKERS=\[.*?\];/,'var MP_BROKERS='+JSON.stringify([broker])+';')
  assert(html.includes(broker)&&lib.includes(namespace)&&lib.includes(x))
  const p=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  p.on('pageerror',e=>errors.push(e.message))
  await p.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!=='https://localhost')return r.abort()
    if(url.pathname==='/')return r.fulfill({contentType:'text/html;charset=utf-8',body:html})
    if(url.pathname==='/arena.js')return r.fulfill({contentType:'text/javascript',body:lib})
    const file=url.pathname.slice(1)
    if(!/^(?:assets\/|vendor\/)?[\w-][\w.-]*$/.test(file)||/\.(pack|bin)$/.test(file))return r.abort()
    const f=path.join(__dirname,'..',file)
    return fs.existsSync(f)?r.fulfill({path:f}):r.abort()
  })
  await p.addInitScript(({broker,name})=>{
    window.RTCPeerConnection=undefined
    window.WebSocket=class extends WebSocket{
      constructor(url,...args){
        if(url!==broker)throw Error('Only the local test broker is allowed')
        super(url,...args)
      }
    }
    window.NoGpu=class{constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}setPixelRatio(){}setSize(){}render(){}}
    if(!localStorage.getItem('hideSeekName'))localStorage.setItem('hideSeekName',name)
    localStorage.setItem('homeRun.hero.'+name,'0')
  },{broker,name:initial})
  await p.goto('https://localhost/',{timeout:45000})
  return p
}
async function check(p,nick,continued){
  await wait(p,nick=>window.gameReady&&runSoloData.name===nick&&runSoloData.progress().synced,nick)
  const state=await p.evaluate(()=>{
    const {n,started,entry,cleared}=runSoloData.progress()
    return {n,started,entry,cleared,snow:runSoloData.hasAlly('snow'),first:runSoloData.records()[1]}
  })
  assert.equal(state.n,continued?4:1)
  assert.equal(state.started,continued)
  assert.equal(state.cleared,continued?2:0)
  assert.equal(state.snow,continued)
  if(continued){
    for(const [key,value] of Object.entries(stock))assert.equal(state.entry[key],value,key)
    assert.equal(state.first.won,true)
    assert.equal(state.first.stars,22)
    assert.equal(state.first.seconds,31)
    assert.equal(state.first.bossDefeated,true)
  }else{
    assert.equal(state.first,undefined)
    assert.equal(state.entry,null)
  }
  await p.locator('#xbPlay').waitFor({state:'visible'})
  assert.match(await p.innerText('#xbPlay'),continued?/繼續冒險\s*1-4\s*黃沙古城/:/開始冒險/)
}
async function run(){
  const errors=[],bus=relay(errors)
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dm-campaign-browser-'))
  const file=path.join(dir,'test.sqlite')
  let browser,server
  try{
    await once(bus,'listening')
    const broker='ws://127.0.0.1:'+bus.address().port+'/mqtt'
    server=await boot({testKey,namespace,brokers:[broker],errors,visitFile:file})
    await server.page.context().grantPermissions(['local-network-access'],{origin:'https://localhost'})
    await wait(server.page,()=>pcStatus().brokers===1)
    browser=await chromium.launch({channel:'msedge',args})
    const first=await phone(browser,broker,errors)
    await check(first,name,false)
    await first.evaluate(stock=>{
      runSoloData.remember(1,null)
      runSoloData.recruit('snow')
      runSoloData.save({won:true,stars:22,seconds:31,treasure:false,bossDefeated:true,homeRoutes:3},1)
      runSoloData.save({won:true,stars:10,seconds:39,bossDefeated:true},2)
      runSoloData.remember(4,stock)
    },stock)
    await check(first,name,true)
    const stored=nick=>server.named.snapshot().players.find(row=>row.name===nick)?.campaign
    assert.equal(stored(name).focus,4)
    assert.equal(stored(name).records[1].stars,22)
    assert.deepEqual(stored(name).allies,['snow'])
    const paint=await first.evaluate(()=>{
      const drawings=Array.from({length:6},(_,i)=>Object.fromEntries(
        ['head','torso','armL','armR','legL','legR'].map(k=>[k,'#00ff00@aa00d'+i])))
      // Exercise a drawing that spans several relay packets.
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=256
      const ctx=canvas.getContext('2d'),img=ctx.createImageData(256,256)
      for(let i=0;i<img.data.length;i+=4){
        img.data[i]=img.data[i+1]=img.data[i+2]=(i*313^(i>>7)*4521)&255
        img.data[i+3]=255
      }
      ctx.putImageData(img,0,0)
      const jpg=canvas.toDataURL('image/jpeg',.89)
      drawings[0].head=drawings[0].torso=drawings[0].armL=jpg
      drawings[3].hat=true
      runHeroes.select(3)
      StarPet.equip(false)
      MoveStyle.set('strafe')
      const volume=document.getElementById('musicVolume')
      volume.value='0'
      volume.dispatchEvent(new Event('input'))
      drawings.forEach((art,i)=>playerBook.saveHeroArt(i,art))
      return drawings
    })
    assert(JSON.stringify(paint[0]).length>88000)
    const all=p=>p.evaluate(()=>Array.from({length:6},(_,i)=>playerBook.readHeroArt(i)))
    const artReady=p=>wait(p,()=>playerBook.artState==='ready')
    await artReady(first)
    assert(await first.evaluate(()=>!mpLobbyActive&&!mp.roomCode))
    const second=await phone(browser,broker,errors,other)
    await check(second,other,false)
    await second.tap('#xbProfile')
    const rename=async nick=>{
      await second.fill('#xbName',nick)
      await second.tap('#xbSaveName')
    }
    await rename(name)
    await second.evaluate(()=>playerBook.waitForArt(0))
    assert((await all(second))[0]?.head===paint[0].head)
    await wait(second,()=>document.querySelector('#xbNameNote').textContent.includes('已同步'))
    assert.deepEqual(await all(second),paint)
    const choices=p=>p.evaluate(()=>[runHeroes.index,runHeroes.chosen,StarPet.read().equipped,MoveStyle.get(),prefs.music])
    assert.deepEqual(await choices(second),[3,true,false,'strafe',0])
    assert.equal(await second.locator('#xbHeroes [data-painted=yes],#xbTeams [data-painted=yes]').count(),6)
    assert(await second.evaluate(()=>!mpLobbyActive&&!mp.roomCode))
    await rename(other)
    await rename(name)
    await artReady(second)
    assert.deepEqual(await all(second),paint)
    await second.tap('#xbIdentityBack')
    console.log('PASS title only, six drawings, nickname submit and rapid switch')
    assert.notEqual(first.context(),second.context())
    await check(second,name,true)
    assert.notEqual(await first.evaluate(()=>playerBook.token()),await second.evaluate(()=>playerBook.token()))
    const changed={...paint[2],head:'#abcdfe@666666'}
    await first.evaluate(art=>playerBook.saveHeroArt(2,art),changed)
    await artReady(first)
    await second.tap('#xbProfile')
    await rename(name)
    await artReady(second)
    assert.deepEqual((await all(second))[2],changed)
    await second.reload({timeout:45000})
    await check(second,name,true)
    await second.evaluate(nick=>playerBook.setName(nick),other)
    await check(second,other,false)
    assert.equal(stored(other),undefined)
    await artReady(second)
    assert.deepEqual(await all(second),Array(6).fill(null))
    assert.deepEqual(await choices(second),[0,true,true,'classic',75])
    await second.evaluate(nick=>playerBook.setName(nick),name)
    await check(second,name,true)
    await artReady(second)
    assert.deepEqual(await choices(second),[3,true,false,'strafe',0])
    await second.evaluate(()=>{StarPet.equip(true);MoveStyle.set("turn");runHeroes.select(2);playerBook.reload()})
    await artReady(second)
    await first.evaluate(()=>playerBook.reload())
    await artReady(first)
    assert.deepEqual(await choices(first),[2,true,true,'turn',0])
    console.log('PASS cross-device hero, pet, muted music, move style and nickname isolation')
    // One device advances to the route choice while a stale offline copy gets
    // a new ally. Preserve the new route and both devices' achievements.
    await first.context().setOffline(true)
    await first.evaluate(()=>{
      runSoloData.remember(3,{lives:3})
      runSoloData.recruit('bolt')
      runSoloData.save({won:true,stars:100,seconds:35},1)
    })
    assert.equal(await first.evaluate(()=>runSoloData.progress().synced),false)
    await second.evaluate(stock=>{
      runSoloData.save({won:true,stars:24,seconds:28,homeRoutes:3,treasure:true},1)
      runSoloData.save({focus:1,crossing:{from:1,carry:{...stock,gift:'wings'}}},1,false)
    },stock)
    await wait(second,()=>runSoloData.progress().synced)
    await first.context().setOffline(false)
    await wait(first,()=>runSoloData.progress().synced)
    const joint=stored(name)
    assert.equal(joint.focus,1)
    assert.equal(joint.crossing,true)
    assert.equal(joint.carry.gift,'wings')
    assert.deepEqual(joint.allies,['snow','bolt'])
    assert.equal(joint.records[1].stars,100)
    assert.equal(joint.records[1].seconds,28)
    assert.equal(joint.records[1].homeRoutes,3)
    assert(joint.records[1].treasure&&joint.records[1].bossDefeated)
    await second.reload()
    await wait(second,()=>runSoloData.progress().synced&&runSoloData.hasAlly("bolt"))
    assert.match(await second.innerText('#xbPlay'),/1-1\s*我家・選路/)
    console.log('PASS offline retry, stale write merge, route choice and carry across reload')
    assert.deepEqual(errors,[])
    console.log('PASS campaign starts at 1-1, 1-4 carry, ally and clear sync across devices, reload and nickname isolation')
  }finally{
    await browser?.close()
    await server?.browser.close()
    for(const peer of bus.clients)peer.terminate()
    bus.close()
    for(const suffix of ['','-shm','-wal'])fs.rmSync(file+suffix,{force:true})
    fs.rmdirSync(dir)
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
