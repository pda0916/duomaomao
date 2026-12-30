// node tests/scenery-shell.cjs — offline, generated and downloaded render geometry.
const assert=require('node:assert/strict'),path=require('node:path')
const {chromium}=require('playwright-core')

function fixtures(){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)}
  const T=THREE,cam=new T.PerspectiveCamera(65,.6,.03,90)
  cam.position.set(1,.5,6)
  cam.lookAt(1,.5,.5)
  cam.updateMatrixWorld(true)
  function block(x,y=.5){
    const o=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x37adde}))
    o.position.set(x,y,.5)
    return o
  }
  const root=new T.Group(),a=block(.5),b=block(1.5)
  root.add(a,b)
  const pass=buildSceneryPass(root),mesh=pass.holder.children[0]
  check(pass.stats.joinedPanels===2&&pass.stats.removedFaces===2,'paired panels')
  check(mesh.geometry.index.count===60&&mesh.geometry.attributes.panelSpan.count===40,'visible faces and bevels')
  check(!mesh.isInstancedMesh&&mesh.material.vertexColors,'single mesh and colors')
  pass.update(cam)
  check(mesh.visible&&!a.visible&&!b.visible,'shell draw')
  pass.restore()
  faded.set(a,a.material)
  pass.update(cam)
  check(!mesh.visible&&a.visible&&b.visible,'fade exposes the original sides')
  pass.restore()
  faded.delete(a)
  pass.dispose()
  function cuts(x,y,angle=0){
    b.position.set(x,y,.5)
    b.rotation.y=angle
    root.updateMatrixWorld(true)
    const stats={joinedPanels:0,removedFaces:0}
    const shell=sceneryPanelShell([a,b],stats)
    shell?.dispose()
    return stats.removedFaces
  }
  check(cuts(1.5,.75)===0&&cuts(1.5001,.5)===0,'partial coverage or small air gap')
  check(cuts(1.5,.5,.1)===0,'rotated part')
  check(cuts(1.4,.5)===2&&cuts(.5,.5)===6,'internal and duplicate faces')
  check(cuts(1.5,.5)===2,'touching pieces')
  // Mixed field batches retain the curve and both near and far index streams.
  root.add(new T.Mesh(new T.SphereGeometry(.1,24,12),a.material))
  const steps=batchField(root,new T.MeshPhongMaterial({vertexColors:true}))
  while(!steps.next().done){}
  const g=root.children[0].geometry,lod=sceneryLOD(g,fieldDetails.get(g).curves)
  check(lod&&lod.far.index.count<g.index.count,'test needs a distant curve')
  const before=g.index.array.slice(),packed=sceneryFieldShell(g,lod,{fieldShells:0,removedFaces:0})
  check(packed.near.index.count===g.index.count-12&&packed.far.index.count===lod.far.index.count-12,'both LODs')
  check(before.every((v,i)=>g.index.array[i]===v),'original index changed')
  for(const k of Object.keys(g.attributes)){
    check(packed.near.attributes[k]===g.attributes[k]&&packed.far.attributes[k]===g.attributes[k],'copied vertex data')
  }
  g.attributes.position.setY(1,.86)
  check(sceneryFieldShell(g,lod,{})===lod,'edited face mistaken for box')
}

async function verify(id){
  const map=stationMaps[id]
  async function build(prebuilt){
    const plan=planField(map,prebuilt)
    await plan.loading
    while(!plan.ready)plan.steps.next()
    if(!!plan.prebuilt!==prebuilt)throw Error(id+' wrong field source')
    const pass=buildSceneryPass(plan.root)
    const {fieldShells,removedFaces}=pass.stats
    pass.dispose()
    clearFieldArt({...plan,uploaded:true})
    return {fieldShells,removedFaces}
  }
  return [await build(false),await build(true)]
}

async function main(){
  const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:530},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement('canvas')}render(){}setSize(){}setPixelRatio(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await page.route('**/*',r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:'text/html',body:html})
      if(file==='game-assets.js'){
        // Compare a completed download with a live build. Avoid timing the
        // Playwright file transfer against the game's 2.6 s fallback timer.
        // Keep the real manifest, digest check, unpacker and installer.
        const source=require('node:fs').readFileSync(path.join(__dirname,'..',file),'utf8')
        return r.fulfill({contentType:'text/javascript',body:source.replace('api.prepare=id=>{',`
          api.primeTestField=async id=>{
            const file=fields.get(id)
            const response=await fetch(fileURL(file))
            const blob=await response.blob()
            if(!response.ok||!await valid(blob,file[1],file[2]))throw Error(id+' invalid package')
            temporary.clear()
            temporary.set(file[0],blob)
          }
          api.prepare=id=>{`)})
      }
      if(/^assets\/[a-z0-9]+\.(?:bin|json|pack)$/.test(file))
        return r.fulfill({path:path.join(__dirname,'..',file)})
      return r.abort()
    })
    await page.goto('https://localhost/',{timeout:90000})
    await page.waitForSelector('#bootCover',{state:'detached',timeout:30000})
    await page.evaluate(()=>GameAssets.ready)
    await page.evaluate(fixtures)
    const ids=await page.evaluate(()=>Object.keys(stationMaps).filter(battleOnly))
    assert.equal(ids.length,6)
    for(const id of ids){
      await page.evaluate(id=>GameAssets.primeTestField(id),id)
      const [live,pack]=await page.evaluate(verify,id)
      assert.deepEqual(live,pack,id+' generated and prebuilt shells differ')
      assert(live.removedFaces>0&&live.fieldShells>0,id)
      console.log(id,live)
    }
    assert.deepEqual(errors,[])
    console.log('PASS static shells, partial overlaps, fade fallback, near and far detail, six field packages')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
