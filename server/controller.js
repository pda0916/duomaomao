// Dedicated control page. No user profile, incoming HTTP listener, desktop control or admin API.
window.startDesk=async function(identity,brokers,limit,presenceTopic){
  "use strict";
  const A=window.Arena,{enc,dec,root}=A;
  const sign=await crypto.subtle.importKey("jwk",identity,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  identity=null;
  const key=await A.keys(),rooms=new Map(),links=new Map(),routes=[];
  // A single pristine engine can wait outside the room directory. Never recycle
  // a used frame: it could still contain a previous game's identity or timers.
  let spare=null,refillTimer;
  // Coalesce changes from both room lists into the existing signed feed.
  const change=()=>{if(!scheduled)scheduled=setTimeout(()=>{scheduled=null;announce(true)},220)};
  // Adventure rooms have a separate capacity and no simulation frames.
  const runs=window.createRunDesk({limit,busy:code=>rooms.has(code)||spare?.code===code,
    offer:offerDirect,drop:c=>detach(c,true),change});
  const startup={prepared:0,warmHits:0,failures:0,retries:0,lastReadyMs:null,lastSeatMs:null};
  let budget=48,lastFull=0,scheduled,serial=0,chatBudget=16;
  const recent=new Map(),posted=new Map(),results=[];
  let historyBudget=16,rankBudget=16;
  const photoUpdates=new Map();
  let photoBudget=32;
  const send=(ws,topic,bytes)=>A.publish(ws,root+topic,bytes);
  // Public lists, portraits and history share each broker socket with private game traffic.
  // Pace only those public replies. Never put room commands, movement, damage or pickups here.
  function sendLobby(ws,topic,data){
    if(!ws?._mpReady||ws.readyState!==1)return;
    if(!ws._lobbyQueue&&ws.bufferedAmount<4096)return send(ws,topic,data);
    const q=ws._lobbyQueue??={items:[],bytes:0};
    // Cap the pending list independently for each broker, like Arena.publish's socket limit.
    if(q.bytes+data.length>512000)return;
    q.items.push({topic,data,at:performance.now()});
    q.bytes+=data.length;
    if(q.items.length===1)setTimeout(()=>flushLobby(ws),32);
  }
  function flushLobby(ws){
    const q=ws._lobbyQueue;
    if(!ws._mpReady||ws.readyState!==1){ws._lobbyQueue=null;return}
    const item=q.items[0];
    // Give a busy route a head start below the 48 kB motion cutoff, but avoid starving the lobby.
    const age=performance.now()-item.at;
    if((age>=1200||ws.bufferedAmount<(age<300?4096:24000))&&send(ws,item.topic,item.data)){
      q.bytes-=item.data.length;q.items.shift();
    }
    if(q.items.length)setTimeout(()=>flushLobby(ws),32);
    else ws._lobbyQueue=null;
  }
  function stats(){
    const now=Date.now();
    const snapshots=[...rooms.values()].map(r=>{
      const s=r.api?.status()||{phase:"loading"};
      if(!s.cadence)return s;
      const age=Math.max(0,now-r.pulse);
      // Private operator snapshot. A frozen room cannot keep reporting 40 Hz.
      return {...s,snapshotAgeMs:age,cadence:age>3000?null:s.cadence};
    });
    return {brokers:routes.filter(s=>s._mpReady).length,rooms:snapshots.concat(runs.status()),
      startup:{...startup,standby:!spare?"none":spare.api?"ready":"loading"},
      direct:[...links.values()].filter(c=>c?.direct()).length,online:[...links.values()].filter(c=>c?.room||c?.hero||c?.runner).length,results};
  }
  window.pcStatus=stats;
  async function signed(topic,content){
    const sig=A.base(await crypto.subtle.sign(A.signature,sign,enc.encode(content)));
    const data=enc.encode(JSON.stringify({sig,content}));
    for(const ws of routes)sendLobby(ws,topic,data);
  }
  // Three brokers may deliver the same heartbeat. Coalesce writes outside the room frames.
  const pendingVisits=new Map(),seenVisit=new Map(),requested=new Map();
  let visitBudget=64,pageBudget=12,writing=null;
  function heartbeat(bytes){
    if(bytes.length>512||visitBudget<=0||pendingVisits.size>=256)return;
    let m;try{m=JSON.parse(dec.decode(bytes))}catch{return}
    if(m?.kind!=="presence"||typeof m.from!=="string"||!/^[a-zA-Z0-9_-]{1,64}$/.test(m.from)||
       !Number.isSafeInteger(m.ts)||typeof m.name!=="string"||!m.name.trim()||m.name.length>12)return;
    const prev=seenVisit.get(m.from),now=Date.now();
    if(prev&&(prev.ts>=m.ts||now-prev.at<200&&m.name===prev.name))return;
    visitBudget--;seenVisit.set(m.from,{ts:m.ts,at:now,name:m.name});
    pendingVisits.set(m.from,{id:m.from,name:m.name});
  }
  async function flushVisits(){
    if(writing)await writing;
    if(writing||!pendingVisits.size)return;
    const batch=[...pendingVisits.values()];pendingVisits.clear();
    writing=window.recordVisits(batch);
    try{await writing}catch(e){
      for(const row of batch)if(!pendingVisits.has(row.id)&&pendingVisits.size<256)pendingVisits.set(row.id,row);
      throw e;
    }finally{writing=null}
  }
  async function roster(m){
    const now=Date.now(),{filter="all",search=""}=m;
    if(pageBudget<=0||typeof m.request!=="string"||!/^[a-f0-9]{32}$/.test(m.request)||
       !["all","online","offline"].includes(filter)||typeof search!=="string"||search.length>24||
       !Number.isSafeInteger(m.page)||m.page<0||m.page>1000000||now-(requested.get(m.from)||0)<500)return;
    requested.set(m.from,now);pageBudget--;
    await flushVisits();
    const known=Array.isArray(m.knownPhotos)?m.knownPhotos.slice(0,20).filter(v=>typeof v==="string"&&v.length===20):[];
    const result=await window.visitPage(m.from,m.page,filter,search,known);
    if(result)await signed("text/"+m.from,JSON.stringify({kind:"roster",request:m.request,...result}));
  }
  // Public thumbnails are separate from gameplay and the 5-second presence packets.
  function portrait(m,now){
    if(!photoBudget||!Number.isSafeInteger(m.ts)||m.ts<=(photoUpdates.get(m.from)?.ts||0))return;
    const avatar=m.avatar;
    if(avatar!==null&&!(typeof avatar==="string"&&avatar.length<=1800&&
      /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(avatar)))return;
    photoBudget--;photoUpdates.set(m.from,{ts:m.ts,at:now});
    window.visitPortrait(m.from,avatar).then(author=>{
      if(author&&photoUpdates.get(m.from)?.ts===m.ts)
        return signed("text/all",JSON.stringify({kind:"portrait",from:m.from,avatar,ts:now}));
    }).catch(()=>console.error("chat portrait unavailable"));
  }
  async function chatPage(m,now){
    const {before=0,request=""}=m;
    if(historyBudget<=0||!Number.isSafeInteger(before)||before<0||
       typeof request!=="string"||(request?!/^[a-f0-9]{32}$/.test(request):before!==0))return;
    // A single request can arrive via all three brokers. Legacy clients omit the token.
    const token=m.from+":"+request;
    if(recent.has(token))return;
    recent.set(token,now);historyBudget--;
    const page=await window.chatPage(before);
    if(!page)return;
    const known=new Set(!request&&Array.isArray(m.known)?m.known.slice(-20):[]);
    const avatars=[];
    const messages=page.messages.filter(h=>!known.has(h.id)).map(({avatar,...msg})=>{
      if(avatar){
        let index=avatars.indexOf(avatar);
        if(index<0)index=avatars.push(avatar)-1;
        msg.avatar=index;
      }
      return msg;
    });
    // An empty page is still an acknowledgement, including after a restart.
    await signed("text/"+m.from,JSON.stringify({kind:"history",request,before,more:page.more,
      messages,avatars,to:m.from,ts:now}));
  }
  async function ranks(m,now){
    const {board,page,request}=m;
    if(rankBudget<=0||!["hide","kill","adventure"].includes(board)||!Number.isSafeInteger(page)||page<0||page>1000000||
       typeof request!=="string"||!/^[a-f0-9]{32}$/.test(request))return;
    const token="rank:"+m.from+":"+request;
    if(recent.has(token))return;
    recent.set(token,now);rankBudget--;
    const viewer=board==="adventure"&&typeof m.name==="string"&&m.name.length<=12?m.name:"";
    const result=await window.scorePage(board,page,viewer);
    if(result)await signed("text/"+m.from,JSON.stringify({kind:"rankPage",request,result}));
  }
  async function finishScores(code,m){
    // Only the local simulation's private port may commit a round, never a client request.
    if(!m.round||!m.rows)return;
    const room=rooms.get(code);
    if(m.detail)for(const p of m.detail.players)p.token=room.people.get(p.id)?.profile;
    if(await window.recordScores(code+":"+m.round,m.rows,m.detail)&&m.rows.length){
      await signed("text/all",JSON.stringify({kind:"rankChanged",board:m.rows[0].hides?"hide":"kill",revision:A.random()}));
    }
  }
  async function postChat(m,now){
    if(chatBudget<=0||typeof m.id!=="string"||!/^[a-z0-9_-]{1,110}$/i.test(m.id)||
       typeof m.text!=="string"||!m.text.trim()||now-(posted.get(m.id)||0)<2500)return;
    const clean=(s,n)=>s.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,n).toWellFormed();
    const text=clean(m.text,120);
    if(!text)return;
    chatBudget--;posted.set(m.id,now);
    const name=typeof m.name==="string"&&clean(m.name,12)||"玩家";
    const avatar=typeof m.avatar==="string"&&m.avatar.length<=1800?m.avatar:null;
    const result=await window.saveChat({kind:"msg",from:m.from,id:m.id,name,text,ts:now,avatar});
    if(!result||result.message.from!==m.from)return;
    const msg=result.message;
    // Retry acknowledgements go only to the original sender, not the whole lobby.
    await signed(result.inserted?"text/all":"text/"+m.from,JSON.stringify(msg));
  }
  function chat(bytes){
    if(bytes.length>44000)return;
    let m;try{m=JSON.parse(dec.decode(bytes))}catch{return}
    if(!m||typeof m.from!=="string"||!/^[a-zA-Z0-9_-]{1,64}$/.test(m.from))return;
    const now=Date.now();
    if(m.kind==="rosterReq"){roster(m).catch(()=>{});return}
    if(m.kind==="rankReq"){ranks(m,now).catch(()=>console.error("rank read unavailable"));return}
    if(m.kind==="portrait"){portrait(m,now);return}
    if(m.kind==="historyReq")chatPage(m,now).catch(()=>console.error("chat read unavailable"));
    if(m.kind==="msg")postChat(m,now).catch(()=>console.error("chat write unavailable"));
  }
  async function announce(updated=false){
    const now=Date.now();
    const full=now-lastFull>9000;
    if(full)lastFull=now;
    const list=[];
    for(const r of rooms.values()){
      const entry=r.api?.listing(true);
      if(!entry)continue;
      // Map and team edits keep the same photos. Refresh on a change and
      // periodically for new viewers, without resending other rooms' photos.
      const prev=r.announced;
      const photos=full||!prev||updated&&(prev.phase!==entry.phase||
        prev.members.length!==entry.members.length||entry.members.some((m,i)=>{
          const old=prev.members[i];
          return old.slot!==m.slot||old.name!==m.name||old.avatar!==m.avatar;
        }));
      if(photos)r.announced=entry;
      list.push(photos?entry:r.api.listing(false));
    }
    const directory={ts:now,pub:key.pub,rooms:list,limit,runs:runs.listing(),runRules:runs.rules};
    let content=JSON.stringify(directory);
    if(enc.encode(content).length>45000){
      for(let i=0;i<list.length;i++)list[i]=rooms.get(list[i].code).api.listing(false);
      content=JSON.stringify(directory);
    }
    await signed("rooms",content);
  }
  function detach(c,leave){
    if(links.get(c.id)!==c)return;
    links.delete(c.id);window.siegeDesk.leave(c);runs.leave(c);
    if(c.room&&c.room.people.get(c.player)===c){
      const r=c.room;r.people.delete(c.player);
      if(leave)r.api.remove(c.player);
      if(!r.people.size)r.emptySince=Date.now();
      change();
    }
    c.close();
  }
  function dispose(r){
    r.frame.onload=r.frame.onerror=null;
    r.port.close();
    r.frame.remove();
  }
  function destroy(r){
    if(rooms.get(r.code)!==r)return;
    rooms.delete(r.code);
    for(const c of r.people.values())detach(c,false);
    dispose(r);change();refill();
  }
  function refill(delay=1500){
    if(refillTimer||spare||rooms.size>=limit)return;
    refillTimer=setTimeout(async()=>{
      refillTimer=null;
      if(spare||rooms.size>=limit)return;
      if([...rooms.values()].some(r=>!r.api)){refill();return}
      const r=spare=prepareRoom();
      const ready=await r.ready;
      if(!ready&&spare===r){
        spare=null;dispose(r);refill(3500);
      }
    },delay);
  }
  function discardStale(){
    if(!spare?.api||Date.now()-spare.pulse<6500)return;
    startup.failures++;startup.lastFailure="heartbeat";
    dispose(spare);spare=null;
  }
  function prepareRoom(){
    const started=performance.now();
    let code;
    do{code=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000)}while(rooms.has(code)||runs.has(code));
    const frame=document.createElement("iframe");
    const room={code,frame,people:new Map(),tokens:new Map(),emptySince:Date.now(),serial:Promise.resolve()};
    // Each engine has a separate renderer process. Heavy map setup in one room
    // must not block any other room, the encrypted links or their timers.
    const origin="https://duomaomao-"+code+".test",channel=new MessageChannel(),port=room.port=channel.port1;
    const post=(type,...args)=>port.postMessage({type,args});
    room.ready=new Promise(ok=>{
      let timeout,settled=false,deadline=Infinity;
      const fail=stage=>{
        if(settled)return;
        settled=true;clearTimeout(timeout);
        startup.failures++;startup.lastFailure=stage;
        ok(false);
      };
      let loaded=false;
      room.limitWait=ms=>{
        deadline=Math.min(deadline,performance.now()+ms);
        clearTimeout(timeout);
        timeout=setTimeout(()=>fail(loaded?"handshake":"load"),Math.max(0,deadline-performance.now()));
      };
      room.limitWait(15000);
      let status,listing,check;
      port.onmessage=({data:m})=>{
        if(m.type==="ready"){
          if(settled)return;
          settled=true;room.pulse=Date.now();
          clearTimeout(timeout);
          startup.prepared++;startup.lastReadyMs=Math.round(performance.now()-started);
          room.api={
            status:()=>status,listing:full=>full?listing:listing&&{...listing,withAvatars:false,members:listing.members.map(p=>({...p,avatar:null}))},
            remove:id=>post("remove",id),sync:id=>post("sync",id),repeat:id=>post("repeat",id),packet:(id,d,direct)=>post("packet",id,d,direct),resume:id=>post("resume",id),
            check:(...args)=>new Promise(resolve=>{
              const t=setTimeout(()=>resolve(null),room.opening?1500:7500);
              check=v=>{clearTimeout(t);resolve(v)};post("check",...args);
            }),
            join:(...args)=>post("join",...args)
          };
          ok(true);return;
        }
        if(m.type==="check"){check?.(m.value);return}
        if(m.type==="evict"){
          const c=room.people.get(m.id);
          if(!c)return;
          // Stop all room traffic now. Leave time for the encrypted notice to flush.
          room.people.delete(m.id);
          if(!room.people.size)room.emptySince=Date.now();
          c.room=null;
          reject(c,m.reason);
          change();
          return;
        }
        if(m.type==="scores"){
          if(rooms.get(code)===room)finishScores(code,m).catch(()=>console.error("rank write unavailable"));
          return;
        }
        if(m.type==="snapshot"){
          if(m.status.phase==="end"&&status?.phase!=="end"){
            results.push({time:Date.now(),mode:m.status.mode,score:m.status.score});
            if(results.length>20)results.shift();
          }
          room.pulse=Date.now();
          status=m.status;if(m.updated){listing=m.listing;if(rooms.get(code)===room)change()}return;
        }
        if(m.type==="send")for(const [id,c] of room.people){
          if((!m.to||id===m.to)&&id!==m.except)c.send(m.packet,m.motion);
        }
      };
      frame.onerror=()=>fail("navigation");
      frame.onload=()=>{
        if(settled||loaded)return;
        loaded=true;
        try{frame.contentWindow.postMessage({code},origin,[channel.port2])}
        catch{fail("handshake");return}
        // An empty/error document can fire load without a working room script.
        room.limitWait(1200);
      };
      frame.src=origin+"/";document.body.append(frame);
    });
    return room;
  }
  async function create(c,req,token){
    const began=performance.now();
    // Never retry a join as a create, or have two active frames for a request.
    for(let attempt=0;attempt<2;attempt++){
      if(c.closed)return;
      if(rooms.size>=limit)return reject(c,"伺服器房間已滿，請稍後再試");
      discardStale();
      const r=spare||prepareRoom();
      spare=null;
      const warm=!!r.api;
      r.opening=true;rooms.set(r.code,r);
      // Bound two cold starts and the first seat checks within the phone's 19 s wait.
      if(!warm)r.limitWait(6500);
      const ready=await r.ready;
      if(rooms.get(r.code)!==r)return;
      if(ready&&!c.closed){
        const seated=await seat(r,c,req,token);
        if(seated){
          r.opening=false;
          startup.lastSeatMs=Math.round(performance.now()-began);
          if(warm)startup.warmHits++;
          refill();return;
        }
        if(seated!==false){destroy(r);return}
        startup.failures++;startup.lastFailure="seat";
      }
      destroy(r);
      if(c.closed)return;
      if(attempt===0)startup.retries++;
    }
    reject(c,"房間暫時無法啟動，請再試一次。");
  }
  const reply=(c,msg)=>c.send(JSON.stringify({from:"~pc",msg}));
  function reject(c,reason){
    reply(c,{type:"reject",reason});
    setTimeout(()=>detach(c,false),2000);
  }
  async function register(c,req){
    if(c.registering||c.closed)return;
    c.registering=true;
    const token=req.pass;
    if(!/^[a-f0-9]{32}$/.test(token)||typeof req.name!=="string")return reject(c,"連線資料錯誤");
    if(typeof req.profile==="string"&&/^[a-f0-9]{32}$/.test(req.profile))c.profile=req.profile;
    if(!req.code)return create(c,req,token);
    const r=rooms.get(req.code);
    if(!r||r.opening)return reject(c,"房間已結束或房號錯誤");
    return r.serial=r.serial.catch(()=>{}).then(()=>seat(r,c,req,token));
  }
  async function seat(r,c,req,token){
    if(c.closed||rooms.get(r.code)!==r)return;
    const id=r.tokens.get(token)||"u"+A.random().slice(0,15);
    // The saved map slots now refer to new terrain. Both sides need the same colliders.
    const currentFields=req.battleMaps===2;
    const chronoMap=req.chronoMap===1;
    const weaponKit=req.weaponKit===1?1:0;
    const problem=await r.api.check(id,req.name,currentFields,chronoMap,weaponKit);
    if(c.closed||rooms.get(r.code)!==r)return;
    if(problem===null)return r.opening?false:reject(c,"伺服器忙碌中，請稍後再試");
    if(problem)return reject(c,problem);
    const prev=r.people.get(id);
    if(prev)detach(prev,false);
    c.room=r;c.player=id;c.weaponKit=weaponKit;r.people.set(id,c);r.tokens.set(token,id);
    // Only a creator chooses the game. Joining or reconnecting must never
    // overwrite the room with the selection on that phone's home screen.
    const game=req.game==="battle"||req.game==="hide"?req.game:null;
    const opening=req.code?null:{battle:game?game==="battle":req.battle===true,locked:!!game,shuffleMap:req.shuffleMap===true};
    r.api.join(id,req.name,req.avatar,req.code?null:req.map,currentFields,req.delta===1,req.warm===1,opening,chronoMap,weaponKit);
    change();
    c.last=Date.now();
    offerDirect(c,c.last);
    return true;
  }
  // Start negotiation as soon as this phone has a seat. The lobby and
  // gameplay stay usable over the relay while a direct path is established.
  function offerDirect(c,now){
    c.nextOffer=now+((c.tries=(c.tries||0)+1)<4?8500:25000);
    c.negotiate("start").catch(()=>{});
  }
  // Rebind only an existing seat with its secret. No public nickname lookup,
  // no leave/join, no role or preparation reset, no creation on timeout.
  function resume(c,req){
    const room=rooms.get(req.code),id=room?.tokens.get(req.pass),old=room?.people.get(id);
    if(!old||old.closed||old.player!==req.player||!id||old.weaponKit===1&&req.weaponKit!==1){
      c.relay(JSON.stringify({resumed:false}));return;
    }
    c.profile=old.profile;c.weaponKit=old.weaponKit;
    detach(old,false);
    c.player=id;c.room=room;room.people.set(id,c);
    c.relay(JSON.stringify({resumed:true}));
    room.api.resume(id);offerDirect(c,Date.now());
  }
  let profileBudget=12,adventureNotice;
  async function profileRequest(c,req){
    if(c.profileUsed||profileBudget<=0)return;
    c.profileUsed=true;profileBudget--;
    try{
      const {result,adventureChanged}=await window.privateProfile(req.token,req.op,req.slot,req.art);
      // Coalesce concurrent clears. Only the board revision is public.
      if(adventureChanged&&!adventureNotice)adventureNotice=setTimeout(()=>{
        adventureNotice=null;
        signed("text/all",JSON.stringify({kind:"rankChanged",board:"adventure",revision:A.random()}))
          .catch(()=>console.error("rank notification unavailable"));
      },500);
      if(!c.closed)c.relay(JSON.stringify({profileResult:result}));
    }finally{setTimeout(()=>{if(!c.room)detach(c,false)},2500)}
  }
  function handle(c,data){
    if(c.closed)return;
    const now=Date.now();
    if(now-c.since>=1000){c.since=now;c.count=c.bytes=0}
    c.count++;c.bytes+=data.length;
    if(c.count>110||c.bytes>650000)return;
    if(!c.room){
      if(typeof data!=="string"||data.length>361000)return;
      const req=JSON.parse(data);
      if(!req||typeof req!=="object")return;
      // A private run claims its own link. Do not let a later packet reuse
      // the same challenge to sit in a normal room or request profile data.
      if(c.runOnly||c.challenge&&req.run===c.challenge){
        // Only a seated runner may submit one full six-part drawing.
        if(!c.challenge||req.run!==c.challenge||(data.length>1024&&!(c.runner&&req.op==="art"))||
          c.profileUsed||c.hero||c.busy||c.colorBusy||c.registering)return;
        c.runOnly=true;
        runs.handle(c,req);
        return;
      }
      if(c.challenge&&req.profileRequest===c.challenge){
        profileRequest(c,req).catch(()=>console.error("private profile unavailable"));return;
      }
      if(data.length>43000||c.profileUsed)return;
      if(c.challenge&&req.resume===c.challenge){resume(c,req);return}
      if(req.color===c.challenge&&c.challenge){window.colorDesk.handle(c,req);return}
      if(req.siege===c.challenge){window.siegeDesk.handle(c,req).catch(console.error);return}
      if(req.join===c.challenge)register(c,req).catch(e=>{console.error("join",String(e));detach(c,true)});
      return;
    }
    if(typeof data==="string"&&data.startsWith('{"join":')&&JSON.parse(data).join===c.challenge){
      if(now-(c.ackAt||0)>1300){
        c.ackAt=now;c.room.api.repeat(c.player);
      }
      return;
    }
    if(typeof data==="string"&&data.startsWith('{"resume":')&&JSON.parse(data).resume===c.challenge){
      c.relay(JSON.stringify({resumed:true}));return;
    }
    if(data==="leave"){detach(c,true);return}
    if(data==="resync"){if(now-(c.resynced||0)>1500){c.resynced=now;c.room.api.sync(c.player)}return}
    if(c.room.people.get(c.player)===c)c.room.api.packet(c.player,data,c.direct());
  }
  async function inbound(ws,id,bytes){
    if(!/^[a-f0-9]{32}\/[a-f0-9]{32}$/.test(id))return;
    let c=links.get(id);
    if(bytes.length!==89||bytes[0]!==254){
      if(c instanceof A.Link)c.receive(bytes,ws);
      return;
    }
    if(links.has(id)){
      if(c&&!c.room&&c.challenge&&Date.now()-(c.challengeAt||0)>850){
        c.challengeAt=Date.now();c.via=ws;c.relay(JSON.stringify({challenge:c.challenge}));
      }
      return;
    }
    if(links.size>=limit*8+32||budget<=0)return;
    budget--;
    const pub=dec.decode(bytes.subarray(1));
    links.set(id,null);
    try{
      const session=await A.derive(key,pub);
      c=new A.Link(true,id,session,(packet,motion)=>{
        const target=c.via?._mpReady?c.via:routes.find(w=>w._mpReady);
        if(motion&&target?.bufferedAmount>48000)return;
        send(target,"out/"+id,packet);
      },data=>handle(c,data));
      Object.assign(c,{via:ws,challenge:A.random(),challengeAt:Date.now(),since:Date.now(),count:0,bytes:0});
      links.set(id,c);c.relay(JSON.stringify({challenge:c.challenge}));
    }catch{links.delete(id)}
  }
  function text(s){const u=enc.encode(s);return [u.length>>8,u.length&255,...u]}
  function mqtt(idx){
    const ws=routes[idx]=new WebSocket(brokers[idx],"mqtt");
    let pending=new Uint8Array(),last=Date.now();
    const packet=(tag,data)=>ws.send(new Uint8Array([tag,data.length,...data]));
    ws.binaryType="arraybuffer";
    ws.onopen=()=>packet(16,[...text("MQTT"),4,2,0,35,...text("pc"+A.random().slice(0,18))]);
    ws.onmessage=e=>{
      last=Date.now();
      const more=new Uint8Array(e.data);
      if(pending.length+more.length>2000000){ws.close();return}
      if(pending.length){
        const all=new Uint8Array(pending.length+more.length);
        all.set(pending);all.set(more,pending.length);pending=all;
      }else pending=more;
      while(pending.length>=2){
        let n=0,p=1,b;
        do{if(p>4){ws.close();return}if(p>=pending.length)return;b=pending[p];n+=(b&127)*128**(p-1);p++}while(b&128);
        if(pending.length<p+n)return;
        const tag=pending[0]>>4,data=pending.subarray(p,p+n);pending=pending.subarray(p+n);
        if(tag===2&&data[1]===0){
          packet(130,[0,1,...text(root+"in/+/+"),0]);
          packet(130,[0,2,...text(root+"post"),0]);
          if(presenceTopic)packet(130,[0,3,...text(presenceTopic),0]);
        }
        if(tag===9&&data[2]===0){ws._mpReady=true;change()}
        if(tag===3&&data.length>2){
          const len=data[0]*256+data[1],topic=dec.decode(data.subarray(2,2+len));
          if(topic.startsWith(root+"in/"))inbound(ws,topic.slice(root.length+3),data.subarray(2+len)).catch(()=>{});
          if(topic===presenceTopic)heartbeat(data.subarray(2+len));
          if(topic===root+"post")chat(data.subarray(2+len));
        }
      }
    };
    const keep=setInterval(()=>{
      if(Date.now()-last>41000)ws.close();
      else if(ws.readyState===1)packet(192,[]);
    },14000);
    ws.onerror=()=>{};
    ws.onclose=()=>{clearInterval(keep);ws._mpReady=false;setTimeout(()=>mqtt(idx),5000)};
  }
  brokers.forEach((_,i)=>mqtt(i));
  refill(0);
  setInterval(()=>{
    const now=Date.now();budget=Math.min(48,budget+8);
    visitBudget=Math.min(64,visitBudget+32);pageBudget=Math.min(12,pageBudget+6);
    for(const [id,v] of seenVisit)if(now-v.at>20000)seenVisit.delete(id);
    for(const [id,t] of requested)if(now-t>10000)requested.delete(id);
    if(pendingVisits.size)flushVisits().catch(()=>console.error("visit storage unavailable"));
    chatBudget=Math.min(16,chatBudget+4);
    photoBudget=Math.min(32,photoBudget+8);
    for(const [id,v] of photoUpdates)if(now-v.at>30000)photoUpdates.delete(id);
    for(const [id,t] of recent)if(now-t>10000)recent.delete(id);
    historyBudget=Math.min(16,historyBudget+6);
    rankBudget=Math.min(16,rankBudget+8);profileBudget=Math.min(12,profileBudget+4);
    for(const [id,t] of posted)if(now-t>3000)posted.delete(id);
    runs.tick(now);
    for(const c of links.values()){
      if(!c)continue;
      const timeout=c.room?90000:c.runner?.room.phase==="loading"?25000:16000;
      if(now-c.last>timeout){detach(c,true);continue}
      if((c.room||c.runner)&&!c.direct()&&now>=c.nextOffer&&now-c.last<8500)offerDirect(c,now);
    }
    discardStale();refill();
    for(const r of rooms.values()){
      if(!r.opening&&!r.people.size&&now-r.emptySince>18000)destroy(r);
    }
    if(++serial%2===0&&!scheduled)announce();
  },1000);
};
