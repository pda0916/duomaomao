// 小白人大冒險 1-1. Share the home scene, player, input and camera with hide-and-seek.
// Only props and collision boxes owned by this level live for the duration of a run.
(()=>{
  "use strict";
  if(window.HomeRun)return;
  const KEY="homeRun.1",required=5,total=10;
  const gold=[0xffb425,0xffef83,0xffffff],aqua=[0x64ecd5,0xd9faff,0xffffff];
  let level=null;
  function read(){
    try{return JSON.parse(localStorage.getItem(KEY))||{}}catch{return {}}
  }
  function save(change){
    try{localStorage.setItem(KEY,JSON.stringify({...read(),...change}));return true}catch{return false}
  }
  function tip(message,seconds=2){
    $("runTip").textContent=message;
    level.tip=seconds;
  }
  function hud(){
    const {hearts,stars}=level;
    $("runHearts").innerHTML="♥".repeat(hearts)+"<span>"+"♥".repeat(3-hearts)+"</span>";
    $("runHearts").setAttribute("aria-label",hearts+" 顆心");
    $("starCount").textContent=stars+" / "+total;
  }
  function outfit(slot){
    const art=playerBook.readSlots()[slot]?.art;
    resetPaintSet(paintParts);
    if(art)for(const key of Object.keys(paintParts))applyPaintData(paintParts[key],art[key]);
  }
  function help(box){
    box.innerHTML='<div class="gameBrief"><b>1-1　我家</b>　收集 5 顆星，進入窗邊金色拱門。<br>踩跳床彈起，按兩次跳躍可二段跳。貼近家具按「爬」，向上推就能爬到頂。<br>從上方踩小鬼，碰到側面會少一顆心。找找電視附近的寶箱！</div>';
    const slots=playerBook.readSlots();
    const options=[0,1,2].filter(i=>slots[i]?.art);
    if(!options.length)return;
    const label=document.createElement("label"),select=document.createElement("select");
    label.className="runPaint";
    label.textContent="角色彩繪";
    select.add(new Option("小白人",""));
    for(const i of options)select.add(new Option("造型 "+(i+1),String(i)));
    select.value=String(level.slot??"");
    select.onchange=()=>{
      if(!level)return;
      level.slot=select.value;
      outfit(level.slot);
      save({slot:level.slot});
    };
    label.append(select);
    box.append(label);
  }
  function add(obj,x,y,z){
    obj.position.set(x,y,z);
    level.root.add(obj);
    return obj;
  }
  function solid(obj,w,h,d){
    const {x,y,z}=obj.position;
    const box={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:y,maxY:y+h,standable:true,mesh:obj};
    MESH_COLLIDERS.push(box);
    return box;
  }
  function decorate(){
    const art=HomeRunArt;
    // A second accessible springboard faces the coffee table. The original
    // trampoline on the left becomes a second route to the TV cabinet.
    const pad=add(art.pad(.61),.67,0,-1.55);
    solid(pad,1.04,.21,1.04);
    level.pads=[{x:.67,z:-1.55,y:.21,r:.41},{x:-2.24,z:-1.659,y:.412,r:.72}];
    // Layered covers wrap the table's existing basket and magazines.
    for(const [i,[front,back,color]] of [
      [-2.77,-4.71,0xef4953],[-2.93,-4.63,0x257dd9],
      [-3.07,-4.54,0xffbf27],[-3.97,-4.62,0x9d59da]
    ].entries()){
      const w=1.03-i*.035,d=front-back;
      const book=add(art.book(w,.18,d,color),.79,.645+i*.18,(front+back)/2);
      solid(book,w,.18,d);
    }
    const ferry=add(art.platform(.76,.13,.76),-1.46,.54,-4.1);
    level.ferry={obj:ferry,box:solid(ferry,.76,.13,.76)};
    // Grounded platforms at each end make it easy to climb back after a fall.
    add(art.arrow(),.46,.86,-6.185);
    add(art.arrow(),.71,.26,-2.52);
    level.arch=add(art.goal(),.46,1.445,-6.39);
    level.chest=add(art.chest(),-2.83,.59,-3.06);
    const markers=[
      [.67,.27,-.45],[.67,1.36,-1.88],[.66,1.12,-2.74],
      [.71,2.23,-4.28],[-2.83,1.20,-3.06],[.46,.95,-5.71],
      [-.59,1.5,-6.02],[2.46,1.02,-3.68],[-1.46,.98,-4.10],[-2.24,1.36,-1.659]
    ];
    const star=art.star();
    level.items=markers.map(([x,y,z],i)=>({obj:add(i?star.clone():star,x,y,z),y}));
    // Share only the existing unarmed ghost meshes. Their geometry belongs to the game.
    for(const [x,y,z,axis,range] of [[.74,1.20,-3.76,"x",.40],[-1.62,0,-2.93,"x",.66]]){
      const model=seeker.ghost.clone();
      model.scale.setScalar(.27);
      model.visible=true;
      level.foes.push({obj:add(model,x,y,z),x,y,z,axis,range});
    }
    // A soft contact marker makes landings readable when looking down from a phone.
    const shade=canvasTex(64,64,c=>{
      const g=c.createRadialGradient(32,32,1,32,32,31);
      g.addColorStop(0,"#281630aa");g.addColorStop(1,"#28163000");
      c.fillStyle=g;c.fillRect(0,0,64,64);
    });
    const marker=new THREE.Mesh(new THREE.PlaneGeometry(.37,.32),
      new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
    marker.rotation.x=-Math.PI/2;
    level.shadow=add(marker,0,0,0);
  }
  function spawn(){
    const r=level;
    stopInput();
    Object.assign(G,{grounded:true,airJump:false,vy:0,airVX:0,airVZ:0,jumpT:0,climb:false,climbBox:null,climbPole:null,
      climbStartT:0,pose:0,moving:false,shakeT:0});
    moveVel.x=moveVel.z=0;
    const [x,y,z]=r.checkpoint;
    playerPos.set(x,y,z);
    player.group.position.copy(playerPos);
    playerFace=player.group.rotation.y=Math.PI;
    camYaw=camYawSm=0;
    eyeTilt=eyeSm=0;
    camTargetY=null;
    specSnap=true;
    r.prevY=y;
    r.immunity=1.7;
    r.onPad=false;
  }
  function start(){
    if(level||G.phase!=="menu"||mp.roomCode||pcSession)return;
    ensureAudio();
    cancelGameAssets();
    const previous=currentBase;
    if(currentBase!=="home")applyMap("home",null);
    G.multi=false;G.mpRole=null;
    resetCommon();
    const root=new THREE.Group();
    root.name="home-run-1";
    level={root,previous,original:MESH_COLLIDERS,items:[],foes:[],time:0,stars:0,hearts:3,stomps:0,
      treasure:false,checkpoint:[.67,0,.47],slot:read().slot,tip:0,nearGoal:false};
    MESH_COLLIDERS=MESH_COLLIDERS.slice();
    scene.add(root);
    decorate();
    G.mode="adventure";G.phase="play";G.startTime=performance.now();
    G.hideDist=G.hideDistTarget=1.36;
    player.setGhost(false);playerHand.visible=false;
    if(level.slot!==undefined&&level.slot!=="")outfit(level.slot);
    spawn();
    menuMini.group.visible=false;
    mpSetMenuHidden(true);
    document.body.classList.add("homeRun");
    $("hud").classList.remove("hidden");$("runHUD").hidden=false;
    $("endWrap").classList.add("hidden");
    $("toast").classList.remove("show");
    $("btnAction").style.display="none";
    $("moves").hidden=true;
    $("togglePalette").hidden=true;
    saveControls();updatePrompt();updateCamera(.016);
    startMapBgm("home");
    hud();tip("踩跳床，集 5 顆星到窗邊拱門",3.4);
    lastT=performance.now();
  }
  function finish(won){
    const r=level;
    const current=Math.floor(r.time*10)/10;
    let text="★ "+r.stars+" / "+total+"　·　踩倒 "+r.stomps+" 隻小鬼"+(r.treasure?"　·　寶箱已開":"");
    if(won){
      const old=read();
      const best=Math.max(old.stars||0,r.stars);
      const saved=save({won:true,stars:best,treasure:!!old.treasure||r.treasure,seconds:Math.min(old.seconds||Infinity,current)});
      text+="\n"+current.toFixed(1)+" 秒　·　"+(saved?"最高 ★ "+best+"/10":"本次未能儲存");
      updateRunBadge();
    }else text+="\n試試從小鬼正上方跳下來！";
    stopInput();
    $("runHUD").hidden=true;
    endGame(won,won?(r.stars===total?"滿星過關！":"我家過關！"):"再試一次！",text);
  }
  function collect(r){
    r.stars++;
    hud();
    tone(720+r.stars*40,1150+r.stars*40,.14,"sine",.15);
    if(r.stars===required)tip("拱門開啟！前往窗邊沙發");
    if(r.stars===total)tip("10 顆星全部找到！");
  }
  function spring(r){
    const p=playerPos;
    const pad=r.pads.find(q=>Math.hypot(p.x-q.x,p.z-q.z)<q.r);
    if(!pad){r.onPad=false;return}
    if(!G.grounded||G.climb||r.onPad||Math.abs(p.y-pad.y)>.11)return;
    r.onPad=true;G.grounded=false;G.airJump=true;
    G.vy=4.95;G.airVX=moveVel.x*.35;G.airVZ=moveVel.z*.35;
    burst(p.clone(),aqua,12,.78);sfxWhoosh();
  }
  function ferry(r){
    const {obj,box}=r.ferry,x=-1.46+.34*Math.sin(r.time*1.65);
    const carry=G.grounded&&!G.climb&&Math.abs(playerPos.y-box.maxY)<.015&&
      Math.abs(playerPos.x-obj.position.x)<.39&&Math.abs(playerPos.z-obj.position.z)<.39;
    const dx=x-obj.position.x;
    obj.position.x=x;box.minX=x-.38;box.maxX=x+.38;
    r.items[8].obj.position.x=x;
    if(carry){movePlayerBy(dx,0,box);player.group.position.copy(playerPos)}
  }
  function enemies(r,dt){
    const p=playerPos;
    r.immunity=Math.max(0,r.immunity-dt);
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const pos=f.obj.position;
      pos[f.axis]=f[f.axis]+Math.sin(r.time*2.25)*f.range;
      pos.y=f.y+.018*Math.sin(r.time*3);
      f.obj.rotation.y=.4*Math.cos(r.time*2.25);
      if(Math.hypot(p.x-pos.x,p.z-pos.z)>.225||p.y+BODY_HEIGHT<pos.y+.04)continue;
      const top=pos.y+.385;
      if(p.y>top)continue;
      if(!G.grounded&&!G.climb&&G.vy<=0&&r.prevY>=top-.125){
        f.obj.visible=false;r.stomps++;
        G.vy=3.15;G.airJump=true;G.grounded=false;
        burst(pos.clone(),aqua,16,1);sfxPop();tip("踩到小鬼！",1.1);
      }else if(!r.immunity){
        r.hearts--;hud();sfxWrong();
        if(!r.hearts){finish(false);return}
        spawn();tip("碰到小鬼！跳到牠頭上",1.7);
        return;
      }
    }
  }
  function tick(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    r.time+=dt;
    if(r.tip>0&&(r.tip-=dt)<=0)$("runTip").textContent="";
    const p=playerPos;
    ferry(r);spring(r);
    for(const [i,s] of r.items.entries()){
      const m=s.obj;
      if(!m.visible)continue;
      m.position.y=s.y+.035*Math.sin(r.time*3+i);
      m.rotation.y=camYaw+.44*Math.sin(r.time*2+i);
      // Keep an uncollected pickup behind the player from filling the camera.
      m.scale.setScalar(clamp((camera.position.distanceTo(m.position)-.46)/.68,0,1));
      if(Math.hypot(p.x-m.position.x,p.z-m.position.z)<.33&&
        p.y<=m.position.y+.19&&p.y+BODY_HEIGHT>=m.position.y-.18){
        m.visible=false;burst(m.position.clone(),gold,11,.74);collect(r);
      }
    }
    if(!r.treasure&&Math.hypot(p.x+2.83,p.z+3.06)<.43&&p.y>.39&&p.y<1.13){
      r.treasure=true;
      const heal=r.hearts<3;
      if(heal)r.hearts++;
      burst(r.chest.position.clone(),gold,20,1.3);hud();sfxFound();
      tip(heal?"找到隱藏寶箱！回復一顆心":"找到隱藏寶箱！");
    }
    if(r.treasure)r.chest.userData.lid.rotation.x=Math.max(-1.3,r.chest.userData.lid.rotation.x-dt*5);
    if(G.grounded&&p.z< -2.62&&p.z> -4.96&&p.x>.08&&p.x<1.38&&p.y>.61&&r.checkpoint[2]>0){
      r.checkpoint=[.66,.645,-2.67];if(r.items[3].obj.visible)tip("從書上跳起，拿空中的星星！",1.85);
    }
    enemies(r,dt);
    if(G.phase!=="play")return;
    if(p.z<-5.32&&p.y<1.26&&!r.sofa){
      r.sofa=true;
      tip(r.stars<required?"還差 "+(required-r.stars)+" 顆，沙發和書堆上也有星星":"靠近椅背，按「爬」再向前推",2.3);
    }
    const goal=Math.abs(p.x-.46)<.5&&Math.abs(p.z+6.39)<.32&&p.y>1.37&&p.y<2.3;
    r.arch.userData.light.visible=r.stars>=required;
    if(goal&&r.stars>=required){finish(true);return}
    if(goal&&!r.nearGoal)tip("還差 "+(required-r.stars)+" 顆星，回頭找找！",2.6);
    r.nearGoal=goal;
    r.shadow.visible=!G.climb;
    r.shadow.position.set(p.x,supportHeight(p.x,p.z,p.y+.04,true)+.014,p.z);
    r.prevY=p.y;
  }
  function exit(){
    const r=level;
    if(!r)return;
    level=null;
    $("runHUD").hidden=true;document.body.classList.remove("homeRun");
    $("runTip").textContent="";
    scene.remove(r.root);
    // The enemy clones reuse the hide-and-seek ghost's live geometry.
    for(const f of r.foes)r.root.remove(f.obj);
    const resources=new Set();
    r.root.traverse(o=>{
      if(o.geometry)resources.add(o.geometry);
      if(o.material){
        resources.add(o.material);
        if(o.material.map)resources.add(o.material.map);
      }
    });
    for(const res of resources)res.dispose();
    MESH_COLLIDERS=r.original;G.climbBox=null;G.climbPole=null;
    if(r.previous!==currentBase)applyMap(r.previous,null);
  }
  function restart(){
    goMenu();
    start();
  }
  window.HomeRun={start,exit,restart,help,tick,get active(){return !!level}};
})();
