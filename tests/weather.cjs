// node tests/weather.cjs — isolated portrait WebGL, downloaded map package, no public rooms.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function prepare(id){
  mp.battle=!!stationMaps[id].battleOnly
  await warmRoundAssets(mp.battle,id,()=>true)
}
async function soundCheck(id) {
  // Use the real Web Audio decoder and mixer. Advance only the test's audio clock.
  const original=audioCtx,enabled=soundOn
  const ctx=new OfflineAudioContext(2,24000*8,24000)
  let now=0,starts=0,slots=0,decodes=0
  const finished=new Set()
  const create=ctx.createBufferSource.bind(ctx),decode=ctx.decodeAudioData.bind(ctx)
  Object.defineProperties(ctx,{state:{value:'running'},currentTime:{get:()=>now}})
  ctx.decodeAudioData=(...args)=>{decodes++;return decode(...args)}
  ctx.createBufferSource=()=>{
    const source=create(),start=source.start.bind(source),stop=source.stop.bind(source)
    source.start=(...args)=>{
      if(args[2]===4.98) {
        starts++
        const b=source.buffer
        slots=Math.round(b.duration/5)
        if(Math.abs(b.duration-slots*5)>.2||slots<2)throw Error(id+' bad duration '+b.duration)
        for(let n=0;n<slots;n++){
          const data=b.getChannelData(0).subarray(5*n*b.sampleRate,5*(n+1)*b.sampleRate)
          if(!data.some(v=>Math.abs(v)>.025)||!data.every(Number.isFinite))throw Error(id+' invalid cue '+n)
        }
        source.addEventListener('ended',()=>finished.add(source))
        source.stop=()=>{finished.add(source);stop()}
      }
      start(...args)
    }
    return source
  }
  try{
    if(!window.SceneBank[id]||!window.SceneAudio)throw Error(id+' missing bank')
    G.phase='seekPhase';G.multi=true;mp.lastStart={round:'b'}
    mp.phaseEndsAt=mpHostNow()+1000*(hideSecs()+seekSecs()-4)
    playerPos.set(0,0,0)
    audioCtx=ctx;soundOn=true
    weather.prepare(id)
    const prepared=decodes
    for(let i=0;i<130&&!starts;i++){
      weather.update()
      if(!starts){await new Promise(done=>setTimeout(done,15));now+=.125}
    }
    if(!starts||!prepared||decodes!==prepared)throw Error(id+' play or predecode failed '+[starts,prepared,decodes])
    const out=await ctx.startRendering()
    if(!out.getChannelData(0).some(v=>Math.abs(v)>.001))throw Error(id+' muted')
    soundOn=false;weather.update()
    if(finished.size!==starts)throw Error(id+' leaked voices')
    return slots
  }finally{
    weather.clear();G.phase='menu';G.multi=false
    audioCtx=original;soundOn=enabled
  }
}
async function weaponCheck(id){
  const check=(ok,msg)=>{if(!ok)throw Error(id+" "+msg)}
  const ctx=new OfflineAudioContext(2,24000*11,24000)
  const original=audioCtx,enabled=soundOn
  let now=0
  Object.defineProperties(ctx,{state:{value:"running"},currentTime:{get:()=>now}})
  const starts=[],create=ctx.createBufferSource.bind(ctx)
  ctx.createBufferSource=()=>{
    const src=create(),start=src.start.bind(src)
    src.start=(...args)=>{starts.push(src.buffer);start(...args)}
    return src
  }
  try{
    G.phase="seekPhase";audioCtx=ctx;soundOn=true
    const mix=combatBus()
    check(mix.map===id&&combatRooms[id],"room mix missing")
    check(Object.values(window.WaterBank).flat().length===31,"missing gun assets")
    // Confirm every burst cycles its own three pre-mixed variations at real weapon intervals.
    for(let k=1;k<=7;k++){
      const n=starts.length
      for(let j=0;j<3;j++){
        combatSound("shot"+k)
        now+=duelWeapons[k].delay/1000
      }
      const group=starts.slice(n)
      check(group.length===3&&new Set(group).size===3,"shot variants "+k)
      check(group.every(b=>b.duration*1000<duelWeapons[k].delay&&b.getChannelData(0).some(x=>Math.abs(x)>.2)),"shot length or level "+k)
    }
    const contact={},start=new THREE.Vector3(0,1,0),dir=new THREE.Vector3(1,0,0)
    const box={minX:1,maxX:1.3,minY:0,maxY:2,minZ:-1,maxZ:1}
    for(const [tag,key] of [["crate","wood"],["tank","metal"],["glass","glass"],["tile","stone"]]){
      const first={...box,coverType:tag},last={...box,minX:2,maxX:3,coverType:"truck"}
      for(const obstacles of [[first,last],[last,first]]){
        check(waterRange(start,dir,3,obstacles,false,contact)===1&&contact.surface===key,"surface "+tag)
      }
      combatSound("splash",start,.30,1,contact);now+=.19
    }
    combatSound("pass",camera.position,.28,1,{dir});now+=.3
    for(const key of ["shield","hit","kill","pop","splash"]){combatSound(key);now+=.24}
    check(starts.length===31&&new Set(starts).size===31,"shared or dropped clips")
    for(let j=0;j<25;j++)combatSound("shot7",camera.position)
    const n=starts.length
    combatSound("shot7");combatSound("hit")
    check(starts.length===n+2&&mix.until.length<=18,"priority and voice budget")
    soundOn=false;combatSound("shot1")
    check(starts.length===n+2,"mute failed")
    const out=await ctx.startRendering()
    for(let i=0;i<2;i++){
      const ch=out.getChannelData(i)
      check(ch.every(x=>Number.isFinite(x)&&Math.abs(x)<1)&&ch.some(x=>Math.abs(x)>.04),"bad output")
    }
    check(out.getChannelData(0).some((v,i)=>Math.abs(v-out.getChannelData(1)[i])>.002),"missing stereo")
    return [...new Set(MESH_COLLIDERS.map(waterSurface))]
  }finally{
    stopCombatAudio();combatBank=null;audioCtx=original;soundOn=enabled;G.phase="menu"
  }
}
async function inspect(id){
  const check=(ok,msg)=>{if(!ok)throw Error(id+' '+msg)}
  const old=activeStation,root=old.root
  applyMap(id,null)
  check(activeStation.id===id&&activeStation.root.visible,'wrong map')
  if(old!==activeStation&&!old.battleOnly)check(!old.root&&!root.parent,'old map not released')
  const layer=weather.prepare(id)
  check(layer&&layer.parent===null,'not staged off scene')
  check(layer.geometry.attributes.origin.array.every(Number.isFinite),'particle coordinates')
  const pools=Array.from(layer.geometry.attributes.origin.array).filter((k,i)=>i%4===3&&k===8).length
  const rainy=['taipei','hunter','marvelcity','onepiece','mugen','harbor','park'].includes(id)
  check(rainy?pools>=5:pools===0,'ground water '+pools)
  const n=MESH_COLLIDERS.length,settings=JSON.stringify(prefs)
  const light=()=>[moonLight.intensity,skyFill.intensity,moonLight.color.getHex(),skyFill.color.getHex(),
    scene.background.getHex(),scene.fog?.color.getHex()].join('/')
  const before=light()
  const w=320,h=540
  renderer.setPixelRatio(1)
  renderer.setSize(w,h,false)
  camera.aspect=w/h;camera.fov=75;camera.far=90;camera.updateProjectionMatrix()
  const [x,z]=MAP_SPAWN[id]
  camera.position.set(x,1.52,z)
  camera.lookAt(0,1,0)
  if(id==='hunter'){camera.position.set(0,4.2,-3.5);camera.lookAt(0,3.5,-9)}
  if(id==='home'){camera.position.set(0,1.5,-3.6);camera.lookAt(0,1.7,-7)}
  if(id==='marvelspace'||id==='marvelhq'){camera.position.set(id==='marvelhq'?6:0,2.42,-2);camera.lookAt(camera.position.x,2,-8)}
  if(id==='mugen'){camera.position.set(.15,1.19,-.29);camera.lookAt(1.49,1.25,-1.07)}
  if(id==='bunker'){camera.position.set(-2.13,2.42,4.46);camera.lookAt(-2.13,2.6,1.86)}
  menuMini.group.visible=player.group.visible=seeker.group.visible=false
  G.multi=true;G.phase='seekPhase'
  mp.lastStart={round:'b'}  // even seed, clear first
  const tick=sec=>{
    mp.phaseEndsAt=mpHostNow()+1000*(hideSecs()+seekSecs()-sec)
    weather.update()
    return weather.amount.value
  }
  const sea=id==='onepiece',fair=id==='yangmei',cycle=id==='vale'||id==='marvelcity'
  check(tick(sea?2:30)===0&&light()===before,'clear phase')
  const air=weather.atmosphere(id)
  check(air.parent===scene&&air.userData.noCollider&&!air.material.depthWrite,'visual-only air')
  check(air.geometry.instanceCount>0&&air.geometry.instanceCount<350,'air budget')
  for(const key of ['origin','params','ink']){
    const attr=air.geometry.attributes[key]
    check(attr.count===air.geometry.instanceCount&&attr.array.every(Number.isFinite),'invalid '+key)
  }
  const visibleAir=()=>scene.children.filter(item=>item.name.startsWith('ambience-'))
  check(visibleAir().length===1&&air.material.uniforms.airSheet.value.image.width===768,'air atlas')
  const draw=()=>{
    renderer.render(scene,camera)
    check(renderer.getContext().getError()===0,'WebGL error')
    return renderer.info.render.calls
  }
  draw()
  let count=draw()
  if(sea){
    const ship=activeStation.root.getObjectByName('passage'),bird=ship.getObjectByName('gull0')
    const island=ship.getObjectByName('islet0')
    const pos=bird.position.clone(),wing=bird.children.at(-1).rotation.z,z=island.position.z
    const cameraPose=camera.matrixWorld.clone(),deck=activeStation.colliderGroup.matrixWorld.clone()
    check(ship.userData.scenery&&ship.userData.noCollider,'ship scenery')
    tick(4)
    check(bird.position.distanceTo(pos)>5&&island.position.z>z+2,'flight and sailing')
    check(Math.abs(bird.children.at(-1).rotation.z-wing)>.1,'wing hinges')
    let peak=0,changes=0,prev=0
    for(let frame=0;frame<=1800;frame++){
      const k=tick(frame*.1)
      peak=Math.max(peak,Math.abs(ship.rotation.z))
      check(Math.abs(k-prev)<.022,'gradual transition')
      if(prev<1&&k===1)changes++
      prev=k
    }
    check(peak>.01&&peak<.019&&changes===3,'bounded roll / recurring rain')
    check(camera.matrixWorld.equals(cameraPose)&&activeStation.colliderGroup.matrixWorld.equals(deck),'aim and deck')
    check(tick(24)===1&&tick(60)===0&&tick(96)===1,'early rain, sun, rain')
  }else if(fair){
    for(let t=0;t<=210;t++)check(tick(t)===0&&!layer.visible&&light()===before,'rain in the night market')
  }else if(id==='taipei'){
    check(tick(57)>0&&!layer.visible,'dusk')
    check(tick(90)===1&&layer.visible,'rain at night')
  }else{
    let half=0
    for(let s=60;s<115;s++)if(tick(s)>.01&&weather.amount.value<.99)half++
    check(half>=8&&half<=10,'fade duration')
  }
  check(tick(sea?40:118)===Number(!fair)&&(light()!==before)===!fair,'second phase')
  if(sea){
    // Gulls and islands move into/out of the frustum. Isolate rain at the same instant.
    check(layer.visible,'missing squall')
    layer.visible=false
    count=draw()
    layer.visible=true
  }
  const wet=draw()
  const particles=!fair&&id!=='office2'
  check(wet-count===Number(particles),'extra draws '+(wet-count))
  check(layer.visible===particles,'missing weather')
  const img=renderer.domElement.toDataURL('image/jpeg',.88).split(',')[1]
  weather.clear()
  check(!layer.parent&&!air.parent&&light()===before,'not restored')
  // The adventure has no match countdown. Use the same course seconds and
  // seed a solo player or a co-op room supplies, even after a full cycle.
  const previousMode=G.mode
  G.mode='adventure';G.phase='play';G.multi=false
  const adventure=sec=>{
    weather.adventure(sec,1729)
    check(air.parent===scene&&visibleAir().length===1,'adventure atmosphere at '+sec)
    check(weather.time.value===sec,'adventure clock at '+sec)
    check(Number.isFinite(weather.amount.value)&&weather.amount.value>=0&&weather.amount.value<=1,
      'invalid adventure intensity at '+sec)
    return weather.amount.value
  }
  const bursts=()=>scene.getObjectByName('taipei-fireworks')
  const strong=sec=>{
    const intensity=adventure(sec)
    check(intensity>0&&light()!==before,'missing adventure transition at '+sec)
    check(layer.visible===particles,'adventure weather layer at '+sec)
    if(rainy){
      const density=layer.material.uniforms.rain.value
      check(layer.parent===scene&&layer.visible&&pools>=5&&(density<0?intensity:density)>0,
        'missing adventure rain or puddles at '+sec)
    }
    if(fair)check(!pools&&!layer.visible,'rain in adventure night market')
    if(id==='vale')check(layer.visible&&layer.material.uniforms.flakes.value>0,'missing adventure snow')
    if(id==='taipei')check(!bursts()?.visible&&layer.material.uniforms.pools.value>0,'Taipei downpour')
    return intensity
  }
  const fireworks=sec=>{
    adventure(sec)
    const stars=bursts()
    const {rain,pools}=layer.material.uniforms
    check(layer.visible&&rain.value===0&&pools.value>0&&pools.value<=1,'puddles after rain at '+sec)
    check(stars?.visible&&stars.geometry.drawRange.count>0,'missing adventure fireworks at '+sec)
    check(stars.geometry.attributes.position.array.every(Number.isFinite),'invalid firework coordinates')
  }
  check(adventure(0)===0&&!layer.visible&&!bursts()?.visible,'adventure should start clear')
  const peak=strong(40)
  draw()
  if(id==='taipei'){fireworks(80);draw()}
  check(adventure(110)===0&&!layer.visible&&!bursts()?.visible,'adventure weather did not clear')
  check(strong(160)===peak,'adventure weather did not repeat')
  if(id==='taipei')fireworks(200)
  weather.clear()
  check(!layer.parent&&visibleAir().length===0&&!scene.getObjectByName('taipei-night')&&light()===before&&
    weather.amount.value===0&&layer.material.uniforms.pools.value===0,
    'leaked adventure weather or lights')
  G.mode=previousMode;G.phase='seekPhase';G.multi=true
  mp.lastStart={round:'a'}
  if(id==='taipei'){
    tick(119)
    const stars=scene.getObjectByName('taipei-fireworks')
    check(!stars.visible&&layer.visible,'61 seconds remaining')
    tick(120)
    check(stars.visible&&!layer.visible,'firework start')
    tick(179)
    check(stars.visible&&draw()===count+1,'fireworks draw')
    tick(180)
    check(!stars.visible,'overtime')
    weather.clear()
    check(!scene.getObjectByName('taipei-night'),'leftover scenery')
  }else if(cycle){
    const density=layer.material.uniforms[id==='vale'?'flakes':'rain']
    // Seed "a" starts the ten-second cloud transition at 77 seconds.
    check(tick(30)===0&&tick(86)>.96&&!layer.visible,'cloud front')
    check(tick(99)===1&&density.value===.28&&layer.visible,'light precipitation')
    check(tick(117)===1&&density.value===1&&layer.visible,'heavy precipitation')
    check(tick(145)===0&&!layer.visible&&light()===before,'clear after storm')
  }else if(fair){
    check(tick(30)===0&&tick(118)===0&&!layer.visible&&light()===before,'permanent clear night')
  }else check(tick(30)===1&&tick(sea?60:118)===0&&light()===before,'reverse transition')
  check(n===MESH_COLLIDERS.length&&JSON.stringify(prefs)===settings,'changed gameplay or preferences')
  weather.clear();G.phase='menu';G.multi=false
  return {img,count,wet,pools}
}
;(async()=>{
  const html=require('./partial-lobby.cjs')()
    .replace('function animate(){','function animate(){return;')
  const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking','--mute-audio']})
  try{
    const p=await b.newPage({viewport:{width:320,height:540},hasTouch:true,isMobile:true,serviceWorkers:'block'})
    const errors=[],requests=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'&&/GL_|THREE|shader/i.test(m.text()))errors.push(m.text().slice(-1400))})
    await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}}})
    await p.route('**/*',r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:'text/html',body:html})
      requests.push(file)
      if(/^(water-bank\.js|scene-(audio|bank)\.js|game-assets\.js|arena\.js|assets\/[a-z0-9]+\.(bin|pack|json))$/.test(file)){
        return r.fulfill({path:path.join(__dirname,'..',file)})
      }
      return r.abort()
    })
    await p.goto('https://localhost/',{timeout:90000})
    await p.waitForSelector('#bootCover',{state:'detached',timeout:90000})
    assert.deepEqual(errors,[])
    const ids=await p.evaluate(()=>Object.keys(stationMaps))
    assert.equal(ids.length,20)
    const courses=await p.evaluate(()=>runSoloData.courses.slice(1).map(([id])=>id))
    assert.deepEqual(courses.sort(),[...ids].sort(),'all adventure stages must have a weather test')
    let cues=0
    for(const id of ids){
      await p.evaluate(prepare,id)
      const loaded=requests.length
      const {img,count,wet,pools}=await p.evaluate(inspect,id)
      cues+=await p.evaluate(soundCheck,id)
      const materials=await p.evaluate(weaponCheck,id)
      assert.deepEqual(requests.slice(loaded),[],id+' requested more files during play')
      if(process.env.WEATHER_SHOTS)fs.writeFileSync(path.join(process.env.WEATHER_SHOTS,'rain-'+id+'.jpg'),Buffer.from(img,'base64'))
      console.log(id,count,wet,pools,materials.join(","))
      assert.deepEqual(errors,[])
    }
    assert.equal(cues,64)
    console.log("PASS 7 water guns × 20 maps, 31 distinct buffers, room reflections, surface hits, saturation, mute")
    console.log('PASS',cues,'audio clips predecoded per map, playback and mute')
    assert(requests.includes('assets/mugen.pack')&&requests.includes('assets/canyon.bin'),'missing preloaded maps')
    console.log('PASS 20 adventure maps, recurring weather, 7 rainy maps with puddles, Taipei fireworks and dry night market')
    console.log('PASS 20 portrait maps, weather cycles, no downloads after each warmup, 0-1 additional draw, lights and settings restored')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
