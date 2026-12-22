// node tools/build-navigation.cjs [--check] - run the game's original algorithms offline in Edge.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'..'),file=path.join(root,'assets/navigation.json')

function inspect(data){
  const check=(ok,message)=>{if(!ok)throw Error(currentBase+' '+message)}
  function pack(flags){
    const bytes=new Uint8Array(Math.ceil(flags.length/8))
    flags.forEach((v,i)=>{if(v)bytes[i>>3]|=1<<(i&7)})
    return {n:flags.length,bits:btoa(String.fromCharCode(...bytes))}
  }
  const result={version:1,maps:{}}
  mp.isHost=true
  mp.transport='central'
  mp.battle=true
  window.GameAssets={navigation:null}
  for(const id of Object.keys(stationMaps)){
    applyMap(id,null)
    check(id===currentBase,'map did not load '+id)
    const nav=ghostNavigation()
    check(!nav.baked,'expected live calculation')
    const entry=result.maps[id]={count:nav.count,width:ROOM.x,depth:ROOM.z}
    const start={x:0,z:0},goal={x:1,z:1}
    const path=duelRoute(start,goal)
    entry.battle=pack(nav.battle.blocked)
    const pool=duelSpawnPool()
    entry.spawns=nav.spawns
    check(pool.length>8,'empty spawn pool')
    const paths=[]
    let lanePath
    if(!battleOnly(id)){
      entry.floors=[]
      for(let i=0;i<=(nav.roof?0:nav.decks.length);i++){
        paths.push(ghostFloorPath(nav,i,[0,0],[1,1]))
        entry.floors.push(pack(nav.grids[i].blocked))
      }
      if(!nav.stairs.length){
        const lanes=navigationLanes(),edges=new Uint8Array(lanes.length**2)
        lanes.forEach(([x,z],i)=>lanes.forEach(([u,v],j)=>{edges[i*lanes.length+j]=segmentClear(x,z,u,v)}))
        entry.edges=pack(edges)
        lanePath=findPathInner(-ROOM.x+.35,-ROOM.z+.35,ROOM.x-.35,ROOM.z-.35)
      }
    }
    if(!data)continue
    // Installing a late download must replace the fallback even on the same map.
    window.GameAssets.navigation=data
    const cached=ghostNavigation()
    check(cached.baked===data.maps[id],'did not use downloaded layout')
    const equal=(a,b,msg)=>check(JSON.stringify(a)===JSON.stringify(b),msg)
    equal(duelRoute(start,goal),path,'battle path')
    const grid=cached.battle
    equal(pack(grid.blocked),entry.battle,'battle grid')
    duelRoute(goal,start)
    check(ghostNavigation().battle===grid,'battle grid rebuilt')
    equal(duelSpawnPool(),pool,'spawn order')
    check(cached.spawns===data.maps[id].spawns,'spawn list rebuilt')
    paths.forEach((route,i)=>{
      equal(ghostFloorPath(cached,i,[0,0],[1,1]),route,'floor path '+i)
      equal(pack(cached.grids[i].blocked),entry.floors[i],'floor grid '+i)
    })
    if(entry.edges){
      equal(findPathInner(-ROOM.x+.35,-ROOM.z+.35,ROOM.x-.35,ROOM.z-.35),lanePath,'lane path')
      if(cached.lanes)equal(pack(cached.edges),entry.edges,'lane links')
    }
    const item=MAP_ITEMS[id][0]
    if(item){
      const layout=defaultItemState(id)
      layout[item.id].x+=.3
      applyMap(id,layout)
      check(!ghostNavigation().baked,'custom layout used default grid')
    }
    window.GameAssets.navigation=null
  }
  check(Object.keys(result.maps).length>4,'missing maps')
  check(!unpackNavigation({n:8,bits:'!'},8),'invalid bitset')
  return result
}

async function main(){
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
    .replaceAll('new THREE.WebGLRenderer(','new window.NoGpu(')
  const check=process.argv.includes('--check')
  const data=check?JSON.parse(fs.readFileSync(file,'utf8')):null
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--disable-background-networking']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:760},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().url()==='https://localhost/'?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await page.addInitScript(()=>{
      window.NoGpu=class{
        constructor(){this.domElement=document.createElement('canvas');this.shadowMap={}}
        setPixelRatio(){} setSize(){} render(){}
      }
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
    })
    await page.goto('https://localhost/')
    const built=await page.evaluate(inspect,data)
    assert.deepEqual(errors,[])
    if(check)assert.deepEqual(built,data,'Navigation data is stale. Run node tools/build-navigation.cjs')
    else{
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,JSON.stringify(built)+'\n')
    }
    const maps=Object.values(built.maps)
    console.log(check?'PASS':'Built',maps.length,'maps,',maps.flatMap(m=>m.floors||[]).length,'floor grids,',
      maps.filter(m=>m.edges).length,'lane graphs,',maps.reduce((s,m)=>s+m.spawns.length,0),'spawn cells,',fs.statSync(file).size,'bytes')
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
