// Bake six reflection faces and a ground survey from the static world on a
// development machine. Run build-studio.cjs afterwards. No requests leave Edge.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core'),sharp=require('sharp')
const {layout}=require('./build-finishes.cjs')
const dir=path.resolve(__dirname,'../../studio-bake')
async function capture(id){
  const world=stationMaps[id],T=THREE
  mp.battle=!!world.battleOnly
  await warmRoundAssets(mp.battle,id,()=>true)
  applyMap(id,null)
  for(const o of scene.children)if(o!==world.root&&!o.isLight&&o!==moonLight.target)o.visible=false
  renderer.setPixelRatio(1)
  renderer.setSize(512,512,false)
  const [x,z]=MAP_SPAWN[id],camera=new T.PerspectiveCamera(90,1,.045,140)
  camera.position.set(x,1.58,z)
  const shots=[]
  for(const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
    camera.up.set(0,dy?0:-1,dy)
    camera.lookAt(x+dx,camera.position.y+dy,z+dz)
    renderer.render(scene,camera)
    shots.push(renderer.domElement.toDataURL('image/png').split(',')[1])
  }
  return {shots,origin:camera.position.toArray()}
}
async function main(){
  const html=require('../tests/partial-lobby.cjs')().replace('setTimeout(mpStartDiscovery,600);','')
  const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking','--mute-audio']})
  fs.mkdirSync(dir,{recursive:true})
  try{
    const p=await b.newPage({viewport:{width:390,height:680},isMobile:true,serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',e=>{if(/THREE.WebGLProgram|VALIDATE_STATUS/.test(e.text()))errors.push(e.text().slice(0,300))})
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const request=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:request(f)
    })
    await p.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html;charset=utf-8',body:html}):r.abort())
    await p.goto('https://localhost/',{timeout:90000})
    await p.waitForFunction(()=>window.gameReady)
    const ids=await p.evaluate(()=>Object.keys(stationMaps).sort())
    assert.equal(ids.length,19)
    for(const id of ids){
      if(process.argv[2]&&!process.argv.includes(id))continue
      const {shots,origin}=await p.evaluate(capture,id)
      const map=await p.evaluate(layout,id)
      assert.deepEqual(errors,[])
      assert(map.boxes.length&&shots.length===6,id)
      const files=await Promise.all(shots.map((src,i)=>sharp(Buffer.from(src,'base64')).flip().removeAlpha()
        .webp({quality:95,effort:3}).toFile(path.join(dir,id+i+'.webp'))))
      fs.writeFileSync(path.join(dir,id+'.json'),JSON.stringify({...map,origin}))
      console.log(id,map.boxes.length,origin,files.reduce((s,f)=>s+f.size,0))
    }
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
