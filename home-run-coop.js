// Shared by server rooms and direct Wi-Fi rooms. The desk coordinates
// teammates, shared enemies and finish order. Each phone runs its own physics.
(()=>{
  "use strict";
  if(window.RunCrew)return;
  const sheet=$("runMode"),panel=$("runOnline"),info=$("runTeamInfo"),key="homeRun.team.highest";
  const refresh=$("runRefresh");
  const stagePicker='<button type="button" id="runStage" class="soloMapChange" aria-expanded="false" aria-controls="runStagePicker">'+
    '<img alt="" id="runStagePhoto"><span><b id="runStageName"></b><small id="runEnemies"></small></span><span id="runStageAction">換關卡</span></button>'+
    '<div id="runStagePicker" hidden role="group" aria-label="選擇起點關卡"></div>';
  const roomList='<section class="runFind"><div class="roomHeading"><span>加入房間 <b id="runRoomCount"></b></span></div>'+
    '<div id="runRoomList" aria-live="polite"></div></section>';
  let wifi=false,changingLevel=0,levelTimer;
  let link,room,course,friends,carry,entry,previous,transition=false,seq=0,lastPose=null;
  let timer,lastCommand=0,nextPose=0,repeatPose=0,started=0,settled=0,clock=0,followId;
  const received=new Map(),pendingKills=new Set(),pendingTakes=new Map();
  const rules=5,pendingHits=new Map();
  let bossHits=0,bossHP=Infinity;
  function status(value){$("runStatus").textContent=value}
  function owner(){return room&&room.me===room.host}
  function message(op,extra={},motion=false){
    link?.send({op,round:room?.round,...extra},motion);
  }
  function highest(){
    let n=1;
    try{
      const saved=Number(localStorage.getItem(key));
      if(Number.isInteger(saved)&&saved>0&&saved<=19)n=saved;
      for(let i=1;i<19;i++)if(JSON.parse(localStorage.getItem("homeRun.course."+i))?.won)n=Math.max(n,i+1);
    }catch{}
    return n;
  }
  function show(title){
    $("runModeTitle").textContent=title;
    $("runModes").hidden=true;panel.hidden=false;
    $("runHeader").hidden=!wifi;
    refresh.hidden=wifi&&!!link;
    if(wifi){
      $("runHeader").append(refresh);
      refresh.textContent="更新房間";
    }else{
      panel.querySelector(".roomHeading").append(refresh);
      refresh.innerHTML=$("mpRefreshRooms").innerHTML;
    }
    status("");
  }
  function hasInvite(target){
    return !!target&&/^[1-9]\d{3}$/.test(target.code)&&/^[a-f0-9]{16}$/.test(target.invite);
  }
  function refreshRooms(){
    if(panel.hidden||sheet.hidden||G.phase!=="menu"||(link&&(wifi||room?.phase!=="lobby")))return;
    const box=$("runRoomList");
    if(!box)return;
    const dir=wifi?RunWifi.directory():campaignTransport.directory();
    const live=dir&&Date.now()-dir.at<10500;
    const list=live&&Array.isArray(dir.runs)?dir.runs:[];
    const signature=(live?JSON.stringify(list)+(wifi?RunWifi.hint():""):"waiting")+(room?.rev??"");
    if(box.dataset.list===signature)return;
    box.dataset.list=signature;
    const names=HomeRun.courseNames();
    const valid=list.filter(r=>r.code!==room?.code&&hasInvite(r)&&r.rules===rules&&
      Number.isInteger(r.level)&&names[r.level-1]&&Number.isInteger(r.players)&&r.players>0&&r.players<=4);
    valid.sort((a,b)=>(a.players===4)-(b.players===4)||a.code.localeCompare(b.code));
    $("runRoomCount").textContent=live||room?"（"+valid.filter(r=>r.players<4).length+"）":"";
    const rows=document.createDocumentFragment();
    // The directory can lag a join, a new host or a level change. Our actual
    // room snapshot is authoritative and must not create a duplicate link.
    if(room){
      const host=room.people.find(p=>p.id===room.host);
      rows.append(mpRoomCard({code:room.code,host:host?.name||"房主",map:names[room.level-1],
        mode:"1-"+room.level,players:room.people.length,capacity:4,thumbnail:HomeRun.courseThumb(room.level),
        action:"已加入",state:"mine",disabled:true}));
    }
    for(const item of valid){
      const full=item.players===4;
      const card=mpRoomCard({code:item.code,host:item.hostName||"房主",map:names[item.level-1],
        mode:"1-"+item.level,players:item.players,capacity:4,thumbnail:HomeRun.courseThumb(item.level),
        action:full?"已滿":"加入",state:full?"full":"join",disabled:full,href:full?"":roomInvite(item)});
      // Keep a real link for sharing and new tabs. Ordinary taps use the live connection.
      if(!full)card.onclick=e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.preventDefault();
        if(room){alert("請先離開目前的合作房間，再加入其他房間。");return}
        connect(false,item);
      };
      rows.append(card);
    }
    if(!valid.length&&!room){
      const hint=document.createElement("div");
      hint.className="runEmpty";
      hint.textContent=wifi?RunWifi.hint():live?"還沒有房間，朋友開房後會自動顯示。":"正在連線，等候房間列表…";
      rows.append(hint);
    }
    box.replaceChildren(rows);
  }
  function open(target,local=wifi){
    if(link)return;
    wifi=local;
    if(wifi){
      panel.innerHTML='<div class="runLine"><label for="runName">暱稱</label><input id="runName" maxlength="12" autocomplete="off" placeholder="輸入暱稱"></div>'+
        stagePicker+'<p class="runNote">2～4 人 · 同一個 Wi-Fi，連網搜尋房間</p>'+
        '<button class="runWide runPrimary" id="runCreate">建立合作房間</button>'+roomList;
      $("runName").value=$("mpName").value.trim();
    }else{
      panel.innerHTML='<button type="button" class="mpBtn" id="runCreate">建立房間</button>'+roomList+
        '<div class="runSetup">'+stagePicker+'</div>';
    }
    setupStage();
    $("runCreate").onclick=()=>connect(true);
    refresh.onclick=()=>{
      if(wifi)RunWifi.refresh();else campaignTransport.sync();
      if(room)message("sync");
      refreshRooms();
    };
    show(wifi?"Wi-Fi 合作":"多人合作");
    refreshRooms();
    if(hasInvite(target))connect(false,target);
    else if(target)status("邀請連結不完整，請從列表加入。");
  }
  function setupStage(){
    const names=HomeRun.courseNames(),stage=$("runStage"),picker=$("runStagePicker");
    function showStage(n){
      stage.value=String(n);
      $("runStageName").textContent="1-"+n+"　"+names[n-1];
      $("runStagePhoto").src=HomeRun.courseThumb(n);
      $("runEnemies").textContent=(!wifi&&!room?"開房關卡 · ":"")+runPatrolLabel(n);
    }
    function collapse(){
      stage.setAttribute("aria-expanded","false");
      picker.hidden=true;
      stage.focus({preventScroll:true});
      (room?stage:sheet).scrollIntoView({block:room?"nearest":"start"});
    }
    showStage(room?.level??runLobby.level);
    stage.disabled=!!room&&(!owner()||!room.canChangeLevel);
    if(stage.disabled){
      $("runStageAction").textContent=owner()?"目前關卡":"房主選擇";
      return;
    }
    $("runStageAction").textContent="換關卡";
    stage.onclick=()=>{
      if(!picker.hidden)return collapse();
      const choices=names.map((name,i)=>({
        id:i+1,name,thumb:HomeRun.courseThumb(i+1),badge:"1-"+(i+1),note:runPatrolLabel(i+1)
      }));
      picker.replaceChildren(mapChoiceGrid(choices,room?.level??runLobby.level,item=>{
        collapse();
        if(room){
          if(owner()&&room.phase==="lobby"&&room.level!==item.id){
            changingLevel=item.id;
            stage.disabled=$("runStart").disabled=true;
            $("runStageAction").textContent="切換中…";
            message("level",{level:item.id});
            // Do not start the old map while waiting for the server to confirm.
            clearTimeout(levelTimer);
            levelTimer=setTimeout(()=>{
              if(!changingLevel||room?.phase!=="lobby")return;
              changingLevel=0;
              message("sync");lobby();status("尚未確認關卡，請再選一次。");
            },4500);
          }
        }else{
          runLobby.level=item.id;
          showStage(item.id);
        }
      },"course"));
      picker.hidden=false;
      stage.setAttribute("aria-expanded","true");
      stage.scrollIntoView({block:"start"});
    };
    picker.onkeydown=e=>{
      if(e.key==="Escape"&&!picker.hidden){e.preventDefault();collapse()}
    };
  }
  function connect(host,target){
    if(link||mp.roomCode||pcSession||G.phase!=="menu")return;
    const input=$(wifi?"runName":"mpName"),name=input.value.trim();
    if(!name){status("請先輸入暱稱");input.focus();return}
    ensureAudio();
    input.blur();
    $("mpName").value=name;mpEnsureName();
    const level=runLobby.level;
    if(!wifi)input.readOnly=true;
    panel.hidden=true;refresh.hidden=true;
    status(host?"正在建立房間…":"正在加入合作房間…");
    const session=(wifi?RunWifi:RunLink).connect(m=>{
      if(session!==link)return;
      try{packet(m)}catch(e){console.error("Adventure room",e);leave("載入合作關卡失敗，請重新加入。")}
    },reason=>{if(session===link)leave(reason)});
    link=session;
    link.send(host?{op:"create",name,level,listed:true,rules}:{op:"join",name,code:target.code,invite:target.invite,rules});
    timer=setInterval(recover,1250);
  }
  function roomInvite(target){
    if(!hasInvite(target))return "";
    // Only the public room reference belongs in a shared URL. Never reuse
    // parameters from a previous invitation or the host's browser.
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set("run",target.code+"."+target.invite);
    if(wifi)url.searchParams.set("runWifi","1");
    url.searchParams.set("openExternalBrowser","1");
    url.searchParams.set("v",MP_VERSION);
    return url.href;
  }
  function setupSharing(){
    const url=roomInvite(room);
    const copy=$("runCopy"),share=$("runShare"),field=$("runLinkText");
    if(!url){copy.hidden=share.hidden=true;return}
    const canShare=typeof navigator.share==="function";
    share.hidden=!canShare;
    const label=canShare?"複製連結":"複製邀請連結";
    copy.textContent=label;
    if(!canShare)copy.classList.add("runPrimary");
    field.value=url;
    field.onclick=()=>field.select();
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(url);
        if(!copy.isConnected)return;
        field.hidden=true;
        status("");
        copy.textContent="已複製";
        setTimeout(()=>{copy.textContent=label},1800);
      }catch{
        if(!copy.isConnected)return;
        field.hidden=false;field.focus();field.select();
        status("長按上方連結即可複製。");
      }
    };
    share.onclick=async()=>{
      try{await navigator.share({title:"小白大冒險",text:wifi?"連上同一個 Wi-Fi，點連結一起闖關！":"點連結加入我的合作房間，一起闖關！",url})}
      catch(error){if(error.name!=="AbortError"&&copy.isConnected)copy.click()}
    };
  }
  function lobby(){
    const invite='<div class="runLine runInvite"><button class="runPrimary" id="runShare" hidden>分享邀請連結</button><button id="runCopy">複製連結</button></div>'+
      '<input id="runLinkText" readonly hidden aria-label="合作房邀請連結">';
    const controls='<button class="runWide runPrimary" id="runStart">開始闖關</button><button class="runWide" id="runLeave">離開房間</button>';
    if(wifi){
      panel.innerHTML=invite+'<div class="runRoomTitle"><span id="runStageName"></span><small id="runRoomCode"></small></div><div id="runPlayers"></div>'+controls;
      $("runStageName").textContent="1-"+room.level+"　"+HomeRun.courseNames()[room.level-1]+"　·　"+room.people.length+" / 4 人";
    }else{
      // Keep the picker and share controls under the same finger when a teammate joins.
      if(!$("runWaitingRoom")){
        panel.innerHTML='<button type="button" class="mpBtn" id="runCreate" disabled>已在房間 <span id="runRoomCode"></span></button>'+roomList+
          '<section id="runWaitingRoom">'+stagePicker+
          '<article class="gameBrief"><strong>小白大冒險</strong><div class="gameGoal"><b>2～4 人合作</b><span>跳上終點旗桿過關</span></div></article>'+
          '<div class="mpPlayersHead"><span>隊員 <b id="runSeats"></b></span></div><div id="runPlayers"></div>'+invite+controls+'</section>';
      }
      if(owner())runLobby.level=room.level;
      $("runSeats").textContent=room.people.length+" / 4";
      $("runPlayers").replaceChildren();
      setupStage();
      if(changingLevel){
        $("runStage").disabled=true;
        $("runStageAction").textContent="切換中…";
      }
    }
    $("runRoomCode").textContent=room.code;
    for(const {id,name} of room.people){
      const row=document.createElement("div");row.className="runPlayer";
      row.innerHTML="<i></i><b></b><span></span>";
      row.children[0].textContent=$("runPlayers").childElementCount+1;
      row.children[1].textContent=name+(id===room.me?"（你）":"");
      row.children[2].textContent=id===room.host?"房主":"";
      $("runPlayers").append(row);
    }
    const start=$("runStart");
    start.disabled=!owner()||room.people.length<2||!!changingLevel;
    start.textContent=changingLevel?"切換中…":!start.disabled?"開始闖關":owner()?"等待朋友加入…":"等待房主開始…";
    start.onclick=()=>{start.disabled=true;start.textContent="準備中…";command("start")};
    $("runLeave").onclick=()=>leave();
    setupSharing();
    if(wifi){
      const note=document.createElement("p");
      note.className="runNote";note.textContent="Wi-Fi 直連 · 房主離開後房間會關閉。";
      $("runPlayers").after(note);
    }
    show(wifi?"Wi-Fi 等待室":"合作等待室");
    if(!wifi)refreshRooms();
  }
  function command(op){
    if(!owner())return;
    if((op==="start"?room.phase!=="lobby":room.phase!=="result"))return;
    if(lastCommand&&performance.now()-lastCommand<650)return;
    lastCommand=performance.now();
    message(op);
  }
  function recover(){
    if(!room)return;
    if(room.phase==="loading"&&course&&course.prepared)message("ready");
    if(lastCommand&&performance.now()-lastCommand>1800){
      lastCommand=0;message("sync");
      if(room.phase==="lobby")lobby();
    }
    if(room.phase!=="play"||!course)return;
    if(course.waiting&&!room.out.includes(room.me)){
      if(course.fallen)message("out");
      else if(course.pole)message("win",{points:course.flagScore});
      message("sync");
    }
    if(pendingTakes.size&&!course.waiting){
      for(const request of pendingTakes.values())message("take",request);
    }
    if(!course.waiting)for(const hit of pendingHits.values())message("hit",hit);
    if(pendingKills.size&&!course.waiting){
      for(const index of pendingKills)message("kill",{index});
      message("sync");
    }
  }
  function infoLine(){
    if(!room||!course)return;
    info.hidden=false;
    if(!course.fallen){
      const alive=room.people.length-room.out.length;
      info.textContent=course.limited?"等隊友靠近":"合作 "+alive+"/"+room.people.length+"　·　"+room.code;
    }
  }
  function gone(id){
    if(!room.out.includes(id))room.out.push(id);
    if(id!==room.me)friends?.move(id,[0,0,0,0,16,0]);
    infoLine();
  }
  function hideFoe(index){
    pendingHits.delete(index+":1");pendingHits.delete(index+":2");
    const f=course?.foes[index];
    if(f?.obj.visible){
      f.obj.visible=false;
      burst(f.obj.position.clone(),[0x54ebff,0xffe7a2],10,.75);
    }
  }
  function hit(index,n){
    const event={index,n};
    pendingHits.set(index+":"+n,event);
    message("hit",event);
  }
  function damage(index,hp){
    if(!Number.isInteger(hp)||hp<0)return;
    if(index===-1){
      // A delayed packet or an older snapshot cannot heal a defeated boss.
      room.bossHP=Math.min(bossHP,hp);
      if(hp>=bossHP)return;
      bossHP=hp;
      if(!hp)for(const [key,event] of pendingHits)if(event.index===-1)pendingHits.delete(key);
      HomeRun.resolveBoss(hp);
    }else{
      const f=course.foes[index];
      if(!f?.armored)return;
      if(!hp)hideFoe(index);
      else f.cracked=Math.max(f.cracked||0,3-hp);
    }
  }
  function resolveTake({kind,index,id}){
    pendingTakes.delete(kind+":"+index);
    HomeRun.resolvePickup(kind,index,id===room.me);
  }
  function packet(m){
    if(m.type==="error"){
      if(m.fatal)return leave(m.message);
      if(G.phase==="menu")status(m.message);else showToast(m.message,1800);
      return;
    }
    if(m.type==="room"){
      if(m.rules!==rules)return leave("合作房間版本不同，請重新整理後再加入。");
      snapshot(m);return;
    }
    if(!room||m.round!==room.round||room.phase!=="play"||!friends)return;
    if(m.type==="move"){
      if(room.out.includes(m.id)||m.seq<=(received.get(m.id)??-1))return;
      received.set(m.id,m.seq);
      friends.move(m.id,m.pose);
    }else if(m.type==="shot")friends.shoot(m.id,m.from,m.dir);
    else if(m.type==="take")resolveTake(m);
    else if(m.type==="hit"){
      if(m.id===room.me)pendingHits.delete(m.index+":"+m.n);
      damage(m.index,m.hp);
    }
    else if(m.type==="kill")hideFoe(m.index);
    else if(m.type==="out")gone(m.id);
  }
  function prepare(m){
    settled=0;
    $("runLoadingName").textContent="1-"+m.level+"　"+HomeRun.courseNames()[m.level-1];
    if(!$("runReady").open)$("runReady").showModal();
    document.body.classList.add("runWaiting");
    previous=course?.previous??currentBase;
    if(course){
      resumePlay();HomeRun.exit(false);stopMapBgm();
      G.phase=G.mode="menu";
    }
    if(m.action==="next")entry=carry;
    else if(m.action!=="retry")entry=null;
    carry=null;
    HomeRun.start(m.level,entry,previous,api);
    if(!course)throw Error("Failed to load adventure");
    // Let the scene render once before confirming readiness to the desk.
    const active=course;
    if(m.phase==="loading")window.MapIntro?.wait(active,currentBase,"C",m.level);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(course===active&&room?.phase==="loading"){
        active.prepared=true;
        message("ready");
      }
    }));
  }
  function snapshot(m){
    const old=room;
    if(old&&(old.code!==m.code||old.rev>m.rev))return;
    const changed=old?.rev!==m.rev;
    room=m;
    if(changed)lastCommand=0;
    if(changingLevel&&(m.phase!=="lobby"||!owner()||m.level===changingLevel)){
      clearTimeout(levelTimer);
      changingLevel=0;
    }
    if(m.phase==="lobby"){
      if(course){
        transition=true;
        try{goMenu()}finally{transition=false}
      }
      if(changed)lobby();
      return;
    }
    if(!course||old?.round!==m.round){
      prepare(m);
      // A partially refreshed phone might still be running an older course.
      // Leave before acknowledging readiness if its finish gate disagrees.
      if(m.phase==="loading"&&(m.bossHP??0)!==(course.boss?.max??0))
        return leave("關卡資料版本不同，請重新整理網頁再加入。");
    }
    if(changed)friends.roster(m.people);
    for(const claim of m.taken)resolveTake(claim);
    if(m.bossHP!==undefined)damage(-1,m.bossHP);
    for(const [index,count] of m.cracked||[])damage(index,3-count);
    for(const index of m.killed){pendingKills.delete(index);hideFoe(index)}
    for(const id of m.out)gone(id);
    if(m.phase==="loading")return;
    window.MapIntro?.stop(course);
    document.body.classList.remove("runWaiting");
    if($("runReady").open)$("runReady").close();
    if(m.phase==="play"){
      if(old?.phase!=="play"||old.round!==m.round){
        started=performance.now()-1000*m.elapsed;
        course.waiting=false;
        lastT=performance.now();
      }
      // Periodic snapshots keep later patrols in step after backgrounding.
      const drift=performance.now()-started-m.elapsed*1000;
      if(Math.abs(drift)>350)started+=drift;
      if(changed)infoLine();
      if(old?.host!==m.host&&owner()&&old?.phase==="play")showToast("你已接任房主",1800);
    }else if(m.phase==="result"){
      if(settled!==m.round){
        settled=m.round;
        const name=m.people.find(p=>p.id===m.winner)?.name||"隊友";
        carry=HomeRun.teamResult(m.won,m.points,name);
        if(m.won)try{localStorage.setItem(key,String(Math.max(highest(),Math.min(19,m.level+1))))}catch{}
      }
      if(changed)resultButtons();
    }
  }
  function resultButtons(){
    const next=$("runNext");
    next.hidden=false;next.disabled=!owner();
    next.textContent=owner()?(room.won?(room.level===19?"下一輪　我家":"下一關　"+HomeRun.courseNames()[room.level]):"從第一關重來"):"等房主選擇下一步…";
    $("btnAgain").hidden=!owner()||!room.won;
    $("btnAgain").textContent="再玩本關";
    $("btnEndMenu").textContent="離開房間";
    $("runBackRoom").hidden=!owner();
    $("runBackRoom").onclick=()=>command("lobby");
  }
  function bind(r,coverLimit){
    course=r;
    friends=RunFriends.create({root:r.root,people:room.people,me:room.me,coverLimit});
    clock=seq=nextPose=repeatPose=0;lastPose=followId=null;
    received.clear();pendingKills.clear();pendingTakes.clear();
    bossHits=0;bossHP=Infinity;pendingHits.clear();
    document.body.classList.add("runTogether");
    $("menuBack").textContent="離開房間";
  }
  function release(){
    friends?.dispose();friends=course=null;
    document.body.classList.remove("runTogether","runWatching");
    info.hidden=true;info.textContent="";
    $("runBackRoom").hidden=true;$("runNext").disabled=false;
    $("menuBack").textContent="回主選單";setEndButtons(false);
  }
  const q=n=>Math.round(n*1000)/1000;
  function frame(dt){
    if(room?.phase!=="play"||!course)return;
    const now=performance.now();
    clock=Math.max(0,(now-started)/1000);
    const push=friends.separate(dt,room.people,course);
    friends.tick(dt,course);
    const limited=course.waitForTeam>course.time&&!course.loss&&!course.waiting;
    if(course.limited!==limited){course.limited=limited;infoLine()}
    if(now<nextPose||course.fallen)return;
    const flags=push|(G.moving?1:0)|(!G.grounded?2:0)|(G.climb?4:0)|(course.loss?8:0);
    const pose=[q(playerPos.x),q(playerPos.y),q(playerPos.z),q(playerFace),flags,course.lives];
    nextPose=now+(link.direct()?50:80);
    if(now<repeatPose&&lastPose&&pose.every((v,i)=>v===lastPose[i]))return;
    lastPose=pose;repeatPose=now+750;
    message("move",{seq:++seq,pose},true);
  }
  function finish(won,points){
    if(won){
      message("win",{points});
      info.textContent="正在結算…";
    }else{
      document.body.classList.add("runWatching");
      info.textContent="生命用完，跟著隊友觀戰";
      message("out");
    }
  }
  function watch(dt){
    if(!friends||!room)return;
    player.group.visible=false;
    let p=friends.position(followId);
    if(!p){
      followId=room.people.find(v=>v.id!==room.me&&!room.out.includes(v.id)&&friends.position(v.id))?.id;
      p=friends.position(followId);
      if(!p)return;
      info.textContent="觀戰中　"+room.people.find(v=>v.id===followId).name;
    }
    const target=course.watchTarget??=p.clone();
    target.lerp(p,1-Math.exp(-dt*10));
    const d=course.native?4.8:6.2;
    camera.position.set(target.x+Math.sin(camYaw)*d,target.y+d*.86,target.z+Math.cos(camYaw)*d);
    camera.lookAt(target.x,target.y+.3,target.z);
    friends.frameView(dt,true,course.native ? .16 : course.office ? -5 : -1.4,course.office ? 14.85 : 20);
  }
  function shutdown(){
    if(course)window.MapIntro?.stop(course);
    clearInterval(timer);
    clearTimeout(levelTimer);
    const old=link;
    link=room=entry=carry=null;lastCommand=changingLevel=0;
    if(!wifi)$("mpName").readOnly=false;
    old?.close();
    document.body.classList.remove("runWaiting");
    if($("runReady").open)$("runReady").close();
  }
  function leave(reason){
    shutdown();
    if(course){resumePlay();goMenu()}
    open();
    if(reason)status(reason);
  }
  const api=window.RunCrew={
    open,refreshRooms,bind,command,frame,watch,release,finish,leave,
    place(r){RunFriends.place(r,room,friends)},
    step(dx,dz,ignore){return friends.step(course,dx,dz,ignore)},
    frameView(dt,watching,low,high){friends.frameView(dt,watching,low,high)},
    take(kind,index){
      const request={kind,index};
      pendingTakes.set(kind+":"+index,request);
      message("take",request);
    },
    kill(index){pendingKills.add(index);message("kill",{index})},
    crack(index,amount){hit(index,amount)},
    bossHit(){if(bossHits<course?.boss?.max&&bossHP>0)hit(-1,++bossHits)},
    shoot(from,dir){message("shot",{from:from.toArray(),dir:dir.toArray()})},
    onMenu(){if(!transition&&link){shutdown();open()}},
    get slideTime(){return room?.phase==="play"?Math.max(0,(performance.now()-started)/1000):0},
    get clock(){return clock},get room(){return room},
    get connected(){return !!link},get playing(){return !!course}
  };
  window.addEventListener("pagehide",()=>{if(link)leave()});
})();
