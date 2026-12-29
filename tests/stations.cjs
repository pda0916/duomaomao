// Playwright portrait test. Compare the same map before and after unpacking its static parts.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..')
async function inspect(){
  await GameAssets.ready
  const check=(v,key)=>{if(!v)throw Error(key)}
  const live=()=>Object.values(stationMaps).filter(w=>w.build&&w.root)
  check(live().length===1&&currentBase==='home','startup')
  const ids=Object.values(stationMaps).filter(w=>w.build&&w!==activeStation).map(w=>w.id).concat('home')
  check(ids.length===14,'ordinary maps')
  const sea=GameAssets.extraFiles.find(row=>row[0]==='onepiece.pack')
  const cached=await GameAssets.pack(sea)
  check(cached?.size===sea[1],'slow ship download')
  const again=await GameAssets.pack(sea)
  check(again?.size===sea[1],'ship cache')
  const surfaces=new Map(),original=stationSurface
  stationSurface=(key,fn)=>{
    const t=original(key,fn)
    surfaces.set(key,t)
    return t
  }
  function pixels(t){
    const img=t.image,canvas=document.createElement('canvas')
    canvas.width=img.width;canvas.height=img.height
    const c=canvas.getContext('2d',{willReadFrequently:true})
    c.drawImage(img,0,0)
    return c.getImageData(0,0,img.width,img.height).data
  }
  function snapshot(id){
    let meshes=0,vertices=0,shadows=0
    activeStation.root.traverse(o=>{
      if(!o.isMesh)return
      meshes++;vertices+=o.geometry.attributes.position.count
      if(o.castShadow)shadows++
    })
    check(live().length===1&&currentBase===id&&ghostNavigation().baked,id+' release/navigation')
    const table=[...surfaces].map(([k,t])=>[k,t.image.width,t.image.height,t.anisotropy,t.colorSpace,t.wrapS,t.wrapT,t.repeat.x,t.repeat.y])
    return JSON.stringify([meshes,vertices,shadows,MESH_COLLIDERS.length,MAP_ITEMS[id].length,table])
  }
  const results=[]
  try{
    for(const id of ids){
      surfaces.clear()
      applyMap(id,null)
      const expected=snapshot(id),src=[...surfaces].map(([key,t])=>[key,pixels(t)])
      check(src.length>0,id+' textures')
      surfaces.clear()
      applyMap(id==='home'?'office2':'home',null)
      surfaces.clear()
      await prepareStationPack(id)
      check(stationRequest?.ready?.shapes.size,id+' shapes')
      applyMap(id,null)
      check(activeStation.prebuilt,id+' fallback')
      const actual=snapshot(id)
      check(actual===expected,id+' '+actual+' vs '+expected)
      let delta=0
      for(const [key,ref] of src){
        const t=surfaces.get(key)
        check(t.userData.packedSurface,id+' '+key)
        const received=pixels(t)
        let sum=0
        // Compare visible light, premultiplying alpha for the translucent contact shadow.
        for(let i=0;i<ref.length;i+=4){
          sum+=Math.abs(received[i+3]-ref[i+3])
          for(let k=i;k<i+3;k++)sum+=Math.abs(received[k]*received[i+3]-ref[k]*ref[i+3])/255
        }
        delta=Math.max(delta,sum/ref.length)
      }

      results.push([id,JSON.parse(actual)[0],delta])
    }
  }finally{stationSurface=original}
  check(!galleryCache.size,'gallery retained')
  selectMap('onepiece')
  selectMap('office2')
  for(let i=0;i<160&&currentBase!=='office2';i++)await new Promise(r=>setTimeout(r,40))
  check(currentBase==='office2'&&activeStation.prebuilt,'menu selection')
  selectMap('vale')
  startHide()
  check(currentBase==='vale'&&G.mode==='hide','immediate start')
  return results
}
async function main(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const p=await browser.newPage({viewport:{width:360,height:596},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[],requests=[]
    p.on('pageerror',e=>errors.push(e.message))
    const html=require('./partial-lobby.cjs')().replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      window.NoGpu=class{constructor(){this.shadowMap={};this.domElement=document.createElement('canvas')}render(){}setSize(){}setPixelRatio(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await p.route('**/*',async r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:'text/html',body:html})
      if(file==='game-assets.js')return r.fulfill({contentType:'text/javascript',path:path.join(root,file)})
      if(/^assets\/[a-z0-9]+\.(pack|json|bin)$/.test(file)){
        requests.push(file)
        if(file==='assets/onepiece.pack'){
          const count=requests.filter(x=>x===file).length
          if(count===1)return r.abort()
          if(count===2)await new Promise(resolve=>setTimeout(resolve,3200))
        }
        return r.fulfill({path:path.join(root,file)})
      }
      return r.abort()
    })
    await p.goto('https://localhost/',{timeout:90000})
    await p.waitForFunction(()=>window.GameAssets?.ready)
    const results=await p.evaluate(inspect)
    assert(results.every(r=>r[2]<.25),'lighting delta')
    assert.deepEqual(errors,[])
    assert.equal(requests.filter(x=>x==="assets/onepiece.pack").length,2)
    // One pack per map plus the shared navigation grid and one simulated retry.
    assert.equal(requests.filter(x=>x==="assets/chronocat.pack").length,1)
    assert.equal(requests.length,results.length+2,requests.join(', '))
    assert.equal(new Set(requests).size,results.length+1)
    console.log('PASS 14 ordinary maps, lighting, geometry, collision counts, navigation, switching and reuse',results)
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
