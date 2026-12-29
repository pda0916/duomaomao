// Offline portrait client. Exercise every scenery builder with the clock
// advanced explicitly; no need for an actual minute per map.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const html=require('./partial-lobby.cjs')().replace('function animate(){','function animate(){return;')
function checkMap(id){
  mp.battle=!!stationMaps[id].battleOnly
  applyMap(id,null)
  const check=(ok,info)=>{if(!ok)throw Error(id+' '+info)}
  const root=activeStation.root,list=figurinesIn(root)
  root.traverse(o=>{
    if(o.userData.runFigure)check(figurineRoots.has(o),'missing '+o.userData.runFigure)
  })
  const expected={
    home:0,office2:0,canyon:0,harbor:0,park:0,market:0,bunker:0,taipei:0,
    marvelhq:23,marvelcity:18,marvelspace:15,yangmei:2,vale:9,onepiece:11,
    chronocat:5,budokai:5,sanctuary:4,hunter:6,mugen:7,infinity:16
  }
  check(list.length===expected[id],'expected '+expected[id]+' displays, got '+list.length)
  if(!list.length)return 0
  const boxes=()=>JSON.stringify(MESH_COLLIDERS.map(b=>[b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ]))
  const before=boxes()
  // Local transforms distinguish a real shoulder or hip movement from a
  // rigid tilt of the entire figure. Include groups such as a held sword.
  const pose=o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()]
  const same=(a,b,eps=1e-9)=>a.every((n,i)=>Math.abs(n-b[i])<=eps)
  const replay=[]
  for(const [i,f] of list.entries()){
    const o=f.root,name=(o.userData.runFigure||'display')+' #'+i
    const beat=2+(i*7.083)%25
    moveFigurines(root,null)
    const origin=pose(o),bones=[]
    o.traverse(part=>{
      const bone=figurineBones.get(part)
      if(bone)bones.push({part,step:bone.step,rest:pose(part)})
    })
    const noLegs=id==='yangmei'||(id==='onepiece'&&!o.userData.runFigure)||o.userData.runFigure==='totem2'
    check(bones.some(b=>!b.step),name+' missing arm, paw or fin')
    if(!noLegs)check(bones.some(b=>b.step),name+' missing leg')
    const sample=time=>{
      moveFigurines(root,time)
      check(same(origin,pose(o)),name+' whole figure moved at '+time)
      return bones.map(b=>pose(b.part))
    }
    for(const offset of [.66,1.61]){
      const action=sample(beat+offset),repeat=sample(beat+30+offset)
      for(const [j,b] of bones.entries()){
        check(!same(action[j],b.rest,.001),name+' static '+(b.step?'leg':'arm')+' part '+j)
        check(same(action[j],repeat[j],1e-6),name+' part '+j+' inconsistent after 30s')
      }
    }
    const between=sample(beat+31.1)
    const end=sample(beat+32.25)
    bones.forEach((b,j)=>{
      if(b.step)check(same(between[j],b.rest),name+' missing footfall between steps')
      check(same(end[j],b.rest),name+' part '+j+' drift')
    })
    replay.push({o,name,origin,bones})
    const period=3.16+(i*13%17)*.132,t=period*30+1.11-i*1.819
    moveFigurines(root,t-.4)
    const sizes=Array.isArray(f.eyes)&&f.eyes.map(m=>m.scale.y)
    moveFigurines(root,t)
    check(f.open===0,name+' cannot close')
    if(id==='chronocat')check(o.children[0].morphTargetInfluences[0]===1,name+' eye pose missing on the rendered mesh')
    if(sizes)check(sizes.length&&f.eyes.every((m,k)=>m.scale.y<sizes[k]*.2),name+' no eyes closed')
    moveFigurines(root,t+.4)
    check(f.open===1,name+' cannot reopen')
    if(id==='chronocat')check(o.children[0].morphTargetInfluences[0]===0,name+' stuck closed')
    if(sizes)check(f.eyes.every((m,k)=>Math.abs(m.scale.y-sizes[k])<.0001),name+' eyelid drift')
  }
  check(before===boxes(),'collider drift')
  moveFigurines(root,2.66)
  check(list[0].beat>0,'replay fixture not mid-gesture')
  applyMap(id,null)
  for(const {o,name,origin,bones} of replay){
    check(same(pose(o),origin)&&bones.every(b=>same(pose(b.part),b.rest)),name+' replay pose')
  }
  check(before===boxes(),'mid-gesture replay changed collision geometry')
  return list.length
}
;(async()=>{
  const b=await chromium.launch({channel:'msedge',args:['--mute-audio','--enable-unsafe-swiftshader']})
  try{
    const p=await b.newPage({viewport:{width:360,height:590},hasTouch:true,isMobile:true,serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',e=>{console.error(e.stack.slice(0,400));errors.push(e.message)})
    await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}}})
    await p.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await p.goto('https://localhost/',{timeout:60000})
    await p.waitForFunction(()=>window.gameReady,null,{timeout:50000}).catch(async e=>{
      console.error(await p.evaluate(()=>document.body.innerText.slice(-320)))
      throw e
    })
    const ids=await p.evaluate(()=>Object.keys(stationMaps))
    for(const id of ids){
      const n=await p.evaluate(checkMap,id)
      console.log(id,n)
    }
    assert.deepEqual(errors,[])
    assert.equal(ids.length,20)
    console.log('PASS 12 animated maps, 8 unchanged, blinks, limb movement every 30s, stationary roots and neutral replay')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
