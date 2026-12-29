// Real movement and collision on both approaches to the desk and culverts.
// Optional CHRONO_PREVIEW is an output directory for three portrait screenshots.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const base='https://localhost/duomaomao/',html=require('./partial-lobby.cjs')()

function traverse(battle){
  if(battle){
    startSoloBattle(false,'chronocat')
    duel.at=mpHostNow()-5000
    G.phase='seekPhase'
  }else{
    applyMap('chronocat',null)
    Object.assign(G,{mode:'hide',phase:'hidePhase',multi:false})
  }
  document.getElementById('introSkip')?.click()
  const failures=[]
  function walk(fps,x,from,to,top){
    const direction=Math.sign(to-from)
    playerPos.set(x,0,from)
    player.group.position.copy(playerPos)
    Object.assign(G,{grounded:true,climb:false,vy:0,jumpT:0,airVX:0,airVZ:0})
    camYaw=camYawSm=direction===1?Math.PI:0
    eyeSm=eyeTilt=moveVel.x=moveVel.z=0
    keys.w=true
    let highest=0
    for(let i=0;i<fps*7&&(to-playerPos.z)*direction>.03;i++){
      updatePlayer(1/fps)
      highest=Math.max(highest,playerPos.y)
    }
    keys.w=false
    if(Math.abs(playerPos.z-to)>.16||Math.abs(highest-top)>.035)
      failures.push({battle,fps,x,from,to,highest,end:playerPos.toArray()})
  }
  for(const fps of [30,60]){
    for(const s of [-1,1]){
      walk(fps,2.77*s,12.96,7.82,2.62)
      walk(fps,2.77*s,s<0?.24:-.82,4.05,2.62)
    }
    for(const x of [0,-3]){
      const start=x===0?1.1:.22
      walk(fps,x,start,-9,1.53)
      walk(fps,x,-9,start,1.53)
    }
    walk(fps,0,10.5,2.5,0)
  }
  return {failures,map:currentBase,battle:!!duel}
}
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--mute-audio','--enable-unsafe-swiftshader']})
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:640},serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>{
      const url=r.request().url()
      if(!url.startsWith(base))return r.abort()
      const f=new URL(url).pathname.split('/').pop()
      if(f==='index.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html})
      if(['wifi.css','home-run-art.js','home-run.js'].includes(f))return r.fulfill({path:path.join(__dirname,'..',f)})
      return r.abort()
    })
    await p.addInitScript(()=>{
      localStorage.setItem('hideSeekName','單機測試')
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const frame=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:frame(fn)
    })
    await p.goto(base+'index.html',{timeout:60000})
    await p.waitForFunction(()=>window.gameReady,null,{timeout:60000})
    const results=[await p.evaluate(traverse,false)]
    if(process.env.CHRONO_PREVIEW){
      const images=await p.evaluate(()=>{
        player.group.visible=false
        renderer.setPixelRatio(1);renderer.setSize(450,800)
        const lens=new THREE.PerspectiveCamera(63,450/800,.04,110)
        const sheet=document.createElement('canvas')
        sheet.width=1350;sheet.height=800
        const ctx=sheet.getContext('2d')
        const shots=[[.21,4.28,12.5,-.39,3.43,5.56],[1.62,2.78,3.13,.28,2.3,-4.2],[0,3.33,-8.4,0,2.7,-16]]
        for(const [i,[x,y,z,fx,fy,fz]] of shots.entries()){
          lens.position.set(x,y,z);lens.lookAt(fx,fy,fz)
          renderer.render(scene,lens)
          ctx.drawImage(renderer.domElement,450*i,0,450,800)
        }
        return sheet.toDataURL().split(',')[1]
      })
      fs.writeFileSync(path.join(process.env.CHRONO_PREVIEW,'chrono441.png'),Buffer.from(images,'base64'))
    }
    results.push(await p.evaluate(traverse,true))
    for(const [i,r] of results.entries()){
      assert.equal(r.map,'chronocat');assert.equal(r.battle,!!i)
    }
    assert.deepEqual(errors,[])
    assert.deepEqual(results.flatMap(r=>r.failures),[])
    console.log('PASS both games at 30/60 fps: 4 stairways, 2 open pipes in both directions, under-desk passage')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
