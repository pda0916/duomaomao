// 掃描和分享使用同一份 Wi-Fi 邀請。外網只交換配對資料，遊戲全程在本地區網直連。
(() => {
  "use strict";
  const el=id=>document.getElementById(id);
  const panel=el("nearbyPanel"),modal=el("wifiPair"),room=el("mpRoomBox");
  const note=text=>{el("nearbyNote").textContent=text};
  const isGame=()=>mp.transport==="wifi";
  const supported=()=>window.isSecureContext&&typeof RTCPeerConnection==="function"&&window.WifiGame;
  const links=new Set(),inviteMinutes=10,scanTimeoutMs=120000;
  let selected=false,current="",pair=null,source=null,scanning=null,qrLoad=null;
  const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),x=>x.toString(16).padStart(2,"0")).join("");

  // Never send an Internet candidate or accept arbitrary SDP embedded in a QR.
  // A browser may replace its private address with a per-session mDNS name.
  function localAddress(host){
    if(typeof host!=="string"||host.length>100)return false;
    if(/^[a-z0-9-]{6,64}\.local$/i.test(host))return true;
    if(/^(?:f[cd][\da-f]{2}|fe[89ab][\da-f]):[\da-f:]+$/i.test(host))return true;
    if(!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host))return false;
    const ip=host.split(".").map(Number),[a,b]=ip;
    return ip.join(".")===host&&ip.every(n=>n<=255)&&
      (a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254);
  }
  function describe(pc,id,code){
    const {type,sdp}=pc.localDescription;
    const get=name=>sdp.match(new RegExp("^a="+name+":(.+)$","im"))?.[1].trim();
    const ice=[];
    for(const line of sdp.split(/\r?\n/)){
      if(!line.startsWith("a=candidate:"))continue;
      const [,component,protocol,priority,address,port,,kind]=line.split(" ");
      if(component==="1"&&kind==="host"&&protocol.toLowerCase()==="udp"&&localAddress(address)){
        ice.push([address,+port,+priority]);
      }
    }
    if(!ice.length)throw Error("瀏覽器沒有提供區網位址。請確認 Wi-Fi、區域網路權限，並改用 Safari 或 Chrome 試試。");
    const fp=get("fingerprint")?.replace(/^sha-256 /i,"").replaceAll(":","");
    const data=["WIFI1",type,id,code,get("ice-ufrag"),get("ice-pwd"),fp,get("setup"),get("mid"),+get("sctp-port"),ice.slice(0,6)];
    decode(JSON.stringify(data),type);
    return JSON.stringify(data);
  }
  function decode(text,type,expected,discovery=false){
    const invalid=()=>{throw Error(type==="offer"?"請掃房主畫面上的 Wi-Fi 邀請碼。":"回傳碼不符合本次邀請，請讓朋友重掃邀請碼。")};
    if(!text||text.length>1800)invalid();
    let data;try{data=JSON.parse(text)}catch{invalid()}
    if(!Array.isArray(data))invalid();
    const [version,role,id,code,user,pwd,fp,setup,mid,sctp,ice]=data;
    if(version!=="WIFI1"||role!==type||![id,code,user,pwd,fp,setup,mid].every(s=>typeof s==="string")||
       !/^[a-f0-9]{20}$/.test(id)||!/^\d{4}$/.test(code)||expected&&(expected.id!==id||(expected.code&&expected.code!==code))||
       !/^[a-zA-Z0-9+/]{4,128}$/.test(user)||!/^[a-zA-Z0-9+/]{22,128}$/.test(pwd)||!/^([a-f0-9]{2}){32}$/i.test(fp)||
       !(type==="offer"?setup==="actpass":["active","passive"].includes(setup))||!/^[a-zA-Z0-9_-]{1,32}$/.test(mid)||
       !Number.isInteger(sctp)||sctp<1||sctp>65535||!Array.isArray(ice)||!discovery&&!ice.length||ice.length>6)invalid();
    const lines=["v=0","o=- 123456789 2 IN IP4 127.0.0.1","s=-","t=0 0","a=group:BUNDLE "+mid,
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel","c=IN IP4 0.0.0.0","a=mid:"+mid,
      "a=ice-ufrag:"+user,"a=ice-pwd:"+pwd,"a=ice-options:trickle",
      "a=fingerprint:sha-256 "+fp.match(/../g).join(":"),"a=setup:"+setup,"a=sctp-port:"+sctp,"a=max-message-size:65536"];
    for(const row of ice){
      if(!Array.isArray(row))invalid();
      const [addr,port,priority]=row;
      if(discovery&&(typeof addr!=="string"||!localAlias.test(addr)))invalid();
      if(!localAddress(addr)||!Number.isInteger(port)||port<1024||port>65535||
         !Number.isInteger(priority)||priority<=0||priority>2147483647)invalid();
      lines.push("a=candidate:"+lines.length+" 1 udp "+priority+" "+addr+" "+port+" typ host");
    }
    lines.push("a=end-of-candidates","");
    return {code,id,description:{type,sdp:lines.join("\r\n")}};
  }
  async function gatherLocal(pc,description){
    await pc.setLocalDescription(description);
    if(pc.iceGatheringState!=="complete")await new Promise(done=>{
      const finish=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;done()};
      const timer=setTimeout(finish,3500);
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==="complete")finish()};
    });
  }
  // Only the two peers and their current host see these LAN descriptions.
  // Standby channels never open the invitation UI or a broker connection.
  function standby(offer,send,connected,failed){
    const pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle"});
    const ctx={pc,backup:true,id:token(),code:mp.roomCode};
    const timer=setTimeout(close,10000);
    function close(){
      if(ctx.done)return;
      ctx.done=true;clearTimeout(timer);pc.close();failed();
    }
    ctx.connect=channel=>{
      ctx.done=true;clearTimeout(timer);connected(channel);
    };
    async function negotiate(){
      if(offer){
        const remote=decode(offer,"offer");
        if(remote.code!==ctx.code)throw Error("Wrong room");
        ctx.id=remote.id;
        pc.ondatachannel=e=>wire(ctx,e.channel);
        await pc.setRemoteDescription(remote.description);
        await gatherLocal(pc,await pc.createAnswer());
      }else{
        wire(ctx,pc.createDataChannel("wifi1"));
        await gatherLocal(pc,await pc.createOffer());
      }
      if(!ctx.done)send(describe(pc,ctx.id,ctx.code));
    }
    Promise.resolve().then(negotiate).catch(close);
    return {close,async answer(text){
      if(ctx.done||offer)return;
      try{await pc.setRemoteDescription(decode(text,"answer",ctx).description)}catch{close()}
    }};
  }
  async function gather(ctx,description){
    const pc=ctx.pc;
    await gatherLocal(pc,description);
    if(!pending(ctx))return;
    if(ctx.radar){
      ctx.text=discoveryDescription(ctx);
      ctx.radar.bus.send(ctx.peer,ctx.text);
      return;
    }
    const text=describe(pc,ctx.id,ctx.code);
    if(!ctx.host&&ctx.signal){
      step("正在加入房間","正在和房主建立 Wi-Fi 直連…");
      ctx.signal.send(text);
      awaitConnection(ctx);
    }else await display(ctx,text);
  }

  // Keep a reliable ordered stream for game events. Chunk large paintings and
  // portraits and drop stale movement updates when the sender is backed up.
  function wire(ctx,dc){
    if(!pending(ctx)||dc.label!=="wifi1"){dc.close();return}
    let open=false,closed=false,parts=[],size=0,queued=[],bytes=0,disconnectTimer;
    const pc=ctx.pc,limit=4*1024*1024;
    const channel={
      send(obj){
        if(closed||dc.readyState!=="open")return;
        if((obj.type==="state"||obj.type==="battleMoves")&&(bytes||dc.bufferedAmount>16384))return;
        const str=JSON.stringify(obj);
        if(str.length>limit||bytes+str.length>2*limit){close();return}
        for(let n=0;n<str.length;){
          let end=Math.min(n+4000,str.length);
          if(end<str.length&&/[\uD800-\uDBFF]/.test(str[end-1]))end--;
          const chunk=(end<str.length?"+":"=")+str.slice(n,end);
          n=end;
          queued.push(chunk);bytes+=chunk.length;
        }
        drain();
      },close
    };
    if(ctx.radar){ctx.dc=dc;ctx.link=channel}
    function drain(){
      while(queued.length&&!closed&&dc.readyState==="open"&&dc.bufferedAmount<128*1024){
        const chunk=queued.shift();bytes-=chunk.length;
        try{dc.send(chunk)}catch{close()}
      }
    }
    function close(){
      if(closed)return;
      closed=true;clearTimeout(disconnectTimer);links.delete(channel);
      queued=[];parts=[];
      dc.onclose=dc.onmessage=dc.onopen=pc.onconnectionstatechange=null;
      dc.close();pc.close();
      if(currentPeer(ctx)){
        if(joining===ctx)note("連線已中斷，請重新搜尋。");
        forget(ctx);
      }
      if(open)channel.onclose?.();
      if(pair===ctx)problem(ctx,Error("配對中斷。請確認兩支手機在同一個可互通的 Wi-Fi，再試一次。"));
      schedule();
    }
    function activate(){
      if(closed||open||!pending(ctx))return;
      if(ctx.host&&(!mp.isHost||!isGame()||mp.roomCode!==ctx.code||mp.phase!=="lobby")){close();return}
      if(ctx.radar){
        if(ctx.host?!hosting():joining!==ctx){close();return}
        forget(ctx);
        if(!ctx.host)stopRadar();
      }else{
        clearTimeout(ctx.timer);ctx.signal?.close();pair=null;dismiss();
      }
      open=true;links.add(channel);
      try{
        if(!ctx.host)WifiGame.join(ctx.code);
        const guest="wifi"+ctx.id;
        if(!WifiGame.attach(ctx.host?guest:"wifiHost",channel,ctx.host,ctx.host?mp.myId:guest))throw Error("無法加入房間");
        if(ctx.host)dc.send("ready");
        note(ctx.host?"配對完成，往下選地圖、調整隊伍或開始遊戲。":"已直連房主，正在加入房間。");
      }catch(e){close();note("加入失敗，請重新配對。");console.warn(e)}
      schedule();
    }
    dc.bufferedAmountLowThreshold=32768;dc.onbufferedamountlow=drain;
    dc.onopen=()=>{
      if(ctx.backup){
        if(open)return;
        if(!pending(ctx))return close();
        open=true;links.add(channel);ctx.connect(channel);
        return;
      }
      if(!ctx.host)return;
      if(ctx.radar){
        clearTimeout(ctx.timer);
        advertise(ctx,true);
      }else activate();
    };
    dc.onclose=dc.onerror=close;
    dc.onmessage=e=>{
      if(!open&&ctx.radar){
        if(!currentPeer(ctx)){close();return}
        if(!joining||ctx!==joining)clearTimeout(ctx.timer);
        if(ctx.host){
          if(e.data==="join")activate();else close();
        }else if(e.data==="ready"&&joining===ctx)activate();
        else preview(ctx,e.data);
        return;
      }
      if(!open&&!ctx.host&&e.data==="ready"){activate();return}
      const msg=e.data;
      if(!open||typeof msg!=="string"||msg.length<2||msg.length>4001||!["+","="].includes(msg[0])){close();return}
      size+=msg.length-1;
      if(size>limit){close();return}
      parts.push(msg.slice(1));
      if(msg[0]==="+")return;
      try{
        const obj=JSON.parse(parts.join(""));parts=[];size=0;
        if(obj&&typeof obj.type==="string")channel.onmessage?.(obj);
      }catch{close()}
    };
    pc.onconnectionstatechange=()=>{
      clearTimeout(disconnectTimer);
      if(pc.connectionState==="disconnected")disconnectTimer=setTimeout(close,9000);
      if(pc.connectionState==="failed"||pc.connectionState==="closed")close();
    };
    if(dc.readyState==="open")dc.onopen();
  }

  function loadQR(){
    if(window.WifiQR&&window.WifiQRCodec)return Promise.resolve();
    if(!qrLoad)qrLoad=Promise.all(["vendor/qr.min.js","wifi-qr.js"].map(file=>new Promise((ok,fail)=>{
      const script=document.createElement("script");script.src=window.GameAssets?.scriptURL?.(file)||file+"?v=1219-430";
      script.onload=ok;script.onerror=()=>fail(Error("無法載入掃碼工具，請先連上網路儲存離線遊戲。"));
      document.head.append(script);
    }))).catch(e=>{qrLoad=null;throw e});
    return qrLoad;
  }
  function stopCamera(){
    if(scanning)scanning();
    scanning=null;el("wifiVideo").hidden=true;
  }
  function dismiss(){
    stopCamera();source=null;
    if(modal.open)modal.close();
    el("wifiLink").value="";el("wifiCode").width=1;
  }
  function cancel(){
    const ctx=pair;pair=null;
    if(ctx){clearTimeout(ctx.timer);ctx.signal?.close();ctx.pc?.close()}
    dismiss();
  }
  function problem(ctx,error){
    if(pair!==ctx)return;
    cancel();
    const message=error.name==="Error"?error.message:"連線失敗，請確認兩支手機已連上同一個 Wi-Fi，再重新配對。";
    if(ctx.ticket&&!ctx.host)inviteError(message);else note(message);
  }
  function step(title,hint,outgoing=false){
    stopCamera();
    el("wifiStep").textContent=title;el("wifiHelp").textContent=hint;
    el("wifiCode").hidden=true;el("wifiNext").hidden=true;
    el("wifiSend").hidden=!outgoing;modal.classList.toggle("inviting",outgoing);
    el("wifiLink").hidden=true;el("wifiLink").value="";
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  function nextButton(label,act){
    const b=el("wifiNext");b.hidden=false;b.textContent=label;b.onclick=act;
  }
  // A suspended tab may resume after the invitation timer was due.
  function inviteExpired(ctx){
    if(!ctx.host||Date.now()<ctx.expires)return false;
    problem(ctx,Error("邀請已過期，請重新邀請。"));
    return true;
  }
  function start(host,ticket=null,offline=false){
    if(!host&&!requirePlayName(()=>start(false,ticket,offline)))return;
    pauseMaps();
    stopRadar();
    cancel();
    if(!supported()){(ticket?inviteError:note)("此瀏覽器不支援直連，請用 Safari 或 Chrome 開啟遊戲。");return}
    const now=Date.now();
    const timeoutMs=host?inviteMinutes*60000:
      ticket?Math.min(60000,Math.max(5000,ticket.expires-now)):scanTimeoutMs;
    const ctx=pair={host,code:mp.roomCode,id:ticket?.id||token(),ticket,expires:now+timeoutMs,
      offline:host&&(offline||navigator.onLine===false||!window.WifiLink)};
    ctx.timer=setTimeout(()=>problem(ctx,Error(ticket?"邀請已失效或房主沒有回應，請房主重新邀請。":"配對碼已過期，請重新邀請。")),
      timeoutMs);
    try{
      ctx.pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle"});
      if(host){
        step("邀請朋友","正在準備這次的邀請碼…");
        const dc=ctx.pc.createDataChannel("wifi1");
        wire(ctx,dc);
        ctx.pc.createOffer().then(d=>gather(ctx,d)).catch(e=>problem(ctx,e));
      }else{
        ctx.pc.ondatachannel=e=>wire(ctx,e.channel);
        if(ticket){
          step("正在加入 Wi-Fi 房間","請和房主連上同一個 Wi-Fi，保持遊戲開啟。");
          if(!ctx.signal)listen(ctx);
        }else read(ctx);
      }
    }catch(e){problem(ctx,e)}
  }
  async function display(ctx,text){
    if(pair!==ctx)return;
    if(ctx.host){
      ctx.offer=text;
      if(ctx.offline){
        step("離線邀請","請朋友用遊戲內的「掃碼加入」掃描，再由你掃回傳碼。");
        nextButton("掃朋友的回傳碼",()=>read(ctx));
      }else{
        // Arm this exact offer before showing its QR. No share tap or return scan.
        ctx.ticket=WifiLink.create(ctx.id,ctx.expires);
        text=ctx.ticket.url;
        step("請朋友掃碼加入","同一個 Wi-Fi，用手機相機或遊戲掃碼。",true);
        feedback("每次邀請 1 人 · "+inviteMinutes+" 分鐘內有效");
        if(!ctx.signal)listen(ctx);
      }
    }else step("請房主掃回傳碼","保持此畫面，請房主用遊戲內的相機掃碼。連線後會自動加入。");
    try{
      await loadQR();
      if(pair!==ctx||source||ctx.accepting&&ctx.host)return;
      WifiQR.draw(el("wifiCode"),text);el("wifiCode").hidden=false;
    }catch{
      if(pair!==ctx||source)return;
      if(ctx.host&&!ctx.offline)feedback("無法產生 QR Code，請改用連結邀請。");
      else problem(ctx,Error("無法產生配對碼，請先連網準備離線遊戲。"));
    }
  }
  async function read(ctx){
    if(pair!==ctx)return;
    ctx.signal?.close();ctx.signal=null;ctx.responded=false;
    source=ctx;
    step(ctx.host?"離線互掃":"掃碼加入",ctx.host?"請掃朋友畫面上的回傳碼。":"連上同一個 Wi-Fi，對準房主的 QR Code。");
    const fail=()=>{if(pair===ctx&&source===ctx){
      stopCamera();
      el("wifiHelp").textContent=ctx.host?"請允許相機權限後再掃回傳碼。":"請允許相機權限，或用手機相機掃邀請碼。";
      nextButton("重新開啟相機",()=>read(ctx));
    }};
    try{
      await loadQR();
      if(pair!==ctx||source!==ctx)return;
      const video=el("wifiVideo");video.hidden=false;
      scanning=WifiQR.scan(video,text=>scanned(ctx,text),fail);
    }catch{fail()}
  }
  function scanned(ctx,text){
    if(pair!==ctx||source!==ctx||ctx.accepting)return;
    stopCamera();
    // Offline invitations and return codes contain the local WebRTC description.
    if(ctx.host||text.startsWith("[")){accept(ctx,text);return}
    try{
      if(!window.WifiLink)throw Error("無法讀取邀請，請重新開啟遊戲。");
      const ticket=WifiLink.parse(text);
      if(navigator.onLine===false)throw Error("請先連上網路再掃一次，配對完成後只需 Wi-Fi。");
      start(false,ticket);
    }catch(e){
      el("wifiHelp").textContent=e.message;
      nextButton("重新掃描",()=>read(ctx));
    }
  }
  function awaitConnection(ctx){
    clearTimeout(ctx.timer);
    ctx.timer=setTimeout(()=>problem(ctx,Error("無法直連。請確認兩人連上同一個 Wi-Fi，並允許區域網路存取。")),20000);
  }
  async function accept(ctx,text,viaLink=false){
    if(pair!==ctx||ctx.accepting)return;
    if(viaLink?!ctx.signal:source!==ctx)return;
    if(inviteExpired(ctx))return;
    let remote;
    try{remote=decode(text,ctx.host?"answer":"offer",(ctx.host||viaLink)?ctx:null)}
    catch(e){
      if(!viaLink){stopCamera();el("wifiHelp").textContent=e.message;nextButton("重新掃描",()=>read(ctx))}
      return;
    }
    ctx.accepting=true;
    if(ctx.host)ctx.signal?.close();
    stopCamera();source=null;
    ctx.id=remote.id;ctx.code=remote.code;
    step("正在配對","請保持兩台裝置在同一個 Wi-Fi。");
    try{
      await ctx.pc.setRemoteDescription(remote.description);
      if(pair!==ctx)return;
      if(!ctx.host)await gather(ctx,await ctx.pc.createAnswer());
      else awaitConnection(ctx);
    }catch(e){problem(ctx,e)}
  }

  // Only publish random discovery IDs. Room details travel *after* the browsers
  // have opened a local WebRTC data channel. No global list of room names.
  let radar=null,joining=null,resumeAt=0,resumeTimer;
  const list=el("wifiRooms"),visible=el("wifiVisible");
  function hosting(){
    return isGame()&&mp.isHost&&mp.phase==="lobby"&&!WifiGame.preparing()&&visible.checked&&
      mp.players.filter(p=>!p.bot).length<8;
  }
  function currentPeer(ctx){
    return !!radar&&radar===ctx.radar&&radar.peers.get(ctx.peer)===ctx;
  }
  function pending(ctx){return ctx.backup?!ctx.done:ctx.radar?currentPeer(ctx):pair===ctx}
  function forget(ctx){
    clearTimeout(ctx.timer);
    if(currentPeer(ctx))radar.peers.delete(ctx.peer);
    if(joining===ctx)joining=null;
    ctx.radar=null;
    ctx.preview=null;
    schedule();
  }
  function drop(ctx){
    const failed=joining===ctx;
    forget(ctx);
    if(ctx.link)ctx.link.close();else ctx.pc.close();
    if(failed)note("房間已關閉或連線中斷，請重新搜尋。");
  }
  function stopRadar(){
    clearTimeout(resumeTimer);
    if(!radar)return;
    const old=radar;
    radar=null;joining=null;
    clearInterval(old.timer);
    old.bus?.close();
    for(const ctx of old.peers.values())drop(ctx);
    old.peers.clear();
    list.replaceChildren();
    panel.classList.remove("hasRooms");
  }
  function pauseRadar(){
    // Returning to the lobby may lead immediately into another round.
    resumeAt=performance.now()+2500;
    stopRadar();
  }
  function advertise(ctx,force=false){
    if(!currentPeer(ctx)||!hosting()||ctx.code!==mp.roomCode)return drop(ctx);
    if(ctx.dc?.readyState!=="open")return;
    const info=JSON.stringify(["room",ctx.code,mpName().slice(0,12),mp.players.filter(p=>!p.bot).length,
      !!mp.battle,mpListingMapName().slice(0,32)]);
    if(!force&&info===ctx.last)return;
    try{ctx.dc.send(info);ctx.last=info}catch{drop(ctx)}
  }
  function preview(ctx,msg){
    if(!currentPeer(ctx)||ctx.host||typeof msg!=="string"||msg.length>350)return drop(ctx);
    let row;
    try{row=JSON.parse(msg)}catch{return drop(ctx)}
    if(!Array.isArray(row))return drop(ctx);
    const [kind,code,name,count,battle,map]=row;
    if(kind!=="room"||typeof code!=="string"||!/^\d{4}$/.test(code)||ctx.code&&ctx.code!==code||
       typeof name!=="string"||name.length>12||!Number.isInteger(count)||count<1||count>=8||
       typeof battle!=="boolean"||typeof map!=="string"||map.length>32)return drop(ctx);
    ctx.code=code;
    ctx.seen=performance.now();
    if(ctx.last===msg)return;
    ctx.last=msg;
    ctx.preview={name,count,battle,map};
    schedule();
  }
  function joinNearby(ctx){
    if(!currentPeer(ctx)||joining||ctx.preview?.battle!==homeBattle()||mp.roomCode||pair||pcSession||G.multi)return;
    if(ctx.dc.readyState!=="open"||performance.now()-ctx.seen>14000)return drop(ctx);
    if(!requirePlayName(()=>joinNearby(ctx)))return;
    pauseMaps();
    ensureAudio();
    joining=ctx;
    note("正在加入 "+ctx.code+"…");
    showNearby();
    ctx.timer=setTimeout(()=>{if(currentPeer(ctx))drop(ctx)},6000);
    try{ctx.dc.send("join")}catch{drop(ctx)}
  }
  function showNearby(){
    const battle=homeBattle();
    const found=radar&&!radar.host?[...radar.peers.values()].filter(p=>p.preview?.battle===battle):[];
    panel.classList.toggle("hasRooms",!!found.length);
    el("nearbyCount").textContent=found.length+" 間";
    const stale=new Map(Array.from(list.children,b=>[b.dataset.room,b]));
    for(const ctx of found){
      let b=stale.get(ctx.peer);
      stale.delete(ctx.peer);
      if(!b){
        b=document.createElement("button");
        b.type="button";b.dataset.room=ctx.peer;
        b.innerHTML='<span class="nearInfo"><strong></strong><small></small></span><b></b>';
        list.append(b);
      }
      b.onclick=()=>joinNearby(ctx);
      const r=ctx.preview;
      b.querySelector("strong").textContent=r.name+" · "+ctx.code;
      b.querySelector("small").textContent=r.count+"/8 人 · "+(r.battle?"水槍對戰":"躲貓貓")+" · "+r.map;
      b.querySelector("b").textContent=joining===ctx?"加入中":"加入";
      b.disabled=!!joining;
    }
    for(const b of stale.values())b.remove();
    el("nearbyTip").textContent=navigator.onLine===false?"離線時請掃碼配對":!radar?"同一個 Wi-Fi · 掃碼加入":
      !radar.online?"正在連接搜尋服務…":radar.waited?"持續搜尋中 · 也可以掃碼加入":"正在搜尋 Wi-Fi 房間…";
  }

  // Uninvited discovery accepts only browser-generated, randomized mDNS
  // candidates. Never publish or dial raw LAN IPs supplied on the public bus.
  const localAlias=/^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.local$/i;
  function discoveryDescription(ctx){
    const data=JSON.parse(describe(ctx.pc,ctx.id,"0000"));
    data[10]=data[10].filter(([name])=>localAlias.test(name));
    return JSON.stringify(data);
  }
  function createPeer(state,peer,id){
    const pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle"});
    const ctx={radar:state,host:state.host,id,peer,pc,code:state.code};
    state.peers.set(peer,ctx);
    ctx.timer=setTimeout(()=>{if(currentPeer(ctx))drop(ctx)},14000);
    if(ctx.host)wire(ctx,pc.createDataChannel("wifi1"));
    else pc.ondatachannel=e=>wire(ctx,e.channel);
    return ctx;
  }
  async function offer(state,peer){
    if(radar!==state||!hosting())return;
    const known=state.peers.get(peer);
    if(known){
      if(known.text&&!known.accepting)state.bus.send(peer,known.text);
      return;
    }
    if(state.peers.size>=10)return;
    let ctx;
    try{
      ctx=createPeer(state,peer,token());
      await gather(ctx,await ctx.pc.createOffer());
    }catch{if(ctx&&currentPeer(ctx))drop(ctx)}
  }
  async function receive(state,peer,text){
    if(radar!==state||joining||typeof text!=="string"||text.length>1800)return;
    let ctx=state.peers.get(peer);
    if(state.host&&(!ctx||ctx.accepting||!hosting()))return;
    let remote;
    try{
      remote=decode(text,state.host?"answer":"offer",state.host?{id:ctx.id,code:"0000"}:null,true);
      if(remote.code!=="0000")return;
    }catch{return}
    if(!state.host&&ctx){
      if(ctx.id===remote.id){
        if(ctx.text&&!ctx.preview)state.bus.send(peer,ctx.text);
        return;
      }
      if(ctx.preview)return;
      drop(ctx);
    }
    if(!state.host&&state.peers.size>=10)return;
    try{
      if(!state.host)ctx=createPeer(state,peer,remote.id);
      ctx.accepting=true;
      await ctx.pc.setRemoteDescription(remote.description);
      if(currentPeer(ctx)&&!ctx.host)await gather(ctx,await ctx.pc.createAnswer());
    }catch{if(ctx&&currentPeer(ctx))drop(ctx)}
  }
  function syncRadar(){
    const host=hosting();
    if(!selected||mpLobbyPaused||G.multi||pair||modal.open||pcSession||document.hidden||
       !supported()||!window.WifiLink?.radar||navigator.onLine===false||
       !host&&(mp.roomCode||isGame())||new URLSearchParams(location.search).has("join"))return stopRadar();
    if(radar&&(radar.host!==host||radar.code!==(host?mp.roomCode:"")))stopRadar();
    if(radar){
      if(host)for(const ctx of radar.peers.values())advertise(ctx);
      return;
    }
    clearTimeout(resumeTimer);
    if(performance.now()<resumeAt){
      resumeTimer=setTimeout(schedule,Math.ceil(resumeAt-performance.now())+5);
      return;
    }
    const state=radar={host,code:host?mp.roomCode:"",peers:new Map(),online:false};
    try{
      state.bus=WifiLink.radar(host,{
        onPeer:id=>offer(state,id),onData:(id,text)=>receive(state,id,text),
        onStatus:online=>{if(radar===state&&online!==state.online){state.online=online;schedule()}}
      });
    }catch{stopRadar();return}
    state.timer=setInterval(()=>{
      if(radar!==state)return;
      if(!state.waited){state.waited=true;schedule()}
      for(const ctx of state.peers.values()){
        if(host)advertise(ctx,true);
        else if(ctx.preview&&performance.now()-ctx.seen>14000)drop(ctx);
      }
    },4000);
  }
  visible.onchange=()=>{
    if(isGame()&&mp.isHost)mpBroadcast({type:"wifiPrivacy",visible:visible.checked});
    if(!visible.checked)stopRadar();
    if(isGame())note(visible.checked?"朋友可在 Wi-Fi 頁面直接加入。":"只允許掃碼或連結加入。");
    schedule();
  };
  window.addEventListener("offline",()=>{stopRadar();schedule()});
  window.addEventListener("online",schedule);
  window.addEventListener("pageshow",schedule);
  // Keep existing private discovery channels alive when changing games.
  document.addEventListener("homegamechange",()=>{
    if(joining&&joining.preview?.battle!==homeBattle()){
      joining.link.close();
      note("已切換遊戲，請重新選擇房間。");
    }
    schedule();
  });
  window.addEventListener("pagehide",stopRadar);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopRadar();else schedule()});
  modal.addEventListener("close",schedule);

  function nearAvatar(host,index){
    if(mpValidAvatar(host?.avatar)){
      const img=new Image();img.className="nearFace";img.alt="";img.src=host.avatar;
      return img;
    }
    // 固定的小圖示只作沒有大頭照時的替代圖，名字和相片不插入 HTML。
    const colors=["#6ebeff","#fb9562","#af85ff","#74d8be"];
    const shapes=[
      '<path fill="#eff8ff" d="M11 47Q15 39 15 30C15 7 49 7 49 30Q49 39 53 47Q55 55 44 50Q40 48 36 52Q31 56 26 51Q22 48 18 51Q8 55 11 47"/><ellipse cx="32" cy="41" rx="3" ry="4" fill="#292443"/>',
      '<path fill="#ffcb82" d="M11 33L9 9Q10 4 25 17H39Q54 4 55 10L53 33"/><rect x="9" y="16" width="46" height="37" rx="18" fill="#ffe4ad"/><path d="M24 17l2 7 3-8m2 0 2 10 3-10m1 1 2 7 3-6" fill="#db7950"/>',
      '<path stroke="#fff0eb" stroke-width="14" stroke-linecap="round" d="M22 10v17M42 10v17"/><path stroke="#ffa4a2" stroke-width="5" stroke-linecap="round" d="M22 9v10m20-10v10"/><rect x="9" y="19" width="46" height="35" rx="18" fill="#fff0eb"/>',
      '<g fill="#fff0c2"><circle cx="15" cy="20" r="9"/><circle cx="49" cy="20" r="9"/><rect x="9" y="16" width="46" height="37" rx="18"/></g>'
    ];
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 64 64");svg.setAttribute("class","nearFace");svg.setAttribute("aria-hidden","true");
    svg.innerHTML='<circle cx="32" cy="32" r="31" stroke="#ffffff99" stroke-width="2" fill="'+colors[index]+'"/>'+shapes[index]+
      '<g fill="#292443"><ellipse cx="24" cy="33" rx="3.1" ry="4.7"/><ellipse cx="40" cy="33" rx="3.1" ry="4.7"/><path d="M28 39q4 6 8 0Z"/></g><g fill="#ff8d93"><ellipse cx="18" cy="39" rx="4" ry="2"/><ellipse cx="46" cy="39" rx="4" ry="2"/></g>';
    return svg;
  }

  // The radar is an illustration of the current room, not an estimate of physical distance.
  const layouts=[
    [],[[50,46]],[[26,43],[74,43]],[[24,30],[76,30],[60,70]],
    [[24,26],[76,26],[24,67],[76,67]],
    [[50,45],[19,25],[81,25],[19,69],[81,69]]
  ];
  let renderFrame=0;
  function schedule(){
    if(selected&&!mpLobbyPaused&&!renderFrame)renderFrame=requestAnimationFrame(()=>{renderFrame=0;render()});
  }
  function render(){
    if(!selected)return;
    const active=isGame(),other=!active&&!!(pcSession||mp.roomCode);
    syncRadar();
    const looking=!active&&!other;
    if(!looking)pauseMaps();
    else if(interrupted&&!savingMaps)offerMaps();
    panel.classList.toggle("looking",looking);
    el("wifiPrivacy").hidden=other||active&&!mp.isHost;
    el("wifiPrivacy").lastChild.textContent=active?"允許同一個 Wi-Fi 的玩家直接加入":"開房時允許同 Wi-Fi 玩家直接加入";
    el("nearbyRefresh").querySelector("span").textContent=looking?"重新搜尋":"更新名單";
    const me=active?mp.myId:"self";
    const people=active?mp.players.filter(p=>!p.bot):[{id:me,name:mpName(),avatar:myAvatar}];
    const target=people.find(p=>p.id===current)||people.find(p=>p.id===me)||people[0];
    current=target?.id||"";
    const spots=el("nearbySpots"),card=el("nearbyCard");
    const coords=layouts[people.length]||[[50,46],[15,19],[50,18],[85,19],[15,48],[85,48],[26,75],[74,75]];
    panel.classList.toggle("crowded",people.length>5);
    el("nearbyCount").textContent=people.length+" 人";
    if(looking)showNearby();
    else el("nearbyTip").textContent=people.length>1?"點頭像查看玩家 · 位置僅供示意":"等朋友加入房間";
    const buttons=new Map(Array.from(spots.children,b=>[b.dataset.id,b]));
    people.forEach((p,i)=>{
      const avatar=mpValidAvatar(p.avatar)?p.avatar:null;
      let b=buttons.get(p.id);
      if(!b){
        b=document.createElement("button");b.type="button";b.dataset.id=p.id;
        b.append(nearAvatar(p,i%4),document.createElement("span"));
        b.onclick=()=>{current=p.id;render()};spots.append(b);
      }else if(avatar!==b.firstChild.getAttribute("src")){
        b.firstChild.replaceWith(nearAvatar(p,i%4));
      }
      buttons.delete(p.id);
      const [x,y]=coords[i];
      b.style.left=x+"%";b.style.top=y+"%";
      b.setAttribute("aria-pressed",String(p.id===current));
      b.lastChild.textContent=p.id===me?"我 · "+p.name:p.name;
      b.setAttribute("aria-label",p.name+(p.id===me?"，你":"")+(p.host?"，房主":""));
    });
    for(const stale of buttons.values())stale.remove();
    const full=people.length>=8;
    el("nearbyCreate").hidden=active;
    el("nearbyCreate").textContent=other?"返回多人房間":"＋ 建立房間";
    el("wifiInvite").hidden=!active||!mp.isHost;
    el("wifiInvite").disabled=full||WifiGame.preparing();
    el("wifiInvite").textContent=full?"房間已滿":"＋ 邀請朋友";
    el("wifiScan").hidden=active||other;
    el("wifiActions").classList.toggle("one",active||other);
    const world=active?(mp.phase==="lobby"&&mp.shuffleMap?
      {name:"隨機地圖",thumb:shufflePoster}:fieldByName(mpRoomMapName())):selectedUserMap();
    const title=other?"已有多人房間":active?(target?.name||"連線中")+(target?.host?" · 房主":target?" · 玩家":""):mpName();
    const key=JSON.stringify([title,active,other,world?.name,mp.battle,mp.roomCode,people.length,me]);
    if(card.dataset.key===key)return;
    card.dataset.key=key;
    card.innerHTML='<div class="nearInfo"><strong></strong><small></small></div>';
    card.querySelector("strong").textContent=title;
    if(active){
      if(mp.isHost)card.querySelector("strong").textContent=title+" · "+mp.roomCode;
      if(world?.thumb){
        const img=new Image();img.className="nearMap";img.alt="";img.src=world.thumb;card.prepend(img);
      }
      card.querySelector("small").textContent=(mp.battle?"水槍對戰":"躲貓貓")+" · "+(world?.name||"選擇地圖");
      const mark=document.createElement("b");mark.textContent=people.length+" / 8 人";card.append(mark);
    }else{
      card.querySelector("small").textContent=other?"請先離開多人房間，再使用 Wi-Fi 模式。":"找到房間後，點一下即可加入。";
    }
  }
  function select(on){
    if(selected===on)return;
    selected=on;
    if(!on){
      pauseMaps();
      stopRadar();cancel();current="";
      if(room.parentNode===el("wifiRoomSlot"))el("mpStatus").before(room);
      if(!Object.keys(mpDiscSockets).length)mpStartDiscovery();
      return;
    }
    mpEnsureName();
    mapsPaused=false;
    if(document.readyState!=="loading")preload();
    if(!pcSession&&!mp.roomCode){
      for(const ws of Object.values(mpDiscSockets)){ws._refreshClose=true;ws.close()}
      mpDiscSockets={};
      el("wifiRoomSlot").append(room);
      note(supported()?"找房需要網路，離線時請掃碼配對。":"請用 Safari 或 Chrome 透過安全網址開啟此遊戲。");
    }else note(isGame()?"已在 Wi-Fi 房間。":"要切換至 Wi-Fi，請先退出原本的多人房間。");
    render();
  }
  window.Wifi={select,pauseRadar,standby,quiet:()=>selected&&!pcSession&&(!mp.roomCode||isGame()),
    discovery:{describe:discoveryDescription,decode,gather:gatherLocal}};
  new MutationObserver(schedule).observe(el("mpPlayers"),{childList:true,subtree:true,characterData:true});
  new MutationObserver(schedule).observe(el("mpRoomMapName"),{childList:true});
  window.addEventListener("wifigameready",()=>{
    if(!selected)document.querySelector('nav [data-page="3"]').click();
    el("wifiRoomSlot").append(room);
    note(mp.isHost?(visible.checked?"朋友打開 Wi-Fi 頁面就能找到這間房。":"只允許掃碼或連結加入。"):"已直連房主，等待開始遊戲。");
    schedule();
  });
  window.addEventListener("wifigameleave",e=>{
    stopRadar();
    cancel();for(const link of [...links])link.close();
    note(e.detail?.reason||"已離開 Wi-Fi 房間。");queueMicrotask(schedule);
  });
  el("nearbyCreate").onclick=()=>{
    if(pcSession||mp.roomCode){document.querySelector('nav [data-page="0"]').click();return}
    if(!supported()){note("請用 Safari 或 Chrome 重新開啟。");return}
    if(!requirePlayName(()=>el("nearbyCreate").click()))return;
    pauseMaps();
    stopRadar();
    WifiGame.host(mpGenCode());
  };
  el("wifiInvite").onclick=()=>{if(isGame()&&mp.isHost&&mp.phase==="lobby"&&!WifiGame.preparing())start(true)};
  el("wifiScan").onclick=()=>{if(!mp.roomCode&&!pcSession)start(false)};
  el("wifiCancel").onclick=cancel;
  modal.addEventListener("cancel",e=>{e.preventDefault();cancel()});
  const feedback=text=>{el("wifiFeedback").textContent=text};
  function offlineOption(ctx,message){
    if(pair!==ctx||ctx.responded||ctx.accepting)return;
    feedback(message);
    nextButton("改用離線互掃",()=>start(true,null,true));
  }
  function linkError(ctx){
    if(pair!==ctx)return;
    ctx.signal?.close();ctx.signal=null;
    if(ctx.host)offlineOption(ctx,"邀請連線失敗，請確認網路或改用離線互掃。");
    else problem(ctx,Error("無法連上房主。請確認兩支手機能上網，再掃一次。"));
  }
  function listen(ctx){
    if(pair!==ctx||ctx.signal||source||ctx.accepting)return;
    try{
      ctx.signal=WifiLink.open(ctx.ticket,ctx.host,text=>{
        if(pair!==ctx||ctx.accepting)return;
        if(inviteExpired(ctx))return;
        if(ctx.host&&text==="join"){
          // Several brokers may deliver the same join. Answer once per retry.
          const now=performance.now();
          if(ctx.responded&&now-ctx.lastOffer<500)return;
          ctx.lastOffer=now;
          if(!ctx.responded){
            ctx.responded=true;
            el("wifiNext").hidden=true;
            feedback("朋友正在連線，請保持畫面開啟。");
          }
          ctx.signal.send(ctx.offer);
          return;
        }
        if(ctx.host&&!ctx.responded)return;
        accept(ctx,text,true);
      },()=>linkError(ctx),()=>{
        if(pair!==ctx)return;
        if(ctx.host)offlineOption(ctx,"網路較慢，正在重試。");
        else el("wifiHelp").textContent="正在等房主連線，網路較慢時請稍候，不用再掃。";
      });
      if(!ctx.host)ctx.signal.send("join");
    }catch{linkError(ctx)}
  }
  async function share(copy){
    const ctx=pair;
    if(!ctx?.host||!ctx.ticket||ctx.sharing||ctx.accepting)return;
    if(navigator.onLine===false){offlineOption(ctx,"分享需要網路，請稍後重試。");return}
    if(inviteExpired(ctx))return;
    ctx.sharing=true;
    try{
      const url=ctx.ticket.url;
      el("wifiLink").hidden=true;
      if(!copy&&typeof navigator.share==="function"){
        try{
          await navigator.share({title:"躲貓貓 · Wi-Fi 邀請",url});
          if(pair!==ctx)return;
          feedback("請留在此畫面，等朋友點連結加入。");
          listen(ctx);
          return;
        }catch(e){
          if(pair!==ctx||e.name==="AbortError")return;
        }
      }
      try{
        await navigator.clipboard.writeText(url);
        if(pair!==ctx)return;
        feedback("已複製連結，貼到 LINE 後請回到這裡。");
      }catch{
        if(pair!==ctx)return;
        const field=el("wifiLink");
        field.value=url;field.hidden=false;
        field.focus();field.select();field.setSelectionRange(0,url.length);
        feedback("請長按複製連結，傳給朋友後回到這裡。");
      }
      listen(ctx);
    }catch{linkError(ctx)}
    finally{ctx.sharing=false}
  }
  function inviteError(message){
    note(message);
    step("無法加入房間",message);
    nextButton("回到 Wi-Fi 大廳",cancel);
  }
  function openInvite(){
    if(!selected||mp.roomCode||pcSession||!window.WifiLink)return;
    let ticket;
    try{ticket=WifiLink.take()}catch(e){inviteError(e.message);return}
    if(!ticket)return;
    if(navigator.onLine===false){inviteError("請先連上網路再加入，配對完成後只需 Wi-Fi。");return}
    if(document.visibilityState==="hidden"){
      const resume=()=>{
        if(document.hidden)return;
        document.removeEventListener("visibilitychange",resume);
        if(selected&&!pair&&!mp.roomCode&&!pcSession)start(false,ticket);
      };
      document.addEventListener("visibilitychange",resume);
    }else start(false,ticket);
  }
  // Downloaded startup modules can execute after DOMContentLoaded.
  window.assetBoot.whenReady(()=>{
    openInvite();
    if(selected)preload();
  });
  el("wifiShare").onclick=()=>share(false);
  el("wifiCopy").onclick=()=>share(true);
  el("nearbyRefresh").onclick=()=>{
    render();panel.classList.add("searching");setTimeout(()=>panel.classList.remove("searching"),1500);
    if(isGame()){note("名單已更新。");return}
    if(!radar||navigator.onLine===false){note("無法自動搜尋時，請使用掃碼加入。");return}
    radar.waited=false;
    radar.bus.refresh();
    note("搜尋需要網路，進入遊戲後使用 Wi-Fi 直連。");
  };
  // Keep QR tools available in this tab even in a web view without Service Workers.
  let preparing=false,saved=false;
  // Cache the map files one at a time, only while browsing the Wi-Fi lobby.
  const storeMaps=document.createElement("button");
  storeMaps.type="button";storeMaps.id="wifiStoreMaps";storeMaps.hidden=true;
  el("wifiExtras").append(storeMaps);
  let savingMaps=false,interrupted=false,mapsPaused=false,pageAway=false;
  // Retain the last readout while the on-device cache is being scanned again.
  let mapPercent="";
  function mapProgress(label){
    const text=mapPercent?label+" · "+mapPercent:label;
    if(storeMaps.textContent!==text)storeMaps.textContent=text;
  }
  function pauseMaps(){
    if(!savingMaps||interrupted)return;
    interrupted=true;
    window.GameAssets?.cancelDownload?.();
  }
  function mapLobby(){
    return selected&&!pageAway&&!document.hidden&&!pair&&!joining&&!modal.open&&!isGame()&&!pcSession&&!mp.roomCode&&
      !G.multi&&!mpLobbyPaused&&G.phase==="menu";
  }
  async function offerMaps(){
    if(!saved||!window.GameAssets?.downloadAll||typeof DecompressionStream!=="function"||
       storeMaps.disabled||mapsPaused||savingMaps||!mapLobby()||interrupted&&navigator.onLine===false)return;
    if(GameAssets.complete){
      storeMaps.disabled=true;storeMaps.hidden=false;
      storeMaps.textContent="✓ 地圖已預存";
      return;
    }
    savingMaps=true;interrupted=false;
    storeMaps.hidden=false;
    const size=(GameAssets.bytes/1e6).toFixed(1)+" MB";
    mapProgress(mapPercent?"暫停下載":"正在檢查地圖 · "+size);
    let ok=false;
    try{
      await GameAssets.ready;
      if(!interrupted&&mapLobby())ok=await GameAssets.downloadAll((bytes,total)=>{
        if(interrupted)return;
        const percent=Math.min(99,Math.floor(100*bytes/total));
        mapPercent=(percent||"<1")+"%（共 "+size+"）";
        mapProgress("暫停下載");
      });
    }finally{savingMaps=false}
    storeMaps.disabled=ok;
    if(ok)storeMaps.textContent="✓ 地圖已預存";
    else mapProgress(mapsPaused?"繼續預存地圖":navigator.onLine===false?"連網後繼續預存":interrupted?"繼續預存地圖":"重試預存地圖");
    if(interrupted&&mapLobby()&&!mapsPaused)offerMaps();
  }
  storeMaps.onclick=()=>{
    mapsPaused=savingMaps;
    if(savingMaps)pauseMaps();else offerMaps();
  };
  window.addEventListener("load",offerMaps,{once:true});
  window.addEventListener("offline",pauseMaps);
  window.addEventListener("pagehide",()=>{pageAway=true;pauseMaps()});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)pauseMaps();else if(selected)preload()});
  window.addEventListener("pageshow",()=>{pageAway=false;if(selected)preload()});
  async function preload(){
    if(!window.assetBoot?.ready)return;
    if(saved)return offerMaps();
    if(preparing||G.multi||mpLobbyPaused||document.hidden)return;
    const label=el("wifiCacheStatus"),retry=el("wifiPrepare");
    // Avoid competing with the invitation on slow connections.
    if(pair||isGame()){
      label.textContent="離開房間後再準備離線遊戲";
      return;
    }
    preparing=true;
    retry.hidden=true;label.textContent="正在準備離線遊戲…";
    const tools=loadQR().then(()=>true,()=>false);
    try{
      if(!window.WifiOffline||!await WifiOffline.prepare())throw Error();
      saved=true;label.textContent="✓ 已可離線開啟 · 請用同一個瀏覽器";
      offerMaps();
    }catch{
      label.textContent=await tools?"請保留此頁，關閉後可能需要網路才能重開。":"請先在有網路時開啟一次，或改用 Safari。";
      retry.hidden=false;
    }finally{preparing=false}
  }
  el("wifiPrepare").onclick=preload;
  window.addEventListener("online",preload);
  window.addEventListener("pagehide",cancel);
  window.addEventListener("wifigameleave",()=>setTimeout(preload,500));
  modal.addEventListener("close",()=>{if(!pair&&!isGame())preload()});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!qrLoad)preload()});
  document.addEventListener("click",()=>{if(!qrLoad&&!mpLobbyPaused)preload()},{once:true});
  if(window.isSecureContext)setTimeout(preload,1100);
})();
