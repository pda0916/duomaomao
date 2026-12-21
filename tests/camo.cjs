// Two offline game clients. Run node tests/camo.cjs with playwright-core and Edge.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  const parts=()=>G.multi&&!mp.isHost?mp.remotes.a.paintSet:paintParts
  function state(){
    const list=Object.values(parts())
    const white=list.filter(p=>{
      const {width,height}=p.canvas
      const data=p.ctx.getImageData(0,0,width,height).data
      return new Uint32Array(data.buffer).every(px=>px===0xffffffff)
    }).length
    return {white,clean:list.every(p=>!p.pending&&!p.camoNormal.lengthSq())}
  }
  // Ignore near-white JPEG noise on the peer and measure each brush separately.
  function coverage(){
    return Object.values(parts()).map(p=>{
      const data=p.ctx.getImageData(0,0,PAINT_SIZE,PAINT_SIZE).data
      let red=0,green=0,blue=0
      for(let i=0;i<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2]
        if(r-g>80)red++
        if(g-b>80)green++
        if(b-r>80)blue++
      }
      return [red,green,blue]
    })
  }
  function draw(index){
    // Identical latitude keeps the shape correction constant; the dots never overlap.
    selectPaintColor(['#ff0000','#00ff00','#0000ff'][index],null,true)
    for(const key in paintParts)stampPartUV(key,{x:.125+index*.25,y:.5})
    mpPaintAcc=-Infinity
    updateCamoMatch()
    return state()
  }
  return {
    draw,coverage,
    solo(){selectMap('home');startHide();mobileHud();return state()},
    menu(){goMenu()},
    open(){
      hideHere()
      mobileHud()
      $('btnDrawMain').click()
      return paintMode
    },
    view(){
      return [paintMode,paintColor,G.camoMatch,G.paletteFolded,G.hideDistTarget,camYaw,eyeTilt,playerFace,...playerPos.toArray()]
    },
    move(){
      unhide()
      playerPos.x-=.22
      hideHere()
      return state()
    },
    async race(){
      // New-round cleanup must still invalidate pending JPEGs and old fills.
      const old=paintParts.head.canvas.toDataURL('image/jpeg')
      const pending=new Promise(resolve=>applyPaintData(paintParts.head,old,resolve))
      setCamoFill(paintParts.armL,'#ac3345@ff007f')
      resetPaintSet(paintParts)
      await pending
      return state()
    },
    ready(){return Object.values(parts()).every(p=>!p.pending)},
    rejoin(){
      const msg=mpRejoinStartMsg(mp.myId,null,false,true)
      mpStartGame(msg)
    }
  }
}
async function scenario({a,b,send,pages,epoch}){
  const white={white:6,clean:true},painted={white:0,clean:true}
  const sizes=['Small','Medium','Big']
  const tip=pages[0].locator('#paintTipBtn'),options=pages[0].locator('#paintTipOptions')
  const button=size=>pages[0].locator('#paint'+size+'Btn')
  const selected=async chosen=>{
    assert.equal(await tip.getAttribute('aria-expanded'),'false')
    assert(await options.isHidden())
    for(const size of sizes)assert.equal(await button(size).getAttribute('aria-pressed'),String(size===chosen))
  }
  const checkSizes=async (client,last=2)=>{
    const pixels=await client('coverage')
    assert.equal(pixels.length,6)
    for(const [red,green,blue] of pixels){
      // Widths 1 : 3 : 6. Check actual ink coverage, including the peer's JPEG edges.
      assert(red>50&&red<300,JSON.stringify(pixels))
      assert(last>=1?Math.abs(green/red-9)<1.8:green===0,JSON.stringify(pixels))
      assert(last>=2?Math.abs(blue/green-4)<.55:blue===0,JSON.stringify(pixels))
    }
  }
  async function exercise(multi){
    assert(await a('open'))
    await selected('Medium')
    if(multi)await send(a,b)
    for(const [index,size] of sizes.entries()){
      const view=await a('view'),pixels=await a('coverage')
      await tip.tap({timeout:5000})
      assert.equal(await tip.getAttribute('aria-expanded'),'true')
      assert(await options.isVisible())
      await button(size).tap({timeout:5000})
      await selected(size)
      assert.deepEqual(await a('coverage'),pixels)
      assert.deepEqual(await a('view'),view)
      if(multi)assert.deepEqual(await send(a,b),[],'Switching brushes sent network traffic')
      assert.deepEqual(await a('draw',index),painted)
      await checkSizes(a,index)
      if(multi){
        const packet=(await send(a,b)).find(m=>m.type==='paint')
        assert.equal(Object.keys(packet.parts).length,6)
        await pages[1].waitForFunction(()=>window.testNet.ready(),null,{timeout:5000})
        await checkSizes(b,index)
      }
    }
    await pages[0].locator('#paintDoneBtn').tap({timeout:5000})
    await pages[0].locator('#btnDrawMain').tap({timeout:5000})
    await selected('Big')
    assert.deepEqual(await a('move'),painted)
    await checkSizes(a)
  }
  assert.deepEqual(await a('solo'),white)
  assert.equal(await pages[0].locator('#resetPaintBtn').count(),0)
  await exercise(false)
  assert.deepEqual(await a('race'),white)
  await a('menu')
  console.log('PASS solo brush sizes, colour, camera, movement and delayed image cleanup')

  const config={epoch,map:'home',hide:true}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  await exercise(true)
  await a('rejoin')
  await pages[0].waitForFunction(()=>window.testNet.ready(),null,{timeout:5000})
  await checkSizes(a)
  console.log('PASS multiplayer brush sizes, no traffic on switch, remote coverage and rejoin')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
