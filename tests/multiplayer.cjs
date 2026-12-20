// 8 人連線回歸測試。先安裝 playwright-core 與 Edge，執行 node tests/multiplayer.cjs。
// 使用 8 個獨立的遊戲頁面和遊戲實際封包，模擬傳輸時間，不連公開房間。
// 關閉 WebGL 繪製，以固定時間步進測網路和對戰同步。結果不代表實機 FPS。
const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("playwright-core")
async function launch(install,run){
 const raw=fs.readFileSync(require("node:path").join(__dirname,"..","index.html"),'utf8')
 assert(raw.includes('mpFastBind'))
 const html=raw.replaceAll('new THREE.WebGLRenderer(', 'new window.NoGpu(')
   .replace('function updateCamera(dt){',()=>';('+install.toString()+')();\nfunction updateCamera(dt){')
 const b=await chromium.launch({channel:process.env.CHANNEL||"msedge",args:["--disable-renderer-backgrounding","--disable-background-networking","--disable-background-timer-throttling","--disable-features=CalculateNativeWinOcclusion"]})
 try{
   const p=await b.newPage(),errors=[]
   p.on('pageerror',e=>{errors.push(e.message);if(errors.length<=5)console.error(e.stack)})
   await p.route('**/*',r=>r.request().url()==="https://localhost/"?r.fulfill({contentType:"text/html",body:Array.from({length:8},(_,i)=>'<iframe width="390" height="800" src="/'+i+'"></iframe>').join("")}):r.request().isNavigationRequest()?r.fulfill({contentType:"text/html",body:html}):r.abort())
   await p.addInitScript(()=>{
     window.NoGpu=class{constructor(){this.domElement=document.createElement("canvas");this.shadowMap={}} setPixelRatio(){} setSize(){} render(){}}
     window.WebSocket=class{constructor(){this.readyState=3}close(){}}
     const raf=window.requestAnimationFrame.bind(window)
     window.requestAnimationFrame=f=>f.name==='animate'?0:raf(f)
   })
   await p.goto('https://localhost/',{timeout:150000})
   assert.deepEqual(errors,[])
   await run(p,errors)
   assert.deepEqual(errors,[])
 }finally{await b.close()}
}
function install(){
 let idx,ids,now=0,rand=317
 const setup=(i,names,map,send)=>{
   idx=i;ids=names;rand+=i;window.RTCPeerConnection=undefined
   Date.now=()=>1797600000000+Math.round(now)
   Object.defineProperty(performance,"now",{value:()=>now,configurable:true})
   Math.random=()=>((rand=Math.imul(1664525,rand)+1013904223>>>0)/4294967296)
   Object.assign(mp,{myId:ids[i],hostId:ids[0],isHost:i===0,phase:"lobby",transport:"relay",hostReady:true,hostSeenAt:Date.now(),roomCode:"2468",welcomed:true})
   mp.players=ids.map((id,slot)=>({id,slot,wire:2,name:"玩家"+slot,host:!slot,bot:false,role:slot>=4?"seeker":"hider"}))
   mpSetSeekerIds(ids.slice(4))
   if(!i)for(const id of ids.slice(1)){mp.conns[id]={open:true,peer:id,send:m=>mpDirect(id,m),close(){}};mp.lastSeen[id]=Date.now()}
   const topics=(i?["all","to/"+mp.myId,"presence"]:["all","host","presence"]).map(k=>mpTopic(mp.roomCode,k))
   mpRelayConnect(topics,i?mpGuestRelayMsg:mpHostRelayMsg,()=>{},()=>{throw Error("mqtt")})
   const ws=mp.relay.ws
   ws.readyState=1;ws.bufferedAmount=0;ws.send=bytes=>send(i,new Uint8Array(bytes))
   ws.onmessage({data:new Uint8Array([32,2,0,0]).buffer})
   mpShowRoomBox();renderMpPlayers()
   if(!i)selectMap(map)
   return topics
 }
 let home
 function findLanes(){
   const lanes=[]
   for(let step=0;step<2*Math.max(ROOM.x,ROOM.z);step+=.25){
     for(let x=-step;x<=step;x+=.5)for(let z=-step;z<=step;z+=.5){
       if(Math.abs(x)+.65>ROOM.x||Math.abs(z)+2.1>ROOM.z)continue
       if(lanes.some(q=>Math.abs(q.x-x)<1||Math.abs(q.z-z)<3.7&&Math.abs(q.x-x)<1.4))continue
       if(MESH_COLLIDERS.some(c=>c.minY<.46&&c.maxY>.03&&x>c.minX-.45&&x<c.maxX+.45&&z>c.minZ-1.92&&z<c.maxZ+1.92))continue
       if(duel.drops.some(d=>Math.abs(d.x-x)<.8&&Math.abs(d.z-z)<2.25))continue
       if(!duelClear({x,y:0,z:z+1.8},{x,y:0,z:z-1.8}))continue
       lanes.push({x,z});if(lanes.length===4)return lanes
     }
   }
   throw Error("No clear lanes "+JSON.stringify(lanes))
 }
 function position(lanes){
   const q=lanes[idx&3]
   home={x:q.x,z:q.z+(idx<4?1:-1)*1.25}
   playerPos.set(home.x,0,home.z)
   player.group.position.copy(playerPos)
   sendPlayerMotion()
 }
 function input(sec){
   if(!home)home=playerPos.clone()
   if(!duelReady()||G.mpFound)return
   const j=idx&3,side=idx<4?1:-1
   playerPos.x=home.x+.16*Math.sin((2+j*.21)*sec+idx*.61)
   playerPos.z=home.z+side*.48*Math.sin(1.47*sec+idx*.62)
   playerPos.y=0
   G.moving=true;G.grounded=true
   player.group.position.copy(playerPos)
   const enemy=ids.slice(idx<4?4:0,idx<4?8:4)
   const id=enemy[j], target=duel.hp[id]?id:enemy.find(x=>duel.hp[x])
   const v=target&&duelAimPos(target)
   if(v){
     playerFace=Math.atan2(v.x-playerPos.x,v.z-playerPos.z)
     camera.position.copy(playerPos);camera.position.y+=.19
     camera.lookAt(v.x,v.y+.19,v.z);camera.updateMatrixWorld()
     duelPress()
   }
 }
 function advance(dt){
   mpUpdateRemotes(dt)
   duelTick(dt);duelHud()
   updateParticles(dt)
 }

 const marks=[],states=[],oldSample=mpMotionSample,oldReceive=duelReceive
 mpMotionSample=function(r,m){
   const ok=oldSample(r,m)
   if(ok&&m.tick&&m.run&&duel&&!r.found)marks.push([now,ids.findIndex(id=>mp.remotes[id]===r),Date.now()-m.tick])
   return ok
 }
 duelReceive=function(m){
   if(duel&&m.rev>duel.rev)states.push([now,m.rev])
   return oldReceive(m)
 }
 function frame(t,dt){
   if(!duel||G.phase!=="seekPhase")return
   if(t>=3000)input((t-3000)/1000)
   advance(dt)
 }
 function read(){
   return {used:ids.map(id=>duel.throws[id]||0),phase:G.phase,overtime:!!duel.overtime,rev:duel.rev,hp:ids.map(id=>duel.hp[id]),kills:[...duel.kills],result:$("endTitle").textContent}
 }
 function attach(j,route){
   const id=ids[j],c={id,pong:-Infinity}
   mpFastLinks.set(id,c)
   const dc={label:"motion",readyState:"connecting",bufferedAmount:0,
     send(data){route(idx,j,data,dc)},close(){this.readyState="closed"}}
   mpFastBind(c,dc)
   dc.readyState="open"
 }
 function ping(){for(const c of mpFastLinks.values())mpFastPing(c)}
 function direct(i,data){
   const dc=mpFastLinks.get(ids[i])?.dc
   if(dc?.onmessage)dc.onmessage({data:typeof data==="string"?data:new Uint8Array(data).buffer})
 }
 window.eight={
   setup,attach,ping,direct,frame,read,findLanes,position,
   ended:()=>G.phase==="end",
   toss:()=>tossGrenade(),
   presence:()=>mpRelayHostPresence(true),
   held:()=>mpUseRelay(),
   ready:()=>[...mpFastLinks.keys()].filter(k=>mpFastReady(k)).length,
   launch:()=>{duelChoice(true);mpHostStart()},
   clock:(t,buf)=>{now=t;mp.relay.ws.bufferedAmount=buf},
   receive:packet=>mp.relay.ws.onmessage({data:packet.buffer}),
   stats:()=>({marks,states,seq:duel.seq,human:mp.players.length===8&&mp.players.every(p=>!p.bot)})
 }
}

