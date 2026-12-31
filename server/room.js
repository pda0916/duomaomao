// Injected only in the local headless copy, in the same scope as the game rules.
// The PC owns simulation time but has no player slot, hitbox, points or input.
window.pcRoom=function(code,deliver,changed,reportScores,evict){
  const host="~pc";
  Object.assign(mp,{transport:"central",myId:host,hostId:host,isHost:true,hostReady:true,phase:"lobby",roomCode:code,welcomed:true});
  let ending=null,cycle=0,stepAt=performance.now(),maxDelay=0,lastMap=0;
  let editSeq=0,photoRev=0;
  let preparing=null,preparedThrough=0;
  let gameLocked=false;
  const warmPeers=new Set();
  const photosSeen=new Map();
  const lastRestore=new Map();
  const moveSeq=new Map();
  // Egress stream per slot plus one for room-wide batches. Reuse the
  // message id so private replies and coalescing don't count as losses.
  const moveFrames=new Uint32Array(16);
  // Rebase a player's movement cadence onto the server clock. A relay can
  // deliver several 75 ms steps in one burst. Never use the phone's clock
  // for match timers, damage, or comparing different players.
  function moveTime(prev,source,now){
    if(!prev)return now;
    // Two messages may arrive within a single millisecond. Retain an
    // unambiguous ordering even after coalescing or switching routes.
    const next=Math.max(now,prev.tick+1);
    if(!Number.isSafeInteger(source)||!Number.isSafeInteger(prev.source))return next;
    const elapsed=source-prev.source;
    const target=prev.tick+elapsed;
    if(elapsed>0&&elapsed<=1200&&Math.abs(target-now)<=250)return target;
    return next;
  }
  const player=id=>mp.players.find(p=>p.id===id);
  const leader=()=>mp.players.find(p=>p.host&&!p.bot);
  // Private room snapshot only. Use actual time, not the simulation's capped dt.
  // No allocations in the tick. Summarize the last ~3 s at snapshot time.
  const tickMs=25,gaps=new Float32Array(120),work=new Float32Array(gaps.length);
  let ticks=0;
  function cadence(){
    if(!ticks)return null;
    const n=Math.min(ticks,gaps.length),p95=Math.ceil(n*.95)-1;
    const gap=gaps.slice(0,n).sort(),cost=work.slice(0,n).sort();
    const round=ms=>Math.round(ms*10)/10;
    const span=gap.reduce((a,b)=>a+b,0);
    return {targetHz:1000/tickMs,hz:span?round(1000*n/span):null,samples:n,
      gapP95Ms:round(gap[p95]),gapMaxMs:round(gap[n-1]),
      workP95Ms:round(cost[p95]),workMaxMs:round(cost[n-1]),
      heapMiB:performance.memory?round(performance.memory.usedJSHeapSize/1048576):null};
  }
  const status=()=>({phase:mp.phase,mode:mp.battle?"battle":"hide",people:mp.players.filter(p=>!p.bot).length,bots:mp.players.filter(p=>p.bot).length,maxDelay:Math.round(maxDelay),score:duel?.kills||Object.keys(mp.foundIds).length,cadence:cadence()});
  function listing(full){
    if(!leader())return null;
    const members=mp.players.map(p=>({name:p.name,slot:p.slot,seeker:mpIsSeekerId(p.id),bot:!!p.bot,avatar:full&&mp.phase==="lobby"?p.avatar:null}));
    return {code,hostId:host,hostName:leader().name,phase:ending?"lobby":mp.phase,players:members.length,members,withAvatars:full,
      battle:!!mp.battle,seekerName:mpSeekerNames().join("、"),ghostCount:mp.ghostCount,mapName:mpListingMapName()};
  }
  function send(m,to,except){
    mpStampTimerMsg(m);mpRoundMsg(m);
    if(m.type==="lobby"||m.type==="welcome")m={...m,editSeq,photoRev,preparedThrough,chronoMap:allChrono()?1:0,weaponKit:mpWeaponKitReady()?1:0};
    if(m.type==="clockPong"&&duel)m.throws=duel.throws;
    if(m.type==="lobby"||m.type==="welcome"||m.type==="start"||m.type==="end")changed();
    if(m.type==="timer"&&m.players)m={...m,players:m.players.map(({avatar,...rest})=>rest)};
    const env=mpEnvelope(m,except);
    if(!to&&(m.type==="state"||m.type==="battleMoves")){
      const slot=m.type==="battleMoves"?15:mp.lastStart?.wireIds?.indexOf(m.from);
      if(slot>=0&&slot<16)env.mid=host+"-"+(0xe0000000+slot*0x1000000+(++moveFrames[slot]&0xffffff));
    }
    env.cycle=cycle; // Compact binary frames already carry the round's unique wireAt.
    const packet=mpEncodePlay(env);
    deliver(packet,to,except,m.type==="state"||m.type==="battleMoves");
  }
  mpDirect=(id,m)=>send(m,id);
  mpBroadcast=(m,except)=>send(m,null,except);
  mpSend=()=>{};
  mpSaveSession=()=>{};
  mpPublishRoomListing=changed;
  mpStatus=(message,error)=>{if(error&&leader())send({type:"pcError",message},leader().id)};
  // Score the authoritative result once, never the end packet's retries.
  const emptyNet=()=>({samples:0,ms:0,peak:0,slow:0,reconnects:0});
  let network={direct:emptyNet(),relay:emptyNet()};
  function scoreRound(seekerWon){
    const round=mp.lastStart?.round,rows=[];
    if(!reportScores||!round||!G.multi||mp.soloBattle)return;
    function add(p,hides,kills){
      if(!p||p.bot||typeof p.name!=="string")return;
      const name=p.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim()
        .slice(0,12).toWellFormed().trimEnd();
      if(name)rows.push({name,hides,kills});
    }
    if(duel){
      // As with duelLeaders, a disconnection doesn't erase earned kills.
      for(const [id,kills] of Object.entries(duel.playerKills)){
        if(Number.isSafeInteger(kills)&&kills>0)add(player(id)||mp.awayPlayers[id],0,kills);
      }
    }else if(seekerWon===false&&mp.timeLeft===0&&mp.seekerIds.length){
      // A seeker leaving can also end a round in the hiders' favour.
      for(const p of mp.players){
        if(!mpIsSeekerId(p.id)&&!mp.foundIds[p.id])add(p,1,0);
      }
    }
    const players=mp.players.filter(p=>!p.bot).map(({id,name})=>{
      const ghost=mpIsSeekerId(id);
      return {id,name,role:duel?"battle":ghost?"seek":"hide",
        result:seekerWon==null?0:ghost===seekerWon?1:-1,
        kills:duel?.playerKills[id]||0,deaths:duel?.playerDeaths?.[id]||0,
        hides:Number(!duel&&!ghost&&seekerWon===false&&mp.timeLeft===0&&!mp.foundIds[id])};
    });
    reportScores(round,rows,{players,map:mpRoomMapName(),network});
    network={direct:emptyNet(),relay:emptyNet()};
  }
  mpOnEnd=seekerWon=>{
    if(ending)return;
    mp.phase=G.phase="end";
    // Keep the result for the 800 ms retry and the controller's result snapshot.
    // The room, connections, seats, captain and map all outlive this round.
    ending=new Promise(resolve=>setTimeout(resolve,1200));
    changed();
    ending.then(()=>{
      mpResetRoomRound();
      resetCommon();mpClearRemotes();
      G.mode=G.phase="menu";
      lastRestore.clear();moveSeq.clear();maxDelay=lastMap=ticks=0;
      ending=null;cycle++;
      if(!mp.seekerIds.length&&leader())mpSetSeekerIds([leader().id]);
      send(mpLobbyMsg());
    });
    scoreRound(seekerWon);
  };
  const modernMaps=new Set(),chronoPeers=new Set();
  const allChrono=()=>mp.players.every(p=>p.bot||chronoPeers.has(p.id));
  const updateChrono="這間使用小叮噹地圖，請重新整理遊戲再加入。";
  mp.deltaPeers=new Set();
  function compatibleMap(id){
    if(!mapAllowed(id,mp.battle))return false;
    if(id==="chronocat"&&!allChrono()){
      mpStatus("房內有人使用舊版，請先重新整理遊戲再選小叮噹。",true);
      return false;
    }
    if(!battleOnly(id)||mp.players.every(p=>p.bot||modernMaps.has(p.id)))return true;
    mpStatus("房內有人使用舊版，請先重新整理遊戲再選對戰專用地圖。",true);
    return false;
  }
  async function check(id,name,supportsMaps,chronoMap,weaponKit){
    if(ending)await ending;
    const warning=mpWeaponWarning(weaponKit);
    if(warning)return warning;
    if(currentBase==="chronocat"&&!chronoMap)return updateChrono;
    if(battleOnly(currentBase)&&!supportsMaps)return "這間使用對戰專用地圖，請重新整理遊戲再加入。";
    if(player(id))return "";
    if(preparing)return "房間正在準備開局，請稍後再加入。";
    if(mp.players.length>=8&&!mpLobbyBotSeat())return "房間已滿（最多 8 人）";
    if(mp.players.some(p=>p.name===name.slice(0,12))||Object.values(mp.awayPlayers).some(p=>p.id!==id&&p.name===name.slice(0,12)))return "暱稱已使用，請換一個暱稱";
    return "";
  }
  async function join(id,name,avatar,map,supportsMaps,supportsDelta,supportsWarm,opening,chronoMap,weaponKit){
    if(ending)await ending;
    const warning=mpWeaponWarning(weaponKit);
    if(warning){evict(id,warning);return}
    // The captain may have changed the map between the seat check and join.
    if(!chronoMap&&(currentBase==="chronocat"||map==="chronocat")){evict(id,updateChrono);return}
    // A check can finish just before the host presses Start.
    if(preparing&&!preparing.humans.has(id)){evict(id,"房間正在準備開局，請稍後再加入。");return}
    if(preparing)preparing.ready.delete(id);
    if(supportsWarm)warmPeers.add(id);else warmPeers.delete(id);
    // A new page starts its sequence at 1. Keep only its previous server time
    // so the first fresh move cannot be older than the one already displayed.
    const prior=moveSeq.get(id);
    if(prior)moveSeq.set(id,{seq:0,tick:prior.tick});
    // A returning player may be using another version of the page.
    if(supportsDelta)mp.deltaPeers.add(id);else mp.deltaPeers.delete(id);
    if(supportsMaps)modernMaps.add(id);else modernMaps.delete(id);
    if(chronoMap)chronoPeers.add(id);else chronoPeers.delete(id);
    photoRev++;
    if(!mp.players.length){
      if(opening){
        gameLocked=opening.locked;
        mp.battle=opening.battle;
        mp.shuffleMap=opening.shuffleMap;
      }
      if(mapAllowed(map,mp.battle)&&(supportsMaps||!battleOnly(map)))useHostMap(map);
      mpSetSeekerIds([id]);
    }
    const p=player(id);
    const captain=leader()?.id||id;
    mp.pcCaptain=captain;
    mpHostHello(id,p?.name||name.slice(0,12),false,avatar,2,weaponKit);
    // A new arrival already receives welcome, and mpHostHello updates the others.
    // On reconnect the other players still need any changed photo.
    if(p&&mp.phase==="lobby")send(mpLobbyMsg(),null,id);
    if(preparing)progress();
  }
  function sync(id){
    if(mp.phase==="lobby")send(mpLobbyMsg(),id);
    else if(mp.phase!=="end"){
      if(Date.now()-(lastRestore.get(id)||0)<1500)return;
      lastRestore.set(id,Date.now());
      const m=mpRejoinStartMsg(id,mp.lastStates[id],!!mp.foundIds[id],true);
      send(m,id);
    }
  }
  function repeat(id){
    if(!player(id)||ending)return;
    send({...mpLobbyMsg(),type:"welcome",myId:id,roomCode:code},id);
    if(G.multi)sync(id);
  }
  function remove(id,batch=false){
    if(!player(id))return;
    preparing?.humans.delete(id);
    preparing?.ready.delete(id);
    warmPeers.delete(id);
    moveSeq.delete(id);
    photosSeen.delete(id);modernMaps.delete(id);chronoPeers.delete(id);mp.deltaPeers.delete(id);
    const was=leader()?.id===id;
    if(was){
      const next=mp.players.find(p=>!p.bot&&p.id!==id);
      if(next)next.host=true;
      mp.pcCaptain=next?.id;
    }
    if(ending){
      mp.players=mp.players.filter(p=>p.id!==id);
      mpSetSeekerIds(mp.seekerIds.filter(v=>v!==id));
      delete mp.conns[id];changed();return;
    }
    mpPlayerLeft(id);
    if(duel&&mp.phase==="seekPhase")duelSendState({...duel.hp});
    if(mp.phase==="lobby"&&!mp.seekerIds.length&&leader()){mpSetSeekerIds([leader().id]);send(mpLobbyMsg())}
    changed();
    if(preparing&&!batch)advance();
  }
  // Keep the simulation in the lobby. Only the final acknowledgement may
  // create a round and its authoritative hide / battle countdown.
  function progress(to){
    const p=preparing;
    const {key,map,battle,humans,ready}=p;
    const waiting=p.warned?[...humans].filter(id=>!ready.has(id)).map(id=>player(id).name):undefined;
    if(!to)p.rev++;
    send({type:"pcPrepare",key,map,battle,total:humans.size,count:ready.size,rev:p.rev,waiting},to);
  }
  function finishPreparation(){
    clearTimeout(preparing.warning);
    clearTimeout(preparing.timer);
    preparedThrough=preparing.key;
    preparing=null;
  }
  function cancelPreparation(message){
    if(!preparing)return;
    finishPreparation();
    send({type:"pcCancel",key:preparedThrough,message});
  }
  function prepare(m){
    const humans=new Set(mp.players.filter(p=>!p.bot).map(p=>p.id));
    const outdated=[...humans].filter(id=>!warmPeers.has(id));
    if(outdated.length){
      const names=outdated.map(id=>player(id).name).join("、");
      send({type:"pcError",message:names+" 使用舊版，請重新整理遊戲後再加入房間。"});return;
    }
    if(m.preparedThrough!==preparedThrough){send(mpLobbyMsg());return}
    if(!compatibleMap(currentBase))return;
    if(!mp.seekerIds.length||!mp.players.some(p=>!mpIsSeekerId(p.id))){
      mpStatus("請確認地圖及雙方人員後再開始。",true);return;
    }
    const p=preparing={key:preparedThrough+1,map:currentBase,battle:!!mp.battle,humans,ready:new Set(),
      rev:0,warned:false,deadline:performance.now()+20000};
    p.warning=setTimeout(()=>{
      if(preparing!==p)return;
      p.warned=true;
      progress();
    },10000);
    p.timer=setTimeout(()=>expire(p),20000);
    progress();
  }
  function expire(p){
    if(preparing!==p)return;
    // Remove everyone in one pass before checking roles or starting the simulation.
    for(const id of [...p.humans]){
      if(p.ready.has(id))continue;
      evict(id,"準備超過 20 秒，已離開房間。");
      remove(id,true);
    }
    advance();
  }
  function advance(){
    const p=preparing;
    if(!p.humans.size||mp.players.length<2||!mp.seekerIds.length||!mp.players.some(v=>!mpIsSeekerId(v.id))){
      cancelPreparation("人數不足或隊伍不完整，請調整後再開始。");
      return;
    }
    if(p.ready.size<p.humans.size){progress();return}
    finishPreparation();
    mpHostStart();stepAt=performance.now();
  }
  function prepared(id,m){
    const p=preparing;
    if(!p||m.key!==p.key||!p.humans.has(id)||p.ready.has(id))return;
    if(performance.now()>=p.deadline){expire(p);return}
    if(m.loaded!==true)return;
    p.ready.add(id);
    advance();
  }
  function command(id,m){
    if(leader()?.id!==id||mp.phase!=="lobby")return;
    if(gameLocked&&m.op==="mode"){send(mpLobbyMsg(),id);return}
    if(preparing){
      // A repeated Start or a retry of edits included in Start is a no-op.
      if(m.op==="start"||m.op==="edit"&&Array.isArray(m.edits)&&m.edits.every(e=>e?.seq<=editSeq))return;
      cancelPreparation("房間設定已變更，請房主重新開始。");
    }
    if(m.op==="edit"||m.op==="start"&&m.edits){
      if(!Array.isArray(m.edits)||!m.edits.length||m.edits.length>32)return;
      // The newest request includes previous unacknowledged taps. Apply each only once.
      const before=editSeq;
      for(const e of m.edits){
        if(!Number.isSafeInteger(e?.seq)||e.seq<=editSeq)continue;
        if(e.seq!==editSeq+1)break;
        // Acknowledge stale mode edits too, so an older captain can still
        // change maps, assign teams and start after inheriting a locked room.
        if(e.op==="mode"?!gameLocked:e.op!=="map"||compatibleMap(e.value))lobbyEdit(mp,e);
        editSeq=e.seq;
      }
      // Only build the final choice, including when the last edit came with Start.
      const field=fieldByName(mp.mapName);
      if(field&&field.id!==currentBase)useHostMap(field.id);
      mp.players=mpDedupePlayers(mp.players);
      mpSetSeekerIds(mp.seekerIds);
      const update=mpLobbyMsg();
      // Keep quick edits on the small direct channel once everyone has the photos.
      if(mp.players.every(p=>p.bot||photosSeen.get(p.id)===photoRev)){
        update.keepPhotos=true;
        update.players=mp.players.map(({avatar,...p})=>p);
      }
      send(update,before===editSeq?id:null);
      if(m.op!=="start"||m.edits.at(-1)?.seq!==editSeq)return;
      if(m.edits.findLast(e=>e?.op==="map")?.value==="chronocat"&&currentBase!=="chronocat")return;
    }
    if(m.op==="mode"){duelChoice(m.value===true);renderMpPlayers();send(mpLobbyMsg())}
    if(m.op==="map"&&compatibleMap(m.value)&&Date.now()-lastMap>500){lastMap=Date.now();selectMap(m.value)}
    if(m.op==="add"&&mpValidSlot(m.value))mpAddBot(m.value);
    if(m.op==="remove"&&player(m.value)?.bot)mpRemoveBot(m.value);
    if(m.op==="seeker"&&player(m.value))mpSetSeeker(m.value);
    if(m.op==="start")prepare(m);
  }
  function packet(id,data,direct=false){
    if(!player(id)||ending)return;
    const env=typeof data==="string"?mpUnpackPlay(JSON.parse(data)):mpDecodeFrame(new Uint8Array(data));
    if(!env||env.from!==id||!env.msg)return;
    const m=env.msg;
    if(env.cycle!==undefined&&env.cycle!==cycle){
      // A missed lobby or start is repaired by the existing heartbeat.
      if(m.type==="ping")sync(id);
      return;
    }
    if(m.type==="avatar")photoRev++;
    if(m.photoRev===photoRev&&mp.phase==="lobby")photosSeen.set(id,photoRev);
    if(m.type==="pcCommand"){command(id,m);return}
    if(m.type==="pcPrepared"){prepared(id,m);return}
    if(m.type==="ping"||m.type==="avatar"){
      if(m.type==="ping"&&G.multi&&m.round===mp.lastStart?.round&&Number.isInteger(m.net)&&m.net>=0&&m.net<=10000){
        const n=network[direct?"direct":"relay"];
        n.samples++;n.ms+=m.net;n.peak=Math.max(n.peak,m.net);
        if(m.net>=150)n.slow++;
      }
      mpHostHandle(m,id);
      // Repair a lost preparation, reply or cancellation on the existing heartbeat.
      if(m.type==="ping"&&mp.phase==="lobby"){
        if(preparing){
          if(m.key!==preparing.key||m.count!==preparing.ready.size||preparing.warned&&m.prepRev!==preparing.rev)progress(id);
          if(typeof m.loaded==="boolean"){
            prepared(id,m);
            if(G.multi)return; // This ping started the round, it isn't a missed start.
          }
        }else if(m.key&&m.key<=preparedThrough){
          send({type:"pcCancel",key:preparedThrough,message:"本次準備已取消，請房主重新開始。"},id);
        }
      }
      if(m.type==="ping"&&mp.phase==="lobby"&&
         ((Number.isInteger(m.photoRev)&&m.photoRev!==photoRev)||(Number.isInteger(m.editSeq)&&m.editSeq<editSeq))){
        send(mpLobbyMsg(),id);
      }
      if(m.type==="ping"&&G.multi){
        if(m.round!==mp.lastStart?.round)sync(id);
        else if(duel&&Number.isInteger(m.seats)&&m.seats!==pcSeatMask()&&Date.now()-(lastRestore.get(id)||0)>1500){
          // A lost leave notification must not leave a stale captain. No photos on repair.
          lastRestore.set(id,Date.now());
          const update=mpLobbyMsg();
          update.players=mp.players.map(({avatar,...p})=>p);
          update.keepPhotos=true;
          send(update,id);
        }
      }
      return;
    }
    if(!G.multi||!["state","battleSwing","battleThrow","paint","swing","whistle","foundClaim"].includes(m.type))return;
    if(m.type==="state"){
      if(![m.x,m.y,m.z,m.face].every(Number.isFinite)||Math.abs(m.x)>ROOM.x+.5||Math.abs(m.z)>ROOM.z+.5||m.y<-.5||m.y>ROOM.h+3)return;
      // Only compare sequence numbers within one player's connection.
      const now=Date.now(),source=m.tick;
      m.tick=now;
      if(typeof env.mid==="string"&&env.mid.startsWith(id+"-")){
        const seq=Number(env.mid.slice(id.length+1));
        if(Number.isInteger(seq)&&seq>0&&seq<=0xffffffff){
          const prev=moveSeq.get(id);
          if(prev&&seq<=prev.seq)return;
          m.tick=moveTime(prev,source,now);
          moveSeq.set(id,{seq,source,tick:m.tick});
        }
      }
      m.found=!!mp.foundIds[id];m.packed=true;
      delete m.name;delete m.role;delete m.seekerId;delete m.seekerIds;delete m.camo;
    }
    if(m.type==="battleSwing"&&![m.face,m.pitch,m.seq].every(Number.isFinite))return;
    if(m.type==="battleThrow"&&![m.face,m.range,m.n].every(Number.isFinite))return;
    if(m.type==="foundClaim"&&!player(m.targetId))return;
    if(m.type==="whistle"){
      if(!Number.isFinite(m.x)||!Number.isFinite(m.z)||Math.abs(m.x)>ROOM.x+1||Math.abs(m.z)>ROOM.z+1)return;
    }
    if(m.type==="paint"){
      if(!m.parts||typeof m.parts!=="object")return;
      for(const [k,v] of Object.entries(m.parts)){
        // 舊頁面仍會附上獨立的手掌與腳掌，略過這四張，保留同封包的六個部位。
        if(/^(?:hand|foot)[LR]$/.test(k)){delete m.parts[k];continue}
        if(!Object.hasOwn(paintParts,k)||typeof v!=="string"||v.length>190000)return;
        if(!SOLID_CAMO.test(v)&&!/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v))return;
      }
    }
    m.direct=false;m.from=id;
    mpHostHandle(m,id);
  }
  setInterval(()=>{
    const now=performance.now(),elapsed=now-stepAt;stepAt=now;
    if(!G.multi||ending)return;
    const dt=Math.min(.09,elapsed/1000);
    maxDelay=Math.max(maxDelay,elapsed);
    tickTasks(dt);
    if(duel)duelTick(dt);else mpUpdateTimers(dt);
    if(!ending){mpUpdateRemotes(dt);updateParticles(dt)}
    const slot=ticks++%gaps.length;
    gaps[slot]=elapsed;
    work[slot]=performance.now()-now;
  },tickMs);
  return {join,check,packet,sync,repeat,remove,status,listing,resume(id){
    if(!player(id)||ending)return;
    if(G.multi)network.relay.reconnects++;
    lastRestore.delete(id);sync(id);
  }};
};
window.addEventListener("message",event=>{
  if(!window.gameReady||event.source!==parent||event.origin!=="https://localhost"||!event.ports.length)return;
  const port=event.ports[0];
  let dirty=true;
  const api=window.pcRoom(event.data.code,(packet,to,except,motion)=>{
    port.postMessage({type:"send",packet,to,except,motion});
  },()=>{dirty=true},(round,rows,detail)=>port.postMessage({type:"scores",round,rows,detail}),
    (id,reason)=>port.postMessage({type:"evict",id,reason}));
  port.onmessage=async({data:{type,args}})=>{
    try{
      if(type==="check")port.postMessage({type,value:await api.check(...args)});
      else if(type==="join")await api.join(...args);
      else if(["remove","sync","repeat","packet","resume"].includes(type))api[type](...args);
    }catch(err){console.error("room operation",type,err.message)}
  };
  port.postMessage({type:"ready"});
  let next=0;
  setInterval(()=>{
    if(!dirty&&Date.now()<next)return;
    port.postMessage({type:"snapshot",status:api.status(),updated:dirty,listing:dirty?api.listing(true):null});
    next=Date.now()+1000;dirty=false;
  },100);
});
