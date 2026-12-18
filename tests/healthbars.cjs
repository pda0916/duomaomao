// Run node tests/healthbars.cjs from the game directory. Optional first argument saves a mobile preview.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')

// Install only in the offline test page, using the real game map, camera and HUD.
function install(){
  window.checkBars=()=>{
    selectMap('yangmei')
    $('soloSize').value='3'
    startSoloBattle(false)
    duel.at=mpHostNow()-1000
    duelTick(.016)
    playerPos.set(.3,0,7.1)
    player.group.position.copy(playerPos)
    player.group.rotation.y=Math.PI
    const ally='solo-bot-1',enemy='solo-bot-3'
    for(const id in mp.remotes){
      const r=mp.remotes[id]
      r.kid.group.visible=id===ally||id===enemy
      r.label.visible=false
      r.hasState=true
    }
    const teammate=mp.remotes[ally].kid.group,foe=mp.remotes[enemy].kid.group
    teammate.position.set(-.95,0,2)
    foe.position.set(0,0,-6.7)
    duel.hp[enemy]=9
    camera.position.set(0,.92,8.55)
    camera.lookAt(0,.2,3)
    duelHud()
    const show=id=>{
      duelHeadHealth()
      const bar=duel.headBars.get(id)
      return bar&&!bar.el.hidden?bar.el:null
    }
    const info=id=>{
      const el=show(id)
      return el&&[el.querySelector('bdi').textContent,el.classList.contains('foe'),
        el.lastChild.offsetWidth,el.lastChild.firstChild.style.width,el.querySelector('span').textContent]
    }
    const shots={distance:playerPos.distanceTo(foe.position),range:duelWeapons[1].range,
      far:info(enemy),ally:info(ally),self:info(mp.myId)}
    const opponent=mp.players.find(p=>p.id===enemy),friend=mp.players.find(p=>p.id===ally)
    opponent.name='<b>小白</b>'
    const label=show(enemy).querySelector('bdi')
    shots.literal=label.textContent===opponent.name&&!label.children.length
    opponent.name='電腦3'
    // Low cover blocks the gun, but the camera sees the head over it.
    const cover=new THREE.Mesh(new THREE.BoxGeometry(2,1,.16),new THREE.MeshBasicMaterial({color:0x935d3b}))
    scene.add(cover)
    const original=MESH_COLLIDERS.length
    function wall(y,h){
      MESH_COLLIDERS.length=original
      cover.scale.y=h;cover.position.set(0,y,-5.5)
      addMeshColliders(cover)
      return !!show(enemy)
    }
    shots.head=wall(.17,.34)
    shots.clearShot=duelClear(playerPos,foe.position)
    shots.chest=wall(.69,.7)
    shots.covered=wall(.75,1.5)
    cover.material.transparent=true;cover.material.opacity=.2;faded.set(cover,cover.material)
    shots.faded=!!show(enemy)
    faded.delete(cover);scene.remove(cover)
    MESH_COLLIDERS.length=original
    foe.position.set(0,0,10)
    shots.behind=!!show(enemy)
    foe.position.set(3,0,7)
    shots.outside=!!show(enemy)
    foe.position.set(0,0,3)
    shots.near=info(enemy)
    duel.hp[enemy]=0
    shots.dead=!!show(enemy)
    duel.hp[enemy]=20;duel.revive[enemy]=mpHostNow()
    shots.shield=show(enemy)?.classList.contains('shielded')
    opponent.name='超級無敵西瓜汁大隊長'
    friend.name='WaterPlayer8'
    foe.position.copy(teammate.position)
    foe.position.x+=.55
    const first=show(enemy).getBoundingClientRect(),second=show(ally).getBoundingClientRect()
    shots.separated=first.bottom<=second.top||second.bottom<=first.top
    shots.long=label.scrollWidth>label.clientWidth&&getComputedStyle(label).textOverflow==='ellipsis'&&first.width<=105
    opponent.name='豆豆牛'
    friend.name='小白'
    foe.position.set(.93,0,-6.7)
    duel.hp[enemy]=9;delete duel.revive[enemy]
    shots.renamed=[info(ally)[0],info(enemy)[0]]
    duelHud()
    duelHeadHealth()
    renderer.render(scene,camera)
    return shots
  }
}
async function run(){
  const marker='function updateCamera(dt){'
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')
    .replace(marker,()=>';('+install.toString()+')();\n'+marker)
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking']})
  try{
    const p=await browser.newPage({viewport:{width:390,height:820},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:html}):r.abort())
    await p.addInitScript(()=>{
      window.WebSocket=class{constructor(){this.readyState=3}close(){}}
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>fn.name==='animate'?0:raf(fn)
    })
    await p.goto('https://localhost/')
    const s=await p.evaluate(()=>checkBars())
    console.log(s)
    if(process.argv[2])await p.screenshot({path:process.argv[2]})
    assert.deepEqual(errors,[])
    assert(s.distance>s.range)
    assert.deepEqual(s.far,['電腦3',true,42,'45%','9'])
    assert.deepEqual(s.ally,['電腦1',false,42,'100%','20'])
    assert.deepEqual(s.self,['',false,42,'100%','20'])
    assert(s.literal&&s.long)
    assert.deepEqual(s.renamed,['小白','豆豆牛'])
    assert.deepEqual(s.far,s.near)
    assert(s.head&&s.chest&&s.faded&&!s.clearShot)
    assert(!s.covered&&!s.behind&&!s.outside&&!s.dead)
    assert(s.shield&&s.separated)
    console.log('PASS distant health bars, player names, truncation, cover, field of view, respawn and overlap')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
