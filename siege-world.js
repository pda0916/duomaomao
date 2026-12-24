// Shared terrain and combat rules. Coordinates in metres, north is -Z.
window.Marches=(()=>{
 const names='桃園村 汜水關 虎牢關 洛陽 官渡 長坂坡 赤壁 荊州 五丈原 長安 成都 漢中 襄陽 許昌 建業 北平 下邳 合肥 陳倉 鄴城'.split(' ')
 const generals='張角 華雄 呂布 董卓 袁紹 張遼 曹操 關羽 司馬懿 曹丕 劉備 魏延 徐晃 典韋 孫權 公孫瓚 張飛 甘寧 夏侯淵 張郃'.split(' ')
 // Coordinates are shared by the field, overview, radar and authoritative room.
 const X=920,Z=1140
 const sites=[[624,-632],[260,-234],[-110,-289],[-501,-168],[218,-716],[0,278],[527,695],[-140,734],[-710,-626],[-514,-978],[-708,853],[-738,347],[-365,155],[735,-146],[706,978],[574,-995],[726,309],[365,136],[-132,-940],[-148,-558]]
 const towns=names.map((name,i)=>({name,i,boss:generals[i],lv:1+i*5,x:sites[i][0],z:sites[i][1]}))
 const nearest=(x,z)=>{
  let best=Infinity,result
  for(const t of towns){const d=(x-t.x)**2+(z-t.z)**2;if(d<best){result=t;best=d}}
  return result
 }
 const roads=[]
 for(const route of [[0,1,2,3,12,5,6,7,10,11,8,9,18,15,0],[0,4,19,8,3,2],[15,4,1,13,16,14,6],[19,2,12,11,3],[18,19],[9,19],[1,17,16],[13,17,5,7],[17,6],[11,7]]){
  for(let i=1;i<route.length;i++){
   const a=towns[route[i-1]],b=towns[route[i]]
   if(!roads.some(r=>(r.a===b&&r.b===a)||(r.a===a&&r.b===b)))roads.push({a,b})
  }
 }
 const river=x=>514+54*Math.sin(x*.01)+24*Math.sin(x*.021)
 const smooth=n=>{n=Math.max(0,Math.min(1,n));return n*n*(3-2*n)}
 function elevation(x,z,t=nearest(x,z)){
  const d=Math.sqrt((x-t.x)**2+(z-t.z)**2)
  if(d<68)return 0
  const hill=1+Math.sin(x*.025+z*.016)*Math.cos(z*.022)+.48*Math.sin(x*.051)*Math.sin(z*.059)
  return (2+hill*hill*(3.2+2.8*smooth((-x-250)/260)))*smooth((d-68)/103)*smooth((Math.abs(z-river(x))-24)/85)
 }
 const inside=(x,z)=>Math.abs(x)<X&&Math.abs(z)<Z


 function blocks(t){
  const list=[],add=(x,z,w,d,h,k)=>list.push({x:x+t.x,z:z+t.z,w,d,h,k})
  for(const s of [-1,1]){
   add(s*16,-12,22,3,5,'wall');add(s*26,-23,3,22,5,'wall')
   add(s*6,-12,4,5,8,'tower')
   for(let j=0;j<5;j++)add(s*19,-8+j*2,4,2,5-j,'step')
   for(let j=0;j<3;j++){
    if(j===1&&s===(t.i%2?1:-1)&&t.i%3===1)continue
    add(s*(12+(j%2)*6+t.i%4),4+j*13,9,8,4+(t.i+j+(s+1)/2)%3,'house')
    add(s*(5+j),8+j*10,2,2,1.4,'crate')
   }
   add(s*(14+t.i%4),-28,8,6,4,'house')
   add(s*34,12,5,4,2,'rock')
   add(s*39,-28,6,5,3,'rock')
  }
  if(t.i%3===1)for(let n=0;n<5;n++)add((t.i%2?1:-1)*(13+n*2),17,2,7,n+1,'step')
  if(t.i%3===2)for(const s of [-1,1])add(22*s,36,6,7,7,'tower')
  for(const side of [-1,1]){
   const avenue=side===1?1:t.i%3
   for(let n=0;n<3;n++){
    const ax=side*(30+avenue*4),az=32-n*16
    add(ax,az,8+avenue,8,4+n+avenue,'house')
   }
   add(side*10,36,6,3,2.9,'stall')
   add(side*11,23,6,3,2.9,'stall')
   add(side*44,-25,6,7,9,'tower')
   add(side*43,0,5,20,3,'terrace')
  }
  add(0,-39,21,7,7,'hall')
  return list
 }
 for(const t of towns)t.blocks=blocks(t)
 function floor(x,z,r=.32){
  const t=nearest(x,z)
  let h=elevation(x,z,t)
  if(Math.abs(x-t.x)>55||Math.abs(z-t.z)>55)return h
  for(const b of t.blocks)if(Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r)h=Math.max(h,b.h)
  return h
 }
 const level=xp=>Math.min(100,1+Math.floor(xp/100))
 function army(t){
  return Array.from({length:13},(_,i)=>{
   const boss=i===12,x=t.x+(boss?0:(i%3-1)*2.7),z=t.z+(boss?-26:23-Math.floor(i/3)*12),hp=(boss?110:22)+t.lv*(boss?8:2)
   return {id:t.i*13+i,x,z,y:0,hp,max:hp,boss,cool:0}
  })
 }
 function tick(room,dt){
  for(const p of room.players){
   const t=nearest(p.x,p.z)
   if(!room.armies.has(t.i))room.armies.set(t.i,army(t))
   p.cool=Math.max(0,p.cool-dt);p.bomb=Math.max(0,p.bomb-dt)
   if(p.hp<=0){if((p.dead-=dt)<=0){p.hp=100;p.x=t.x;p.z=t.z+37;p.y=0;p.reset++}continue}
   if((p.fire&&!p.cool)||(p.throw&&!p.bomb)){
    const bomb=p.throw&&!p.bomb
    if(bomb)p.bomb=5;else p.cool=.19
    p.throw=false
    let hit,range=46
    for(const a of room.armies.values())for(const e of a){
     if(e.hp<=0)continue
     const x=e.x-p.x,z=e.z-p.z,y=e.y-p.y+(e.boss?.7:0),d=Math.hypot(x,z)
     if(d>=range||Math.abs(x*Math.cos(p.yaw)+z*Math.sin(p.yaw))>1+d*.08||x*Math.sin(p.yaw)-z*Math.cos(p.yaw)<0||Math.abs(y-d*Math.tan(p.pitch))>2.3+d*.17)continue
     let clear=true
     for(let j=1;j<d;j+=.9)if(floor(p.x+x*j/d,p.z+z*j/d,0)>p.y+1.2+y*j/d){clear=false;break}
     if(clear){hit=e;range=d}
    }
    if(!hit)continue
    for(const e of room.armies.get(Math.floor(hit.id/13))){
     if(e.hp<=0||(bomb?Math.hypot(e.x-hit.x,e.z-hit.z)>6:e!==hit))continue
     e.hp-= (bomb?42:9)+level(p.xp)*(bomb?4:1)
     if(e.hp<=0)for(const f of room.players)if(Math.hypot(f.x-e.x,f.z-e.z)<60){
      f.xp=Math.min(9900,f.xp+(e.boss?200:26))
      if(e.boss)f.wins|=1<<Math.floor(e.id/13)
     }
    }
   }
  }
  for(const [i,a] of room.armies)for(const e of a){
   if(e.hp<=0)continue
   let target,d= e.boss?24:13
   for(const p of room.players){
    const l=Math.hypot(p.x-e.x,p.z-e.z)
    if(p.hp>0&&l<d){d=l;target=p}
   }
   if(!target)continue
   for(const other of a){
    if(e===other||other.hp<=0)continue
    const dx=e.x-other.x,dz=e.z-other.z,len=Math.hypot(dx,dz)
    if(len>0&&len<1.16){
     const push=(1.16-len)*.48/len,u=e.x+dx*push,v=e.z+dz*push
     if(floor(u,v)===e.y){e.x=u;e.z=v}
    }
   }
   e.cool-=dt
   if(d<1.6&&Math.abs(target.y-e.y)<2){
    if(e.cool<=0){target.hp-=Math.ceil((8+towns[i].lv*.9)*(e.boss?2:1)/(1+level(target.xp)*.07));e.cool=1.1;if(target.hp<=0)target.dead=3}
   }else if(d>.1){
    const k=Math.min(1,dt*(e.boss?4:2.5)/d)
    for(const axis of ['x','z']){
     const old=e[axis];e[axis]+=(target[axis]-old)*k
     const h=floor(e.x,e.z)
     if(h>e.y+1)e[axis]=old;else e.y=h
    }
   }
  }
 }
 return {X,Z,inside,roads,elevation,river,towns,nearest,floor,level,tick}
})()
