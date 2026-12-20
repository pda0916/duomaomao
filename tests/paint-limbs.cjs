// Run node tests/paint-limbs.cjs with Edge and playwright-core. No external rooms.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  return {
    prepare(solo){
      if(solo){selectMap('home');startHide()}
      applyMyStyle(solo?'X':'U')
      hideHere();mobileHud()
      $('btnDrawMain').click()
      selectPaintColor('#f35a42',null,true)
      for(const part of ['torso','head','handL','footR'])stampPartUV(part,{x:.45,y:.55})
      mpPaintAcc=-Infinity
      updateCamoMatch()
    },
    // Compare original textures before multiplayer downscaling and JPEG conversion.
    snapshots:()=>Object.fromEntries(Object.entries(paintParts).map(([k,p])=>[k,p.solid||p.canvas.toDataURL()])),
    remoteReady:()=>Object.values(mp.remotes.a.paintSet).every(p=>!p.pending),
    remote:()=>mpPaintSnapshot(mp.remotes.a.paintSet),
    select(color){
      selectPaintColor(color,null,true)
      mpPaintAcc=-Infinity
    },
    draw(part){stampPartUV(part,{x:.4,y:.32})},
    view:()=>[G.hideDistTarget,camYaw,eyeTilt,G.paletteFolded,paintMode,...playerPos.toArray()],
    score(){
      const palette=G.hiddenSpot.camo.map(hexRGB)
      let hit=0,n=0
      for(const p of Object.values(paintParts)){
        const pixels=p.ctx.getImageData(0,0,PAINT_SIZE,PAINT_SIZE).data
        for(let y=16;y<PAINT_SIZE;y+=32)for(let x=16;x<PAINT_SIZE;x+=32){
          const i=(x+y*PAINT_SIZE)*4
          n++
          if(palette.some(([r,g,b])=>(r-pixels[i])**2+(g-pixels[i+1])**2+(b-pixels[i+2])**2<8100))hit++
        }
      }
      return G.camoMatch===hit/n
    },
    menu(){goMenu()}
  }
}
async function scenario({a,b,pages,send,epoch}){
  const p=pages[0]
  const tap=selector=>p.locator(selector).tap({timeout:6000})
  for(const solo of [true,false]){
    if(!solo){
      const config={epoch,map:'home',hide:true}
      await b('setup',{...config,host:false})
      await a('setup',{...config,host:true})
      await send(a,b);await send(b,a)
    }
    await a('prepare',solo)
    const originals=await a('snapshots'),expected={...originals}
    const view=await a('view')
    if(!solo)await send(a,b)
    await tap('#paintLimbBtn')
    assert(await p.locator('#undoLimbBtn').isDisabled())
    for(const [pair,color] of Object.entries({hand:'#eea737',arm:'#7439dd',foot:'#3f92cc',leg:'#e8e2d2'})){
      const button='[data-pair='+pair+']'
      await a('select',color)
      await tap(button)
      expected[pair+'L']=expected[pair+'R']=color+'@7f7f7f'
      const snapshot=await a('snapshots')
      for(const key of Object.keys(expected))assert(snapshot[key]===expected[key],'unexpected '+key+' after '+pair+' solo='+solo+' '+[snapshot[key].length,expected[key].length])
      assert(await a('score'))
      assert.deepEqual(await a('view'),view)
      if(!solo){
        const paint=(await send(a,b)).find(m=>m.type==='paint')
        assert(paint&&paint.parts[pair+'L']===expected[pair+'L'])
        assert.equal(paint.parts[pair+'R'],expected[pair+'R'])
        await pages[1].waitForFunction(()=>window.testNet.remoteReady())
        const remote=await b('remote')
        assert.equal(remote[pair+'L'],expected[pair+'L'])
        assert.equal(remote[pair+'R'],expected[pair+'R'])
      }
      if(pair==='hand'){
        await tap('#undoLimbBtn')
        const prior=await a('snapshots')
        assert(Object.keys(originals).every(k=>prior[k]===originals[k]),'restore hand drawing')
        assert(await p.locator('#undoLimbBtn').isDisabled())
        await a('select',color)
        await tap(button)
        if(!solo)await send(a,b)
      }
    }
    await a('draw','legL')
    assert(await p.locator('#undoLimbBtn').isDisabled())
    assert((await a('snapshots')).legL.startsWith('data:image/'))
    await tap('#resetPaintBtn')
    assert(Object.values(await a('snapshots')).every(x=>x==='#ffffff@7f7f7f'))
    assert(await p.locator('#paintPartTray').isHidden())
    await tap('#paintLimbBtn')
    await tap('#paintDoneBtn')
    assert(await p.locator('#paintPartTray').isHidden())
    if(solo)await a('menu')
    console.log('PASS',solo?'solo X':'multiplayer U','paired fill, undo, untouched textures, score, view, brush and reset')
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
