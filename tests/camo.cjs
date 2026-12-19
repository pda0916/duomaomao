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
  function draw(){
    selectPaintColor('#fa1749',null,true)
    for(const key in paintParts)stampPartUV(key,{x:.5,y:.5})
    mpPaintAcc=-Infinity
    updateCamoMatch()
    return state()
  }
  return {
    state,draw,
    solo(){selectMap('home');startHide();mobileHud();return state()},
    menu(){goMenu()},
    open(){
      hideHere()
      mobileHud()
      $('btnDrawMain').click()
      return [paintMode,$('resetPaintBtn').textContent,G.camoMatch]
    },
    view(){
      return [paintMode,paintColor,G.paletteFolded,G.hideDistTarget,camYaw,eyeTilt,playerFace,...playerPos.toArray()]
    },
    move(){
      unhide()
      playerPos.x-=.22
      hideHere()
      return state()
    },
    match(){return G.camoMatch},
    async race(){
      // A previous device may have used a solid fill. A JPEG from the old
      // session and a second finger may also still be in flight.
      const old=paintParts.head.canvas.toDataURL('image/jpeg')
      const pending=new Promise(resolve=>applyPaintData(paintParts.head,old,resolve))
      setCamoFill(paintParts.armL,'#ac3345@ff007f')
      bodyPaintId=9; bodyPaintLast={x:2,y:5}; lastPaintHit={part:'head',uv:{x:.5,y:.5}}
      $('resetPaintBtn').click()
      await pending
      return [state(),bodyPaintId,bodyPaintLast,lastPaintHit]
    },
    ready(){return Object.values(parts()).every(p=>!p.pending)},
    rejoin(){
      const msg=mpRejoinStartMsg(mp.myId,null,false,true)
      const blank=Object.values(msg.paints[mp.myId])
      mpStartGame(msg)
      return [blank.length,blank.every(x=>x==='#ffffff@7f7f7f'),state()]
    },
    repaint(){
      selectPaintColor('#0097af',null,true)
      stampPartUV('footR',{x:.55,y:.5})
      mpPaintAcc=-Infinity
      updateCamoMatch()
      return state()
    }
  }
}
async function scenario({a,b,send,pages,epoch}){
  const white={white:10,clean:true},painted={white:0,clean:true}
  const reset=pages[0].locator('#resetPaintBtn')
  assert.deepEqual(await a('solo'),white)
  const [open,label,score]=await a('open')
  assert(open&&label==='還原')
  assert.deepEqual(await a('draw'),painted)
  const view=await a('view')
  await reset.tap({timeout:5000})
  assert.deepEqual(await a('state'),white)
  assert.deepEqual(await a('view'),view)
  assert.equal(await a('match'),score)
  assert.equal((await a('repaint')).white,9)
  assert.deepEqual(await a('race'),[white,null,null,null])
  assert.deepEqual(await a('move'),white)
  await a('menu')
  console.log('PASS solo reset, full canvas pixels, brush, camera, delayed image and move')

  const config={epoch,map:'home',hide:true}
  await b('setup',{...config,host:false})
  await a('setup',{...config,host:true})
  await send(a,b);await send(b,a)
  assert((await a('open'))[0])
  await send(a,b)
  assert.deepEqual(await a('draw'),painted)
  await send(a,b)
  const remote=async()=>{
    await pages[1].waitForFunction(()=>window.testNet.ready(),null,{timeout:5000})
    return b('state')
  }
  assert.deepEqual(await remote(),painted)
  await reset.tap({timeout:5000})
  const packet=(await send(a,b)).find(m=>m.type==='paint')
  assert.equal(Object.keys(packet.parts).length,10)
  assert(Buffer.byteLength(JSON.stringify(packet))<500)
  assert.deepEqual(await remote(),white)
  assert.deepEqual(await a('move'),white)
  assert.deepEqual(await a('rejoin'),[10,true,white])
  assert.deepEqual(await a('move'),white)
  assert.equal((await a('repaint')).white,9)
  await send(a,b)
  assert.equal((await remote()).white,9)
  console.log('PASS multiplayer reset, remote color, rejoin, repaint and compact packet')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
