// Real portrait WebGL, including the complete download gate. Never contacts public rooms.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
async function view({id,capture}){
  const w=360,h=565,world=stationMaps[id]
  mp.battle=!!world.battleOnly
  await warmRoundAssets(mp.battle,id,()=>true)
  const old=stagedScenery?.pass
  applyMap(id,null)
  const shots=[]
  const [relief,cube]=mapFinish.detail(id)
  if(!relief||relief.image.width<1536||relief.image.height<1536||!cube?.isCubeTexture||
    cube.image.length!==6||cube.image.some(f=>f.width!==512||f.height!==512))throw Error(id+' missing HD maps')
  if(Object.keys(stationMaps).some(k=>k!==id&&mapFinish.detail(k).length))throw Error(id+' stale textures')
  const details=()=>world.root.children.filter(o=>o.userData.fineSet===id)
  if(details().length!==1)throw Error(id+' missing or repeated scenery pass')
  addFineProps(world.root,id)
  if(details().length!==1)throw Error(id+' repeated scenery on reuse')
  let accents=0,extraTriangles=0
  let count=0,floors=0
  world.root.traverse(o=>{
    if(o.name==='fine-'+id){
      accents++
      extraTriangles+=o.geometry.index.count/3
      if(!o.userData.noCollider||MESH_COLLIDERS.some(c=>c.mesh===o))throw Error(id+' solid ornament')
      if(!o.geometry.attributes.position.array.every(Number.isFinite))throw Error(id+' invalid ornament geometry')
    }
    if(o.material&&mapFinish.has(o.material)){
      count++
      if(o.material.map?.userData.groundSurface)floors++
    }
  })
  if(!accents||extraTriangles>11000)throw Error(id+' unexpected ornament triangle count '+extraTriangles)
  const cam=new THREE.PerspectiveCamera(70,w/h,.055,90),[x,z]=MAP_SPAWN[id]
  renderer.setPixelRatio(1)
  renderer.setSize(w,h,false)
  renderer.info.autoReset=false
  for(const o of scene.children)if(o!==world.root&&!o.isLight&&o!==moonLight.target)o.visible=false
  const draw=[]
  for(const angle of [0,1]){
    if(angle){cam.position.set(1.25,1.7,1.35);cam.lookAt(-1,.35,-3)}
    else{cam.position.set(x,1.55,z);cam.lookAt(id==='home'?-.46:0,.64,id==='home'?-4:0)}
    renderer.render(scene,cam)
    renderer.info.reset()
    renderer.render(scene,cam)
    const {calls,triangles}=renderer.info.render,gl=renderer.getContext()
    if(gl.getError()!==gl.NO_ERROR)throw Error(id+' WebGL error')
    draw.push([calls,triangles])
    if(capture)shots.push(renderer.domElement.toDataURL('image/png').split(',')[1])
  }
  return {count,floors,shots,prepared:!!old&&old===sceneryPass,draw,prebuilt:world.prebuilt,
    shadows:moonLight.shadow.map?.width}
}
async function main(){
  const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--mute-audio','--disable-background-networking']})
  try{
    const p=await b.newPage({viewport:{width:360,height:565},hasTouch:true,isMobile:true,serviceWorkers:'block'})
    const errors=[],data=[]
    p.on('pageerror',err=>errors.push(err.message))
    p.on('console',msg=>{
      if(/THREE.WebGLProgram|VALIDATE_STATUS|shader error/i.test(msg.text()))errors.push(msg.text().slice(0,1200))
    })
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:frame(f)
    })
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.origin!=='https://localhost')return r.abort()
      const file=u.pathname.slice(1)||'index.html'
      if(!/^(index\.html|(?:vendor\/qr\.min|server\/home-run|[a-z-]+)\.(?:js|css)|assets\/[a-z0-9]+\.(?:pack|bin|json))$/.test(file))return r.abort()
      if(file.startsWith('assets/'))data.push(file)
      return r.fulfill({path:path.join(__dirname,'..',file)})
    })
    await p.goto('https://localhost/',{waitUntil:'commit'})
    await p.waitForFunction(()=>window.assetBoot?.ready&&!document.querySelector('#bootCover'),null,{timeout:85000})
    const state=await p.evaluate(()=>({ids:Object.keys(stationMaps).sort(),tiles:GameAssets.finishes.ids,size:GameAssets.totalBytes,maps:GameAssets.bytes}))
    console.log('Boot',state.size,state.maps,data.length)
    assert.deepEqual(state.ids,state.tiles)
    assert.equal(state.ids.length,20)
    assert.equal(data.filter(n=>n.startsWith('assets/vista')).length,20)
    const total=data.length
    for(const id of state.ids){
      const {shots,...result}=await p.evaluate(view,{id,capture:!!process.env.FINISH_SHOT})
      console.log(id,JSON.stringify(result))
      if(shots.length)shots.forEach((s,i)=>fs.writeFileSync(process.env.FINISH_SHOT+id+'-'+i+'.png',Buffer.from(s,'base64')))
      assert.deepEqual(errors,[])
      assert(result.count>1&&result.floors>=1,id+' missing surface detail')
      assert(result.prepared,id+' rebuilt scenery')
      assert([2048,3072].includes(result.shadows),id+' low-resolution shadows')
    }
    // Re-enter the park in battle after its original world has been released.
    // Detached collision boxes must not invalidate the prepared render pass.
    await p.evaluate(async()=>{
      const id='chronocat'
      mp.battle=true
      await warmRoundAssets(true,id,()=>true)
      const ready=stagedScenery?.pass
      applyMap(id,null)
      if(!ready||sceneryPass!==ready||stagedScenery)throw Error('battle discarded prepared park')
      const shell=activeStation.chronoShell
      const stack=()=>MESH_COLLIDERS.find(b=>b.itemId==='stack1'&&b.mesh?.parent===shell)
      if(shell.parent||!stack())throw Error('missing or visible park collider')

      // A real layout edit must still invalidate the old visuals and move the box.
      cancelGameAssets()
      await warmRoundAssets(true,id,()=>true)
      const stale=stagedScenery?.pass
      applyMap(id,{theme:id,stack1:{x:2.8,z:13.8,rot:Math.PI/2}})
      if(!stale||sceneryPass===stale||stagedScenery||stale.holder.parent)throw Error('stale park layout')
      const box=stack()
      if(!box||Math.abs(box.minX-2.09)>.001||Math.abs(box.maxZ-14.775)>.001)
        throw Error('moved book stack collider out of sync')
    })
    assert.deepEqual(errors,[])
    assert.equal(data.length,total,'extra downloads during play')
    console.log('PASS 20 maps with surface and baked lighting, 40 portrait views, no in-game downloads')
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
