// Offline mobile input regression. Run node tests/paint-touch.cjs with Edge.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  const canvas=renderer.domElement
  const touches=[]
  for(const type of ['touchstart','touchmove']){
    document.addEventListener(type,e=>{
      const area=e.target===canvas?'game':e.target.closest('#palette')?'palette':'other'
      touches.push({area,type,blocked:e.defaultPrevented,cancelable:e.cancelable})
    },{passive:true})
  }
  return {
    prepare(solo){
      if(solo){selectMap('home');startHide()}
      playerPos.set(0,0,0)
      player.group.position.copy(playerPos)
      hideHere();mobileHud()
    },
    aim(){
      followView(2)
      camera.updateMatrixWorld();player.group.updateMatrixWorld(true)
      const x=Math.floor(innerWidth/2)
      for(let y=300;y<500;y+=4){
        if(document.elementFromPoint(x,y)===canvas&&raycastPlayer(x,y)?.uv)return {x,y,id:1}
      }
      throw Error('No visible character surface')
    },
    events:()=>touches.splice(0),
    background({time,tint,shift=0}){
      // A known backdrop just behind the character. Don't rely on room lighting or weather.
      camera.position.x+=shift
      const torso=playerPaintMeshes.find(m=>m.userData.paintPart==='torso')
      const wall=new THREE.Mesh(new THREE.PlaneGeometry(1,1),
        new THREE.MeshBasicMaterial({color:tint,toneMapped:false,fog:false,side:THREE.DoubleSide}))
      wall.position.copy(torso.getWorldPosition(new THREE.Vector3()))
      wall.lookAt(camera.position);wall.translateZ(-.09)
      scene.add(wall)
      const before=renderer.getViewport(new THREE.Vector4())
      try{
        updatePaintBackground(camera,time)
        const btn=$('autoPaintColor')
        return {selected:btn.classList.contains('sel'),sample:btn.dataset.color,brush:paintColor,ink:calibratedInk,
          first:btn.getBoundingClientRect().right<=$('camoColors').getBoundingClientRect().left,
          clean:player.group.visible&&!renderer.getScissorTest()&&before.equals(renderer.getViewport(new THREE.Vector4()))}
      }finally{
        scene.remove(wall);wall.geometry.dispose();wall.material.dispose()
      }
    },
    state:()=>({
      active:paintMode,held:bodyPaintId!==null&&canvas.hasPointerCapture(bodyPaintId),
      idle:bodyPaintId===null&&lookId===null&&!Object.keys(lookPointers).length,
      zoom:G.hideDistTarget,scroll:$('palette').scrollLeft,color:paintColor,
      view:[scrollX,scrollY,visualViewport.offsetTop,visualViewport.scale,camYaw,eyeTilt,...playerPos.toArray()]
    }),
    pixels(){
      let count=0
      for(const p of Object.values(paintParts)){
        const data=p.ctx.getImageData(0,0,PAINT_SIZE,PAINT_SIZE).data
        for(const px of new Uint32Array(data.buffer))if(px!==0xffffffff)count++
      }
      return count
    },
    menu(){goMenu()}
  }
}

