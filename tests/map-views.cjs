// node tests/map-views.cjs [index.html] — offline portrait WebGL, using real map packages.
// Set MAP_VIEW_SHOTS to a directory to retain the five angles for each map.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
async function views({id,save}){
  mp.battle=true
  await warmRoundAssets(true,id,()=>true)
  applyMap(id,null)
  const check=(ok,reason)=>{if(!ok)throw Error(id+' '+reason)}
  check(currentBase===id,'fallback map')
  const frames={},w=320,h=520
  renderer.setPixelRatio(1);renderer.setSize(w,h,false)
  camera.aspect=w/h;camera.fov=70;camera.far=100;camera.updateProjectionMatrix()
  menuMini.group.visible=player.group.visible=seeker.group.visible=false
  const sample=document.createElement('canvas')
  sample.width=64;sample.height=104
  const ctx=sample.getContext('2d',{willReadFrequently:true}),gl=renderer.getContext()
  function frame(label,eye,look){
    camera.position.set(...eye);camera.lookAt(...look);camera.updateMatrixWorld(true)
    renderer.render(scene,camera)
    check(!gl.isContextLost()&&gl.getError()===gl.NO_ERROR,label+' GPU error')
    ctx.drawImage(renderer.domElement,0,0,sample.width,sample.height)
    const pixels=ctx.getImageData(0,0,sample.width,sample.height).data
    const colors=new Set()
    for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])colors.add((pixels[i]>>3)*1024+(pixels[i+1]>>3)*32+(pixels[i+2]>>3))
    check(colors.size>=10,label+' empty frame '+colors.size)
    frames[label]=save?renderer.domElement.toDataURL('image/png').split(',')[1]:colors.size
  }
  const solids=MESH_COLLIDERS.filter(b=>b.standable).sort((a,b)=>b.maxY-a.maxY)
  // Use an exposed, solid high surface. Never put the camera above a closed ceiling.
  const center=b=>[(b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2]
  const high=solids.find(b=>{
    const [x,z]=center(b)
    return Math.abs(x)<ROOM.x&&Math.abs(z)<ROOM.z&&overheadCeiling(x,z,b.maxY)>b.maxY+1.65
  })
  check(high,'no roof')
  const [rx,rz]=center(high),ry=high.maxY
  const [sx,sz]=MAP_SPAWN[id],len=Math.hypot(sx,sz)
  const ux=len>.1?-sx/len:0,uz=len>.1?-sz/len:-1
  // Some reserved start points lie underneath scenery. Sample the
  // adjacent aisle to keep the camera out of exhibit bases and ceilings.
  const aisle={vale:[0,7.5],marvelspace:[1.7,5.1]}[id]||[sx,sz]
  frame('ground',[aisle[0],.48,aisle[1]],[aisle[0]+ux*3,.5,aisle[1]+uz*3])
  frame('roof',[rx+.22,ry+1.5,rz+.4],[rx,ry,rz])
  const clearHeight=Math.min(ROOM.h,overheadCeiling(sx,sz,0))
  const balcony={hunter:[0,2.05,8],marvelspace:[1.7,2.55,5.1]}[id]
  if(balcony)frame('far',balcony,[0,1,-2])
  else frame('far',[sx,Math.max(.55,Math.min(clearHeight-.25,ry+1.8)),sz],[sx+ux*5,.5,sz+uz*5])
  // Look for a real vertical wall or piece of cover with open space at its foot.
  function grip(){
    for(const b of solids){
      if(b.maxY<.65||b.minY>.05)continue
      for(const [nx,nz] of [[0,1],[1,0],[0,-1],[-1,0]]){
        const [cx,cz]=center(b)
        const x=cx+nx*((b.maxX-b.minX)/2+.15),z=cz+nz*((b.maxZ-b.minZ)/2+.15)
        if(Math.abs(x)>ROOM.x-.6||Math.abs(z)>ROOM.z-.6||supportHeight(x,z,.55)>.02||overheadCeiling(x,z,0)<1)continue
        const p={x,z};collide(p,.115,0)
        if(Math.hypot(p.x-x,p.z-z)>.01)continue
        playerPos.set(x,0,z);player.group.position.copy(playerPos)
        playerFace=player.group.rotation.y=Math.atan2(-nx,-nz)
        camYaw=camYawSm=Math.atan2(nx,nz);eyeSm=eyeTilt=0
        moveVel.x=moveVel.z=0
        Object.assign(G,{grounded:true,climb:false,airJump:false,vy:0,jumpT:0,airVX:0,airVZ:0})
        pressClimb()
        if(!G.climb)continue
        keys.w=true
        for(let i=0;i<22&&G.climb;i++)updatePlayer(1/60)
        keys.w=false
        if(G.climb&&playerPos.y>.18&&playerPos.y<=playerMaxY())return {x,z,nx,nz}
      }
    }
  }
  const wall=grip()
  check(wall,'could not climb an exposed wall')
  const {x,z,nx,nz}=wall
  player.group.visible=false
  frame('near',[x+nx*.46,.63,z+nz*.46],[x-nx*.22,.32,z-nz*.22])
  player.group.visible=true;player.group.position.copy(playerPos)
  const y=playerPos.y
  frame('climb',[x+nx*.87+nz*.22,y+.56,z+nz*.87-nx*.22],[playerPos.x,y+.19,playerPos.z])
  G.climb=false
  return {frames,y,peak:ry}
}
;(async()=>{
  const html=require('./partial-lobby.cjs')(process.argv[2]).replace('function animate(){','function animate(){return;')
  const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking','--mute-audio']})
  try{
    const p=await b.newPage({viewport:{width:320,height:520},hasTouch:true,isMobile:true,serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'&&/GL_|THREE|shader/i.test(m.text()))errors.push(m.text().slice(-1400))})
    await p.addInitScript(()=>{window.WebSocket=class{constructor(){this.readyState=3}close(){}}})
    await p.route('**/*',r=>{
      const file=new URL(r.request().url()).pathname.slice(1)
      if(!file)return r.fulfill({contentType:'text/html',body:html})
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
    const dir=process.env.MAP_VIEW_SHOTS
    if(dir)fs.mkdirSync(dir,{recursive:true})
    await p.evaluate(()=>{
      startSoloBattle(false,'home');window.MapIntro?.stop()
      Date.now=()=>duel.at+12000
      prefs.autoFire=false;duelTick(.016)
    })
    for(const id of ids){
      try{
        const {frames,y,peak}=await p.evaluate(views,{id,save:!!dir})
        assert.deepEqual(Object.keys(frames),['ground','roof','far','near','climb'])
        if(dir)for(const [angle,data] of Object.entries(frames))fs.writeFileSync(path.join(dir,id+'-'+angle+'.png'),Buffer.from(data,'base64'))
        console.log(id,'roof',peak.toFixed(2),'climbed',y.toFixed(2))
      }catch(e){console.error(id,e.message.split('\n')[0]);errors.push(e.message)}
    }
    assert.deepEqual(errors,[])
    console.log('PASS: 20 maps, 100 portrait views, 20 live climbs')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
