// Adventure chapters. Course numbers remain stable for map and art lookup.
(()=>{
  'use strict'
  const catalog=[null,
    ['消失的鑰匙','找齊 3 把鑰匙，救出被困的小雪。'],
    ['幽靈大掃除','消滅 6 隻幽靈，重新啟動印表機。'],
    ['森林的祝福','收集 30 顆星星，喚醒樹冠上的森林精靈。'],
    ['法老的詛咒','找回 3 隻聖甲蟲，按順序點亮石碑。'],
    ['消失的晚餐','找齊香腸、鹽酥雞和西瓜汁，打敗 5 隻貪吃鬼，送餐給小朋友。'],
    ['停止的時間','找回 3 個金懷錶，將鐘樓校到指定時刻。'],
    ['登頂挑戰','收集 40 顆星星，穿過空橋，在觀景臺升旗。'],
    ['機器人大救援','收集 3 個鋼齒輪修好鐵豆，護送它到控制室。'],
    ['最後防線','保護中央能量水晶，擊退 3 波幽靈。'],
    ['時光大混亂','找回時光沙漏，進入隧道後 60 秒內收集 20 顆星星。'],
    ['能量危機','啟動 3 座能源裝置，消滅 8 隻守衛幽靈。'],
    ['城市大救援','救出 5 位受困市民，帶他們到安全區。'],
    ['太空求生','修補 3 處氧氣外洩點，再啟動太空船。'],
    ['神祕的蛋','找回 3 顆蛋，保護牠們 30 秒，等火球孵化。'],
    ['傳說中的寶藏','打倒 8 隻海盜幽靈，跟著拼好的藏寶圖找出真寶箱。'],
    ['擂臺爭霸','在擂臺接連打敗 3 位身懷絕技的挑戰者。'],
    ['天空的試煉','穿越 5 個空中光圈，收集 50 顆星星，敲響神殿之鐘。'],
    ['神偷追捕令','蒐集 3 條線索，從人群中找出幽靈小偷。'],
    ['列車危機','拆除 3 顆定時炸彈，護送 4 位乘客到安全區，拉下緊急煞車。'],
    ['最後的封印','消滅 15 隻幽靈，收集 60 星，解除三層封印，救回小雪。']
  ].map(row=>row&&({title:row[0],brief:row[1]}))
  const css=`
  #chapterQuest{position:absolute;left:9px;top:calc(var(--runTop) + 83px);pointer-events:none;
    max-width:min(66vw,294px);font:800 clamp(12px,3.2vw,15px)/1.38 system-ui;letter-spacing:.01em;
    color:#fff;display:flex;align-items:flex-start;flex-direction:column;gap:4px;text-shadow:none}
  #chapterQuest button{display:block;color:inherit;font:inherit;text-align:left;cursor:pointer;pointer-events:auto;
    padding:6px 10px;touch-action:manipulation;background:#171c3ee8;border:1px solid #f7d18480;
    border-left:3px solid #ffc953;border-radius:7px 14px 14px 7px;box-shadow:0 2px 5px #05021f4d}
  #chapterQuest[hidden],#chapterQuest [hidden]{display:none!important}
  #chapterQuest strong{color:#ffde7d;display:block}
  #chapterQuest #missionFold{max-width:100%;min-width:10em;background:linear-gradient(125deg,#172a51f5,#111532ef);padding:7px 10px}
  #missionFold strong{display:flex;justify-content:space-between;gap:10px}
  #missionFold small{color:#d4e4ff;font-size:.92em}
  #missionFold .questHow{color:#92ffe0}
  #chapterQuest #missionFold.received{border-color:#ffda7c;box-shadow:0 0 9px #ffb93675}
  #missionFold .questPickup{color:#ffe797}
  #chapterQuest.showAll{max-height:calc(100% - var(--runTop) - 256px - env(safe-area-inset-bottom,0px))}
  #chapterQuest:not(.showAll) .questList{display:none}
  #chapterQuest .questList:not(:empty){order:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;
    touch-action:pan-y;pointer-events:auto;background:#101a36ed;border:1px solid #92bbde80;
    border-radius:12px;padding:7px;box-sizing:border-box;width:100%}
  #chapterQuest .questList p{margin:0 2px 6px;color:#fff4d5}
  #chapterQuest .questList .sideQuest{color:#9af2ff;border-bottom:1px solid #82c8ee55;padding:0 0 6px}
  #chapterQuest .questList button{width:100%;margin-top:3px;padding:6px 8px;touch-action:pan-y}
  #chapterQuest .questList button:disabled{opacity:1;color:#c1cee2;border-color:#8296b54d}
  #chapterQuest button span{display:block;white-space:pre-line}
  #chapterQuest button[aria-pressed=true]{color:#8dffdb;background:#123441f2}
  #chapterQuest .questAction:not([hidden]){background:linear-gradient(#ffe59a,#ffb53b);border:1px solid #fff3c9;
    border-radius:17px;padding:9px 14px;color:#412032}
  #chapterQuest .questAction:active{transform:scale(.96)}
  #runHUD:has(#chapterQuest:not([hidden])) #runPowers{left:auto;right:7px;justify-content:end;max-width:29vw}
  body.homeExplore #runHUD:has(#chapterQuest:not([hidden])) #runTip{top:calc(var(--runTop) + 185px);padding:5px 9px;font-size:13px}
  body.homeExplore #runHUD:has(#chapterQuest.showAll,.questAction:not([hidden])) #runTip{display:none}
  @media(max-height:560px){
    #chapterQuest{font-size:11px}
    #chapterQuest button,#chapterQuest #missionFold{padding:4px 7px}
    body.homeExplore #runHUD:has(#chapterQuest:not([hidden])) #runTip{top:calc(var(--runTop) + 166px);font-size:11px}
  }
  `
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
  const forward=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)
  const xyz=([x,y,z])=>({x,y,z})
  // One roster for the quest book, the in-game help and the actors on the map.
  const allies=[
    {kind:'snow',name:'小雪',skill:'補命',unlock:1,joins:[1,20],
      help:'幫忙找寶箱，低於 3 命時補 1 命，每關一次。'},
    {kind:'boo',name:'阿飄',skill:'冰凍',unlock:4,cooldown:14,range:2.4,
      help:'提示方向，冰凍 2.4 公尺內的幽靈 2.5 秒，冷卻 14 秒。'},
    {kind:'bolt',name:'鐵豆',skill:'雷射',unlock:8,joins:[8],range:6,cooldown:2,damage:1,
      help:'距離魔王 6 公尺內，每 2 秒發射雷射，扣 1 滴血。'},
    {kind:'drake',name:'火球',skill:'噴火',unlock:14,joins:[14],range:3.5,cooldown:3,damage:2,
      help:'距離魔王 3.5 公尺內，每 3 秒噴火，扣 2 滴血。'}
  ]
  const party=n=>allies.filter(a=>a.unlock===n||runSoloData.hasAlly(a.kind))
  // All four skills share one unlit batch. The level owns both resources.
  function companionFx(api){
    const T=THREE,geo=new T.BufferGeometry()
    // Six frozen targets plus three concurrent casts peak at 868 vertices.
    const pos=new T.BufferAttribute(new Float32Array(896*3),3)
    const rgba=new T.BufferAttribute(new Float32Array(896*4),4)
    const idx=new T.BufferAttribute(new Uint16Array(2048),1)
    for(const attr of [pos,rgba,idx])attr.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position',pos);geo.setAttribute('color',rgba);geo.setIndex(idx)
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,
      depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false,fog:false}))
    mesh.name='companion-skills';mesh.userData.noCollider=mesh.userData.distant=true
    mesh.visible=mesh.frustumCulled=false;mesh.raycast=()=>{}
    api.root.add(mesh)
    const [white,rose,pink,ice,cyan,blue,red,orange,gold]=
      [0xfffef4,0xed2069,0xff92be,0xbffbff,0x24ddff,0x165cff,0xff341c,0xff8913,0xffe450].map(c=>new T.Color(c))
    const right=new T.Vector3(1,0,0),up=new T.Vector3(0,1,0),view=new T.Vector3(0,0,1)
    const axis=new T.Vector3(),side=new T.Vector3(),center=new T.Vector3(),anchor=new T.Vector3()
    const tau=Math.PI*2,clamp01=t=>Math.max(0,Math.min(1,t))
    const heart=[0,.30,.32,.66,.64,.71,.91,.53,1,.24,.92,-.08,.70,-.38,0,-1,
      -.70,-.38,-.92,-.08,-1,.24,-.91,.53,-.64,.71,-.32,.66,0,.30]
    let count=0,indices=0,reduced=false
    function vertex(x,y,z,c,a){
      pos.setXYZ(count,x,y,z);rgba.setXYZW(count++,c.r,c.g,c.b,a)
    }
    function screen(o,x,y,c,a){
      vertex(o.x+x*right.x+y*up.x,o.y+x*right.y+y*up.y,o.z+x*right.z+y*up.z,c,a)
    }
    function triangle(i,j,k){idx.setXYZ(indices,i,j,k);indices+=3}
    function stitch(){
      const i=count-4
      triangle(i,i+1,i+2);triangle(i+2,i+1,i+3)
    }
    function spark(o,x,y,w,h,angle,c,a){
      const u=Math.cos(angle),v=Math.sin(angle)
      screen(o,x-v*h,y+u*h,c,a)
      screen(o,x-u*w,y-v*w,c,a)
      screen(o,x+u*w,y+v*w,white,a)
      screen(o,x+v*h,y-u*h,c,a)
      stitch()
    }
    function glow(o,r,c,a){
      const start=count
      screen(o,0,0,c,a)
      for(let i=0;i<=12;i++){
        screen(o,r*Math.cos(i*tau/12),r*Math.sin(i*tau/12),c,0)
        if(i)triangle(start,count-2,count-1)
      }
    }
    function rim(o,n,angle,y,r,w,h,c1,c2,a,b){
      for(let i=0;i<=n;i++){
        const u=angle+i*tau/n,x=Math.cos(u),z=Math.sin(u)
        vertex(o.x+x*r,o.y+y,o.z+z*r,c1,a)
        vertex(o.x+x*(r+w),o.y+y+h,o.z+z*(r+w),c2,b)
        if(i)stitch()
      }
    }
    function heal(o,t){
      const a=clamp01(4*(1-t)),r=.34+(reduced?0:.15*t)
      rim(o,20,0,-.14,r,.028,.018,white,pink,a,a)
      rim(o,20,0,-.12,r+.028,.055,.18,rose,pink,.65*a,0)
      for(let j=-1;j<=1;j++){
        const u=reduced?.57:clamp01((t-.08*(j+1))*1.18)
        const fade=reduced?a:Math.min(a,5*u,5*(1-u))
        const x=j*.28+(reduced?0:.042*Math.sin(6*u+j)),y=.17+.57*u+(j===0?.13:0)
        const s=(j===0?.104:.079)*Math.min(1,2*fade)
        for(let layer=0;layer<2;layer++){
          const start=count,w=layer?s:s*1.18
          screen(o,x,y,layer?pink:white,fade)
          for(let i=0;i<heart.length;i+=2){
            screen(o,x+w*heart[i],y+w*heart[i+1],layer?rose:white,fade)
            if(i)triangle(start,count-2,count-1)
          }
        }
        spark(o,x-.53*s,y+.34*s,.16*s,.24*s,-.6,white,fade)
      }
    }
    function frost(o,t){
      const a=clamp01((1-t)*6),turn=reduced?0:t*1.3
      const r=.346-(reduced?0:.119*clamp01(1-t*15)**2)
      rim(o,6,turn,-.15,r,-.033,.26,cyan,ice,.65*a,0)
      rim(o,6,turn,-.17,r,.025,.05,blue,white,a,a)
      for(let i=0;i<6;i++){
        const angle=turn+i*tau/6,u=reduced?.32:(i*.383+t*1.75)%1
        center.set(o.x+r*Math.cos(angle),o.y-.12+u*.49,o.z+r*Math.sin(angle))
        spark(center,0,0,.037,.074,.21*Math.sin(angle),cyan,a*(1-u*u))
      }
      // Three crossing crystalline facets form a six-point snowflake.
      for(let i=0;i<3;i++)spark(o,0,.52,.021,.115,turn+i*tau/6,cyan,a)
    }
    function strike(from,to,t,fire){
      axis.subVectors(to,from)
      side.crossVectors(view,axis)
      if(side.lengthSq()<1e-6)side.copy(right)
      else side.normalize()
      const pulse=clamp01((.65-t)*5),reach=reduced?1:clamp01(t*(fire?5:12))
      const u=reduced?0:t,n=fire?14:1
      // Camera-facing ribbons follow the exact endpoints in three dimensions.
      if(pulse>0)for(let layer=-1;layer<3;layer++){
        const c=fire?(layer<=0?red:layer===1?orange:gold):(layer<=0?blue:layer===1?cyan:white)
        const width=(layer<=0?1:layer===1?.47:.21)*(.45+.55*pulse)
        const alpha=(layer<=0?(fire?.96:.75):layer===1?.92:1)*pulse
        for(let i=0;i<=n;i++){
          const f=i/n,k=reach*f
          center.copy(from).addScaledVector(axis,k)
          let w=.108*width
          if(fire){
            const wave=Math.sin(f*18-u*24)
            center.y+=Math.sin(f*Math.PI)*(.066+.035*wave)
            w=width*(.047+.16*f)*(.92+.18*wave+.13*Math.sin(42*f-u*33))
          }
          // Two soft-edged wings around a narrow, solid core.
          const left=layer===0?0:w,right=layer===-1?0:w
          vertex(center.x-left*side.x,center.y-left*side.y,center.z-left*side.z,c,layer===-1?0:alpha)
          vertex(center.x+right*side.x,center.y+right*side.y,center.z+right*side.z,c,layer===0?0:alpha)
          if(i)stitch()
        }
      }
      if(fire&&pulse>0&&!reduced)for(let i=0;i<5;i++){
        const f=(i*.2+t*1.8)%1
        center.copy(from).addScaledVector(axis,reach*f)
        spark(center,.086*Math.sin(i*5),.045+.29*f*f,.025,.063,.36,orange,pulse*(1-f*f))
      }
      const hit=reduced?.38:clamp01((t-(fire?.2:.08))/(fire?.8:.92))
      const fade=clamp01((1-t)*2.2)
      center.copy(from).addScaledVector(axis,reach)
      glow(center,fire?.44:.35,fire?red:blue,fade)
      glow(center,fire?.23:.16,fire?gold:ice,fade)
      if(reduced||!hit)return
      for(let i=0;i<10;i++){
        const angle=i*2.4,r=(.11+hit*(.32+.14*(i%3)))*(fire?.69:1)
        const x=-Math.sin(angle)*r,y=Math.cos(angle)*r+(fire?.58*hit:0)
        spark(to,x,y,.031*fade,(fire?.068:.154)*fade,fire?angle*.25:angle,fire?(i%2?orange:gold):cyan,fade)
      }
    }
    const slots=Array.from({length:9},()=>({from:new T.Vector3(),to:new T.Vector3(),age:0,life:0}))
    let nextIce=0,active=false
    function play(kind,from,to,foe=null){
      const i=kind==='snow'?0:kind==='bolt'?1:kind==='drake'?2:3+nextIce++%6
      const s=slots[i]
      s.from.copy(from);s.to.copy(to);s.age=0;s.foe=foe
      s.life=i===0?.98:i===1?.38:i===2?.56:2.5
      if(!i&&api.p)anchor.copy(api.p)
      active=true
    }
    function tick(dt){
      if(!active)return
      reduced=api.r.reduced
      if(typeof camera!=='undefined'&&camera.matrixWorld){
        right.setFromMatrixColumn(camera.matrixWorld,0);up.setFromMatrixColumn(camera.matrixWorld,1)
        view.setFromMatrixColumn(camera.matrixWorld,2)
      }
      count=indices=0
      for(let i=slots.length-1;i>=0;i--){
        const s=slots[i]
        if(!s.life)continue
        s.age+=dt
        if(s.age>=s.life||(s.foe&&(!s.foe.obj.visible||!(s.foe.iceUntil>api.r.time)))){
          s.life=0;s.foe=null;continue
        }
        const t=s.age/s.life
        if(i>=3)frost(s.to,t)
        else if(i)strike(s.from,s.to,t,i===2)
        else{
          center.copy(s.to)
          if(api.p)center.sub(anchor).add(api.p)
          heal(center,t)
        }
      }
      geo.setDrawRange(0,indices)
      active=mesh.visible=indices>0
      if(active)pos.needsUpdate=rgba.needsUpdate=idx.needsUpdate=true
    }
    function reset(){
      for(const s of slots){s.life=0;s.foe=null}
      nextIce=0;active=mesh.visible=false;geo.setDrawRange(0,0)
    }
    return {play,tick,reset}
  }
  function start(api){
    const {r,p,root,tip,spawn,grant,pop}=api,T=THREE,n=r.number
    const panel=document.createElement('div'),style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
    panel.id='chapterQuest'
    panel.innerHTML='<button type="button" id="missionFold" aria-controls="missionSteps"><strong><b></b><small></small></strong><span class="questPickup" role="status"></span><span class="questProgress"></span><span class="questHow"></span></button><div class="questList" id="missionSteps"></div><button class="questAction" hidden></button>'
    document.getElementById('runHUD').append(panel)
    const [fold,list,act]=panel.children
    const progress=fold.querySelector('.questProgress'),how=fold.querySelector('.questHow')
    const pickup=fold.querySelector('.questPickup'),side=document.createElement('p')
    side.className='sideQuest'
    fold.querySelector('b').textContent=catalog[n].title
    const tasks=[],entities=[],friends=[],markers=[]
    let done=false,disposed=false,expanded=false,choice=null,lastRows='',activeAction=null
    let refresh=0,events,limit=0,timed=0,receipt='',receivedAt=-Infinity,collectedAll=false
    const kills=()=>r.stomps+r.shotKills
    const pts=(r.expedition?.points||[]).map(xyz)
    const spot=i=>xyz(r.spots[i].slice(1))
    const entry=xyz(r.checkpoint)
    const close=(x,d=.8)=>Math.abs(p.y-x.y)<.68&&distance(x,p)<d&&api.clear(x)
    const fixed=(pos,name)=>({...pos,name})
    // All targets are locations already used by the stage's star trails,
    // landmarks and portals. Only the first mission uses the physical drawer.
    if(n!==1)for(const k of r.journey.keys)k.obj.visible=false
    function actor(kind,pos,size=1){
      const obj=spawn(kind,pos)
      obj.scale.multiplyScalar(size)
      entities.push(obj)
      return obj
    }
    const markGeometry=new T.RingGeometry(.37,.411,28)
    const yellow=new T.MeshBasicMaterial({color:0xffde6a,side:T.DoubleSide,toneMapped:false})
    function highlight(obj){
      const ring=new T.Mesh(markGeometry,yellow)
      ring.rotation.x=-Math.PI/2;ring.position.y=.04
      obj.add(ring)
      const gem=new T.Mesh(new T.OctahedronGeometry(.073),yellow)
      gem.position.y=.97;obj.add(gem)
      obj.userData.questMarkers=[ring,gem]
      markers.push(gem)
      return obj
    }
    function relic(pos,id=n){
      const g=new T.Group()
      const obj=HomeRunArt.relic(id)
      g.add(obj);root.add(g);g.position.copy(pos)
      obj.position.y=.32
      entities.push(g)
      return g
    }
    function make(kind,pos){
      return highlight(typeof kind==='number'?relic(pos,kind):actor(kind,pos))
    }
    function action(label,callback){
      if(activeAction)return
      activeAction=callback
      if(act.textContent!==label)act.textContent=label
    }
    act.onclick=()=>{
      if(disposed||r.loss||paused||r.eventRoom||!activeAction)return
      // A repeated tap must not consume a second step before the next tick.
      const use=activeAction
      activeAction=null
      use()
    }
    function next(message,pos){
      if(pos)pop(pos)
      if(message)tip(message,2.25)
      choice=null;r.nextRoute=0
    }
    // Keep the result and the next instruction together. Ambient hints,
    // companions and star streaks share runTip and can overwrite each other.
    function received(what,count,total,unit,finish='集齊了！'){
      const left=total-count
      collectedAll=!left
      receipt='✓ '+what+' '+count+'/'+total+' · '+(left?'還差 '+left+' '+unit:finish)
      choice=null
      receivedAt=r.time
      refresh=0
    }
    function keyFound(key){
      received(key.name+'鑰匙',r.journey.count,r.journey.keys.length,'把')
    }
    const place=pos=>r.expedition?.places[pts.indexOf(pos)]||''
    function add(name,goal,get,where,after=[],label=null){
      const task={name,goal,get,where,after,label,met:false}
      task.ready=()=>after.every(q=>q.met)
      task.line=()=>task.label?task.label():name+(goal>1?'　'+Math.min(goal,get())+' / '+goal:'')
      tasks.push(task)
      return task
    }
    function involved(name,pos,kind,after=[],opts={}){
      const obj=make(kind,pos)
      const q=add(name,1,()=>+q.hit,()=>fixed(pos,opts.nav||name),after)
      q.hit=false;q.obj=obj;q.pos=pos
      q.how=()=>opts.how||(opts.use?(place(pos)?'到'+place(pos):'靠近後')+'點「'+opts.use+'」':
        opts.hold?'在'+place(pos)+'站穩 '+opts.hold+' 秒':'走到'+place(pos)+'的金圈裡')
      q.tick=dt=>{
        // A rescued actor has already changed from objective to companion.
        if(q.hit)return
        obj.visible=q.ready()||kind==='snow'
        if(!obj.visible||!q.ready())return
        if(!close(pos,opts.range||.82)){q.elapsed=0;return}
        const finish=()=>{
          if(q.hit)return
          q.hit=true;obj.visible=false
          next(opts.pickup?'':opts.msg||name+' ✓',pos)
          opts.pickup?.()
          opts.onTaken?.(obj)
        }
        if(opts.use)action(opts.use,finish)
        else if(opts.hold){
          q.elapsed=(q.elapsed||0)+dt
          if(q.elapsed>=opts.hold)finish()
          else if(r.tip<.2)tip('站穩 '+Math.ceil(opts.hold-q.elapsed)+' 秒',.6)
        }else finish()
      }
      return q
    }
    function pickupGroup(name,where,kind,what,unit,hold=0){
      const objects=where.map(pos=>make(kind,pos))
      let count=0
      const remaining=()=>objects.findIndex(o=>!o.userData.claimed)
      const task=add(name,where.length,()=>count,()=>{
        const i=remaining()
        return i<0?null:fixed(where[i],name)
      })
      task.how=()=>{
        const at=place(where[remaining()])
        if(kind==='ring')return '到'+at+'跳起穿過光圈'
        if(hold)return '到'+at+'站穩 '+hold+' 秒'
        return '到'+at+'拿'+what
      }
      task.tick=dt=>objects.forEach((obj,i)=>{
        obj.visible=task.ready()&&!obj.userData.claimed
        if(!obj.visible)return
        if(kind==='ring'&&(p.y-where[i].y<.14||G.grounded))return
        if(!close(where[i])){obj.userData.hold=0;return}
        if(hold){
          obj.userData.hold=(obj.userData.hold||0)+dt
          if(obj.userData.hold<hold){
            if(r.tip<.2)tip('站穩 '+Math.ceil(hold-obj.userData.hold)+' 秒',.5)
            return
          }
        }
        obj.userData.claimed=true;obj.visible=false;count++
        received(what,count,where.length,unit,hold||kind==='ring'?'完成了！':undefined)
        next('',where[i])
      })
      return task
    }
    function enemies(goal,name='消滅幽靈'){
      const task=add(name,goal,kills,()=>{
        const foe=nearest(r.foes.filter(f=>f.obj.visible&&!f.faded))
        return foe?fixed(foe.obj.position,'幽靈'):null
      })
      task.how=()=>r.unarmed?'跳起來踩幽靈的頭':'踩幽靈的頭或用水槍射擊'
      return task
    }
    function nearest(foes){
      let best=Infinity,chosen
      for(const f of foes){
        const d=distance(f.obj.position,p)
        if(d<best){best=d;chosen=f}
      }
      return chosen
    }
    function stars(goal){
      const task=add('收集星星',goal,()=>r.stars,()=>null)
      task.how=()=>'靠近星星，再收集 '+(goal-r.stars)+' 顆'
      return task
    }
    function escort(kind,obj=actor(kind,entry)){
      obj.visible=true
      obj.userData.companion=kind
      for(const marker of obj.userData.questMarkers||[])marker.visible=false
      const friend={obj,kind,ally:allies.find(a=>a.kind===kind),ready:0}
      if(friend.ally?.unlock===n&&runSoloData.recruit(kind))tip(friend.ally.name+'加入隊伍！',2.25)
      friends.push(friend)
      return friend
    }
    function deliver(name,who,from,to,prereq=[]){
      const clients=from.map(pos=>make(who,pos))
      const home=make('flag',to)
      let saved=0
      const task=add(name,clients.length,()=>saved,()=>{
        const candidates=clients.filter(o=>o.visible&&!o.userData.follows)
        const nearest=candidates.sort((a,b)=>distance(a.position,p)-distance(b.position,p))[0]
        return nearest?fixed(nearest.position,name):fixed(to,'安全區')
      },prereq,()=>name+' '+saved+'/'+clients.length+'　跟隨 '+clients.filter(o=>o.userData.follows).length)
      task.how=()=>clients.some(o=>o.userData.follows)?'帶到'+(place(to)||'起點')+'的旗子旁':'走近讓他跟你走，再帶到旗子旁'
      task.tick=()=>{
        home.visible=task.ready()&&!task.met
        clients.forEach((o,i)=>{
          if(o.userData.safe)return
          o.visible=task.ready()
          if(!o.visible)return
          if(!o.userData.follows&&close(from[i])){
            o.userData.follows=escort(who,o)
            next('跟著我！到旗子旁集合',from[i])
          }
          if(o.userData.follows&&close(to,1.05)){
            friends.splice(friends.indexOf(o.userData.follows),1)
            o.userData.safe=true;o.visible=false;o.userData.follows=null;saved++
            next(name+'　'+saved+' / '+clients.length,to)
            if(saved===clients.length)home.visible=false
          }
        })
      }
      return task
    }
    function current(){
      return choice&&!choice.met&&choice.ready()?choice:tasks.find(t=>!t.met&&t.ready())
    }
    function target(){return current()?.where()||null}
    function hint(){return current()?.line()||catalog[n].brief}
    function instruction(){return current()?.how()||catalog[n].brief}
    api.target=target
    function refreshPanel(){
      const focus=current()
      if(!focus)return
      const showReceipt=r.time-receivedAt<3.6
      const step=focus.how()
      const extra=expanded?events.brief:''
      const rows=tasks.map(t=>(t.met?'✓ ':t.ready()?'◆ ':'◇ ')+t.line())
      const key=rows.join('|')+'|'+expanded+'|'+tasks.indexOf(focus)+'|'+step+'|'+(showReceipt?receipt:'')+'|'+extra
      if(key===lastRows)return
      lastRows=key
      fold.querySelector('small').textContent=expanded?'收起 ▴':'說明 ▾'
      fold.setAttribute('aria-expanded',String(expanded))
      fold.classList.toggle('received',showReceipt)
      const message=showReceipt?receipt:''
      if(pickup.textContent!==message)pickup.textContent=message
      // Keep custom progress (e.g. a thief's identifying clue) beside the count.
      progress.textContent=showReceipt&&!collectedAll&&!focus.label?'':focus.line()
      how.textContent='➜ '+step
      panel.classList.toggle('showAll',expanded)
      if(!expanded)return
      if(!list.childElementCount){
        const summary=document.createElement('p')
        summary.textContent=catalog[n].brief
        list.append(side,summary)
        for(const t of tasks){
          const b=t.button=document.createElement('button')
          b.type='button'
          b.onclick=()=>{choice=t;receivedAt=-Infinity;expanded=false;refreshPanel();api.guide()}
          list.append(b)
        }
      }
      side.hidden=!extra
      if(extra)side.textContent='加碼挑戰　'+extra
      tasks.forEach((t,i)=>{
        const b=t.button
        if(b.textContent!==rows[i])b.textContent=rows[i]
        b.disabled=t.met||!t.ready()
        b.setAttribute('aria-pressed',String(t===focus))
      })
    }
    fold.onclick=()=>{expanded=!expanded;refreshPanel()}
    // Defenders and challengers share collision, aiming and hit handling with
    // the roaming ghosts. Reuse three slots so failed attempts cannot pile up.
    function battle(center,mode,after=[]){
      const duel=mode==='duel',hatch=mode==='hatch'
      const objective=make(duel?'flag':hatch?'egg':'crystal',center)
      const pool=[],rays=[]
      let wave=0,health=4,elapsed=0,cool=0,started=false
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8
        for(const d of [3.4,2.45,1.7,1.2]){
          const at=new T.Vector3(center.x+d*Math.sin(a),center.y,center.z+d*Math.cos(a))
          if(api.lane(center,at)){rays.push(at);break}
        }
      }
      if(!rays.length)rays.push(new T.Vector3(center.x+.8,center.y,center.z))
      const title=duel?'擂臺':'守護'+(hatch?'精靈蛋':'水晶')
      const foes=()=>pool.filter(f=>f.obj.visible)
      const task=add(title,hatch?30:3,()=>hatch?elapsed:wave,()=>{
        const f=nearest(foes())
        return started&&f?fixed(f.obj.position,'攔截'):fixed(center,title)
      },after,()=>!started?'前往'+title+(duel?'挑戰':''):
        duel?'挑戰'+['疾風鬼','躍擊鬼','鐵甲鬼','完成'][wave]+' '+wave+'/3':
        (hatch?'孵化 '+Math.floor(elapsed)+'/30s':'防守 '+wave+'/3 波')+' ♥'+health)
      task.how=()=>{
        if(!started)return duel?'走到擂臺旗子旁開始挑戰':hatch?'走近精靈蛋，守護 30 秒':'走近水晶，守住 3 波攻擊'
        if(duel)return ['避開突進，轉身射擊','等牠落下時瞄準射擊','對準鐵甲鬼，連打 3 下'][wave]
        return hatch?'打腳下有紅圈的鬼，保護蛋':'快打紅圈幽靈，別讓牠碰水晶'
      }
      function summon(i){
        if(!pool[i]){
          const obj=RunCast.make('boo')
          r.root.add(obj)
          const f={obj,kind:'mission',index:r.foes.length,questEnemy:true}
          r.foes.push(f);pool.push(f)
          // Ring marks the hostile copies, distinct from friendly 阿飄.
          const ring=new T.Mesh(markGeometry,new T.MeshBasicMaterial({color:0xff3149,side:T.DoubleSide}))
          ring.rotation.x=-Math.PI/2;ring.position.y=.024;obj.add(ring)
        }
        const f=pool[i],obj=f.obj
        obj.visible=true
        obj.position.copy(rays[(wave*3+Math.floor(i*rays.length/3))%rays.length])
        obj.scale.setScalar(duel?1.24:1)
        f.cracked=0;f.armored=duel&&wave===2;f.age=0;f.iceUntil=0
        pop(obj.position)
      }
      task.tick=dt=>{
        objective.visible=task.ready()&&!task.met
        if(!objective.visible)return
        if(!started){
          if(!close(center,1.18))return
          started=true;cool=.85;health=4;wave=elapsed=0;if(pool[0])pool[0].round=0
          grant('water');next('用水槍瞄準腳下有紅圈的幽靈！',center)
          return
        }
        elapsed+=dt;cool-=dt
        if(hatch&&elapsed>=30){
          for(const f of pool)f.obj.visible=false
          objective.visible=false;escort('drake',actor('drake',center))
          next('火球孵出來了！牠會幫你對付魔王',center)
          return
        }
        if(cool<=0&&!foes().length&&(!pool.length||wave===pool[0].round)){
          if(wave===3&&!hatch)return
          const count=duel?1:hatch?2:wave+1
          for(let i=0;i<count;i++)summon(i)
          cool=1
          if(duel)tip(['疾風鬼會突進！','躍擊鬼會跳躍！','鐵甲鬼需要命中三次！'][wave])
        }
        if(!r.infiniteAmmo&&!r.ammo)grant('water')
        for(const f of foes()){
          const v=f.obj.position
          f.obj.userData.animate(r.time)
          if(r.freezeUntil>r.time||f.iceUntil>r.time)continue
          f.age+=dt
          const goal=duel&&distance(p,center)<3?p:center
          const gap=Math.hypot(goal.x-v.x,goal.z-v.z)||.001
          const stride=duel?(wave===0?2.1:1.22):hatch?.32:.38+wave*.07
          const k=Math.min(1,dt*stride/gap)
          v.x+=(goal.x-v.x)*k;v.z+=(goal.z-v.z)*k
          v.y=center.y+(duel&&wave===1?.58*Math.abs(Math.sin(f.age*3)):0)
          f.obj.rotation.y=forward(v,goal)
          if(!duel&&gap<.35){
            f.obj.visible=false;health--;pop(v)
            if(!health){
              for(const other of pool)other.obj.visible=false
              started=false;elapsed=wave=0
              next('防線失守！回到標記可重試',center);return
            }
          }
        }
        if(pool.length&&!foes().length&&wave<pool[0].round){
          wave++;cool=hatch?2:1.2
          if(wave===3&&!hatch)objective.visible=false
        }
        if(foes().length)pool[0].round=wave+1
      }
      return task
    }

    function starSprint(after){
      // Timed stars are separate from the 120 permanent map pickups. Rebuild
      // this trail after a timeout even when the player has already taken 120.
      const pool=r.spots.map((s,i)=>spot(i)).filter(a=>Math.abs(a.y)<.12)
      const stars=[]
      for(let i=0;i<Math.min(pool.length,32);i++){
        const obj=i?stars[0].clone():HomeRunArt.star()
        obj.position.copy(pool[i]);obj.position.y+=.34
        obj.scale.setScalar(1.72);obj.visible=false
        root.add(obj);stars.push(obj)
      }
      let taken=0,base=0
      const start=make('clock',pts[3])
      const count=()=>taken+Math.max(0,r.stars-base)
      const task=add('時光隧道',20,()=>limit?count():0,()=>{
        if(!limit)return fixed(pts[3],'時光隧道')
        const s=stars.filter(s=>s.visible).sort((a,b)=>distance(p,a.position)-distance(p,b.position))[0]
        return s?fixed(s.position,'時光星'):null
      },[after],()=>limit?'吃星星 '+Math.min(count(),20)+'/20　'+Math.ceil(limit)+' 秒':'進入時光隧道')
      task.how=()=>limit?'追著時光星跑，時間到可重試':'靠近時鐘，60 秒內收集 20 星'
      task.tick=dt=>{
        start.visible=task.ready()&&!limit
        if(!task.ready())return
        if(!limit){
          if(!close(pts[3]))return
          limit=60;taken=0;base=r.stars
          start.visible=false;stars.forEach(o=>o.visible=true)
          next('60 秒！沿著光路吃到 20 星',pts[3])
          grant('magnet')
        }
        limit=Math.max(0,limit-dt)
        for(const obj of stars)if(obj.visible){
          obj.rotation.y+=dt*2
          if(distance(obj.position,p)<=Math.max(r.starReach,r.magnetUntil>r.time?1.8:.92)&&api.clear({x:obj.position.x,y:0,z:obj.position.z})){
            obj.visible=false;taken++;pop(obj.position);r.nextRoute=0
          }
        }
        if(!limit||count()>=20){
          for(const obj of stars)obj.visible=false
          if(!limit)next('時間到！回隧道可重試，沙漏保留')
        }
      }
    }

    function clockPuzzle(after){
      const at=pts[4],clock=make('clock',at),answer=3+r.seed%8
      let hour=1
      const q=add('調整鐘樓',1,()=>+(hour===answer),()=>fixed(at,'鐘樓'),[after],
        ()=>'鐘樓 '+hour+' 時　目標 '+answer+' 時')
      q.how=()=>'到鐘樓點「撥快一小時」'
      q.tick=()=>{
        clock.visible=q.ready()&&hour<answer
        if(clock.visible&&close(at,1.04))action('撥快一小時',()=>{
          if(q.met||hour>=answer)return
          hour++
          if(hour===answer){next('鐘聲響起！',at);clock.visible=false}
        })
      }
    }
    function thiefHunt(){
      const clues=['戴紫色帽子','眼睛有黑面罩','胸前有黃星星']
      const count=pickupGroup('蒐集線索',pts.slice(0,3),18,'紫晶墜','個')
      const places=[pts[3],entry,pts[4]],correct=r.seed%3
      const crowd=places.map((pos,i)=>make(i===correct?'thief':i===(correct+1)%3?'citizen':'merchant',pos))
      let index=0,caught=false
      const q=add('抓住小偷',1,()=>+caught,()=>fixed(places[index],'嫌疑人 '+(index+1)),[count],()=>caught?'抓到小偷':'找紫帽、黑面罩、黃星')
      q.how=()=>'看準特徵，走近點「指認這一位」'
      count.label=()=>count.get()+' / 3 線索　'+(clues[count.get()-1]||'調查紫晶墜')
      q.tick=()=>{
        crowd.forEach((o,i)=>{
          o.visible=q.ready()&&!caught&&!o.userData.cleared
          if(!o.visible||!close(places[i],1.16))return
          action('指認這一位',()=>{
            if(i===correct){
              caught=true;crowd.forEach(o=>o.visible=false)
              next('找到幽靈小偷！',places[i])
            }else{
              o.userData.cleared=true
              next('他是無辜的！再找找紫帽、面罩和黃星。')
              index=crowd.findIndex(o=>!o.userData.cleared)
            }
          })
        })
      }
    }
    function disarm(){
      const bombs=pts.slice(0,3).map(at=>make('bomb',at))
      let count=0,hold=0
      const q=add('拆彈',3,()=>count,()=>fixed(pts[count],'炸彈'),[],
        ()=>count===3?'拆彈成功':'拆彈 '+count+'/3　'+(timed?Math.ceil(timed)+' 秒':'靠近啟動'))
      q.how=()=>timed?'站在炸彈旁 2 秒，別離開':'到'+place(pts[count])+'，靠近後站穩 2 秒'
      q.tick=dt=>{
        bombs.forEach((o,i)=>o.visible=i>=count)
        if(!timed){
          if(distance(p,pts[count])>2.8)return
          timed=24;tip('倒數開始！在炸彈旁停留 2 秒')
        }
        hold=close(pts[count],1)?hold+dt:0
        if(hold>0&&r.tip<.2)tip('拆除中 '+Math.floor(hold*50)+'%',.3)
        timed-=dt
        if(hold>=2){
          const bomb=bombs[count++];bomb.visible=false
          next('拆除成功！ '+count+'/3',bomb.position)
          timed=hold=0
        }else if(timed<=0){
          next('拆彈逾時！回到這顆炸彈旁重試',pts[count])
          timed=hold=0
          api.damage(bombs[count].position)
        }
      }
      return q
    }

    function setup(){
      const first=pts.slice(0,3)
      switch(n){
        case 1:{
          const keys=add('尋找鑰匙',3,()=>r.journey.count,()=>r.journey.keys.find(k=>k.obj.visible))
          const keySteps={電視櫃:'靠近電視櫃，等抽屜打開',沙發:'跳上沙發拿鑰匙',冰箱:'走到冰箱旁拿鑰匙'}
          keys.how=()=>keySteps[keys.where()?.name]||'去神明桌前救小雪'
          const loc=spot(Math.max(0,r.spots.findIndex(a=>a[0]==='神明桌前'))),cage=actor('cage',loc)
          const rescue=involved('救出小雪',loc,'snow',[keys],{use:'打開籠子',how:'到神明桌前點「打開籠子」',msg:'小雪加入隊伍！',onTaken(obj){
            cage.visible=false;escort('snow',obj)
          }})
          rescue.obj.visible=true
          break
        }
        case 2:
          involved('啟動印表機',pts[2],'printer',[enemies(6)],{use:'重新開機'})
          break
        case 3:
          involved('喚醒森林精靈',pts[4],'sprite',[stars(30)],{use:'獻上星光',msg:'森林精靈醒來了！'})
          break
        case 4:{
          let last=pickupGroup('黃金聖甲蟲',first,4,'聖甲蟲','隻')
          for(const [i,index] of [3,0,4].entries())last=involved('點亮石碑 '+(i+1),pts[index],'tablet',[last],{hold:.55})
          break
        }
        case 5:{
          let meals=0
          const food=['西瓜汁','鹽酥雞','香腸'].map((label,i)=>involved(label,pts[i],['juice','chicken','sausage'][i],[],{
            how:'到'+place(pts[i])+'拿'+label,pickup:()=>received(label,++meals,3,'份')
          }))
          involved('送晚餐給小朋友',pts[3],'kid',[...food,enemies(5,'打敗貪吃鬼')],{msg:'謝謝你！總算可以吃晚餐了'})
          break
        }
        case 6:clockPuzzle(pickupGroup('金懷錶',first,6,'金懷錶','個'));break
        case 7:{
          const bridge=involved('穿過玻璃空橋',pts[1],'seal')
          involved('觀景臺升旗',pts[4],'flag',[bridge,stars(40)],{use:'升起旗幟'})
          break
        }
        case 8:{
          const cog=pickupGroup('鋼齒輪',first,8,'鋼齒輪','個')
          const robot=involved('修復鐵豆',pts[3],'bolt',[cog],{use:'安裝齒輪',how:'靠近鐵豆，點「安裝齒輪」',onTaken:o=>escort('bolt',o)})
          involved('護送到控制室',pts[4],'flag',[robot],{msg:'鐵豆安全抵達！',hold:1,how:'帶鐵豆到旗子旁站穩 1 秒'})
          break
        }
        case 9:battle(pts[4],'defend');break
        case 10:starSprint(involved('取回時光沙漏',pts[2],10,[],{pickup:()=>received('時光沙漏',1,1,'個')}));break
        case 11:pickupGroup('啟動能源',first,11,'啟動能源','座',1);enemies(8,'擊敗守衛');break
        case 12:deliver('救援市民','citizen',pts.slice(0,5),entry);break
        case 13:{
          const leaks=pickupGroup('修補氧氣管',first,'valve','修補氧氣管','處',1.6)
          involved('啟動太空船',pts[4],'lever',[leaks],{use:'啟動引擎'})
          break
        }
        case 14:battle(pts[3],'hatch',[pickupGroup('尋找精靈蛋',first,'egg','精靈蛋','顆')]);break
        case 15:{
          const pirates=enemies(8,'海盜幽靈')
          pirates.how=()=>'每打倒 2 隻海盜，就拿到 1 張圖'
          pirates.label=()=>'海盜 '+Math.min(8,kills())+'/8　藏寶圖 '+Math.min(4,Math.floor(kills()/2))+'/4'
          const real=r.seed%3
          const boxes=first.map(a=>make('chest',a))
          const q=add('找出真正寶箱',1,()=>+q.found,()=>fixed(first[real],r.expedition.places[real]),[pirates])
          q.how=()=>'到'+place(first[real])+'打開寶箱'
          q.found=false
          q.tick=()=>boxes.forEach((o,i)=>{
            o.visible=q.ready()&&!o.userData.empty&&!q.found
            if(!o.visible||!close(first[i]))return
            if(i!==real){
              o.userData.empty=true;tip('是空箱！藏寶圖指向'+r.expedition.places[real])
            }else{q.found=true;boxes.forEach(o=>o.visible=false);next('找到傳說中的寶藏！',first[i])}
          })
          break
        }
        case 16:battle(pts[1],'duel');break
        case 17:{
          const rings=pickupGroup('跳過光圈',pts.slice(0,5),'ring','穿過光圈','個')
          involved('敲響神殿之鐘',xyz(r.expedition.landing),17,[rings,stars(50)],{use:'敲鐘'})
          break
        }
        case 18:thiefHunt();break
        case 19:{
          const ready=deliver('護送乘客','citizen',[pts[0],pts[1],pts[2],pts[4]],pts[3],[disarm()])
          involved('緊急煞車',pts[2],'lever',[ready],{use:'拉下煞車',msg:'列車停住了！'})
          break
        }
        case 20:{
          const king=actor('king',pts[4],1.33),cage=actor('cage',pts[4])
          king.position.x+=.68
          const seals=pickupGroup('解除封印',[pts[3],pts[1],pts[2]],'seal','解除封印','層',.75)
          const snow=involved('救回小雪',pts[4],'snow',[seals,enemies(15),stars(60)],{
            use:'解開最後的鎖',msg:'小雪回來了！夥伴們一起上！',
            onTaken(o){escort('snow',o);king.visible=cage.visible=false;grant('shield')}
          })
          snow.obj.visible=true
          break
        }
      }
    }
    function companion(kind){
      return escort(kind,actor(kind,entry,.69))
    }
    const fx=companionFx(api),from=new T.Vector3(),to=new T.Vector3()
    let chestAt=8,guideAt=8
    function assist(friend){
      const {ally:a,kind,obj}=friend
      if(!a||r.time<friend.ready||r.loss||r.waiting||!r.lives||r.eventRoom||r.gateClear)return
      const b=r.boss
      if(b?.hp===0)return
      if(kind==='snow'){
        if(api.heal()){
          friend.ready=Infinity
          to.copy(p);to.y+=.36
          fx.play(kind,obj.position,to)
          tip('小雪幫你補了 1 命！',1.8)
        }
        return
      }
      // Idle scans run at most ten times a second. Each helper keeps its
      // own cooldown, including when both attackers join the final battle.
      friend.ready=r.time+.1
      // The robot's chest jewel and the dragon's mouth use the cast
      // model's centimetres. Include the floating offset and escort scale.
      from.set(0,kind==='bolt'?18:36,kind==='bolt'?12:kind==='drake'?19:0)
      obj.children[0].localToWorld(from)
      if(kind==='boo'){
        if(r.freezeUntil>r.time)return
        let count=0
        for(const f of r.foes){
          if(!f.obj.visible||f.faded||f.iceUntil>r.time||p.distanceToSquared(f.obj.position)>a.range*a.range)continue
          to.copy(f.obj.position);to.y+=.24
          if(!api.canAssist(from,to))continue
          f.iceUntil=r.time+2.5
          fx.play(kind,from,to,f)
          if(++count===6)break
        }
        if(!count)return
        if(r.tip<=0)tip('阿飄冰凍了 '+count+' 隻幽靈！',1.4)
      }else{
        if(!done||!b?.active||b.hp<=1||!b.obj.visible||p.distanceToSquared(b.obj.position)>a.range*a.range)return
        to.copy(b.obj.position);to.y+=.66-.24*(b.tuck||0)
        if(!api.canAssist(from,to))return
        fx.play(kind,from,to)
        api.hitBoss(a.damage)
      }
      api.skillSound(kind)
      friend.ready=r.time+a.cooldown
    }
    function support(dt){
      const b=r.boss
      friends.forEach((friend,i)=>{
        const {obj,kind}=friend
        const pos=obj.position,flying=!['citizen','kid'].includes(kind)
        const a=camYaw+(i%2?-1:1)*(.96-.35*Math.floor(i/2)),d=.56+.22*i
        const x=p.x+d*Math.sin(a),z=p.z+d*Math.cos(a)
        const factor=1-Math.exp(-dt*6)
        const y=p.y+(flying?.43+.07*Math.sin(r.time*3+i):0)
        pos.lerp(new T.Vector3(x,y,z),distance(p,pos)>3?1:factor)
        obj.rotation.y=forward(pos,b.active?b.obj.position:p)
        if(kind==='snow'&&r.time>chestAt&&!r.treasure&&r.chest.visible&&distance(p,r.chest.position)<2.2){
          chestAt=r.time+20;tip('小雪：喵！附近有寶箱！')
          pop(r.chest.position)
        }
        if(kind==='boo'&&!done&&r.time>guideAt&&r.tip<=0){
          const next=target()
          if(next)tip('阿飄：我打聽到了！快去找'+next.name)
          else tip('阿飄：跟著地面箭頭找星星！')
          guideAt=r.time+28
        }
        assist(friend)
      })
      fx.tick(dt)
    }
    setup()
    // Story encounters already supply that actor. Never spawn a second copy.
    for(const ally of party(n))if(runSoloData.hasAlly(ally.kind)&&!ally.joins?.includes(n))companion(ally.kind)
    // The first run teaches where the gun is. Later combat rooms can be
    // entered directly, even without ammunition carried from earlier rooms.
    if([2,5,11,15,20].includes(n))r.missionSupply=true
    events=RunEvents.start(api)
    function updateTasks(dt){
      activeAction=null
      for(const task of tasks){
        if(task.met)continue
        task.tick?.(dt)
        if(task.ready()&&task.get()>=task.goal){
          task.met=true
          if(choice===task)choice=null
          r.nextRoute=0
        }
      }
      if(tasks.every(q=>q.met)){
        if(n===4&&!runSoloData.hasAlly('boo'))companion('boo')
        done=true;activeAction=null;act.hidden=true
        events.dispose();panel.hidden=true
        api.complete(receivedAt===r.time?receipt:'')
      }else if(r.time>=refresh){
        refresh=r.time+.085
        refreshPanel()
      }
      if(act.hidden===!!activeAction)act.hidden=!activeAction
    }
    function tick(dt){
      if(disposed)return
      if(!done){
        if(r.missionSupply&&!r.infiniteAmmo&&!r.ammo){grant('water');r.missionSupply=false}
        updateTasks(dt)
        if(!done)events.tick(dt)
      }
      support(dt)
      const t=r.reduced?0:r.time
      for(const o of entities)if(o.visible){
        o.userData.animate?.(t)
        if(!friends.some(f=>f.obj===o))o.rotation.y=forward(o.position,p)
      }
      for(const marker of markers)marker.position.y=.96+.07*Math.sin(t*4)
    }
    function dispose(){
      if(disposed)return
      disposed=true
      fx.reset();events.dispose();panel.remove();style.remove()
      // Patrol clones are excluded from disposal. Mission actors own their
      // meshes, so put them back under the scene's normal disposal traversal.
      for(const f of r.foes)if(f.questEnemy)root.add(f.obj)
    }
    refreshPanel()
    return {tick,target,hint,instruction,keyFound,dispose,get done(){return done},
      get canTap(){return !done&&events.canTap},tap:events.tap}
  }
  window.RunMissions={info:n=>catalog[n],party,start}
})()