async function scenario({a,b,send,pages,epoch}){
  const page=pages[0],cdp=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const tap=id=>page.locator('#'+id).tap({timeout:5000})
  const checkTip=async(label,open)=>{
    assert.equal(await page.locator('#paintTipLabel').innerText(),label)
    assert.equal(await page.locator('#paintTipBtn').getAttribute('aria-expanded'),String(open))
    assert.equal(await page.locator('#paintTipOptions').isVisible(),open)
    assert.equal(await page.locator('#paintTipOptions [aria-pressed="true"]').textContent(),label)
    const diameter=await page.locator('#paintTipBtn').evaluate(b=>getComputedStyle(b,'::before').width)
    assert.equal(diameter,{'小':'4px','中':'10px','大':'20px'}[label])
  }
  for(const solo of [true,false]){
    if(!solo){
      const config={epoch,map:'home',hide:true}
      await b('setup',{...config,host:false})
      await a('setup',{...config,host:true})
      await send(a,b);await send(b,a)
    }
    await a('prepare',solo)
    await tap('btnDrawMain')
    await checkTip('中',false)
    const start=await a('aim')
    const sample=(time,tint,shift)=>a('background',{time,tint,shift})
    const {ink,...firstColor}=await sample(100,'#ac6874')
    assert.match(ink,/^#[0-9a-f]{6}$/)
    assert.deepEqual(firstColor,{selected:true,sample:'#ac6874',brush:'#ac6874',first:true,clean:true})
    assert.equal((await sample(600,'#336699')).brush,firstColor.brush,'no continuous sampling')
    assert.equal((await sample(610,'#336699',.12)).brush,firstColor.brush,'wait until settled')
    assert.equal((await sample(900,'#336699')).brush,'#336699')
    await page.locator('#paintColors button').first().tap()
    await sample(1000,'#ac6874',-.12)
    const manual=await sample(1200,'#ac6874')
    assert.equal(manual.sample,firstColor.brush)
    assert.equal(manual.ink,null,'manual colors use the original brush')
    assert.equal(manual.brush,'#ff5252','manual selection survives changing the background')
    await tap('autoPaintColor')
    assert.equal((await sample(1220,'#ac6874')).brush,firstColor.brush)
    const init=await a('state')
    assert(init.active)
    await a('events')
    const swatch={id:1,x:260,y:72}
    await touch('touchStart',swatch)
    await touch('touchMove',{...swatch,x:95,y:83})
    await touch('touchEnd')
    const palette=await a('state')
    assert(palette.scroll>init.scroll)
    assert.equal(palette.color,init.color)
    await page.touchscreen.tap(150,72)
    assert.notEqual((await a('state')).color,init.color)
    assert.equal(await a('pixels'),0)
    await touch('touchStart',start)
    assert((await a('state')).held)
    await sample(1300,'#338855',.12)
    assert.equal((await sample(1500,'#338855')).sample,firstColor.sample,'no resampling during a stroke')
    await sample(1600,'#338855',-.12)
    const first=await a('pixels')
    assert(first>0)
    for(const y of [start.y+48,560,670,360,115,55,start.y]){
      await touch('touchMove',{...start,y})
      assert.deepEqual((await a('state')).view,init.view)
    }
    await touch('touchEnd')
    assert((await a('state')).idle)
    assert((await a('pixels'))>first)
    const events=await a('events')
    for(const area of ['game','palette']){
      const own=events.filter(e=>e.area===area)
      assert(own.some(e=>e.type==='touchstart'&&e.blocked),JSON.stringify(own))
      assert(own.some(e=>e.type==='touchmove'))
      assert(own.every(e=>!e.cancelable||e.blocked))
    }
    await touch('touchStart',start)
    await touch('touchCancel')
    assert((await a('state')).idle)
    await touch('touchStart',start)
    await touch('touchStart',start,{...start,id:2,x:335})
    const before=await a('pixels')
    await touch('touchMove',{...start,y:start.y+10},{...start,id:2,x:230})
    assert.equal(await a('pixels'),before)
    const zoomed=await a('state')
    assert(zoomed.zoom>init.zoom)
    assert.deepEqual(zoomed.view,init.view)
    await touch('touchEnd')
    assert((await a('state')).idle)
    const painted=await a('pixels'),unchanged=await a('state')
    for(const [id,label] of [['paintBigBtn','大'],['paintMediumBtn','中'],['paintSmallBtn','小'],['paintSmallBtn','小']]){
      await tap('paintTipBtn')
      await tap(id)
      await checkTip(label,false)
      assert.equal(await a('pixels'),painted)
      assert.deepEqual(await a('state'),unchanged)
    }
    await tap('paintTipBtn')
    await tap('paintTipBtn')
    await checkTip('小',false)
    await tap('paintTipBtn')
    await tap('paintZoomResetBtn')
    await checkTip('小',false)
    await tap('paintZoomInBtn')
    assert.equal((await a('state')).zoom,init.zoom)
    for(const [width,height] of [[320,480],[360,552],[390,800]]){
      await page.setViewportSize({width,height})
      const row=await page.locator('#paintActionRow > button:visible,#paintTipPicker button:visible').evaluateAll(buttons=>buttons.map(b=>{
        // Measure the layout box before the temporary :active tap animation.
        const origin=b.offsetParent.getBoundingClientRect()
        const x=origin.x+b.offsetLeft,y=origin.y+b.offsetTop,width=b.offsetWidth,height=b.offsetHeight
        return {x,y,width,height,fits:b.scrollWidth<=b.clientWidth,
          reachable:b.contains(document.elementFromPoint(x+width/2,y+height/2))}
      }))
      assert.equal(row.length,4)
      for(const [i,r] of row.entries()){
        assert(r.fits&&r.reachable&&r.width>=44&&r.height>=44,JSON.stringify({width,i,r}))
        assert(r.y===row[0].y&&r.x>=0&&r.x+r.width<=width)
        if(i)assert(r.x>=row[i-1].x+row[i-1].width)
      }
      await tap('myPaintBtn')
      const menu=page.locator('#myPaintMenu')
      assert.equal(await menu.locator('button').count(),9)
      assert(await menu.locator('button').evaluateAll(bs=>bs.every(b=>{
        const r=b.getBoundingClientRect()
        return r.width>=44&&r.height>=44&&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      })))
      await tap('myPaintBtn')
      const bar=page.locator('#paintActionRow'),box=await bar.boundingBox()
      await tap('paintTipBtn')
      await checkTip('小',true)
      assert.deepEqual(await bar.boundingBox(),box)
      // Check the resting targets after the press feedback, including the larger dot.
      await page.locator('#paintTipOptions button:active').waitFor({state:'detached',timeout:2000})
      const choices=await page.locator('#paintTipOptions button').evaluateAll(buttons=>buttons.map(b=>{
        const r=b.getBoundingClientRect()
        const fits=b.scrollWidth<=b.clientWidth&&r.width>=44&&r.height>=44&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth
        const reachable=b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        return [b.textContent,getComputedStyle(b,'::before').width,fits,reachable]
      }))
      assert.deepEqual(choices,[['大','20px',true,true],['中','10px',true,true],['小','4px',true,true]])
      await page.keyboard.press('Escape')
      await checkTip('小',false)
      assert(await page.locator('#options').isHidden())
    }
    await tap('paintTipBtn')
    await tap('paintDoneBtn')
    await tap('btnDrawMain')
    assert.equal((await a('state')).scroll,0)
    assert.equal(await page.locator('#autoPaintColor.sel').count(),1)
    await checkTip('小',false)
    assert.equal(await a('pixels'),painted)
    await tap('myPaintBtn')
    const preset=page.locator('#myPaintMenu div').first()
    await preset.locator('button').nth(0).tap()
    if(await preset.isVisible())await preset.locator('button').nth(0).tap()
    assert(await page.evaluate(()=>!!JSON.parse(localStorage.getItem('dm.outfits.1'))[0].art.head))
    await tap('myPaintBtn')
    await preset.locator('button').nth(1).tap()
    await page.waitForFunction(()=>document.getElementById('myPaintMenu').hidden)
    await page.waitForTimeout(250)
    assert((await a('pixels'))>0)
    await tap('myPaintBtn')
    await preset.locator('button').nth(2).tap()
    await preset.locator('button').nth(2).tap()
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('dm.outfits.1'))[0].art),null)
    await tap('paintDoneBtn')
    assert(!(await a('state')).active)
    await a('events')
    await touch('touchStart',start)
    await touch('touchMove',{...start,x:start.x+45})
    await touch('touchEnd')
    assert((await a('events')).some(e=>e.type==='touchstart'&&e.area==='game'&&!e.blocked))
    assert.notEqual((await a('state')).view[4],init.view[4])
    if(solo)await a('menu')
    console.log('PASS',solo?'solo':'multiplayer','background color, stroke, capture, viewport, palette, cancel, pinch, brush sizes, portrait toolbar, exit and look')
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
