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
      // An existing private outfit must survive even with the UI hidden.
      const art=Object.fromEntries(Object.keys(paintParts).map(k=>[k,'#336699@7f7f7f']))
      localStorage.setItem('dm.outfits.1'+runSoloData.suffix(),JSON.stringify({0:{art}}))
      return playerBook.readSlots()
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
    size:()=>paintBrushScale,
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
  const slider=page.locator('#paintTipPicker input#paintSize[type=range]')
  const size=async()=>{
    const value=Number(await slider.inputValue())
    assert.equal(await a('size'),value,'the brush must follow the slider before release')
    return value
  }
  async function dragSize(){
    const {x,y,width,height}=await slider.boundingBox()
    const point=t=>({id:1,x:x+width*t,y:y+height/2})
    const before=await a('state'),ink=await a('pixels')
    await touch('touchStart',point(((await size())-.4)/2))
    for(const t of [.3,.15,.01])await touch('touchMove',point(t))
    assert.equal(await size(),.4)
    await touch('touchMove',point(.28))
    const fine=await size()
    await touch('touchMove',point(.72))
    const broad=await size()
    assert(fine>.4&&fine<1.2&&broad>1.2&&broad<2.4,JSON.stringify({width,fine,broad}))
    await touch('touchMove',point(.99))
    assert.equal(await size(),2.4)
    await touch('touchMove',point(.5))
    assert(Math.abs((await size())-1.4)<=.06)
    await touch('touchMove',point(.01))
    await touch('touchEnd')
    assert.equal(await size(),.4)
    await slider.focus()
    await page.keyboard.down('ArrowRight')
    assert.equal(await size(),.45)
    assert(!await page.evaluate(()=>keys.arrowright),'changing brush size must not also turn the player')
    await page.keyboard.up('ArrowRight')
    await slider.press('ArrowLeft')
    assert.equal(await size(),.4)
    await slider.press('End')
    assert.equal(await size(),2.4)
    await slider.press('Home')
    assert.equal(await size(),.4)
    assert.equal(await a('pixels'),ink,'adjusting brush size must not add any marks')
    assert.deepEqual(await a('state'),before,'size controls must not scroll, turn, move or zoom')
  }
  for(const solo of [true,false]){
    if(!solo){
      const config={epoch,map:'home',hide:true}
      await b('setup',{...config,host:false})
      await a('setup',{...config,host:true})
      await send(a,b);await send(b,a)
    }
    const saved=await a('prepare',solo)
    assert.equal(saved[0].art.head,'#336699@7f7f7f')
    await tap('btnDrawMain')
    assert.equal(await size(),1.2)
    assert.deepEqual(await slider.evaluate(s=>[+s.min,+s.max,+s.step]),[.4,2.4,.05])
    const start=await a('aim')
    if(solo&&process.env.BRUSH_SHOT){
      await page.evaluate(()=>renderer.render(scene,camera))
      await page.screenshot({path:process.env.BRUSH_SHOT})
    }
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
    const painted=await a('pixels')
    for(const [width,height] of [[320,480],[360,552],[390,800]]){
      await page.setViewportSize({width,height})
      for(const id of ['paintZoomInBtn','paintZoomResetBtn','myPaintBtn','myPaintMenu']){
        const el=page.locator('#'+id)
        assert.equal(await el.count(),1)
        assert(await el.isHidden(),id+' must stay hidden')
      }
      const row=await page.locator('#paintActionRow :is(button,input):visible').evaluateAll(buttons=>buttons.map(b=>{
        const {x,y,width,height}=b.getBoundingClientRect()
        return {x,y,width,height,fits:b.scrollWidth<=b.clientWidth,
          reachable:b.contains(document.elementFromPoint(x+width/2,y+height/2))}
      }))
      assert.equal(row.length,2)
      for(const [i,r] of row.entries()){
        assert(r.fits&&r.reachable&&r.width>=44&&r.height>=44,JSON.stringify({width,i,r}))
        assert(Math.abs(r.y+r.height/2-row[0].y-row[0].height/2)<2&&r.x>=0&&r.x+r.width<=width)
        if(i)assert(r.x>=row[i-1].x+row[i-1].width)
      }
      const bar=page.locator('#paintActionRow'),box=await bar.boundingBox()
      await dragSize()
      assert.deepEqual(await bar.boundingBox(),box)
      assert(await page.locator('#options').isHidden())
    }
    await tap('paintDoneBtn')
    await tap('btnDrawMain')
    assert.equal((await a('state')).scroll,0)
    assert.equal(await page.locator('#autoPaintColor.sel').count(),1)
    assert.equal(await size(),.4)
    assert.equal(await a('pixels'),painted)
    assert.deepEqual(await page.evaluate(()=>playerBook.readSlots()),saved)
    await tap('paintDoneBtn')
    assert(!(await a('state')).active)
    await a('events')
    await touch('touchStart',start)
    await touch('touchMove',{...start,x:start.x+45})
    await touch('touchEnd')
    assert((await a('events')).some(e=>e.type==='touchstart'&&e.area==='game'&&!e.blocked))
    assert.notEqual((await a('state')).view[4],init.view[4])
    if(solo)await a('menu')
    console.log('PASS',solo?'solo':'multiplayer','background color, stroke, capture, viewport, palette, cancel, pinch, live brush slider, keyboard, portrait toolbar, exit and look')
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
