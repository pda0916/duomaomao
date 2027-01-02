// Optional encounters in the 20 adventure maps. Keep scoring on the same
// pickup path as walking up to a star, including the 120-star limit.
(()=>{
  'use strict'
  const encounters=['gold','rain','shop','mimic','rush','vault']
  const deck=[]
  function draw(r) {
    if(!deck.length){
      deck.push(...encounters)
      for(let i=deck.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1))
        ;[deck[i],deck[j]]=[deck[j],deck[i]]
      }
    }
    // The tutorial must not speed up the patrols. Arena opponents can never
    // become side targets, either.
    const index=deck.findIndex(k=>k!=='rush'||(r.number>1&&r.number!==9&&r.number!==16))
    return index<0?'rain':deck.splice(index,1)[0]
  }
  const css=`
  #runEncounter{position:absolute;bottom:calc(3px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);
    color:#fff4bc;background:#151635e8;border:1px solid #ffd97791;font:800 clamp(12px,3.4vw,14px)/1 system-ui;
    border-radius:18px;padding:7px 10px;display:flex;align-items:center;gap:6px;width:max-content;
    box-shadow:0 2px 6px #09162a59;pointer-events:none;white-space:nowrap;font-variant-numeric:tabular-nums;touch-action:manipulation}
  #runEncounter[hidden]{display:none}
  #runEncounter:not(:disabled){pointer-events:auto;cursor:pointer;background:linear-gradient(#fff3b1,#ffbf47);color:#55250a;border-color:#fff3bb}
  #runEncounter i{display:block;font:900 16px/1 system-ui;color:#66ffe1}
  #runEncounter i[hidden]{display:none}
  #runEncounter b{font:inherit}
  #runEncounter:not(:disabled):after{content:"›";font:bold 19px/.76 system-ui}
  /* On the shadow the gold prompt is part of its nameplate. Keep the
     native button in the tab order for keyboard and screen reader users. */
  #runEncounter.onShadow:not(:focus-visible){clip-path:inset(100%);pointer-events:none}
  @media(max-width:520px) and (orientation:portrait){
    #runEncounter{bottom:calc(35px + 118px * var(--joyScale,1) + env(safe-area-inset-bottom,0px));left:10px;transform:none;padding:10px;font-size:12px}
  }
  #runGift{box-sizing:border-box;max-width:min(91vw,355px);width:100%;max-height:87dvh;overflow:auto;
    margin:auto;touch-action:pan-y;overscroll-behavior:contain;color:#fff8db;border:2px solid #ffd879;border-radius:25px;
    padding:19px;background:radial-gradient(ellipse at 50% 0,#504182,#181e45 62%);font:750 15px/1.45 system-ui;
    text-align:center;box-shadow:0 6px 24px #050820aa}
  #runGift::backdrop{background:#0b0b28bb}
  #runGift h3{font:950 23px/1.25 system-ui;letter-spacing:1px;color:#ffdd84;margin:0 0 12px}
  #runGift p{font:inherit;letter-spacing:0;margin:0 0 12px;white-space:pre-line}
  #runGift button{font:800 16px system-ui;color:#3a1b0a;background:linear-gradient(#ffe993,#ffb44e);
    border:1px solid #ffeab5;cursor:pointer;border-radius:13px;box-shadow:0 2px 2px #02051f56;
    width:100%;margin:4px 0;padding:10px 8px;touch-action:manipulation}
  #runGift button:disabled{color:#d4cfed;background:#494568;border-color:#6b7195;cursor:auto}
  #runGift button.back{background:#283759;color:#f3f7ff;border-color:#687da2;margin-top:12px}
  #runGift .treasures{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 8px;border-radius:54px 54px 8px 8px;
    background:radial-gradient(ellipse at 50% 35%,#70469b,#152546 65%);border:2px solid #796bb5;padding:24px 12px 12px}
  #runGift .treasures button{font-size:24px;color:#ffdf66;background:radial-gradient(#faaf3388,transparent 75%);border:0;box-shadow:none;
    text-shadow:0 2px 0 #cc6525,0 0 9px #fd9400}
  #runGift .treasures button:disabled{font-size:14px;background:#211d4255;color:#8affea;text-shadow:none}
  #runGift .treasures button{height:53px;margin:0}
  @media(max-height:450px){#runGift{padding:10px 16px} #runGift h3,#runGift p{margin-bottom:6px} #runGift button{padding:6px}}
  `
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  const heading=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)
  function start(api) {
    const {p,r,tip,grant,clear}=api,T=window.THREE
    const group=new T.Group()
    group.name='Adventure visitors'
    api.root.add(group)
    const style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
    const prompt=document.createElement('button')
    prompt.type='button'
    prompt.id='runEncounter'
    prompt.hidden=true
    prompt.innerHTML='<i aria-hidden="true">↑</i><b></b>'
    const arrow=prompt.firstChild,text=prompt.lastChild
    document.getElementById('runHUD').append(prompt)
    const spots=r.spots.map(([name,x,y,z],i)=>({name,x,y,z,i}))
    const placed=[]
    let disposed=false,action=null,tapTarget=null,dialog=null,spent=0,elapsed=0,refresh=0
    let active=null,visitor=null,pending=true,offered=false,brief=''
    function explain(message,seconds){
      brief=message
      tip(message,seconds)
    }
    const time=()=>Math.max(0,Math.ceil(active.end-elapsed))
    const nearby=(o,reach=.93)=>dist(p,o)<reach&&Math.abs(p.y-o.y)<.64&&clear(o)
    function promptFor(message,point,onClick,target=null) {
      if(tapTarget!==target){
        tapTarget?.setReady(false)
        tapTarget=target
        tapTarget?.setReady(true)
        prompt.classList.toggle('onShadow',!!target)
      }
      offered=!!message
      action=onClick
      const show=!!point&&!action
      if(prompt.hidden===offered)prompt.hidden=!offered
      if(prompt.disabled===!!action)prompt.disabled=!action
      if(arrow.hidden===show)arrow.hidden=!show
      if(show) arrow.style.transform='rotate('+(Math.atan2(point.x-p.x,p.z-point.z)+(window.camYaw||0))+'rad)'
      if(text.textContent!==message) text.textContent=message
    }
    function interact(){
      if(!disposed&&!r.loss&&!r.waiting&&!r.eventRoom&&!window.paused&&action)return action()
    }
    prompt.onclick=interact
    // Visitors deliberately have no raycast or collider. Test only the
    // offered actor, in CSS pixels, without affecting weapon targeting.
    function tap(x,y,camera,rect){
      if(!tapTarget||disposed||!tapTarget.model.visible||!rect.width||!rect.height)return false
      camera.updateMatrixWorld()
      const base=tapTarget.model.getWorldPosition(new T.Vector3())
      function project(height){
        const v=base.clone()
        v.y+=height
        v.applyMatrix4(camera.matrixWorldInverse)
        if(-v.z<camera.near||-v.z>camera.far)return null
        const unit=rect.height*camera.projectionMatrix.elements[5]/(-2*v.z)
        v.applyMatrix4(camera.projectionMatrix)
        return {x:rect.left+(v.x+1)*rect.width/2,y:rect.top+(1-v.y)*rect.height/2,unit}
      }
      const badge=project(tapTarget.badge.position.y)
      const size=tapTarget.badge.scale
      if(badge&&Math.abs(x-badge.x)<=Math.max(26,badge.unit*size.x/2+6)&&
         Math.abs(y-badge.y)<=Math.max(22,badge.unit*size.y/2+6))return !!interact()
      const foot=project(.08),head=project(.53)
      if(!foot||!head)return false
      const dx=head.x-foot.x,dy=head.y-foot.y
      const t=Math.max(0,Math.min(1,((x-foot.x)*dx+(y-foot.y)*dy)/(dx*dx+dy*dy||1)))
      const radius=Math.max(22,(foot.unit+(head.unit-foot.unit)*t)*.19+7)
      return Math.hypot(x-foot.x-dx*t,y-foot.y-dy*t)<=radius&&!!interact()
    }
    // The dialog only opens on an explicit interaction. Dropping its reference
    // before invoking an award prevents a mobile tap from spending twice.
    function close() {
      if(!dialog)return
      const old=dialog
      dialog=null
      old.close();old.remove()
      window.stopInput?.()
      r.eventRoom=false
    }
    function open(title,copy) {
      if(dialog||disposed)return
      r.eventRoom=true
      window.stopInput?.()
      dialog=document.createElement('dialog')
      dialog.id='runGift'
      dialog.setAttribute('aria-label',title)
      dialog.innerHTML='<h3></h3><p></p>'
      dialog.firstChild.textContent=title
      dialog.lastChild.textContent=copy
      dialog.onkeydown=e=>e.stopPropagation()
      dialog.oncancel=e=>{e.preventDefault();close()}
      document.body.append(dialog)
      dialog.showModal()
    }
    function button(label,click,disabled=false,parent=dialog) {
      const el=document.createElement('button')
      el.type='button';el.textContent=label;el.disabled=disabled
      el.onclick=()=>{if(!disposed&&dialog&&el.isConnected&&!el.disabled)click(el)}
      parent.append(el)
      return el
    }
    function back(){button('回到冒險',close).className='back'}
    function awardStars(count) {
      // Keep nearby stars intact so a burst of rewards never erases the trail
      // in front of the player. Already collected stars cannot be paid again.
      const choices=spots.filter(s=>!r.items[s.i].taken).sort((a,b)=>dist(p,b)-dist(p,a))
      const before=r.stars
      for(const s of choices.slice(0,count))api.star(s.i)
      const gained=r.stars-before
      if(gained<count)api.score((count-gained)*100)
      return gained===count?'★ +'+gained:(gained?'★ +'+gained+'　':'')+'+'+(count-gained)*100+' 分'
    }
    function shop(guide) {
      const left=r.stars-spent,target=guide?api.target():null
      const hint=guide?(target?.name?'下一站是「'+target.name+'」！\n':'跟著綠色箭頭尋找星星。\n'):''
      open(guide?'星星爺爺':'神祕商人',hint+'可用星星 ★ '+left+'\n兌換不會扣掉任務進度。')
      const offers=guide?[[3,'water','水槍補給'],[6,'magnet','吸星磁鐵'],[8,'wings','飛行翅膀']]:
        [[2,'speed','加速鞋'],[5,'shield','守護盾'],[8,'life','愛心加一命']]
      for(const [cost,kind,name] of offers){
        button(name+'　★ '+cost,()=>{
          if(r.stars-spent<cost)return
          spent+=cost
          close()
          grant(kind)
        },left<cost)
      }
      back()
    }
    function vault() {
      open('星光密室','點亮星星、打開寶箱，帶走藏在密室的寶物！')
      const wall=document.createElement('div')
      wall.className='treasures'
      dialog.append(wall)
      const prizes=[['★',null,'星星'],['♥','life','生命'],['★',null,'星星'],
        ['★',null,'星星'],['🎁','wings','翅膀'],['★',null,'星星'],
        ['★',null,'星星'],['🛡','shield','盾牌'],['★',null,'星星']]
      for(const [symbol,kind,label] of prizes){
        const prize=button(symbol,el=>{
          el.disabled=true
          el.textContent=kind?label:awardStars(1)
          if(kind)grant(kind)
        },false,wall)
        prize.setAttribute('aria-label','收取'+label)
      }
      back()
    }
    function site(at=p,want=2.8){
      // Rank the game's actual walkable pickup sites. Prefer the player's
      // current floor and keep a gap from existing actors and mission props.
      const goal=api.target(),yaw=window.camYaw||0
      let best=Infinity,out
      for(const s of spots){
        const d=dist(s,at)
        const front=(s.x-p.x)*Math.sin(yaw)+(s.z-p.z)*Math.cos(yaw)
        let cost=Math.abs(want-d)+Math.abs(s.y-at.y)*2+Math.max(0,front)*.7+Math.random()*.85
        if(goal&&dist(s,goal)<1)cost+=4
        if(placed.some(o=>dist(o,s)<1.1)||api.root.children.some(o=>o!==group&&dist(o.position,s)<.75))cost+=6
        if(d<1.35)cost+=9
        if(cost>=best)continue
        if(at===p?!clear(s):!api.lane(at,s))cost+=5
        if(cost<best){best=cost;out=s}
      }
      // Leave the site's original star visible beside the visitor.
      for(const [dx,dz] of [[.46,0],[-.46,0],[0,.46],[0,-.46]]){
        const to={x:out.x+dx,y:out.y,z:out.z+dz}
        if(api.lane(out,to)){out=to;break}
      }
      placed.push(out)
      return out
    }
    function label(model,name,color='#ffe7a2'){
      const canvas=document.createElement('canvas')
      canvas.width=256;canvas.height=72
      const c=canvas.getContext('2d')
      c.font='900 33px system-ui'
      c.textBaseline='middle';c.textAlign='center'
      const w=Math.min(252,c.measureText(name).width+36)
      c.lineCap='round';c.strokeStyle=color;c.lineWidth=62
      c.beginPath();c.moveTo(128-w/2+32,36);c.lineTo(128+w/2-32,36);c.stroke()
      c.strokeStyle='#172145';c.lineWidth=56;c.stroke()
      c.fillStyle=color;c.fillText(name,128,36,218)
      const map=new T.CanvasTexture(canvas)
      map.colorSpace=T.SRGBColorSpace
      const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}))
      sprite.position.set(0,.87,0);sprite.scale.set(.92,.26,1)
      model.add(sprite)
      return sprite
    }
    function actor(kind,name,spot=site()) {
      const model=api.spawn(kind,spot)
      group.add(model)
      label(model,name).name='visitor-nameplate'
      return model
    }
    function shadowTarget(model){
      const name=model.getObjectByName('visitor-nameplate'),canvas=document.createElement('canvas')
      canvas.width=384;canvas.height=224
      const c=canvas.getContext('2d')
      c.lineJoin='round';c.lineWidth=10;c.strokeStyle='#fff3aa';c.fillStyle='#192049'
      c.beginPath();c.roundRect(12,10,360,172,46);c.fill();c.stroke()
      c.fillStyle='#ffe398';c.font='900 48px system-ui';c.textAlign='center';c.textBaseline='middle'
      c.fillText('影子小白',192,54)
      const gold=c.createLinearGradient(0,88,0,187)
      gold.addColorStop(0,'#fff59b');gold.addColorStop(1,'#ffb133')
      c.fillStyle=gold;c.beginPath();c.roundRect(20,87,344,88,37);c.fill()
      c.beginPath();c.moveTo(158,166);c.lineTo(192,213);c.lineTo(226,166);c.fill()
      c.fillStyle='#44200a';c.font='900 55px system-ui'
      c.fillText('點我挑戰',214,128)
      c.beginPath();c.moveTo(57,108);c.lineTo(89,131);c.lineTo(57,154);c.fill()
      const map=new T.CanvasTexture(canvas)
      map.colorSpace=T.SRGBColorSpace
      const badge=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}))
      badge.scale.set(.8,.8*canvas.height/canvas.width,1)
      badge.position.y=.96
      model.add(badge);badge.visible=false
      return {model,badge,setReady(on){badge.visible=on;name.visible=!on}}
    }
    function animate(obj,face=true){
      obj.userData.animate?.(elapsed)
      if(face)obj.rotation.y=heading(obj.position,p)
    }
    function end(message) {
      if(!active)return
      promptFor('')
      const old=active
      active=null
      old.clear?.()
      if(old.model)old.model.visible=false
      if(message)tip(message,2.6)
    }
    function gold() {
      const candidates=r.foes.filter(f=>!f.questEnemy&&f.obj.visible&&!f.faded&&f.kind!=='phase')
        .sort((a,b)=>dist(a.obj.position,p)-dist(b.obj.position,p))
      const target=candidates.find(f=>clear(f.obj.position))||candidates[0]
      if(!target)return rain()
      const model=new T.Group()
      group.add(model)
      label(model,'黃金幽靈')
      const halo=new T.Mesh(new T.TorusGeometry(.24,.028,6,24),new T.MeshBasicMaterial({color:0xffcf24,toneMapped:false}))
      halo.position.y=.66;halo.rotation.x=Math.PI/2;model.add(halo)
      // Patrol models share their original material. Tint a private clone and
      // restore the exact reference even when a boss cancels this encounter.
      const body=target.obj.children[0],old=body.material,mat=old.clone()
      mat.color.set(0xffca13);mat.emissive?.set(0x995100)
      body.material=mat
      const pos=target.obj.position
      model.position.copy(pos)
      explain('黃金幽靈！20 秒內踩倒或射中牠，送你 8 顆星。',2.8)
      return {model,end:elapsed+20,clear(){
        if(body.material===mat)body.material=old
        mat.dispose()
      },tick(){
        model.position.copy(pos)
        if(!target.obj.visible)return end('打倒黃金幽靈！'+awardStars(8))
        if(!time())return end('黃金幽靈變回普通幽靈了')
        promptFor('黃金幽靈 '+time()+'s',pos)
      }}
    }
    function rain() {
      // Link each bonus drop to a distinct, far-away unclaimed star. It can
      // be taken here or at the original site, never both. No change to the
      // permanent map or the 120-star limit if a drop is missed.
      const sites=spots.slice().sort((a,b)=>dist(p,a)-dist(p,b))
      const available=sites.filter(s=>!r.items[s.i].taken)
      if(!available.length)return stopover('shop')
      const stars=sites.slice(0,Math.min(16,available.length)).map((s,i)=>
        ({s,index:available.pop().i,delay:elapsed+i*.24}))
      const art=HomeRunArt.star()
      const batches=art.children.map(({geometry,material})=>{
        const batch=new T.InstancedMesh(geometry,material,stars.length)
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
        batch.frustumCulled=false
        group.add(batch)
        return batch
      })
      const pose=new T.Object3D()
      pose.scale.setScalar(1.47)
      explain('星星雨！14 秒內跑到星星落下的地方收集。',2.4)
      return {end:elapsed+14,clear(){
        for(const batch of batches){batch.visible=false;batch.dispose()}
      },tick(){
        if(!time())return end()
        let target=null,count=0
        for(const {s,delay,index} of stars){
          const age=elapsed-delay
          if(age<0||r.items[index].taken)continue
          if(age>=.85&&nearby(s,1.04)){
            api.star(index)
            api.pop(s)
            continue
          }
          pose.position.set(s.x,s.y+.38+(age<1&&!r.reduced?(1-age*age)*1.6:.05*Math.sin(age*4)),s.z)
          pose.rotation.y=Math.sin(age*3)*.61+(window.camYaw||0)
          pose.updateMatrix()
          for(const batch of batches)batch.setMatrixAt(count,pose.matrix)
          count++
          if(!target||dist(s,p)<dist(target,p))target=s
        }
        for(const batch of batches){batch.count=count;batch.instanceMatrix.needsUpdate=true}
        if(!target&&stars.every(f=>r.items[f.index].taken))return end('接住所有星星了！')
        promptFor('星星雨 '+time()+'s',target)
      }}
    }
    function rush() {
      if(!r.foes.some(f=>!f.questEnemy&&f.obj.visible))return rain()
      let lives=r.lives
      r.eventRush=true
      explain('幽靈暴走！撐過 12 秒不掉命，就能獲得盾牌。',2.8)
      return {end:elapsed+12,clear(){r.eventRush=false},tick(){
        if(r.lives<lives)return end('幽靈恢復正常了')
        lives=r.lives
        if(!time()){grant('shield');return end('成功躲過暴走！獲得守護盾')}
        promptFor('躲開幽靈 '+time()+'s')
      }}
    }
    function stopover(kind) {
      const hidden=kind==='vault'
      const model=actor(hidden?'crystal':'merchant',hidden?'星光機關':'神祕商人')
      const pos=model.position
      if(hidden){
        const plate=new T.Mesh(new T.RingGeometry(.32,.38,32),
          new T.MeshBasicMaterial({color:0x72ffef,toneMapped:false,side:T.DoubleSide}))
        plate.rotation.x=-Math.PI/2;plate.position.y=.04
        model.add(plate)
      }
      explain(hidden?'走近發亮的星光機關，點「進入密室」選寶物。':'走近神祕商人，點「交易」用星星換道具。',2.4)
      return {model,end:elapsed+42,tick(){
        if(!time())return end()
        animate(model)
        if(nearby(pos,1.1))promptFor(hidden?'進入密室':'交易',null,()=>{
          if(!nearby(pos,1.1))return
          if(hidden){end();vault()}else shop(false)
        })
        else promptFor((hidden?'星光機關 ':'商人 ')+time()+'s',pos)
      }}
    }
    // A hopping chest and the fox can only land on already validated sites.
    // A jump over an obstacle fades out before reappearing on its far side.
    function chase(fox) {
      const model=actor(fox?'fox':'chest',fox?'阿奇':'寶箱')
      const pos=model.position
      const legs=[]
      if(!fox)for(const sign of [-1,1]){
        const foot=new T.Mesh(new T.SphereGeometry(.082,8,6),new T.MeshStandardMaterial({color:0x834127}))
        foot.scale.z=1.5;foot.position.set(sign*.143,.059,.04)
        foot.visible=false;legs.push(foot);model.add(foot)
      }
      let jumps=0,flight=null,next=0
      function run() {
        animate(model)
        if(flight){
          const t=Math.min(1,(elapsed-flight.start)/.59)
          pos.lerpVectors(flight.from,flight.to,t)
          pos.y+=Math.sin(t*Math.PI)*.58
          if(flight.warp)model.scale.setScalar(Math.abs(1-2*t))
          for(const [i,leg] of legs.entries())leg.position.z=(i===0?1:-1)*.11*Math.sin(t*4*Math.PI)
          if(t>=1)flight=null
          return false
        }
        if(!nearby(pos,1.24))return false
        if(jumps<2&&elapsed>next){
          const to=site(pos,2.3)
          flight={start:elapsed,from:pos.clone(),to,warp:!api.lane(pos,to)}
          if(!jumps)tip(fox?'阿奇叼走了補給！快追上牠。':'寶箱長腳了！追上它拿獎勵。',2)
          jumps++
          next=elapsed+1.35
          for(const leg of legs)leg.visible=true
          return false
        }
        return jumps===2&&nearby(pos,.83)
      }
      return {model,run}
    }
    function mimic(){
      const {model,run}=chase(false)
      const real=actor('chest','寶箱')
      explain('真假寶箱！追上會跑的寶箱，拿加速鞋和星星。',2.5)
      return {model,end:elapsed+35,clear(){real.visible=false},tick(){
        if(!time())return end()
        if(real.visible){
          animate(real)
          if(nearby(real.position)){real.visible=false;grant('water')}
        }
        if(run()){
          grant('speed')
          return end('追到長腳寶箱！加速鞋和 '+awardStars(3))
        }
        promptFor('真假寶箱 '+time()+'s',model.position)
      }}
    }
    function meet(kind){
      if(kind==='fox'){
        const {model,run}=chase(true)
        return {model,tick(){
          if(!run())return
          grant('water')
          tip('抓到阿奇，拿回補給！'+awardStars(3),2.5)
          model.visible=false;visitor=null
        }}
      }
      const shadow=kind==='shadow',nurse=kind==='nurse'
      const model=actor(kind,shadow?'影子小白':nurse?'露露':'星星爺爺')
      const pos=model.position,samples=[]
      const target=shadow?shadowTarget(model):null
      let challenge=null
      function startChallenge(){
        if(challenge||active||!model.visible||r.stars>=r.goal||!nearby(pos,1.1))return false
        challenge={base:r.stars,n:Math.min(5,r.goal-r.stars),end:elapsed+20}
        promptFor('影子 ★0/'+challenge.n+' 20s')
        explain('影子小白跟上來了！20 秒內收集 '+challenge.n+' 顆星星，就能拿到翅膀。',2.6)
        return true
      }
      return {model,tick(){
        if(challenge){
          // Replay a short trail of real positions, including jumps.
          samples.push({at:elapsed,pos:p.clone(),yaw:window.playerFace||0})
          while(samples.length&&samples[0].at<=elapsed-1.3){
            const point=samples.shift()
            pos.copy(point.pos);model.rotation.y=point.yaw
          }
          animate(model,false)
          const gained=r.stars-challenge.base
          if(gained>=challenge.n||elapsed>=challenge.end){
            if(gained>=challenge.n){
              grant('wings')
              tip('影子挑戰成功！獲得飛行翅膀',2.1)
            }else tip('影子小白溜走了。繼續冒險吧！',2)
            model.visible=false;visitor=null
          }else promptFor('影子 ★'+gained+'/'+challenge.n+' '+Math.ceil(challenge.end-elapsed)+'s')
          return
        }
        animate(model)
        if(!nearby(pos,1.1))return
        if(nurse){
          grant('life');tip('露露送你一顆愛心！+1 命',2.1)
          model.visible=false;visitor=null
        }else if(!shadow&&!action)promptFor('找爺爺問路',null,()=>{if(nearby(pos,1.1))shop(true)})
        else if(shadow&&!active&&r.stars<r.goal)promptFor('挑戰影子小白',null,startChallenge,target)
      },get busy(){return !!challenge}}
    }
    const makers={gold,rain,shop:()=>stopover('shop'),mimic,rush,vault:()=>stopover('vault')}
    visitor=meet(['sage','nurse','fox','shadow'][(r.number-1)%4])
    const nextEvent=7+Math.random()*5
    function tick(dt) {
      if(disposed||dialog||r.loss)return
      elapsed+=dt
      // Avoid overlapping a manually accepted shadow challenge and a timed
      // encounter. The visitor remains available after the event.
      if(pending&&elapsed>=nextEvent&&!visitor?.busy){
        pending=false
        active=makers[draw(r)]()
      }
      if(elapsed<refresh)return
      refresh=elapsed+.034
      offered=false
      action=null
      active?.tick()
      visitor?.tick()
      if(!offered&&!prompt.hidden)promptFor('')
    }
    function dispose(){
      if(disposed)return
      disposed=true
      close();end()
      prompt.remove();style.remove()
      // Geometry and material disposal is shared with the owning level.
      group.visible=false
    }
    return {tick,dispose,tap,get canTap(){return !!tapTarget&&!disposed},
      get brief(){return !disposed&&(active||visitor?.busy)?brief:''}}
  }
  window.RunEvents={start}
})()
