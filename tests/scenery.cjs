// Run node tests/scenery.cjs on a WebGL2 device. No network or public rooms.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
async function inspect(id){
  const check=(ok,msg)=>{if(!ok)throw Error(id+' '+msg)}
  const world=stationMaps[id],T=THREE,gl=renderer.getContext()
  const before=activeStation,collisions=MESH_COLLIDERS
  mp.battle=world.battleOnly||false
  await warmRoundAssets(mp.battle,id,()=>true)
  check(activeStation===before&&MESH_COLLIDERS===collisions,'preparation changed the live world')
  const prepared=stagedScenery?.pass,first=plannedField?.root.children[0]
  applyMap(id,null)
  check(prepared&&prepared===sceneryPass,'prepared scenery was discarded')
  if(first)check(first.parent===world.root,'prepared art was rebuilt')
  const n=MESH_COLLIDERS.length
  const hook=scene.onBeforeRender
  const w=320,h=540
  renderer.setPixelRatio(1)
  renderer.setSize(w,h,false)
  renderer.info.autoReset=false
  const cam=new T.PerspectiveCamera(80,w/h,.055,90)
  const [x,z]=MAP_SPAWN[id]
  cam.position.set(x,1.55,z)
  cam.lookAt(id==='home'?-.46:0,.78,id==='home'?-4:0)
  for(const o of scene.children)if(o!==world.root&&!o.isLight&&o!==moonLight.target)o.visible=false
  const clock=performance.now.bind(performance)
  const stamp=clock()
  performance.now=()=>stamp
  const counts=[]
  function render(pixels){
    renderer.info.reset()
    renderer.render(scene,cam)
    const {calls,triangles}=renderer.info.render
    if(pixels)gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    check(gl.getError()===gl.NO_ERROR,'WebGL error')
    check(moonLight.shadow.map?.width===(world.battleOnly?3072:2048),'shadow resolution')
    return {calls,triangles}
  }
  try{
    const a=new Uint8Array(w*h*4),b=new Uint8Array(a.length)
    for(let view=0;view<2;view++){
      let fade=()=>{}
      if(view){
        cam.position.set(1.25,2.05,1.35)
        cam.lookAt(-1,.72,-3)
        world.motion.forEach(move=>move(2.34))
        const target=occlusionTargets.find(g=>g.visible&&g.isGroup)
        fade=()=>target?.traverseVisible(o=>{
          if(!o.isMesh||!o.material?.isMaterial||o.material.transparent)return
          faded.set(o,o.material);o.material=o.material.clone();o.material.transparent=true
          o.material.opacity=.2;o.material.depthWrite=false
        })
      }
      resetScenery()
      fade()
      scene.onBeforeRender=()=>{}
      const ref=render(a)
      scene.onBeforeRender=hook
      clearFade()
      render()
      fade()
      const real=render(b),stats={...sceneryPass.stats}
      let diff=0,bad=0
      for(let i=0;i<a.length;i+=4){
        const delta=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))
        diff+=delta
        if(delta>24)bad++
      }
      check(!sceneryPass.rendering&&!sceneryPass.holder.visible&&n===MESH_COLLIDERS.length,'render changes leaked')
      counts.push({before:ref.calls,after:real.calls,trianglesBefore:ref.triangles,trianglesAfter:real.triangles,
                   bad,mean:+(diff/(w*h)).toFixed(4),...stats})
      clearFade()
    }
  }finally{performance.now=clock;scene.onBeforeRender=hook;clearFade()}
  return counts
}
;(async()=>{
  const downloaded=process.argv.includes('--download')
  const html=(downloaded?fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'):require('./partial-lobby.cjs')())
    .replace('setTimeout(mpStartDiscovery,600);','').replace('function animate(){','function animate(){return;')
  const b=await chromium.launch({channel:'msedge',args:['--enable-gpu','--disable-background-networking','--mute-audio']})
  try{
    const p=await b.newPage({viewport:{width:320,height:540},hasTouch:true,isMobile:true,serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    p.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('resource'))console.warn(msg.text().slice(0,280))})
    await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}}})
    await p.route('**/*',r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:'text/html',body:html})
      if(downloaded&&/^(?:vendor\/qr\.min\.js|server\/home-run\.js|[a-z-]+\.(?:js|css)|assets\/[a-z0-9]+\.(bin|json|pack))$/.test(file))
        return r.fulfill({path:path.join(__dirname,'..',file)})
      return r.abort()
    })
    await p.goto('https://localhost/')
    if(downloaded)await p.waitForSelector('#bootCover',{state:'detached'})
    const ids=await p.evaluate(()=>Object.keys(stationMaps))
    assert.equal(ids.length,19)
    const all=[]
    for(const id of ids){
      const views=await p.evaluate(inspect,id)
      if(downloaded)assert(await p.evaluate(()=>!activeStation.battleOnly||activeStation.prebuilt),id)
      console.log(id,JSON.stringify(views))
      all.push(...views)
    }
    assert.deepEqual(errors,[])
    for(const key of ['instances','culled','blocked','far'])assert(all.some(t=>t[key]>0),key+' not exercised')
    for(const t of all)assert(t.bad<320*540*.002&&t.mean<.2,JSON.stringify(t))
    assert(all.reduce((n,t)=>n+t.after-t.before,0)<0)
    console.log('PASS all 19 maps, two portrait views each, full shadows, prepared art reuse, fade and collision isolation')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
