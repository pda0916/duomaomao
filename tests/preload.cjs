// Run node tests/preload.cjs. Real game logic, no networking or GPU.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')

function isolatedPage(){
  window.NoGpu=class{
    constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
    setPixelRatio(){} setSize(){} render(){}
  }
  window.WebSocket=class{constructor(){this.readyState=3}close(){}}
  const raf=requestAnimationFrame.bind(window)
  window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
  // Deliver just the requested idle slices, with a finite budget per callback.
  const queue=new Map()
  let seq=0
  window.requestIdleCallback=fn=>{queue.set(++seq,fn);return seq}
  window.cancelIdleCallback=id=>queue.delete(id)
  window.idleSlice=()=>{
    if(!queue.size)return false
    const [id,fn]=queue.entries().next().value
    queue.delete(id)
    let budget=12
    fn({didTimeout:false,timeRemaining:()=>Math.max(0,budget--)})
    return true
  }
}

async function inspect(){
  const check=(ok,label)=>{if(!ok)throw Error(label)}
  const drain=()=>{
    let n=0
    while(idleSlice())check(++n<500,'idle queue did not settle')
    return n
  }
  const shared=sharedMapId,initial=activeStation,colliders=MESH_COLLIDERS
  const fields=Object.values(stationMaps).filter(w=>w.battleOnly)
  const roots=fields.map(w=>[w,w.root,w.root.children.slice()])
  const detached=()=>{
    for(const [w,root,children] of roots){
      check(w.root===root&&!root.visible&&!w.artReady,w.id+' activated during preload')
      check(root.children.length===children.length&&children.every((c,i)=>root.children[i]===c),
        w.id+' changed the live scene during preload')
    }
  }
  const ready=id=>{
    check(plannedField?.id===id&&plannedField.ready,'expected '+id+', got '+plannedField?.id+' ready='+plannedField?.ready+' hidden='+document.hidden)
    detached()
  }
  const start=id=>{
    const time=Date.now()
    startSoloBattle(false)
    check(duel&&mp.soloBattle&&G.phase==='seekPhase'&&currentBase===id,'could not start '+id)
    check(activeStation===stationMaps[id]&&activeStation.artReady&&activeStation.root.visible&&
      activeStation.root.children.length>0,'missing live field: '+id)
    check(fields.filter(w=>w.artReady).length===1,'stale field still mounted')
    check(duel.at-time===3000&&!duelReady(),'preparation changed the countdown')
    check(duel.supplies.length===6&&duel.drops.length===19,'missing pickups')
    return duel
  }
  const leave=(round,id)=>{
    leaveSoloBattle()
    drain()
    check(!duel&&G.phase==='menu'&&currentBase===shared&&sharedMapId===shared,'lobby not restored')
    check(!round.bombArt,'old grenade work ran after cleanup')
    check(soloMapId===id&&localStorage.soloBattleMap===id,'lost solo map preference')
    detached()
  }
  const clock=Date.now
  let now=clock()
  Date.now=()=>now
  try{
    const saved=localStorage.soloBattleMap
    prepareGameAssets(true,'market')
    check(!plannedField?.ready,'field built synchronously')
    check(drain()>0,'no idle work queued')
    ready('market')
    check(activeStation===initial&&currentBase===shared&&MESH_COLLIDERS===colliders,'preload switched maps')
    check(localStorage.soloBattleMap===saved,'preload changed map preference')
    check(duelWeapons.slice(1).every(w=>w.model&&w.jet),'gun or water geometry not ready')
    check([0,1,2,3,4,5].every(k=>powerMaps.has(k)&&supplyModels.has(k)),'missing power models or pickup effects')

    $('soloSize').value='2'
    const prepared=plannedField.root.children.slice()
    rememberSoloBattle('market')
    const first=start('market')
    check(prepared.length&&prepared.every(o=>o.parent===activeStation.root),'rebuilt a ready field')
    drain()
    check(first.bombArt&&first.bombs.length===0&&first.jets.length===0,'warmup fired or skipped grenade art')
    now=first.at-1
    duelTick(.016)
    check(!duelReady()&&!duel.started,'early battle start')
    now=first.at
    duelTick(.016)
    check(duelReady()&&duel.started,'late battle start')
    leave(first,'market')

    // Replace an in-progress choice, then play a different map without waiting.
    rememberSoloBattle('harbor')
    idleSlice()
    rememberSoloBattle('canyon')
    drain()
    ready('canyon')
    rememberSoloBattle('park')
    const second=start('park')
    leave(second,'park')

    // Complete the same partial field on demand, then miss the warmup window.
    rememberSoloBattle('harbor')
    idleSlice()
    const partial=plannedField.root.children[0]
    check(partial&&!plannedField.ready,'expected a partially built field')
    const third=start('harbor')
    check(partial.parent===activeStation.root,'discarded partial field at game start')
    now=third.at-100
    drain()
    check(!third.bombArt&&!duelReady(),'ran preload too close to the start')
    leave(third,'harbor')

    // Simulate GPU work without sending frames to the driver. The readiness
    // barrier should wait for existing shader jobs and consume a staged map once.
    const uploads=new Map(),compiled=[],pending=[]
    renderer.isWebGLRenderer=true
    renderer.initTexture=t=>uploads.set(t,(uploads.get(t)||0)+1)
    renderer.compileAsync=obj=>new Promise(resolve=>{compiled.push(obj);pending.push(resolve)})
    prepareGameAssets(true,'market')
    drain()
    const pass=stagedScenery?.pass,plan=plannedField
    check(!!pass&&uploads.size>10&&[...uploads.values()].every(n=>n===1),'missing/duplicate lobby texture upload')
    check(compiled.includes(plan.root)&&compiled.includes(stagedRound.bombArt.pool[0]),'no early scene and burst compile')
    const jobs=compiled.length
    let complete=false
    const readyBarrier=warmRoundAssets(true,'market',()=>true).then(()=>{complete=true})
    await new Promise(done=>setTimeout(done,5))
    check(!complete&&compiled.length===jobs&&stagedScenery.pass===pass,'lost in-flight shader work')
    pending.splice(0).forEach(done=>done())
    await readyBarrier
    check(plannedField===plan&&stagedScenery.pass===pass&&[...uploads.values()].every(n=>n===1),'duplicated lobby work')
    prepareGameAssets(false,shared)
    drain()
    check(plan.root.children.length===0&&stagedScenery?.id===shared,'did not release replaced field')
    pending.splice(0).forEach(done=>done())
    await warmRoundAssets(false,shared,()=>true)
    const stage=stagedScenery.pass
    applyMap(shared,null)
    check(stage===sceneryPass&&stagedScenery===null,'ordinary map did not adopt the staged pass')
    cancelGameAssets()
    check(sceneryPass===stage&&stage.holder.parent===scene,'cancel removed the live scene')
  }finally{Date.now=clock}
}

async function run(){
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
    .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:800},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('略過預載'))console.warn(m.text())})
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(isolatedPage)
    await page.goto('https://localhost/')
    await page.evaluate(inspect)
    assert.deepEqual(errors,[])
    console.log('PASS idle preparation, detached fields, guns and powers, countdown, rapid map changes, immediate start, GPU staging, readiness and cleanup')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
