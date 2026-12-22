// Wi-Fi 配對完全由手機交換 QR Code。房主的每位來賓都有獨立的 WebRTC 連線。
(() => {
  "use strict";
  const el=id=>document.getElementById(id);
  const panel=el("nearbyPanel"),modal=el("wifiPair"),room=el("mpRoomBox");
  const note=text=>{el("nearbyNote").textContent=text};
  const isGame=()=>mp.transport==="wifi";
  const supported=()=>window.isSecureContext&&typeof RTCPeerConnection==="function"&&window.WifiGame;
  const links=new Set(),timeoutMs=120000;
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
  function decode(text,type,expected){
    const invalid=()=>{throw Error(type==="offer"?"請掃房主畫面上的 Wi-Fi 邀請碼。":"回傳碼不符合本次邀請，請讓朋友重掃邀請碼。")};
    if(!text||text.length>1800)invalid();
    let data;try{data=JSON.parse(text)}catch{invalid()}
    if(!Array.isArray(data))invalid();
    const [version,role,id,code,user,pwd,fp,setup,mid,sctp,ice]=data;
    if(version!=="WIFI1"||role!==type||![id,code,user,pwd,fp,setup,mid].every(s=>typeof s==="string")||
       !/^[a-f0-9]{20}$/.test(id)||!/^\d{4}$/.test(code)||expected&&(expected.id!==id||expected.code!==code)||
       !/^[a-zA-Z0-9+/]{4,128}$/.test(user)||!/^[a-zA-Z0-9+/]{22,128}$/.test(pwd)||!/^([a-f0-9]{2}){32}$/i.test(fp)||
       !(type==="offer"?setup==="actpass":["active","passive"].includes(setup))||!/^[a-zA-Z0-9_-]{1,32}$/.test(mid)||
       !Number.isInteger(sctp)||sctp<1||sctp>65535||!Array.isArray(ice)||!ice.length||ice.length>6)invalid();
    const lines=["v=0","o=- 123456789 2 IN IP4 127.0.0.1","s=-","t=0 0","a=group:BUNDLE "+mid,
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel","c=IN IP4 0.0.0.0","a=mid:"+mid,
      "a=ice-ufrag:"+user,"a=ice-pwd:"+pwd,"a=ice-options:trickle",
      "a=fingerprint:sha-256 "+fp.match(/../g).join(":"),"a=setup:"+setup,"a=sctp-port:"+sctp,"a=max-message-size:65536"];
    for(const row of ice){
      if(!Array.isArray(row))invalid();
      const [addr,port,priority]=row;
      if(!localAddress(addr)||!Number.isInteger(port)||port<1024||port>65535||
         !Number.isInteger(priority)||priority<=0||priority>2147483647)invalid();
      lines.push("a=candidate:"+lines.length+" 1 udp "+priority+" "+addr+" "+port+" typ host");
    }
    lines.push("a=end-of-candidates","");
    return {code,id,description:{type,sdp:lines.join("\r\n")}};
  }
  async function gather(ctx,description){
    const pc=ctx.pc;
    await pc.setLocalDescription(description);
    if(pc.iceGatheringState!=="complete")await new Promise(done=>{
      const finish=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;done()};
      const timer=setTimeout(finish,3500);
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==="complete")finish()};
    });
    if(pair!==ctx)return;
    const text=describe(pc,ctx.id,ctx.code);
    await display(ctx,text);
  }

  // Keep a reliable ordered stream for game events. Chunk large paintings and
  // portraits and drop stale movement updates when the sender is backed up.
  function wire(ctx,dc){
    if(pair!==ctx||dc.label!=="wifi1"){dc.close();return}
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
      if(open)channel.onclose?.();
      if(pair===ctx)problem(ctx,Error("配對中斷。請確認兩支手機在同一個可互通的 Wi-Fi，再試一次。"));
      schedule();
    }
    function activate(){
      if(closed||open||pair!==ctx)return;
      if(ctx.host&&(!mp.isHost||!isGame()||mp.roomCode!==ctx.code||mp.phase!=="lobby")){close();return}
      open=true;links.add(channel);
      clearTimeout(ctx.timer);pair=null;dismiss();
      try{
        if(!ctx.host)WifiGame.join(ctx.code);
        const guest="wifi"+ctx.id;
        if(!WifiGame.attach(ctx.host?guest:"wifiHost",channel,ctx.host,ctx.host?"wifiHost":guest))throw Error("無法加入房間");
        if(ctx.host)dc.send("ready");
        note(ctx.host?"配對完成，往下選地圖、調整隊伍或開始遊戲。":"已直連房主，正在加入房間。");
      }catch(e){close();note("加入失敗，請重新配對。");console.warn(e)}
      schedule();
    }
    dc.bufferedAmountLowThreshold=32768;dc.onbufferedamountlow=drain;
    dc.onopen=()=>{if(ctx.host)activate()};
    dc.onclose=dc.onerror=close;
    dc.onmessage=e=>{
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
      const script=document.createElement("script");script.src=file+"?v=1219-324";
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
    el("wifiText").value="";el("wifiCode").width=1;
  }
  function cancel(){
    const ctx=pair;pair=null;
    if(ctx){clearTimeout(ctx.timer);ctx.pc?.close()}
    dismiss();
  }
  function problem(ctx,error){
    if(pair!==ctx)return;
    cancel();
    note(error.name==="Error"?error.message:"連線失敗，請確認兩支手機已連上同一個 Wi-Fi，再重新配對。");
  }
  function step(title,hint,outgoing=false){
    stopCamera();
    el("wifiStep").textContent=title;el("wifiHelp").textContent=hint;
    el("wifiCode").hidden=true;el("wifiNext").hidden=true;
    el("wifiText").value="";el("wifiText").readOnly=outgoing;
    el("wifiPaste").textContent=outgoing?"複製配對資料":"套用配對資料";
    modal.querySelector("details").open=false;
    modal.querySelector("details").hidden=true;
    if(!modal.open)modal.showModal();
  }
  function nextButton(label,act){
    const b=el("wifiNext");b.hidden=false;b.textContent=label;b.onclick=act;
  }
  function start(host){
    cancel();
    if(!supported()){note("此瀏覽器不支援直連，請用 Safari 或 Chrome 開啟遊戲。");return}
    const ctx=pair={host,code:mp.roomCode,id:token()};
    ctx.timer=setTimeout(()=>problem(ctx,Error("配對碼已過期，請重新配對。")),timeoutMs);
    try{
      ctx.pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle"});
      if(host){
        step("邀請朋友","正在準備這次的邀請碼…");
        const dc=ctx.pc.createDataChannel("wifi1");
        wire(ctx,dc);
        ctx.pc.createOffer().then(d=>gather(ctx,d)).catch(e=>problem(ctx,e));
      }else{
        ctx.pc.ondatachannel=e=>wire(ctx,e.channel);
        read(ctx);
      }
    }catch(e){problem(ctx,e)}
  }
  async function display(ctx,text){
    if(pair!==ctx)return;
    step(ctx.host?"1 / 2　朋友掃這個碼":"2 / 2　請房主掃回傳碼",
      ctx.host?"一次邀請一人。朋友掃完後，點下方按鈕掃他的回傳碼。":"保持此畫面，請房主用遊戲內的相機掃碼。連線後會自動加入。",true);
    el("wifiText").value=text;modal.querySelector("details").hidden=false;
    if(ctx.host)nextButton("掃朋友的回傳碼",()=>read(ctx));
    try{
      await loadQR();
      if(pair!==ctx||source)return;
      WifiQR.draw(el("wifiCode"),text);el("wifiCode").hidden=false;
    }catch{el("wifiHelp").textContent="無法產生 QR Code，可改用下方文字配對。"}
  }
  async function read(ctx){
    source=ctx;
    step(ctx.host?"2 / 2　掃朋友的回傳碼":"1 / 2　掃房主的邀請碼","將 QR Code 對準畫面，請勿使用手機內建掃碼。");
    modal.querySelector("details").hidden=false;
    const fail=()=>{if(pair===ctx&&source===ctx){
      stopCamera();el("wifiHelp").textContent="無法開啟相機。請允許相機權限，或改用下方文字配對。";
      nextButton("重新開啟相機",()=>read(ctx));
    }};
    try{
      await loadQR();
      if(pair!==ctx||source!==ctx)return;
      const video=el("wifiVideo");video.hidden=false;
      scanning=WifiQR.scan(video,text=>accept(ctx,text),fail);
    }catch{fail()}
  }
  async function accept(ctx,text){
    if(pair!==ctx||source!==ctx)return;
    stopCamera();
    let remote;
    try{remote=decode(text,ctx.host?"answer":"offer",ctx.host?ctx:null)}
    catch(e){el("wifiHelp").textContent=e.message;nextButton("重新掃描",()=>read(ctx));return}
    source=null;
    ctx.id=remote.id;ctx.code=remote.code;
    step("正在配對","請保持兩台裝置在同一個 Wi-Fi。");
    try{
      await ctx.pc.setRemoteDescription(remote.description);
      if(pair!==ctx)return;
      if(!ctx.host)await gather(ctx,await ctx.pc.createAnswer());
      else{
        clearTimeout(ctx.timer);
        ctx.timer=setTimeout(()=>problem(ctx,Error("無法直連。請確認區域網路權限，並檢查 Wi-Fi 是否限制裝置互連。")),20000);
      }
    }catch(e){problem(ctx,e)}
  }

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
    const me=active?mp.myId:"self";
    const people=active?mp.players.filter(p=>!p.bot):[{id:me,name:mpName(),avatar:myAvatar}];
    const target=people.find(p=>p.id===current)||people.find(p=>p.id===me)||people[0];
    current=target?.id||"";
    const spots=el("nearbySpots"),card=el("nearbyCard");
    const coords=layouts[people.length]||[[50,46],[15,19],[50,18],[85,19],[15,48],[85,48],[26,75],[74,75]];
    panel.classList.toggle("crowded",people.length>5);
    el("nearbyCount").textContent=people.length+" 人";
    el("nearbyTip").textContent=people.length>1?"點頭像查看玩家 · 位置僅供示意":"同一個 Wi-Fi · 互掃 QR Code 配對";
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
    el("wifiInvite").disabled=full;
    el("wifiInvite").textContent=full?"房間已滿":"＋ 邀請朋友";
    el("wifiScan").hidden=active||other;
    el("wifiActions").classList.toggle("one",active||other);
    const world=active?fieldByName(mpRoomMapName()):selectedUserMap();
    const title=other?"已有多人房間":active?(target?.name||"連線中")+(target?.host?" · 房主":target?" · 玩家":""):mpName();
    const key=JSON.stringify([title,active,other,world?.name,mp.battle,mp.roomCode,people.length,me]);
    if(card.dataset.key===key)return;
    card.dataset.key=key;
    card.innerHTML='<div class="nearInfo"><strong></strong><small></small></div>';
    card.querySelector("strong").textContent=title;
    if(active){
      if(world?.thumb){
        const img=new Image();img.className="nearMap";img.alt="";img.src=world.thumb;card.prepend(img);
      }
      card.querySelector("small").textContent=(mp.battle?"對戰":"躲貓貓")+" · "+(world?.name||"選擇地圖");
      const mark=document.createElement("b");mark.textContent=people.length+" / 8 人";card.append(mark);
    }else{
      card.querySelector("small").textContent=other?"請先離開多人房間，再使用 Wi-Fi 模式。":"建立房間給朋友掃碼，或掃房主的邀請碼。";
    }
  }
  function select(on){
    if(selected===on)return;
    selected=on;
    if(!on){
      cancel();current="";
      if(room.parentNode===el("wifiRoomSlot"))el("mpStatus").before(room);
      if(!Object.keys(mpDiscSockets).length)mpStartDiscovery();
      return;
    }
    mpEnsureName();
    if(!pcSession&&!mp.roomCode){
      for(const ws of Object.values(mpDiscSockets)){ws._refreshClose=true;ws.close()}
      mpDiscSockets={};
      el("wifiRoomSlot").append(room);
      note(supported()?"不需外網。每位朋友都要和房主互掃一次。":"請用 Safari 或 Chrome 透過安全網址開啟此遊戲。");
    }else note(isGame()?"已在 Wi-Fi 房間。":"要切換至 Wi-Fi，請先退出原本的多人房間。");
    render();
  }
  window.Wifi={select,quiet:()=>selected&&!pcSession&&(!mp.roomCode||isGame())};
  new MutationObserver(schedule).observe(el("mpPlayers"),{childList:true,subtree:true,characterData:true});
  new MutationObserver(schedule).observe(el("mpRoomMapName"),{childList:true});
  window.addEventListener("wifigameready",()=>{
    if(!selected)document.querySelector('nav [data-page="3"]').click();
    el("wifiRoomSlot").append(room);
    note(mp.isHost?"按「邀請朋友」，讓每位玩家依序互掃一次。":"已直連房主，等待開始遊戲。");
    schedule();
  });
  window.addEventListener("wifigameleave",e=>{
    cancel();for(const link of [...links])link.close();
    note(e.detail?.reason||"已離開 Wi-Fi 房間。");queueMicrotask(schedule);
  });
  el("nearbyCreate").onclick=()=>{
    if(pcSession||mp.roomCode){document.querySelector('nav [data-page="0"]').click();return}
    if(!supported()){note("請用 Safari 或 Chrome 重新開啟。");return}
    WifiGame.host(mpGenCode());
  };
  el("wifiInvite").onclick=()=>{if(isGame()&&mp.isHost&&mp.phase==="lobby")start(true)};
  el("wifiScan").onclick=()=>{if(!mp.roomCode&&!pcSession)start(false)};
  el("wifiCancel").onclick=cancel;
  modal.addEventListener("cancel",e=>{e.preventDefault();cancel()});
  el("wifiPaste").onclick=async()=>{
    const text=el("wifiText");
    if(!text.readOnly){if(source)accept(source,text.value.trim());return}
    try{await navigator.clipboard.writeText(text.value);el("wifiPaste").textContent="已複製"}
    catch{text.select();el("wifiPaste").textContent="請長按複製"}
  };
  el("nearbyRefresh").onclick=()=>{
    render();panel.classList.add("searching");setTimeout(()=>panel.classList.remove("searching"),1500);
    note(isGame()?"只顯示這間房已配對的真人玩家，名單會自動更新。":"請先建立房間或掃碼加入，才能看到同組玩家。");
  };
  // Keep QR tools available in this tab even in a web view without Service Workers.
  let preparing=false,saved=false;
  async function preload(){
    if(preparing||saved||G.multi||mpLobbyPaused||document.hidden)return;
    preparing=true;
    const label=el("wifiCacheStatus"),retry=el("wifiPrepare");
    retry.hidden=true;label.textContent="正在準備離線遊戲…";
    const tools=loadQR().then(()=>true,()=>false);
    try{
      if(!window.WifiOffline||!await WifiOffline.prepare())throw Error();
      saved=true;label.textContent="✓ 已可離線開啟 · 請用同一個瀏覽器";
    }catch{
      label.textContent=await tools?"請保留此頁，關閉後可能需要網路才能重開。":"請先在有網路時開啟一次，或改用 Safari。";
      retry.hidden=false;
    }finally{preparing=false}
  }
  el("wifiPrepare").onclick=preload;
  window.addEventListener("online",preload);
  window.addEventListener("pagehide",cancel);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!qrLoad)preload()});
  document.addEventListener("click",()=>{if(!qrLoad&&!mpLobbyPaused)preload()},{once:true});
  if(window.isSecureContext)setTimeout(preload,1100);
})();
