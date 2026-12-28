// node tests/trigger-release.cjs. Two offline phones, using the real guest's
// manual fire timer, aiming logic and outgoing packets in both room modes.
const assert=require('node:assert/strict')
const run=require('./grenade.cjs')

function controls({advance}){
  function aim(target=false){
    if(!duel)return hideSight()
    // Keep automatic fire enabled throughout. Only move an opponent into
    // the crosshair in the explicit automatic-fire check.
    Object.assign(mp.remotes.a,{x:target?0:5,y:0,z:0,hasState:true,motion:null})
    camera.position.set(0,SHOT_Y,3.5)
    camera.lookAt(0,SHOT_Y,0)
    camera.updateMatrixWorld()
    duelAim()
  }
  function state(){
    const s=duel||hideShots
    return {id:s.trigger??null,timer:s.fireTimer!=null,firing:$('btnAction').classList.contains('firing'),
      seq:s.seq,red:$('crosshair').classList.contains('onTarget'),joy:joyId}
  }
  return {
    seek(){mp.phaseEndsAt=Date.now()-1;mpCatchUpTimer()},
    ready(){
      performance.now=()=>Date.now()
      prefs.autoFire=true
      if(duel)Object.assign(mp.remotes.c,{x:6,y:0,z:0,hasState:true,motion:null})
      updatePrompt();aim()
      const r=$('btnAction').getBoundingClientRect()
      return {x:r.left+r.width/2,y:r.top+r.height/2,id:2}
    },
    state,advance,
    frame(target){advance(600);aim(target);return state()},
    release(type){
      const button=$('btnAction'),id=(duel||hideShots).trigger
      if(type==='pagehide'||type==='blur')return window.dispatchEvent(new Event(type))
      if(type==='touchend'||type==='touchcancel'||type==='other'){
        const joy=new Touch({identifier:1,target:$('joy')})
        const fire=new Touch({identifier:2,target:button})
        const [up,down]=type==='other'?[joy,fire]:[fire,joy]
        // Simulate a browser forwarding touchend but not pointerup, with
        // one thumb still touching the screen.
        up.target.dispatchEvent(new TouchEvent(type==='other'?'touchend':type,
          {bubbles:true,touches:[down],changedTouches:[up]}))
        return
      }
      const node=type==='lostpointercapture'?button:$('hud')
      node.addEventListener(type,e=>e.stopPropagation(),{once:true})
      node.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',button:0,bubbles:true}))
    }
  }
}

async function scenario({a,b,both,send,pages,epoch}){
  const phone=pages[1],session=await phone.context().newCDPSession(phone)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  for(const hide of [true,false]){
    if(!hide)await Promise.all(pages.map(p=>p.reload()))
    const mode=hide?'seeker':'battle',packet=hide?'swing':'battleSwing'
    const options={map:'home',epoch,hide}
    await b('setup',{...options,host:false})
    await a('setup',{...options,host:true})
    await send(a,b);await send(b,a)
    if(hide){await a('seek');await send(a,b)}
    else{await both('flat');await b('tick',4000)}
    const key=await b('ready'),stick={x:76,y:658,id:1}
    const shots=async()=>(await b('drain')).filter(m=>m.type===packet).length
    await shots()
    for(const type of ['normal','pointerup','pointercancel','lostpointercapture','touchend','touchcancel','blur','pagehide']){
      const label=mode+' '+type
      const before=await b('frame')
      assert(!before.red&&!before.timer,label)
      await touch('touchStart',stick)
      await touch('touchStart',stick,key)
      const start=await b('state')
      assert(start.id!=null&&start.joy!=null&&start.joy!==start.id&&start.timer&&start.firing,label)
      assert.equal(start.seq,before.seq+1,label)
      await b('release','other')
      assert.equal((await b('state')).id,start.id,label+' unrelated lift stopped firing')
      if(type==='normal'){
        await touch('touchMove',stick,{...key,x:254,y:350})
        await b('advance',600)
        await phone.waitForFunction(seq=>testNet.state().seq>seq,start.seq,{timeout:4000})
        await touch('touchEnd')
      }else await b('release',type)
      const end=await b('state')
      assert(end.id===null&&!end.timer&&!end.firing,label+' stuck '+JSON.stringify(end))
      if(type.startsWith('touch'))assert.equal(end.joy,start.joy,label+' disturbed left thumb')
      assert.equal(await shots(),end.seq-before.seq,label+' missing shots')
      const later=await b('frame')
      assert.equal(later.seq,end.seq,label+' extra shot')
      assert.equal(await shots(),0,label+' extra packet')
      if(type!=='normal')await touch('touchEnd')
    }
    await phone.keyboard.down('e')
    assert((await b('state')).timer,mode+' keyboard hold')
    await phone.keyboard.up('e')
    assert(!(await b('state')).timer,mode+' keyboard release')
    await shots()
    if(!hide){
      const auto=await b('frame',true)
      assert(auto.red&&!auto.firing&&!auto.timer&&auto.id===null,'Automatic aim acquired a manual trigger')
      assert.equal(await shots(),1,'Automatic fire did not shoot on target')
      assert(!(await b('frame')).red)
      assert.equal(await shots(),0,'Automatic fire continued off target')
    }
    console.log('PASS',mode,'drag, release, cancellation, two thumbs, touch-only lift, blur, pagehide, E and packets')
  }
}
run(controls,scenario).catch(e=>{console.error(e);process.exitCode=1})
