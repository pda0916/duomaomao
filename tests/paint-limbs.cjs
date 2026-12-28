// Run node tests/paint-limbs.cjs with Edge and playwright-core. Two offline pages.
const run=require('./grenade.cjs'),assert=require('node:assert/strict')
function controls(){
  const names=['armL','armR','legL','legR']
  return {
    startPainting(){
      selectMap('home');startHide();hideHere();mobileHud()
      $('btnDrawMain').click()
      return [...$('paintActionRow').querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.id)
    },
    model(style){
      applyMyStyle(style)
      player.setGhost(false)
      const parts=Object.keys(paintParts).sort()
      const targets=playerPaintMeshes.map(m=>m.userData.paintPart).sort()
      const limbs=names.map(k=>{
        const m=player[k].userData.mesh
        m.geometry.computeBoundingBox()
        const uv=m.geometry.attributes.uv
        const vs=new Set()
        for(let i=0;i<uv.count;i++)vs.add(uv.getY(i))
        return {
          part:m.userData.paintPart,
          end:+(m.position.y+m.geometry.boundingBox.min.y).toFixed(3),
          material:m.material===paintParts[k].material,
          continuous:vs.size>6&&Math.min(...vs)===0&&Math.max(...vs)===1
        }
      })
      for(const pose of [0,1,2,3,4]){
        applyPoseInstant(player,pose)
        for(const climb of [false,true]){
          player.climbing=climb
          animateKid(player,false,0,.016,0,pose)
          const box=kidWorldBox(player,new THREE.Box3())
          if(box.isEmpty()||!Number.isFinite(box.max.y)||!Number.isFinite(kidLocalFront(player)))throw Error('pose '+pose)
        }
      }
      player.climbing=false
      applyPoseInstant(player,0)
      player.setGhost(true)
      const hidden=names.every(k=>!player[k].visible||!player[k].userData.mesh.visible)
      player.setGhost(false)
      return {parts,targets,limbs,hidden}
    },
    stroke(name){
      resetPaintSet(paintParts)
      selectPaintColor('#fe2050',null,true)
      const mesh=player[name].userData.mesh
      lastPaintHit=null
      for(let i=0;i<=12;i++)stampHit({object:mesh,uv:{x:.5,y:.38-i*.03}})
      const p=paintParts[name]
      const data=p.ctx.getImageData(256,324,1,178).data
      for(let i=1;i<data.length;i+=4)if(data[i]>95)return false
      return Object.keys(paintParts).every(k=>k===name?!paintParts[k].solid:paintParts[k].solid===ORIGINAL_PAINT)
    },
    pixels:()=>paintParts.legR.canvas.toDataURL(),
    score(){
      resetPaintSet(paintParts)
      G.hiddenSpot.camo=['#000000']
      setCamoFill(paintParts.armL,'#000000@7f7f7f')
      const solid=updateCamoMatch()
      clearCamoFill(paintParts.armL)
      return [solid,updateCamoMatch()]
    }
  }
}
async function scenario({a,pages}){
  assert.deepEqual(await a('startPainting'),['paintTipBtn','paintZoomInBtn','paintZoomResetBtn','myPaintBtn','paintDoneBtn'])
  await pages[0].locator('#paintTipBtn').tap()
  await pages[0].locator('#paintSmallBtn').tap()
  assert.equal(await pages[0].locator('#paintTipLabel').innerText(),'小')
  const parts=['armL','armR','head','legL','legR','torso']
  for(const style of ['U','X']){
    const {targets,limbs,parts:keys,hidden}=await a('model',style)
    assert.deepEqual(keys,parts)
    assert.deepEqual(targets,parts)
    assert(hidden)
    assert.deepEqual(limbs.map(m=>m.end),style==='U'?[-.57,-.57,-.48,-.48]:[-.39,-.39,-.34,-.34])
    for(const {part,material,continuous} of limbs){
      assert(material&&continuous,part)
      assert(await a('stroke',part),'stroke did not reach '+part)
    }
    const pixels=await a('pixels')
    await a('model',style==='U'?'X':'U')
    assert(pixels===await a('pixels'),'style change lost paint')
  }
  assert.deepEqual(await a('score'),[.1,.1])
  await pages[0].locator('#paintDoneBtn').tap()
  assert(await pages[0].locator('#paintActionRow').isHidden())
  console.log('PASS U/X limbs, continuous brush, poses, material reuse, ghost visibility and camouflage score')
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
