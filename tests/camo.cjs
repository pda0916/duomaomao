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
  // Count the two colours separately. Ignore near-white JPEG noise on the peer.
  function coverage(){
    return Object.values(parts()).map(p=>{
      const data=p.ctx.getImageData(0,0,PAINT_SIZE,PAINT_SIZE).data
      let red=0,blue=0
      for(let i=0;i<data.length;i+=4){
        const diff=data[i]-data[i+2]
        if(diff>80)red++
        if(diff<-80)blue++
      }
      return [red,blue]
    })
  }
  function draw(big){
    selectPaintColor(big?'#0097af':'#fa1749',null,true)
    for(const key in paintParts)stampPartUV(key,{x:.5,y:big ? .7 : .3})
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
  const small=pages[0].locator('#paintSmallBtn'),big=pages[0].locator('#paintBigBtn')
  const selected=async isBig=>{
    assert.equal(await small.getAttribute('aria-pressed'),String(!isBig))
    assert.equal(await big.getAttribute('aria-pressed'),String(isBig))
  }
  const checkSizes=async (client,both)=>{
    const pixels=await client('coverage')
    assert.equal(pixels.length,6)
    for(const [red,blue] of pixels){
      assert(red>0)
      // Doubling the brush radius should cover four times as much surface.
      if(both)assert(blue/red>3.5&&blue/red<4.5,JSON.stringify(pixels))
      else assert.equal(blue,0)
    }
    return pixels
  }
  async function exercise(multi){
    assert(await a('open'))
    await selected(false)
    if(multi)await send(a,b)
    for(const isBig of [false,true]){
      assert.deepEqual(await a('draw',isBig),painted)
      const pixels=await checkSizes(a,isBig)
      if(multi){
        const packet=(await send(a,b)).find(m=>m.type==='paint')
        assert.equal(Object.keys(packet.parts).length,6)
        await pages[1].waitForFunction(()=>window.testNet.ready(),null,{timeout:5000})
        await checkSizes(b,isBig)
      }
      const view=await a('view')
      await (isBig?small:big).tap({timeout:5000})
      await selected(!isBig)
      assert.deepEqual(await a('coverage'),pixels)
      assert.deepEqual(await a('view'),view)
      if(multi)assert.deepEqual(await send(a,b),[],'Switching brushes sent network traffic')
    }
    assert.deepEqual(await a('move'),painted)
    await checkSizes(a,true)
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
  await checkSizes(a,true)
  console.log('PASS multiplayer brush sizes, no traffic on switch, remote coverage and rejoin')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
