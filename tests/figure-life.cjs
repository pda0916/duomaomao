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
  const expected={chronocat:5,budokai:5,sanctuary:4,hunter:6,mugen:7,vale:9,onepiece:11,infinity:16}
  if(expected[id])check(list.length===expected[id],'got '+list.length)
  if(id.startsWith('marvel'))check(list.length>=8,'heroes missing')
  if(!list.length)return 0
  const boxes=()=>JSON.stringify(MESH_COLLIDERS.map(b=>[b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ]))
  const before=boxes()
  const describe=o=>[...o.rotation.toArray(),...o.scale.toArray()]
  for(const [i,f] of list.entries()){
    const o=f.root,origin=o.position.clone(),name=o.userData.runFigure||i
    const beat=2+(i*7.083)%25
    moveFigurines(root,beat-.05)
    const rest=JSON.stringify(describe(o))
    moveFigurines(root,beat+.66)
    const action=describe(o)
    check(rest!==JSON.stringify(action),name+' no motion')
    moveFigurines(root,beat+2.25)
    check(rest===JSON.stringify(describe(o)),name+' drift')
    moveFigurines(root,beat+30.66)
    check(describe(o).every((v,k)=>v===action[k]||Math.abs(v-action[k])<1e-6),name+' 30s cycle')
    const period=3.16+(i*13%17)*.132,t=period*30+1.11-i*1.819
    check(origin.equals(o.position),name+' left stand')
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
    console.log('PASS blink, gesture every 30s, reset pose and collision isolation')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
