// The server coordinates teammates, shared enemies and the team's star goal.
// Each phone runs its own physics.
(()=>{
  "use strict";
  if(window.RunCrew)return;
  const sheet=$("runMode"),panel=$("runOnline"),info=$("runTeamInfo"),key="homeRun.team.highest.v7";
  const refresh=$("runRefresh");
  const stagePicker='<button type="button" id="runStage" class="soloMapChange" aria-expanded="false" aria-controls="runStagePicker">'+
    '<img alt="" id="runStagePhoto"><span><b id="runStageName"></b><small id="runEnemies"></small></span><span id="runStageAction">換關卡</span></button>'+
    '<div id="runStagePicker" hidden role="group" aria-label="選擇起點關卡"></div>';
  const roomList='<section class="runFind"><div class="roomHeading"><span>加入房間 <b id="runRoomCount"></b></span></div>'+
    '<div id="runRoomList" aria-live="polite"></div></section>';
  let changingLevel=0,levelTimer;
  let link,room,course,friends,carry,entry,previous,transition=false,seq=0,lastPose=null;
  let timer,lastCommand=0,nextPose=0,repeatPose=0,started=0,settled=0,clock=0,followId;
  const received=new Map(),pendingKills=new Set(),pendingTakes=new Map();
  const rules=14,strongRules=13,trailRules=12,pendingHits=new Map(),classicTotal=20;
  // Older desks can arbitrate the original patrols. Tag their rooms so
  // players with different map layouts don't accidentally start together.
  const previousRules=8,legacyBadge="♛";
  const legacy=version=>version===8||version===9||version===10;
  function starGoal(){
    const version=room?protocol:window.campaignTransport?.directory()?.runRules??rules;
    return version>=trailRules?runSoloData.total:classicTotal;
  }
  const pairedStars=()=>protocol===8||protocol===9;
  const oldAmmo=[0,3,3,3,3,3,4,4,4,4,5,5,5,5,5,5,5,5,5,6,5];
  const usesPreviousDesk=()=>room?.rules===previousRules;
  let protocol=rules,queuedRound=null,previousWin=null;
  function roamName(name){
    return legacyBadge+name.slice(0,11).replace(/[\ud800-\udbff]$/,"");
  }
  function compatible(card){
    return (Number.isInteger(card.rules)&&card.rules>=11&&card.rules<=rules)||
      (legacy(card.rules)&&card.hostName?.startsWith(legacyBadge));
  }
  let bossHits=0,bossHP=Infinity;
  const peerHits=new Map();
  function status(value){$("runStatus").textContent=value}
  function owner(){return room&&room.me===room.host}
  function selectedHero(){return window.runHeroes?.index??0}
  function myHero(){return room?.people.find(p=>p.id===room.me)?.hero}
  function message(op,extra={},motion=false){
    link?.send({op,round:room?.round,...extra},motion);
  }
  // Each seat publishes its selected drawing once, independently of movement
  // and of the player's cloud save. The room carries only revision numbers.
  const drawings=new Map();
  let localDrawing,artSerial=0,nextUpload=0;
  function dressedPeople(){
    return room.people.map(p=>({...p,art:drawings.get(p.id)?.art}));
  }
  function syncArt(refresh=false){
    if(!room)return;
    const now=Date.now();
    for(const id of drawings.keys())if(!room.people.some(p=>p.id===id))drawings.delete(id);
    for(const {id,hero,artRev} of room.people){
      if(artRev===undefined)continue; // Older desks cannot relay drawings.
      if(id===room.me){
        if(room.phase==="lobby"&&hero!==selectedHero())continue;
        if(refresh||localDrawing?.hero!==hero){
          const art=playerBook.readHeroArt?.(hero);
          if(localDrawing?.hero!==hero||JSON.stringify(art)!==JSON.stringify(localDrawing.art))
            localDrawing={hero,art};
        }
        if(!localDrawing?.art||localDrawing.artRev===artRev)continue;
        if(now>=nextUpload){
          // A switch away and back can happen between two snapshots. Use
          // a fresh serial on retry so the desk can reject delayed uploads.
          if(!artRev||!localDrawing.artRev)localDrawing.artRev=++artSerial;
          nextUpload=now+2000;
          message("art",localDrawing);
        }
        continue;
      }
      if(!artRev){drawings.delete(id);continue}
      let item=drawings.get(id);
      if(item?.artRev!==artRev||item.hero!==hero){
        item={hero,artRev,retryAt:0};
        drawings.set(id,item);
      }
      if(!item.art&&now>=item.retryAt){
        item.retryAt=now+2000;
        message("getArt",{id,artRev});
      }
    }
  }
  document.addEventListener("runartchange",()=>syncArt(true));
  function syncHero(){
    if(room?.phase!=="lobby")return;
    const current=myHero(),hero=selectedHero();
    // Older hosts omit this field. Never retry against an incompatible desk.
    if(current!==undefined&&current!==hero)message("hero",{hero});
  }
  document.addEventListener("runherochange",syncHero);
  function saveProgress(level){
    const last=HomeRun.courseNames().length;
    let n=Math.min(last,level+1);
    try{
      // Keep the old numbering untouched for phones with the 19-stage build.
      const suffix=runSoloData.suffix(),saved=localStorage.getItem(key+suffix);
      let previous=Number(saved??localStorage.getItem("homeRun.team.highest"+suffix));
      if(saved===null&&previous>=10)previous++;
      if(Number.isInteger(previous)&&previous>0&&previous<=last)n=Math.max(n,previous);
      for(let i=n;i<last;i++)if(runSoloData.read(i)?.won)n=i+1;
      localStorage.setItem(key+suffix,String(n));
    }catch{}
  }
  function show(){
    $("runModes").hidden=true;panel.hidden=false;
    panel.querySelector(".roomHeading").append(refresh);
    refresh.innerHTML=$("mpRefreshRooms").innerHTML;
    refresh.hidden=false;
    status("");
    refreshRooms();
  }
  function hasInvite(target){
    return !!target&&/^[1-9]\d{3}$/.test(target.code)&&/^[a-f0-9]{16}$/.test(target.invite);
  }
  function refreshRooms(){
    if(panel.hidden||sheet.hidden||G.phase!=="menu"||(link&&room?.phase!=="lobby"))return;
    const box=$("runRoomList");
    if(!box)return;
    const dir=campaignTransport.directory();
    const live=dir&&Date.now()-dir.at<10500;
    const list=live&&Array.isArray(dir.runs)?dir.runs:[];
    const signature=(live?JSON.stringify(list):"waiting")+(room?.rev??"")+":"+starGoal();
    if(box.dataset.list===signature)return;
    box.dataset.list=signature;
    if(!room&&$("runEnemies"))$("runEnemies").textContent="開房關卡 · "+runPatrolLabel(runLobby.level,starGoal());
    const names=HomeRun.courseNames();
    const valid=list.filter(r=>r.code!==room?.code&&hasInvite(r)&&compatible(r)&&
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
      const hostName=legacy(item.rules)?item.hostName.slice(1):item.hostName;
      const card=mpRoomCard({code:item.code,host:hostName||"房主",map:names[item.level-1],
        mode:"1-"+item.level,players:item.players,capacity:4,thumbnail:HomeRun.courseThumb(item.level),
        action:full?"已滿":"加入",state:full?"full":"join",disabled:full,href:full?"":roomInvite(item)});
      // Keep a real link for sharing and new tabs. Ordinary taps use the live connection.
      if(!full)card.onclick=e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.preventDefault();
        if(room){showRoomNotice("加入其他房間",room.code);return}
        connect(false,item);
      };
      rows.append(card);
    }
    if(!valid.length&&!room){
      const hint=document.createElement("div");
      hint.className="runEmpty";
      hint.textContent=live?"還沒有房間，朋友開房後會自動顯示。":"正在連線，等候房間列表…";
      rows.append(hint);
    }
    box.replaceChildren(rows);
  }
  function open(target){
    if(link)return;
    panel.innerHTML='<button type="button" class="mpBtn" id="runCreate">建立房間</button>'+roomList+
      '<div class="runSetup">'+stagePicker+'</div>';
    setupStage();
    $("runCreate").onclick=()=>connect(true);
    refresh.onclick=()=>{
      campaignTransport.sync();
      if(room)message("sync");
      refreshRooms();
    };
    show();
    if(hasInvite(target))connect(false,target);
    else if(target)status("邀請連結不完整，請從列表加入。");
  }
  function setupStage(){
    const names=HomeRun.courseNames(),stage=$("runStage"),picker=$("runStagePicker");
    function showStage(n){
      stage.value=String(n);
      $("runStageName").textContent="1-"+n+"　"+names[n-1];
      $("runStagePhoto").src=HomeRun.courseThumb(n);
      $("runEnemies").textContent=(!room?"開房關卡 · ":"")+runPatrolLabel(n,starGoal());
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
        id:i+1,name,thumb:HomeRun.courseThumb(i+1),badge:"1-"+(i+1),note:runPatrolLabel(i+1,starGoal())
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
    const input=$("mpName"),name=input.value.trim()&&mpEnsureName();
    if(!name){status("請先輸入暱稱");input.focus();return}
    ensureAudio();
    input.blur();
    const button=$("runCreate");
    if(window.runStudio?.ensure(()=>{
      // The studio can save a different hero. Re-enter with the newly
      // selected one, but only from the very same lobby and nickname.
      if(button===$("runCreate")&&!panel.hidden&&!sheet.hidden&&name===input.value&&playerBook.readHeroArt(selectedHero()))
        connect(host,target);
    })===false)return;
    const hero=selectedHero();
    const level=runLobby.level;
    input.readOnly=true;
    panel.hidden=true;refresh.hidden=true;
    status(host?"正在建立房間…":"正在加入合作房間…");
    const session=RunLink.connect(m=>{
      if(session!==link)return;
      try{packet(m)}catch(e){console.error("Adventure room",e);leave("載入合作關卡失敗，請重新加入。")}
    },reason=>{if(session===link)leave(reason)});
    link=session;
    // Resolve the protocol after obtaining the signed directory, including
    // when an invitation is opened before the first directory has arrived.
    link.send({
      op:host?"create":"join",hero,
      ...(host?{level,listed:true}:{code:target.code,invite:target.invite}),
      prepare(dir){
        const card=dir?.runs?.find(r=>r.code===target?.code&&r.invite===target?.invite);
        const offered=dir?.runRules;
        const supported=Number.isInteger(offered)&&offered>=previousRules?Math.min(offered,rules):previousRules;
        protocol=target?.rules??card?.rules??supported;
        return {rules:protocol,name:legacy(protocol)?roamName(name):name,
          ...(protocol>=trailRules?{starGoal:runSoloData.total}:{}),
          ...(protocol>=strongRules?{strongBoss:true}:{}),
          ...(protocol===rules?{clearGates:true}:{})};
      }
    });
    timer=setInterval(recover,1250);
  }
  function roomInvite(target){
    if(!hasInvite(target))return "";
    // Only the public room reference belongs in a shared URL. Never reuse
    // parameters from a previous invitation or the host's browser.
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set("run",target.code+"."+target.invite);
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
      try{await navigator.share({title:"小白大冒險",text:"點連結加入我的合作房間，一起闖關！",url})}
      catch(error){if(error.name!=="AbortError"&&copy.isConnected)copy.click()}
    };
  }
  function lobby(){
    const invite='<div class="runLine runInvite"><button class="runPrimary" id="runShare" hidden>分享邀請連結</button><button id="runCopy">複製連結</button></div>'+
      '<input id="runLinkText" readonly hidden aria-label="合作房邀請連結">';
    const controls='<button class="runWide runPrimary" id="runStart">開始闖關</button><button class="runWide" id="runLeave">離開房間</button>';
    // Keep the picker and share controls under the same finger when a teammate joins.
    if(!$("runWaitingRoom")){
      panel.innerHTML='<button type="button" class="mpBtn" id="runCreate" disabled>已在房間 <span id="runRoomCode"></span></button>'+roomList+
        '<section id="runWaitingRoom">'+stagePicker+
        '<article class="gameBrief"><strong>小白大冒險</strong><div class="gameGoal"><b>2～4 人合作</b><span>分頭探索，全隊找齊 '+starGoal()+' 顆星</span></div></article>'+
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
    $("runRoomCode").textContent=room.code;
    for(const {id,name,hero=0,incompatible} of room.people){
      const row=document.createElement("div");row.className="runPlayer";
      row.innerHTML="<i></i><b></b><span></span>";
      row.children[0].textContent=$("runPlayers").childElementCount+1;
      row.children[1].textContent=name+(id===room.me?"（你）":"");
      const role=window.runHeroes?.list[hero]?.name??"小白";
      row.children[2].textContent=incompatible?"請更新遊戲":(id===room.host?"房主 · ":"")+role;
      $("runPlayers").append(row);
    }
    const start=$("runStart");
    start.disabled=!owner()||room.people.length<2||!!changingLevel||room.people.some(p=>p.incompatible);
    start.textContent=changingLevel?"切換中…":!start.disabled?"開始闖關":owner()?"等待朋友加入…":"等待房主開始…";
    start.onclick=()=>{start.disabled=true;start.textContent="準備中…";command("start")};
    $("runLeave").onclick=()=>leave();
    setupSharing();
    show();
  }
  function command(op){
    if(!owner())return;
    if((op==="start"?room.phase!=="lobby":room.phase!=="result")||room.people.some(p=>p.incompatible))return;
    if(lastCommand&&performance.now()-lastCommand<650)return;
    lastCommand=performance.now();
    // An old desk settles a boss-gated round as "all players left the
    // course". Change the stage via its supported lobby controls instead
    // of asking it to award a flag or an unearned boss kill.
    if(room.starResult&&(op==="next"||op==="retry")){
      queuedRound={level:op==="next"?room.level%20+1:room.level,expires:lastCommand+7500};
      message("lobby");return;
    }
    message(op,op==="start"?{hero:selectedHero()}:{});
  }
  function advancePreviousDesk(){
    if(!queuedRound||!owner()||room.phase!=="lobby")return;
    if(performance.now()>queuedRound.expires||room.people.length<2||room.people.some(p=>p.incompatible)){
      queuedRound=null;return;
    }
    $("runStart").disabled=true;
    if(room.level!==queuedRound.level)message("level",{level:queuedRound.level});
    else message("start",{hero:selectedHero()});
  }
  function settlePreviousDesk(){
    if(!usesPreviousDesk()||room.phase!=="play"||confirmed!==allPairs)return;
    if(room.out.includes(room.me))return;
    if(course.legacyHP)message("out");
    else message("win",{points:1000});
  }
  function recover(){
    if(!room)return;
    syncArt();
    if(room.phase==="lobby"){syncHero();advancePreviousDesk()}
    if(room.phase==="loading"&&course&&course.prepared)message("ready");
    if(lastCommand&&performance.now()-lastCommand>1800){
      lastCommand=0;message("sync");
      if(room.phase==="lobby")lobby();
    }
    if(room.phase!=="play"||!course)return;
    if(course.waiting&&!room.out.includes(room.me)){
      if(course.fallen)message("out");
      else if(course.stars===course.goal)settlePreviousDesk();
      else if(course.pole)message("win",{points:course.flagScore});
      message("sync");
    }
    if(pendingTakes.size&&(!course.waiting||course.stars===course.goal&&!course.fallen)){
      for(const request of pendingTakes.values())message("take",request);
    }
    if(pairedStars())reportPairs();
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
      info.textContent="合作 "+alive+"/"+room.people.length+"　·　"+room.code;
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
  // Old desks forward increasing integer sequence numbers unchanged.
  // v10 already owns all stars/patrols. Only relay the shooter's running
  // guardian hit count. v8/9 alternate this with their 30-bit item mask on
  // regular poses, so a lost update never needs a per-shot retry stream.
  // These masks belong exclusively to the v8/9 20-star compatibility layer.
  // The 120-star room uses indexed, server-owned claims, never a bit mask.
  const extraPatrols=2**10,allStars=2**classicTotal-1,hitTag=extraPatrols*2**classicTotal;
  const hitRange=128,stride=hitTag+hitRange;
  const allPairs=2**(classicTotal/2)-1;
  let removals=0,starBits=0,confirmed=0;
  function sendMotion(pose,hunt,motion,hits=false){
    const serial=++seq;
    let number=serial;
    if(pairedStars()){
      const score=hits||(motion&&bossHits>0&&serial%2);
      number=serial*stride+(score?hitTag+bossHits:starBits*extraPatrols+removals);
    }else if(protocol===10)number=serial*hitRange+bossHits;
    message("move",{seq:number,pose,hunt},motion);
  }
  function sendProgress(hits=false){
    if(lastPose)sendMotion(lastPose,undefined,false,hits);
    else nextPose=repeatPose=0;
  }
  // The previous ten star slots confirm pairs of distinct stars, not a
  // particular route. Thus 8 desk claims still unlock a boss at 16 stars.
  function reportPairs(){
    if(room.phase!=="play"||room.out.includes(room.me)||course.fallen)return;
    for(let index=0;index<Math.floor(course.stars/2);index++){
      const key="star:"+index;
      if(confirmed&(1<<index)||pendingTakes.has(key))continue;
      const request={kind:"star",index};
      pendingTakes.set(key,request);
      message("take",request);
    }
  }
  function mergeStars(mask,mine){
    const fresh=mask&~starBits;
    if(!fresh)return;
    starBits|=fresh;
    for(let i=0;i<classicTotal;i++)if(fresh&(1<<i))HomeRun.resolvePickup("star",i,mine);
    if(room.phase!=="play")return;
    if(mine)sendProgress();
    if(mine||owner())reportPairs();
    if(course.stars===classicTotal){
      course.waiting=true;
      info.textContent="全隊 "+classicTotal+" / "+classicTotal+"　·　正在結算…";
    }
  }
  function receiveProgress(id,serial){
    const suffix=serial%(pairedStars()?stride:hitRange);
    if(protocol===10||suffix>=hitTag){
      const count=protocol===10?suffix:suffix-hitTag,prev=peerHits.get(id)||0;
      if(count<=prev||!course.boss||count>course.boss.max)return;
      peerHits.set(id,count);
      damage(-1,Math.max(0,bossHP-(count-prev)));
      return;
    }
    mergeStars(Math.floor(suffix/extraPatrols),false);
    const mask=suffix%extraPatrols,newBits=mask&~removals;
    if(!newBits)return;
    const half=course.foes.length/2;
    for(let i=0;i<half;i++)if(newBits&(1<<i))hideFoe(half+i);
    removals|=mask;
  }
  function kill(index){
    const half=course.foes.length/2;
    if(pairedStars()&&index>=half){
      if(index>=course.foes.length)return;
      removals|=1<<(index-half);
      sendProgress();
      return;
    }
    pendingKills.add(index);
    message("kill",{index});
  }
  function hit(index,n){
    const event={index,n};
    pendingHits.set(index+":"+n,event);
    message("hit",event);
  }
  function bossHit(){
    if(!course?.boss?.active||course.waiting||course.fallen||bossHP<=0||bossHits>=course.boss.max)return;
    ++bossHits;
    if(!legacy(protocol))return hit(-1,bossHits);
    damage(-1,bossHP-1);
    sendProgress(true);
  }
  function damage(index,hp){
    if(!Number.isInteger(hp)||hp<0)return;
    if(index===-1){
      if(!course.boss)return;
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
    if(pairedStars()&&kind==="star"){
      confirmed|=1<<index;
      if(confirmed===allPairs){
        // The desk can deliver the last acknowledgement before the last
        // pose, especially to spectators or a phone returning from sleep.
        mergeStars(allStars,false);
        settlePreviousDesk();
      }
      return;
    }
    HomeRun.resolvePickup(kind,index,id===room.me);
  }
  // Ordinary patrols share the room clock. Only the ghosts which actively
  // steer around objects can diverge as different phones see delayed inputs.
  // Reuse the same disposable movement packet for at most four samples/s.
  function pursuit(now){
    if(usesPreviousDesk()||now<course.nextHunt||course.loss||
        room.people.find(p=>!room.out.includes(p.id))?.id!==room.me)return;
    course.nextHunt=now+250;
    const sample=[];
    function add(index,{x,y,z}){
      sample.push(index,Math.round(x*100),Math.round(y*100),Math.round(z*100));
    }
    // An unrecognised boss invalidates the whole sample on older desks.
    // A scripted move runs from its locked warning to a floor position.
    // Don't relay an airborne pose as a new floor, even to an older guest.
    if(course.boss?.active&&!course.boss.show?.group.visible&&(!legacy(protocol)||course.legacyHP))
      add(-1,course.boss.obj.position);
    for(const f of course.foes){
      if(protocol===9&&f.index>=course.foes.length/2)break;
      if(f.kind==="chase"&&f.obj.visible)add(f.index,f.obj.position);
    }
    if(sample.length)return sample;
  }
  function correctPursuit(sample){
    for(let i=0;i<sample.length;i+=4){
      const n=sample[i],enemy=n===-1?course.boss:course.foes[n];
      // Delayed pursuit corrections must not move a telegraphed landing.
      if(!enemy?.obj.visible||n===-1&&enemy.show?.group.visible)continue;
      const pos=enemy.obj.position;
      const x=sample[i+1]/100,y=sample[i+2]/100,z=sample[i+3]/100;
      // A delayed sample or an older host must not put a pursuer on a spawn seat.
      if(course.inSpawn(x,y,z))continue;
      // Leave small discrepancies to the normal local interpolation.
      if(Math.hypot(x-pos.x,y-pos.y,z-pos.z)>.38)pos.set(x,y,z);
    }
  }
  function packet(m){
    if(m.type==="art"){
      const item=drawings.get(m.id);
      if(!item||item.art||item.hero!==m.hero||item.artRev!==m.artRev)return;
      item.art=m.art;
      friends?.roster(dressedPeople());
      return;
    }
    if(m.type==="error"){
      if(m.fatal)return leave(m.message);
      if(G.phase==="menu")status(m.message);else showToast(m.message,1800);
      return;
    }
    if(m.type==="room"){
      if(m.rules!==protocol||!Number.isInteger(protocol)||protocol<previousRules||protocol>rules||
          protocol>=trailRules&&m.starGoal!==runSoloData.total||
          protocol>=strongRules&&m.strongBoss!==true||
          protocol===rules&&m.clearGates!==true)
        return leave("合作房間版本不同，請重新整理後再加入。");
      if(legacy(m.rules)){
        for(const p of m.people){
          p.incompatible=!p.name.startsWith(legacyBadge);
          if(!p.incompatible)p.name=p.name.slice(1);
        }
        if(m.people.find(p=>p.id===m.host)?.incompatible||m.phase!=="lobby"&&m.people.some(p=>p.incompatible))
          return leave("合作房間版本不同，請大家更新遊戲後再加入。");
        if(m.rules===previousRules&&m.phase==="result"&&!m.won&&m.taken.filter(t=>t.kind==="star").length===classicTotal/2){
          m.won=m.starResult=true;m.points=1000;
          m.winner=m.taken.findLast(t=>t.kind==="star").id;
        }
      }
      snapshot(m);return;
    }
    if(!room||m.round!==room.round||room.phase!=="play"||!friends)return;
    if(m.type==="move"){
      if(m.seq<=(received.get(m.id)??-1))return;
      received.set(m.id,m.seq);
      if(legacy(protocol))receiveProgress(m.id,m.seq);
      if(room.out.includes(m.id))return;
      friends.move(m.id,m.pose);
      if(m.hunt)correctPursuit(m.hunt);
    }else if(m.type==="shot")friends.shoot(m.id,m.from,m.dir);
    else if(m.type==="take")resolveTake(m);
    else if(m.type==="hit"){
      if(m.index===-1&&legacy(protocol))return;
      if(m.id===room.me)pendingHits.delete(m.index+":"+m.n);
      damage(m.index,m.hp);
    }
    else if(m.type==="kill")hideFoe(m.index);
    else if(m.type==="out")gone(m.id);
  }
  function prepare(m){
    window.runStudio?.interrupt?.();
    queuedRound=null;
    settled=0;
    $("runLoadingName").textContent="1-"+m.level+"　"+HomeRun.courseNames()[m.level-1];
    if(!$("runReady").open)$("runReady").showModal();
    document.body.classList.add("runWaiting");
    previous=course?.previous??currentBase;
    if(course){
      resumePlay();HomeRun.exit(false);stopMapBgm();
      G.phase=G.mode="menu";
    }
    const resumed=previousWin&&performance.now()<previousWin.expires&&m.round===previousWin.round+1;
    if(m.action==="next"||resumed&&m.level===previousWin.level%20+1)entry=carry;
    else if(m.action!=="retry"&&!(resumed&&m.level===previousWin.level))entry=null;
    previousWin=null;
    carry=null;
    HomeRun.start(m.level,entry,previous,api);
    if(!course)throw Error("Failed to load adventure");
    if(legacy(protocol))course.legacyHP=m.bossHP??0;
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
    syncArt();
    if(!old||old.phase!==m.phase)closeRoomNotice();
    if(old?.phase!==m.phase||old?.round!==m.round)lastCommand=0;
    if(changingLevel&&(m.phase!=="lobby"||!owner()||m.level===changingLevel)){
      clearTimeout(levelTimer);
      changingLevel=0;
    }
    if(m.phase==="lobby"){
      // Legacy next/retry passes briefly through the lobby. Players may
      // leave the results visible as long as they like before continuing.
      if(previousWin&&old?.phase==="result")previousWin.expires=performance.now()+30000;
      if(course){
        transition=true;
        try{goMenu()}finally{transition=false}
      }
      // A drawing arriving while the host browses maps must not reset the picker.
      if(changed&&(old?.phase!=="lobby"||old.level!==m.level||old.host!==m.host||
          old.people.length!==m.people.length||m.people.some((p,i)=>p.id!==old.people[i].id||p.hero!==old.people[i].hero)))lobby();
      if(old?.phase!=="lobby")syncHero();
      advancePreviousDesk();
      return;
    }
    if(!course||old?.round!==m.round){
      prepare(m);
      // A partially refreshed phone might still be running an older course.
      // Leave before acknowledging readiness if its finish gate disagrees.
      if(course.goal!==starGoal()||course.items.length!==course.goal||
          !legacy(protocol)&&m.phase==="loading"&&(m.bossHP??0)!==(course.boss?.max??0))
        return leave("關卡資料版本不同，請重新整理網頁再加入。");
    }
    if(changed)friends.roster(dressedPeople());
    for(const claim of m.taken)resolveTake(claim);
    if(legacy(protocol))m.bossHP=bossHP;
    else if(m.bossHP!==undefined)damage(-1,m.bossHP);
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
        if(m.starResult)previousWin={round:m.round,level:m.level,expires:Infinity};
        if(m.won)saveProgress(m.level);
      }
      if(changed)resultButtons();
    }
  }
  function resultButtons(){
    const next=$("runNext");
    next.hidden=false;next.disabled=!owner();
    const names=HomeRun.courseNames();
    next.textContent=owner()?(room.won?(room.level===names.length?"下一輪　我家":"下一關　"+names[room.level]):"從第一關重來"):"等房主選擇下一步…";
    $("btnAgain").hidden=!owner()||!room.won;
    $("btnAgain").textContent="再玩本關";
    $("btnEndMenu").textContent="離開房間";
    $("runBackRoom").hidden=!owner();
    $("runBackRoom").onclick=()=>command("lobby");
  }
  function bind(r,coverLimit){
    course=r;
    friends=RunFriends.create({root:r.root,people:dressedPeople(),me:room.me,coverLimit,explore:r.explore});
    clock=seq=removals=starBits=confirmed=nextPose=repeatPose=0;lastPose=followId=null;
    received.clear();pendingKills.clear();pendingTakes.clear();
    bossHits=0;bossHP=r.boss?.max??0;pendingHits.clear();peerHits.clear();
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
    const push=course.explore?(course.unarmed?0:32):friends.separate(dt,room.people,course);
    friends.tick(dt,course);
    if(now<nextPose||course.fallen)return;
    const flags=push|(G.moving?1:0)|(!G.grounded?2:0)|(G.climb?4:0)|(course.loss?8:0);
    const pose=[q(playerPos.x),q(playerPos.y),q(playerPos.z),q(playerFace),flags,course.lives];
    nextPose=now+(link.direct()?50:80);
    const hunt=pursuit(now),unchanged=lastPose&&pose.every((v,i)=>v===lastPose[i]);
    if(unchanged&&now<repeatPose){
      if(!hunt||course.lastHunt&&hunt.length===course.lastHunt.length&&hunt.every((v,i)=>v===course.lastHunt[i]))return;
    }
    if(hunt)course.lastHunt=hunt;
    lastPose=pose;repeatPose=now+750;
    sendMotion(pose,hunt,true);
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
    const d=course.explore?1.8:course.native?4.8:6.2;
    camera.position.set(target.x+Math.sin(camYaw)*d,target.y+d*.86,target.z+Math.cos(camYaw)*d);
    if(course.explore){
      const pos=camera.position;
      pos.x=clamp(pos.x,-ROOM.x+.06,ROOM.x-.06);
      pos.y=clamp(pos.y,.08,ROOM.h-.08);
      pos.z=clamp(pos.z,-ROOM.z+.06,ROOM.z-.06);
    }
    camera.lookAt(target.x,target.y+.3,target.z);
    if(!course.explore)friends.frameView(dt,true,course.native ? .16 : course.office ? -5 : -1.4,course.office ? 14.85 : 20);
  }
  function shutdown(){
    closeRoomNotice();
    if(course)window.MapIntro?.stop(course);
    clearInterval(timer);
    clearTimeout(levelTimer);
    const old=link;
    link=room=entry=carry=null;lastCommand=changingLevel=0;
    drawings.clear();localDrawing=null;artSerial=nextUpload=0;
    previousWin=queuedRound=null;
    $("mpName").readOnly=false;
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
    roamPlayers(){
      const people=[];
      if(!room||!friends)return people;
      for(const p of room.people){
        if(room.out.includes(p.id))continue;
        const pos=p.id===room.me?(course.loss||course.fallen?null:playerPos):friends.position(p.id);
        if(pos)people.push(pos);
      }
      return people;
    },
    take(kind,index){
      if(pairedStars()&&kind==="star"){
        if(Number.isInteger(index)&&index>=0&&index<classicTotal&&!course.waiting&&!course.fallen)
          mergeStars(1<<index,true);
        return;
      }
      const request={kind,index};
      pendingTakes.set(kind+":"+index,request);
      message("take",request);
    },
    kill,
    crack(index,amount){hit(index,amount)},
    bossHit,
    shoot(from,dir){message("shot",{from:from.toArray(),dir:dir.toArray()})},
    onMenu(){if(!transition&&link){shutdown();open()}},
    get slideTime(){return room?.phase==="play"?Math.max(0,(performance.now()-started)/1000):0},
    get clock(){return clock},get room(){return room},
    get maxAmmo(){return usesPreviousDesk()?oldAmmo[room.level]:6},
    get starGoal(){return starGoal()},
    get strongBoss(){return protocol>=strongRules},
    // Older rooms must keep their original pickup index-to-position mapping.
    get clearGates(){return protocol===rules},
    get seed(){
      // Invitation, round and level are shared, stable across a host change
      // and different on replay. No phone clock or network latency involved.
      let serial=0;
      for(const ch of room.invite||room.code)serial=Math.imul(serial,31)+ch.charCodeAt(0);
      return (serial^Math.imul(room.round,0x9e3779b1)^Math.imul(room.level,0x85ebca6b))>>>0||1;
    },
    get heroIndex(){return myHero()??0},
    get connected(){return !!link},get playing(){return !!course}
  };
  window.addEventListener("pagehide",()=>{if(link)leave()});
})();
