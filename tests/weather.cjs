// node tests/weather.cjs — isolated portrait WebGL, downloaded map package, no public rooms.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function inspect(id){
  const check=(ok,msg)=>{if(!ok)throw Error(id+' '+msg)}
  mp.battle=!!stationMaps[id].battleOnly
  await warmRoundAssets(mp.battle,id,()=>true)
  applyMap(id,null)
  const layer=weather.prepare(id)
  check(layer&&layer.parent===null,'not staged off scene')
  check(layer.geometry.attributes.origin.array.every(Number.isFinite),'particle coordinates')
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
  check(tick(30)===0&&light()===before,'clear phase')
  const draw=()=>{
    renderer.render(scene,camera)
    check(renderer.getContext().getError()===0,'WebGL error')
    return renderer.info.render.calls
  }
  draw()
  const count=draw()
  let half=0
  for(let s=60;s<115;s++)if(tick(s)>.01&&weather.amount.value<.99)half++
  check(half>=8&&half<=10,'fade duration')
  check(tick(118)===1&&light()!==before,'second phase')
  const wet=draw()
  check(wet-count===Number(id!=='office2'),'extra draws '+(wet-count))
  check(layer.visible===(id!=='office2'),'missing weather')
  const img=renderer.domElement.toDataURL('image/jpeg',.88).split(',')[1]
  weather.clear()
  check(!layer.parent&&light()===before,'not restored')
  mp.lastStart={round:'a'}
  check(tick(30)===1&&tick(118)===0&&light()===before,'reverse transition')
  check(n===MESH_COLLIDERS.length&&JSON.stringify(prefs)===settings,'changed gameplay or preferences')
  weather.clear();G.phase='menu';G.multi=false
  return {img,count,wet}
}
;(async()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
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
      if(/^(game-assets\.js|arena\.js|assets\/[a-z]+\.(bin|json))$/.test(file)){
        requests.push(file)
        return r.fulfill({path:path.join(__dirname,'..',file)})
      }
      return r.abort()
    })
    await p.goto('https://localhost/',{timeout:90000})
    await p.waitForSelector('#bootCover',{state:'detached',timeout:90000})
    assert.deepEqual(errors,[])
    const ids=await p.evaluate(()=>Object.keys(stationMaps))
    assert.equal(ids.length,17)
    const loaded=requests.length
    for(const id of ids){
      const {img,count,wet}=await p.evaluate(inspect,id)
      if(process.env.WEATHER_SHOTS)fs.writeFileSync(path.join(process.env.WEATHER_SHOTS,'rain-'+id+'.jpg'),Buffer.from(img,'base64'))
      console.log(id,count,wet)
      assert.deepEqual(errors,[])
    }
    assert.equal(requests.length,loaded)
    console.log('PASS 17 portrait maps, both transitions, no extra downloads, 0-1 additional draw, lights and settings restored')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
