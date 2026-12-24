// Private campaign profiles use a random browser-held bearer key, never sent to peers.
window.siegeDesk=(()=>{
 const rooms=new Map(),active=new Map(),M=window.Marches
 function leave(c){
  const p=c.hero
  if(!p)return
  c.hero=null;active.delete(p.key)
  p.room.players.delete(p)
  if(!p.room.players.size)rooms.delete(p.room.id)
  persist(p)
 }
 function persist(p){window.campaignDB(p.key,{xp:p.xp,wins:p.wins,name:p.name,art:p.art}).catch(console.error)}
 async function handle(c,m){
  const send=o=>c.relay(JSON.stringify(o))
  if(m.op==='list')return send({rooms:[...rooms.values()].filter(r=>r.open&&r.players.size<4).map(r=>[r.id,[...r.players][0].name,r.players.size])})
  if(m.op==='leave'){c.departed=true;return leave(c)}
  if(c.departed)return
  if(m.op==='start'&&m.world!==364)return send({error:'三國地圖已更新，請重新整理網頁'})
  if(m.op==='start'&&!c.hero&&!c.busy){
   if(!/^[a-f0-9]{32}$/.test(String(m.key))||typeof m.key!=='string'||typeof m.name!=='string'||!m.name.trim()||typeof m.art!=='string'||!/^([0-9ab]){256}$/.test(m.art))return
   c.busy=true
   const saved=await window.campaignDB(m.key)
   c.busy=false
   if(c.closed||c.departed)return
   if(active.has(m.key))leave(active.get(m.key))
   let room=rooms.get(m.joinId)
   if(m.joinId&&(!room?.open||room.players.size>=4))return send({error:'戰場已關閉或已滿'})
   if(!room){
    if(rooms.size>=12)return send({error:'戰場已滿'})
    room={id:Arena.random(),open:!!m.open,players:new Set(),armies:new Map()}
    rooms.set(room.id,room)
   }
   const host=[...room.players][0],t=M.towns[m.town]||M.towns[0]
   if(!Number.isInteger(m.town)||!M.towns[m.town]){if(!host)rooms.delete(room.id);return}
   const p=c.hero={room,c,key:m.key,name:m.name.trim().slice(0,12),art:m.art,xp:saved?.xp||0,wins:saved?.wins||0,
    x:host?.x??t.x,y:host?.y??0,z:host?.z??t.z+37,yaw:0,pitch:0,hp:100,seq:0,cool:0,bomb:0,reset:0,seen:Date.now(),id:Arena.random().slice(0,8)}
   room.players.add(p);active.set(p.key,c);persist(p)
   return
  }
  const p=c.hero
  if(!p||m.op!=='move'||![m.x,m.y,m.z,m.yaw,m.pitch].every(Number.isFinite))return
  p.seen=Date.now()
  if(m.reset!==p.reset||p.hp<=0)return
  if(M.inside(m.x,m.z)&&m.y>=0&&m.y<65&&Math.hypot(p.x-m.x,p.z-m.z)<12){
   Object.assign(p,{x:m.x,y:m.y,z:m.z,yaw:m.yaw,pitch:m.pitch,fire:!!m.fire,throw:p.throw||!!m.bomb})
  }
 }
 const q=n=>Math.round(n*100)/100
 setInterval(()=>{
  for(const room of rooms.values()){
   for(const p of room.players)if(p.c.closed||Date.now()-p.seen>9000)leave(p.c)
   M.tick(room,.1)
   for(const p of room.players){
    if(Date.now()-p.seen>450){p.fire=false;continue}
    if(p.saved!==p.xp){persist(p);p.saved=p.xp}
    const enemies=[]
    for(const a of room.armies.values())for(const e of a)if(e.hp>0&&Math.hypot(e.x-p.x,e.z-p.z)<54)enemies.push([e.id,q(e.x),q(e.y),q(e.z),e.hp,e.max])
    const friends=[...room.players].filter(f=>f!==p).map(f=>[f.id,q(f.x),q(f.y),q(f.z),f.name,q(f.yaw),f.fire])
    p.c.relay(JSON.stringify({seq:++p.seq,x:p.x,y:p.y,z:p.z,reset:p.reset,hp:p.hp,xp:p.xp,wins:p.wins,bomb:q(p.bomb),enemies,friends,cleared:[...room.armies].filter(([,a])=>a[12].hp<=0).map(([i])=>i)}),true)
   }
  }
 },100)
 return {handle,leave}
})()