// 同一個上傳佇列供每位玩家的 WebRTC 和中繼連線共用。
// 直連單程 30 ± 5 ms，中繼單程 70 ± 20 ms，保留各通道的傳送順序。
function run({duration=12,fullMatch=false,cap=0,start=2500,stop=Infinity,badPeer=-1,blind=false,bombs=false,map="yangmei"}){
 const ids=Array.from({length:8},(_,i)=>"u1234567890"+(10+i))
 const clients=Array.from(document.querySelectorAll("iframe"),f=>f.contentWindow.eight)
 const topics=[],decoder=new TextDecoder(),pending=[],queue=[],last=new Map()
 const busy=clients.map(()=>0),buffer=clients.map(()=>0),direct=[],held=[]
 let now=0,seed=521
 const regulationEnd=3000+(fullMatch?180:duration)*1000
 let end=regulationEnd,tied=null
 const jitter=ms=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1)*ms
 function upload(i,len,dc){
   // 限速單位是每毫秒的 byte，10 代表每秒 10 KB 的遊戲資料。
   const delay=!i&&cap&&now>=start&&now<stop?len/cap:0
   const t=busy[i]=Math.max(now,busy[i])+delay
   if(dc&&blind)return t
   if(dc)dc.bufferedAmount+=len
   else buffer[i]+=len
   pending.push({t,i,dc,len})
   return t
 }
 function enqueue(key,t,j,bytes,origin){
   t=Math.max(last.get(key)||0,t)
   last.set(key,t)
   queue.push({t,j,bytes,origin})
 }
 function rtc(i,j,bytes,dc){
   const t=upload(i,bytes.length,dc)
   enqueue("rtc"+i+j,t+((i===badPeer||j===badPeer)?150:30)+jitter(5),j,bytes,i)
 }
 function publish(i,bytes){
   if(bytes[0]>>4!==3)return
   let h=1
   while(bytes[h++]&128){}
   const n=bytes[h]*256+bytes[h+1]
   const topic=decoder.decode(bytes.subarray(h+2,h+2+n))
   const t=upload(i,bytes.length)
   topics.forEach((list,j)=>{
     if(list.includes(topic))enqueue("mqtt"+i+j,t+70+jitter(20),j,bytes)
   })
 }
 clients.forEach((c,i)=>topics.push(c.setup(i,ids,map,publish)))
 const host=clients[0]
 host.launch()
 for(let step=0;now<end||queue.length&&now<end+10000;step++){
   now=step*1000/60
   for(let k=pending.length-1;k>=0;k--){
     const row=pending[k]
     if(row.t>now)continue
     if(row.dc)row.dc.bufferedAmount-=row.len
     else buffer[row.i]-=row.len
     pending.splice(k,1)
   }
   clients.forEach((c,i)=>c.clock(now,buffer[i]))
   if(step===60){
     for(let i=1;i<8;i++){
       clients[i].attach(0,rtc)
       host.attach(i,rtc)
     }
   }
   if(step>=60&&step%45===15&&now<end)clients.forEach(c=>c.ping())
   if(now>=2000&&now<end&&step%120===0)host.presence()
   if(now>=3000&&now<end&&step%30===0){
     direct.push(host.ready())
     held.push(clients.filter(c=>c.held()).length)
   }
   queue.sort((a,b)=>a.t-b.t)
   while(queue.length&&queue[0].t<=now){
     const {j,bytes,origin}=queue.shift()
     if(origin!=null)clients[j].direct(origin,bytes)
     else clients[j].receive(bytes)
   }
   if(step===150){
     const lanes=host.findLanes()
     clients.forEach(c=>c.position(lanes))
   }
   if(bombs&&step===240)clients.forEach(c=>c.toss())
   if(now<end||fullMatch&&now===end){
     if(fullMatch&&now===regulationEnd){
       const [a,b]=host.read().kills
       tied=a===b
       if(tied)end+=60000
     }
     host.frame(now,1/60)
     // 結算後只送達在途封包，不再開火、送心跳或採樣已關閉的直連。
     if(fullMatch&&host.ended()){end=now;continue}
     for(let i=1;i<clients.length;i++)clients[i].frame(now,1/60)
   }
 }
 const all=clients.map(c=>c.stats())
 const hit=new Map(all[0].states.map(([t,r])=>[r,t]))
 function p95(data){
   if(data.length<20)throw Error("有效樣本不足")
   return Math.round(data.sort((a,b)=>a-b)[Math.floor(.95*(data.length-1))])
 }
 // 每位加入者分開算，取最慢一人的第 95 百分位。
 const guests=all.slice(1)
 const moves=guests.map(s=>p95(s.marks.filter(([t,i])=>!i&&t>=3500&&t<end).map(m=>m[2])))
 const states=guests.map(s=>p95(s.states.map(([t,r])=>t-hit.get(r)).filter(Number.isFinite)))
 return {held,direct,tied,playedMs:end-3000,motion:Math.max(...moves),hp:Math.max(...states),pending:queue.length,
   played:all.every(s=>s.human&&s.seq>0),final:clients.map(c=>c.read())}
}

