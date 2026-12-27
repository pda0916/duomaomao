// 小白人大冒險 1-1. Share the home scene, player, input and camera with hide-and-seek.
// Only props and collision boxes owned by this level live for the duration of a run.
(()=>{
  "use strict";
  if(window.HomeRun)return;
  const KEY="homeRun.course.1",total=10,startingLives=3,starsPerLife=5;
  const gold=[0xffb425,0xffef83,0xffffff],aqua=[0x64ecd5,0xd9faff,0xffffff];
  let level=null;
  function read(){
    try{
      const data=JSON.parse(localStorage.getItem(KEY));
      // Preserve the previous room's record separately, including its choice of outfit.
      return data||{slot:JSON.parse(localStorage.getItem("homeRun.1"))?.slot};
    }catch{return {}}
  }
  function save(change){
    try{localStorage.setItem(KEY,JSON.stringify({...read(),...change}));return true}catch{return false}
  }
  function tip(message,seconds=2){
    $("runTip").textContent=message;
    level.tip=seconds;
  }
  function bonusLabel(){
    const {stars,bonusFor}=level;
    const label=$("runBonus");
    label.classList.toggle("gained",bonusFor>0);
    if(bonusFor>0)label.textContent=stars===total?"滿星！+1 命":"星星獎勵 +1 命";
    else if(stars===total)label.textContent="已集滿 ★";
    else label.textContent="再 "+(starsPerLife-stars%starsPerLife)+" 星 +1 命";
  }
  function hud(){
    const {lives,stars}=level;
    $("runLives").textContent=lives+" 命";
    $("runHearts").setAttribute("aria-label","剩餘 "+lives+" 條命");
    $("starCount").textContent=stars+" / "+total;
    bonusLabel();
  }
  function outfit(slot){
    const art=playerBook.readSlots()[slot]?.art;
    resetPaintSet(paintParts);
    if(art)for(const key of Object.keys(paintParts))applyPaintData(paintParts[key],art[key]);
  }
  function help(box){
    box.innerHTML='<div class="gameBrief"><b>1-1　我家</b>　跟著箭頭跑到窗邊的星星拱門。<br>搖桿左右跑、往上推前進。連按兩次跳躍可二段跳，貼近高牆按「爬」後往上推。<br>開局 '+startingLives+' 條命。掉落或被小鬼撞到會失去 1 命，從最近的小旗繼續。命用完就從第一關重來。<br>每 '+starsPerLife+' 顆星獎勵 1 命，可以超過 '+startingLives+' 命。命數不足 '+startingLives+' 時，隱藏寶箱可補 1 命。</div>';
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
  // Only the visual backdrop is enlarged. Keep the game's normal jump height
  // and walking speed, and isolate the course colliders from every other mode.
  function setStage(r) {
    const home=activeStation.root;
    clearFade();resetScenery();
    r.world={home,pos:home.position.clone(),scale:home.scale.clone(),fog:scene.fog,
      surfaces:SURFACES,original:MESH_COLLIDERS,room:ROOM,view:occlusionTargets,
      fill:skyFill.intensity,light:moonLight.intensity,ceil:ceilLight.intensity,lamp:lampLight.intensity};
    r.world.seats=[];
    for(const item of MAP_ITEMS.home){
      if(!item.id.startsWith("chair")&&item.id!=="dining2")continue;
      for(const mesh of item.groups){
        r.world.seats.push([mesh,mesh.visible]);mesh.visible=false;
      }
    }
    home.scale.set(4.5,4.1,4.5);
    home.position.set(0,-1.72,-.6);
    home.updateMatrixWorld(true);
    ROOM={x:15,z:34,h:11};
    MESH_COLLIDERS=[];SURFACES=[];occlusionTargets=[];
    skyFill.intensity=1.99;moonLight.intensity=1.93;
    ceilLight.intensity=lampLight.intensity=0;
    scene.fog=new THREE.Fog(0xffefd9,13,38);
  }
  function restoreStage(r){
    const w=r.world;
    clearFade();resetScenery();
    for(const [mesh,visible] of w.seats)mesh.visible=visible;
    w.home.position.copy(w.pos);w.home.scale.copy(w.scale);w.home.updateMatrixWorld(true);
    ROOM=w.room;MESH_COLLIDERS=w.original;SURFACES=w.surfaces;occlusionTargets=w.view;
    skyFill.intensity=w.fill;moonLight.intensity=w.light;
    ceilLight.intensity=w.ceil;lampLight.intensity=w.lamp;scene.fog=w.fog;
    camera.fov=baseFov;camera.updateProjectionMatrix();
  }

  function decorate(){
    const art=HomeRunArt,r=level;
    const mint=0x22c4aa,orange=0xff8243,blue=0x3784ea,purple=0x8868e5,
          red=0xf74e5b,yellow=0xffbd25;
    // The mat belongs to this course only. One small texture, no extra downloads.
    const mat=canvasTex(1024,768,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,w*.25,h);
      g.addColorStop(0,"#4fa6c8");g.addColorStop(1,"#4076b5");
      c.fillStyle=g;c.fillRect(0,0,w,h);
      for(let i=0;i<16;i++)for(let j=0;j<12;j++){
        c.fillStyle=(i+j)%2?"#ffffff0a":"#172a730a";c.fillRect(i*64,j*64,64,64);
      }
      c.strokeStyle="#a0e5dc";c.lineWidth=14;c.strokeRect(8,8,w-16,h-16);
      c.strokeStyle="#ffffeba8";c.lineWidth=3;c.setLineDash([9,8]);c.strokeRect(22,22,w-44,h-44);
      for(let i=0;i<6;i++)for(let j=0;j<4;j++){
        const x=84+i*162+32*(j%2),y=99+j*184+(i%2)*44;
        c.fillStyle="#e4ffff5a";c.beginPath();
        for(const [u,v,r] of [[-21,2,13],[-5,-5,19],[14,1,14],[25,6,9]]){
          c.moveTo(x+u+r,y+v);c.arc(x+u,y+v,r,0,Math.PI*2);
        }
        c.fill();
        c.fillStyle=(i+j)%3?"#ffffff96":"#ffe47b";c.beginPath();
        for(let n=0;n<10;n++){
          const a=n*Math.PI/5-.92,r=n%2?5:12;
          c.lineTo(x+54+r*Math.cos(a),y+78+r*Math.sin(a));
        }
        c.closePath();c.fill();
      }
    });
    const rug=add(new THREE.Mesh(new THREE.PlaneGeometry(17.8,13.35),
        new THREE.MeshBasicMaterial({map:mat})),0,-1.67,-3.52);
    rug.rotation.x=-Math.PI/2;
    const slab=(shape,x,z,y,w,d,h,color)=>{
      const obj=add(shape(w,h,d,color),x,y-h,z);
      return {obj,box:solid(obj,w,h,d)};
    };
    function sign(x,y,z,dir){
      const obj=add(art.sign(dir,dir===0?0x009f8c:0x146cc9),x,y,z);
      obj.scale.setScalar(1.38);obj.rotation.x=-.27;
    }
    // First jumps run across the screen. The diving board then launches
    // the player into the screen, followed by a left turn over a bridge.
    slab(art.block,0,0,1,3.2,3.2,.72,mint);
    sign(.85,1,-.95,1);
    slab(art.book,3.15,0,1.26,2.03,2.35,.43,red);
    slab(art.block,5.95,0,1.48,2.5,2.90,.83,yellow);
    sign(6.87,1.48,-.98,0);
    slab(art.bridge,5.95,-2.7,1.48,1.60,2.50,.27,blue);
    const pad=add(art.pad(.75),5.95,1.48,-3.24);
    solid(pad,1.30,.21,1.30);
    r.pads=[{x:5.95,z:-3.24,y:1.69,r:.54}];
    slab(art.block,5.95,-5.96,2.39,3.0,3.04,.83,blue);
    sign(5.18,2.39,-6.91,-1);
    slab(art.bridge,2.875,-5.96,2.39,3.15,1.9,.29,mint);
    slab(art.bridge,-.275,-5.96,2.39,3.15,1.9,.29,mint);
    slab(art.block,-3.35,-5.96,2.39,3,3,.75,mint);
    sign(-2.39,2.39,-7.03,0);
    // A bonus jump to the TV side. The course continues past both flags
    // even if the player skips every star and the chest.
    slab(art.book,-6.50,-5.96,2.57,2.10,2.20,.41,purple);
    r.chest=add(art.chest(),-6.5,2.57,-6.05);
    r.chest.scale.setScalar(1.64);
    slab(art.book,-3.35,-9.17,2.60,2.5,2.1,.44,orange);
    r.ferry=slab(art.platform,-3.35,-11.98,2.70,2.36,2.18,.38);
    slab(art.block,-3.35,-14.99,2.80,2.8,2.6,.71,orange);
    sign(-2.49,2.8,-15.76,1);
    slab(art.bridge,0,-14.99,2.8,3.90,2.30,.27,yellow);
    slab(art.book,3.62,-14.99,3.09,2.16,2.42,.47,blue);
    slab(art.block,6.55,-14.99,3.36,2.55,2.7,.73,mint);
    // A solid cushion meets the approach at z=-16.34. Its vertical face
    // is grabbable from below and also clearable with a double jump.
    slab(art.block,6.55,-17.69,4.66,2.55,2.7,1.30,orange);
    const up=add(art.arrow(),6.55,3.78,-16.30);
    up.scale.setScalar(2.36);
    sign(7.43,4.66,-18.47,0);
    slab(art.bridge,6.55,-20.42,4.66,1.83,2.76,.29,purple);
    slab(art.block,6.55,-23.1,4.66,2.6,2.6,.64,purple);
    sign(5.82,4.66,-23.92,-1);
    slab(art.book,3.58,-23.1,4.93,2.1,2.33,.43,red);
    slab(art.block,.55,-23.1,5.18,2.8,2.84,.81,yellow);
    sign(-.30,5.18,-23.84,0);
    slab(art.bridge,.55,-25.67,5.18,1.90,2.3,.31,mint);
    slab(art.block,.55,-28.32,5.18,3.45,3.0,.73,mint);
    r.arch=add(art.goal(),.55,5.18,-28.55);
    r.arch.scale.setScalar(1.88);
    r.arch.userData.light.visible=true;
    r.checks=[[-3.35,2.39,-5.96],[-3.35,2.80,-14.99],[6.55,4.66,-17.69]];
    for(const [i,[x,y,z]] of r.checks.entries()){
      const flag=add(art.flag(i===2?yellow:red),x-1.05,y,z-.62);
      flag.scale.setScalar(1.12);
    }
    const markers=[
      [3.15,1.70,0],[5.95,3.15,-4.79],[1.26,2.89,-5.96],[-6.5,3.43,-6.05],
      [-3.35,2.98,-9.17],[-3.35,3.08,-11.98],[3.62,3.48,-14.99],
      [6.55,5.14,-17.69],[3.58,5.35,-23.1],[.55,5.63,-26.1]
    ];
    const star=art.star();
    r.items=markers.map(([x,y,z],i)=>({obj:add(i?star.clone():star,x,y,z),y}));
    for(const [x,y,z,axis,range] of [[2.33,2.39,-5.96,"x",.89],[.19,2.8,-14.99,"z",.78],[6.55,4.66,-21.06,"z",.84]]){
      const model=seeker.ghost.clone();
      model.scale.setScalar(.425);model.visible=true;
      r.foes.push({obj:add(model,x,y,z),x,y,z,axis,range});
    }
    // A dark contact spot and a turquoise ring show exactly where a jump will land.
    const shade=canvasTex(96,96,c=>{
      const g=c.createRadialGradient(48,48,1,48,48,47);
      g.addColorStop(0,"#241331d4");g.addColorStop(.5,"#2413317b");g.addColorStop(1,"#24133100");
      c.fillStyle=g;c.fillRect(0,0,96,96);
    });
    const marker=new THREE.Mesh(new THREE.PlaneGeometry(.71,.66),
      new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
    marker.rotation.x=-Math.PI/2;
    r.shadow=add(marker,0,0,0);
    r.ring=add(new THREE.Mesh(new THREE.RingGeometry(.227,.264,30),
      new THREE.MeshBasicMaterial({color:0x86fff7,depthWrite:false})),0,0,0);
    r.ring.rotation.x=-Math.PI/2;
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
    r.prevY=r.floor=y;r.edge=0;
    r.follow={dx:r.at?0:.85,dz:-.45,angle:.60,y:y+.22,d:clamp(5.42/clamp(camera.aspect,.46,.78),7.25,10.85)};
    r.ring.visible=false;r.shadow.position.set(x,y+.026,z);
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
    level={root,previous,items:[],foes:[],time:0,stars:0,lives:startingLives,bonusFor:0,stomps:0,
      treasure:false,checkpoint:[0,1,0],at:0,shown:new Set(),slot:read().slot,tip:0};
    setStage(level);
    scene.add(root);
    decorate();
    G.mode="adventure";G.phase="play";G.startTime=performance.now();
    G.hideDist=G.hideDistTarget=1.5;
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
    hud();tip("往右跑，跳上紅色書本 →",3.4);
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
    }else text+="\n從第一關起點重新挑戰，恢復 "+startingLives+" 條命。";
    $("btnAgain").textContent=won?"再玩一次":"從第一關重來";
    stopInput();
    $("runHUD").hidden=true;
    endGame(won,won?(r.stars===total?"滿星過關！":"我家過關！"):"生命用完了",text);
  }
  function collect(r){
    // Pickups stay hidden through respawns. Award each threshold once, even at full starting lives.
    r.stars++;
    if(r.stars%starsPerLife===0){
      r.lives++;
      r.bonusFor=2;
      burst(playerPos.clone(),aqua,16,1.1);
      tone(800,1480,.24,"sine",.22);
    }else tone(720+r.stars*40,1150+r.stars*40,.14,"sine",.15);
    hud();
  }
  function spring(r){
    const p=playerPos;
    const pad=r.pads.find(q=>Math.hypot(p.x-q.x,p.z-q.z)<q.r);
    if(!pad){r.onPad=false;return}
    if(!G.grounded||G.climb||r.onPad||Math.abs(p.y-pad.y)>.11)return;
    r.onPad=true;G.grounded=false;G.airJump=true;
    G.vy=5.34;G.airVX=moveVel.x*.35;G.airVZ=moveVel.z*.35;
    burst(p.clone(),aqua,12,.78);sfxWhoosh();
  }
  function beforeMove(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    const {obj,box}=r.ferry;
    const x=-3.35+1.03*Math.sin((r.time+dt)*1.76);
    const carry=G.grounded&&!G.climb&&Math.abs(playerPos.y-box.maxY)<.015&&
      Math.abs(playerPos.x-obj.position.x)<=1.19&&Math.abs(playerPos.z-obj.position.z)<=1.11;
    const dx=x-obj.position.x;
    obj.position.x=x;box.minX=x-1.18;box.maxX=x+1.18;
    r.items[5].obj.position.x=x;
    if(carry)movePlayerBy(dx,0,box);
    // A brief grace window makes a jump at the last few pixels of an edge reliable.
    if(G.grounded&&!G.climb)r.edge=.105;
    else r.edge=Math.max(0,r.edge-dt);
  }
  function lateJump(){
    if(!level?.edge||G.climb||G.grounded||G.airJump||G.vy>0||G.phase!=="play")return;
    G.grounded=true;level.edge=0;
  }
  function lose(r,fell){
    r.lives--;r.bonusFor=0;hud();sfxWrong();
    if(!r.lives){finish(false);return}
    spawn();tip((fell?"掉落":"撞到小鬼")+" −1 命，"+(r.at?"從小旗繼續":"回到起點"),1.6);
  }
  function enemies(r,dt){
    const p=playerPos;
    r.immunity=Math.max(0,r.immunity-dt);
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const pos=f.obj.position;
      pos[f.axis]=f[f.axis]+Math.sin(r.time*1.9)*f.range;
      pos.y=f.y+.02*Math.sin(r.time*3);
      f.obj.rotation.y=.40*Math.cos(r.time*1.9);
      if(Math.hypot(p.x-pos.x,p.z-pos.z)>.305||p.y+BODY_HEIGHT<pos.y+.04)continue;
      const top=pos.y+.59;
      if(p.y>top)continue;
      if(!G.climb&&G.vy<=0&&r.prevY>=top-.16){
        f.obj.visible=false;r.stomps++;
        G.vy=3.18;G.airJump=true;G.grounded=false;
        burst(pos.clone(),aqua,16,1);sfxPop();tip("踩到小鬼！",1.1);
      }else if(!r.immunity){
        lose(r,false);return;
      }
    }
  }
  function guide(r,p){
    let msg="";
    if(p.z>-1.8&&p.x>4.8)msg="往上推，踩跳床彈到藍色積木";
    else if(p.z< -4.45&&p.z>-7.42&&p.x>4.6)msg="往左過橋，跳過或踩到小鬼";
    else if(p.z< -7.6&&p.z> -10.35)msg="等移動平台靠近，再跳上去";
    else if(p.z< -13.6&&p.z> -16.4&&p.x>5.12)msg="靠近高牆，按「爬」再向上推";
    else if(p.z< -21.75&&p.x>4.95)msg="往左跳過書本，再往窗邊跑";
    else if(p.z< -21.75&&p.x<2.1)msg="穿過星星拱門就過關！";
    if(msg&&!r.shown.has(msg)){r.shown.add(msg);tip(msg,2.4)}
  }
  function tick(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    r.time+=dt;
    if(r.bonusFor>0&&(r.bonusFor-=dt)<=0)bonusLabel();
    if(r.tip>0&&(r.tip-=dt)<=0)$("runTip").textContent="";
    const p=playerPos;
    if(G.climb||G.grounded)r.floor=p.y;
    if(p.y<.34||p.y<r.floor-1.44){lose(r,true);return}
    spring(r);
    for(const [i,s] of r.items.entries()){
      const m=s.obj;
      if(!m.visible)continue;
      m.position.y=s.y+.055*Math.sin(r.time*3+i);
      m.rotation.set(-.42,.6*Math.sin(r.time*2+i),0);
      m.scale.setScalar(1.91);
      if(Math.hypot(p.x-m.position.x,p.z-m.position.z)<.52&&
        p.y<=m.position.y+.65&&p.y+BODY_HEIGHT*1.55>=m.position.y-.35){
        m.visible=false;burst(m.position.clone(),gold,11,.74);collect(r);
      }
    }
    if(!r.treasure&&Math.hypot(p.x+6.5,p.z+6.05)<.64&&p.y>2.46&&p.y<3.48){
      r.treasure=true;
      const heal=r.lives<startingLives;
      if(heal)r.lives++;
      burst(r.chest.position.clone(),gold,20,1.3);hud();sfxFound();
      tip(heal?"找到隱藏寶箱！+1 命":"找到隱藏寶箱！");
    }
    if(r.treasure)r.chest.userData.lid.rotation.x=Math.max(-1.3,r.chest.userData.lid.rotation.x-dt*5);
    guide(r,p);
    if(G.grounded&&!G.climb){
      for(let i=r.at;i<r.checks.length;i++){
        const [x,y,z]=r.checks[i];
        if(Math.abs(p.x-x)<1.32&&Math.abs(p.z-z)<1.27&&Math.abs(p.y-y)<.04){
          r.checkpoint=r.checks[i];r.at=i+1;
          burst(p.clone(),aqua,16,1.15);tone(578,966,.25,"sine",.13);
          tip(["第 1 面旗！前進或往左找寶箱","第 2 面旗！往右過橋","第 3 面旗！沿木橋往前"][i],2.1);
          break;
        }
      }
    }
    enemies(r,dt);
    if(G.phase!=="play")return;
    if(Math.abs(p.x-.55)<.91&&Math.abs(p.z+28.55)<.48&&p.y>=5.11&&p.y<6.58){finish(true);return}
    const floor=supportHeight(p.x,p.z,p.y+.05,true);
    r.shadow.visible=!G.climb&&floor>0;
    r.shadow.position.set(p.x,floor+.026,p.z);
    r.ring.position.copy(r.shadow.position);
    r.ring.visible=r.shadow.visible&&!G.grounded;
    r.prevY=p.y;
  }

  // Lead turns while leaving the joystick screen-relative. Track the ground
  // more strongly than jump height, so takeoff and landing stay visible together.
  function view(dt){
    const r=level,p=playerPos;
    if(!r)return;
    const a=r.follow;
    let lead=p.z>-2?1:p.z>-8?-1:p.z>-12?0:p.z>-17?1:-1;
    if((p.z>-4.5&&(p.x>4.8||p.z<-1.8))||
       (p.z< -4.5&&p.z> -13.5&&p.x< -2.1&&p.x> -4.7)||
       (p.z< -13&&p.z> -22&&p.x>5.2)||(p.z< -21&&p.x<1.9))lead=0;
    const zoom=clamp(G.hideDistTarget/1.5,.85,1.24);
    const vf=53,wide=clamp(camera.aspect,.46,.78);
    const d=clamp(5.42/wide,7.25,10.85)*zoom;
    const dir=Math.abs(moveVel.x)>.72?Math.sign(moveVel.x):lead;
    // Drag briefly to peek; release to return to the route automatically.
    if(lookId==null){
      const ease=Math.exp(-dt*3.5);camYaw*=ease;eyeTilt*=ease;
    }
    camYaw=clamp(camYaw,-.60,.60);eyeTilt=clamp(eyeTilt,-.65,.65);
    const k=1-Math.exp(-dt*6);
    a.dx+=((dir*.74-camYaw*2.3)-a.dx)*k;
    a.dz+=((lead===0?-1.24:-.38)-eyeTilt*1.82-a.dz)*k;
    a.angle+=((lead===0?.72:.58)-eyeTilt*.25-a.angle)*k;
    a.d+=(d-a.d)*k;
    const floor=r.floor+clamp(p.y-r.floor,-.42,1.7)*.32;
    a.y+=(floor+.22-a.y)*(1-Math.exp(-dt*8));
    if(Math.abs(camera.fov-vf)>.001){camera.fov=vf;camera.updateProjectionMatrix()}
    const x=p.x+a.dx,z=p.z+a.dz;
    camera.position.set(x,a.y+Math.sin(a.angle)*a.d,z+Math.cos(a.angle)*a.d);
    camera.lookAt(x,a.y,z);
    player.group.visible=true;
    player.group.scale.setScalar(HIDDEN_SCALE*1.55);
    if(fpHand)fpHand.visible=false;
  }
  function exit(){
    const r=level;
    if(!r)return;
    level=null;
    $("btnAgain").textContent="再玩一次";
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
    restoreStage(r);G.climbBox=null;G.climbPole=null;
    if(r.previous!==currentBase)applyMap(r.previous,null);
  }
  function restart(){
    goMenu();
    start();
  }
  window.HomeRun={start,exit,restart,help,tick,view,beforeMove,lateJump,get active(){return !!level}};
})();
