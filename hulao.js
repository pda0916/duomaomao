(()=>{
const C=window.Capital,frame=document.querySelector('iframe'),hud=document.querySelector('output'),guide=document.querySelector('aside')
const cover=C.cover;cover.length=0
for(const s of [-1,1]){
 cover.push([21*s,-2,36,1.6,4,'wall'],[4*s,-2,2,2.6,6,'tower'],[38*s,-2,4,4,6,'tower'],[38*s,-24,2,41,4,'wall'],[19*s,-44,38,2,4,'wall'])
 for(const z of [-37,-23,-9,12,26,39]){
  for(const x of [10,24,34])cover.push([x*s,z,4.2,4,3.2+(x%3),'house'])
  cover.push([17*s,z,2,2,4.8,'tower'])
 }
 for(const z of [35,22,7,-10,-27])cover.push([6.4*s,z+1.86,2.1,1.44,.72,'cargo'])
 for(let j=0;j<20;j++)cover.push([7*s,6.6-j*.4,2,.4,.2*(j+1),'step'])
}
cover.push([0,-2,6,1.6,2,'lintel',2.6],[0,-40,10,5,7,'palace'])
let troops=[],boss,T,beam,elapsed=0,hp=100,dead=0,done=false,flash=0,parts=[],dummy,hitFX
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function build(root,three){
 T=three;dummy=new T.Object3D()
 for(let row=0;row<10;row++)for(let i=0;i<10;i++){
  const x=[-30,-21,-15,-9,-2,2,9,15,21,30][i],z=[33,30,20,17,8,4,-6,-15,-29,-33][row]
  troops.push({x,z,hp:2,cd:.8,angle:0})
 }
 boss={x:0,z:-32,hp:30,cd:1,boss:true,angle:0};troops.push(boss)
 const box=new T.BoxGeometry(),ball=new T.SphereGeometry(.5,10,8)
 function part(x,y,z,w,h,d,color,g=box,r=0,royal=false){
  const m=new T.InstancedMesh(g,new T.MeshLambertMaterial({color}),royal?1:101)
  m.castShadow=true;m.frustumCulled=false;root.add(m);parts.push({x,y,z,w,h,d,m,r,royal})
 }
 const iron=0x2b354b,red=0xb7211a,gold=0xffb72d
 part(0,.4,0,.34,.38,.23,iron);part(0,.34,0,.36,.06,.25,red)
 part(0,.67,0,.39,.36,.35,0xffefe0,ball);part(0,.78,0,.45,.2,.43,iron,ball)
 part(0,.88,0,.09,.16,.09,red,ball)
 for(const s of [-1,1]){
  part(.085*s,.13,0,.12,.26,.16,iron)
  part(.203*s,.47,0,.12,.24,.17,red)
  part(.076*s,.67,.162,.033,.046,.025,iron)
  part(.12*s,1.12,-.04,.065,.74,.07,red,ball,-s*.39,true)
  part(.29*s,1.45,-.04,.08,.26,.08,gold,ball,-s*.84,true)
  part(.215*s,.57,0,.21,.12,.28,gold,box,0,true)
 }
 
 for(const s of [-1,1]){
  part(.083*s,.712,.171,.092,.021,.025,0x341c24,box,s*.27)
  part(.184*s,.709,.06,.065,.19,.21,iron,ball)
  part(.088*s,.491,.132,.21,.039,.036,gold,box,s*.45)
  part(.20*s,.5,0,.176,.098,.21,iron,ball)
  part(.087*s,.065,.03,.146,.116,.22,0x251d2b,ball)
  part(.23*s,.575,.111,.082,.094,.064,red,ball,0,true)
  part(.12*s,.81,.19,.235,.051,.06,gold,box,.52*s,true)
 }
 part(0,.402,.126,.124,.124,.048,gold,box,.785)
 part(0,.402,.159,.079,.079,.031,red,box,.785)
 part(0,.82,.215,.122,.12,.06,red,ball,0,true)
 part(0,.887,.168,.093,.166,.074,gold,box,.785,true)
 part(.26,.57,.15,.038,1.17,.038,0x73351b)
 part(.26,1.19,.15,.107,.28,.07,0xcfe0e8,new T.ConeGeometry(.5,1,5))
 part(0,.79,.165,.35,.09,.1,gold,box,0,true)
 part(0,.42,-.17,.52,.65,.065,red,box,0,true)
 part(.345,1.12,.15,.15,.26,.05,gold,ball,0,true)
 const can=document.createElement('canvas');can.width=256;can.height=80
 const ctx=can.getContext('2d');ctx.fillStyle='#811e1d';ctx.fillRect(0,0,256,80);ctx.fillStyle='#ffde82';ctx.font='bold 61px serif';ctx.textAlign='center';ctx.fillText('呂 布',128,62)
 const badge=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(can)}));badge.scale.set(1.7,.54,1);root.add(badge);boss.label=badge
 beam=new T.Mesh(box,new T.MeshBasicMaterial({color:0xffda64}));beam.visible=false;root.add(beam)
 hitFX=new T.Mesh(ball,new T.MeshBasicMaterial({color:0xff7039}));hitFX.scale.setScalar(.3);hitFX.visible=false;root.add(hitFX)
 draw()
}
function draw(){
 for(const part of parts){
  const {x,y,z,w,h,d,m,r,royal}=part
  let n=0
  for(const u of royal?[boss]:troops){
   if(!u.hp)continue
   const k=u.boss?1.75:1,c=Math.cos(u.angle),s=Math.sin(u.angle)
   const stride=u.walk&&y<.2?Math.sign(x)*.095*Math.sin(elapsed*13):0
   const thrust=u.swing>0&&x>=.26?Math.max(0,y-.37):0
   dummy.position.set(u.x+(x*c+(z+stride+thrust)*s)*k,(y-thrust*.6)*k+(u.walk?Math.abs(Math.sin(elapsed*11))*.05:0),u.z+((z+stride+thrust)*c-x*s)*k)
   dummy.rotation.set(u.swing>0&&x===.26?1:0,u.angle,r,'YXZ');dummy.scale.set(w*k,h*k,d*k);dummy.updateMatrix();m.setMatrixAt(n++,dummy.matrix)
  }
  m.count=n;m.instanceMatrix.needsUpdate=true
 }
 boss.label.visible=!!boss.hp;boss.label.position.set(boss.x,3.2,boss.z)
}
function clear(a,b){
 for(const [x,z,w,d,h,k,y] of cover){
  if(y>1)continue
  let lo=0,hi=1
  for(const [v,delta,r] of [[x-a.x,b.x-a.x,w/2+.14],[z-a.z,b.z-a.z,d/2+.14]]){
   if(Math.abs(delta)<.00001){if(Math.abs(v)>r)hi=-1;continue}
   const t=v/delta,m=r/Math.abs(delta);lo=Math.max(lo,t-m);hi=Math.min(hi,t+m)
  }
  if(lo<=hi)return false
 }
 return true
}
function tick(dt,p){
 if(done||!boss)return
 elapsed+=dt
 hud.hidden=false;guide.hidden=elapsed>3||dist(boss,p)<18
 flash-=dt;if(flash<=0)beam.visible=hitFX.visible=false
 const near=[]
 for(const u of troops){
  if(!u.hp)continue
  u.walk=false;u.swing-=dt;u.cd-=dt;u.d=dist(u,p)
  if(u.d<(u.boss?17:8)&&clear(u,p))near.push(u)
 }
 near.sort((a,b)=>Number(!!b.boss)-Number(!!a.boss)||a.d-b.d)
 const active=near.slice(0,4)
 for(const u of active){
  const range=u.boss?1.5:1.12
  u.angle=Math.atan2(p.x-u.x,p.z-u.z)
  if(u.d>range){
   const speed=Math.min(u.d-range,dt*(u.boss?2.3:1.55))
   const next={x:u.x+Math.sin(u.angle)*speed,z:u.z+Math.cos(u.angle)*speed}
   if(!active.some(v=>v!==u&&dist(next,v)<.48&&dist(next,v)<dist(v,u))){Object.assign(u,next);u.walk=true}
   u.cd=Math.max(.48,u.cd)
  }else if(u.cd<=0&&p.y<range){
   u.cd=1.55;u.swing=.24;hp=Math.max(0,hp-(u.boss?12:4));hud.style.background='#a32326'
   setTimeout(()=>hud.style.background='',220)
  }
 }
 draw()
 const label='生命 '+hp+'　擊倒 '+dead+'/100\n呂布 '+boss.hp+'/30　'+Math.round(boss.d)+' m'
 hud.style.whiteSpace='pre';if(hud.textContent!==label)hud.textContent=label
 if(!hp||!boss.hp){
  done=true;document.querySelector('h2').textContent=hp?'虎牢關 · 已過關':'挑戰失敗'
  document.querySelector('article').hidden=false;frame.style.pointerEvents='none';frame.blur()
 }
}
function aim(p,cam,blocked,assist,fire){
 if(done||!boss)return false
 const dir=cam.getWorldDirection(new T.Vector3()),src=p.clone();src.y+=.39
 let best=Infinity,target,point
 for(const u of troops){
  if(!u.hp||dist(u,p)>26)continue
  const pos=new T.Vector3(u.x,u.boss?.86:.47,u.z),delta=pos.clone().sub(cam.position),depth=delta.dot(dir)
  if(depth<=0)continue
  const miss=delta.addScaledVector(dir,-depth).length(),radius=(u.boss?.68:.39)+(assist?Math.min(.86,depth*.05):0)
  const score=miss/depth+depth*.00035
  if(miss>radius||score>=best||blocked(src,pos)||blocked(cam.position,pos))continue
  best=score;target=u;point=pos
 }
 if(fire){
  const end=point||cam.position.clone().addScaledVector(dir,26)
  beam.position.copy(src).lerp(end,.5);beam.scale.set(.018,.018,src.distanceTo(end));beam.lookAt(end);beam.visible=true;flash=.08
  if(target){hitFX.position.copy(point);hitFX.visible=true;if(--target.hp===0&&!target.boss)dead++}
 }
 return !!target
}
C.army={build,tick,aim}
frame.onload=()=>{
 const win=frame.contentWindow
 const timer=setInterval(()=>{
 if(win.document.getElementById('bootCover'))return
 clearInterval(timer);win.focus();win.enterCity()
 },100)
}
frame.src='index.html?capital'
})()
