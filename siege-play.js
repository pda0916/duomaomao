(()=>{
const M=Marches,T=THREE,net=campaignTransport
let current
function openMarches({hero,colors,get,progress,join}){
 current?.()
 const info=get('Info'),list=get('List'),note=get('Note')
 let done=false,timer,watch,link,challenge,game,started=false,last=Date.now(),pending
 const key=localStorage.getItem('marchKey')||Arena.random()
 localStorage.setItem('marchKey',key)
 const send=m=>link?.relay(JSON.stringify({siege:challenge,...m}),m.op==='move')
 function close(){
  if(done)return
  done=true;current=null;clearInterval(timer);clearInterval(watch)
  if(challenge)send({op:'leave'})
  if(link)setTimeout(()=>link.close(),400)
  window.siegeRoute=null;window.siegeConnecting=false;net.sync()
  info.onclose=null;list.replaceChildren();game?.destroy();progress()
 }
 current=close
 info.onclose=()=>{list.replaceChildren();if(!game)close()}
 function button(text,fn){
  const b=document.createElement('button');b.textContent=text;b.style.cssText='display:block;width:100%;margin:6px 0;min-height:44px'
  b.onclick=fn;list.append(b)
 }
 function fail(reason){
  close();if(info.open)info.close();get('Status').textContent=reason
 }
 function receive(data){
  if(done)return
  const m=JSON.parse(data)
  if(m.challenge){challenge=m.challenge;send(pending);return}
  if(m.error)return fail(m.error)
  if(m.rooms&&!started){
   list.replaceChildren()
   for(const [id,name,n] of m.rooms)button(name+' · '+n+'/4　加入',()=>connect({op:'start',joinId:id,town:0}))
   note.textContent=m.rooms.length?'選擇戰場加入':'尚無開放的戰場'
   clearInterval(watch);return
  }
  if(!m.seq)return
  last=Date.now()
  if(!game){
   try{game=play(hero,colors,m,send,close)}catch(e){console.error(e);return fail('無法啟動 3D，請重新整理')}
   info.close()
  }
  game.update(m)
 }
 async function connect(req){
  if(started)return
  started=req.op==='start'
  pending=started?{...req,world:364,key,name:hero.name,art:hero.art,open:hero.open}:req
  list.replaceChildren();note.textContent='連線中…';last=Date.now()
  clearInterval(watch)
  watch=setInterval(()=>{if(Date.now()-last>10000)fail('戰場連線中斷，請重新進入')},500)
  if(challenge){send(pending);return}
  window.siegeConnecting=true;net.sync()
  let busy=false
  timer=setInterval(async()=>{
   const d=net.directory()
   if(done||busy||!d||Date.now()-d.at>12000)return
   busy=true
   try{
    const local=await Arena.keys(),secret=await Arena.derive(local,d.pub)
    if(done)return
    const id=net.inbox().slice(-33,-1)+'/'+Arena.random()
    link=new Arena.Link(false,id,secret,(bytes,motion)=>{
     const ws=net.socket({link})
     if(ws&&(!motion||ws.bufferedAmount<32000))Arena.publish(ws,Arena.root+'in/'+id,bytes)
    },receive)
    link.via=d.ws
    window.siegeRoute={topic:Arena.root+'out/'+id,link}
    clearInterval(timer)
    const hello=()=>{if(!challenge)link.route(new Uint8Array([254,...Arena.enc.encode(local.pub)]));else if(!game&&started)send(pending)}
    hello();timer=setInterval(hello,1300)
   }catch{fail('無法連接戰場')}
  },120)
 }
 get('Heading').textContent=join?'好友戰場':'選擇出征地點'
 list.replaceChildren();note.textContent=''
 info.showModal()
 if(join)return connect({op:'list'})
 const wins=Number(localStorage.getItem('marchWins'))
 get('Heading').textContent='天下輿圖 · 點選出發地'
 const map=document.createElement('section')
 list.append(map)
 let chosen=M.towns[0]
 function select(t){
  chosen=t
  note.textContent=t.name+' · 守將 '+t.boss+' · 建議 Lv.'+t.lv
  action.textContent='出征 · '+t.name
  for(const b of map.querySelectorAll('button'))b.style.background=+b.dataset.index===t.i?'#ab3723':'#142035ea'
 }
 MarchLand.atlas(map,select,i=>wins&(1<<i))
 button('出征',()=>connect({op:'start',town:chosen.i}))
 const action=list.lastChild
 action.id='marchStart';action.style.background='linear-gradient(#ffe298,#f5a229)';action.style.color='#472410'
 select(chosen)
}
window.openMarches=openMarches

function play(hero,colors,initial,send,close){
 const prefs=JSON.parse(localStorage.getItem('seekControls2')||'{}')
 const sensitivity=(prefs.sensitivity||100)/100
 const root=document.createElement('dialog')
 root.id='marchGame'
 root.innerHTML=`<style>
 #marchGame{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;overflow:hidden;border:0;touch-action:none;background:#91d6ff;color:white;user-select:none;-webkit-user-select:none;font:bold 14px system-ui}
 #marchGame *{touch-action:none;box-sizing:border-box}
 #marchGame canvas{display:block}
 #marchGame button,#marchGame output,#marchGame aside{position:absolute;background:#101d37dc;color:white;border:1px solid #fff7;border-radius:22px;padding:9px 12px;font:inherit;text-shadow:0 1px 3px #111}
 #marchGame button{min-width:44px;min-height:44px}
 #marchGame button:active{filter:brightness(1.4)}
 #marchGame output{left:10px;top:max(8px,env(safe-area-inset-top));white-space:pre-line;line-height:1.6;pointer-events:none}
 #marchGame aside{top:calc(70px + env(safe-area-inset-top));left:10px;pointer-events:none;color:#ffdf8b}
 #marchGame .pad{position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));right:12px;width:146px;height:180px;pointer-events:none}
 #marchGame .pad button{border-radius:50%;width:64px;height:64px;padding:0;font-size:17px;pointer-events:auto}
 #marchGame .stick{position:absolute;left:7%;bottom:12%;width:114px;height:114px;border-radius:50%;border:2px solid #fff6;background:#ffffff25;pointer-events:none}
 #marchGame i{display:block;margin:26px;width:58px;height:58px;background:#ffb440d9;border-radius:50%}
 #marchGame b{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:26px;text-shadow:0 0 3px #000;pointer-events:none}
 </style><output></output><aside></aside><button style="right:10px;top:max(8px,env(safe-area-inset-top))">離開</button>
 <canvas width="160" height="160" class="radar" style="position:absolute;right:10px;top:calc(61px + env(safe-area-inset-top));width:76px;height:76px;border:2px solid #8ee4e5;background:#102f43c9;border-radius:50%;pointer-events:none"></canvas><b>＋</b><div class="stick"><i></i></div>
 <div class="pad"><button style="right:0;bottom:0;background:#28b89b">跳躍</button><button style="right:72px;bottom:0;background:#d58a31">爬</button>
 <button style="right:12px;bottom:75px;width:88px;height:88px;background:#1285d9">發射</button>
 <button style="right:0;bottom:170px;width:54px;height:54px;font-size:13px">手榴彈</button></div>`
 const renderer=new T.WebGLRenderer({antialias:true}),scene=new T.Scene(),cam=new T.PerspectiveCamera(62,1,.12,320)
 const canvas=renderer.domElement
 root.prepend(canvas)
 const $=s=>root.querySelector(s),[exit,jumpBtn,climbBtn,shoot,gren]=root.querySelectorAll('button')
 const resize=()=>{const w=root.clientWidth,h=root.clientHeight;renderer.setPixelRatio(Math.min(1.7,devicePixelRatio));renderer.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix()}
 let waypoint=null
 const world=document.createElement('section')
 world.hidden=true
 world.style.cssText='position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(94%,420px);background:#0e263cf2;border-radius:18px;padding:10px;text-align:center;color:#ffdd99'
 world.innerHTML='<div>天下輿圖 · 點城池導航</div><article></article><small>藍點是你 · ★ 本場攻克</small><button style="position:static;display:block;margin:5px auto 0">收起</button>'
 root.append(world)
 world.querySelector('button').onclick=()=>world.hidden=true
 $('.radar').style.pointerEvents='auto'
 $('.radar').onclick=()=>{
  world.hidden=!world.hidden
  if(!world.hidden)MarchLand.atlas(world.querySelector('article'),t=>{waypoint=t;world.hidden=true},i=>state.cleared.includes(i),{x,z})
 }
 const radar=$('.radar').getContext('2d')
 const sky=0x94d7ff
 scene.background=new T.Color(sky);scene.fog=new T.Fog(0xdceaf4,72,214)
 scene.add(new T.HemisphereLight(0xfffaff,0xffdeba,1.48))
 const sun=new T.DirectionalLight(0xffefc0,2);sun.position.set(20,40,18);scene.add(sun)
 const land=MarchLand.build(scene,sun,renderer)
 const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(.5,9,7),mats=new Map()
 function mat(color){
  if(!mats.has(color))mats.set(color,new T.MeshLambertMaterial({color}))
  return mats.get(color)
 }
 function part(g,c,x,y,z,w,h,d,round=false){
  const m=new T.Mesh(round?sphere:cube,mat(c));m.position.set(x,y,z);m.scale.set(w,h,d);g.add(m);return m
 }
 // Batch static buildings and scenery by shape with per-instance colour.
 let batches=[[],[]],dummy=new T.Object3D()
 function add(c,x,y,z,w,h,d,round=false){batches[+round].push([c,x,y,z,w,h,d])}

 for(const t of M.towns){
  const {x,z,i}=t,roof=[0x315776,0x853e31,0x2a5260,0x46506d][i%4]
  add(0xd9b87f,x,.01,z,12,.02,92)
  add(0xe3c58e,x,.025,z,92,.02,8)
  add(0xd4bb91,x,.04,z-23,47,.02,22)
  for(let j=-5;j<=5;j++){
   for(const side of [-1,1])add(0xb3865d,x+side*5.85,.038,z+j*10,.22,.026,9.6)
   add(0xcfa872,x,.029,z+6+j*4,11,.009,.08)
  }
  // Gate, tiled eaves, banners, stall canopies and roadside peach trees.
  const stripe=[0xa02325,0x096375,0x3c468c,0x822359][i%4]
  add(0x973428,x,5.45,z-12,10,1.5,3)
  add(roof,x,6.65,z-12,12,.55,5)
  const courses=1+(i%3)
  for(let n=0;n<courses;n++){
   const y=6.9+n*2.45,w=9-n*1.4
   add(0x9e3123,x,y+.69,z-12,w,1.38,3.2)
   for(let j=-3;j<=3;j++){
    add(0x472e2c,x+j*w/7,y+.67,z-10.36,w/9,1.1,.12)
    add(0xffc763,x+j*w/7,y+.7,z-10.28,w/11,.73,.12)
    add(0x693315,x+j*w/7,y+.7,z-10.19,.08,.77,.1)
   }
   for(let j=0;j<5;j++){
    add(roof,x,y+1.44+j*.2,z-12,w+2.8-j*.86,.24,5-j*.93)
   }
   for(const dir of [-1,1]){
    for(const r of [-1,1])add(roof,x+dir*(w/2+1.22),y+1.7,z-12+r*2.15,.72,.55,.77)
    add(0xf1b64c,x+dir*w*.31,y+2.5,z-12,.34,.52,.34,true)
   }
  }
  for(const side of [-1,1]){
   add(stripe,x+side*4.35,3.5,z-9.25,.96,3.8,.09)
   add(0xffc454,x+side*4.35,2,z-9.18,.98,.19,.1)
   for(const n of [0,1,2,3]){
    if(i!==0&&i%4===1)continue
    const u=x+side*(7.7+(n%2)*2.3),v=z+30-n*12
    add(0x653727,u,2.2,v,.48,4.4,.48)
    if(i===0||i===3)for(let q=0;q<28;q++){
     const a=q*2.4
     add(q%3?0xffb4cf:0xffe8ee,u+2.8*Math.cos(a),4.45+Math.sin(q*7)*1.25,v+1.48*Math.sin(a),.65,.64,.66,true)
    }
    for(let k=-1;k<=1;k++)add(i===0||i===3?[0xf996b5,0xffbdd3,0xe77599][k+1]:[0x619745,0x9bbd4e,0x438753][k+1],u+k*1.35,4.9-Math.abs(k)*.8,v+k*.6,3.2,3.3,3.5,true)
   }
   for(const n of [0,1,2,3,4]){
    const u=x+side*6.25,v=z+39-n*12
    add(0x72362a,u,1.55,v,.14,3.1,.14)
    add(0x563126,u-side*.34,3.1,v,1.12,.14,.15)
    add(0xf63d21,u-side*.74,2.55,v,.61,.88,.61,true)
    add(0xffcb5b,u-side*.74,2.06,v,.16,.34,.16)
   }
  }
  for(const b of t.blocks){
   const {x,z,w,h,d,k}=b
   if(k==='stall'){
    for(const s of [-1,1])for(const r of [-1,1])add(0x6b3526,x+s*2.75,1.34,z+r*1.25,.16,2.68,.16)
    for(let n=0;n<10;n++){
     add(n%2?stripe:0xffda87,x-2.79+n*.62,2.73,z,.62,.36,3.45)
     add(n%2?0xe45024:0xfaaa23,x-2.7+n*.6,1.27,z+.3,.52,.52,.52,true)
    }
    add(0x9e5730,x,.5,z,5.75,1,2.75)
    continue
   }
   if(k==='crate'||k==='rock'){
    add(k==='crate'?0xaa6031:0x86908c,x,h/2,z,w,h,d)
    if(k==='crate')for(const s of [-1,1])add(0x623c26,x+s*.72,h/2,z,.13,h+.05,d+.05)
    continue
   }
   const house=['house','tower','hall'].includes(k)
   add(house?0xffe3ba:0x8b929e,x,h/2,z,w,h,d)
   if(k==='wall')for(let j=0;j<Math.max(w,d);j+=2)add(0x697181,x+(w>d?j-w/2:0),h+.2,z+(d>w?j-d/2:0),1,.4,1)
   if(!house){
    if(k==='wall')for(let j=1;j<h;j++)add(0x59657a,x,j,z,w+.04,.062,d+.04)
    continue
   }
   for(const s of [-1,1]){
    add(0xe4aa52,x,h-.73,z+s*.5*d,w+.42,.16,.43)
    for(const r of [-1,1]){
     add(roof,x+s*w/2,h-.1,z+r*d/2,1.25,.49,1.2)
     add(0xffbd50,x+s*w/2,h+.24,z+r*d/2,.28,.38,.28,true)
    }
   }
   if(k==='hall'||k==='tower'){
    add(0xa73021,x,h*.66,z,w+.8,.35,d+.8)
    add(roof,x,h*.66+.28,z,w+1.45,.3,d+1.45)
   }
   add(0x594339,x,h-.9,z,w+.2,.18,d+.21)
   for(const side of [-1,1])for(let j=-1;j<=1;j++){
    add(0x543532,x+side*(w/2+.02),h*.46,z+j*d*.31,.18,h*.88,.15)
    add(0x513e38,x+j*w*.33,h*.5,z+side*(d/2+.07),.13,h*.9,.18)
   }
   for(let j=0;j<3;j++)add(roof,x,h-.54+.22*j,z,w+1-j,.26,d+1-j*1.7)
   for(const s of [-1,1]){
    for(const l of [-1,1])add(0xa82d1f,x+s*(w/2-.24),h/2,z+l*d/2,.42,h,.46)
    add(0x644235,x,h*.36,z+s*d/2,w*.43,h*.65,.15)
    add(0x884536,x+s*w/2,h*.43,z,.16,h*.64,d*.58)
    add(0xe94628,x+s*(w/2-.65),h-1.25,z+d/2+.26,.6,.83,.6,true)
   }
   if(k==='tower'){
    add(0x67452e,x,h+1.45,z,.12,3,.12)
    add(0xe02321,x+1,h+2.2,z,2,1.35,.08)
   }
  }
  for(let j=0;j<38;j++){
   const u=x+(j%2?1:-1)*(30+(j*17+i*3)%28),v=z+(j*31+i)%110-55
   if(Math.abs(v-z)<6)continue
   add(0x805230,u,1.6,v,.5,3.2,.5)
   add([0x338f51,0x68ab42,0xf499a4,0xe89835][(j+i)%4],u,3.6,v,3.5,4,3.5,true)
  }
  flush()
 }
 for(let i=0;i<16;i++)for(let j=0;j<19;j++){
  for(let n=0;n<26;n++){
   const u=-M.X+i*115+((n*73+j*13)%115),v=-M.Z+j*120+((n*n*23+i*29)%120),t=M.nearest(u,v)
   if(Math.hypot(u-t.x,v-t.z)<65||Math.abs(v-M.river(u))<26)continue
   const h=M.elevation(u,v,t)
   if(h>15){add(v<-780?0xc0d8db:0x657570,u,h-3,v,14,14,14,true);continue}
   add(0x67412a,u,h+2,v,.61,4,.61)
   add(n%2?0x367e56:0x77992a,u,h+5,v,4,6,4,true)
  }
  if(j%2===1||j===18)flush()
 }
 function flush(){
 for(const [i,items] of batches.entries()){
  if(!items.length)continue
  const mesh=new T.InstancedMesh(i?sphere:cube,mat(0xffffff),items.length)
  items.forEach(([c,x,y,z,w,h,d],n)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();mesh.setMatrixAt(n,dummy.matrix);mesh.setColorAt(n,new T.Color(c))})
  mesh.castShadow=mesh.receiveShadow=true
  scene.add(mesh)
 }
 batches=[[],[]]
 }
 function doll(enemy,boss,own){
  const g=new T.Group()
  scene.add(g)
  const kid=campaignCast.make(!enemy)
  kid.group.rotation.y=Math.PI
  kid.group.traverse(o=>{if(o.isMesh)o.castShadow=true})
  g.add(kid.group);g.userData.kid=kid
  if(enemy){
   part(g,boss?0xd69424:0x353a51,0,1.81,0,.87,.4,.87,true)
   part(g,0xe43b24,0,2.07,0,.18,.36,.22,true)
   part(g,0xd5e7ed,.48,1.25,-.3,.12,boss?2.7:1,.12)
   part(g,0xa97533,-.4,1,-.27,.46,.58,.16,true)
   if(boss)g.scale.setScalar(1.45)
   part(g,boss?0x973222:0x28344d,0,.94,0,.59,.76,.47,true)
   part(g,0xd39d43,0,.82,0,.61,.095,.49,true)
   part(g,boss?0x8f1c22:0xffc542,0,1.22,0,.58,.2,.54,true)
   part(g,0x783415,-.4,1,-.32,.35,.46,.15,true)
  }
  return g
 }
 function mount(g){
  for(const m of g.children)m.position.y+=.72
  part(g,0x994327,0,.85,0,.96,.94,1.9,true)
  part(g,0xb44924,0,1.42,-.92,.64,.9,.76,true)
  for(const s of [-1,1])for(const r of [-1,1])part(g,0x5d291f,s*.28,.4,r*.63,.21,.8,.2)
 }
 const me=doll(false,false,true),actors=new Map()
 // The player's artwork is the portrait. Keep the original white silhouette in play.
 shoot.innerHTML=campaignCast.badge()+'<strong>發射</strong><small>泡泡水槍</small>'
 shoot.querySelector('svg').style.cssText='width:48px;height:35px;display:block;margin:auto'
 shoot.querySelector('small').style.cssText='display:block;font-size:11px'
 shoot.style.cssText='right:16px;bottom:74px;width:94px;height:94px;border:3px solid #d8fbff;background:linear-gradient(#52eaff,#0260c7);box-shadow:0 4px 13px #1236'
 const portrait=document.createElement('canvas')
 portrait.width=portrait.height=16;portrait.getContext('2d').drawImage(document.getElementById('sgIcon'),0,0)
 portrait.style.cssText='position:absolute;top:max(18px,calc(env(safe-area-inset-top) + 10px));left:16px;width:34px;height:34px;image-rendering:pixelated;pointer-events:none'
 root.append(portrait)
 $('output').style.cssText='padding-left:44px;max-width:calc(100% - 96px);overflow:hidden;text-overflow:ellipsis;white-space:pre'
 const jet=part(scene,0x43ceff,0,0,0,.056,.056,1)
 jet.visible=false
 let {x,y,z,reset}=initial,yaw=0,pitch=-.055,vy=0,jumps=0,climb=false,fire=false,bomb=false,stick=null,look=null,dx=0,dz=0,state,seq=0,keys={},prev=performance.now(),sync=0,raf,stopped=false
 function update(m){
  if(m.seq<=seq)return
  seq=m.seq;state=m
  if(m.reset!==reset||Math.hypot(m.x-x,m.z-z)>10){({x,y,z,reset}=m);vy=0;climb=false}
  if(+localStorage.getItem('marchXP')!==m.xp)localStorage.setItem('marchXP',m.xp)
  if(+localStorage.getItem('marchWins')!==m.wins)localStorage.setItem('marchWins',m.wins)
  const ids=new Set()
  for(const [id,u,v,w,label,angle] of [...m.enemies,...m.friends]){
   ids.add(id)
   const enemy=typeof id==='number',boss=enemy&&id%13===12
   let a=actors.get(id)
   if(!a){a=doll(enemy,boss,false);if(id===38)mount(a);a.position.set(u,v,w);actors.set(id,a)}
   a.userData.goal=new T.Vector3(u,v,w)
   a.rotation.y=enemy?Math.atan2(u-x,w-z):-angle
  }
  for(const [id,a] of actors)if(!ids.has(id)){scene.remove(a);actors.delete(id)}
  const t=M.nearest(x,z),boss=m.enemies.find(e=>e[0]===t.i*13+12)
  $('output').textContent=hero.name+'  Lv.'+M.level(m.xp)+'  ♥ '+Math.max(0,m.hp)+'\n'+t.name+' · '+(m.friends.map(f=>f[4]).join('、')||'單人')
  $('aside').textContent=m.hp<=0?'倒下了 · 3 秒復活':boss?t.boss+' ♥ '+boss[4]+' · '+Math.round(Math.hypot(x-boss[1],z-boss[3]))+'m':m.cleared.includes(t.i)?'★ 已攻克 · 前往下一城':'往城內尋找 '+t.boss
  radar.clearRect(0,0,160,160)
  radar.save();radar.translate(80,80);radar.rotate(-yaw)
  radar.fillStyle='#9cbbc355'
  for(const b of t.blocks)radar.fillRect((b.x-x-b.w/2)*1.55,(b.z-z-b.d/2)*1.55,b.w*1.55,b.d*1.55)
  for(const [id,u,,w] of [...m.enemies,...m.friends]){
   radar.fillStyle=typeof id==='string'?'#41ffcc':id%13===12?'gold':'#ff585e'
   radar.beginPath();radar.arc((u-x)*1.55,(w-z)*1.55,4,0,7);radar.fill()
  }
  radar.restore();radar.fillStyle='white';radar.font='bold 21px sans-serif';radar.fillText('▲',70,86)
  if(waypoint===t&&Math.hypot(x-t.x,z-t.z)<60)waypoint=null
  const dest=waypoint||(m.cleared.includes(t.i)?M.towns[(t.i+1)%20]:t)
  const bearing=Math.atan2(dest.x-x,z-dest.z+26)-yaw
  if(m.hp>0&&(!boss||dest!==t))$('aside').textContent=(dest!==t?(waypoint?'前往 ':'★ 下一城 '):'')+dest.name+' '+'↑↗→↘↓↙←↖'[(Math.round(bearing*4/Math.PI)%8+8)%8]+' '+Math.round(Math.hypot(x-dest.x,z-dest.z+26))+'m'
  gren.textContent=m.bomb>0?Math.ceil(m.bomb)+'秒':'手榴彈'
 }
 function jump(){if(jumps<2){climb=false;vy=8;jumps++}}
 const toggle=()=>climb=!climb
 exit.onclick=close;root.oncancel=close
 jumpBtn.onpointerdown=jump;climbBtn.onpointerdown=toggle
 shoot.onpointerdown=e=>{shoot.setPointerCapture(e.pointerId);fire=true}
 shoot.onlostpointercapture=()=>fire=false
 gren.onpointerdown=()=>{if(!state.bomb)bomb=true}
 canvas.onpointerdown=e=>{
  const p={id:e.pointerId,x:e.clientX,y:e.clientY}
  if(p.x<root.clientWidth*.43&&p.y>root.clientHeight*.46){
   if(stick)return
   stick=p;Object.assign($('.stick').style,{left:p.x-57+'px',top:p.y-57+'px'})
  }else if(!look)look=p
  canvas.setPointerCapture(p.id)
 }
 canvas.onpointermove=e=>{
  if(e.pointerId===stick?.id){
   const u=e.clientX-stick.x,v=stick.y-e.clientY,k=Math.max(40,Math.hypot(u,v))
   dx=u/k;dz=v/k;$('i').style.transform='translate('+dx*38+'px,'+(-dz*38)+'px)'
  }else if(e.pointerId===look?.id){
   yaw+=(e.clientX-look.x)*.006*sensitivity;pitch=Math.min(1.1,Math.max(-1.05,pitch+(look.y-e.clientY)*.005*sensitivity))
   look.x=e.clientX;look.y=e.clientY
  }
 }
 canvas.onlostpointercapture=e=>{
  if(e.pointerId===stick?.id){stick=null;dx=dz=0;$('i').style.transform='';$('.stick').style.left='';$('.stick').style.top=''}
  if(e.pointerId===look?.id)look=null
 }
 function keyboard(e){
  e.stopPropagation()
  const k=e.code,down=e.type==='keydown'
  keys[k]=down
  if(down&&!e.repeat){if(k==='Space'){e.preventDefault();jump()};if(k==='KeyR')toggle();if(k==='KeyG')bomb=true}
 }
 root.onkeydown=root.onkeyup=keyboard
 root.addEventListener('keydown',e=>{if(e.code==='Space')e.preventDefault()})
 $('.pad').style.transformOrigin='bottom right'
 $('.pad').style.transform='scale('+Math.min((prefs.key||100)/100,innerHeight/380,innerWidth/310)+')'
 $('.stick').style.transform='scale('+(prefs.joy||100)/100+')'
 function frame(now){
  if(stopped)return
  const dt=Math.min(.065,(now-prev)/1000);prev=now
  const auto=prefs.autoFire!==false&&state.enemies.some(([,u,v,w])=>{
   const a=u-x,b=w-z,d=Math.hypot(a,b)
   return d<19&&a*Math.sin(yaw)-b*Math.cos(yaw)>0&&Math.abs(a*Math.cos(yaw)+b*Math.sin(yaw))<.62+d*.035&&Math.abs(v-y-d*Math.tan(pitch))<1.4+d*.105
  })
  $('b').style.color=auto?'#ff4141':'white'
  const manual=fire||keys.KeyF||keys.KeyE||false,firing=manual||auto
  let side=dx+(keys.KeyD?1:0)-(keys.KeyA?1:0),fwd=dz+(keys.KeyW?1:0)-(keys.KeyS?1:0)
  if(!look&&!manual&&!climb){yaw+=side*dt*2.45;side=0}
  const town=M.nearest(x,z)
  const s=Math.sin(yaw),c=Math.cos(yaw),k=dt*(Math.hypot(x-town.x,z-town.z)>70?10:6)/Math.max(1,Math.hypot(side,fwd))
  if(state.hp>0){
   let blocked=false
   const u=x+(s*fwd+c*side)*k,v=z+(s*side-c*fwd)*k
   if(M.inside(u,z)&&M.floor(u,z)<=y+1.01)x=u;else blocked=true
   if(M.inside(x,v)&&M.floor(x,v)<=y+1.01)z=v;else blocked=true
   if(climb&&blocked&&fwd>0&&y<12)vy=4
   else vy-=18*dt
   y+=vy*dt
   const h=M.floor(x,z)
   if(y<=h){y=h;vy=jumps=0;if(!blocked&&fwd>.1)climb=false}
  }
  climbBtn.textContent=climb?'放手':'爬'
  me.position.set(x,y,z);me.rotation.y=-yaw
  land.move(x,y,z)
  const kid=me.userData.kid
  kid.climbing=climb;kid.jumping=jumps>0
  campaignCast.step(kid,Math.abs(side)+Math.abs(fwd)>.08,now*.013,dt,pitch,firing)
  for(const a of actors.values()){
   const moving=a.position.distanceToSquared(a.userData.goal)>.006
   a.position.lerp(a.userData.goal,Math.min(1,dt*14))
   campaignCast.step(a.userData.kid,moving,now*.011,dt,0,false)
  }
  const aim=new T.Vector3(s*Math.cos(pitch),Math.sin(pitch),-c*Math.cos(pitch))
  const eye=new T.Vector3(x,y+1.22,z)
  const distance=climb?7.8:10.8
  const back=aim.clone().multiplyScalar(-distance)
    .addScaledVector(new T.Vector3(c,0,s),distance*.16)
    .addScaledVector(new T.Vector3(-s*Math.sin(pitch),Math.cos(pitch),c*Math.sin(pitch)),distance*(climb?.24:.34))
  cam.position.copy(eye)
  for(let j=.05;j<=1.001;j+=.05){
   const p=eye.clone().addScaledVector(back,j)
   if(M.floor(p.x,p.z,.05)>p.y-.12)break
   cam.position.copy(p)
  }
  cam.lookAt(eye.clone().addScaledVector(aim,11))
  jet.visible=firing&&state.hp>0
  if(jet.visible){jet.position.copy(eye).addScaledVector(aim,1+(now%190)*.055);jet.lookAt(jet.position.clone().add(aim))}
  if(now-sync>75){
   send({op:'move',x,y,z,yaw,pitch,fire:firing,bomb,reset});sync=now;bomb=false
  }
  renderer.render(scene,cam);raf=requestAnimationFrame(frame)
 }
 document.body.append(root);root.showModal();resize();window.addEventListener('resize',resize)
 raf=requestAnimationFrame(frame)
 return {update,destroy(){
  stopped=true;cancelAnimationFrame(raf);window.removeEventListener('resize',resize)
  root.close();root.remove()
  scene.traverse(a=>{if(a.isInstancedMesh)a.dispose()})
  for(const m of mats.values())m.dispose()
  land.dispose();cube.dispose();sphere.dispose();renderer.dispose();renderer.forceContextLoss()
 }}
}
})()
