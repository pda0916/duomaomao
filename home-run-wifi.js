// The host phone runs the same adventure desk as online rooms. The encrypted
// radar carries only connection offers. Room cards and game data travel over
// local, ordered WebRTC data channels, never via the discovery broker.
(()=>{
  "use strict";
  if(window.RunWifi)return;
  let selected=false,radar=null,session=null;
  const supported=()=>window.isSecureContext&&typeof RTCPeerConnection==="function"&&
    window.Wifi?.discovery&&window.WifiLink?.radar&&window.Arena&&window.createRunDesk;
  const roomsChanged=()=>window.RunCrew?.refreshRooms();
  function hint(){
    if(!supported())return "請用 Safari 或 Chrome 開啟遊戲，並允許區域網路連線。";
    if(navigator.onLine===false)return "搜尋房間需要網路，連線完成後會透過 Wi-Fi 直連。";
    if(!radar?.online)return "正在連接搜尋服務…";
    return "正在搜尋同一個 Wi-Fi 的冒險房間…";
  }
  function directory(){
    const runs=[];
    for(const p of radar?.peers.values()||[])if(p.card)runs.push(p.card);
    return {at:Date.now(),runs};
  }
  function select(on){
    selected=!!on;
    sync();
  }
  function refresh(){
    sync();
    radar?.bus.refresh();
  }
  function sync(){
    const host=!!session?.desk;
    // A guest stops discovery as soon as it commits to a direct channel.
    const enabled=host?session.desk.listing().length:session?!!session.join:selected;
    if(!enabled||document.hidden||navigator.onLine===false||!supported())return stop();
    if(radar?.host===host)return;
    stop();
    const state=radar={host,online:false,peers:new Map()};
    state.bus=WifiLink.radar(host,{
      adventure:true,
      onPeer:id=>offer(state,id),
      onData:(id,text)=>receive(state,id,text),
      onStatus:online=>{if(state===radar){state.online=online;roomsChanged()}}
    });
    state.timer=setInterval(()=>{
      for(const p of state.peers.values()){
        if(host)advertise(p);
        else if(p.card&&Date.now()-p.seen>14000)closePeer(p);
      }
    },4000);
  }
  function stop(){
    if(!radar)return;
    const old=radar;
    radar=null;
    old.bus.close();
    clearInterval(old.timer);
    for(const p of old.peers.values())closePeer(p);
  }
  function closePeer(p){
    if(p.closed)return;
    p.closed=true;
    clearTimeout(p.timeout);clearTimeout(p.disconnect);
    if(p.state.peers.get(p.peer)===p)p.state.peers.delete(p.peer);
    p.dc?.close();p.pc.close();
    const s=p.session;
    if(s&&s===session){
      if(s.desk){s.guests.delete(p);s.desk.leave(p)}
      else s.close("與房主的 Wi-Fi 連線已中斷，請重新加入。");
    }else if(p.card&&p.state===radar)roomsChanged();
  }
  function send(p,text,motion=false){
    if(p.closed||p.dc?.readyState!=="open")return;
    if(motion&&p.dc.bufferedAmount>16384)return;
    if(p.dc.bufferedAmount>262144){closePeer(p);return}
    try{p.dc.send(text)}catch{closePeer(p)}
  }
  function advertise(p){
    const room=session?.desk?.listing()[0];
    if(room)send(p,JSON.stringify({type:"preview",room}));
  }
  function card(p,r){
    if(!r||typeof r.code!=="string"||!/^[1-9]\d{3}$/.test(r.code)||
      typeof r.invite!=="string"||!/^[0-9a-f]{16}$/.test(r.invite)||
      typeof r.hostName!=="string"||r.hostName.length>12||
      !Number.isInteger(r.level)||r.level<1||r.level>19||
      !Number.isInteger(r.players)||r.players<1||r.players>4)return closePeer(p);
    clearTimeout(p.timeout);
    p.seen=Date.now();
    p.card={code:r.code,invite:r.invite,hostName:r.hostName,level:r.level,players:r.players,rules:r.rules};
    if(session?.join)tryJoin(session);
    else roomsChanged();
  }
  function activate(p,s){
    // Detach the selected channel before stopping the other discovery links.
    p.state.peers.delete(p.peer);
    p.session=s;
    if(s.desk)s.guests.add(p);
    else{s.peer=p;s.join=null;stop()}
  }
  function tryJoin(s){
    if(!s.join||!radar||radar.host)return;
    const req=s.join;
    const matches=[...radar.peers.values()].filter(p=>p.card?.code===req.code&&
      (!req.invite||p.card.invite===req.invite));
    if(!matches.length)return;
    if(matches.length>1)return s.close("有同號的房間，請點選房主的卡片加入。");
    const p=matches[0];
    if(p.card.rules!==req.rules)return s.close("合作房間版本不同，請與房主一起更新網頁。");
    activate(p,s);
    send(p,JSON.stringify({...req,invite:p.card.invite}));
  }
  function incoming(p,text){
    if(p.closed)return;
    if(typeof text!=="string"||text.length>8192)return closePeer(p);
    let msg;
    try{msg=JSON.parse(text)}catch{return closePeer(p)}
    if(!msg||typeof msg!=="object")return closePeer(p);
    if(!p.session){
      if(p.state!==radar)return closePeer(p);
      if(!p.state.host)return msg.type==="preview"?card(p,msg.room):closePeer(p);
      const room=session?.desk?.listing()[0];
      if(!room||msg.op!=="join"||msg.code!==room.code||msg.invite!==room.invite)return closePeer(p);
      activate(p,session);
    }
    if(p.session!==session)return closePeer(p);
    if(session.desk){
      if(typeof msg.op!=="string"||msg.op==="create")return closePeer(p);
      session.desk.handle(p,msg);
    }else if(msg.type!=="preview"){
      if(msg.type==="room")clearTimeout(session.wait);
      session.packet(msg);
    }
  }
  function wire(p,dc){
    if(p.closed||p.dc||dc.label!=="run1"){dc.close();return}
    p.dc=dc;
    dc.onclose=dc.onerror=()=>closePeer(p);
    dc.onmessage=e=>incoming(p,e.data);
    dc.onopen=()=>{
      if(p.closed||!p.state.host)return;
      clearTimeout(p.timeout);
      advertise(p);
    };
    if(dc.readyState==="open")dc.onopen();
  }
  function peer(state,remote,id){
    const pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle"});
    const p={state,peer:remote,pc,id,send:(text,motion)=>send(p,text,motion)};
    p.timeout=setTimeout(()=>closePeer(p),14000);
    state.peers.set(remote,p);
    pc.onconnectionstatechange=()=>{
      clearTimeout(p.disconnect);
      if(pc.connectionState==="disconnected")p.disconnect=setTimeout(()=>closePeer(p),9000);
      if(pc.connectionState==="failed"||pc.connectionState==="closed")closePeer(p);
    };
    if(state.host)wire(p,pc.createDataChannel("run1"));
    else pc.ondatachannel=e=>wire(p,e.channel);
    return p;
  }
  async function negotiate(p){
    const pc=p.pc;
    await Wifi.discovery.gather(pc,await (p.state.host?pc.createOffer():pc.createAnswer()));
    if(p.closed||p.state!==radar)return;
    p.text=Wifi.discovery.describe(p);
    radar.bus.send(p.peer,p.text);
  }
  async function offer(state,remote){
    if(state!==radar)return;
    let p=state.peers.get(remote);
    if(p){
      if(p.text&&!p.accepting)state.bus.send(remote,p.text);
      return;
    }
    if(state.peers.size>=10)return;
    try{
      p=peer(state,remote,Arena.random().slice(0,20));
      await negotiate(p);
    }catch{if(p)closePeer(p)}
  }
  async function receive(state,remote,text){
    if(state!==radar)return;
    let p=state.peers.get(remote);
    if(state.host&&(!p||p.accepting))return;
    let desc;
    try{
      desc=Wifi.discovery.decode(text,state.host?"answer":"offer",state.host?{id:p.id,code:"0000"}:null,true);
      if(desc.code!=="0000")return;
    }catch{return}
    if(!state.host&&p){
      if(p.id===desc.id){
        if(p.text&&!p.card)state.bus.send(remote,p.text);
        return;
      }
      if(p.card)return;
      closePeer(p);
    }
    if(!state.host&&state.peers.size>=10)return;
    try{
      if(!state.host)p=peer(state,remote,desc.id);
      p.accepting=true;
      await p.pc.setRemoteDescription(desc.description);
      if(!p.closed&&!state.host)await negotiate(p);
    }catch{if(p)closePeer(p)}
  }
  function host(s,req){
    stop();
    s.guests=new Set();
    s.desk=createRunDesk({
      limit:1,busy:()=>false,offer:()=>{},
      drop:p=>p===s.local?s.close():closePeer(p),
      // The desk can notify just before changing lobby to loading.
      change:()=>queueMicrotask(()=>{
        if(session!==s)return;
        sync();
        if(radar?.host)for(const p of radar.peers.values())advertise(p);
      })
    });
    // Queue local replies just like network packets. In particular, starting
    // a run cannot replace the lobby while its button handler is still busy.
    s.local={send:text=>queueMicrotask(()=>{
      if(session===s)s.packet(JSON.parse(text));
    })};
    s.tick=setInterval(()=>s.desk.tick(Date.now()),500);
    s.desk.handle(s.local,{...req,listed:true});
  }
  function connect(packet,disconnected){
    session?.close();
    const s=session={packet,close(reason){
      if(session!==s)return;
      session=null;
      clearInterval(s.tick);clearTimeout(s.wait);
      for(const p of s.guests||[])closePeer(p);
      if(s.peer)closePeer(s.peer);
      stop();
      if(reason)disconnected(reason);
      sync();
    }};
    return {
      close:s.close,direct:()=>session===s,
      send(req,motion=false){
        if(session!==s)return false;
        if(req.op==="leave"){s.close();return true}
        if(s.desk)s.desk.handle(s.local,req);
        else if(s.peer)send(s.peer,JSON.stringify(req),motion);
        else if(!supported()||navigator.onLine===false)queueMicrotask(()=>s.close(hint()));
        else if(req.op==="create")host(s,req);
        else if(req.op==="join"){
          s.join=req;
          s.wait=setTimeout(()=>s.close("找不到房間，請確認已連上同一個 Wi-Fi，且房主仍在等待室。"),18000);
          sync();tryJoin(s);
        }
        return true;
      }
    };
  }
  window.addEventListener("online",sync);
  window.addEventListener("offline",sync);
  document.addEventListener("visibilitychange",sync);
  window.addEventListener("pagehide",()=>{selected=false;if(session)session.close();else stop()});
  window.RunWifi={select,directory,connect,refresh,hint};
})();