async function main(){
 const cases=[
   {name:"無限城 8 人同時投擲",map:"infinity",bombs:true},
   {name:"無限城限速再恢復",map:"infinity",cap:10,start:5250,stop:10000,duration:30},
   {name:"8 人同時投擲",bombs:true},
   {name:"8 人同時投擲並限速",cap:10,bombs:true},
   {name:"正常網路完整對戰",fullMatch:true},
   {name:"單一玩家延遲偏高",badPeer:7},
   {name:"房主上傳 10 KB/s",cap:10},
   {name:"看不到直連佇列",cap:10,blind:true},
   {name:"對戰中限速再恢復",cap:10,start:5250,stop:10000,duration:30}
 ]
 for(const options of cases){
   await launch(install,async page=>{
     const v=await page.evaluate(run,options)
     console.log(options.name,"位置 P95",v.motion,"ms，血量 P95",v.hp,"ms")
     assert(v.played,"8 個非電腦角色都要有開火")
     if(options.bombs)assert(v.final[0].used.every(n=>n===1),"8 人都應投擲成功")
     assert.equal(v.pending,0)
     for(const state of v.final)assert.deepEqual(state,v.final[0],"血量、比分和結算必須同步")
     assert(v.motion<=250&&v.hp<=250,"模擬同步延遲超標")
     if(!options.cap){
       assert(v.held.every(n=>!n),"不能誤切整房")
       assert(v.direct.every(n=>n===(options.badPeer?6:7)))
       if(options.fullMatch){
         const state=v.final[0]
         assert.equal(state.phase,"end")
         assert.equal(state.overtime,v.tied,"正規賽結束時平手才延長一次")
         if(!v.tied)assert.equal(v.playedMs,180000)
         else{
           assert(v.playedMs>=180000&&v.playedMs<=240000)
           if(v.playedMs<240000)
             assert(state.hp.slice(0,4).every(n=>n===0)||state.hp.slice(4).every(n=>n===0),"延長賽僅在一隊全滅時提前結束")
         }
       }
     }else{
       assert(v.held.includes(8),"所有人都應收到中繼通知")
       if(options.stop){
         assert.equal(v.direct[0],7)
         assert.equal(v.direct.at(-1),7,"網路恢復應回到直連")
         assert.equal(v.held.at(-1),0)
       }else assert.equal(v.held.at(-1),8)
     }
   })
 }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
