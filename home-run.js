// 小白大冒險 1-1 to 1-20. Share the scenes, player, input and camera with hide-and-seek.
// Only props and collision boxes owned by this level live for the duration of a run.
(()=>{
  "use strict";
  if(window.HomeRun)return;
  const {courses,last,total,startingLives,read,save,continuation,progress:soloProgress}=runSoloData;
  const starsPerLife=20,rainStars=20,roundsPerRefill=30,waterRefill=60;
  const bossAt=r=>r.team?Math.floor(r.goal*.8):16;
  // Older co-op rooms and the free-search preview still use the star goal.
  const bossReady=r=>r.bossGate?r.journey.count===3:r.stars>=bossAt(r);
  const gateReady=r=>r.journey?.count===3&&(!r.bossGate||r.boss.hp===0&&r.journey.gates.length===1);
  const huntingBoss=r=>r.bossGate&&r.journey.count===3&&r.boss.hp>0;
  const pickupReach=.56,sofaSeat=onItem("windowseat",0,.669,.28);
  const ghostContact=.305,stompReach=ghostContact+.05;
  const starReach=r=>r.heroIndex===0 ? .9 : pickupReach;
  const ammoReward="子彈 +"+roundsPerRefill+" 發";
  const poleHeight=3.6,maxFlagScore=5000,scorePerLife=10000;
  const gold=[0xffb425,0xffef83,0xffffff],aqua=[0x64ecd5,0xd9faff,0xffffff];
  let level=null;
  // A single narrator across the solo and co-op scenes. Keep at most one
  // timely follow-up. A delayed mobile decoder must never speak in a new level.
  const voice=window.HomeRunNarration=(()=>{
    const audible=r=>r===level&&r?.enhanced&&!r.preview&&voiceReady();
    const channel=createGameNarrator(audible);
    const {stop}=channel;
    const reactions=new Set(["bump","fall","empty","stomp","pop","chest","chain","star"]);
    // Keep the event's priority and cooldown, but play the selected take
    // instead of alternating with the legacy "Fun" recording.
    const lines={map1:"runStart",star:"runStar",bump:"runHit",boss:"runBoss",win:"runWin"};
    function say(id){
      const r=level;
      if(!audible(r))return;
      const clips=window.GameAssets?.narration?.clips;
      const line=lines[id];
      const result=id==="win"||id==="retry"||id==="teamRetry";
      if(id==="win")id=!r.branch?"finish":r.number===last?"final":"win";
      const clip=clips?.[line]?line:id;
      if(!clips?.[clip])return;
      // Quick reactions expire with the action. Never queue them behind instructions.
      const reaction=reactions.has(id);
      if(reaction&&channel.current)return;
      if((r.sharedKeys||r.bossGate)&&id==="key2"&&channel.current?.id==="key1")stop();
      // Never play a delayed request for missing relics after the portal opens.
      if(id==="portal"&&(channel.current?.id==="findKeys"||channel.pending?.id==="findKeys")){
        if(channel.current?.id==="findKeys")stop();
        else channel.pending=null;
      }
      const priority=result?5:id==="boss"||id==="defeat"?4:
        id.startsWith("map")||id==="portal"||id==="bonus"||id==="findKeys"||id==="guideGate"?3:
        id==="route"||id==="half"||id==="ten"||id==="chain"?1:2;
      const now=performance.now();
      if(!result){
        const history=r.voiceTimes??=new Map();
        if(now-(history.get(id)??-Infinity)<(id==="chain"?11000:18000))return;
        history.set(id,now);
      }
      const cue={id:clip,level:r,priority,shuffle:id==="chain",until:now+(reaction?900:4500)};
      if(channel.current){
        if(priority>=4||priority>channel.current.priority&&priority>=3)stop();
        else{
          if((channel.current.priority<4||priority===3&&r.gateRun&&channel.current.priority===4)&&(!channel.pending||priority>=channel.pending.priority))channel.pending=cue;
          return;
        }
      }
      channel.play(cue);
    }
    return {say,stop};
  })();
  function tip(message,seconds=2){
    $("runTip").textContent=message;
    level.tip=seconds;
    level.bedHint=null;
  }
  function bonusLabel(){
    const {stars,bonusFor}=level;
    const label=$("runBonus");
    label.classList.remove("jumping");
    label.classList.toggle("bossMeter",!!level.boss?.active);
    if(level.boss?.active){
      const {name,hp,max}=level.boss;
      label.classList.remove("gained");
      label.style.setProperty("--hp",hp*100/max+"%");
      if(level.boss.spec){
        const title=document.createElement("b");
        title.textContent=name;
        label.style.setProperty("--boss-hue","#"+level.boss.spec.color.toString(16).padStart(6,"0"));
        label.replaceChildren(title," "+hp+"/"+max);
      }else label.textContent=name+" "+hp+"/"+max;
      return;
    }
    delete label.dataset.cast;
    if(level.heroIndex===3){
      label.classList.remove("gained");
      label.textContent="掉落自動返回";
      return;
    }
    label.classList.toggle("gained",bonusFor>0);
    if(bonusFor>0)label.textContent=stars===level.goal?"滿星！+1 命":"星星獎勵 +1 命";
    else label.textContent="再 "+(starsPerLife-lifeStars(level)%starsPerLife)+" 星 +1 命";
  }
  function hud(){
    const {lives,stars}=level;
    const invincible=level.heroIndex===3;
    $("runLives").textContent=invincible?"無敵":lives+" 命";
    $("runHearts").setAttribute("aria-label",invincible?"星寶無敵":"剩餘 "+lives+" 條命");
    $("starCount").textContent=stars+" / "+level.goal;
    bonusLabel();
  }
  function outfit(){
    const art=playerBook.readHeroArt(level.heroIndex);
    level.gear.userData.setHat(art?.hat);
    level.suit.usePaint(!!art);
    resetPaintSet(paintParts);
    if(art)for(const key of Object.keys(paintParts))applyStudioPaint(paintParts,key,art);
  }
  function showHeroProfile(){
    const hero=runHeroes.list[level.heroIndex],profile=$("runHeroProfile");
    profile.hidden=false;
    profile.style.setProperty("--accent",hero.accent);
    profile.style.setProperty("--shade",hero.shade);
    profile.innerHTML=runHeroes.portrait(level.heroIndex,"settings")+"<div><strong>"+hero.name+" · "+hero.skill+"</strong><small>"+hero.detail+"</small></div>";
    const label=document.createElement("small");
    label.className="runPaint";
    label.textContent="使用個人彩繪，回到大廳可修改造型";
    profile.append(label);
  }
  function help(box){
    showHeroProfile();
    if(level.junction){
      box.innerHTML='<div class="gameBrief"><b>密道選路</b><br>推搖桿對準前方的平台，按跳躍落在想去的關卡。掉下去不扣命，離開後可從首頁續玩。</div>';
      return;
    }
    if(level.explore){
      const goal=level.bossGate?(level.sharedKeys?' · 合作密道</b><br>全隊分頭收齊 3 把鑰匙，合力擊敗魔王。任一隊員站穩在魔王倒下處的光圈內，全隊一起過關。':
        ' · 密道探險</b><br>找齊「'+level.journey.token+'」× 3，擊敗魔王後，站進魔王倒下處的光圈過關。'):
        level.sharedKeys?' · 合作密道</b><br>全隊分頭找齊 3 把鑰匙，任一隊員站穩在密道光圈內，全隊一起過關。':
        level.branch?' · 密道探險</b><br>找齊「'+level.journey.token+'」× 3，站穩在光圈內即可過關。':
        ' · 自由尋星</b><br>不限時，找齊 '+level.goal+' 顆星就過關。';
      box.innerHTML='<div class="gameBrief"><b>'+level.name+goal+'點上方按鈕可以開關路線。滑動轉身，連跳或貼牆按「爬」。'+
        adventureHelp(level)+
        (level.sharedKeys?'<br>星星也全隊共用，不必集滿。水槍和道具先撿先得。':level.team?'<br>全隊分頭找星，收集進度共用。水槍和道具先撿先得。':'')+
        '<br>遇到幽靈可以繞開、踩掉或射擊。'+(level.heroIndex===3?'星寶被撞不扣命。':'被撞會少一條命，重生保留星星。')+
        (level.preview?'試玩不影響正式進度。':'<br>每把水槍補 '+waterRefill+' 發，剩彈可帶到下一關。撿到翅膀後連按跳躍飛行，拿到時鐘可暫停幽靈。')+
        '<br>吸星範圍 '+starReach(level)+' 公尺，飛行 '+powerSeconds(level,"wings")+' 秒。沿路連吃星星，音效會跟著變化。每 '+starsPerLife+' 顆加 1 命，進度可帶到下一關。'+
        '<br>'+(level.bossGate?'收齊 3 把鑰匙':'收集 '+bossAt(level)+' 星')+'會引來'+level.boss.name+'（'+level.boss.max+' 滴血）。看到「'+level.boss.spec.move+'」就'+dodgeHints[level.boss.spec.kind]+'。飛撲時離開紅圈，翻滾時往兩旁閃，光波靠近時跳起來。魔王現身時可無限補射，擊敗加 1 命。'+(level.bossGate?'':level.gateRun?'也可繞開魔王去走密道。':'也能直接收齊剩下的星星。')+'</div>';
      return;
    }
    if(level.trial){
      box.innerHTML='<div class="gameBrief"><b>1-1　我家 · 橫向試玩</b><br>向右跑，上下推搖桿可走進前後兩條路。按跳躍再按一次就能二段跳。從上方踩小鬼，或繞到牠背後。<br>走進藍色風道會滑到客廳。沿途收集十顆星，跳落沙發上的金圈，彈起後往右推，碰到旗桿就過關。<br>這次試玩不會改變正式進度。</div>';
      return;
    }
    box.innerHTML='<div class="gameBrief"><b>'+('1-'+level.number+'　'+level.name)+'</b>　勾勾是重生點。'+(level.team?'<br>全隊同畫面，跑太遠會等隊友。隊友會互相推擠，星星和子彈先撿先得。':'')+'<br>每罐補 '+roundsPerRefill+' 發，剩餘子彈可累加並帶到下一關。輕點瞄準，滑動視角或閒置 2 秒回正。點按單發，按住發射鍵或 E 連發，拖曳發射鍵微調。射程 8 公尺，不能穿牆。<br>左手移動，右手滑動環看、雙指縮放。'+(level.heroIndex===2?'連按三下可三段跳':'連按兩下可二段跳')+'，貼牆按「爬」後往上推。<br>跳起來落在床面才會彈，落在金圈彈得最高。彈起後推向旗桿。彈向旗桿後不能連跳，第一次碰桿就計分，最高 '+maxFlagScore+' 分。<br>'+(level.heroIndex===3?'碰到小鬼或魔王攻擊都不扣命。掉落會回到重生點，保留星星與子彈。':'每 '+scorePerLife+' 分或 '+starsPerLife+' 顆星各加 1 命，跨關累積。命數不足 '+startingLives+' 時寶箱可補 1 命。掉落或撞鬼從勾勾繼續，'+(level.team?'全隊命用完從第一關重來。':'命用完可從本關起點重玩，恢復 '+startingLives+' 條命。'))+'</div>';
    const balance=document.createElement("b");
    balance.textContent="累計 "+level.score+" 分　★ "+lifeStars(level)%starsPerLife+" / "+starsPerLife;
    box.firstElementChild.append(document.createElement("br"),balance);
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
    r.world.hidden=[];
    if(r.explore){
      // Use the house's actual surfaces, steps, bounds and view blockers.
      occlusionTargets=occlusionTargets.slice();
      return;
    }
    const hide=mesh=>{r.world.hidden.push([mesh,mesh.visible]);mesh.visible=false};
    if(r.number===10){
      // Adventure-only scenery. Reuse the indoor light rig, without registering
      // an empty station in the competitive map list or changing its colliders.
      hide(home);
      r.clockWorld=new THREE.Group();
      r.root.add(r.clockWorld);
      r.world.bg=scene.background;
      currentBase="chronocat";
      ROOM={x:11,z:32,h:17};
      MESH_COLLIDERS=[];SURFACES=[];occlusionTargets=[];
      skyFill.intensity=1.97;moonLight.intensity=1.88;
      ceilLight.intensity=lampLight.intensity=0;
      scene.background=new THREE.Color(0x94dcff);
      scene.fog=new THREE.Fog(0xb3e5ff,10,27);
      return;
    }
    if(r.native){
      // Keep outdoor geometry and walkable faces at their original scale.
      ROOM={...ROOM,h:Math.max(ROOM.h,17)};
      MESH_COLLIDERS=r.number===5?[]:MESH_COLLIDERS.slice();
      SURFACES=[];occlusionTargets=[];
      return;
    }
    if(r.office){
      home.scale.set(3.65,4.2,5);
      home.position.set(.6,-5.65,-10);
    }else{
      // Clear the air above the counter and the two alternate paths.
      for(const {id,groups} of MAP_ITEMS.home)for(const group of groups){
        if(r.trial&&["stairs2","shrine","homeShelf","longseat"].includes(id)){hide(group);continue}
        if(id.startsWith("chair1_"))hide(group);
        if(id==="kitchen2"||id==="counter2"||id==="stairs2"){
          for(const mesh of group.children){
            const {x,y}=mesh.position;
            if(id==="stairs2"?Math.abs(x)>.55:y>(id==="counter2"?1.55:2))hide(mesh);
          }
        }
      }
      for(const mesh of home.children){
        const {x,y,z}=mesh.position;
        if((z===2.33&&y>2)||(x===4.713&&z>3.9))hide(mesh);
      }
      home.scale.set(4.5,4.1,4.5);
      home.position.set(0,-1.72,-.6);
    }
    home.updateMatrixWorld(true);
    ROOM={x:15,z:34,h:11};
    MESH_COLLIDERS=[];SURFACES=[];occlusionTargets=[];
    skyFill.intensity=1.99;moonLight.intensity=1.93;
    ceilLight.intensity=lampLight.intensity=0;
    scene.fog=new THREE.Fog(r.office?0xe5f2ff:0xffefd9,15,42);
  }
  function restoreStage(r){
    weather.clear();
    if(r.junction){
      r.junction.clouds.dispose?.();
      colliders=r.junction.previousBoxes;
      scene.background=r.junction.previousSky;
      document.body.classList.remove("runIsland");
      $("islandSign").hidden=true;
    }
    const w=r.world;
    if(r.clockWorld){currentBase="home";scene.background=w.bg}
    for(const [obj,y] of r.raisedLamps||[])obj.position.y=y;
    for(const [obj,x,z] of r.displays||[]){obj.position.x=x;obj.position.z=z}
    clearFade();resetScenery();
    for(const [mesh,visible] of w.hidden)mesh.visible=visible;
    w.home.position.copy(w.pos);w.home.scale.copy(w.scale);w.home.updateMatrixWorld(true);
    ROOM=w.room;MESH_COLLIDERS=w.original;SURFACES=w.surfaces;occlusionTargets=w.view;
    skyFill.intensity=w.fill;moonLight.intensity=w.light;
    ceilLight.intensity=w.ceil;lampLight.intensity=w.lamp;scene.fog=w.fog;
    camera.fov=baseFov;camera.updateProjectionMatrix();
  }

  function slab(shape,x,z,y,w,d,h,color,label){
    const obj=add(shape(w,h,d,color,label),x,y-h,z);
    const box=solid(obj,w,h,d),art=HomeRunArt;
    box.footing=shape===art.plinth?(label==="wood"||label==="tile"?label:"stone"):
      shape===art.book||shape===art.folder?"soft":shape===art.key||shape===art.ruler?"tile":
      shape===art.platform||shape===art.shuttle||shape===art.copier?"metal":"wood";
    // Only jump impacts use the padded sound. Keep footsteps, visuals and
    // collision geometry unchanged, including on the ship's tan platforms.
    box.softLanding=shape===art.platform||shape===art.shuttle||shape===art.challengeDeck||
      (shape===art.plinth&&currentBase==="onepiece");
    return {obj,box};
  }
  function sign(x,y,z,dir){
    const obj=add(HomeRunArt.sign(dir,dir===0?0x009f8c:0x146cc9),x,y,z);
    obj.scale.setScalar(1.38);obj.rotation.x=-.27;
  }
  function slide({obj,box},axis,amp,rate,item){
    level.slides.push({obj,box,axis,amp,rate,item,origin:obj.position[axis]});
  }
  // The marked axis runs across the approach. Keep the star and the locals
  // on this deck in the same coordinate system as the moving collider.
  function shuttle(x,z,y,w,d,axis,amp,rate,item){
    const color=level.difficulty<16?0x118db9:level.difficulty<19?0x6353be:0xd05429;
    const deck=slab(HomeRunArt.shuttle,x,z,y,w,d,.30,color,axis);
    slide(deck,axis,amp,rate,item);
  }
  // Reuse the old landings for lifts and timed decks. Checkpoints, the
  // launch pad, and the final climb on each course remain fixed.
  function challengeDeck(x,z,y,w,d,amp=0){
    const deck=slab(HomeRunArt.challengeDeck,x,z,y,w,d,.26,!amp);
    deck.box.footing="metal";
    const rate=1.22+.10*(level.difficulty-8);
    (level.decks??=[]).push({...deck,origin:y,amp,rate,elapsed:0});
  }
  function bindLift(s,r){
    const riders=s.riders=[];
    for(const f of r.foes)if(onDeck(s,f.x,f.y,f.z))riders.push(f,f.obj.position);
    r.markers.forEach(([x,y,z],i)=>{
      if(onDeck(s,x,y-.40,z))riders.push(r.items[i],r.items[i].obj.position);
    });
    r.ammoSpots.forEach(([x,y,z],i)=>{
      if(onDeck(s,x,y,z))riders.push(r.pickups[i],r.pickups[i].obj.position);
    });
  }
  function moveLift(s,r,t,playing){
    if(!s.riders)bindLift(s,r);
    const {obj,box,origin,rate,amp}=s,p=playerPos;
    const top=origin+amp*Math.sin(t*rate),dy=top-box.maxY;
    if(playing&&!r.flagFlight){
      if(G.climb&&G.climbBox===box)G.climbTop=top;
      if(!G.climb&&G.grounded&&onDeck(s,p.x,p.y,p.z))p.y=top;
      // Catch descending feet when the surface rose past them in one tick.
      if(!G.climb&&!G.grounded&&G.vy<0&&p.y>=box.maxY&&p.y<top&&onDeck(s,p.x,box.maxY,p.z))p.y=top;
    }
    for(const rider of s.riders){
      rider.y+=dy;
      if(rider.hover!==undefined)rider.hover+=dy;
    }
    box.maxY=top;obj.position.y=box.minY=top-.26;
  }
  function timedDeck(s,r,dt){
    // Each runner gets their own two seconds, even when a teammate just
    // crossed. Removing the collider also releases the climb / sight tests.
    const {obj,box}=s,p=playerPos;
    if(!s.elapsed){
      if(!G.grounded||G.climb||r.flagFlight||!onDeck(s,p.x,p.y,p.z))return;
      tone(760,460,.11,"triangle",.12);
      tip("橙板 2 秒後消失，快跳！",1.45);
    }
    s.elapsed+=dt;
    if(!obj.visible){
      if(s.elapsed<4)return;
      if(p.x>box.minX-.16&&p.x<box.maxX+.16&&p.z>box.minZ-.16&&p.z<box.maxZ+.16&&
        p.y<box.maxY&&p.y+BODY_HEIGHT>box.minY)return;
      MESH_COLLIDERS.push(box);
      obj.visible=true;s.elapsed=0;
      obj.userData.meter.scale.x=1;
      obj.children[0].material.emissive.setHex(0);
    }else if(s.elapsed>=2-1e-6){
      obj.visible=false;
      MESH_COLLIDERS.splice(MESH_COLLIDERS.indexOf(box),1);
      if(G.climb&&G.climbBox===box){G.climb=false;G.climbBox=null;G.grounded=false;G.vy=0}
      burst(obj.position.clone(),[0xff6730,0xffc442],10,.82);
      tone(286,115,.14,"triangle",.13);
    }else{
      obj.userData.meter.scale.x=1-s.elapsed/2;
      obj.children[0].material.emissive.r=(r.reduced?.32:.32+.2*Math.sin(s.elapsed*14))*s.elapsed;
    }
  }
  function onDeck({box:b},x,y,z){
    return Math.abs(y-b.maxY)<.015&&x>=b.minX-.01&&x<=b.maxX+.01&&z>=b.minZ-.01&&z<=b.maxZ+.01;
  }
  // One mesh for the route markers. The arrows lie flat so they still
  // point toward the landing if the player turns the camera around.
  function trail(arrows){
    const texture=canvasTex(128,128,c=>{
      c.lineJoin=c.lineCap="round";
      c.beginPath();c.arc(64,64,60,0,Math.PI*2);
      c.fillStyle="#126175";c.fill();
      c.lineWidth=5;c.strokeStyle="#a2fff1";c.stroke();
      for(const mid of [41,71]){
        c.beginPath();c.moveTo(35,mid+18);c.lineTo(64,mid);c.lineTo(93,mid+18);
        c.lineWidth=13;c.strokeStyle="#fff9ce";c.stroke();
      }
    });
    const marks=[];
    for(const [px,py,pz,dir] of arrows){
      const g=new THREE.PlaneGeometry(.82,.82);
      marks.push(g.rotateX(-Math.PI/2).rotateY(-dir*Math.PI/2).translate(px,py+.024,pz));
    }
    const geom=THREE.BufferGeometryUtils.mergeGeometries(marks);
    add(new THREE.Mesh(geom,new THREE.MeshBasicMaterial({map:texture,alphaTest:.5})),0,0,0);
  }
  function stairTrail(x,y,z,w,depth){
    // A contrasting lip makes each cream tread readable from above.
    const edges=[];
    for(let i=2;i<10;i++){
      const g=new THREE.PlaneGeometry(w-.08,.07);
      edges.push(g.rotateX(-Math.PI/2).translate(x,y(i)+.014,z(i)-depth/2+.08));
    }
    add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(edges),
      new THREE.MeshBasicMaterial({color:0xc5b098})),0,0,0);
    trail([...[8,6,4].map(i=>[x,y(i),z(i),0]),[x,y(2),z(2),-1],[x,y(2),.02,-1],
      [8.7,1.12,z(2),-1],[8.7,1.12,.02,-1],[5.95,1.48,z(2),0]]);
  }
  // The supporting surface has to reach the rim before we launch the
  // player, or a straight approach can collide with the side mid-bounce.
  function autoPad(x,y,z,radius){
    const obj=add(HomeRunArt.pad(radius),x,y,z);
    const box=solid(obj,radius*2,.21,radius*2);
    box.footing="soft";
    return {x,y:box.maxY,z,r:radius,obj};
  }
  // Trial axes are fixed throughout the course. Right goes toward the window
  // (-Z), up toward the TV wall (-X). Reuse the real counter and table tops.
  function trialLayout(r){
    const {book,block,bridge}=HomeRunArt;
    const teal=0x11c5b3,blue=0x358aef,red=0xff565f,sun=0xffb825,plum=0x9261ec;
    const top=(x,z,y,w,d,base=-1.72)=>MESH_COLLIDERS.push({
      minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:base,maxY:y,standable:true
    });
    // A forgiving first straight. A missed jump lands on the runner below.
    slab(block,-3.5,24.2,4.61,4.9,6.05,.82,teal);
    top(-7.76,19.58,4.61,13.2,3.22);
    slab(block,-3.5,21.67,5.27,1.56,1.34,.66,sun);
    slab(book,-3.5,16.85,3.73,4.1,2.25,.48,red);
    top(-5.22,9.885,2.69,7.16,11.745);
    top(-6.75,12.045,3.59,1.98,1.26,2.69);
    for(let i=0;i<5;i++)top(-7.55+i*.9225,7.05+(i%2)*1.485,2.69+(.27+.076*(i%3))*4.1,.69,.69,2.69);
    slab(block,-5,10.83,3.34,1.49,1.75,.65,plum);
    // Two ways across the rug. The rear wind tunnel carries the runner
    // over the gap, the near lane has a spring and an extra star.
    slab(bridge,-3.45,2.48,2.69,3.24,3.15,.38,teal);
    slab(block,-3.45,-.45,2.69,3.4,2.7,.91,blue);
    const springPad=autoPad(-3.45,2.69,-.81,.83);
    slab(block,-4.67,-5.23,3.44,6.15,4.55,1.06,teal);
    slab(book,-8.68,-5.2,3.94,1.95,2.51,.42,red);
    slab(book,-3.45,-8.77,3.44,3.25,2.53,.42,sun);
    shuttle(-3.45,-11.74,3.52,2.96,2.22,"x",.86,1.58,6);
    // Cross toward the front of the room to reach the books above the sofa.
    slab(block,-3.45,-15.62,3.64,3.55,3.95,.94,blue);
    slab(bridge,-.35,-15.62,3.64,2.68,2.4,.34,teal);
    slab(block,2.4,-15.62,3.64,2.92,3.82,.94,sun);
    slab(book,2.4,-19.31,4.17,3.32,2.44,.42,red);
    slab(book,2.4,-22.42,4.75,3.52,2.38,.56,plum);
    slab(block,2.4,-26.84,4.75,4.55,5.26,.92,teal);
    setupCourse(r,{
      start:[-3.5,4.61,25.64],goal:[2.4,4.75,-28.33],chest:[-8.68,3.94,-5.2],
      checks:[[-3.5,2.69,13.55],[-3.45,3.44,-6.15],[-3.45,3.64,-15.62],[2.4,3.64,-15.62]],
      hints:["往右跑，連按兩下可二段跳","踩小鬼！上下移動選路","等藍色滑板靠近再跳","往下推，過木橋","往右跳上書本，再跳向旗桿"],
      stars:[[-3.5,5.27,21.67],[-3.5,4.61,18.8],[-5,3.34,10.83],[-3.45,2.69,5.8],
        [-3.45,3.44,-4.4],[-6.58,3.44,-5.12],[-3.45,3.52,-11.74],[-.4,3.64,-15.62],
        [2.4,4.17,-19.31],[2.4,4.75,-22.42]],
      ammo:[],foes:[[-3.5,2.69,9.81,"x",1.17],[-4.91,3.44,-6.33,"z",.64],[.35,3.64,-15.62,"z",.78]],
      arrows:[[-3.5,4.61,23.65,0],[-3.5,3.73,16.88,0],[-3.48,2.69,11.8,0],[-6.58,2.69,5.84,0],
        [-3.45,2.69,1.6,0],[-3.45,3.44,-8.9,0],[-3.45,3.64,-15.62,1],[2.4,3.64,-16.22,0],[2.4,4.75,-24.94,0]]
    });
    r.pads.push(springPad);
    const path=new THREE.CatmullRomCurve3([[3.08,4.49],[3.08,3],[4.8,1.4],[5.18,-.15],[4.75,-1.72],[3.83,-3.04],[3.83,-4.06]]
      .map(([y,z])=>new THREE.Vector3(-6.58,y,z)));
    const glass=new THREE.MeshPhongMaterial({color:0x55f4ff,transparent:true,opacity:.23,depthWrite:false,side:THREE.DoubleSide});
    add(new THREE.Mesh(new THREE.TubeGeometry(path,48,.57,16,false),glass),0,0,0);
    const hoop=new THREE.TorusGeometry(.57,.048,8,32);
    const rim=new THREE.MeshStandardMaterial({color:0x17bad1,metalness:.38,roughness:.23});
    const shine=new THREE.MeshBasicMaterial({color:0xc4ffff});
    for(const t of [0,.025,.22,.42,.62,.82,.975,1]){
      const ring=add(new THREE.Mesh(hoop,t===0||t===1?rim:shine),...path.getPointAt(t).toArray());
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),path.getTangentAt(t));
      if(t===0||t===1)ring.scale.z=2;
    }
    r.tunnel=path;
    // Small, reusable dust puffs and a wind scarf make direction legible
    // even on the dark glass and the cream-coloured kitchen counter.
    const ball=new THREE.SphereGeometry(1,12,8);
    const cloth=new THREE.MeshStandardMaterial({color:0xf43449,roughness:.8});
    r.scarf=new THREE.Group();
    player.head.add(r.scarf);
    const collar=new THREE.Mesh(ball,cloth);
    collar.scale.set(.294,.095,.252);
    r.scarf.add(collar);
    r.tail=new THREE.Mesh(ball,cloth);
    r.tail.scale.set(.102,.048,.32);
    r.tail.position.set(.02,.01,-.43);
    r.scarf.add(r.tail);
    const eye=new THREE.MeshBasicMaterial({color:0x142340});
    for(const s of [-1,1]){
      const dot=new THREE.Mesh(ball,eye);
      dot.scale.set(.035,.059,.032);dot.position.set(.117*s,.199,.19);
      r.scarf.add(dot);
    }
    r.dust=Array.from({length:6},()=>{
      const puff=add(new THREE.Mesh(ball,new THREE.MeshBasicMaterial({color:0xfff4cd,transparent:true,depthWrite:false})),0,0,0);
      puff.visible=false;return puff;
    });
    r.puffIndex=0;r.nextPuff=0;
  }
  function rideTunnel(r,dt){
    const p=playerPos;
    if(!r.ride){
      if(!G.grounded||Math.abs(p.x+6.58)>.51||Math.abs(p.z-4.55)>.32||moveVel.z>-.35)return;
      r.ride={time:0,from:p.clone()};
      G.airVX=G.airVZ=G.vy=moveVel.x=moveVel.z=0;
      sfxWhoosh();
    }
    const ride=r.ride,t=Math.min(1,(ride.time+=dt)/1.68);
    r.tunnel.getPointAt(t,p);p.y-=.39;
    if(t<.09)p.lerp(ride.from,1-t/.09);
    playerFace=player.group.rotation.y=Math.PI;player.group.position.copy(p);
    r.floor=p.y;
    if(t>=1){r.ride=null;burst(p.clone(),aqua,12,.83)}
  }

  function homeLayout(r){
    const art=HomeRunArt;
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
    // Match the enlarged furniture tops. The player can land directly on the
    // countertop, island, dining table and all the usable steps.
    const top=(x,z,y,w,d,base=-1.72)=>MESH_COLLIDERS.push({
      minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:base,maxY:y,standable:true
    });
    top(4.34,29.55,3.17,18.94,4.44);
    top(.09,29.10,3.33,4.76,2.42,3.17);
    for(let i=0;i<4;i++)top(4.98+i*.846,30.11,4.04+i*.168,.69,.69,3.17);
    top(10.24,29.41,3.33,5.94,3.19,3.17);
    for(const x of [8.84,11.63])top(x,29.37,3.97,2.28,2.28,3.33);
    // A second way out of the kitchen, from the pans to the top stair.
    slab(art.book,10.28,26.53,4.29,2.91,2.34,.49,blue);
    sign(11.31,4.29,25.9,0);
    slab(art.block,10.28,23.56,4.81,2.33,2.27,.72,yellow);
    slab(art.book,10.28,20.76,5.38,2.43,2.22,.44,red);
    slab(art.block,10.28,18.09,5.9,2.52,2.22,.82,mint);
    top(-7.76,19.58,4.61,13.2,3.22);
    top(-5.22,9.885,2.69,7.16,11.745);
    top(-6.75,12.045,3.59,1.98,1.26,2.69);
    for(let i=0;i<5;i++)top(-7.55+i*.9225,7.05+(i%2)*1.485,2.69+(.27+.076*(i%3))*4.1,.69,.69,2.69);
    slab(art.book,-3,26.1,3.42,3.25,3.35,.27,orange);
    sign(-1.94,3.42,25.44,0);
    slab(art.block,-3,22.82,4.01,2.64,2.33,.9,mint);
    sign(-4.08,4.61,18.64,0);
    slab(art.book,-3,16.91,3.92,2.56,2.15,.44,red);
    slab(art.book,-3,14.90,3.32,2.43,1.92,.62,blue);
    sign(-3.92,2.69,5.15,0);
    slab(art.book,-3,2.64,1.85,2.64,2.76,.58,orange);
    slab(art.block,-3,0,1.2,2.8,2.6,.72,blue);
    sign(-3.9,1.2,-.77,1);
    // Left fork through the entryway rejoins the direct route at the rug.
    slab(art.book,-9.58,3.30,3.02,2.16,2.34,.39,red);
    slab(art.book,-11.83,1.44,3.75,2.97,3.2,.38,yellow);
    sign(-12.72,3.75,.48,1);
    slab(art.block,-9.24,0,3.06,2.15,2.24,.61,purple);
    slab(art.book,-6.36,0,2.16,2.68,2.53,.44,red);
    // Right fork over the aisle to the real stairway.
    slab(art.book,-.33,10.24,3.04,2.28,2.38,.39,purple);
    slab(art.block,2.71,10.24,3.46,2.35,2.4,.92,yellow);
    slab(art.book,5.76,10.24,3.82,2.46,2.4,.49,red);
    const stairStart=MESH_COLLIDERS.length;
    slab(art.bridge,7.69,10.24,4.3,1.38,2.31,.31,blue);
    // Match the enlarged stair caps, including the slightly overhanging edges.
    const stepY=i=>(.196*(i+1)+.017)*4.1-1.72;
    const stepZ=i=>(1.776-1.93+.427*i)*4.5-.6;
    const stepX=2.51*4.5,stepWidth=1.359*4.5,depth=.436*4.5;
    for(let i=2;i<10;i++)top(stepX,stepZ(i),stepY(i),stepWidth,depth);
    sign(10.01,stepY(6),9.62,0);
    sign(11.74,stepY(2),2.03,-1);

    // The two lowest treads are below the course floor. Cover them with
    // a broad cushion, then climb four small rises to the yellow block.
    const bottom=stepZ(0)-depth/2,join=stepZ(2)-depth/2,back=stepZ(3)-depth/2;
    slab(art.block,stepX,(bottom+join)/2,stepY(2),stepWidth,join-bottom,.89,mint);
    const books=[0xfc7553,0xffb92f,blue];
    for(let i=0;i<books.length;i++){
      slab(art.book,9.70-i,(bottom+back)/2,.94+.18*i,1,back-bottom,.58+.18*i,books[i]);
    }
    slab(art.book,5.95,(1.45+back)/2,1.48,2.5,back-1.45,.53,blue);
    r.stairLandings=MESH_COLLIDERS.slice(stairStart);
    stairTrail(stepX,stepY,stepZ,stepWidth,depth);
    // The lower living-room route crosses the actual coffee table and couch.
    // It rejoins the upper path at the window, beside the finish pole.
    slab(art.book,-3.35,-17.88,2.07,2.49,2.55,.41,blue);
    sign(-4.08,2.07,-18.64,1);
    slab(art.block,-.88,-18.23,1.46,2.30,2.38,.47,mint);
    top(3.285,-17.565,.91,6.03,10.64);
    top(3.285,-15.81,2.18,3.195,2.61,.91);
    top(3.285,-15.765,2.82,2.75,1.85,2.18);
    top(3.285,-19.95,1.54,2.19,2.84,.91);
    sign(1.38,.91,-19.97,0);
    slab(art.book,2.99,-24.12,1.29,2.44,2.38,.38,purple);
    top(2.07,-26.706,1.02,13.81,3.4);
    top(2.07,-29.34,4.24,12.9,1.28);
    for(const x of [-2.25,6.39])top(x,-27.93,3.43,2.92,1.32,1.02);
    for(const x of [-4.57,8.71])top(x,-27.87,1.99,.96,5.14);
    sign(2.16,1.02,-26.79,1);
    slab(art.book,6.39,-26.21,1.81,2.93,2.28,.79,red);
    slab(art.book,6.39,-27.93,3.43,2.92,1.32,.32,orange);
    sign(7.39,4.24,-29.64,-1);
    // An upper path crosses the rug and the back of the living room.
    slab(art.block,0,0,1,3.2,3.2,.72,mint);
    sign(.85,1,-.95,1);
    slab(art.book,3.15,0,1.26,2.03,2.35,.43,red);
    const landing=slab(art.block,5.95,0,1.48,2.5,2.90,.83,yellow);
    r.stairLandings.push(landing.box);
    sign(6.87,1.48,-.98,0);
    const approach=slab(art.bridge,5.95,-2.7,1.48,2.50,2.50,.27,blue);
    r.stairLandings.push(approach.box);
    r.pads=[autoPad(5.95,1.48,-3.24,.75)];
    slab(art.block,5.95,-5.96,2.39,3.0,3.04,.83,blue);
    sign(5.18,2.39,-6.91,-1);
    slab(art.bridge,2.875,-5.96,2.39,3.15,1.9,.29,mint);
    slab(art.bridge,-.275,-5.96,2.39,3.15,1.9,.29,mint);
    slab(art.block,-3.35,-5.96,2.39,3,3,.75,mint);
    sign(-2.39,2.39,-7.03,0);
    // A bonus jump to the TV side. The course continues past the checkpoints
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
    r.arch=add(art.goal(poleHeight),.55,5.18,-28.55);
    slide(r.ferry,"x",1.03,1.76,5);
    r.checks=[[-3,2.69,9.9],[-3.35,2.39,-5.96],[-3.35,2.80,-14.99],[6.55,4.66,-17.69]];
    r.hints=["直走到客廳，右轉到樓梯","左邊有寶箱，直走到跳台","右轉過橋，直走到茶几","已存檔，沿木橋往前"];
    r.markers=[
      [3.15,1.70,0],[5.95,3.15,-4.79],[1.26,2.89,-5.96],[-6.5,3.43,-6.05],
      [-3.35,2.98,-9.17],[-3.35,3.08,-11.98],[-3,4.53,22.82],
      [-3,5.05,19.58],[-11.83,4.22,1.44],[10.7,4.45,10.24]
    ];
    r.ammoSpots=[[-3,3.42,25.2],[-3.35,2.39,-5.96],[-3.35,2.80,-14.99]];
    r.patrols=[[2.33,2.39,-5.96,"x",.89],[.19,2.8,-14.99,"z",.78],[6.55,4.66,-21.06,"z",.84]];
  }

  // Key caps lead across the office. The two sheet trays slide past
  // each other above the cubicles before the return row of arrow keys.
  function officeLayout(r){
    const art=HomeRunArt;
    const cyan=0x009aca,teal=0x13bfa2,blue=0x326ce3,orange=0xff7b36,pink=0xe45075,violet=0x7959d6;
    // Fixed keys, folders and copiers sit on filing cabinets. Rulers still span
    // the gaps, and moving trays keep their independent tracks.
    const stack=(shape,x,z,y,w,d,h,color,glyph)=>{
      const item=slab(shape,x,z,y,w,d,h,color,glyph);
      if(glyph!=="2"&&h!==.37){
        const floor=-5.65;
        add(art.cabinet(w,y-h-floor,d),x,floor,z);
        item.box.minY=floor;
      }
      return item;
    };
    const key=(x,z,y,w,d,color,glyph)=>stack(art.key,x,z,y,w,d,.57,color,glyph);
    const file=(x,z,y,w,d,color,h=.57)=>stack(art.folder,x,z,y,w,d,h,color);
    const ruler=(x,z,y,w,d)=>slab(art.ruler,x,z,y,w,d,.25);
    file(0,0,1,3.22,2.90,blue);
    sign(.99,1,-.84,0);
    key(0,-3.2,1.26,2.42,2.16,teal,"1");
    const key2=key(0,-6.07,1.57,2.39,2.20,orange,"2");
    slide(key2,"x",.68,1.72,1);
    key(0,-9.30,1.81,3.15,2.90,blue,"3");
    sign(.87,1.81,-10.27,-1);
    file(3.46,-9.30,2.02,2.23,2.3,violet);
    r.chest=add(art.chest(),3.46,2.02,-9.30);
    r.chest.scale.setScalar(1.60);
    ruler(-3.60,-9.30,1.81,4.05,1.93);
    stack(art.copier,-7,-9.3,1.81,2.75,2.80,1.19,cyan);
    sign(-7.98,1.81,-10.19,0);
    r.pads=[autoPad(-7,1.81,-9.94,.74)];
    file(-7,-12.70,2.84,2.84,2.86,teal);
    file(-7,-15.58,4.12,2.75,2.90,orange,1.28);
    const up=add(art.arrow(),-7,3.27,-14.08);up.scale.setScalar(2.32);
    sign(-6.14,4.12,-16.52,1);
    slide(file(-3.72,-15.58,4.27,2.2,2.46,blue,.37),"z",.84,1.51,4);
    slide(file(-.74,-15.58,4.39,2.28,2.48,pink,.37),"z",-.84,1.51);
    key(2.46,-15.58,4.50,2.80,2.8,teal,"↑");
    sign(3.38,4.50,-16.34,0);
    ruler(2.46,-19.02,4.50,1.95,4.08);
    file(2.46,-22.50,4.50,2.8,2.88,blue);
    sign(3.41,4.50,-23.34,-1);
    key(-.75,-22.50,4.72,2.22,2.28,orange,"←");
    key(-3.65,-22.50,4.93,2.2,2.28,violet,"←");
    key(-6.74,-22.50,5.13,2.61,2.7,teal,"↑");
    sign(-7.56,5.13,-23.31,0);
    ruler(-6.74,-25.77,5.13,1.98,3.84);
    key(-6.74,-29,5.13,2.61,2.62,blue,"→");
    sign(-7.55,5.13,-29.85,1);
    key(-3.72,-29,5.32,2.18,2.28,orange,"→");
    key(-.64,-29,5.49,2.76,2.72,teal,"");
    stack(art.copier,-.64,-31.76,5.49,3.5,2.8,1.34,blue);
    r.arch=add(art.goal(poleHeight),-.64,5.49,-31.83);
    r.checks=[[0,1.81,-9.3],[-7,4.12,-15.58],[2.46,4.5,-22.5]];
    r.hints=["左邊過尺橋，右邊拿寶箱","已存檔，跳上右邊的滑動資料夾","已存檔，往左跳上方向鍵"];
    r.markers=[[0,1.76,-3.2],[0,2.09,-6.07],[3.46,2.9,-9.30],
      [-7,3.57,-11.80],[-3.72,4.76,-15.58],[2.46,5,-18.75],
      [-.75,5.23,-22.50],[-6.74,5.65,-22.50],[-6.74,5.62,-25.7],[-3.72,5.8,-29]];
    r.ammoSpots=[[0,1,-.8],[0,1.81,-9.3],[2.46,4.5,-16.4]];
    r.patrols=[[-3.65,1.81,-9.30,"x",.92],[3.46,2.02,-9.90,"x",.68],[2.46,4.50,-19.72,"x",.70],[-6.74,5.13,-26.20,"z",.88]];
  }
  function officeHint(p){
    if(p.z< -7.95&&p.z> -10.79&&p.x< -5.6)return "跳落床面，彈起後往前推到資料夾";
    if(p.z< -11.25&&p.z> -14.14&&p.x< -5.6)return "靠近資料夾正面，按「爬」往上推";
    if(p.z< -14.12&&p.z> -17&&p.x>1)return "往前過尺橋，跳過巡邏的小鬼";
    if(p.z< -21&&p.z> -23.84&&p.x< -5.3)return "往前跑，從尺橋跳過小鬼";
    if(p.z< -27.56&&p.x< -5.33)return "往右跳，終點旗桿在影印機上";
    return "";
  }
  function officeLead(p){
    if(p.z> -7.95)return 0;
    if(p.z> -11)return p.x> -5.65?-1:0;
    if(p.z> -14.13)return 0;
    if(p.z> -17)return p.x<1.04?1:0;
    if(p.z> -21.05)return 0;
    if(p.z> -23.86)return p.x> -5.38?-1:0;
    return p.z< -27.67&&p.x< -2.03?1:0;
  }

  function plinth(x,z,y,w,d,color,kind,base=0){
    return slab(HomeRunArt.plinth,x,z,y,w,d,y-base,color,kind);
  }
  function setupCourse(r,{start,goal,chest,checks,hints,stars,ammo,foes,arrows}){
    r.checkpoint=start;
    r.arch=add(HomeRunArt.goal(poleHeight),...goal);
    r.chest=add(HomeRunArt.chest(),...chest);
    r.chest.scale.setScalar(1.6);
    r.checks=checks;
    if(hints.length>checks.length)r.intro=hints.shift();
    r.hints=hints;
    r.markers=stars.map(([x,y,z])=>[x,y+.40,z]);
    r.ammoSpots=ammo;
    r.patrols=foes;
    r.pads=[];
    buildFinishPad(r);
    const pad=r.finishPad;
    trail(arrows.filter(([x,y,z])=>(Math.abs(y-pad.y)>.1||Math.hypot(x-pad.x,z-pad.z)>.89)&&
      !r.slides.some(s=>onDeck(s,x,y,z))&&!r.decks?.some(s=>onDeck(s,x,y,z))));
  }
  // The jungle trail climbs the west lintel, crosses the original rope
  // bridge and descends the east staircase to the far gallery.
  function parkCourse(r){
    plinth(-13.4,3.31,1.53,1.76,1.52,0x859979,"stone");
    plinth(-13.4,1.67,3.52,1.65,1.80,0xa8a678,"stone");
    plinth(10.78,-4.82,1.16,2.06,1.80,0x839f7c,"stone");
    plinth(11.77,-8.93,1.08,4.60,1.65,0x8b9876,"stone");
    setupCourse(r,{
      start:[-13.45,.94,7.10],goal:[6.27,.84,-9.10],chest:[7.91,1.92,1.08],
      checks:[[-12.85,2.67,0],[-8.07,1.92,0],[7.89,1.92,0],[13.31,.94,-5.78]],
      hints:["右轉，二段跳過石門到吊橋","瞄準橋上的小鬼，向右過橋","前方下石階，右轉跳上石墩","跳過轉角的長石台，向左衝刺"],
      stars:[[-13.45,.94,5.35],[-13.4,1.53,3.31],[-11.63,2.67,0],[-5.76,1.92,0],
        [0,1.92,0],[5.75,1.92,0],[7.8,1.44,-2.95],[10.78,1.16,-4.82],
        [13.36,.94,-6.83],[11.06,1.08,-8.93]],
      ammo:[[-13.45,.94,6.22],[-8.10,1.92,0],[7.84,1.92,-.92]],
      foes:[[-10.88,2.67,0,"z",.44],[-4.32,1.92,0,"z",.50],[.33,1.92,0,"x",.76],
        [4.48,1.92,0,"z",.45],[10.79,1.16,-4.80,"x",.49]],
      arrows:[[-13.45,.94,4.95,0],[-13.40,3.52,1.65,0],[-13.35,2.67,0,1],
        [-10.72,2.67,0,1],[-7.65,1.92,0,1],[-2.77,1.92,0,1],[2.8,1.92,0,1],
        [7.82,1.92,0,0],[7.8,.80,-4.60,1],[10.78,1.16,-4.82,1],
        [13.3,.94,-4.89,0],[13.3,.94,-7.22,0],[13.25,1.08,-8.88,-1],[10.1,1.08,-8.93,-1]]
    });
  }

  // Start and finish on the opposite gatehouses. Cross the battlements,
  // both flights of stairs and the three spans of the central arcade.
  function canyonCourse(r){
    plinth(7.83,3.55,1.08,1.45,1.68,0xb87942,"wood");
    plinth(5.04,.99,1.97,.81,.79,0xd49746,"wood",1.44);
    plinth(-7.83,-3.57,1.16,1.45,1.52,0xb87942,"wood");
    plinth(-11.12,-6.22,3.64,2.04,1.73,0xe7b370,"stone");
    setupCourse(r,{
      start:[13.24,3.15,8.77],goal:[-13.23,3.15,-9.02],chest:[6.96,1.44,.82],
      checks:[[9.57,1.44,5.85],[6.03,1.44,.64],[-6,1.44,-.48],[-9.57,1.44,-4.41]],
      hints:["沿城牆往前，向左跳上木箱","左前方踩箱登拱廊，右側有寶箱","往前下石階，左轉跳木箱","貼左側石柱按爬，二段跳到屋頂"],
      stars:[[13.21,3.15,6.31],[9.57,1.44,4.91],[7.83,1.08,3.55],[6,.96,2.80],
        [3.25,2.94,0],[0,2.94,0],[-3.32,2.94,0],[-6,.96,-2.80],
        [-7.83,1.16,-3.57],[-11.12,3.64,-6.22]],
      ammo:[[13.20,3.15,7.61],[5.96,1.44,1.13],[-6,1.44,-1.18]],
      foes:[[9.57,1.44,3.86,"z",.72],[6.1,1.44,.37,"z",.55],[3.54,2.94,0,"x",.53],
        [-2.82,2.94,0,"x",.48],[-7.80,1.16,-3.54,"z",.52],[-9.61,1.44,-5.44,"z",.55]],
      arrows:[[13.19,3.15,6.44,-1],[12.26,3.15,6.44,-1],[9.58,1.44,6.11,0],
        [9.57,1.44,3.55,-1],[7.83,1.08,3.55,-1],[6.02,.64,3.60,0],[6.01,1.44,.93,-1],
        [5.05,1.97,.99,0],[5.06,2.46,0,-1],[3.15,2.94,0,-1],[0,2.94,0,-1],
        [-3.33,2.94,0,-1],[-6,1.44,0,0],[-6,.64,-3.60,-1],[-7.83,1.16,-3.57,-1],
        [-9.58,1.44,-3.57,0],[-9.58,1.44,-6.15,-1],[-11.12,3.64,-6.22,-1],[-13.23,3.15,-6.37,0]]
    });
  }

  // A full circuit on the actual stall awnings. Two stacks at the rear
  // corners are the only added footholds between the twelve market roofs.
  function nightCourse(r){
    // Keep the four strings, their animated lanterns and tassels together
    // above jump height. Restore the original market when leaving this run.
    r.raisedLamps=[];
    const strings=new Set([-7,-3,1,5]);
    for(const obj of activeStation.root.children){
      const {x,y,z}=obj.position;
      if(strings.has(z)&&Math.abs(x)<=7&&y>=2.69&&y<=3.19){
        r.raisedLamps.push([obj,y]);
        obj.position.y+=2.30;
      }
    }
    const roof=2.06;
    const top=(x,z,w,d)=>MESH_COLLIDERS.push({minX:x-w/2,maxX:x+w/2,
      minZ:z-d/2,maxZ:z+d/2,minY:0,maxY:roof,standable:true});
    for(const side of [-1,1]){
      top(side*2.61,4,2.50,1.49);
      top(side*2,-7.88,2.50,1.49);
      for(let j=0;j<4;j++)top(side*5.65,5.84-j*3.62,1.49,2.50);
      plinth(side*4.99,-7.88,side>0?4.08:1.76,2.14,side>0?3.24:1.84,0xb66d34,"wood");
    }
    setupCourse(r,{
      start:[5.65,roof,6.61],goal:[-5.65,roof,6.60],chest:[4.28,4.08,-8.44],
      checks:[[5.65,roof,-1.40],[5.45,4.08,-7.88],[-5.36,1.76,-7.88],[-5.65,roof,-1.40]],
      hints:["跳到鹽酥雞，貼木箱按爬往上推","向左下到胡椒餅，二段跳到蚵仔煎","往回跳到大腸包小腸，沿攤頂前進","跳過臭豆腐，在香腸攤擊敗夜市貪吃鬼"],
      stars:[[5.65,roof,2.22],[5.65,roof,-1.4],[5.65,roof,-5.02],[4.54,4.08,-7.88],
        [2,roof,-7.88],[-2,roof,-7.88],[-4.54,1.76,-7.88],[-5.65,roof,-5.02],
        [-5.65,roof,-1.40],[-5.65,roof,2.22]],
      ammo:[[5.65,roof,5.92],[5.58,4.08,-7.88],[-5.65,roof,-5.80]],
      foes:[[5.65,roof,2.19,"z",.57],[5.65,roof,-1.4,"x",.43],[5.65,roof,-5.15,"z",.48],
        [1.96,roof,-7.88,"x",.54],[-2.05,roof,-7.88,"z",.41],
        [-5.65,roof,-1.28,"z",.54],[-5.65,roof,2.22,"x",.42]],
      arrows:[[5.65,roof,5.02,0],[5.65,roof,1.43,0],[5.65,roof,-2.16,0],[5.65,roof,-5.80,0],
        [4.35,4.08,-7.88,-1],[1.18,roof,-7.88,-1],[-2.83,roof,-7.88,-1],[-5.60,1.76,-7.52,2],
        [-5.65,roof,-4.27,2],[-5.65,roof,-.61,2],[-5.65,roof,3.01,2],[-5.65,roof,5.01,2]]
    });
  }

  function townCourse(r){
    // Leave the courtyard steps, bell arcade and terracotta roofs at their map heights.
    plinth(-9.40, 6.05,2.24,1.84,1.65,0xb57f42,'wood');
    plinth(-8.90,-3.72, .95,1.83,2.40,0xb57f42,'wood');
    plinth(-10.54,-4.10,1.75,1.26,2.20,0xd2a272,'stone');
    plinth(-12.10,-8.34,2.62,2.60,1.76,0xd68658,'tile');
    plinth(-4.74,-6.49,2.78,2.55,1.80,0xd68658,'tile');
    plinth( .36,-3.72,2.05,1.84,1.66,0xb57f42,'wood');
    plinth(8.90,-6.21,1.93,1.98,1.84,0xb57f42,'wood');
    setupCourse(r,{
      start:[-9.4,3.09,9.65],goal:[9.12,3.09,-9.54],chest:[4.54,4.8475,-4.69],
      checks:[[-8.90,1.12,1.88],[-6.36,2.81,-8.34],[3.10,2.76,-3.45],[8.90,1.12,-3.72]],
      hints:['從屋頂跳下木箱，沿庭院石階往下走','跳過街市貨箱，爬上左邊的紅瓦屋','沿屋頂右轉，踩木箱跳到鐘樓前','從拱門跳下庭院，再往北跳上屋頂','擊敗機械鬼王，再跳上彈跳床'],
      stars:[[-9.40,2.24,6.05],[-8.9,1.12,1.9],[-8.9,.95,-3.7],[-12.26,3.27,-5.48],
        [-11.9,2.62,-8.34],[-6.35,2.81,-8.34],[-4.25,2.98,-4.12],[.36,2.05,-3.63],
        [6.60,2.8,-3.48],[8.90,1.93,-6.20]],
      ammo:[[-9.40,3.09,8.68],[-10.54,1.75,-4.10],[-5.50,2.81,-8.34],[3.32,2.76,-3.47]],
      foes:[[-9.10,1.12,3.2,'x',.86],[-8.90,.95,-3.47,'x',.53],[-12.66,3.27,-4.4,'z',.95],
        [-12.05,2.62,-8.45,'x',.69],[-7.15,2.81,-8.67,'x',.56],[-2.58,2.98,-4.42,'z',.83],
        [4.15,2.76,-3.45,'x',.67],[8.90,1.12,-2.20,'z',.66]],
      arrows:[[-9.4,3.09,8,0],[-9.4,2.24,5.74,0],[-8.9,1.12,1.35,0],[-8.9,.95,-4.10,-1],
        [-10.54,1.75,-4.10,-1],[-12.28,3.27,-5.79,0],[-11.5,2.62,-8.34,1],[-5.48,2.81,-8.28,2],
        [-4.31,2.78,-6.49,2],[-3.30,2.98,-3.67,1],[.36,2.05,-3.64,1],[4.6,2.76,-3.47,1],
        [6.32,2.80,-3.48,1],[8.90,1.12,-4.05,0],[8.90,1.93,-6.54,0]]
    });
  }

  function towerCourse(r){
    // The station skywalk crosses the east block. Return along the bus lane,
    // then climb the actual south wall of 101, west of its antenna.
    plinth(12.32,3.22,3.83,1.86,1.38,0x7497a8,'tile');
    plinth(4.59,5.18,1.98,1.51,1.79,0x658daa,'stone');
    plinth(-3.27,5.58,1.18,1.96,2.02,0xbc864b,'wood');
    plinth(-1.36,2.80,1.42,1.70,1.88,0x668e98,'stone');
    setupCourse(r,{
      start:[12.2,3.48,9],goal:[-1.05,10.40,-1.1],chest:[14.52,5.54,0],
      checks:[[12.30,3.48,-5.43],[8,2.16,4.59],[2.70,1.45,5.25],[-8,1.80,2],[-1.25,1.42,2.8]],
      hints:['沿右側屋頂向前，二段跳越過巷口','左跳上捷運站，沿玻璃天橋折返','跨過站牌跳到公車頂，往左走','跳過花圃和木箱，繞到西側平台','往右跳到計程車，再上塔前石階','爬上塔頂，擊敗武道鬼王再跳旗'],
      stars:[[12.32,3.83,3.22],[12.3,4.3,0],[12.3,3.48,-5.43],[8,2.16,-4.3],
        [8,2.16,0],[4.59,1.98,5.18],[2.7,1.45,6.11],[-.5,.69,6.11],
        [-8,1.8,2],[-1.05,10.4,1.41]],
      ammo:[[12.20,3.48,8.06],[12.3,3.48,-4.63],[8,2.16,4.52],[-3.27,1.18,5.58]],
      foes:[[12.22,3.48,5.42,'x',.59],[12.35,4.30,-.3,'z',.78],[12.80,3.48,-5.96,'x',.66],
        [8,2.16,-4.68,'z',.97],[8,2.16,.36,'z',1.58],[7.9,2.16,4.98,'x',1.15],
        [2.7,1.45,6.32,'z',.50],[-3.27,1.18,5.58,'z',.62],[-7.91,1.80,3.80,'z',1.03]],
      arrows:[[12.2,3.48,5.1,0],[12.32,3.83,3.22,0],[12.30,4.30,-1.35,0],[12.30,3.48,-5.43,-1],
        [8,2.16,-5.43,2],[8,2.16,-1.18,2],[8,2.16,5.18,-1],[4.59,1.98,5.18,-1],
        [2.7,1.45,6.11,-1],[-.5,.69,6.11,-1],[-3.27,1.18,5.58,-1],[-8,1.8,5.14,0],
        [-8,1.80,2,1],[-3.85,.8,2.56,1],[-1.05,1.42,2.7,0],[-1.05,10.4,1.24,0]]
    });
  }
  function topSurface(x,z,y,w,d,base=0){
    const b={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:base,maxY:y,standable:true};
    MESH_COLLIDERS.push(b);
    return b;
  }
  function hideScenery(r,obj){
    r.world.hidden.push([obj,obj.visible]);
    obj.visible=false;
  }

  // East loading bay, lookout, central pallet line and west freight stairs.
  function level8(r){
    plinth(13.35,4.60,1.39,2.15,1.73,0xb87938,"wood");
    challengeDeck(10.12,-1.38,1.54,2.14,1.66,.32);
    plinth(.06,1.35,1.05,1.53,1.62,0xb87938,"wood");
    plinth(-2.29,1.35,1.38,1.68,1.76,0xb87938,"wood");
    plinth(-7.21,-6.22,1.06,1.77,1.85,0xbb8848,"wood");
    plinth(-10.32,-6.22,1.39,2.64,1.85,0xbb8848,"wood");
    setupCourse(r,{
      start:[13.35,1.82,8.74],goal:[-14.05,1.82,-8.08],chest:[7.05,3.22,2.04],
      checks:[[13.35,1.82,.33],[6.35,1.6,-1.54],[6.33,3.22,.85],[-4.8,1.6,1.34],[-10.32,1.39,-6.25]],
      hints:["二段跳過貨櫃，靠左轉入倉庫","向左跳上綠色升降板，等它升高再跳","貼著玻璃瞭望室按爬，往上推","往左跳到棧板，再沿貨箱過倉庫","往前下鐵梯，左跳兩座木箱","跳上紅貨櫃，朝左擊敗機械鬼王"],
      stars:[[13.35,1.39,4.6],[13.35,1.82,.1],[10.12,1.54,-1.38],[6.35,3.22,.41],
        [2.3,.69,1.3],[.06,1.05,1.35],[-2.29,1.38,1.35],[-4.8,1.6,-2.15],
        [-7.21,1.06,-6.22],[-12.24,1.82,-8.08]],
      ammo:[[13.35,1.82,7.91],[13.35,1.82,-.92],[6.35,3.22,1.27],[-4.8,1.6,-.04]],
      foes:[[13.35,1.39,4.60,"x",.41],[13.35,1.82,1.26,"x",.35],[10.12,1.54,-1.38,"z",.43],
        [6.28,1.6,-1.78,"x",.39],[6.33,3.22,1.68,"x",.38],[2.3,.69,1.3,"z",.28],
        [.06,1.05,1.35,"z",.42],[-2.29,1.38,1.35,"z",.43],[-4.8,1.60,-1.87,"x",.45],[-7.21,1.06,-6.22,"z",.36]],
      arrows:[[13.35,1.82,7.45,0],[13.35,1.39,4.32,0],[13.35,1.82,-1.15,-1],[10.12,1.54,-1.38,-1],
        [6.34,1.6,-1.65,2],[6.37,3.27,1.29,-1],[4.65,1.6,1.32,-1],[2.3,.69,1.3,-1],[.06,1.05,1.35,-1],
        [-2.29,1.38,1.35,-1],[-4.8,1.6,1.35,0],[-4.8,1.6,-2.18,0],[-4.8,.64,-6.06,-1],
        [-7.21,1.06,-6.22,-1],[-10.02,1.39,-6.32,0],[-11.54,1.82,-8.08,-1]]
    });
  }
  function level9(r){
    // Remove the low corridor ceiling only for this rooftop escape.
    for(const o of activeStation.root.children){
      if(o.isMesh&&o.geometry.type==="PlaneGeometry"&&o.position.y>=3&&o.geometry.parameters.width>30)hideScenery(r,o);
    }
    plinth(10.57,8.34,1.31,1.68,1.73,0xb06635,"wood");
    plinth(4.57,8.27,.58,1.93,1.54,0x8b9398,"stone");
    plinth(0,1.86,4.56,1.96,2.32,0x476680,"tile",2.34);
    plinth(-7.82,-6.05,1.31,2.01,1.97,0xa45e31,"wood");
    challengeDeck(-10.32,-8.35,1.47,1.88,1.76);
    plinth(-14.13,-8.18,.84,1.02,1.35,0xb06635,"wood");
    setupCourse(r,{
      start:[12.98,.84,8.29],goal:[-14.06,.84,-8.23],chest:[.45,4.56,.99],
      checks:[[7.92,.98,8.42],[4.57,2.34,2.4],[.48,4.56,1.86],[-4.57,2.34,-2.1],[-7.85,1.31,-6.08]],
      hints:["左跳上木箱，落在窄磚牆上","對準左邊石台二段跳，再上樓梯","左轉，貼著高塔按爬，搖桿往上","左跳到通風口，沿屋頂往前跑","走下樓梯，向左二段跳到木箱","跳上磚牆再左跳，橙板只能站 2 秒"],
      stars:[[10.57,1.31,8.34],[7.86,.98,8.43],[4.57,.58,8.27],[4.57,2.34,3.48],
        [1.72,2.34,1.86],[.17,4.56,1.86],[-2.13,2.89,1.86],[-4.57,2.34,-3.59],
        [-7.82,1.31,-6.05],[-10.32,1.47,-8.35]],
      ammo:[[12.37,.84,8.25],[4.57,2.34,2.6],[-4.57,2.34,-.32],[-7.83,1.31,-6.49]],
      foes:[[10.57,1.31,8.34,"z",.37],[7.92,.98,8.43,"x",.56],[4.57,.58,8.27,"x",.39],
        [4.57,2.34,3.12,"x",.51],[2.34,2.34,1.86,"z",.62],[-2.13,2.89,1.86,"x",.37],
        [-4.57,2.34,-1.56,"x",.48],[-4.57,2.34,-3.75,"x",.4],
        [-7.82,1.31,-6.04,"x",.44],[-7.86,.98,-8.43,"x",.69],[-10.32,1.47,-8.35,"z",.39]],
      arrows:[[12.61,.84,8.18,-1],[10.57,1.31,8.4,-1],[7.38,.98,8.43,-1],[4.57,.58,8.15,0],
        [4.57,2.34,3.55,0],[4.57,2.34,1.86,-1],[1.76,2.34,1.86,-1],[0,4.56,1.86,-1],
        [-2.13,2.89,1.86,-1],[-4.57,2.34,1.86,0],[-4.57,2.34,-3.9,0],
        [-7.82,1.31,-6.31,0],[-8.45,.98,-8.43,-1],[-10.53,1.47,-8.35,-1]]
    });
  }
  // One continuous route through the study, pipe yard and clock tunnel. All
  // positions below are world coordinates, including the five respawn points.
  const {clockFace,chronoStudy,chronoTunnel}=ChronoArt;
  function chronoCourse(r){
    const art=HomeRunArt,room=r.clockWorld;
    const book=(z,y,w,d,h,c)=>slab(art.book,0,z,y,w,d,h,c);
    book(22,1.1,3.5,3.2,.46,0xffb32c);
    book(19.15,1.6,2.67,2.16,.43,0x24bbbe);
    topSurface(0,16.65,2.14,2.84,2.26,1.69).footing="wood";
    topSurface(0,13.25,2.62,8.4,4.54,2.26).footing="wood";
    for(const [z,y,w,d] of [[9.28,2.05,2.72,2.28],[6.88,1.53,2.51,2.13],
        [.18,1.53,2.46,1.97],[-2.48,3.68,2.66,3.32]]){
      plinth(0,z,y,w,d,0xd68b43,"wood");
    }
    slab(art.bridge,0,3.48,1.53,1.67,4.63,.18,0x19b5b5);
    // Round dials use inset walkable surfaces so their corners never hover.
    for(const [z,y,rad] of [[-5.44,3.68,1.34],[-11,3.75,1.32],[-19,3.72,1.34],[-24,3.72,2.79]]){
      clockFace(room,0,y,z,rad);
      for(let i=-2;i<=2;i++){
        const dz=i*rad*.39,w=2*rad*Math.sqrt(1-(Math.abs(i)*.39+.10)**2);
        topSurface(0,z+dz,y,w,.39*rad,y-.34).footing="tile";
      }
    }
    challengeDeck(0,-8.24,3.42,2.08,1.96,.30);
    shuttle(0,-13.67,3.75,1.86,1.94,"x",.68,1.18,7);
    challengeDeck(0,-16.25,3.70,1.94,1.96);
    topSurface(0,-20.8,3.72,1.28,1.14,3.52).footing="metal";
    chronoScenery(r);
    setupCourse(r,{
      start:[0,1.1,22.47],goal:[0,3.72,-25.15],chest:[.84,1.53,.21],
      checks:[[0,2.62,14.19],[0,1.53,6.83],[0,1.53,.08],[0,3.68,-3.07],[0,3.75,-10.96]],
      hints:["跳過書本，沿發光抽屜登上書桌","穿過粉紅門，沿木箱跳向水管",
        "走過管內木橋，打開寶箱","貼木箱按爬，往上推進入時光隧道",
        "踏上鐘面，等升降板升起再跳","搭藍板向前，橙板會縮回，別停留！"],
      stars:[[0,1.60,19.13],[0,2.14,16.6],[0,2.62,12.67],[0,2.05,9.35],
        [0,1.53,3.42],[0,3.68,-2.42],[0,3.42,-8.24],[0,3.75,-13.67],
        [0,3.70,-16.25],[0,3.72,-19.14]],
      ammo:[[0,1.1,21.74],[0,2.62,13.15],[0,1.53,4.64],[0,3.68,-3.78],[0,3.75,-11.39]],
      foes:[[0,1.6,19.12,"x",.55],[0,2.14,16.76,"x",.40],[0,2.62,12.21,"x",.58],
        [0,2.05,9.19,"x",.49],[0,1.53,6.63,"x",.44],[0,1.53,3.11,"x",.41],
        [0,1.53,.15,"x",.42],[0,3.68,-5.28,"x",.49],[0,3.75,-10.87,"x",.46],
        [0,3.75,-13.67,"x",.36],[0,3.72,-18.92,"x",.54],[0,3.72,-21.76,"x",.55]],
      arrows:[[0,1.10,20.84,0],[0,1.60,18.71,0],[0,2.62,11.56,0],
        [0,2.05,8.89,0],[0,1.53,5.19,0],[0,1.53,1.85,0],[0,3.68,-3.58,0],[0,3.72,-21.81,0]]
    });
  }

  function chronoScenery(r){
    const art=HomeRunArt,room=r.clockWorld;
    const study=new THREE.Group(),yard=art.pipePark(),space=new THREE.Group();
    room.add(study,yard,space);
    const displays=art.kit();
    for(const [id,x,y,z,k] of [["maker",-2.48,2.62,14,1.05],["tickcat",2.26,2.62,12.52,1.17],
      ["door",-2.47,.85,8.77,1.43],["ball",2.54,.82,4.59,1.57],["owl",-2.48,3.14,-5.07,1.38]]){
      const model=art.clockFigure(id);
      model.position.set(x,y+.18,z);
      model.rotation.y=-Math.sign(x)*.39;
      model.scale.setScalar(k);
      room.add(model);
      if(y<1)displays.cylinder(0xb27238,x,y/2,z,.53*k,y,18);
      displays.cylinder(0x123876,x,y+.078,z,.66*k,.16,32);
      displays.cylinder(0xffb833,x,y+.087,z,.675*k,.045,32);
      displays.cylinder(0x27dbc6,x,y+.161,z,.61*k,.038,32);
    }
    displays.finish(room);
    const {portal,lintel}=chronoStudy(study),gears=chronoTunnel(space);
    // Give the elevated chase camera a cutaway as the runner enters the pipe.
    // Keep the planks, props, player and pickups fully opaque.
    const tubes=yard.userData.tubes;
    const sky=scene.background,day=sky.clone(),night=new THREE.Color(0x101348);
    const haze=scene.fog.color,sun=haze.clone();
    room.traverse(m=>{if(m.isMesh)m.userData.distant=true});
    r.clockScene=(z,t)=>{
      moveFigurines(room,t);
      study.visible=z>4.5;
      lintel.visible=z>12.25;
      yard.visible=z> -11;
      space.visible=z<14;
      if(tubes)tubes.visible=z>5.58||z< -2.65;
      if(study.visible)portal.rotation.y=t*.92;
      if(space.visible)gears.forEach((g,i)=>g.rotation.z=(i%2?-1:1)*t*(.09+i*.006));
      const f=THREE.MathUtils.smoothstep(-z,1.2,6);
      sky.copy(day).lerp(night,f);
      haze.copy(sun).lerp(night,f);
      scene.fog.far=27-6*f;
    };
    r.clockScene(22,0);
  }

  function level10(r){
    // Playable faces of three command stations, the red stairs and the balcony.
    MESH_COLLIDERS=[];
    const hall=activeStation.wallGroup;
    for(const o of hall.children){
      if(o.position.y>MAP_BOUNDS.marvelhq[2]-.85)hideScenery(r,o);
    }
    for(const z of [3.7,2.2,.7])topSurface(-7.85,z,.92,1.5,.95);
    topSurface(0,-6.8,1.6,22,2.4,1.44);
    for(const side of [-1,1]){
      for(let i=0;i<10;i++)topSurface(side*8.6,-3.14-i*.26,(i+1)*.16,1.4,.27);
    }
    topSurface(0,-.7,.83,2.15,2.15);
    plinth(-8.28,-1.36,.59,1.98,1.55,0x697f9c,"stone");
    plinth(0,-6.65,3.87,2.34,2.11,0x3c7cf1,"tile",1.6);
    challengeDeck(8.54,-.91,.82,1.59,1.63,.33);
    plinth(6.26,-.91,1.39,1.72,1.63,0x2559ce,"tile");
    challengeDeck(3.72,-.91,1.04,1.86,1.63);
    plinth(.88,2.14,1.18,1.58,1.51,0x91a4c9,"stone");
    plinth(.88,5.62,1.81,1.77,3.53,0xa63d3a,"tile");
    setupCourse(r,{
      start:[-7.85,.92,4.02],goal:[.88,1.81,6.97],chest:[.69,3.87,-7.29],
      checks:[[-8.42,.59,-1.38],[-8.6,1.6,-6.08],[-.5,3.87,-6.4],[8.6,1.6,-5.97],[6.26,1.39,-.91],[.88,.83,-.78]],
      hints:["連跳三張指揮桌，走上紅階梯","跳到左前方紅階梯，登上二樓","沿欄杆右走，貼藍塔按爬並向上推","向右跑下塔台，沿長廊走到底","沿右側階梯往回走，跳上升降板","踩過橙板，向左二段跳回圓桌","往回跳過銀灰台，再跳上紅台衝刺"],
      stars:[[-7.85,.92,2.2],[-7.85,.92,.7],[-8.6,.96,-4.44],[-4.4,1.6,-6.05],
        [.14,3.87,-6.55],[5.41,1.6,-6.55],[8.54,.82,-.91],[3.72,1.04,-.91],
        [.88,.83,-.74],[.88,1.18,2.14]],
      ammo:[[-7.85,.92,3.29],[-8.6,1.6,-6.1],[2.5,1.6,-6.55],[8.6,.96,-4.44],[3.2,1.04,-.91]],
      foes:[[-7.85,.92,2.2,"x",.39],[-7.85,.92,.7,"x",.39],[-8.46,.59,-1.36,"x",.35],
        [-6.85,1.6,-6.32,"x",.57],[-2.35,1.6,-6.32,"x",.46],[3.35,1.6,-6.32,"x",.66],
        [7.27,1.6,-6.32,"x",.56],[8.58,.82,-.91,"x",.37],[6.26,1.39,-.91,"z",.34],
        [3.72,1.04,-.91,"z",.34],[.88,.83,-.74,"z",.3],[.88,1.18,2.14,"x",.35]],
      arrows:[[-7.85,.92,3.7,0],[-7.85,.92,.7,0],[-8.6,.59,-1.55,0],[-8.6,1.6,-6.03,1],
        [-5.43,1.6,-6.03,1],[-2.05,1.6,-6.03,1],[0,3.87,-6.26,1],[3.07,1.6,-6.03,1],
        [8.6,1.6,-6.03,2],[8.54,.82,-.91,-1],[6.26,1.39,-.91,-1],[3.72,1.04,-.91,-1],
        [.88,.83,-.31,2],[.88,1.18,2.14,2],[.88,1.81,4.67,2]]
    });
  }
  function level11(r){
    // The pergola stands on the launch lane, in front of the first pickup.
    const cafe=activeStation.root.getObjectByName("citysw");
    for(const o of cafe?.children||[]){
      if(o.isGroup&&Math.abs(o.position.x+2.15)<.01&&Math.abs(o.position.z-.75)<.01)hideScenery(r,o);
    }
    // The east planter otherwise sits between the sight and the boss.
    for(const o of activeStation.root.getObjectByName("cityse").children){
      if(o.userData.finishPlanter)hideScenery(r,o);
    }
    // South and north roof edges stay clear of rooftop displays.
    MESH_COLLIDERS=[];
    for(const side of [-1,1]){
      topSurface(side*6.9,4.7,side<0?2.055:2.205,6.8,3.2);
      topSurface(side*5.8-.1,.8,1.23,1.5,1.14);
      topSurface(side*6.9,-2.4,side<0?2.255:2.405,6.8,2.8);
      topSurface(side*7.9,-6.7,2.455,4.8,2.4);
      topSurface(side*3.85,-6.7,side<0?2.155:2.305,2.6,2.4);
    }
    challengeDeck(-2,-6.35,2.155,1.1,1.71);
    plinth(0,-6.35,4.31,2.9,1.96,0x177e9e,"tile");
    setupCourse(r,{
      start:[-8.41,2.055,5.76],goal:[9.74,2.205,3.66],chest:[.84,4.31,-6.95],
      checks:[[-5.9,2.255,-1.64],[-7,2.455,-5.97],[-.53,4.31,-6.28],[7.05,2.455,-6.01],[5.7,2.405,-1.62],[5.7,2.205,3.65]],
      hints:["沿屋頂右轉，跳上紅車再二段跳上樓","向左前方，二段跳到北側磚樓","沿屋頂右走，爬上藍色高塔","往右跳下高塔，橫越兩座大樓","面向街道，往回二段跳到東側屋頂","往下跳上藍車，二段跳回對面屋頂","先擊退守衛，再向右彈跳碰旗桿"],
      stars:[[-5.9,2.055,3.54],[-5.9,1.23,.8],[-7,2.255,-3.4],[-7,2.455,-5.91],
        [-3.75,2.155,-5.95],[0,4.31,-6.25],[4,2.305,-6.09],[7.05,2.455,-6.13],
        [5.7,1.23,.8],[6.45,2.205,3.66]],
      ammo:[[-8.41,2.055,4.85],[-6.75,2.255,-1.6],[-3.19,2.155,-5.96],[6.95,2.455,-6.19],[5.7,2.405,-1.56]],
      foes:[[-6.64,2.055,3.61,"x",.61],[-5.9,1.23,.8,"x",.32],[-5.9,2.255,-1.55,"x",.47],
        [-7.11,2.255,-3.28,"x",.56],[-7.02,2.455,-5.93,"x",.52],[-4.3,2.155,-5.95,"x",.59],
        [-2.13,2.155,-5.98,"z",.34],[4.53,2.305,-5.9,"x",.43],[6.68,2.455,-5.96,"x",.71],
        [7.06,2.405,-3.08,"x",.43],[5.7,2.405,-1.59,"x",.49],[5.7,1.23,.8,"x",.32],
        [8.06,2.205,3.65,"x",.79]],
      arrows:[[-8.41,2.055,3.61,1],[-5.9,2.055,3.44,0],[-5.9,1.23,.8,0],[-5.9,2.255,-1.6,-1],
        [-7,2.255,-2.2,0],[-7,2.455,-5.91,1],[-4.37,2.155,-5.87,1],[-2,2.155,-6,1],
        [.69,4.31,-6.04,1],[3.41,2.305,-6.06,1],[7.05,2.455,-6.19,2],[7.05,2.405,-3.23,2],
        [7.05,2.405,-1.55,-1],[5.7,2.405,-1.45,2],[5.7,1.23,.8,2],[5.7,2.205,3.74,1]]
    });
  }

  function level12(r){
    // Cross the workshop and climb the reactor all the way to its top ring.
    MESH_COLLIDERS=[];
    for(const o of activeStation.wallGroup.children)
      if(o.position.y>5.4||o.position.z>8)hideScenery(r,o);
    topSurface(-7.75,5.2,.815,3.1,1.7);
    topSurface(-7.35,.6,.965,1.56,2.66);
    topSurface(-7.6,-5.6,.365,5.08,3.48);
    topSurface(0,-2.6,3.11,2.84,2.3);
    topSurface(0,-2.6,3.39,1.35,1.35,3.11);
    for(let x of [5.98,7.60,9.22])topSurface(x,-5.95,2.53,1.16,1.16);
    // Connect the final pair of armour bays for a full run-up to the pole.
    plinth(8.41,-5.95,2.53,.46,1.1,0x5084ac,"tile",2.32);
    challengeDeck(-7.13,3.25,1.1,1.97,1.45);
    plinth(-3.35,-3.49,1.03,1.94,3.49,0x73b1cb,"tile");
    plinth(-1.89,-2.60,1.03,.94,1.70,0x73b1cb,"tile");
    plinth(3.49,-2.60,2.88,1.83,1.91,0x957bd8,"tile");
    challengeDeck(3.49,-5.95,2.66,1.9,2.09,.36);
    setupCourse(r,{
      start:[-6.55,.815,5.88],goal:[9.22,2.53,-5.95],chest:[-8.31,.365,-6.58],
      checks:[[-7.34,.965,.81],[-7.40,.365,-4.48],[-3.18,1.03,-2.62],[3.49,2.88,-2.6]],
      hints:["從星球桌跳向工坊，再跳到工作台","從工作台邊緣二段跳到綠色平台","向右跳到藍色機櫃，往下再右轉","走到反應爐邊，按爬再往上推","往前二段跳，右轉跳上裝甲艙"],
      stars:[[-7.13,1.1,3.25],[-7.35,.965,.81],[-7.35,.365,-4.47],[-5.43,.365,-4.20],
        [-3.35,1.03,-2.60],[0,3.39,-2.6],[3.49,2.88,-2.60],[3.49,2.66,-5.95],
        [5.98,2.53,-5.95],[7.60,2.53,-5.95]],
      ammo:[[-6.55,.815,5.13],[-7.35,.965,1.32],[-6.4,.365,-4.17],[.2,3.39,-2.6],[3.49,2.66,-5.48]],
      foes:[[-7.37,1.1,3.25,"x",.56],[-7.38,.965,1.24,"x",.43],[-7.41,.965,-.36,"x",.42],
        [-7.43,.365,-4.36,"x",.66],[-5.51,.365,-4.19,"z",.22],[-3.33,1.03,-4.21,"z",.66],
        [0,3.39,-2.60,"z",.44],[3.47,2.88,-2.61,"x",.61],[3.48,2.66,-5.95,"z",.62],
        [5.98,2.53,-5.95,"z",.31],[7.60,2.53,-5.95,"z",.33],
        [-9.17,.365,-5.65,"z",1.06],[-7.58,.365,-5.9,"x",.84],[-2.78,1.03,-3.64,"z",.56]],
      arrows:[[-6.55,.815,4.97,0],[-7.35,1.1,3.21,0],[-7.35,.965,-.22,0],
        [-7.35,.365,-4.21,1],[-5.47,.365,-4.20,1],[-3.36,1.03,-4.35,2],
        [-2.24,1.03,-2.6,1],[0,3.39,-2.6,1],[3.49,2.88,-2.73,0],[3.49,2.66,-5.95,1],[5.98,2.53,-5.95,1]]
    });
  }

  function level13(r){
    // Trace the round display bases in short strips, keeping their outside edges curved.
    MESH_COLLIDERS=[];
    function disk(x,z,rad,y){
      for(let j=-8;j<=8;j++)topSurface(x,z+j*rad/8.5,y,2*rad*Math.sqrt(1-(j/8.5)**2),rad/8.5+.004);
    }
    for(let i=0;i<4;i++)topSurface(0,9.65-i*.42,.12+i*.10,4.6,.46);
    topSurface(0,7.75,.47,4.6,1.10);
    disk(0,0,4.07,.24);disk(0,0,3.35,.36);
    for(const [x,z] of [[-9.3,2.7],[-8.7,-3.3],[-4.35,-7.55],[4.35,-7.55],
      [8.7,-3.3],[9.3,2.7],[4.6,6.1],[-4.6,6.1]]){
      disk(x,z,2.16,.18);disk(x,z,1.96,.40);disk(x,z,1.80,.55);
    }
    topSurface(0,-8.90,.12,4.8,.7);
    topSurface(0,-9.60,.24,4.4,.9);
    topSurface(0,-10.85,.265,1.5,2.6);
    challengeDeck(-4.96,2.55,.88,1.68,1.82,.31);
    shuttle(-7.75,-.27,1.14,1.88,1.54,"x",.92,1.10,5);
    plinth(-6.69,-2.97,.56,1.35,1.47,0xa8a1db,"stone");
    plinth(-6.69,-5.16,3.10,1.98,2.91,0xbac7ec,"stone");
    challengeDeck(-3.69,-5.19,2.61,1.78,1.62);
    plinth(0,-5.18,1.85,2.18,1.90,0x8b76c9,"stone");
    setupCourse(r,{
      start:[0,.12,9.72],goal:[0,.265,-11.38],chest:[-1.47,.47,7.76],
      checks:[[0,.36,2.56],[-7.80,.55,2.64],[-6.69,.56,-2.96],[-6.69,3.10,-5.16],[0,1.85,-5.18]],
      hints:["沿階梯往前，從金圈二段跳進場","往左跳上升降板，再跳到展示台邊","等浮板移到正前方，跳過兩座展示台","貼近前方高柱按爬，向上推","向右跳上橙板，再跳到石柱","往前二段跳落到拱門石階，衝刺跳旗"],
      stars:[[0,.47,7.75],[0,.36,2.56],[-2.49,.36,2.55],[-4.96,.88,2.55],
        [-7.8,.55,2.60],[-7.75,1.14,-.27],[-6.69,3.10,-5.16],[-3.69,2.61,-5.19],
        [0,1.85,-5.18],[0,.24,-9.61]],
      ammo:[[0,.22,9.13],[-1.09,.36,2.56],[-7.82,.55,2.56],[-6.69,3.10,-4.16],[0,1.85,-5.22]],
      foes:[[0,.47,7.63,"x",.81],[0,.36,2.67,"x",.68],[-2.56,.24,2.58,"x",.42],
        [-4.95,.88,2.59,"z",.53],[-7.86,.55,2.58,"z",.52],[-7.75,1.14,-.27,"x",.56],
        [-7.47,.55,-2.98,"z",.5],[-6.71,3.1,-5.57,"x",.53],[-3.67,2.61,-5.19,"x",.51],
        [0,1.85,-5.18,"z",.61],[0,.24,-9.52,"x",1.11],
        [-1.48,.47,7.78,"z",.30],[-1.14,.36,1.52,"x",.89],[.86,.36,.11,"z",1.14],[-9.3,.55,2.62,"z",1.19]],
      arrows:[[0,.47,7.6,0],[0,.36,2.60,-1],[-2.51,.24,2.59,-1],[-4.96,.88,2.55,-1],
        [-7.86,.55,2.51,0],[-7.75,1.14,-.27,0],[-6.64,.56,-2.96,0],
        [-6.73,3.10,-5.17,1],[-3.69,2.61,-5.19,1],[0,1.85,-5.18,0],[0,.265,-10.06,0]]
    });
  }

  function level14(r){
    // Keep the cabin's eight steps, climb the rigging and land on the starboard cannon.
    MESH_COLLIDERS=[];
    topSurface(0,6.90,1.87,6.20,2.15);
    topSurface(0,6.80,2.05,5.40,1.50);
    topSurface(0,7.25,2.17,3.40,1.10);
    for(const x of [-3.5,3.5]){
      topSurface(x,7.4375,1.87,.82,1.075);
      for(let i=0;i<8;i++)topSurface(x,5+i*.25,.22*(i+1),.80,.50);
    }
    topSurface(0,-3.10,2.66,1.64,1.64);
    topSurface(10.24,.40,1.18,1.26,.82);
    topSurface(9.55,5.50,1.56,1.84,1.44);
    plinth(-3.50,4.04,.22,1.48,1.42,0xd69a52);
    shuttle(-3.50,1.66,.89,1.76,1.60,"x",1.02,1.18,1);
    plinth(-3.50,-1.67,1.22,1.74,1.65,0xd69a52);
    plinth(0,-1.69,.71,1.55,1.18,0xc97b3e);
    plinth(3.55,-2.54,2.10,1.78,1.76,0xd69a52);
    challengeDeck(3.55,.40,1.54,1.54,1.75,.36);
    // Put the timed crossing in the mid-deck gap. The firing line and
    // trampoline must be supported for the entire fight, including co-op.
    challengeDeck(5.70,.40,1.20,1.14,1.45);
    plinth(7.82,.40,.93,1.65,1.50,0xd69a52);
    plinth(9.92,2.88,1.24,1.52,1.47,0xc97b3e);
    plinth(9.90,4.20,1.56,1.52,1.16,0xc97b3e,"wood");
    setupCourse(r,{
      start:[-3.50,1.87,7.58],goal:[9.90,1.56,5.96],chest:[-2.06,2.05,6.37],
      checks:[[-3.50,.22,4.08],[-3.50,1.22,-1.67],[0,.71,-1.67],
        [3.55,2.1,-2.54],[7.82,.93,.40],[9.92,1.24,2.88]],
      hints:["沿船艙階梯下來，瞄準浮板上的小鬼","跳上移動浮板，對準前方再二段跳","向右二段跳到繩梯下","靠近桅杆按爬，登頂後往右二段跳",
        "往船尾跳，向右二段跳穿過甲板","跳到炮台，往船尾連跳","守住木箱，擊敗佛朗基再跳旗"],
      stars:[[-3.50,.22,4.04],[-3.50,.89,1.66],[-3.50,1.22,-1.67],[0,.71,-1.69],
        [0,2.66,-2.60],[3.55,2.1,-2.54],[3.55,1.54,.40],[7.82,.93,.40],[9.96,1.18,.40],[9.92,1.24,2.88]],
      ammo:[[-3.5,1.87,7.28],[-3.5,.22,4.04],[0,.71,-1.63],[3.55,1.54,.40],[9.92,1.24,2.88]],
      foes:[[-3.50,.22,4.04,"x",.54],[-3.50,.89,1.66,"x",.53],[-3.50,1.22,-1.68,"x",.54],
        [0,.71,-1.61,"x",.55],[0,2.66,-3.42,"x",.43],[3.55,2.1,-2.54,"x",.55],[3.55,1.54,.40,"z",.57],
        [7.82,.93,.40,"z",.46],[10.18,1.18,.40,"x",.39],[9.92,1.24,2.88,"x",.46],[9.55,1.56,5.45,"x",.62],
        [-2.16,2.05,6.68,"z",.49],[0,2.17,7.19,"x",1.22],[2.2,2.05,6.83,"z",.49],
        [-4.05,.22,3.5,"x",.13],[3.44,2.1,-3.15,"x",.59]],
      arrows:[[-3.50,.22,4.04,0],[-3.50,.89,1.66,0],[-3.50,1.22,-1.67,1],[0,.71,-1.69,0],
        [0,2.66,-2.60,1],[3.55,2.1,-2.54,2],[3.55,1.54,.40,1],[7.82,.93,.40,1],[9.96,1.18,.40,2],[9.92,1.24,2.88,2]]
    });
  }

  function level15(r){
    // Match the raised arena and each row of roof tiles on the dojo and its south gate.
    MESH_COLLIDERS=[];
    for(let i=0;i<8;i++)topSurface(0,9.6,2.38+.631*(i+1)/8,4.47-.213*i,1.55-.153*i);
    topSurface(-5.72,9.71,1.265,8.5,.51);
    topSurface(-7.57,0,3.164,2.138,6.84);
    topSurface(0,0,.17,8.10,8.10);
    topSurface(0,0,.34,7.45,7.45);
    for(let i=0;i<9;i++){
      topSurface(0,-8.31,3+(i+1)/6,11-.45*i,3.95-.39*i);
      // The first two 11 cm tile rows form one foothold. A separate riser
      // pushed a stationary climber off the lip before they could turn.
      if(i!==1)topSurface(0,-8.32,5.04+.76*(i+1)/9,5.25-.228*i,2.18-.2155*i);
    }
    topSurface(0,-8.32,5.80,3.98,.60);
    slab(HomeRunArt.bridge,.78,-8.31,5.808,1.14,1.14,.14,0x96472b);
    for(let i=0;i<6;i++)topSurface(0,-6.63,2.31+.413*(i+1)/6,3.42-.186*i,1.41-.139*i);
    shuttle(-8.58,7.36,1.68,1.66,1.44,"x",1.07,1.29,2);
    plinth(-8.73,4.03,.95,1.26,1.22,0xf8b153,"stone");
    challengeDeck(-8.73,5.63,.95,1.26,1.94);
    challengeDeck(-5.39,.06,1.63,1.55,1.74,.48);
    plinth(1.95,-5.18,.87,1.53,2.30,0xca6246,"stone");
    setupCourse(r,{
      start:[0,3.011,9.60],goal:[-1.24,5.80,-8.31],chest:[2.64,.34,2.53],
      checks:[[-8.55,1.265,9.62],[-8.45,.95,4.17],[-7.62,3.164,.06],[-3.34,.34,.06],[1.95,.87,-5.20]],
      hints:["往左沿門樓與外牆前進，清掉守衛","跳上浮板，對準橙板再跳到看台","靠近看台屋簷，按爬往上推",
        "往右二段跳下擂台","向右跑過擂台，左轉跳上紅石台","爬上屋簷，繞右邊再爬上屋脊"],
      stars:[[-3.26,1.265,9.66],[-8.51,1.265,9.66],[-8.58,1.68,7.36],[-8.45,.95,4.29],
        [-7.54,3.164,1.54],[-3.2,.34,.06],[1.95,.34,.06],[1.95,.87,-5.18],[1.95,3.50,-6.84],[.96,5.80,-8.31]],
      ammo:[[-.46,3.011,9.60],[-8.54,1.265,9.66],[-7.52,3.164,.06],[1.95,.34,.06],[1.95,.87,-5.13]],
      foes:[[-3.35,.34,-2.34,"z",.64],[-6.95,1.265,9.66,"x",.72],[-8.56,1.68,7.36,"x",.49],
        [-8.64,.95,4.98,"z",.85],[-7.57,3.164,1.72,"x",.66],[-7.54,3.164,-1.36,"x",.55],
        [-3.07,.34,.04,"z",.77],[-.66,.34,.04,"z",.75],[1.95,.34,-.28,"z",.62],
        [1.95,.34,-2.86,"x",.74],[1.95,.87,-5.12,"z",.53],[.0,5.80,-8.32,"x",.59],
        [-2.92,.34,2.56,"x",.62],[-1.17,.34,1.79,"z",1.11],[.4,.34,-2.12,"z",1.19],
        [2.45,.34,1.87,"x",.87],[3.2,.34,-1.63,"z",1.43]],
      arrows:[[-.66,3.011,9.6,-1],[-4.65,1.265,9.66,-1],[-8.51,1.265,9.66,0],[-8.58,1.68,7.36,0],
        [-8.45,.95,4.12,0],[-7.51,3.164,1.49,0],[-7.52,3.164,.06,1],[-3.2,.34,.06,1],
        [1.95,.34,.06,0],[1.95,.34,-3.30,0],[1.95,.87,-5.18,0],[1.95,3.50,-6.84,1],[3.12,3.50,-6.84,0],[3.11,4.50,-8.31,-1],[.95,5.80,-8.31,-1]]
    });
  }

  function level16(r){
    // Climb the west pier, cross the north terrace and run back along the gold portico.
    const roof=2.595;
    MESH_COLLIDERS=[];
    topSurface(0,-7.8,1.6,18,4.4,1.3);
    for(const side of [-1,1]){
      for(let i=0;i<10;i++)topSurface(side*4.9,-3.14-i*.26,.16*(i+1),1.8,.26);
      for(let i=-2;i<=2;i++){
        const angle=i*.207;
        topSurface(side*8.36*Math.cos(angle),8.36*Math.sin(angle),roof,1.06,1.95,2.23);
      }
      topSurface(side*6.96,-8.55,5.72,1.84,1.84,1.6);
    }
    topSurface(0,-8.36,6.32,3.64,3.64,1.6);
    shuttle(-4.9,-2.31,.65,1.63,1.40,"x",1.04,1.38,2);
    plinth(-4.9,-7.51,3.80,1.97,1.93,0xd7906a,"stone",1.6);
    challengeDeck(4.90,-2.34,1.02,1.68,1.33,.31);
    challengeDeck(6.67,-4.90,1.93,1.32,1.09);
    shuttle(6.53,-2.41,1.80,1.18,1.54,"z",-1.05,1.46,8);
    setupCourse(r,{
      start:[-8.09,roof,2.24],goal:[8.32,roof,2.28],chest:[2.96,1.6,-8.83],
      checks:[[-4.9,1.6,-5.84],[-4.9,3.8,-7.51],[4.9,1.6,-5.88],[8.06,roof,-2.4]],
      hints:["沿金色迴廊，向右二段跳上浮板","貼著石柱按爬，往上推到底","跳回殿前，沿金邊往右走","右梯下樓，從升降板跳上第二塊浮板","沿金頂往回跑，踩金心跳向旗桿"],
      stars:[[-8.09,roof,.58],[-8.09,roof,-2.31],[-4.9,.65,-2.31],[-4.9,.96,-4.44],
        [-4.9,3.8,-7.51],[-2.09,1.6,-5.94],[2.69,1.6,-5.94],[4.9,1.28,-4.96],[6.53,1.8,-2.41],[8.1,roof,-1.34]],
      ammo:[[-8.09,roof,1.34],[-4.9,.65,-2.32],[-4.9,1.6,-5.89],[2.03,1.6,-5.94],[4.9,1.02,-2.34]],
      foes:[[-8.09,roof,-.40,"x",.25],[-8.09,roof,-2.18,"z",.39],[-3.39,1.6,-7.83,"z",.47],
        [-4.96,1.60,-5.84,"x",.41],[-3.22,1.6,-5.98,"x",.49],[-1.03,1.6,-5.97,"x",.57],
        [1.16,1.6,-5.97,"x",.53],[3.45,1.6,-5.99,"x",.45],[4.9,1.6,-5.75,"x",.51],
        [4.92,1.02,-2.31,"x",.48],[8.1,roof,-2.05,"z",.32],[8.18,roof,.11,"x",.28],
        [-4.9,.96,-4.44,"x",.65],[-5.98,1.6,-6.96,"z",.72],[-1.41,1.6,-7.35,"x",.94],
        [2.57,1.6,-7.79,"z",1.02],[4.71,1.6,-8.68,"x",.97],[6.83,1.6,-6.7,"x",.82]],
      arrows:[[-8.07,roof,.15,0],[-8.08,roof,-2.34,1],[-4.9,.65,-2.31,0],[-4.9,1.6,-5.91,0],
        [-4.9,3.8,-7.56,2],[-2.45,1.6,-5.94,1],[1.58,1.6,-5.94,1],[4.9,1.6,-5.92,2],
        [4.9,1.02,-2.37,1],[6.53,1.8,-2.41,1],[8.08,roof,-2.34,2],[8.31,roof,.23,2]]
    });
  }
  // Leave the whole shuttle lane clear. Restore displays for other modes.
  function shiftDisplay(r,name,x,z){
    const obj=activeStation.root.getObjectByName(name);
    if(!obj)return;
    (r.displays??=[]).push([obj,obj.position.x,obj.position.z]);
    obj.position.x=x;
    if(z!==undefined)obj.position.z=z;
  }
  function level17(r){
    shiftDisplay(r,"kurapika",-2.05);
    // Work across the library, then race over both ventilation units and the skylight.
    MESH_COLLIDERS=[];
    const roof=2.52,vent=3.58;
    topSurface(0,-7.5,roof,20,9);
    for(const s of [-1,1]){
      for(let i=0;i<14;i++)topSurface(s*5,1.05-.3*i,.18*(i+1),2.44,.3);
      for(const z of [3,7.35])topSurface(s*4.55,z,1.76,2.70,.62);
      topSurface(2.75*s,-6.2,vent,2.12,1.34,roof);
      topSurface(6.64*s,-9.6,vent,2.12,1.34,roof);
    }
    topSurface(8,-6.14,6.85,2.35,2.35,roof);
    topSurface(0,-8,3.34,2.46,1.38,roof);
    topSurface(0,-1.55,7.16,6.3,.32);
    // The nave ceiling and roof trusses would obscure the launch and stair landings.
    for(const o of activeStation.root.children)
      if(o.isMesh&&o.position.y>5.75&&o.position.z>-2&&Math.abs(o.position.x)<6)hideScenery(r,o);
    shuttle(-4.86,5.18,2.21,1.58,1.48,"x",1.06,1.54,0);
    challengeDeck(-4.86,1.97,1.06,1.45,1.16);
    challengeDeck(-2.75,-6.2,4.29,1.83,1.24,.39);
    plinth(-5,-5.9,4.82,2.14,2.41,0x3d5f92,"tile",roof);
    shuttle(2.75,-8.92,3.2,1.50,1.49,"x",-1.11,1.58,8);
    setupCourse(r,{
      start:[-4.86,1.76,7.35],goal:[6.98,roof,-11.04],chest:[-6.64,vent,-9.6],
      checks:[[-4.93,roof,-3.76],[-5,4.82,-6.2],[0,3.34,-8],[2.75,vent,-6.2]],
      hints:["抓準浮板靠近的時機，跳過書櫃","貼藍牆向上爬，上面有近路","右跳到風箱，往圓頂天窗前進","沿天窗右緣跳上另一座風箱","跳上浮板，往後牆前進再右轉"],
      stars:[[-4.86,2.21,5.18],[-4.86,1.76,3],[-4.92,.9,-.15],[-4.92,roof,-3.6],[-5,4.82,-6.2],
        [-2.75,4.29,-6.2],[0,3.34,-8],[2.75,vent,-6.2],[2.75,3.2,-8.92],[4.15,roof,-11.04]],
      ammo:[[-4.86,2.21,5.18],[-4.9,.9,-.15],[-5,4.82,-6.2],[0,3.34,-8],[2.75,3.2,-8.92]],
      foes:[[-4.87,1.76,3,"x",.58],[-3.73,.36,.75,"x",.36],[-4.92,1.8,-1.65,"x",.46],
        [-5,roof,-3.95,"x",.6],[-2.59,4.29,-6.69,"x",.49],[-.7,roof,-5.22,"x",.61],
        [-.94,3.34,-7.92,"z",.41],[1.65,roof,-9.07,"z",.44],[2.75,vent,-6.24,"x",.57],
        [2.75,3.2,-8.56,"x",.32],[2.75,roof,-10.99,"x",.46],[4.79,roof,-11.04,"x",.54],
        [-5,.54,.45,"x",.79],[-7.02,roof,-4.75,"z",1.02],[-6.68,vent,-9.5,"x",.72],
        [-4.52,roof,-8.74,"x",.86],[-2.29,roof,-10.96,"x",1.24],[.8,roof,-10.57,"z",.97],[5.25,roof,-9.02,"z",1.29]],
      arrows:[[-4.86,1.76,7.35,0],[-4.86,2.21,5.18,0],[-4.86,1.76,3,0],[-4.9,roof,-3.78,0],
        [-5,4.82,-6.2,1],[-2.75,4.29,-6.2,1],[0,roof,-6.2,0],[0,3.34,-8,1],[2.75,roof,-7.84,2],
        [2.75,vent,-6.2,0],[2.75,3.2,-8.92,0],[2.75,roof,-11.04,1]]
    });
  }
  function level18(r){
    // Scale the eastern station, then follow the overpass south along the train.
    MESH_COLLIDERS=[];
    const roof=3.41,deck=2.34;
    // The canopy directly behind spawn fills the follow camera.
    const tree=activeStation.root.getObjectByName("tree4");
    if(tree)hideScenery(r,tree);
    for(const o of activeStation.colliderGroup.children)
      if(o.isMesh&&Math.abs(o.position.x)<4.6&&Math.abs(o.position.z+6.9)<1.6&&o.position.y>4.1)hideScenery(r,o);
    topSurface(8.43,.38,roof,1.34,8.69);
    for(const s of [-1,1]){
      for(let i=0;i<13;i++)topSurface(s*5,-5.85+(12.5-i)*.26,.18*(i+1),1.8,.26);
      topSurface(3.8*s,-6.9,deck,4.4,2.1,2.164);
    }
    topSurface(0,-3.8,deck,3.2,13.2,2.16);
    topSurface(0,3.54,deck,2.98,1.48,2.16);
    for(const [x,z] of [[.76,-4.52],[-.73,-1.53],[-.80,-9.17]])topSurface(x,z,2.86,.86,.93,deck);
    plinth(8.43,7.5,.86,1.75,1.9,0x9e5238,"wood");
    // A fixed landing at the eave lets the runner stop and grab the wall.
    plinth(8.43,5.005,1.49,1.92,.56,0xb56b42,"wood");
    shuttle(8.43,5.92,1.49,1.55,1.27,"x",1.14,1.63,0);
    challengeDeck(6.82,-3.38,1.85,1.47,1.46,.50);
    challengeDeck(6.82,-5.23,2.26,1.38,1.27);
    shuttle(-.73,-1.53,3.24,1.48,1.38,"x",-1.16,1.73,8);
    setupCourse(r,{
      start:[8.43,.86,7.53],goal:[-.72,deck,3.66],chest:[-4.79,deck,-6.95],
      checks:[[8.43,roof,4.01],[8.43,roof,-3.4],[5,deck,-6.92],[-.73,deck,-6.9]],
      hints:["跳上浮板，走到木箱再按爬","沿屋脊射擊，走到箭頭左轉","二段跳到樓梯，再往上走","沿天橋左轉，補充子彈","二段跳上排風口的浮板，再往車頭跑"],
      stars:[[8.43,1.49,5.92],[8.43,roof,3.3],[8.43,roof,.13],[8.43,roof,-3.38],[5,.72,-3.38],
        [5,deck,-6.9],[2.51,deck,-6.9],[-.73,deck,-4.18],[-.73,3.24,-1.53],[-.73,deck,.95]],
      ammo:[[8.43,.86,7.21],[8.43,roof,3.28],[8.43,roof,-2.57],[5,deck,-6.9],[-.73,deck,-6.9],[-.73,3.24,-1.53]],
      foes:[[8.43,1.49,6.04,"x",.52],[8.43,roof,1.67,"x",.35],[8.4,roof,-.03,"x",.41],[8.43,roof,-2.52,"z",.53],
        [5.76,.72,-3.38,"x",.08],[4.31,1.8,-4.94,"x",.13],[5,deck,-6.72,"x",.6],[2.79,deck,-6.91,"z",.52],
        [.85,deck,-6.88,"z",.43],[-.73,deck,-4.85,"x",.58],[-.73,deck,-3.26,"x",.5],
        [-.73,3.24,-1.53,"z",.26],[-.73,deck,.85,"x",.58],
        [-4.28,deck,-6.87,"z",.71],[-2.61,deck,-6.75,"x",.71],[-.8,2.86,-9.17,"z",.25],
        [.76,2.86,-4.52,"z",.27],[.83,deck,-2.63,"z",.69],[.71,deck,-.6,"x",.71],[.76,deck,1.74,"x",.63]],
      arrows:[[8.43,.86,7.5,0],[8.43,1.49,5.92,0],[8.43,roof,3.43,0],[8.43,roof,-.55,0],
        [8.43,roof,-3.4,-1],[5,.72,-3.38,0],[5,deck,-6.9,-1],[2.65,deck,-6.9,-1],[-.73,deck,-6.9,2],
        [-.73,deck,-3.16,2],[-.73,3.24,-1.53,2],[-.73,deck,.6,2]]
    });
  }
  function level19(r){
    shiftDisplay(r,"nezuko",-5.36);
    shiftDisplay(r,"nakime",-7.8,-7.02);
    // The animated ring in the centre floats through this course's treasure.
    const portal=activeStation.colliderGroup.children.find(o=>o.isGroup&&o.position.y===5.1&&o.position.z===-3.2);
    if(portal)hideScenery(r,portal);
    // Cross all three floors. The last climb clears the upper gallery railing.
    MESH_COLLIDERS=[];
    const mid=1.90,top=3.80;
    for(const o of activeStation.colliderGroup.children)
      if((o.isMesh&&o.position.y>6.45&&o.position.z< -3.8)||
        (o.isGroup&&o.position.x===0&&o.position.z===6.9))hideScenery(r,o);
    topSurface(0,-4.5,mid,22,7,1.72);
    topSurface(0,-6.25,top,22,3.5,3.62);
    topSurface(-3.4,-6.2,4.35,2.6,1.8,top);
    for(let i=0;i<10;i++){
      topSurface(-3,2.32-i*.37,.19*(i+1),1.70,.37);
      topSurface(3.5,-1.78-i*.32,mid+.19*(i+1),1.70,.32,mid);
      topSurface(9.85,3.1-i*.44,.19*(i+1),1.35,.44);
      topSurface(-9.85,-1.72-i*.30,mid+.19*(i+1),1.35,.30,mid);
    }
    plinth(-.36,5.5,.73,1.88,1.74,0x95433e,"wood");
    shuttle(-3,5.5,1.29,1.37,1.52,"z",1.21,1.74,0);
    challengeDeck(-3,3.02,.83,1.29,.97,.52);
    challengeDeck(-1.50,-5.50,4.41,1.17,1.32);
    shuttle(-1.13,-1.78,2.52,1.23,1.40,"z",-1.23,1.82,3);
    plinth(2.02,-3.45,4.81,1.16,1.91,0x96566d,"wood",mid);
    shuttle(-5.68,-5.29,4.98,1.51,1.36,"z",1.27,1.90,8);
    setupCourse(r,{
      start:[-.36,.73,5.5],goal:[-9.95,top,-5.39],chest:[5.83,top,-6.6],
      checks:[[-3,mid,-1.68],[1.98,mid,-1.72],[2.02,4.81,-3.45],[-3.43,4.35,-5.69]],
      hints:["向左二段跳上浮板，再跳向木梯","向右跳上浮板，對準欄杆再跳","爬紫色高箱，越過三樓欄杆","跳上三樓，向左跳上舞台","跳上最後的浮板，踩金心跳向金旗"],
      stars:[[-3,1.29,5.5],[-3,.19,2.32],[-3,1.33,.1],[-1.13,2.52,-1.78],[1.95,mid,-1.72],
        [2.02,4.81,-3.45],[.08,top,-5.57],[-3.43,4.35,-5.69],[-5.68,4.98,-5.29],[-7.44,top,-5.36]],
      ammo:[[-.6,.73,5.4],[-3,.57,1.58],[-3,mid,-1.67],[2.02,4.81,-3.45],[-3.43,4.35,-5.69]],
      foes:[[-3,.38,1.95,"x",.54],[-3,1.14,.47,"x",.43],[-3,mid,-1.62,"x",.51],[-1.46,2.52,-1.72,"z",.4],
        [.82,mid,-1.78,"x",.53],[3.5,2.85,-3.06,"x",.62],[2.02,top,-5.51,"x",.46],[.62,top,-5.5,"x",.52],
        [-1.51,4.41,-5.51,"x",.37],[-2.5,4.35,-5.72,"x",.36],[-4.14,4.35,-5.78,"x",.39],
        [-5.64,4.98,-5.29,"x",.43],[-7.1,top,-5.2,"x",.28],[-8.49,top,-5.32,"z",.43],
        [-5.11,mid,-2.6,"x",1.41],[-9.85,2.47,-2.32,"x",.4],[3.5,2.09,-1.78,"x",.57],
        [9.85,.95,1.34,"x",.49],[4.71,top,-6.45,"z",1.21],[6.95,top,-6.38,"x",.93],[-4.86,top,-7.49,"x",.94]],
      arrows:[[-.36,.73,5.5,-1],[-3,1.29,5.5,0],[-3,.19,2.32,0],[-3,mid,-1.67,1],[-1.13,2.52,-1.78,1],
        [1.98,mid,-1.72,0],[2.02,4.81,-3.45,0],[2.02,top,-5.5,-1],[-1,4.41,-5.5,-1],
        [-3.43,4.35,-5.69,-1],[-5.68,4.98,-5.29,-1],[-7.44,top,-5.36,-1]]
    });
  }
  // Assign variants by patrol index. Preserve the course order so every
  // client, the room desk and saved checkpoints refer to the same ghosts.
  const patrolKinds={
    4:{hop:[2]},
    5:{hop:[0,5]},
    6:{hop:[2,6]},
    7:{hop:[2,6],fly:[0]},
    8:{hop:[1,4],fly:[0,8]},
    9:{hop:[2,6],fly:[0,3,8]},
    10:{hop:[1,8],fly:[3,9],dash:[6]},
    11:{hop:[2,9],fly:[0,5,11],dash:[3,10]},
    12:{hop:[1,5,7],fly:[2,8,12],dash:[3,9]},
    13:{hop:[2,6,11],fly:[3,7,12],dash:[4,13],fire:[9]},
    14:{hop:[0,5,9],fly:[3,6,12],dash:[7,10,13],fire:[8]},
    15:{hop:[1,4,12],fly:[3,5,13],dash:[6,10,15],fire:[8,14]},
    16:{hop:[1,9,14],fly:[3,10,15],dash:[0,6,16],fire:[7,13],armor:[5]},
    17:{hop:[3,5,12],fly:[0,4,8,15],dash:[1,7,14,16],fire:[6,11,13],armor:[2,10]},
    18:{hop:[2,5,14],fly:[4,6,9,13],dash:[15,16,17,18],fire:[3,8,10,19],armor:[1,7,12]},
    19:{hop:[0,5,15],fly:[6,10,16,19],dash:[12,13,17,20],fire:[1,4,8,11,14],armor:[2,7,9,18]}
  };
  const patrolColors={hop:0x48ec78,fly:0x349bff,dash:0xffcf24,fire:0xff473a,armor:0xba70ff};
  function dressPatrol(r,f,index){
    const slots=patrolKinds[r.difficulty];
    f.kind=slots&&Object.keys(slots).find(k=>slots[k].includes(index))||"walk";
    if(f.kind==="walk")return;
    // The original robe belongs to hide-and-seek. Only the new tint and
    // ornaments are owned here, shared within this run and released on exit.
    const cache=r.patrolArt??=new Map();
    function asset(key,build){
      if(!cache.has(key))cache.set(key,build());
      return cache.get(key);
    }
    const robe=f.obj.children.find(m=>m.material?.vertexColors);
    const color=patrolColors[f.kind];
    robe.material=asset(f.kind,()=>{
      const material=robe.material.clone();
      material.color.setHex(color);material.emissive.setHex(color).multiplyScalar(.22);
      return material;
    });
    const trim=asset("trim",()=>new THREE.MeshBasicMaterial({color:0xfff5c7,toneMapped:false}));
    function ornament(geo,x,y,z){
      const part=new THREE.Mesh(geo,trim);
      part.position.set(x,y,z);
      f.obj.add(part);
      return part;
    }
    if(f.kind==="armor"){
      f.armored=true;f.cracked=0;
      const band=asset("band",()=>new THREE.TorusGeometry(.398,.046,6,20));
      f.bands=[.60,.80].map(y=>ornament(band,0,y,0));
      for(const b of f.bands)b.rotation.x=Math.PI/2;
    }else if(f.kind==="fly"||f.kind==="hop"){
      const leaf=asset("leaf",()=>new THREE.SphereGeometry(1,8,5));
      const wing=f.kind==="fly";
      f.fins=[-1,1].map(side=>{
        const part=ornament(leaf,side*(wing ? .42:.123),wing?1:1.565,0);
        part.rotation.z=side*.62;
        part.scale.set(wing ? .25:.157,.075,.105);
        return part;
      });
    }else if(f.kind==="dash"){
      const fin=ornament(asset("fin",()=>new THREE.ConeGeometry(.114,.38,5)),0,1.54,-.08);
      fin.rotation.x=-.74;
    }else if(f.kind==="fire"){
      if(!r.enemyShot)r.enemyShot=makeEnemyShot();
      const gem=ornament(asset("gem",()=>new THREE.OctahedronGeometry(.135)),0,1.59,0);
      gem.scale.y=1.4;
    }
  }
  // Optional out-and-back jumps from fixed checkpoints. Each tuple selects
  // a fork, a direction relative to the map, and one shared parcel.
  const forks=[null,
    [3,"a","life"],[2,"a","ammo"],[1,"w","stars"],[2,"d","life"],[1,"a","ammo"],
    [3,"s","stars"],[2,"s","life"],[2,"w","ammo"],[2,"d","stars"],[1,"d","life"],
    [2,"a","ammo"],[1,"d","stars"],[1,"d","life"],[2,"a","ammo"],[5,"d","stars"],
    [1,"a","life"],[2,"a","stars"],[1,"a","ammo"],[3,"a","life"]];
  function addSecret(r){
    const [at,key,kind]=forks[r.difficulty],origin=r.checks[at-1];
    const dx=key==="a"?-1:key==="d"?1:0,dz=key==="w"?-1:key==="s"?1:0;
    const x=origin[0]+dx*2,y=origin[1]+.5,z=origin[2]+dz*2;
    const width=r.difficulty<=5?1.66:r.difficulty<=12?1.47:1.32;
    const {obj:deck,box}=slab(HomeRunArt.secretDeck,x,z,y,width,width,.24);
    const obj=add(HomeRunArt.parcel(kind),x,y+.4,z);
    const beacon=add(HomeRunArt.star(),x,y+.83,z);
    // The treasure is revealed on approach. The landing remains solid
    // and visible, even after a teammate has claimed its contents.
    obj.visible=beacon.visible=false;
    r.bonus={at,origin,key,kind,box,deck,obj,beacon,y,taken:false,found:false};
  }
  function secretTick(r,p){
    const s=r.bonus,q=s.obj.position;
    if(s.taken)return;
    const d=Math.hypot(q.x-p.x,q.z-p.z);
    if(!s.found&&d>3.7){s.beacon.visible=false;return}
    s.beacon.visible=true;
    s.beacon.quaternion.copy(camera.quaternion);
    s.beacon.scale.setScalar(r.reduced?1:1+.22*Math.sin(r.time*4));
    if(!s.found&&d<2.65&&Math.abs(p.y-s.y)<1.7){
      s.found=s.obj.visible=true;
      burst(q.clone(),gold,7,.62);
    }
    if(!s.obj.visible)return;
    if(!r.reduced){
      q.y=s.y+.42+.044*Math.sin(r.time*3);
      s.obj.rotation.y=r.time*1.8;
    }
    if(d<.62&&Math.abs(p.y-s.y)<.08&&G.grounded&&!G.climb)pickup(r,"bonus",0);
  }
  function grantSecret(r,item){
    const kind=item.kind;
    let label;
    if(kind==="life"){
      r.lives++;label="+1 命";
    }else if(kind==="stars"){
      // Bonus stars go directly toward the next life. They never inflate
      // map completion beyond its ten real stars.
      const earned=lifeStars(r)%starsPerLife>=starsPerLife-5;
      r.credit+=5;
      if(earned)r.lives++;
      label="加命星 +5"+(earned?"，+1 命":"");
    }else{
      refillAmmo(r);label=ammoReward;
    }
    hud();tip("隱藏禮盒！"+label,2.1);
    burst(item.obj.position.clone(),gold,19,1.2);
    if(!window.DetailAudio?.cue?.("chest",1))sfxFound();
  }

  function guardFlag(r){
    const spec=window.runBosses[r.number];
    if(!spec)return;
    const [name,oldMax,figure]=spec,g=r.arch.position;
    const max=r.boosted?oldMax*2:oldMax;
    const obj=add(HomeRunArt.monarch(figure,r.clockWorld||r.world.home),g.x,g.y+.19,g.z);
    const glow=obj.children.map(m=>m.material.emissive).filter(Boolean);
    const marker=add(new THREE.Group(),0,0,0);
    function ring(inner,outer,color,opacity){
      const mesh=new THREE.Mesh(new THREE.RingGeometry(inner,outer,48),
        new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,
          side:THREE.DoubleSide,toneMapped:false}));
      mesh.rotation.x=-Math.PI/2;marker.add(mesh);return mesh;
    }
    ring(0,1,0xff3453,.26);ring(.91,1,0xff304b,1);
    const meter=ring(.83,.96,0xffef87,1);
    marker.visible=false;
    r.arch.visible=r.finishPad.obj.visible=false;
    r.boss={name,hp:max,max,obj,glow,marker,meter,active:false,next:0,impact:0,flash:0,
      attack:0,struck:-Infinity,hasStep:obj.children.some(m=>m.userData.bossJoint?.step)};
  }
  function resolveBoss(hp,gate){
    const r=level,b=r?.boss;
    if(r?.assist&&r.team.room?.phase==="loading"&&b&&hp===0){
      if(r.bossGate){
        if(r.journey.count===3&&restoreGate(r,gate))guideToExit(r);
      }else b.hp=0;
      return;
    }
    if(r?.explore)return RoamGhosts.damage(r,hp,gate);
    if(!b||!Number.isInteger(hp)||hp<0||hp>=b.hp)return;
    b.hp=hp;
    b.flash=r.time+.084;
    if(!hp){
      b.obj.visible=b.marker.visible=b.active=false;
      r.arch.visible=r.finishPad.obj.visible=true;
      refillAmmo(r);
      burst(b.obj.position.clone(),gold,32,1.65);
      pulse(r,b.obj.position,0xffd43e);
      if(!window.DetailAudio?.cue?.("chest",1))sfxFound();
      tip("擊敗"+b.name+"！"+ammoReward+"，跳向旗桿",2.6);
    }
    bonusLabel();
  }
  // Local animation follows the existing warning and hit times, never the
  // other way around. The root, used for shot tests and aim, is untouched.
  function bossPose(b,t,now,rage){
    const smooth=THREE.MathUtils.smoothstep;
    const cycle=t*(rage?1.51:b.active?1.08:.69);
    const stride=Math.sin(Math.PI*cycle)**2;
    const charge=b.impact?1-Math.max(0,(b.impact-now)/b.windup):0;
    const raised=smooth(charge,0,.62)*(1-smooth(charge,.74,1));
    const strike=b.impact?smooth(charge,.74,1):1-smooth(now-b.struck,.06,.38);
    const recoil=1-smooth(now-b.flash,-.084,.11);
    const move=b.attack%3,open=figurineBlink(t,3);
    const kick=b.hasStep&&move===2,sweep=move===0;
    for(const mesh of b.obj.children){
      if(mesh.userData.bossEyes)mesh.scale.y=.11+.89*open;
      if(mesh.morphTargetInfluences?.length)mesh.morphTargetInfluences[0]=1-open;
      const joint=mesh.userData.bossJoint;
      if(!joint)continue;
      const {direction,swing,step}=joint;
      const side=Math.sign(mesh.position.x);
      if(step){
        // Brace on one foot, then step forward, kick or stomp.
        const lift=(.31*stride+.24*recoil)*(1-strike)+raised*(kick?.52:sweep?.96:.12)+strike*(kick?1.33:.05);
        mesh.quaternion.setFromAxisAngle(direction,swing*lift);
        if(kick&&direction.x)mesh.rotateZ(side*.53*strike);
      }else{
        // Ghosts alternate fists and then strike with both. Other bosses
        // guard during the kick and sweep across on their third strike.
        const lead=b.hasStep||sweep||side===(move===1?1:-1);
        const guard=.13+.28*(1-stride)+.34*recoil;
        const wind=lead?(sweep?1.04:kick?.35:.76):.23;
        const reach=lead&&!kick?strike:0;
        const raisedArm=direction.z&&side*swing<0;
        const ready=guard+wind*raised+(kick?.66*strike:0);
        const arc=raisedArm?1:sweep?.62:.08;
        mesh.quaternion.setFromAxisAngle(direction,swing*(ready+(arc-ready)*reach));
        // Turn an outstretched arm toward the player, keeping the hand
        // outside the chest even for the short round figures.
        const bent=b.obj.userData.runFigure==="akaza";
        const across=bent?(sweep?.38:-.43):raisedArm?(sweep?1.46:.86):sweep?.69:.22;
        mesh.rotateY(-side*across*reach);
        mesh.rotateX(.32*raised-(bent?(sweep?-.38:.39):raisedArm?.16:direction.x?.58:1.15)*reach);
        if(direction.y)mesh.rotateY(.58*Math.sign(swing)*Math.sin(cycle*6.28)*raised);
      }
    }
  }
  // Telegraph a ground strike at a fixed point. Walking out or jumping at
  // impact works even on narrow rooftops. The last king speeds up at half HP.
  function bossTick(r,p){
    const b=r.boss;
    if(!b?.hp)return;
    const g=r.arch.position,t=r.team?.clock??r.time;
    const rage=r.number===last&&b.hp<=b.max/2;
    const rank=rage?4:r.difficulty<=15?(r.difficulty-5)/5:2+(r.difficulty-15)/4;
    const q=b.obj.position;
    const offset=(.18+.053*rank)*Math.sin(t*(1.37+rank*.23));
    const alongX=r.finishPad.x!==g.x;
    q.x=g.x+(alongX?0:offset);
    q.z=g.z+(alongX?offset:0);
    q.y=g.y+.19+.07*Math.sin(t*2.4);
    b.obj.rotation.y=Math.atan2(p.x-q.x,p.z-q.z);
    bossPose(b,t,r.time,rage);
    const tint=r.time<b.flash?0x94351c:rage?0x3c071c:0;
    if(tint!==b.tint){
      b.tint=tint;
      for(const glow of b.glow)glow.setHex(tint);
    }
    // Wait until the landing is reached. In particular the last elevator
    // and the roof climb should not be part of the boss's attack zone.
    const distance=Math.hypot(p.x-g.x,p.z-g.z);
    if(!b.active&&distance<5&&p.y>=g.y-.77&&!b.warned){
      b.warned=true;
      tip("靠近"+b.name+"，站上終點平台開戰",2.4);
    }
    const nearby=b.active
      ?distance<4.75&&p.y>=g.y-.77&&p.y<g.y+2.7
      :distance<2.59&&Math.abs(p.y-g.y)<.15&&G.grounded&&!G.climb;
    if(b.active!==nearby){
      b.active=nearby;
      b.next=r.time+1.12;
      b.impact=0;b.marker.visible=false;
      bonusLabel();showAmmo(r);
      b.stillAt=0;
      if(nearby)tip("點右上箭頭看魔王，紅圈縮小就跳！",2.3);
    }
    if(!nearby)return;
    // Some finish lines face back towards the camera. Frame the arena
    // once the player lets go. Never turn under an active thumb or shot.
    if(!r.manual&&!G.moving&&G.grounded&&!G.climb&&!r.drag&&padOffset(r)<.35&&r.time-r.firedAt>.6){
      if(!b.stillAt)b.stillAt=r.time;
      if(r.time-b.stillAt>.75)faceArena(r);
    }else b.stillAt=0;
    if(!b.impact){
      if(r.time<b.next||!G.grounded||G.climb||r.immunity>0)return;
      const len=stem.subVectors(p,q).length();
      if(coverLimit(q,stem.normalize(),len)<len-.04)return;
      b.radius=.55+rank*.065;
      b.windup=1.38-rank*.125;
      b.attack++;
      b.impact=r.time+b.windup;
      b.marker.position.set(p.x,p.y+.038,p.z);
      b.marker.scale.setScalar(b.radius);b.marker.visible=true;
      window.DetailAudio?.cue?.("danger",1,q);
    }
    const left=b.impact-r.time;
    b.meter.scale.setScalar(Math.max(0,left/b.windup));
    if(left>0)return;
    b.marker.visible=false;b.impact=0;b.struck=r.time;
    b.next=r.time+2.26-rank*.33;
    const m=b.marker.position;
    pulse(r,m,0xfa3954);burst(m.clone(),[0xff4455,0xffb855],12,.73);
    combatSound("pop",m,.43,.63);
    if(!r.immunity&&Math.hypot(m.x-p.x,m.z-p.z)<b.radius&&Math.abs(p.y-m.y)<.36)lose(r,q);
  }
  function crackArmor(r,f){
    if(!f.armored||f.cracked>=2)return false;
    f.cracked=(f.cracked||0)+1;
    r.team?.crack(r.foes.indexOf(f),f.cracked);
    pulse(r,f.obj.position,0xc8a3ff);
    burst(f.obj.position.clone(),[0x824ce7,0xffcdff],8,.86);
    combatSound("shield",f.obj.position,.30,1+f.cracked*.18);
    return true;
  }

  // ROAM DATA
  // Coordinates are in the unscaled map. Each star stores the height of the
  // surface below it, even for layered maps with walkways above other rooms.
  // Seven landmarks anchor each tour. Three more come from the last six.
  // Author attached objects in their support's local frame. Resolve once per
  // run, after applyMap, without touching the shared solo/co-op definitions.
  // Free floor points stay in world metres. A null cover height denotes the
  // floor beside the cover; other offsets are measured from its top.
  function onItem(id,x,y,z){return {id,x,y,z}}
  function onCover(index,type,x,y,z){return {index,type,x,y,z}}
  function placed(point){
    if(Array.isArray(point))return point;
    const {id,index,type,x,y,z}=point;
    if(id){
      const [a,b]=itemOffset(mapItemById(currentBase,id),x,z);
      return [a,y,b];
    }
    const cover=activeStation.cover[index];
    if(cover?.type!==type)throw Error(currentBase+" cover-"+index+" expected "+type);
    const a=cover.x+x,b=cover.z+z;
    const top=type==="truck"?supportHeight(a,b,cover.y+cover.h+.001,true):cover.y+cover.h;
    return [a,y===null?0:top+y,b];
  }
  function placedSpot(spot){
    const [name,point,hint]=spot;
    if(typeof point==="number")return spot;
    const resolved=[name,...placed(point)];
    if(hint)resolved.push(Array.isArray(hint)?itemOffset(mapItemById(currentBase,point.id),...hint):hint);
    return resolved;
  }
  const roamMaps={
    2:{start:[2.1,0,2.4],yaw:.21,spots:[
      ["工作站走道",1.82,0,-.38],["投影長桌",onItem("meetingTable",0,.774,-.79)],
      ["置物櫃旁",onItem("lockers",1,0,-.81)],["白板工作檯",onItem("partsPile",0,.817,0)],
      ["設備架頂",onItem("pickup",0,1.888,0)],["印表機前",onItem("printer",0,0,-.85)],
      ["後排工作桌",onItem("deskRowA",.61,.804,.17)],
      ["橘色櫃前",onItem("drawers",.98,0,.02)],["備用主機櫃前",onItem("techCases",0,0,1.08)],
      ["前排桌下",onItem("deskRowC",.5,0,.07)],["會議桌下",onItem("meetingTable",0,0,.12)],
      ["投影牆前",7.6,0,-4.1],["會議區角落",7.9,0,2.54]
    ]},
    3:{start:[0,0,9.84],yaw:0,spots:[
      ["入口石臺",onCover(40,"battlement",0,0,0)],["西側石門下",-12.74,0,0],
      ["東側石階",onCover(48,"landing",.12,0,0)],["雨林長橋",onCover(0,"bridge",0,0,0)],
      ["北側石碑",onCover(2,"stela",0,0,0)],["東北城垛",onCover(3,"battlement",0,0,0)],
      ["樹冠平台",-4.25,2.32,6],
      ["西南矮牆",onCover(42,"battlement",0,0,0)],["南側石碑",onCover(41,"stela",0,0,0)],
      ["西北石徑",-12.62,0,-7.11],["橋下通道",3.62,0,.02],
      ["東北石徑",12.12,0,-7.5],["西側石碑",onCover(6,"stela",0,0,0)]
    ]},
    4:{start:[0,0,9.84],yaw:0,spots:[
      ["南門矮牆",onCover(23,"barricade",0,0,0)],["拱廊下",0,0,0],
      ["東側露臺",onCover(25,"patio",0,0,0)],["西井旁",-10.8,0,4.8],
      ["西北屋頂",onCover(20,"house",0,0,1.24)],["北門補給箱",onCover(18,"crate",0,0,0)],
      ["東北市集",7.1,0,-6.16],
      ["西側城牆",onCover(16,"wall",0,0,0)],["東井",onCover(19,"well",0,0,0)],
      ["城門拱頂",onCover(46,"arc",0,0,0)],["東門木箱",onCover(45,"crate",0,0,0)],
      ["南市集前",-7.22,0,6.14],["東南小巷",10.61,0,7.82]
    ]},
    5:{start:[0,0,8.1],yaw:.08,spots:[
      ["西瓜伯攤前",onItem("ym0",0,0,1.32)],["豆豆牛棚頂",onItem("ym1",0,2.06,0)],
      ["西側圓桌",onItem("table-1",-.4,.622,0)],["鹽酥雞攤前",onItem("ym9",-1.31,0,0)],
      ["蚵仔煎攤頂",onItem("ym10",0,2.06,0)],["臭豆腐攤後",onItem("ym4",-1.34,0,0)],
      ["地瓜球攤前",onItem("ym5",-1.27,0,0)],
      ["香腸攤旁",onItem("ym2",.03,0,1.85)],["烤玉米攤頂",onItem("ym3",0,2.06,0)],
      ["珍奶攤頂",onItem("ym6",0,2.06,0)],["木瓜牛奶攤後",onItem("ym7",1.31,0,0)],
      ["胡椒餅攤前",onItem("ym11",0,0,1.33)],["大腸包小腸",onItem("ym8",1.3,0,0)]
    ]},
    6:{start:[0,0,9.84],yaw:0,spots:[
      ["南街花臺",onCover(21,"planter",0,0,0)],["西側鐘樓頂",onCover(24,"bell",-.2,.4875,.36)],
      ["噴泉廣場",onCover(44,"poolEdge",0,0,.005)],["東側露臺",onCover(8,"patio",0,0,1.05)],
      ["東北巷口",10.51,0,-6.6],["北街屋頂",onCover(1,"casa",0,0,.87)],
      ["西側木桶",onCover(28,"casks",0,0,0)],
      ["拱廊下",-6.58,0,3.51],["南街屋頂",onCover(25,"casa",0,0,-.56)],
      ["北巷木桶",onCover(17,"casks",0,0,0)],["咖啡館前",4.39,0,-2.17],
      ["東街花臺",onCover(40,"planter",0,0,0)],["西街轉角",-12.57,0,-2.04]
    ]},
    7:{start:[0,0,9.84],yaw:0,spots:[
      ["公車車頂",onCover(46,"bus",0,0,0)],["西側步道",onCover(2,"deck",0,0,2.7)],
      ["玻璃空橋",onCover(3,"bridge",0,0,0)],["101 觀景臺",onCover(0,"tower",0,0,1.22)],
      ["西北車架",onCover(16,"bike",0,0,0)],["東北屋頂",onCover(19,"shop",-1.4,0,1.53)],
      ["北側花圃",onCover(8,"garden",0,0,0)],
      ["西側計程車",onCover(47,"cab",0,0,0)],["東側街口",10.76,0,5.45],
      ["東南單車站",15,0,11.92],["西南屋頂",onCover(54,"shop",1.34,0,-1.48)],
      ["空橋下",8,0,1.46],["西街轉角",-10.84,0,-3.11]
    ]},
    8:{start:[0,0,9.84],yaw:0,spots:[
      ["入口貨箱",onCover(0,"boxes",0,0,0)],["西側卡車",onCover(2,"truck",0,0,0)],
      ["東側走道",onCover(13,"deck",-.94,0,-.46)],["西北貨櫃",onCover(33,"container",0,0,0)],
      ["東北裝卸區",3.89,0,-8.15],["東南貨櫃",onCover(8,"container",0,0,0)],
      ["西側高架下",-4.75,0,.37],
      ["鋼架辦公室",onCover(39,"office",0,0,0)],["西牆通道",-11.72,0,-.18],
      ["北門貨箱",onCover(25,"boxes",0,0,0)],["油桶",onCover(28,"drums",0,0,0)],
      ["東牆通道",11.68,0,.26],["起重柱旁",-10.11,0,7.9]
    ]},
    9:{start:[0,0,9.84],yaw:0,spots:[
      ["南側磚牆",onCover(1,"brick",0,0,0)],["東側轉角",10.84,0,3.19],
      ["西側通風口",onCover(37,"vent",0,0,0)],["迴廊頂層",onCover(0,"deck",0,0,3.21)],
      ["北側木箱",onCover(27,"crate",0,0,0)],["西北迴廊",-10.85,0,-5.74],
      ["西南補給箱",onCover(35,"crate",0,0,0)],
      ["東側高臺",onCover(0,"deck",6.14,0,1.76)],["東南磚牆",onCover(4,"brick",0,0,0)],
      ["東北補給箱",onCover(10,"crate",0,0,0)],["西側矮牆",onCover(34,"brick",0,0,0)],
      ["北方通道",-.63,0,-5.46],["東側密道",8.7,0,-2.86]
    ]},
    10:{start:[0,0,17.36],yaw:.08,spots:[
      ["故事書堆",onItem("stack-1",0,.93,0)],["書桌下",.27,0,6.04],
      ["書桌上",2.48,2.62,6.66],["右側水管",0,1.53,-3.64],
      ["公園木箱",onItem("case3",0,1.02,0)],["中央時鐘",0,.7,-12.93],
      ["時光隧道",0,0,-17.68],
      ["木椅",0,1.16,11.9],["左側水管",-3,1.53,-4],
      ["庭院角落",5.38,0,-4.37],["書桌旁木箱",onItem("case0",0,1.04,0)],
      ["時光電池",onItem("case5",0,1.41,0)],["右側時鐘",4.17,1.36,-16.76]
    ]},
    11:{start:[0,0,7.2],yaw:0,spots:[
      ["指揮桌前",onItem("hqtable",0,0,2.95)],["東側休息區",onItem("hqlounge",0,1,0)],
      ["西側展示廊",onItem("hqwest",1.35,0,-.1)],["西樓梯口",-8.6,1.6,-6.1],
      ["東樓展示臺",5.91,1.6,-6.06],["地球儀前",onItem("hqglobe",-.5,0,1.35)],
      ["魔法展區",onItem("hqmagic",-.03,0,-1.14)],
      ["傳送門前",onItem("hqportal",-.92,0,2.03)],["作戰區入口",-6.24,0,2.41],
      ["東展示廊",11.16,0,-0.57],["指揮控制臺前",onItem("hqconsole",.97,0,1.83)],
      ["戰機模型前",onItem("hqjet",-.77,0,1.77)],["東側入口",6.95,0,6.94]
    ]},
    12:{start:[0,0,7.3],yaw:.12,spots:[
      ["計程車頂",onItem("citytaxi",0,1.43,0)],["西側咖啡館",onItem("citysw",0,2.055,-.43)],
      ["東側藍車",onItem("citybluecar",0,1.23,0)],["東北樓頂",onItem("cityne",0,2.455,0)],
      ["西北街巷",-9.84,0,-4.64],["北側路口",.03,0,-6.51],
      ["西側紅車旁",onItem("cityredcar",-2.16,0,-.06)],
      ["東街屋頂",onItem("citye",0,2.405,0)],["西街屋頂",onItem("cityw",0,2.255,0)],
      ["警車旁",onItem("citypolice",1.49,0,-.03)],["石樓屋頂",onItem("cityn3",.5,2.305,.2)],
      ["街角咖啡座",onItem("citycafe",-2.28,0,.01)],["魔法廣場",onItem("citymagic",0,.37,0)]
    ]},
    13:{start:[-2.88,0,7.26],yaw:.05,spots:[
      ["飛船前方",onItem("spship",-.01,0,-2.05)],["傳送平台",onItem("spteleport",0,.365,.43)],
      ["裝甲艙頂",onItem("sppods",0,2.53,0)],["反應爐後方",onItem("spcore",.3,0,-4.17)],
      ["裝備工坊",onItem("spwork",0,.12,0)],["宿舍走道",onItem("spdorm",0,.12,0)],
      ["星球桌旁",onItem("spholo",.85,0,-1.77)],
      ["甲板東側",6.05,0,7.75],["基地西廊",-4.3,0,.92],
      ["東側通道",4.4,0,-2.9],["工坊入口",onItem("spwork",1.26,.12,-1.58)],
      ["中央空地",.31,0,1.14],["裝甲艙背面",onItem("sppods",1.14,0,-2.02)]
    ]},
    14:{start:[0,0,10.58],yaw:0,spots:[
      ["入口階梯",onItem("gymGate",0,.72,0)],["水池邊",onItem("totem2",0,.62,0)],
      ["中央競技場",onItem("eclipse",0,.36,2.94)],["西側看臺",onItem("standW",0,.76,0)],
      ["東側瀑布",onItem("fall12.6_-9.9",0,1.36,0)],["北側拱門",onItem("gymArch",0,.265,0)],
      ["龍屬性展臺",onItem("totem6",0,.55,-1.53)],
      ["電屬性展臺",onItem("totem0",1.48,.55,0)],["火屬性展臺",onItem("totem1",-.5,.55,1.45)],
      ["格鬥展臺",onItem("totem4",-1.47,.62,0)],["東側看臺",onItem("standE",0,.76,.79)],
      ["西南瀑布",onItem("fall-6.9_10.55",-.3,1.36,-.1)],["東南花園",10.6,0,8.62]
    ]},
    15:{start:[0,0,4.62],yaw:0,spots:[
      ["前甲板",0,0,2.13],["船艙屋頂",onItem("cabin",1.51,2.17,-.05)],
      ["主桅瞭望臺",onItem("mast",.51,2.66,.07)],["西側木桶",onItem("barrelsW",0,1.89,0)],
      ["船頭甲板",2.68,0,-6.77],["東側寶箱",onItem("treasure",0,1.55,0)],
      ["水族箱頂",onItem("aquarium",0,1.56,0)],
      ["鞦韆座位",onItem("swing",0,.775,0)],["橘子樹旁",onItem("orangeW",1.77,0,.21)],
      ["宴會桌旁",onItem("feast",1.86,0,.23)],["右舷炮臺前",onItem("cannonE",-1.45,0,.03)],
      ["東側木桶",onItem("barrelsE",0,1.89,0)],["西側甲板",-5.65,0,.62]
    ]},
    16:{start:[0,0,7.32],yaw:0,spots:[
      ["中央擂臺",0,.34,.52],["西側觀眾席",-7.72,1.19,.02],
      ["東側看臺",6.61,.68,-1.7],["北門後方",0,0,-8.05],
      ["南側外牆",-5.76,1.265,9.71],["開場鼓前",onItem("drum1",0,0,1.05)],
      ["東南花圃",onItem("outer1",0,.6,0)],
      ["西門拱廊",-3.1,0,-7.37],["東門拱廊",3.1,0,-7.37],
      ["北側通道",-.4,0,-4.98],["擂臺東角",2.93,.34,2.9],
      ["擂臺西角",-2.93,.34,-2.9],["西側鼓後",-6.46,0,-6.66]
    ]},
    17:{start:[0,0,7.3],yaw:.04,spots:[
      ["南庭花臺",-3.28,0,5.76],["四星寶珠",onItem("starOrb",0,1.46,0)],
      ["西側花圃",onItem("shelter-1",0,.6,0)],["東側階梯",4.9,1.6,-6.33],
      ["西側哨塔旁",-6.92,1.6,-6.81],["東側雲廊",7.54,0,4.28],
      ["神殿長廊",-.14,0,-4.3],
      ["東側花圃",onItem("shelter1",0,.6,0)],["西側雲廊",-7.62,0,4.26],
      ["東側哨塔旁",6.95,1.6,-6.8],["神殿西翼",-2.6,1.6,-8.82],
      ["南庭東側",4.94,0,7.63],["殿下暗道",-.07,0,-7.67]
    ]},
    18:{start:[0,0,9.7],yaw:0,spots:[
      ["西側書櫃",onItem("shelf-1_7.35",0,1.76,0)],["東側書櫃",onItem("shelf1_3",0,1.76,0)],
      ["樓梯後巷",-8.1,0,.22],["北側天窗",0,3,-8],
      ["東側通風口",2.75,3.56,-6.2],["西側通風口",-6.64,3.56,-9.6],
      ["東側屋頂",7.27,2.52,-3.93],
      ["東側書架後",onItem("shelf1_7.35",-.04,0,1.17)],["西側書架前",onItem("shelf-1_3",-.12,0,1.19)],
      ["大廳長廊",.19,0,3.89],["東側立柱旁",8.54,0,4.13],
      ["西側樓梯口",-5,2.52,-3.74],["屋頂北側",2.74,2.52,-10.64]
    ]},
    19:{start:[0,0,10.7],yaw:.12,spots:[
      ["月台行李",onItem("cargo-1_10.42",0,1.154,0)],["西側候車室",-7.1,0,.6],
      ["前節車廂",0,0,-.81],["後節車廂",0,0,-7.31],
      ["紅色天橋",4.44,2.34,-6.9],["車頂通道",.82,2.34,-1.92],
      ["東側雨棚",8.09,0,1.37],
      ["後站行李",onItem("cargo1_-8.47",0,1.154,0)],["西側天橋",-4.57,2.34,-6.9],
      ["東南紫藤樹",7.46,0,9.15],["北站月台",-2.61,0,-10.19],
      ["西側售票窗",-8.59,.87,3.59],["東側車頂",2.5,2.34,2.15]
    ]},
    20:{start:[0,0,6.2],yaw:0,spots:[
      ["一樓中庭",0,0,2.69],["西側藤花棚",onItem("wisteria",-.35,1.92,0)],
      ["東側刀架前",onItem("swordstand",-.44,0,-.93)],["二樓西廊",-5.31,1.9,-1.67],
      ["二樓東廊",6.31,1.9,-2.51],["三樓琵琶臺",onItem("biwastage",.18,4.405,-.24)],
      ["三樓東廊",5.24,3.8,-5.83],
      ["一樓密室",2.11,0,-4.91],["二樓暗道",-2.45,1.9,-5.71],
      ["三樓西廊",-8.97,3.8,-5.16],["鳥居門前",onItem("torii",0,0,-.7)],
      ["一樓西廊",-7.01,0,1.47],["二樓北廊",5.03,1.9,-6.85]
    ]},
  };

  // Additional landmarks all players visit in every 20-star run.
  const extraStars={
    1:[
      ["電視櫃左端",onItem("tv2",-.024,.587,-1.2)],["沙發轉角",onItem("longseat",.14,.905,-1.48)],
      ["客廳地磚",-0.5,0,-2.3],["樓梯口",3.9,0,0.3],
      ["樓梯中段",onItem("stairs2",0,1.193,.004),"stairs"],["餐桌另一端",onItem("dining2",.46,1.075,1.17)],
      ["餐椅後方",-4.9,0,3.1],["廚房入口",3.9,0,3.5],
      ["水槽左側",onItem("kitchen2",-2.065,1.192,.001)],["廚房轉角",2.5,0,6.1]
    ],
    2:[
      ["薄荷櫃頂",onItem("lockers",0,1.52,0)],["白板後巷",-7.79,0,-4.21],
      ["隔板後方",-3.56,0,-4.12],["中排左走道",-4.95,0,-0.35],
      ["前排桌旁",onItem("deskRowC",-.12,0,1.52)],["設備箱頂",onItem("techCases",0,1.323,0)],
      ["後排右走道",2.03,0,-3.75],["長桌前方",onItem("meetingTable",-.17,0,2.16)],
      ["投影桌側",onItem("meetingTable",1.84,0,-.31)],["會議區後方",5.94,0,4.13]
    ],
    3:[
      ["北側矮臺",onCover(1,"battlement",0,0,0)],["西北城垛",onCover(4,"battlement",0,0,0)],
      ["西側橋頭",onCover(9,"landing",0,0,0)],["西側石階前",-7.8,0,-6.93],
      ["長橋西側水道",-3.82,0,0.14],["石碑前淺灘",1.63,0,-3.46],
      ["東側石門下",12.74,0,0],["東南石碑",onCover(45,"stela",0,0,0)],
      ["東南城垛",onCover(43,"battlement",0,0,0)],["東側石階前",7.8,0,7.04]
    ],
    4:[
      ["北門矮牆",onCover(0,"barricade",0,0,0)],["北門外",1.96,0,-9.98],
      ["西側露臺",onCover(2,"patio",0,0,0)],["西階入口",-6,0,-5.56],
      ["西門木箱",onCover(22,"crate",0,0,0)],["西南城牆邊",-14.31,0,4.56],
      ["南門補給箱",onCover(41,"crate",0,0,0)],["東側城牆",onCover(39,"wall",0,0,0)],
      ["東井後巷",14.36,0,-4.4],["南市集木箱",onCover(38,"crate",0,0,0)]
    ],
    5:[
      ["南側燈籠街",5.31,0,7.75],["豆豆牛攤前",onItem("ym1",0,0,1.54)],
      ["西瓜伯攤頂",onItem("ym0",0,2.06,0)],["炭烤香腸攤前",onItem("ym2",1.36,0,0)],
      ["臭豆腐攤前",onItem("ym4",1.39,0,0)],["夜市十字路口",0,0,0.15],
      ["東側圓桌",onItem("table1",.4,.622,0)],["珍奶攤前",onItem("ym6",1.41,0,0)],
      ["北側燈籠街",0,0,-5.04],["鹽酥雞攤後",onItem("ym9",1.35,0,-.2)]
    ],
    6:[
      ["北街花臺",onCover(0,"planter",0,0,0)],["北門廣場",0.55,0,-9.72],
      ["北街木桶",onCover(7,"casks",0,0,0)],["露臺前階",8.9,0,1.89],
      ["西側露臺",onCover(29,"patio",0,0,-1.05)],["西街木桶",onCover(18,"casks",0,0,0)],
      ["西街巷尾",-14.36,0,-8.6],["南巷木桶",onCover(38,"casks",0,0,0)],
      ["西南街角",-13.55,0,9.32],["噴泉北側",0.08,0,-3.17]
    ],
    7:[
      ["北側公車頂",onCover(6,"bus",0,0,0)],["東側計程車",onCover(7,"cab",0,0,0)],
      ["西側步道北端",onCover(2,"deck",0,0,-3.81)],["空橋北端",onCover(4,"landing",0,0,-.21)],
      ["西側樓梯前",-8,0,9.48],["北側樓梯前",8,0,-10.23],
      ["南街花圃",onCover(48,"garden",0,0,0)],["北側路口",0.43,0,-9.44],
      ["西南單車站",-15,0,11.92],["東北車架",onCover(21,"bike",0,0,0)]
    ],
    8:[
      ["東側卡車",onCover(27,"truck",0,0,0)],["西側走道",onCover(38,"deck",.94,0,.46)],
      ["西南貨櫃",onCover(1,"container",0,0,0)],["西側油桶",onCover(3,"drums",0,0,0)],
      ["北方裝卸口",0.73,0,-9.49],["西北樓梯前",-4.8,0,-8.42],
      ["東側木箱",onCover(9,"boxes",0,0,0)],["西側木箱",onCover(34,"boxes",0,0,0)],
      ["東南樓梯前",4.8,0,8.42],["東北起重柱",10.49,0,-8.2]
    ],
    9:[
      ["北側磚牆",onCover(26,"brick",0,0,0)],["北側樓梯前",-4.57,0,-8.24],
      ["南側木箱",onCover(2,"crate",0,0,0)],["西北磚牆",onCover(29,"brick",0,0,0)],
      ["南側樓梯前",4.57,0,8.34],["西側密道",-8.7,0,2.86],
      ["西側高臺",onCover(0,"deck",-5.58,0,-2.78)],["迴廊中央",onCover(0,"deck",.11,0,.03)],
      ["東北高臺",onCover(0,"deck",3.12,0,-3.19)],["東南補給區",13.75,0,8.74]
    ],
    10:[
      ["右側故事書",onItem("stack1",0,.93,0)],["書房地板",-0.32,0,15.13],
      ["書桌右木箱",onItem("case1",0,.84,0)],["書桌底左側",-2.39,0,7.39],
      ["庭院入口",0.06,0,1.72],["公園右木箱",onItem("case2",0,1.23,0)],
      ["公園左木箱",onItem("case4",0,.81,0)],["水管出口",-0.1,0,-9.55],
      ["右側時光電池",onItem("case6",0,1.16,0)],["左側時鐘",-4.17,1.36,-16.76]
    ],
    11:[
      ["指揮桌上",onItem("hqtable",1,.83,.367)],["作戰檯上",onItem("hqcommand",-1.4,.92,-.2)],
      ["作戰區後廊",-4.2,0,7.2],["英雄訓練場外",-12.5,0,2.8],
      ["地球儀西側",-3.4,0,-4.4],["東側指揮通道",3.8,0,-1.2],
      ["休息區前廊",3.4,0,4.8],["休息區東側",12.5,0,4.8],
      ["二樓中央",1.333,1.6,-7.333],["二樓西廊",-3,1.6,-7.2]
    ],
    12:[
      ["東南魔法屋頂",onItem("cityse",-1.9,2.205,.3)],["北側玻璃樓",onItem("cityn2",.85,2.155,-.3)],
      ["西側廣場",onItem("cityhulk",.883,.37,.283)],["紅色汽車頂",onItem("cityredcar",.133,1.23,.2)],
      ["中央十字路口",-1.8,0,-0.4],["東南街口",1.8,0,2],
      ["西北樓巷",-5.7,0,-4.4],["東北小巷",12.5,0,-4.4],
      ["東側馬路",10.9,0,0],["計程車東側",onItem("citytaxi",3.3,0,.3)]
    ],
    13:[
      ["星球桌上",onItem("spholo",-1.8,.815,.467)],["飛船尾翼",onItem("spship",-1.133,.735,1.167)],
      ["西側傳送角",onItem("spteleport",2.267,.365,-1.4)],["裝甲艙入口",onItem("sppods",2.067,.365,.6)],
      ["反應爐西側",-3,0,-3.6],["工坊後方",-12.5,0,-2.8],
      ["出發甲板後方",2.2,0,9.2],["宿舍外廊",6.9,0,0.8],
      ["東南觀景角",9.4,0,9.2],["反應爐東北側",3.8,0,-6.4]
    ],
    14:[
      ["競技場北緣",onItem("eclipse",.333,.36,-3)],["競技場西緣",onItem("eclipse",-3,.36,-.333)],
      ["東南展示臺",onItem("totem5",1.067,.55,.233)],["西南花圃",onItem("garden4",-.733,.52,-.233)],
      ["西側水道",-12.4,0,-6],["西北花園",-8.8,0,-11.2],
      ["東北水岸",9.6,0,-6],["東側外環",15.2,0,5.6],
      ["東南入口旁",5.6,0,11.2],["北側廣場",0,0,-5.2]
    ],
    15:[
      ["船艙西樓梯",onItem("cabin",-3.667,1.87,.433)],["船艙東樓梯",onItem("cabin",3.667,1.87,.433)],
      ["船尾涼亭旁",onItem("cabin",-1,2.17,.433)],["主桅東側",5,0,-2.4],
      ["主桅西側",-3.8,0,-3.2],["船頭西舷",-2.2,0,-7.2],
      ["左舷走道",-9.4,0,1.6],["水族箱西側",5.8,0,7.2],
      ["甲板東側",2.6,0,0],["鞦韆旁",-7,0,4]
    ],
    16:[
      ["擂臺西南角",-3.333,0.34,3.333],["擂臺東北角",2.667,0.34,-2.333],
      ["擂臺北緣",0,0.34,-2.333],["西看臺後方",-9.2,0,5.2],
      ["東看臺後方",9.2,0,2.4],["西鼓前方",onItem("drum-1",.96,0,1.04)],
      ["東鼓後方",6.4,0,-7.2],["南門東側",3.6,0,8.8],
      ["南門西側",-3.2,0,7.6],["北門西側",-9.2,0,-9.2]
    ],
    17:[
      ["神殿東翼",3,1.6,-9.2],["西側樓梯口",-3.8,1.6,-6],
      ["神殿正門",0,1.6,-6],["東庭石道",3,0,3.6],
      ["西庭石道",-3.4,0,2],["西側階梯前",-3.4,0,-2.8],
      ["東側階梯前",3,0,-2.4],["西南雲廊",-7,0,9.2],
      ["天庭南廣場",-0.6,0,3.6],["哨塔下方",-5.4,0,-9.2]
    ],
    18:[
      ["東北屋頂",9.2,2.52,-11.2],["西北屋頂",-3.2,2.52,-11.2],
      ["天窗西側",-3.6,2.52,-7.2],["天窗東側",6.4,2.52,-8],
      ["屋頂南側",-0.8,2.52,-4],["西南書廊",-9.2,0,6],
      ["樓梯間",1.6,0,-0.8],["西側樓梯前",-2.8,0,0],
      ["東側後巷",9.2,0,0],["南側大廳",1.6,0,6.8]
    ],
    19:[
      ["前節車頂",-1.333,2.34,2.333],["天橋南側",1.333,2.34,-5.333],
      ["後節車頂",1.333,2.34,-10],["車頭西側",-2.8,0,5],
      ["車頭東側",3.2,0,7],["站前樹蔭",-9.2,0,8.6],
      ["東側月台",5.2,0,-1.8],["天橋東側",8.8,0,-8.2],
      ["天橋西側",-8.4,0,-8.2],["車尾月台",1.6,0,-12.2]
    ],
    20:[
      ["三樓東北角",10.333,3.8,-7.333],["三樓西北角",-6.333,3.8,-7.333],
      ["三樓北廊",1.667,3.8,-7.333],["二樓中庭",-1,1.9,-1.6],
      ["二樓東翼",9.8,1.9,-3.6],["二樓西梯旁",-3.333,1.9,-3.333],
      ["一樓東廊",5,0,2],["一樓西庭",-3.8,0,4.4],
      ["一樓南廊",-6.2,0,7.2],["一樓東庭",6.2,0,7.2]
    ]
  };

  // Free-roam patrols use the unscaled rooms and the same clock as the team.
  // A hidden model is a defeated enemy. Phasing only changes its materials.
  const dodgeHints={wave:"跳過光圈",rush:"往側邊閃",strike:"離開紅圈",orbit:"找空隙閃避",fan:"閃到兩側"};
  const RoamGhosts=(()=>{
    const colors={guard:0xffbd22,chase:0xff4237,hop:0x45ec80,fire:0x298aff,phase:0xb267ff};
    const kinds=["guard","walk","chase","hop","fire","phase","walk","chase","hop","fire"];
    const directions=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]];
    const clock=r=>r.team?.clock??r.time;
    const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function open(x,y,z,w=.19,h=.67){
      if(Math.abs(x)+w>ROOM.x||Math.abs(z)+w>ROOM.z||y+h>ROOM.h)return false;
      for(const b of MESH_COLLIDERS){
        if(x+w<=b.minX||x-w>=b.maxX||z+w<=b.minZ||z-w>=b.maxZ||
           b.maxY<=y+.055||b.minY>=y+h)continue;
        return false;
      }
      return true;
    }
    // In a low corridor a jumping player's feet can graze the neighbouring
    // floor's hit box. Contact still needs an unobstructed line through space.
    const rayOrigin=new THREE.Vector3(),rayDirection=new THREE.Vector3();
    function exposed(pos,target,big=false,height=big ? .68 : .32){
      rayOrigin.copy(pos);rayOrigin.y+=height;
      rayDirection.copy(target);rayDirection.y+=BODY_CENTER;
      const span=rayDirection.sub(rayOrigin).length();
      return span<.001||coverLimit(rayOrigin,rayDirection.normalize(),span)>=span;
    }
    // The four co-op seats, including fallback positions, are within 1.06 m.
    // Keep another 60 cm between the protected floor and approaching enemies.
    function sheltered(r,p){return r.inSpawn(p.x,p.y,p.z,1.2)}
    // Clip each rail at the first wall, drop or spawn. The shared map seed
    // and stable search order keep the network index tied to the same rail.
    function kindAt(r,index){
      return r.number===1?"walk":kinds[index%(runPatrolCount(r.number)/2)];
    }
    function track(r,anchor,index,free){
      const kind=kindAt(r,index);
      const height=kind==="hop"?1.42:kind==="guard"?.76:.67;
      const crowded=(x,y,z,gap)=>r.patrols.some(([a,b,c])=>Math.abs(b-y)<.75&&Math.hypot(x-a,z-c)<gap);
      // Include a small margin for the continuous sweep between 16 cm samples.
      const valid=(x,y,z)=>!r.inSpawn(x,y,z,1.82)&&
        open(x,y,z,.19,height)&&(!y||Math.abs(y-supportHeight(x,z,y+.07,true))<.08);
      let best=null,score=-1;
      function consider(x,top,z){
        const y=supportHeight(x,z,top+.08,true);
        if(!valid(x,y,z)||crowded(x,y,z,1.1))return;
        for(const axis of ["x","z"]){
          const dx=axis==="x" ? .16 : 0,dz=axis==="z" ? .16 : 0;
          let lo=0,hi=0;
          while(lo>-9&&valid(x+dx*(lo-1),y,z+dz*(lo-1)))lo--;
          while(hi<9&&valid(x+dx*(hi+1),y,z+dz*(hi+1)))hi++;
          const len=hi-lo;
          if(len<2||len<=score)continue;
          const mid=(hi+lo)*.5;
          // A wall can shift two different candidate lanes onto one centre.
          const cx=x+dx*mid,cz=z+dz*mid;
          if(crowded(cx,y,cz,.86))continue;
          best=[cx,y,cz,axis,len*.08];score=len;
        }
      }
      for(const radius of [.65,1.35,2.1]){
        for(const [dx,dz] of directions){
          consider(anchor.x+dx*radius,anchor.y,anchor.z+dz*radius);
          if(score>=8)return best;
        }
      }
      // Tight shelves and narrow ledges may lack a full-height patrol lane.
      if(!best)for(const [,x,y,z] of r.spots){
        for(const [dx,dz] of directions){
          consider(x+dx,y,z+dz);
          if(best)return best;
        }
      }
      // If all nearby ledges are occupied, use an open floor position from
      // the same ordered list used for the team's pickups.
      if(!best)for(const [x,y,z] of free){
        consider(x,y,z);
        if(best)break;
      }
      return best;
    }
    function setup(r,free=[]){
      const guardian=runGuardians[r.number];
      const spec=r.boosted?guardian:{...guardian,max:guardian.legacyMax};
      r.ghostClock=clock(r);
      r.ghostFreeze=0;
      r.scoutCount=0;
      // All runners share the same fixed start, independent of seat or time.
      const [sx,sy,sz]=r.checkpoint;
      r.inSpawn=(x,y,z,radius=1.8)=>Math.abs(y-sy)<1&&
        (x-sx)*(x-sx)+(z-sz)*(z-sz)<radius*radius;
      // Re-plan any hand-placed lane crossing the start, including its ends.
      const fixed=r.patrols;
      r.patrols=[];
      const count=runPatrolCount(r.number);
      for(let i=0;i<count;i++){
        if(r.number===1&&fixed[i]){
          const [a,h,b,axis,span]=fixed[i];
          const x=axis==="x"?clamp(sx,a-span,a+span):a;
          const z=axis==="z"?clamp(sz,b-span,b+span):b;
          if(!r.inSpawn(x,h,z,1.82)){r.patrols.push(fixed[i]);continue}
        }
        const [,x,y,z]=r.spots[(i*7+3)%r.spots.length];
        const anchor=kindAt(r,i)==="guard"?r.chest.position:{x,y,z};
        const lane=track(r,anchor,i,free);
        if(lane)r.patrols.push(lane);
      }
      const {name,max,figure}=spec;
      // Load the same stage rig used in the flag encounter. Its materials
      // and pose belong to the fight, leaving the display in the level intact.
      const obj=add(figure?HomeRunArt.monarch(figure,r.world.home):HomeRunArt.guardian(r.number),0,0,0);
      obj.visible=false;
      const b=r.boss={name,hp:max,max,spec,obj,active:false,flash:0,next:0,blocked:0,turn:0};
      if(figure){
        obj.scale.setScalar(.90);
        b.glow=obj.children.map(m=>m.material.emissive).filter(Boolean);
        b.hasStep=obj.children.some(m=>m.userData.bossJoint?.step);
        b.attack=0;b.impact=0;b.struck=-Infinity;
      }
      b.marker=add(new THREE.Mesh(new THREE.RingGeometry(.45,.51,32),
        new THREE.MeshBasicMaterial({color:spec.color,toneMapped:false,side:THREE.DoubleSide})),0,0,0);
      b.marker.rotation.x=-Math.PI/2;b.marker.visible=false;
    }
    function tint(r,f,kind){
      const cache=r.patrolArt??=new Map();
      function asset(key,make){
        if(!cache.has(key))cache.set(key,make());
        return cache.get(key);
      }
      const robe=f.obj.children[0];
      robe.material=asset("roam-"+kind,()=>{
        const m=robe.material.clone();
        m.color.setHex(colors[kind]);m.emissive.setHex(colors[kind]).multiplyScalar(.26);
        return m;
      });
      if(kind==="phase"){
        f.obj.children.forEach((part,i)=>{
          const m=part.material=asset("phase-"+f.index+"-"+i,()=>part.material.clone());
          m.transparent=true;m.depthWrite=false;
        });
      }
      if(kind!=="guard")return;
      const amber=asset("crown",()=>new THREE.MeshStandardMaterial({color:0xffcf39,emissive:0x9c4100}));
      const band=new THREE.Mesh(asset("band",()=>new THREE.CylinderGeometry(.32,.24,.15,10)),amber);
      band.position.y=1.44;f.obj.add(band);
      for(let i=0;i<5;i++){
        const spike=new THREE.Mesh(asset("spike",()=>new THREE.ConeGeometry(.109,.235,5)),amber);
        spike.position.set(.214*Math.sin(i*1.257),1.61,.214*Math.cos(i*1.257));f.obj.add(spike);
      }
    }
    function dress(r,f,index){
      f.kind=kindAt(r,index);
      f.index=index;f.anchor=f.obj.position.clone();
      // Only ordinary white ghosts gain a dash. Leave alternate Home lanes
      // (especially the entrance) gentle, and preserve every specialist.
      if(r.enhanced&&f.kind==="walk"&&(r.number>1||index%2===0&&f.range>=.5))dressScout(r,f);
      if(f.kind!=="walk")tint(r,f,f.kind);
      if(f.kind==="fire"&&!r.enemyShot){
        const s=r.enemyShot=makeEnemyShot();
        s.ball.material.color.setHex(0x239fff);
        s.ball.children[0].material.color.setHex(0x9dfbff);
      }
    }
    function nearest(r,pos,players,limit=Infinity){
      let best=null;
      for(const p of players){
        if(sheltered(r,p))continue;
        const d=pos.distanceToSquared(p);
        if(d<limit*limit){best=p;limit=Math.sqrt(d)}
      }
      return best;
    }
    function follow(r,obj,goal,travel,big){
      const p=obj.position,dx=goal.x-p.x,dz=goal.z-p.z,d=Math.hypot(dx,dz);
      if(d<.01)return true;
      const k=Math.min(1,travel/d),x=p.x+dx*k,z=p.z+dz*k;
      const y=supportHeight(x,z,p.y+.224,true);
      if(Math.abs(p.y-y)>.235||r.inSpawn(x,y,z)||!open(x,y,z,big ? .39 : .19,big ? 1.5 : .67))return false;
      obj.rotation.y=Math.atan2(dx,dz);
      p.set(x,y,z);
      return true;
    }
    // A visible head is not necessarily a clear shot. The orb leaves the
    // lower part of the rig, and a ground wave cannot reach another floor.
    const orbHeight=.48;
    function attackLane(b,p,target){
      const dy=Math.abs(target.y-p.y),kind=b.spec.kind;
      if(dy>1.25||!exposed(p,target,true))return false;
      if(kind==="orbit"||kind==="fan")return exposed(p,target,true,orbHeight);
      return kind==="strike"||dy<.24;
    }
    // Find a short way round furniture. Search only when a direct step fails,
    // and stop at the first firing lane, rather than planning to the player's
    // feet. A cardinal step is shorter than the boss's diameter. Actual travel
    // still goes through follow() every frame, including after network fixes.
    function flank(r,b,target){
      const p=b.obj.position;
      const search=b.search??={queue:[{x:p.x,y:p.y,z:p.z,i:0,j:0}],head:0,seen:new Set([0])};
      const {queue,seen}=search,origin=queue[0];
      // Spread the bounded search over several phone frames. A host
      // correction can change the starting cell while a search is pending.
      if(flat(p,origin)>.01||Math.abs(p.y-origin.y)>.01){b.search=null;return null}
      const limit=Math.min(search.head+8,96);
      while(search.head<queue.length&&search.head<limit){
        const from=queue[search.head++];
        for(let k=1;k<=4;k++){
          const [dx,dz]=directions[k],i=from.i+dx,j=from.j+dz,key=i*256+j;
          if(seen.has(key))continue;
          seen.add(key);
          const x=p.x+i*.46,z=p.z+j*.46,y=supportHeight(x,z,from.y+.224,true);
          if(Math.abs(from.y-y)>.235||r.inSpawn(x,y,z)||!open(x,y,z,.39,1.5))continue;
          const next={x,y,z,i,j,from};
          if(flat(next,target)<6.2&&attackLane(b,next,target)){
            const path=[];
            for(let step=next;step.from;step=step.from)path.push(step);
            b.search=null;
            return path;
          }
          queue.push(next);
        }
      }
      if(search.head>=queue.length||search.head>=96)b.search=null;
      return null;
    }
    function pursue(r,b,target,t,travel,lane){
      const p=b.obj.position;
      if(b.path){
        const step=b.path.at(-1);
        if(flat(p,step)>.5||Math.abs(step.y-p.y)>.235)b.path=null;
        else if(flat(p,step)<.01){
          b.path.pop();
          if(!b.path.length)b.path=null;
        }
      }
      if(!b.path){
        if(flat(p,target)>.02&&follow(r,b.obj,target,travel,true)){b.search=null;return true}
        if(lane&&flat(p,target)<3.3)return true;
        if(!b.search){
          if(t<(b.replanAt||0)||Math.abs(p.y-target.y)>1.25)return false;
          b.replanAt=t+.6;
        }
        b.path=flank(r,b,target);
      }
      if(!b.path)return false;
      if(follow(r,b.obj,b.path.at(-1),travel,true))return true;
      b.path=null;
      return false;
    }
    // Attach warnings to the ghost so shooting or stomping hides both.
    function dressScout(r,f){
      const cache=r.patrolArt??=new Map();
      if(!cache.has("alert")){
        const map=canvasTex(96,96,c=>{
          c.fillStyle="#75223b";c.beginPath();c.arc(48,48,46,0,2*Math.PI);c.fill();
          c.fillStyle="#ffb634";c.beginPath();c.arc(48,48,40,0,2*Math.PI);c.fill();
          c.fillStyle="#571835";c.beginPath();c.roundRect(41,19,14,38,7);c.fill();
          c.beginPath();c.arc(48,69,8,0,2*Math.PI);c.fill();
        });
        cache.set("alertMap",map);
        cache.set("alert",new THREE.SpriteMaterial({map,toneMapped:false,depthWrite:false}));
        const path=new THREE.Shape();
        path.moveTo(-.13,.03);path.lineTo(.13,.03);path.lineTo(.13,.62);
        path.lineTo(.25,.62);path.lineTo(0,1);path.lineTo(-.25,.62);path.lineTo(-.13,.62);
        cache.set("charge",new THREE.ShapeGeometry(path).rotateX(Math.PI/2));
        cache.set("chargeInk",new THREE.MeshBasicMaterial({color:0xff6625,side:THREE.DoubleSide,
          transparent:true,opacity:.8,toneMapped:false,depthWrite:false}));
      }
      const warning=new THREE.Group(),alert=new THREE.Sprite(cache.get("alert"));
      const arrow=new THREE.Mesh(cache.get("charge"),cache.get("chargeInk"));
      warning.visible=false;warning.add(alert,arrow);f.obj.add(warning);
      f.scout={warning,alert,arrow,scale:f.obj.scale.x,ready:2.5,at:-Infinity,offset:0,slot:r.scoutCount++};
    }
    // Stop, signal a fixed direction, dash on the existing collision-checked
    // rail, then rest. Even the final stage gives .76 s to dodge and keeps
    // the fastest dash (1.39 m / .52 s) below the player's sprint speed.
    function scoutPatrol(r,f,t){
      const {scout:s,axis,range,obj}=f,p=obj.position,mid=f[axis];
      const difficulty=(r.number-1)/19,travelLimit=1.16+.23*difficulty;
      const wind=.92-.16*difficulty,run=.56-.04*difficulty,rest=.72-.12*difficulty,end=wind+run+rest;
      let age=t-s.at,dir;
      s.skipHit=false;
      if(r.team){
        // Every client follows the same schedule. Slots stay reserved after a
        // kill so no surviving scout ever teleports or skips its warning.
        const period=Math.max(8.4-1.2*difficulty,(end+.33)*r.scoutCount);
        const local=t-2.5-period*s.slot/r.scoutCount,turn=Math.floor(local/period);
        age=local-turn*period;
        dir=turn%2===0?1:-1;
        const span=Math.min(range*.85,travelLimit*.5);
        s.from=mid-dir*span;s.distance=dir*span*2;
        if(age>=end){
          const u=(age-end)/(period-end);
          p[axis]=mid+dir*(span-(span+range)*Math.sin(Math.PI*u)**2);
          if(u<.5)dir=-dir;
        }else if(age<wind){
          if(s.noticed!==turn){
            s.noticed=turn;
            s.safe=age>wind-.35||flat(p,playerPos)<.62;
          }
        }else if(age<wind+run){
          // A phone resuming mid-dash must still see the same position, but
          // an unseen rush cannot cost this player a life. Stomps still work.
          s.skipHit=s.noticed!==turn||s.safe;
        }
      }else if(age>=end){
        const pace=1.05+.43*difficulty;
        const phase=t*pace/range+f.z+f.index+s.offset;
        p[axis]=mid+range*Math.sin(phase);
        dir=Math.cos(phase)<0?-1:1;
        // A solo scout notices motion on its own lane, never through a
        // table, upstairs, at point-blank range or during another charge.
        const delta=playerPos[axis]-p[axis],across=axis==="x"?"z":"x";
        if(t>=s.ready&&t>=(r.nextScout??0)&&!r.waiting&&!r.boss.active&&!sheltered(r,playerPos)&&
            Math.abs(delta)>.62&&Math.abs(delta)<1.85+.26*difficulty&&Math.abs(playerPos.y-f.y)<.42&&
            Math.abs(playerPos[across]-p[across])<.55&&exposed(p,playerPos)){
          dir=Math.sign(delta);
          const travel=Math.min(travelLimit,Math.abs(delta)+.08,range+dir*(mid-p[axis]));
          if(travel>=Math.min(.54,range*1.5)){
            s.at=t;s.from=p[axis];s.distance=dir*travel;age=0;
            s.ready=t+6.6-1.4*difficulty;r.nextScout=t+3.2-.68*difficulty;
            // Resume at the stop point, heading back along the same lane.
            const a=Math.asin(clamp((s.from+s.distance-mid)/range,-1,1));
            s.offset=(dir>0?Math.PI-a:a)-(t+end)*pace/range-f.z-f.index;
          }
        }
      }
      s.warning.visible=age<wind;
      if(age<end){
        dir=Math.sign(s.distance);
        p[axis]=s.from+s.distance*clamp((age-wind)/run,0,1);
      }
      p.y=f.y+(r.reduced?0:.017*Math.sin(t*3+f.index));
      obj.rotation.y=axis==="x"?dir*Math.PI/2:dir===1?0:Math.PI;
      const tense=!r.reduced&&age<wind?Math.sin(Math.PI*age/wind):0;
      obj.scale.set(s.scale*(1+.12*tense),s.scale*(1-.16*tense),s.scale);
      if(s.warning.visible){
        s.alert.position.y=1.92;s.alert.scale.setScalar(.78+.14*tense);
        s.arrow.scale.set(1/s.scale,1,Math.abs(s.distance)/s.scale);
        s.arrow.position.y=(f.y+.046-p.y)/obj.scale.y;
      }
    }
    function patrol(r,f,t,dt,players){
      const obj=f.obj,p=obj.position,guard=f.kind==="guard";
      const radius=guard?Math.min(.62,f.range):f.range;
      const phase=t*(guard?1.05:1.48)/Math.max(radius,.44)+f.z+f.index;
      const lane=f.anchor;
      lane[f.axis]=f[f.axis]+radius*Math.sin(phase);
      if(f.kind==="chase"){
        // Pursue in short bursts and then return to the lane. Contacts use
        // the actual position, not the patrol centre or the visual target.
        const target=(t+f.index)%6<3.8&&nearest(r,lane,players,3.5);
        const chase=target&&Math.abs(target.y-p.y)<.85&&exposed(p,target);
        if(!follow(r,obj,chase?target:lane,dt*(chase?1.72:1.6),false)&&chase)
          follow(r,obj,lane,dt*1.6,false);
        return;
      }
      p.copy(lane);
      p.y+=.02*Math.sin(t*3+f.index);
      obj.rotation.y=(f.axis==="x"?Math.PI/2:0)+(Math.cos(phase)<0?Math.PI:0);
      if(f.kind==="hop"){
        const u=Math.min(1,((t+f.index*.36)%1.66)/.83);
        p.y+=2.7*u*(1-u);
      }else if(f.kind==="phase"){
        const k=(t+f.index)%5;
        f.faded=k>3.05&&k<4.5;
        const alpha=.08+.92*clamp(Math.abs(k-3.78)*2.5-1.3,0,1);
        for(const part of obj.children)part.material.opacity=alpha;
      }
    }
    // The blue ghost shows its target before firing. No homing after launch.
    function water(r,players,t,dt){
      const s=r.enemyShot;
      if(!s)return;
      const {target,dir,ball,mark}=s,pos=ball.position;
      if(!s.owner){
        if(t<s.ready)return;
        s.ready=t+.3;
        for(const f of r.foes){
          if(f.kind!=="fire"||!f.obj.visible)continue;
          pos.copy(f.obj.position);pos.y+=.35;
          const victim=nearest(r,pos,players,4.5);
          if(!victim)continue;
          target.copy(victim);target.y+=BODY_CENTER;
          const d=dir.subVectors(target,pos).length();
          if(d<1||Math.abs(dir.y)>1.2||coverLimit(pos,dir.normalize(),d)<d)continue;
          s.owner=f;s.launch=t+.89;
          mark.position.copy(victim);mark.position.y+=.035;
          mark.visible=ball.visible=true;
          tone(490,860,.14,"sine",.1);break;
        }
        if(!s.owner)return;
      }
      if(!s.owner.obj.visible){clearEnemyShot(s);return}
      if(mark.visible){
        pos.copy(s.owner.obj.position);pos.y+=.36;
        const left=Math.max(0,s.launch-t);
        mark.scale.setScalar(1+left*.75);ball.scale.setScalar(1-left*.65);
        if(left>0)return;
        mark.visible=false;
        s.remaining=dir.subVectors(target,pos).length()+.7;dir.normalize();
        s.ready=t+3.0;
        tone(680,220,.13,"triangle",.1);
      }
      const step=Math.min(dt*3.3,s.remaining),solid=coverLimit(pos,dir,Infinity),p=playerPos;
      const hit=rayBox(pos,dir,p.x-.21,p.x+.21,p.y-.05,p.y+BODY_HEIGHT+.05,p.z-.21,p.z+.21);
      if(!r.immunity&&!r.waiting&&hit<solid&&hit<=step&&!sheltered(r,p)){
        clearEnemyShot(s);lose(r,pos);return;
      }
      pos.addScaledVector(dir,Math.min(step,solid));s.remaining-=step;
      if(solid<=step||s.remaining<=0){
        clearEnemyShot(s);burst(pos.clone(),aqua,6,.4);
      }
    }
    // One reusable set of effect meshes per encounter. The shared pursuit
    // clock also stops wind-ups and projectiles while the clock pickup runs.
    function makeSkill(b){
      const {kind,power,color}=b.spec;
      const volley=kind==="orbit"||kind==="fan",rush=kind==="rush";
      const count=volley||kind==="strike"?power:1;
      const group=add(new THREE.Group(),0,0,0);
      group.visible=false;
      const geo=volley?new THREE.IcosahedronGeometry(.103,1):
        rush?new THREE.PlaneGeometry(.87,1).rotateX(-Math.PI/2):
        new THREE.RingGeometry(.84,1,44).rotateX(-Math.PI/2);
      const material=new THREE.MeshBasicMaterial({color,toneMapped:false,side:THREE.DoubleSide,
        transparent:true,depthWrite:false});
      const warning=new THREE.MeshBasicMaterial({color:0xff4626,toneMapped:false,transparent:true,opacity:.27,depthWrite:false});
      const fill=kind==="strike"?new THREE.CircleGeometry(.86,30).rotateX(-Math.PI/2):null;
      const parts=[];
      for(let i=0;i<count;i++){
        const mesh=new THREE.Mesh(geo,material);
        if(fill)mesh.add(new THREE.Mesh(fill,warning));
        group.add(mesh);
        parts.push({mesh,dir:new THREE.Vector3(),reach:0});
      }
      return {group,parts,material,volley,origin:new THREE.Vector3(),end:new THREE.Vector3()};
    }
    function stopCast(b){
      if(b.skill)b.skill.group.visible=false;
      if(b.show?.group.visible){
        b.show.group.visible=false;
        b.show.offset.position.set(0,0,0);
        b.obj.rotation.x=0;
        b.obj.scale.y=b.show.scale;
        b.tuck=0;
      }
      delete $("runBonus").dataset.cast;
    }
    // Each guardian opens with its own move, then mixes in three physical
    // attacks. Different stages lead the combination with different moves.
    const combo=["leap","roll","pulse"];
    function opener(r,b,d){
      // Close a long gap with a roll, punish crowding with a ground wave.
      // Separate similar moves such as a rush and a roll.
      const i=d>3.3?1:d<1.7?2:(r.number-1)%3;
      if((i===2&&b.spec.kind==="wave")||(i===1&&b.spec.kind==="rush"))return 0;
      return i;
    }
    const warnings={leap:"飛撲 · 離開紅圈",roll:"翻滾 · 往旁閃",pulse:"光波 · 跳過去"};
    function showLane(r,s,yaw,limit){
      const p=s.origin,dx=Math.sin(yaw),dz=Math.cos(yaw);
      const leap=s.kind==="leap";
      let distance=0;
      // A roll needs a clear strip, a leap also needs headroom on the arc.
      // Choose the route once. No tracking the player after the warning.
      const steps=Math.ceil(limit/.15);
      for(let i=1;i<=steps;i++){
        const d=limit*i/steps,x=p.x+d*dx,z=p.z+d*dz;
        if(r.inSpawn(x,p.y,z,1.83)||!open(x,p.y,z,.4,1.55)||
           Math.abs(supportHeight(x,z,p.y+.08,true)-p.y)>.055)break;
        distance=d;
      }
      if(distance<(leap?.72:.95))return false;
      if(leap){
        let height=Math.min(1.34,.74+.17*distance,ROOM.h-p.y-1.66);
        const n=Math.ceil(distance/.15);
        for(let i=1;i<n;i++){
          const u=i/n,x=p.x+dx*distance*u,z=p.z+dz*distance*u;
          const arch=4*u*(1-u);
          while(height>=.38&&!open(x,p.y,z,.4,1.64+height*arch))height-=.16;
          if(height<.38)return false;
        }
        if(height<.38)return false;
        s.height=height;
      }
      s.yaw=yaw;
      s.distance=distance;
      s.end.set(p.x+distance*dx,p.y,p.z+distance*dz);
      return true;
    }
    function startShow(r,b,target,t,kind){
      const p=b.obj.position,d=flat(p,target);
      if(!b.active||b.skill?.group.visible||b.show?.group.visible||!b.hp||
         d>6.2||Math.abs(target.y-p.y)>.68||sheltered(r,target)||!exposed(p,target,true))return false;
      if(!b.show){
        const fx=HomeRunArt.bossShow(b.spec.color);
        fx.group.visible=false;
        r.root.add(fx.group);
        // Translate the rotating mesh about its tucked centre. The root
        // position used for water shots and networking stays at the feet.
        const offset=add(new THREE.Group(),0,0,0);
        offset.add(b.obj);
        b.show={...fx,offset,scale:b.obj.scale.y,origin:new THREE.Vector3(),end:new THREE.Vector3()};
      }
      const s=b.show,rank=(r.number-1)/19,rage=b.hp<=b.max/2;
      s.kind=kind;s.hit=false;s.fired=false;s.landed=false;s.last=0;
      s.origin.copy(p);s.end.copy(p);s.height=s.distance=0;
      const yaw=Math.atan2(target.x-p.x,target.z-p.z);
      s.yaw=yaw;
      if(kind==="pulse"){
        s.radius=3.6+rank*1.8;
        if(d>s.radius+.18)return false;
        s.duration=(s.radius-.55)/(2.55+rank*.86);
      }else{
        const leap=kind==="leap";
        const limit=leap?clamp(d,1.35,3.25+rank):clamp(d+1.35,2.6,4.4+rank);
        // If a short wall blocks the charge, try the two flanks. Every
        // alternative gets its own complete floor and spawn check.
        if(!showLane(r,s,yaw,limit)&&!showLane(r,s,yaw+.86,limit)&&!showLane(r,s,yaw-.86,limit))return false;
        s.radius=leap?.81+rank*.22:.53;
        s.duration=leap?.58+.16*s.height:Math.max(.46,s.distance/(4.25+rank*1.12));
      }
      s.start=t;s.phase="warn";
      s.delay=1.06-.17*rank-(rage?.10:0);
      s.launch=t+s.delay;s.recovery=rage?.36:.52;
      s.group.position.copy(p);s.group.position.y+=.045;
      s.group.rotation.y=b.obj.rotation.y=s.yaw;
      s.group.visible=true;
      if(b.spec.figure)b.attack++;
      $("runBonus").dataset.cast=warnings[kind];
      tone(kind==="pulse"?225:160,kind==="roll"?340:520,.34,"triangle",.105);
      return true;
    }
    function showTick(r,b,t){
      const s=b.show,p=b.obj.position,elapsed=t-s.launch;
      const warn=elapsed<0,u=clamp(elapsed/s.duration,0,1);
      const recover=clamp((elapsed-s.duration)/s.recovery,0,1);
      s.phase=warn?"warn":u<1?"active":"recover";
      const phaseTime=warn?clamp((t-s.start)/s.delay,0,1):u<1?u:recover;
      if(!warn&&!s.fired){
        s.fired=true;
        delete $("runBonus").dataset.cast;
        if(s.kind==="pulse")combatSound("shield",p,.4,.74);
        tone(s.kind==="leap"?180:490,s.kind==="leap"?570:95,.31,"triangle",.13);
      }
      s.update(s.kind,s.phase,phaseTime,s.distance,s.radius,r.reduced);
      const vulnerable=!warn&&!s.hit&&!r.immunity&&!r.waiting&&!r.loss&&r.heroIndex!==3&&!sheltered(r,playerPos);
      const wind=warn?phaseTime:1-recover;
      let hit=false;
      if(s.kind==="leap"){
        p.lerpVectors(s.origin,s.end,u);
        p.y+=4*s.height*u*(1-u);
        const crouch=warn?phaseTime**2:u<1?0:1-recover;
        b.obj.scale.y=s.scale*(1-.22*crouch);
        if(u===1&&!s.landed){
          s.landed=true;
          if(!r.reduced)burst(p.clone(),[b.spec.color,0xffdd80],14,1.2);
          combatSound("pop",p,.47,.61);
          hit=vulnerable&&flat(p,playerPos)<s.radius&&Math.abs(p.y-playerPos.y)<.32;
        }
      }else if(s.kind==="roll"){
        p.lerpVectors(s.origin,s.end,u);
        const turn=u*Math.PI*2*(r.reduced?1:Math.max(1,Math.round(s.distance/2.7)));
        b.tuck=wind;
        b.obj.scale.y=s.scale*(1-.36*wind);
        b.obj.rotation.set(turn,s.yaw,0,"YXZ");
        const c=.53,shift=-c*Math.sin(turn);
        s.offset.position.set(shift*Math.sin(s.yaw),c*(1-Math.cos(turn)),shift*Math.cos(s.yaw));
        if(vulnerable&&s.last<1&&Math.abs(p.y-playerPos.y)<.46){
          // Swept contact keeps low frame rates from skipping a runner.
          const x=playerPos.x-s.origin.x,z=playerPos.z-s.origin.z;
          const dx=Math.sin(s.yaw),dz=Math.cos(s.yaw);
          const k=clamp(dx*x+dz*z,s.distance*s.last,s.distance*u);
          hit=Math.hypot(x-dx*k,z-dz*k)<s.radius;
        }
      }else if(vulnerable&&s.last<1&&Math.abs(playerPos.y-p.y)<.28){
        const d=flat(playerPos,s.origin);
        hit=d<=.55+(s.radius-.55)*u+.12&&d>=.55+(s.radius-.55)*s.last-.18;
      }
      s.last=u;
      if(hit&&exposed(p,playerPos,true)){s.hit=true;lose(r,p)}
      if(recover>=1){
        // A player who cleared the impact may land on the boss. Do not
        // turn that same overlap into a second, unannounced contact hit.
        b.disengage=flat(p,playerPos)<.55;
        stopCast(b);
        b.castAt=t+(b.turn===0?1.24:.59)-.013*r.number;
      }
    }
    function windUp(r,b,target,t){
      const {kind,power,move}=b.spec,p=b.obj.position;
      const d=flat(p,target);
      if(d<.6||d>(kind==="wave"||kind==="rush"?power:6.2)||
        Math.abs(p.y-target.y)>(kind==="wave"||kind==="rush"?.36:1.25)||!exposed(p,target,true))return;
      const s=b.skill??=makeSkill(b);
      s.origin.copy(p);
      s.start=t;
      s.delay=r.number<6?1.16:.96;
      s.launch=t+s.delay;
      s.speed=2.45+.05*r.number;
      s.hit=s.fired=false;
      s.yaw=Math.atan2(target.x-p.x,target.z-p.z);
      const dx=Math.sin(s.yaw),dz=Math.cos(s.yaw);
      b.obj.rotation.y=s.yaw;
      const count=s.parts.length;
      if(kind==="rush"){
        let length=0;
        // Only draw a charge over a continuous, unobstructed strip of floor.
        for(let step=.1;step<=power+.001;step+=.1){
          const x=p.x+dx*step,z=p.z+dz*step;
          if(r.inSpawn(x,p.y,z,1.82)||!open(x,p.y,z,.39,1.5)||Math.abs(supportHeight(x,z,p.y+.08,true)-p.y)>.09)break;
          length=step;
        }
        if(length<.65)return;
        s.end.set(p.x+dx*length,p.y,p.z+dz*length);
        const strip=s.parts[0].mesh;
        strip.position.lerpVectors(p,s.end,.5);strip.position.y+=.044;
        strip.rotation.y=s.yaw;strip.scale.z=length;
        s.duration=length/5.4;
      }else if(kind==="wave"){
        const ring=s.parts[0].mesh;
        ring.position.copy(p);ring.position.y+=.08;
        s.duration=power/s.speed;
      }else if(kind==="strike"){
        let valid=0;
        for(const [i,{mesh}] of s.parts.entries()){
          const side=(i-(count-1)/2)*1.07;
          const x=target.x+dz*side,z=target.z-dx*side;
          const y=supportHeight(x,z,target.y+.08,true);
          mesh.position.set(x,y+.043,z);
          mesh.visible=Math.abs(target.y-y)<1.25&&open(x,y,z,.12,.36)&&exposed(p,mesh.position,true);
          if(mesh.visible)valid++;
          mesh.scale.setScalar(count===1?1.22:.73);
        }
        if(!valid)return;
        s.duration=.32;
      }else{
        s.origin.y+=orbHeight;
        for(const [i,part] of s.parts.entries()){
          const angle=s.yaw+(kind==="orbit"?2*Math.PI*i/count:(i-(count-1)/2)*.315);
          part.dir.set(Math.sin(angle),(target.y+BODY_CENTER-s.origin.y)/d,Math.cos(angle)).normalize();
          part.reach=coverLimit(s.origin,part.dir,6.5);
          part.mesh.visible=true;
        }
        s.duration=6.5/s.speed;
      }
      s.group.visible=true;
      if(b.spec.figure)b.attack++;
      $("runBonus").dataset.cast=move+" · "+dodgeHints[kind];
      tone(240,570,.28,"triangle",.12);
    }
    function cast(r,b,t,dt){
      const s=b.skill,{kind,power,color}=b.spec,p=b.obj.position;
      const elapsed=t-s.launch,charging=elapsed<0;
      const wind=clamp((t-s.start)/s.delay,0,1);
      if(!charging&&!s.fired){
        s.fired=true;
        delete $("runBonus").dataset.cast;
        tone(370,85,.19,"triangle",.17);
        if(kind==="strike")for(const {mesh} of s.parts){
          if(mesh.visible)burst(mesh.position.clone(),[color,0xffffff],8,.9);
        }
      }
      const amount=clamp(elapsed/s.duration,0,1);
      s.material.color.setHex(charging&&!s.volley?0xff4d41:color);
      s.material.opacity=kind==="rush"?.49:charging?.68+.29*wind:1;
      const canHit=!charging&&!s.hit&&!r.waiting&&!r.immunity&&!r.loss&&r.heroIndex!==3&&!sheltered(r,playerPos);
      let touched=false;
      if(kind==="wave"){
        const radius=charging?.65+.35*wind:.65+(power-.65)*amount;
        s.parts[0].mesh.scale.setScalar(radius);
        const gap=flat(p,playerPos);
        touched=canHit&&Math.abs(playerPos.y-p.y)<.25&&gap<radius+.11&&gap>radius*.84-.11&&exposed(p,playerPos,true);
      }else if(kind==="rush"){
        if(!charging)follow(r,b.obj,s.end,dt*5.4,true);
      }else if(kind==="strike"){
        for(const {mesh} of s.parts){
          if(!mesh.visible)continue;
          const h=mesh.position;
          if(canHit&&flat(h,playerPos)<mesh.scale.x&&Math.abs(h.y-playerPos.y)<.34&&
            exposed(p,playerPos,true))touched=true;
        }
      }else{
        for(const {mesh,dir,reach} of s.parts){
          const distance=charging?wind*.56:.56+elapsed*s.speed;
          mesh.visible=distance<reach;
          if(!mesh.visible)continue;
          mesh.scale.setScalar(charging?.45+.55*wind:1);
          mesh.position.copy(s.origin).addScaledVector(dir,distance);
          if(canHit&&flat(mesh.position,playerPos)<.255&&mesh.position.y>playerPos.y-.06&&
            mesh.position.y<playerPos.y+BODY_HEIGHT+.06)touched=true;
        }
      }
      if(touched){s.hit=true;lose(r,p)}
      if(amount===1){
        stopCast(b);
        s.fired=false;
        b.castAt=t+1.32-.024*r.number;
      }
    }
    function damage(r,hp,gate){
      const b=r.boss;
      if(!b||!Number.isInteger(hp)||hp<0||hp>=b.hp)return;
      if(r.bossGate&&(!bossReady(r)||!r.team&&!b.active))return;
      b.hp=hp;b.flash=r.time+.11;
      if(!hp){
        b.active=b.obj.visible=b.marker.visible=false;
        stopCast(b);
        if(r.bossGate){
          openBossGate(r,r.team&&validGate(gate)?gate:r.bossGateAt());
          guideToExit(r);
        }
        if((r.branch||r.assistOwner&&r.resume?.name===runSoloData.name)&&read(r.number).bossDefeated!==true)
          save({bossDefeated:true},r.number);
        grantPower(r,"life");
        voice.say("defeat");
        burst(b.obj.position.clone(),gold,32,1.65);pulse(r,b.obj.position,0xffd43e);
        if(!window.DetailAudio?.cue?.("chest",1))sfxFound();
        tip("擊敗"+b.name+"！獎勵一條命"+(r.bossGate?"\n密道已開啟，站進光圈過關":""),2.8);
        if(r.bossGate)rememberTrail(r,true);
        showAmmo(r);
      }
      bonusLabel();
    }
    function appear(r,b,target,t,players){
      const p=b.obj.position,previous=b.active?p.clone():null;
      const clear=(x,y,z)=>!players.some(q=>Math.abs(q.y-y)<1.6&&Math.hypot(q.x-x,q.z-z)<1.59);
      let best=Infinity;
      // In solo, favour the visible centre over spawning just off the phone
      // screen behind a table. Co-op must not depend on any player's camera.
      const screen=r.team?null:new THREE.Vector3();
      if(screen)camera.updateMatrixWorld(true);
      const front=screen?[-1,1,-2,2,-3,3,-5,5,-6,6]:[];
      for(const distance of [3.1,2.2,4.4,1.6,5.4]){
        for(let i=0;i<16+front.length;i++){
          const offset=i<16?i*Math.PI/8:front[i-16]*Math.PI/32;
          const a=(r.team?0:-Math.PI/2-camYaw)+offset,x=target.x+distance*Math.cos(a),z=target.z+distance*Math.sin(a);
          const y=supportHeight(x,z,target.y+.22,true);
          if(r.inSpawn(x,y,z)||!clear(x,y,z)||!open(x,y,z,.39,1.5))continue;
          let score=Math.abs(target.y-y)+Math.abs(3.1-distance);
          if(screen){
            screen.set(x,y+.77,z).project(camera);
            const edge=Math.max(0,Math.abs(screen.x)-.56,Math.abs(screen.y)-.48);
            score+=Math.abs(screen.z)>1?4:Math.min(4,Math.abs(screen.x)+edge*4);
          }
          if(score>=best)continue;
          const lane=attackLane(b,{x,y,z},target);
          if(previous&&(!lane||Math.hypot(previous.x-x,previous.y-y,previous.z-z)<.9))continue;
          const cost=score+(lane?0:9);
          if(cost<best){p.set(x,y,z);best=cost}
        }
        if(best<.2)break;
      }
      // A final relic may sit in a narrow alcove with no room for a boss
      // nearby. Use the nearest roomy patrol lane, still outside spawn.
      if(!b.active&&r.bossGate&&!Number.isFinite(best))for(const [x,y,z] of r.patrols){
        const d=Math.hypot(x-target.x,z-target.z);
        if(d<1.6||d>=best||r.inSpawn(x,y,z)||!clear(x,y,z)||!open(x,y,z,.39,1.5))continue;
        p.set(x,y,z);best=d;
      }
      if(!Number.isFinite(best))return false;
      b.active=b.obj.visible=b.marker.visible=true;
      b.obj.rotation.y=Math.atan2(target.x-p.x,target.z-p.z);
      b.castAt=t+1.68;
      b.safeUntil=t+1.35;b.blocked=0;b.path=b.search=null;b.replanAt=0;
      b.marker.position.copy(p);b.marker.position.y+=.034;
      burst(p.clone(),gold,16,1.2);
      if(!b.awake){
        b.awake=true;
        if(r.bossGate&&r.seekingKeys)r.nextRoute=0;
        voice.say("boss");
        armExplorer(r);showAmmo(r);bonusLabel();
        tip("",0);
        $("runBonus").dataset.cast="魔王登場 · 擊敗 +1 命";
        tone(165,74,.38,"triangle",.22);
      }
      return true;
    }
    function king(r,players,t,dt){
      const b=r.boss;
      if(!b?.hp||!bossReady(r)||!players.length)return;
      const p=b.obj.position;
      if(!b.active){
        if(t<b.next)return;
        b.next=t+.55;
        if(!appear(r,b,players[0],t,players))return;
      }
      // Finish an existing cast even when everyone has just respawned.
      const target=nearest(r,p,players);
      const busy=b.skill?.group.visible||b.show?.group.visible;
      const lane=target&&!busy&&t>=b.safeUntil&&attackLane(b,p,target);
      if(!target||busy||lane)b.path=b.search=null;
      if(lane&&t>=b.castAt){
        delete $("runBonus").dataset.cast;
        b.castAt=t+.32;
        if(!b.turn)windUp(r,b,target,t);
        if(b.skill?.group.visible)b.turn=1;
        else{
          const step=b.turn||1;
          if(step===1)b.opener=opener(r,b,flat(p,target));
          const kind=combo[(b.opener+step-1)%3];
          if(Math.abs(p.y-target.y)<.28&&
             (startShow(r,b,target,t,kind)||kind!=="pulse"&&startShow(r,b,target,t,"pulse"))){
            b.turn=(step+1)%4;
          }else if(b.turn){
            // Use the ranged move on high shelves rather than running
            // indefinitely into the edge of a different floor.
            windUp(r,b,target,t);
            if(b.skill?.group.visible)b.turn=(step+1)%4;
          }
        }
      }
      const show=b.show?.group.visible,s=show?b.show:b.skill,casting=s?.group.visible;
      if(show)showTick(r,b,t);
      else if(casting)cast(r,b,t,dt);
      const wind=casting&&t<s.launch?(t-s.start)/s.delay:0;
      const strike=casting&&t>=s.launch?clamp(1-(t-s.launch)*3,0,1):0;
      if(b.spec.figure){
        // Pose is clocked in encounter time so that freezing a wind-up also
        // freezes the figurine's arms. Recoil uses the local hit timer.
        b.impact=casting&&t<s.launch?r.time+s.launch-t:0;
        if(casting){
          b.windup=s.delay;
          if(t>=s.launch)b.struck=r.time+s.launch-t;
        }
        bossPose(b,t,r.time,b.hp<=b.max/2);
        const tint=r.time<b.flash?0x94351c:0;
        if(tint!==b.tint){
          b.tint=tint;
          for(const glow of b.glow)glow.setHex(tint);
        }
      }else b.obj.userData.pose(t,wind,strike,clamp((b.flash-r.time)*9,0,1),r.reduced);
      b.marker.scale.setScalar(t<b.safeUntil?1.6:1+.08*Math.sin(6*t));
      if(show){
        b.marker.position.copy(p);
        b.marker.position.y=s.origin.y+.034;
        b.blocked=0;
        return;
      }
      if(t<b.safeUntil||r.loss)return;
      const speed=1.1+r.number*.025+(1-b.hp/b.max)*.23;
      // Leave space for a dodge, but don't idle on the far side of a wall.
      const closing=target&&(flat(p,target)>1.52||!lane);
      const moved=casting||!closing||pursue(r,b,target,t,dt*speed,lane);
      if(!casting&&target&&!closing){
        // Back out of a close landing before lining up the next attack.
        // Try the reverse of the checked lane when the centres coincide.
        if(b.show&&flat(p,target)<1.1){
          const retreat=b.show.end;
          if(flat(p,target)<.02)retreat.set(p.x-Math.sin(b.show.yaw),p.y,p.z-Math.cos(b.show.yaw));
          else retreat.set(2*p.x-target.x,p.y,2*p.z-target.z);
          follow(r,b.obj,retreat,dt*speed,true);
        }
        b.obj.rotation.y=Math.atan2(target.x-p.x,target.z-p.z);
      }
      b.marker.position.copy(p);b.marker.position.y+=.034;
      // A few steps back and forth against the same corner are not progress.
      // Allow more time for a real detour, but cap the entire pursuit too.
      b.blocked=!target||casting||lane&&flat(p,target)<3.3?0:b.blocked+dt;
      // Don't phase through furniture. If the team leaves a floor or closes
      // off a lane, announce a new arrival with the same safe warning ring.
      if(b.blocked>(moved||b.search?3.4:1.25)){
        b.blocked=0;
        if(appear(r,b,target,t,players))return;
      }
      if(flat(p,playerPos)>.54)b.disengage=false;
      if(!b.disengage&&(!casting||b.spec.kind==="rush"&&t>=s.launch)&&!r.immunity&&!r.waiting&&
          flat(p,playerPos)<.47&&playerPos.y+BODY_HEIGHT>p.y+.08&&playerPos.y<p.y+1.28&&exposed(p,playerPos,true))
        lose(r,p);
    }
    function tick(r,dt){
      r.immunity=Math.max(0,r.immunity-dt,(r.shieldUntil??0)-r.time);
      const now=clock(r),frozen=now<r.freezeUntil;
      // A phone may skip patrol ticks while respawning. Only freeze the
      // overlap, including the partial step on which the clock expires.
      if(r.freezeUntil>r.ghostClock)
        r.ghostFreeze+=Math.max(0,Math.min(now,r.freezeUntil)-Math.max(r.ghostClock,r.freezeStart??r.ghostClock));
      r.ghostClock=now;
      const t=now-r.ghostFreeze;
      const players=r.team?.roamPlayers?.()??[playerPos];
      for(const f of r.foes){
        if(!f.obj.visible)continue;
        if(!frozen){
          if(f.scout)scoutPatrol(r,f,t);
          else patrol(r,f,t,dt,players);
        }
        const p=f.obj.position;
        if(r.waiting||f.faded||playerPos.y+BODY_HEIGHT<p.y+.04||playerPos.y>p.y+.59)continue;
        // Give descending feet a little more reach without increasing the
        // distance at which walking into a ghost costs a life.
        const stomp=!G.climb&&G.vy<=0&&r.prevY>=p.y+.43;
        if(flat(playerPos,p)>(stomp?stompReach:ghostContact)||!exposed(p,playerPos))continue;
        if(stomp){
          f.obj.visible=false;r.stomps++;r.team?.kill(f.index);
          voice.say("stomp");
          G.vy=3.18;G.airJump=true;G.grounded=false;
          pulse(r,p,0x66faff);burst(p.clone(),aqua,16,1);
          if(!window.DetailAudio?.cue?.("stomp",1))sfxPop();
          tip("踩到小鬼！",1.1);
        }else if(!frozen&&!f.scout?.skipHit&&!r.immunity&&r.heroIndex!==3){
          lose(r,p);return;
        }
      }
      if(frozen){
        if(r.boss?.hp&&!r.boss.active&&players.length)king(r,players,t,0);
        return;
      }
      water(r,players,t,dt);
      if(!r.loss)king(r,players,t,dt);
    }
    return {setup,dress,tick,damage};
  })();

  // END ROAM DATA
  // Optional paired arches make shortcuts across four of the wider fields.
  // All added surfaces are local to the run and disappear on exit.
  const passages={
    3:["瀑布洞穴",0x68f8f8,[-10.75,0,3.5],[4.25,0,-6]],
    4:["古城地道",0xffcf57,[-12.75,0,7.5],[12.75,0,-8.75]],
    9:["迴廊密室",0xa799ff,[13,0,4.5],[-13,0,-4.5]],
    18:["地下捷徑",0x6affbb,[7.5,0,8],[-8,2.52,-4.75]]
  };
  function buildPassage(r){
    const spec=passages[r.number];
    if(!spec)return;
    const [name,tint,...doors]=spec;
    r.doors=doors;r.doorName=name;
    MESH_COLLIDERS=MESH_COLLIDERS.slice();
    const jungle=r.number===3;
    if(jungle){
      const tree=HomeRunArt.kit(),x=-4.25,z=6;
      tree.cylinder(0x754127,x,1,z,.27,2);
      topSurface(x,z,2,.47,.47);
      for(const [dx,dz,h,size,color] of [[.95,.55,.66,.85,0x83c137],[-.69,.62,1.27,1,0x2db767],[.32,-.65,1.82,1.16,0x0d8b61],[0,0,2.32,1.42,0x409841]]){
        tree.box(color,x+dx,h-.18,z+dz,size,.36,size,.14);
        tree.box(0x9aca43,x+dx,h-.045,z+dz,size-.10,.09,size-.10,.035);
        topSurface(x+dx,z+dz,h,size-.1,size-.1,h-.36);
      }
      tree.finish(r.root);
    }
    for(const [x,y,z] of doors){
      const kit=HomeRunArt.kit(),stone=jungle?0x425743:r.number===4?0xa2623d:0x394769;
      for(const side of [-1,1]){
        for(let i=0;i<4;i++)kit.box(i===2?tint:stone,x+side*.78,y+.19+i*.38,z,.39,.37,1.32,.04);
        topSurface(x+side*.78,z,1.52+y,.39,1.32,y);
      }
      kit.box(stone,x,y+1.62,z,2.04,.24,1.42,.065);
      kit.box(jungle?0x74ab41:tint,x,y+1.77,z,2.12,.09,1.52,.04);
      topSurface(x,z,y+1.815,2.11,1.5,y+1.5);
      kit.cylinder(0x192841,x,y+.022,z,.58,.044,28);
      kit.cylinder(tint,x,y+.048,z,.497,.012,28);
      kit.cylinder(0x17233a,x,y+.058,z,.434,.008,28);
      for(let i=0;i<3;i++)kit.box(tint,x,y+.066,z+.22-i*.22,.48-i*.11,.01,.085);
      kit.finish(r.root);
      if(jungle){
        const fall=add(new THREE.Mesh(new THREE.PlaneGeometry(1.26,1.48),
          new THREE.MeshBasicMaterial({color:0x79edff,transparent:true,opacity:.42,side:THREE.DoubleSide,depthWrite:false})),x,y+.78,z);
        fall.userData.distant=true;
      }
    }
    r.intro+="　發光石門可走捷徑";
  }
  function visitDoor(r,p){
    const index=r.doors.findIndex(([x,y,z])=>Math.hypot(p.x-x,p.z-z)<.52&&Math.abs(p.y-y)<.26);
    if(index<0){r.entered=null;r.arrived=false;return}
    if(r.arrived||!G.grounded||G.climb)return;
    if(r.entered==null){r.entered=r.time;tip(r.doorName+"　站在光圈裡就能穿越",1.2)}
    if(r.time-r.entered<.55)return;
    p.fromArray(r.doors[1-index]);
    r.arrived=true;r.entered=null;r.nextRoute=0;r.floor=r.prevY=p.y;
    r.immunity=Math.max(r.immunity,1.6);r.shield.visible=true;
    player.group.position.copy(p);specSnap=true;
    burst(p.clone(),aqua,18,1);pulse(r,p,0x7bffcd);
    tip("穿過"+r.doorName,1.2);
  }
  const powers={
    shield:["無敵盾牌",30],
    speed:["加速鞋",30],
    magnet:["磁鐵",45],
    wings:["飛行",48],
    freeze:["時間停止",15],
    life:["愛心",0],
    water:["水槍",0]
  };
  const powerSeconds=(r,kind)=>kind==="wings"&&!r.boosted?24:powers[kind][1];
  // Flood the same walkable floor the route guide uses. Choose separated
  // pickups only in the component reachable from the starting area.
  function floorChoices(r){
    const [x,,z]=r.checkpoint,nav=ghostNavigation(),origin=[x,z];
    ghostFloorPath(nav,0,origin,origin);
    const {blocked,q}=nav.grids[0],seen=new Uint8Array(blocked.length);
    const w=Math.ceil(ROOM.x*2/.2),out=[];
    // Walking navigation allows stepping over low scenery. A chest or a
    // rotating pickup needs an empty footprint, even on walkable tiles.
    // Rasterize once at load time, keeping the shared navigation grid intact.
    const occupied=new Uint8Array(blocked.length);
    for(const c of MESH_COLLIDERS){
      if(c.minY>=.56||c.maxY<=.025)continue;
      const left=Math.max(0,Math.ceil((c.minX-.32+ROOM.x)/.2));
      const right=Math.min(w-1,Math.floor((c.maxX+.32+ROOM.x)/.2));
      if(right<left)continue;
      const top=Math.max(0,Math.ceil((c.minZ-.32+ROOM.z)/.2));
      const bottom=Math.min(occupied.length/w-1,Math.floor((c.maxZ+.32+ROOM.z)/.2));
      for(let j=top;j<=bottom;j++)occupied.fill(1,j*w+left,j*w+right+1);
    }
    const reserved=[r.updraft.base,...(r.expedition?.points||[])];
    if(r.number===1)reserved.push(r.cabinet.pull,r.cabinet.portal,r.cabinet.fridgeKey);
    let end=1;
    seen[q[0]]=1;
    for(let i=0;i<end;i++){
      const k=q[i],col=k%w,row=Math.floor(k/w);
      for(const n of [k-1,k+1,k+w,k-w]){
        if(n<w||n>=blocked.length||n%w===0||n%w===w-1||blocked[n]||seen[n])continue;
        seen[n]=1;q[end++]=n;
      }
      if(occupied[k]||col%2||row%2||blocked[k-1]||blocked[k+1]||blocked[k-w]||blocked[k+w])continue;
      const a=col*.2-ROOM.x,b=row*.2-ROOM.z;
      if(r.doors?.some(([x,,z])=>Math.hypot(a-x,b-z)<1.6))continue;
      if(r.number===3&&Math.hypot(a+4.25,b-6)<1.9)continue;
      if(r.spots.some(([,u,,v])=>Math.hypot(a-u,b-v)<.84))continue;
      if(reserved.some(([u,h,v])=>h<.6&&Math.hypot(a-u,b-v)<1))continue;
      out.push([a,0,b]);
    }
    return out;
  }

  // Keep the landmark IDs and build optional trails on the guide's walkable
  // grid. Both peers get the same order without consuming gameplay RNG.
  function starRoutes(r){
    const [sx,,sz]=r.checkpoint,start=[sx,sz],nav=ghostNavigation();
    ghostFloorPath(nav,0,start,start);
    const {blocked,q,prev}=nav.grids[0],ground=blocked.slice(),clear=blocked.slice();
    const w=Math.ceil(ROOM.x*2/.2),h=blocked.length/w;
    const xAt=k=>k%w*.2-ROOM.x,zAt=k=>Math.floor(k/w)*.2-ROOM.z;
    const stops=r.expedition?.points||[r.cabinet.drawerKey,placed(sofaSeat),r.cabinet.fridgeKey,r.cabinet.portal,r.cabinet.loft];
    const relics=stops.slice(0,3);
    // Keep the space underneath and above a key clear, too. The same
    // exclusion applies to original landmarks and every density fallback.
    // Keep the same seeded star positions even when a hero's reach changes.
    const trailBaseGap=2;
    // The TV drawer and fridge have larger interaction areas than a relic.
    const margins=relics.map((_,i)=>r.boosted?trailBaseGap+(r.number===1?[1.01,.58,.78][i]:.58):1.81);
    // Assistance preserves the solo star IDs. Older, standalone team
    // courses use their own wider margin around the party's seats.
    const spawnGap=r.boosted?trailBaseGap+(r.team&&!r.assist?1.1:.18):1.12;
    // Both ends can end the run. Keep all collectible trails clear of their
    // rings and the automatic shortcuts, including the original 20 stars.
    const gates=r.clearGates?stops.slice(3,5).concat(r.doors||[]):[];
    const reserved=(x,z,y=0,landmark=false)=>relics.some(([a,,b],i)=>(x-a)**2+(z-b)**2<margins[i]**2)||
      (!landmark||r.boosted)&&(x-sx)**2+(z-sz)**2<spawnGap**2||
      gates.some(([a,h,b])=>Math.abs(h-y)<=1.2&&(x-a)**2+(z-b)**2<2.8**2);
    // Keep the runner's head, the glow and the star itself clear of scenery.
    for(const c of MESH_COLLIDERS){
      if(c.minY>=.58||c.maxY<=.045)continue;
      const a=Math.max(0,Math.ceil((c.minX-.22+ROOM.x)*5));
      const b=Math.min(w-1,Math.floor((c.maxX+.22+ROOM.x)*5));
      const z1=Math.max(0,Math.ceil((c.minZ-.22+ROOM.z)*5));
      const z2=Math.min(h-1,Math.floor((c.maxZ+.22+ROOM.z)*5));
      if(a>b)continue;
      for(let row=z1;row<=z2;row++){
        clear.fill(1,row*w+a,row*w+b+1);
        if(c.maxY>.18)ground.fill(1,row*w+a,row*w+b+1);
      }
    }
    for(let i=0;i<w*h;i++)if(i%w<2||i%w>w-2||i<2*w||i>=w*(h-1))ground[i]=1;
    let origin=-1,best=Infinity;
    for(let i=0;i<w*h;i++)if(!ground[i]){
      const d=(xAt(i)-sx)**2+(zAt(i)-sz)**2;
      if(d<best){best=d;origin=i}
    }
    // Limit optional detours to the component connected with the starting lane.
    const seen=new Uint8Array(ground.length),nodes=[];
    q[0]=origin;seen[origin]=1;
    const dirs=[1,-1,w,-w];
    for(let i=0,end=1;i<end;i++){
      const k=q[i];
      for(const dir of dirs){
        const j=k+dir;
        if(!ground[j]&&!seen[j]){seen[j]=1;q[end++]=j}
      }
      if(!clear[k]){
        const x=xAt(k),z=zAt(k);
        if(reserved(x,z))clear[k]=1;
        else nodes.push(k);
      }
    }
    // A distance field biases later paths toward parts of the map we haven't
    // visited yet. All placement work ends at map load, before the first frame.
    const field=new Float32Array(ground.length).fill(25);
    function mark(x,z){
      const left=Math.max(0,Math.ceil((x-5+ROOM.x)*5)),right=Math.min(w-1,Math.floor((x+5+ROOM.x)*5));
      const first=Math.max(0,Math.ceil((z-5+ROOM.z)*5)),last=Math.min(h-1,Math.floor((z+5+ROOM.z)*5));
      for(let j=first;j<=last;j++){
        const dz=(j*.2-ROOM.z-z)**2;
        for(let i=left;i<=right;i++){
          const k=w*j+i;
          field[k]=Math.min(field[k],(i*.2-ROOM.x-x)**2+dz);
        }
      }
    }
    const routeNav={grids:[{blocked:ground,q,prev}],decks:[]};
    const avoid=[...stops,...(r.doors||[]),...r.ammoSpots,r.updraft.base];
    if(r.chest)avoid.push(r.chest.position.toArray());
    for(const [,x,y,z] of r.spots)if(!reserved(x,z,y,true))mark(x,z);
    for(const [x,y,z] of avoid)if(y<.68)mark(x,z);
    // Move conflicting landmarks into unexplored corners. They become
    // destinations for trails, never waypoints on a shortcut to the keys.
    for(const [i,[,x,y,z]] of r.spots.entries())if(reserved(x,z,y,true)){
      let target=-1,score=0;
      for(const k of nodes)if(field[k]>score&&!clear[k]){
        if(supportHeight(xAt(k),zAt(k),.21,true)>.055){clear[k]=1;continue}
        target=k;score=field[k];
      }
      if(target<0)throw Error("Missing landmark: "+r.number);
      const a=xAt(target),b=zAt(target);
      r.spots[i]=["探索小徑",a,0,b];
      mark(a,b);
    }
    const compact=r.number===1;
    const gap=compact ? .64 : .94;
    function put(k,space){
      if(clear[k]||field[k]<space*space)return;
      const x=xAt(k),z=zAt(k);
      if(supportHeight(x,z,.21,true)>.055){clear[k]=1;return}
      r.spots.push(["星星小徑",x,0,z]);
      mark(x,z);
    }
    let from=start;
    function link(x,z,space=gap){
      if(r.spots.length>=r.goal)return;
      const path=ghostFloorPath(routeNav,0,from,[x,z]);
      for(const [u,v] of path){
        const steps=Math.max(1,Math.round(5*Math.max(Math.abs(u-from[0]),Math.abs(v-from[1]))));
        for(let i=1;i<=steps&&r.spots.length<r.goal;i++){
          const col=Math.round((from[0]+(u-from[0])*i/steps+ROOM.x)*5);
          const row=Math.round((from[1]+(v-from[1])*i/steps+ROOM.z)*5);
          const k=col+row*w;
          if(seen[k])put(k,space);
        }
        from=[u,v];
      }
    }
    // Follow floor landmarks in walking order, independently of key order.
    const detours=r.spots.slice(0,20).filter(([,x,y,z])=>y<.2);
    while(detours.length&&r.spots.length<r.goal){
      const distance=([,x,,z])=>(x-from[0])**2+(z-from[1])**2;
      detours.sort((a,b)=>distance(a)-distance(b));
      const [,x,,z]=detours.shift();
      link(x,z);
    }
    // Some solo supply layouts also exhaust the living room grid at .47.
    // Only tighten unfinished trails. Key, gate and spawn exclusions stay fixed.
    const spacing=compact&&r.boosted?[gap,.58,.47,.43,.39]:[gap,.76,.58,.47];
    for(const space of spacing){
      if(space>gap)continue;
      for(let i=0;i<22&&r.spots.length<r.goal;i++){
        let target=-1,score=space*space;
        for(const k of nodes)if(!clear[k]&&field[k]>score){
          score=field[k];target=k;
        }
        if(target<0)break;
        const old=r.spots.length;
        link(xAt(target),zAt(target),space);
        if(old===r.spots.length)clear[target]=1;
      }
    }
    if(r.spots.length!==r.goal)throw Error("Missing star route: "+r.number+" / "+r.spots.length);
  }
  function prepareSearch(r){
    const n=r.number;
    const map=n===1?{start:r.checkpoint,yaw:.82,spots:r.spots.concat([
      ["長沙發旁",onItem("longseat",-.96,0,-.12)],["餐椅旁",-1.54,0,2.28],["廚房走道",1.28,0,5.19]
    ])}:roamMaps[n];
    r.seed=r.team?.seed??(Math.random()*4294967296>>>0);
    if(r.resume?.saved)r.seed=r.resume.saved.seed;
    let state=r.seed;
    const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    function draw(pool){return pool.splice(Math.floor(random()*pool.length),1)[0]}
    r.checkpoint=map.start.slice();r.startYaw=map.yaw;
    // Preserve the original seven landmarks and three rotating picks.
    // The second set is separate so every run visits all ten new locations.
    const spots=map.spots.map(placedSpot),candidates=spots.slice(7);
    r.spots=spots.slice(0,7);
    while(r.spots.length<10)r.spots.push(draw(candidates));
    r.spots.push(...extraStars[n].map(placedSpot));
    r.pace=n===1?1:n===2?1.15:n===10?1.45:1.32;
    r.lifeRewards=0;
    r.intro=(r.team?"分頭找齊 "+r.goal+" 顆星！":"找齊 "+r.goal+" 顆星，順序不限！")+
      " 第 "+bossAt(r)+" 顆會引來"+runGuardians[n].name+(n===13?"，低重力能跳得更遠":"");
    buildPassage(r);
    const [sx,,sz]=r.checkpoint,fx=-Math.sin(map.yaw),fz=-Math.cos(map.yaw);
    const free=floorChoices(r);
    // First plan a visible water gun near spawn. The other prizes draw the
    // explorer away from the centre instead of clustering at the start.
    const wings=n===7?[0,0,3.2]:n===6?[-4.74,0,6.72]:null;
    const used=wings?[r.checkpoint,wings]:[r.checkpoint];
    function place(first=false){
      let at=-1,best=-Infinity;
      for(let i=0;i<free.length;i++){
        const [x,,z]=free[i],d=Math.min(...used.map(([u,,v])=>Math.hypot(u-x,v-z)));
        if(d<1.15)continue;
        const score=first?-Math.hypot(x-sx-fx*1.5,z-sz-fz*1.5):Math.min(6,d)*(.74+.26*random());
        if(score>best){at=i;best=score}
      }
      const p=at<0?draw(candidates).slice(1,4):free.splice(at,1)[0];
      used.push(p);return p;
    }
    const gun=place(true),chest=place();
    r.chest=add(HomeRunArt.chest(),...chest);
    r.chest.scale.setScalar(1.35);
    const roll=["shield","speed","magnet","wings","freeze","life"];
    r.bonus={obj:r.chest,kind:draw(roll)};
    r.powerKinds=["water","wings","water",draw(roll),draw(roll),draw(roll)].slice(0,r.team?.maxAmmo??6);
    r.ammoSpots=r.powerKinds.map((kind,i)=>i===0?gun:i===1&&wings?wings:place());
    RoamGhosts.setup(r,free);
    // Keep the central gallery landmark on the deck, west of the upper gate.
    if(n===9&&r.clearGates)r.spots[17]=placedSpot(["迴廊中央",onCover(0,"deck",-1.96,0,.03)]);
    if(n===7){
      // Replace the two stair-foot stars after seeding supplies and patrols.
      // Their original anchors keep the rooftop clear of extra ghost lanes.
      const tower=activeStation.cover.find(c=>c.type==="tower"),y=tower.y+tower.h;
      // Use the actual rooftop relic when laying out the trails, too.
      r.expedition.points[2]=[tower.x-1.12,y,tower.z+.76];
      if(r.clearGates){
        // Keep all three observation deck stars upstairs. The portal and
        // the keepsake occupy the west side, the stars trace the east rim.
        r.expedition.points[4]=[tower.x-1.32,y,tower.z-.64];
        r.spots[3]=["101 觀景臺",tower.x+1.48,y,tower.z+1.18];
        r.spots.splice(14,2,["101 屋頂東側",tower.x+1.62,y,tower.z+.16],["101 屋頂東北",tower.x+1.62,y,tower.z-1.36]);
      }else if(r.boosted){
        r.spots[3]=["101 觀景臺",tower.x+1.48,y,tower.z+1.18];
        r.spots.splice(14,2,["101 屋頂北側",tower.x-.08,y,tower.z-1.64],["101 屋頂東北",tower.x+1.20,y,tower.z-1.05]);
      }else{
        if(r.goal>20)r.spots[3]=["101 觀景臺",tower.x+1.02,y,tower.z+1.14];
        r.spots.splice(14,2,["101 屋頂西北",tower.x-1.12,y,tower.z-(r.goal>20?1.14:.96)],["101 屋頂東北",tower.x+1.12,y,tower.z-.96]);
      }
      const area={contains:(x,z)=>Math.abs(x-tower.x)<=tower.w/2-.16&&Math.abs(z-tower.z)<=tower.d/2-.16};
      r.towerRoof={tower,meshes:MESH_COLLIDERS,grids:[],decks:[{y,area,edge:tower.z+tower.d/2}]};
    }
  }
  function armExplorer(r){
    if(!r.unarmed)return;
    r.unarmed=false;
    document.body.classList.remove("unarmed");
    resetSight();holdBlaster(r);showAmmo(r);
  }
  function grantPower(r,kind,chest=false){
    const name=powers[kind][0],seconds=powerSeconds(r,kind);
    if(r.time>0&&kind!=="life")voice.say(kind);
    const clock=r.team?.clock??r.time;
    let message=name+" "+seconds+" 秒";
    if(kind==="water"){
      armExplorer(r);refillAmmo(r);message="水槍 +"+waterRefill+" 發　按住連射";
    }else if(kind==="life"){
      r.lifeRewards++;r.lives++;hud();message="愛心 +1 命";
    }else if(kind==="shield"){
      r.immunity=Math.max(r.immunity,seconds);r.shield.visible=true;
      r.shieldUntil=r.time+seconds;
    }else if(kind==="freeze"){
      if(!(clock<r.freezeUntil))r.freezeStart=clock;
      r.freezeUntil=clock+seconds;
    }
    else r[kind+"Until"]=r.time+seconds;
    if(kind==="wings")message+="　連按跳躍升空";
    burst(playerPos.clone(),chest?gold:aqua,14,.91);
    pulse(r,playerPos,0x83ffeb);
    if(!window.DetailAudio?.cue?.(chest?"chest":"life",1))tone(640,1230,.16,"sine",.16);
    tip((chest?"寶箱　":"")+message,1.85);
    r.powerRefresh=0;
  }
  function tickPowers(r,p){
    if(r.doors)visitDoor(r,p);
    const chest=r.chest;
    if(chest.visible&&Math.abs(p.y-chest.position.y)<=.54&&
       Math.hypot(p.x-chest.position.x,p.z-chest.position.z)<=pickupReach)pickup(r,"bonus",0);
    if(r.powerRefresh>r.time)return;
    r.powerRefresh=r.time+.2;
    const labels=[];
    for(const k of timedPowers){
      const t=Math.ceil(r[k+"Until"]-(k==="freeze"?(r.team?.clock??r.time):r.time));
      if(t>0)labels.push(powers[k][0]+" "+t+"s");
    }
    const key=labels.join();
    if(key===r.powerStatus)return;
    r.powerStatus=key;
    const box=$("runPowers");
    box.hidden=!labels.length;
    box.replaceChildren(...labels.map(text=>{const el=document.createElement("span");el.textContent=text;return el}));
  }
  // Each pickup uses the standing height, in the unscaled map.
  // None of the hints is a checkpoint. The star under the player always wins.
  function exploreLayout(r){
    r.pace=1;
    const air=updrafts[r.number],route=expeditions[r.number];
    r.updraft={...air,base:placed(air.base),target:placed(air.target)};
    if(route)r.expedition={...route,points:route.points.map(placed),landing:placed(route.landing)};
    if(r.number===1)r.cabinet={
      drawerKey:placed(onItem("tv2",.616,0,.78)),portal:placed(onItem("tv2",.856,0,.01)),
      loft:placed(onItem("fridge2",.015,2.65,-.102)),
      pull:placed(onItem("tv2",.646,0,.78)),fridgeKey:placed(onItem("fridge2",.17,0,-1.192))
    };
    r.checkpoint=[-.40,0,.16];
    r.intro="順序不限，找齊 "+total+" 顆星！遇到幽靈可以跳起來踩牠";
    r.checks=[];r.pads=[];r.ammoSpots=[];
    r.spots=[
      ["玄關",-4,0,0.25],["跳床",onItem("jumpmat",0,.396,-.001)],
      ["電視櫃前",onItem("tv2",1.176,0,.1)],["窗邊沙發",sofaSeat],
      ["茶几",onItem("tea2",-.42,.641,-.12)],["神明桌前",onItem("shrine",-1.2,0,-.07)],
      ["餐桌",onItem("dining2",.06,1.075,-.99), [.06,-1.58]],["樓梯頂",onItem("stairs2",0,1.977,1.913),"stairs"],
      ["冰箱前",onItem("fridge2",1.155,0,-1.082)],["流理台",onItem("kitchen2",-.235,1.193,-.259)]
    ];
    r.patrols=[[-1.55,0,-4.16,"z",1.16],[0,0,-.42,"x",1.5],[1,0,2.89,"z",2.41]];
    if(r.preview&&!r.houseTrial){
      r.spots=r.spots.concat(extraStars[1]).map(placedSpot);
      r.lifeRewards=0;
      RoamGhosts.setup(r);
    }else prepareSearch(r);
    if(r.goal>r.spots.length)starRoutes(r);
    r.markers=r.spots.map(([,x,y,z])=>[x,y+.30,z]);
    r.walkways=walkways();
    r.destinations=r.spots.map(([,x,y,z])=>walkwayAt(r,x,z,y));
    // One draw call for the whole trail. The floor stays visible between arrows.
    const map=canvasTex(96,96,c=>{
      c.lineJoin=c.lineCap="round";
      c.beginPath();c.moveTo(15,67);c.lineTo(48,32);c.lineTo(81,67);
      for(const [width,color] of [[28,"#104154"],[20,"#41f3ca"],[7,"#d6fff2"]]){
        c.strokeStyle=color;c.lineWidth=width;c.stroke();
      }
    });
    const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
    const geo=new THREE.PlaneGeometry(.22,.22).rotateX(-Math.PI/2);
    r.trail=add(new THREE.InstancedMesh(geo,mat,40),0,0,0);
    r.trail.userData.distant=true;r.trail.count=0;r.trail.frustumCulled=false;
    r.stamp=new THREE.Object3D();
    r.target=-1;
  }
  function setGuide(r,enabled){
    const btn=$("starGuide");
    btn.hidden=false;
    btn.classList.remove("guideReady");
    r.remindAt=enabled?Infinity:r.time+15;
    btn.setAttribute("aria-pressed",String(enabled));
    btn.querySelector("small").textContent=enabled?(r.gateRun&&r.journey?.count===3?"隱藏路線":r.gateRun?"關閉":"關閉提示"):"顯示路線";
    btn.setAttribute("aria-label",(enabled?"關閉":"顯示")+(r.seekingKeys?huntingBoss(r)?"魔王":gateReady(r)?"密道":"鑰匙":"星星")+"路線");
    r.trail.visible=enabled;
    r.nextRoute=0;
    if(enabled)routeToStar(r,playerPos);
  }
  $("starGuide").onclick=()=>{
    if(level?.explore&&G.phase==="play"&&!level.loss)setGuide(level,!level.trail.visible);
  };
  function keyGuide(r){
    const btn=$("gateGuide"),count=r.journey.count;
    const hunt=huntingBoss(r);
    const progress="全隊 "+count+"/3\n"+(hunt?"打魔王":count===3?"密道開啟":"還缺 "+(3-count)+" 把");
    btn.classList.toggle("teamKeys",r.sharedKeys);
    btn.querySelector("b").textContent=r.sharedKeys?progress:hunt?"魔王":count===3?"密道":count+"/3";
    btn.setAttribute("aria-pressed",String(!!r.seekingKeys));
    const action=r.seekingKeys&&r.stars<r.goal?"切換至星星路線":hunt?"指引前往魔王":count===3?"指引前往密道":
      "尋找"+r.journey.token+(r.sharedKeys?"":"，已收集 "+count+" / 3");
    btn.setAttribute("aria-label",r.sharedKeys?"鑰匙"+progress+"，"+action:action);
    r.nextRoute=0;
  }
  $("gateGuide").onclick=()=>{
    const r=level;
    if(!r?.gateRun||G.phase!=="play"||r.loss||r.waiting)return;
    r.seekingKeys=r.stars===r.goal||!r.seekingKeys;
    keyGuide(r);setGuide(r,true);
    tip(!r.seekingKeys?"跟著箭頭找星星":huntingBoss(r)?"擊敗"+r.boss.name+"開啟密道":r.journey.count===3?"跟著箭頭前往密道":"跟著箭頭找"+r.journey.token+(r.stars<r.goal?"，再點鑰匙切回尋星":""),1.8);
  };
  // Some maps have several *separate* raised walks, even at equal heights.
  // Build a small navigation layer for each connected deck, using the same
  // steps, landings and bridge spans as the scene. Keep the ground grid
  // intact so a star under a bridge still has a normal ground path.
  function walkways(){
    const cover=activeStation.battleOnly&&activeStation.cover;
    if(!cover)return [];
    const steps=cover.filter(c=>["step","steps","stairs"].includes(c.type));
    const spans=cover.filter(c=>["deck","terrace","patio","landing","bridge"].includes(c.type));
    const on=(c,x,z,pad=0)=>Math.abs(x-c.x)<=c.w/2+pad&&Math.abs(z-c.z)<=c.d/2+pad;
    const walks=[];
    for(const first of steps.filter(c=>c.h<=.22)){
      const run=steps.find(c=>c.x===first.x&&c.h>first.h&&Math.abs(Math.abs(c.z-first.z)-first.d)<.01);
      if(!run)continue;
      const dz=run.z-first.z,flight=[first];
      for(let last=first;;){
        const next=steps.find(c=>c.x===first.x&&c.h>last.h&&Math.abs(c.z-last.z-dz)<.01);
        if(!next)break;
        flight.push(next);last=next;
      }
      const last=flight.at(-1),sign=Math.sign(dz),edge=last.z+dz/2;
      const top=spans.find(c=>on(c,last.x,edge+sign*.1)&&Math.abs(c.h+c.y-last.h)<=.22);
      if(!top)continue;
      const y=top.h+top.y;
      let walk=walks.find(w=>w.parts.includes(top));
      if(!walk){
        const parts=[top];
        for(const part of parts)for(const c of spans){
          if(!parts.includes(c)&&Math.abs(c.h+c.y-y)<.01&&
             Math.abs(c.x-part.x)<=(part.w+c.w)/2+.01&&Math.abs(c.z-part.z)<=(part.d+c.d)/2+.01)parts.push(c);
        }
        // Do not inset the boundary where a landing touches the bridge.
        const area={contains:(x,z,pad=parts.length>1?0:-.07)=>parts.some(c=>on(c,x,z,pad))};
        walk={parts,meshes:MESH_COLLIDERS,
          stairs:[],decks:[{y,area,edge:ROOM.z}],grids:[]};
        walks.push(walk);
      }
      const entry=[first.x,first.z-dz/2-sign*.28,0];
      // Separate the two exits even when they share a landing. A common
      // centre point would steer someone walking down back onto the bridge.
      const exit=[last.x,edge+sign*.35,y];
      walk.stairs.push({level:0,width:first.w/2,
        steps:[entry,...flight.map(s=>[s.x,s.z,s.h]),exit]});
    }
    return walks;
  }
  function walkwayAt(r,x,z,y){
    if(y>.01)for(const walk of r.walkways){
      const at=ghostLevel(walk,x,z,y);
      if(at.level)return {...at,walk};
    }
    return null;
  }
  const distance3=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  function routeLength(start,points){
    let d=0;
    for(const point of points){d+=distance3(start,point);start=point}
    return d;
  }
  // Find the landing via actual walkable ground, not the nearest point below
  // the goal. An explorer already on a flight continues from the current step.
  function walkwayPath(nav,start,from,goal,to){
    const upper=(walk,a,b)=>ghostFloorPath(walk,1,a,b);
    if(from&&from.walk===to?.walk){
      const first=from.stair?.steps.slice(from.i+1)||[];
      return {path:first.concat(upper(to.walk,first.at(-1)||start,goal)),
        hint:from.stair?"沿階梯往上":""};
    }
    // Destinations are stationary for the run. The player's 'from' record
    // is shared only while comparing the remaining stars in this update.
    function exits(at,point){
      if(!at)return [[point]];
      if(at.stair)return [at.stair.steps.slice(0,Math.max(1,at.i)).reverse()];
      return at.exits??=at.walk.stairs.map(({steps})=>upper(at.walk,point,steps.at(-1)).concat(steps.slice().reverse()));
    }
    const ends=exits(to,goal);
    let path,cost=Infinity;
    for(const left of exits(from,start))for(const right of ends){
      const a=left.at(-1),b=right.at(-1);
      const fixed=routeLength(start,left)+routeLength(goal,right);
      if(fixed+distance3(a,b)>=cost)continue;
      const ground=ghostFloorPath(nav,0,a,b),gap=distance3(ground.at(-1),b);
      if(to&&gap>.32)continue;
      const d=fixed+routeLength(a,ground)+gap;
      if(d<cost){
        cost=d;
        path=(from?left:[]).concat(ground,to?right.slice().reverse():[]);
      }
    }
    if(path)return {path,hint:from?"先下樓梯":"先上樓梯"};
  }
  function towerPath(r,nav,start,from,x,z){
    const [px,pz,py]=start,roof=r.towerRoof;
    // On the roof, route around the antenna on the actual upper surface.
    if(py>=roof.decks[0].y-.06&&!G.climb)
      return {path:ghostFloorPath(roof,1,start,[x,z])};
    // Approach a climbable face on the runner's side. Offset the central
    // southern approach so the fan remains an optional shortcut.
    const {tower}=roof,dx=px-tower.x,dz=pz-tower.z;
    const wall=Math.abs(dx)>Math.abs(dz)?[tower.x+Math.sign(dx)*2,z,0]:
      [x===tower.x?tower.x+.9:x,tower.z+(dz<0?-2:2),0];
    return from&&walkwayPath(nav,start,from,wall,null)||
      {path:ghostFloorPath(nav,0,start,wall),hint:"爬上 101"};
  }
  // Guide only: detour around active portals on the same walking surface.
  // Leave the shared navigation, collisions and ghost patrols untouched.
  function aroundGates(r,nav,start,path){
    const gates=r.journey.gates;
    let result=[],a=start;
    for(let i=0;i<path.length;){
      const y=a[2];
      let j=i;
      while(j<path.length&&Math.abs(path[j][2]-y)<.01)j++;
      if(j===i){result.push(a=path[i++]);continue}
      const end=path[j-1],section=path.slice(i,j);
      // A guardian can fall on top of the very star we're guiding to.
      // Star mode already suspends the dwell timer, so don't block that goal.
      const onFloor=gates.filter(([x,h,z])=>Math.abs(h-y)<.09&&Math.hypot(end[0]-x,end[1]-z)>.84);
      const crosses=onFloor.length&&section.some(([x,z],k)=>{
        const [u,v]=k?section[k-1]:a,dx=x-u,dz=z-v;
        return onFloor.some(([gx,,gz])=>{
          const t=clamp(((gx-u)*dx+(gz-v)*dz)/(dx*dx+dz*dz||1),0,1);
          return Math.hypot(u+t*dx-gx,v+t*dz-gz)<.76;
        });
      });
      let detour;
      if(crosses){
        const floor=y<.01?nav:r.towerRoof&&Math.abs(r.towerRoof.decks[0].y-y)<.01?r.towerRoof:
          walkwayAt(r,end[0],end[1],y)?.walk||nav;
        const layer=y<.01?0:1+floor.decks.findIndex(d=>Math.abs(d.y-y)<.01);
        const grid=floor.grids[layer];
        if(grid&&(layer||y<.01)){
          const masks=r.gateMasks??=new Map();
          let mask=masks.get(grid);
          if(!mask){
            const blocked=grid.blocked.slice(),width=Math.ceil(ROOM.x*2/.2);
            for(const [x,,z] of onFloor){
              const col=Math.round((x+ROOM.x)*5),row=Math.round((z+ROOM.z)*5);
              for(let v=row-4;v<=row+4;v++)for(let u=col-4;u<=col+4;u++)
                if(u>=0&&u<width&&Math.hypot(u*.2-ROOM.x-x,v*.2-ROOM.z-z)<.84)blocked[v*width+u]=1;
            }
            mask={...floor,grids:{[layer]:{...grid,blocked}}};
            masks.set(grid,mask);
          }
          const route=ghostFloorPath(mask,layer,a,end);
          // In a narrow passage keep the original route if the ring is
          // unavoidable. The dwell guard also covers walking through it.
          if(distance3(route.at(-1),end)<.22)detour=route;
        }
      }
      result.push(...(detour||section));
      a=end;i=j;
    }
    return result;
  }
  function routeToStar(r,p){
    // Keep the current star on close calls. Compare walkable distances so a
    // star behind the staircase wall won't outrank others in the kitchen.
    const nav=ghostNavigation(),start=[p.x,p.z,r.floor],from=walkwayAt(r,p.x,p.z,r.floor);
    let best=Infinity,index=-1,path,hint;
    const candidates=[];
    const secrets=r.seekingKeys?r.journey:null;
    const boss=secrets&&huntingBoss(r)?r.boss:null;
    if(boss&&!boss.active){
      r.trail.count=0;r.turn=[p.x,p.z];r.bend=-1;
      r.nextRoute=r.time+.36;r.routedAt=p.clone();
      $("starGuide").querySelector("b").textContent="魔王即將登場";
      return;
    }
    const spots=!secrets?r.spots:boss?[["魔王",...boss.obj.position.toArray()]]:gateReady(r)?[["密道",...secrets.gates[0]]]:
      secrets.keys.map(({name,x,y,z})=>[name,x,y,z]);
    for(const [i,[,x,y,z,entry]] of spots.entries()){
      if(secrets?secrets.count<3&&!secrets.keys[i].obj.visible:r.items[i].taken)continue;
      const bias=i===(secrets?r.keyTarget:r.target) ? .45 : 0;
      candidates.push({i,x,y,z,entry,bias,min:Math.hypot(x-p.x,z-p.z,y-p.y)-bias});
    }
    // With guidance on by default, avoid a grid search for every distant star.
    candidates.sort((a,b)=>a.min-b.min);
    for(const {i,x,y,z,entry,bias,min} of candidates){
      if(min>=best)break;
      const approach=Array.isArray(entry)&&p.y<y-.4;
      const to=secrets?walkwayAt(r,x,z,y):r.destinations[i];
      const via=r.towerRoof&&y===r.towerRoof.decks[0].y?towerPath(r,nav,start,from,x,z):
        (from||to)&&walkwayPath(nav,start,from,[x,z,y],to);
      // A floor plan can't see a roof or tabletop as walkable. On the same
      // raised surface a clear segment is more useful than a detour below it.
      let across=false;
      if(!via&&p.y>.2&&Math.abs(y-p.y)<.22&&Math.hypot(x-p.x,z-p.z)<3.6){
        const eye=p.clone();eye.y+=BODY_CENTER;
        const v=new THREE.Vector3(x-p.x,y-p.y,z-p.z),length=v.length();
        across=length<.1||coverLimit(eye,v.normalize(),length)>=length-.05;
      }
      const route=via?via.path:across?[[x,z,y]]:approach?findPath(p.x,p.z,...entry,p.y,0):
        nav.stairs.length?findPath(p.x,p.z,x,z,p.y,y):ghostFloorPath(nav,0,[p.x,p.z],[x,z]);
      const d=routeLength(start,route)+distance3(route.at(-1)||start,[x,z,y])-bias;
      if(d<best){best=d;index=i;path=route;hint=via?.hint}
    }
    if(index<0)return;
    if(!secrets&&r.clearGates&&gateReady(r))path=aroundGates(r,nav,start,path);
    if(secrets)r.keyTarget=index;else r.target=index;
    const [name,x,y,z,entry]=spots[index],dist=Math.hypot(x-p.x,z-p.z);
    // Grid search ends at the edge of tall furniture. Mark the last jump
    // separately, never suggesting a walk through the face of the cabinet.
    const climb=y-p.y>.26&&entry!=="stairs";
    const underTable=Array.isArray(entry)&&p.y<y-.4&&p.z>.92&&p.x>-4.24&&p.x< -2.48;
    const near=!hint&&dist<1.18&&!underTable&&entry!=="stairs";
    const btn=$("starGuide");
    const byWall=path.length&&Math.hypot(path.at(-1)[0]-p.x,path.at(-1)[1]-p.z)<.55;
    const direction=hint|| (underTable?"先到桌邊":(near||byWall)&&climb?
      (y-p.y>1.5?"貼牆爬":y-p.y>.85?"二段跳":"往上跳"):
      near&&p.y-y>.6?"往下找":Math.hypot(dist,y-p.y).toFixed(1)+" m");
    btn.querySelector("b").textContent=name+" · "+direction;
    r.bends=path;
    r.bend=near?-1:path.findIndex(([tx,tz])=>Math.hypot(tx-p.x,tz-p.z)>.36);
    r.turn=r.bend>=0?path[r.bend]:underTable?entry:[x,z];
    let ax=p.x,az=p.z,ay=r.floor,count=0,step=.31;
    const stamp=r.stamp;
    for(const [bx,bz,by] of path){
      const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      stamp.rotation.y=Math.atan2(-dx,-dz);
      for(;step<=length&&count<40;step+=.32){
        const t=step/length;
        const sx=ax+t*dx,sz=az+t*dz,top=Math.max(ay,by);
        // Stop short of the illuminated keyhole, even when approaching at an angle.
        if(secrets?.count===3&&Math.abs(top-y)<.12&&Math.hypot(sx-x,sz-z)<.55)continue;
        // Place arrows on the actual treads, also when descending.
        const h=ay===by?top:supportHeight(sx,sz,top+.025,true);
        stamp.position.set(sx,(h>=Math.min(ay,by)-.025?h:top)+.035,sz);
        stamp.updateMatrix();
        r.trail.setMatrixAt(count++,stamp.matrix);
      }
      if(count===40)break;
      step-=length;ax=bx;az=bz;ay=by;
    }
    r.trail.count=count;r.trail.instanceMatrix.needsUpdate=true;
    r.nextRoute=r.time+.36;
    r.routedAt=p.clone();
  }
  // Hand-placed in map space. Three keepsakes, two ends of a secret route,
  // a dash strip, a rebound surface and a jump vent. Y is the actual floor.
  const expeditions={
    2:{name:"影印傳送",treasure:"雲端機房",reward:"magnet",tint:0x29d1b2,accent:0xff9c43,
       places:["投影長桌","白板工作檯","印表機前","工作站走道","設備架頂"],
       points:[onItem("meetingTable",.5,.7745,-1.42),onItem("partsPile",.12,.8713,-1.11),onItem("printer",.96,0,-.85),[2.75,0,-0.14],onItem("pickup",0,1.888,-.4),
               [0.24,0,2.22],onItem("lockers",1.395,0,-.04)],
       landing:onItem("lockers",.012,1.52,-.04),ledge:"薄荷櫃頂"},
    3:{name:"翠玉古道",treasure:"樹冠祭壇",reward:"wings",tint:0x48dfab,accent:0xf9bd4d,
       places:["入口石臺","北側石碑","東側石門下","西側石門下","樹冠平台"],
       points:[onCover(40,"battlement",.96,0,0),onCover(2,"stela",.51,0,.81),[13.67,0,0.24],[-11.9,0,0.46],[-3.98,2.32,6.4],
               [8.76,0,7.04],onCover(0,"bridge",.04,null,1.81)],
       landing:onCover(0,"bridge",.04,0,.525),ledge:"雨林長橋"},
    4:{name:"流沙之眼",treasure:"沙海觀星臺",reward:"shield",tint:0xffb846,accent:0x32c9cb,
       places:["東側露臺","北門補給箱","南市集木箱","西井旁","西北屋頂"],
       points:[onCover(25,"patio",.96,0,0),onCover(18,"crate",.93,0,.24),onCover(38,"crate",-.39,0,.51),[-9.84,0,4.8],onCover(20,"house",.96,0,1.24),
               [2.92,0,-9.98],onCover(46,"arc",.06,null,1.365)],
       landing:onCover(46,"arc",.06,0,.08),ledge:"城門拱頂"},
    5:{name:"夜市花燈",treasure:"燈海屋頂",reward:"speed",tint:0xff5659,accent:0xffd13a,
       places:["西瓜伯攤前","鹽酥雞攤前","香腸攤旁","夜市十字路口","豆豆牛棚頂"],
       points:[onItem("ym0",.96,0,1.32),onItem("ym9",-.8,0,.81),onItem("ym2",.99,0,1.85),[0.96,0,0.15],onItem("ym1",.96,2.06,0),
               [6.27,0,7.75],onItem("ym6",-1.635,0,.03)],
       landing:onItem("ym6",-.35,2.06,.03),ledge:"珍奶攤頂"},
    6:{name:"午夜鐘聲",treasure:"金鐘閣",reward:"magnet",tint:0x68cfee,accent:0xffc44c,
       places:["噴泉廣場","北街屋頂","西側露臺","噴泉北側","西側鐘樓頂"],
       points:[onCover(42,"fontana",-.78,0,.34),onCover(1,"casa",.96,0,.87),onCover(29,"patio",.96,0,-1.05),[1.04,0,-3.17],onCover(24,"bell",0,.4875,.36),
               [1.51,0,-9.72],onCover(25,"casa",.04,null,-2.215)],
       landing:onCover(25,"casa",.04,0,-.93),ledge:"南街屋頂"},
    7:{name:"星夜電梯",treasure:"雲端觀景臺",reward:"wings",tint:0x29efdc,accent:0xfd74cb,
       places:["公車車頂","玻璃空橋","西側步道北端","東側街口","101 觀景臺"],
       points:[onCover(46,"bus",.51,0,.81),onCover(3,"bridge",.96,0,0),onCover(2,"deck",.96,0,-3.81),[10.82,0,6.41],onCover(0,"tower",.96,0,1.22),
               [-7.04,0,9.48],onCover(19,"shop",-1.48,null,3.54)],
       landing:onCover(19,"shop",-1.48,0,2.255),ledge:"東北屋頂"},
    8:{name:"貨運升降臺",treasure:"天車控制室",reward:"shield",tint:0xff9533,accent:0x52e8ec,
       places:["西側卡車","西北貨櫃","東側卡車","東北裝卸區","鋼架辦公室"],
       points:[onCover(2,"truck",.26,0,.81),onCover(33,"container",.96,0,0),onCover(27,"truck",.51,0,.81),[4.85,0,-8.15],onCover(39,"office",.51,0,.81),
               [5.76,0,8.42],onCover(1,"container",1.81,null,.04)],
       landing:onCover(1,"container",.525,0,.04),ledge:"西南貨櫃"},
    9:{name:"熔爐通道",treasure:"熔岩哨站",reward:"speed",tint:0xff6243,accent:0xffce45,
       places:["東側轉角","北側木箱","西側高臺","北側樓梯前","迴廊中央"],
       points:[[11.14,0,4.1],onCover(27,"crate",.8,0,0),onCover(0,"deck",-4.62,0,-2.78),[-3.61,0,-8.24],onCover(0,"deck",1.07,0,.03),
               [5.53,0,8.34],onCover(0,"deck",3.08,null,-5.09)],
       landing:onCover(0,"deck",3.08,0,-3.805),ledge:"東北高臺"},
    10:{name:"時空抽屜",treasure:"時光書房",reward:"magnet",tint:0x40d9fa,accent:0xffb534,
       places:["故事書堆","右側水管","中央時鐘","時光隧道","書桌上"],
       points:[onItem("stack-1",-.78,.93,.56),[0.51,1.53,-2.83],[0.96,0.7,-12.93],[0.96,0,-17.68],[3.44,2.62,6.66],
               [1.02,0,1.72],onItem("case2",.025,0,1.455)],
       landing:onItem("case2",.025,1.23,.17),ledge:"公園木箱"},
    11:{name:"能量光橋",treasure:"衛星指揮臺",reward:"shield",tint:0x4ec9ff,accent:0xffb031,
       places:["地球儀前","東側休息區","魔法展區","指揮桌前","二樓中央"],
       points:[onItem("hqglobe",.46,0,1.35),onItem("hqlounge",.36,0,1.56),onItem("hqmagic",.93,0,-1.14),onItem("hqtable",.96,0,2.95),[2.29,1.6,-7.33],
               [4.33,0,5.04],onItem("hqmezzw",-1.1,0,2.075)],
       landing:onItem("hqmezzw",-1.1,1.97,.27),ledge:"二樓西廊"},
    12:{name:"電光快線",treasure:"霓虹天臺",reward:"speed",tint:0x51f5ee,accent:0xfb5398,
       places:["計程車旁","西側咖啡館","東側藍車","中央十字路口","東北樓頂"],
       points:[onItem("citytaxi",.96,0,0),onItem("citysw",.96,2.055,-.43),onItem("citybluecar",-.63,1.23,.12),[-0.84,0,-0.4],onItem("cityne",.7,2.455,.66),
               [5.46,0,5.2],onItem("cityn2",2.79,0,-.36)],
       landing:onItem("cityn2",.985,2.115,-.36),ledge:"玻璃樓頂"},
    13:{name:"星軌躍遷",treasure:"星河甲板",reward:"magnet",tint:0xb796ff,accent:0x5ae7ff,
       places:["飛船前方","傳送平台","反應爐後方","甲板東側","裝甲艙頂"],
       points:[onItem("spship",.95,0,-2.05),onItem("spteleport",.96,.365,.43),onItem("spcore",1.26,0,-4.17),[6.98,0,7.99],onItem("sppods",-.18,2.53,-.62),
               [3.16,0,9.2],onItem("spship",-1.121,0,2.422)],
       landing:onItem("spship",-1.121,.735,1.352),ledge:"飛船尾翼"},
    14:{name:"虹光賽道",treasure:"瀑布觀戰席",reward:"shield",tint:0xff5c53,accent:0x60e5ff,
       places:["東北水岸","西側看臺","龍屬性展臺","中央競技場","東側瀑布"],
       points:[onItem("totem2",2.4,0,0),onItem("standW",.06,.76,.96),onItem("totem6",1.19,.55,-1.07),onItem("eclipse",-.95,.36,2.82),onItem("fall12.6_-9.9",.6,1.36,0),
               [6.56,0,11.2],onItem("standW",1.385,0,-.24)],
       landing:onItem("standW",-.125,.76,-.24),ledge:"西側看臺"},
    15:{name:"洋流航道",treasure:"千帆瞭望臺",reward:"wings",tint:0x40dfea,accent:0xffbb4b,
       places:["船艙屋頂","東側寶箱旁","橘子樹旁","前甲板","主桅瞭望臺"],
       points:[onItem("cabin",.62,2.17,.3),onItem("treasure",-.4,0,.69),onItem("orangeW",2.73,0,.21),[0.96,0,2.13],onItem("mast",.31,2.66,-.33),
               [-6.94,0,4.96],onItem("aquarium",0,0,1.61)],
       landing:onItem("aquarium",0,1.56,.325),ledge:"水族箱頂"},
    16:{name:"擂臺密徑",treasure:"冠軍席",reward:"speed",tint:0xff9047,accent:0xffd952,
       places:["開場鼓前","中央擂臺","西門拱廊","北門後方","西側觀眾席"],
       points:[onItem("drum1",.96,0,1.05),[0.96,0.34,0.52],[-2.14,0,-7.37],[0.96,0,-8.05],[-7.72,1.19,-0.58],
               [-2.24,0,7.6],[-5.81,0,8.565]],
       landing:[-5.81,1.265,9.698],ledge:"南側外牆"},
    17:{name:"天風長廊",treasure:"雲上祈願臺",reward:"wings",tint:0xffd55c,accent:0x64def9,
       places:["南庭花臺","東側階梯","東側雲廊","西庭石道","神殿東翼"],
       points:[[-2.32,0,5.76],[5.86,1.6,-6.33],[7.16,0,5.20],[-2.44,0,2],[3.96,1.6,-9.2],
               [0.36,0,3.6],[0.46,0,-4.925]],
       landing:[0.46,1.6,-5.995],ledge:"神殿正門"},
    18:{name:"拍賣場暗門",treasure:"星鑽天窗",reward:"shield",tint:0xab8cff,accent:0x65f2c7,
       places:["西側書櫃","東側書櫃","天窗東側","南側大廳","北側天窗"],
       points:[onItem("shelf-1_7.35",.96,1.76,0),onItem("shelf1_3",.96,1.76,0),[7.36,2.52,-8],[2.56,0,6.8],[0.96,3,-8],
               [-8.5,0,6.66],onItem("shelf1_3",.05,0,-1.165)],
       landing:onItem("shelf1_3",.05,1.76,-.013),ledge:"東側書櫃"},
    19:{name:"夜行特快",treasure:"月光天橋",reward:"speed",tint:0xff9964,accent:0xf68ce3,
       places:["月台行李旁","西側候車室","前節車廂","東側月台","紅色天橋"],
       points:[onItem("cargo-1_10.42",.06,0,.64),[-6.14,0,0.6],[0.51,0,0],[6.16,0,-1.8],[5.4,2.34,-6.9],
               [3.5,0,7.91],[-2.49,0,2.16]],
       landing:[-1.205,2.34,2.16],ledge:"前節車頂"},
    20:{name:"鏡月迴廊",treasure:"月影琴臺",reward:"magnet",tint:0xf277bb,accent:0xffbd6e,
       places:["西側藤花棚","二樓東廊","三樓東北角","一樓中庭","三樓琵琶臺"],
       points:[onItem("wisteria",.35,1.92,0),[6.61,1.9,-1.6],[10.15,3.8,-6.39],[0.96,0,2.69],onItem("biwastage",1.02,4.405,.22),
               [7.16,0,7.2],onItem("sanemi",.507,0,2.31)],
       landing:onItem("sanemi",.507,2.37,.505),ledge:"二樓中庭"},
  };

  // Fan positions and safe landing pads in world metres (x, y, z).
  const updrafts={
    1:{name:"冰箱頂",base:onItem("fridge2",1.395,0,.158),target:onItem("fridge2",.295,2.65,.158)},
    2:{name:"印表機架",base:onItem("printer",1.935,0,-.04),target:onItem("printer",.415,1.888,0)},
    3:{name:"樹冠平台",base:[-2.86,0,5.63],target:[-4.04,2.32,5.79]},
    4:{name:"西北屋頂",base:onCover(20,"house",-.015,null,2.72),target:onCover(20,"house",-.015,0,1.54)},
    5:{name:"蚵仔煎攤頂",base:onItem("ym10",0,0,-1.475),target:onItem("ym10",0,2.06,-.295)},
    6:{name:"北街屋頂",base:onCover(1,"casa",.04,null,2.17),target:onCover(1,"casa",.04,0,.99)},
    7:{name:"101 觀景臺",base:onCover(0,"tower",.03,null,2.59),target:onCover(0,"tower",.03,0,1.41)},
    8:{name:"鋼架辦公室",base:onCover(39,"office",-1.57,null,-.04),target:onCover(39,"office",-.39,0,-.04)},
    9:{name:"迴廊頂層",base:onCover(0,"deck",-.03,null,4.93),target:onCover(0,"deck",-.03,0,3.75)},
    10:{name:"書桌",base:[4.98,0,6.56],target:[3.76,2.62,6.56]},
    11:{name:"總部二樓",base:[3.09,0,-4.7],target:[2.97,1.6,-6.2],rail:.72},
    12:{name:"東街屋頂",base:onItem("citye",-2.655,0,-2.13),target:onItem("citye",-2.655,2.93,-.85)},
    13:{name:"裝甲艙頂",base:onItem("sppods",-3.17,0,-.34),target:onItem("sppods",-1.89,2.53,-.34)},
    14:{name:"東側瀑布",base:onItem("fall12.6_-9.9",0,0,1.7),target:onItem("fall12.6_-9.9",0,1.36,0)},
    15:{name:"船尾涼亭",base:onItem("cabin",-.93,0,1.63),target:onItem("cabin",-.93,2.17,.57)},
    16:{name:"西側看臺",base:[-8.8,0,0.88],target:[-7.72,1.19,0.88]},
    17:{name:"四星寶珠",base:onItem("starOrb",-1.189,0,-.009),target:onItem("starOrb",-.009,1.46,-.009)},
    18:{name:"西側通風口",base:[-6.61,2.52,-11],target:[-6.61,3.56,-9.94]},
    19:{name:"列車車頂",base:[2.33,0,-5.31],target:[1.27,2.34,-5.31]},
    20:{name:"西側藤花棚",base:onItem("wisteria",-.06,0,-1.57),target:onItem("wisteria",-.06,1.92,0)}
  };

  // Measure once at the final tilt. Rotating around world Y keeps this
  // bottom edge fixed; no geometry scans are needed in the game loop.
  function restOnSurface(obj,y){
    obj.position.y=0;
    const lift=.012-new THREE.Box3().setFromObject(obj,true).min.y;
    obj.position.y=y+lift;
    return lift;
  }
  const matRadius=.405;
  function journeyArt(r,spec){
    const {points,tint,accent}=spec,T=THREE,kit=HomeRunArt.kit,tau=2*Math.PI;
    const stage=add(new T.Group(),0,0,0);
    stage.name="secret-route-"+r.number;
    const group=(xyz,parent=stage)=>{
      const g=new T.Group();g.position.set(...xyz);parent.add(g);return g;
    };
    const rim=(k,h,radius,width,color)=>{
      k.add(new T.TorusGeometry(radius,width,6,32).rotateX(Math.PI/2),color,0,h,0);
    };
    const dark=0x17213d,ivory=0xfffbe6;
    const model=HomeRunArt.relic(r.number);
    const keys=points.slice(0,3).map(([x,y,z],i)=>{
      const obj=group([x,y,z]),piece=i?model.clone():model;
      obj.add(piece);
      restOnSurface(obj,y);
      return {x,y,z,obj,name:spec.places[i]};
    });
    const gates=points.slice(3,5),ports=gates.map(xyz=>group(xyz)),sign=kit();
    ports[0].visible=!r.bossGate;
    sign.cylinder(dark,0,.014,0,.398,.018,32);
    rim(sign,.03,.337,.011,ivory);
    rim(sign,.035,.386,.019,tint);
    for(let i=0;i<8;i++){
      const a=tau*i/8;
      sign.add(new T.OctahedronGeometry(.051).scale(.74,.35,1.6).translate(0,.033,.245).rotateY(a),accent,0,0,0);
    }
    sign.cylinder(tint,0,.03,0,.132,.02,8);
    sign.cylinder(dark,0,.045,0,.104,.018,8);
    for(let i=0;i<3;i++){
      const a=tau*i/3;
      sign.cylinder(0xfff8c5,.058*Math.sin(a),.057,.058*Math.cos(a),.021,.008);
    }
    const wheel=sign.finish(group([0,0,0],ports[0]),false),twin=wheel.clone();
    ports[1].add(twin);ports[1].visible=false;
    const beacon=kit(),lamps=[];
    for(let i=0;i<3;i++){
      const a=tau*i/3, x=.405*Math.sin(a), z=.405*Math.cos(a);
      beacon.cylinder(dark,x,.055,z,.069,.083);
      beacon.cylinder(accent,x,.086,z,.064,.014);
      const gem=new T.Mesh(new T.OctahedronGeometry(.072),new T.MeshBasicMaterial({color:0xfff0a6,toneMapped:false}));
      gem.position.set(x,.137,z);gem.visible=false;ports[0].add(gem);lamps.push(gem);
    }
    beacon.finish(ports[0],false);
    const trophy=group([0,.86,0],ports[1]),badge=kit();
    rim(badge,0,.28,.022,accent);
    for(let i=0;i<10;i++){
      const a=tau*i/10;
      badge.add(new T.OctahedronGeometry(i%2?.023:.045),ivory,.28*Math.sin(a),0,.28*Math.cos(a));
    }
    badge.finish(group([0,0,0],trophy),false).rotation.x=Math.PI/2;
    trophy.add(model.clone());
    const [strip,matPos,vent]=points.slice(5);
    const plate=kit(),face=kit(),base=group(strip);
    base.rotation.y=Math.atan2(strip[0]-matPos[0],strip[2]-matPos[2]);
    plate.box(dark,0,.016,0,.76,.028,1.08,.012);
    for(const side of [-1,1]){
      plate.box(accent,.355*side,.04,0,.045,.025,1.05);
      for(let j=0;j<4;j++)face.box(tint,.307*side,.04,.345-j*.23,.025,.012,.124);
      for(const z of [-.26,0,.26]){
        face.add(new T.PlaneGeometry(.28,.084).rotateZ(-side*.54).rotateX(-Math.PI/2),ivory,.118*side,.043,z);
      }
    }
    plate.finish(base);face.finish(base,false);
    const spring=HomeRunArt.pad(matRadius);
    spring.position.set(...matPos);
    spring.scale.y=.34;
    stage.add(spring);
    const wind=group(vent),housing=kit(),rotor=kit();
    housing.cylinder(dark,0,.019,0,.374,.027,36);
    rim(housing,.045,.382,.02,tint);rim(housing,.054,.329,.008,ivory);
    housing.finish(wind,false);
    for(let j=0;j<5;j++){
      rotor.add(new T.SphereGeometry(1,10,5).scale(.073,.01,.131).rotateY(.4)
        .translate(0,.049,.176).rotateY(tau*j/5),tint,0,0,0);
    }
    rotor.cylinder(accent,0,.06,0,.077,.03);
    const fan=rotor.finish(group([0,0,0],wind),false);
    const current=kit();
    for(let i=0;i<3;i++){
      current.add(new T.TorusGeometry(.31+i*.025,.009,5,14,2.3).rotateX(-1.53).rotateY(tau*i/3),
        i===1?tint:ivory,0,.13+.14*i,0);
    }
    const stream=current.finish(group([0,0,0],wind),false);
    const light=HomeRunArt.landmarkLight(r,points,tint,accent);
    function update(time,dt,state){
      const t=r.reduced?0:time;
      light(time,dt,state.count===3);
      for(let i=0;i<3;i++){
        const k=keys[i];
        if(k.obj.visible){
          k.obj.rotation.y=t*1.32+i*.45;
        }
        lamps[i].visible=!k.obj.visible;
      }
      spring.scale.y=r.reduced ? .34 : state.pressed ? .19 : .34*bounceScale(time-state.rebound);
      wheel.rotation.y=-.56*t;twin.rotation.y=.56*t;
      fan.rotation.y=-5*t;stream.rotation.y=3*t;stream.position.y=.066*Math.sin(5*t);
      if(!r.bossGate&&state.count===3){
        ports[0].visible=false;ports[1].visible=true;
        trophy.position.y=.82+.05*Math.sin(2*t);
        trophy.rotation.y=t*1.35;trophy.scale.setScalar(state.rewarded?.67:1);
      }
    }
    return {keys,gates,update};
  }

  function validGate(gate){
    return Array.isArray(gate)&&gate.length===3&&gate.every(Number.isFinite)&&
      Math.abs(gate[0])<=19&&gate[1]>=0&&gate[1]<=14&&Math.abs(gate[2])<=19;
  }
  // A mid-leap hit drops the portal onto the same floor under the guardian.
  // If a lift, spring or shortcut would carry the player away, move only
  // as far as the closest safe place to stand on that surface.
  function bossGateAt(r){
    const {x,y,z}=r.boss.obj.position;
    const floor=supportHeight(x,z,y+.06,true);
    const [vx,vy,vz]=r.journey.vent.base;
    function candidate(a,b){
      const h=standingFloor(a,floor,b);
      if(h===null||!validGate([a,h,b])||bedAt(r.journey,{x:a,y:h,z:b})||
         Math.abs(vy-h)<.09&&Math.hypot(vx-a,vz-b)<.52||
         r.doors?.some(([u,v,w])=>Math.abs(v-h)<.26&&Math.hypot(u-a,w-b)<.62))return;
      return [a,h,b];
    }
    const direct=candidate(x,z);
    if(direct)return direct;
    for(let step=1;step<=12;step++)for(let i=0;i<16;i++){
      const angle=i*Math.PI/8;
      const spot=candidate(x+.1*step*Math.cos(angle),z+.1*step*Math.sin(angle));
      if(spot)return spot;
    }
    // The level start is always reachable, even on a malformed map.
    return r.checkpoint.slice(0,3);
  }
  function openBossGate(r,gate){
    const state=r.journey;
    state.gates=[gate.slice()];
    state.show=HomeRunArt.openPassage(r,state.gates);
    state.show(r.time,-1,0);
    state.refreshKeys?.();
    state.message="";
  }
  function restoreGate(r,gate){
    if(!validGate(gate)||standingFloor(...gate)===null)return false;
    r.boss.hp=0;
    openBossGate(r,gate);
    return true;
  }
  function secretCrossing(r,state,entry,treasure,reward){
    if(r.bossGate)state.gates=[];
    else state.show=HomeRunArt.openPassage(r,state.gates);
    const dwell=.65;
    let inside=-1,entered=0,reminded=false;
    return (p,t)=>{
      if(!gateReady(r))return;
      const show=state.show;
      const gate=state.gates.findIndex(([x,y,z])=>Math.abs(p.y-y)<.09&&Math.hypot(p.x-x,p.z-z)<.395);
      if(gate<0||G.climb||!G.grounded){inside=-1;reminded=false;show(t,-1,0);return}
      if(r.gateRun&&r.trail.visible&&!r.seekingKeys&&r.stars<r.goal){
        inside=-1;show(t,-1,0);
        if(!reminded)tip("尋星中，經過光圈不會過關\n想離開時點右上"+(r.sharedKeys?"鑰匙":"「密道」"),2.2);
        reminded=true;
        return;
      }
      show(t,gate,gate===inside?clamp((t-entered)/dwell,0,1):0);
      if(gate!==inside){
        inside=gate;entered=t;
        if(r.gateRun)tip(r.sharedKeys?"站穩片刻，帶全隊過關！":"站穩片刻，穿過密道就過關！",1);
        else if(r.tip<=0)tip(gate?"停留可返回"+entry:"停留可前往"+treasure,1);
        return;
      }
      if(t-entered<dwell)return;
      if(r.gateRun){
        r.gateClear=reward;
        state.rewarded=true;
        burst(p.clone(),gold,20,.95);
        return;
      }
      inside=1-gate;entered=Infinity;
      p.fromArray(state.gates[inside]);player.group.position.copy(p);
      r.prevY=r.floor=p.y;r.nextRoute=0;r.airTime=0;
      G.airVX=G.airVZ=moveVel.x=moveVel.z=0;
      r.immunity=Math.max(1.8,r.immunity);r.shield.visible=true;
      camTargetY=null;specSnap=true;
      burst(p.clone(),aqua,14,.82);
      if(inside&&!state.rewarded){
        state.rewarded=true;
        grantPower(r,reward,true);
        state.message="發現"+treasure+"！"+powers[reward][0]+" "+powerSeconds(r,reward)+" 秒";
      }else state.message=inside?treasure:"回到"+entry;
    };
  }

  function touchKey(r,state,key,index){
    if(!r.sharedKeys)return state.unlock(key);
    // Keep the key visible and the gate locked until the room confirms the
    // claim. The co-op transport owns retries for this index.
    if(key.pending)return;
    key.pending=true;
    r.team.take("key",index);
  }

  function expedition(r){
    const route=r.expedition,spec={...route,points:[...route.points,r.updraft.base]};
    if(r.towerRoof){
      spec.places=route.places.slice();
      spec.places[2]="101 屋頂";
    }
    const {name,places,points,reward,treasure}=spec;
    const art=journeyArt(r,spec),{keys,gates}=art;
    const token=HomeRunArt.relicNames[r.number];
    const state={count:0,boost:1,keys,gates,points,reward,rewarded:false,rebound:-Infinity,update,summary,token,unlock};
    const travel=secretCrossing(r,state,places[3],treasure,reward);
    const [strip,spring]=points.slice(5);
    state.beds=[{base:spring,target:route.landing,name:route.ledge,radius:matRadius}];
    let until=0;
    function summary(){
      const where=keys.filter(k=>k.obj.visible).map(k=>k.name).join("、");
      return "<br>"+name+"　"+(where?token+" "+state.count+"/3　還可到"+where+"尋找":
        r.bossGate?(r.boss.hp?"擊敗"+r.boss.name+"開啟密道":"密道已開啟，走進光圈過關"):
        "到"+places[3]+"的光圈停留"+(r.gateRun?"即可過關":"，可往返"+treasure))+(state.rewarded?"（已領獎）":"")+
        "。<br>踏過箭頭加速，跳起落回跳床就能彈上"+route.ledge+"，走上風扇就能飛上"+state.vent.name+"。";
    }
    function unlock(k){
      k.obj.visible=false;state.count++;
      burst(k.obj.position.clone(),spec.accent,12,.6);
      if(!window.DetailAudio?.cue?.("chest",.84))tone(530,940,.13,"sine",.11);
      const next=keys.find(q=>q.obj.visible);
      state.message=next?token+" "+state.count+"/3　再找找"+next.name:r.bossGate?"":
        "密道已開啟！走進"+places[3]+"的金色光圈";
    }
    function update(p,dt){
      const t=r.time;
      for(const [i,k] of keys.entries()){
        if(!k.obj.visible||Math.abs(p.y-k.y)>.54||Math.hypot(p.x-k.x,p.z-k.z)>pickupReach)continue;
        touchKey(r,state,k,i);
      }
      if(G.grounded&&!G.climb&&Math.abs(p.y-strip[1])<.075&&Math.hypot(p.x-strip[0],p.z-strip[2])<.53){
        if(r.tip<=0&&!r.shown.has("pad0")){
          tip("踏過箭頭，短暫加速",1.6);
          r.shown.add("pad0");
        }
        if(t>=until)burst(p.clone(),spec.tint,6,.35);
        until=t+.68;
      }
      state.boost=until>t?1.18:1;
      if(state.count===3)travel(p,t);
      art.update(t,dt,state);
    }
    return state;
  }

  function adventureHelp(r){
    if(!r.journey)return "";
    return (r.house?'<br>跳起落回跳床或沙發上的小白標記就會彈起，走上風扇直達冰箱頂，地毯可加速。<br>星光密道　'+(r.bossGate?'鑰匙 '+r.house.count+'/3　到電視櫃、沙發和冰箱找鑰匙。':r.house.rewarded?'已發現星光基地！':'鑰匙 '+r.house.count+'/3　到電視櫃、沙發和冰箱找鑰匙，再站到電視前的星星光圈。'):r.journey.summary())+
      (r.branch&&r.house?"<br>通關就能開啟辦公室。想一起開啟雨林遺跡，進光圈前還要收齊 20 顆星。點右上角鑰匙可切換尋星與任務路線。":
        r.branch?"<br>點右上角鑰匙可切換尋星與任務路線。岔路可自己選，兩邊都通過才會合。":
        r.sharedKeys?"<br>點右上角鑰匙可切換密道和星星路線。"+(r.journey.count===3?"全隊已集齊 3 把鑰匙。":"全隊還缺 "+(3-r.journey.count)+" 把鑰匙。"):
        r.team?"<br>密道收集和獎勵各自計算。":"");
  }


  // Keys belong to each runner. Only the solo campaign requires the portal.
  function houseAdventure(r){
    const T=THREE, art=HomeRunArt, tau=Math.PI*2;
    const room=add(new T.Group(),0,0,0);
    room.name="homeStarClub";
    const paint=(w,h,draw)=>canvasTex(w,h,draw);
    function plane(texture,x,y,z,w,h,wall=false){
      const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
        map:texture,toneMapped:false,transparent:true,depthWrite:false
      }));
      mesh.position.set(x,y,z);
      if(wall)mesh.rotation.y=Math.PI/2;
      else mesh.rotation.x=-Math.PI/2;
      room.add(mesh);return mesh;
    }
    function group(x,y,z,parent=room){
      const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
    }
    function star(c,x,y,radius,tint){
      c.fillStyle=tint;c.beginPath();
      for(let i=0;i<10;i++){
        const d=radius*(i%2?.51:1),a=tau*i/10;
        c.lineTo(x+Math.sin(a)*d,y-Math.cos(a)*d);
      }
      c.closePath();c.fill();
    }
    const rug=paint(240,512,c=>{
      c.lineJoin="round";
      for(const [d,color] of [[1,"#523364"],[5,"#ffcd74"],[10,"#1c7488"],[19,"#4bbfb3"],[22,"#12637a"]]){
        c.fillStyle=color;c.beginPath();c.roundRect(d,d,240-d*2,512-d*2,25);c.fill();
      }
      c.lineWidth=2;c.strokeStyle="#93ebe1";c.setLineDash([5,8]);c.stroke();
      c.setLineDash([]);
      for(const side of [0,1]){
        c.save();c.translate(120,256);c.rotate(Math.PI*side);
        for(const offset of [72,122,172]){
          c.beginPath();c.moveTo(-60,offset);c.lineTo(0,offset+32);c.lineTo(60,offset);
          c.lineWidth=15;c.lineCap="round";c.strokeStyle="#6ae4d9";c.stroke();
        }
        for(const y of [90,140,190])star(c,78,y,6,"#ffdf81");
        c.restore();
      }
      star(c,120,256,64,"#092f5b");star(c,120,256,56,"#ffce50");star(c,120,252,40,"#fff3a1");
      for(let y=4;y<508;y+=3){c.fillStyle="rgba(255,255,235,.085)";c.fillRect(14,y,212,1)}
    });
    plane(rug,.48,.009,1.93,1.22,2.84);
    // Feathered sunlight stripes through the three window panes. Project them
    // only on the tiled floor, so they never wash out the avatar or the UI.
    const sun=paint(512,512,c=>{
      c.save();c.transform(1,0,-.24,1,52,0);
      for(let i=0;i<3;i++){
        const g=c.createLinearGradient(0,4,0,502);
        g.addColorStop(0,"#ffde9420");g.addColorStop(.5,"#ffd47657");g.addColorStop(1,"#ffcc6000");
        c.fillStyle=g;c.shadowColor="#ffdc84";c.shadowBlur=12;c.fillRect(124+i*99,10,91,472);
      }
      c.restore();
    });
    plane(sun,.15,.006,-3.64,5.7,5.95);
    const dustGeo=new T.BufferGeometry(),points=[];
    for(let i=0;i<52;i++)points.push(Math.cos(i*2.37)*1.63,.18+(i*13%53)*.046,-5.9+(i*7%31)*.126);
    dustGeo.setAttribute("position",new T.Float32BufferAttribute(points,3));
    const dust=new T.Points(dustGeo,new T.PointsMaterial({size:.015,color:0xffefaf,transparent:true,depthWrite:false,opacity:.7}));
    dust.frustumCulled=false;room.add(dust);
    const decor=art.kit(),lights=art.kit();
    // Dipped bunting, brass lantern sockets and small warm bulbs over the sofa.
    for(let i=0;i<=20;i++){
      const x=(i-10)*.29,y=2.65+.54*(x/2.9)**2;
      decor.add(new T.BoxGeometry(.3,.013,.013).rotateZ(x*.126),0x764530,x,y,-6.49);
      if(i%2){
        decor.cylinder(0x835032,x,y-.047,-6.49,.034,.093);
        lights.add(new T.SphereGeometry(.06,10,7),0xffdc81,x,y-.133,-6.49);
      }else{
        decor.add(new T.CylinderGeometry(.128,.001,.29,3).rotateY(Math.PI/2),[0x42d2c6,0xf66064,0xffb13e][i%3],x,y-.15,-6.49);
      }
    }
    // A painted night sky on the actual TV. Repaint only on key changes.
    function drawScreen(c,count,found=[]){
      const g=c.createLinearGradient(0,0,0,300);
      g.addColorStop(0,"#10123e");g.addColorStop(.6,count===3?"#1389b3":"#5d47aa");g.addColorStop(1,"#fca576");
      c.fillStyle=g;c.fillRect(0,0,512,300);
      for(let i=0;i<41;i++)star(c,(i*179)%512,(i*41)%230,2+i%4,"#fcf6c3");
      for(let i=0;i<2;i++){
        c.fillStyle=i?"#161e49":"#433584";c.beginPath();c.moveTo(0,302);
        for(let x=0;x<=540;x+=48)c.lineTo(x,240+i*24-27*Math.sin(x*.042+i*2));
        c.lineTo(540,302);c.fill();
      }
      c.textAlign="center";c.font="bold 44px sans-serif";c.fillStyle="#fff6c7";
      c.fillText(count===3?r.bossGate&&r.boss.hp?"擊敗魔王":"星光密道開啟":"星光密道",256,82);
      for(let i=0;i<3;i++){
        const x=148+108*i;
        c.beginPath();c.arc(x,157,41,0,tau);
        c.fillStyle="#161944";c.fill();c.strokeStyle=found[i]?"#ffdb5f":"#ac9ae0";c.lineWidth=4;c.stroke();
        c.save();c.translate(x,157);c.rotate(.69);
        c.strokeStyle=found[i]?"#ffdf62":"#9385bd";c.lineWidth=7;c.lineCap="round";
        c.beginPath();c.arc(0,-13,10,0,tau);c.moveTo(0,-2);c.lineTo(0,24);
        c.lineTo(8,24);c.moveTo(0,13);c.lineTo(7,13);c.stroke();c.restore();
      }
      c.fillStyle="white";c.font="bold 26px sans-serif";
      c.fillText(count===3?"站上光圈，出發！":"抽屜　沙發　冰箱",256,243);
    }
    const screen=paint(512,300,c=>drawScreen(c,0));
    // Match the furniture frame without inserting temporary moving pieces
    // into the static scenery batch, collision data or the next playthrough.
    function furniture(id){
      const it=mapItemById("home",id),g=group(it.curX,0,it.curZ);
      g.name="homeRun-"+id;
      g.rotation.y=it.curRot;
      return g;
    }
    const tv=furniture("tv2"),icebox=furniture("fridge2");
    tv.add(plane(screen,-.113,1.47,0,2.16,1.25,true));
    const slot=group(.341,.28,.78,tv);
    const drawer=group(0,0,0,slot),wood=art.kit();
    wood.box(0x995330,-.15,0,0,.30,.23,.62,.015);
    wood.box(0xeeb279,0,0,0,.045,.29,.65,.018);
    wood.box(0x803829,.03,0,0,.041,.075,.21,.019);
    wood.box(0xffcc53,.064,0,0,.045,.051,.235,.012);
    drawer.name="homeTvDrawer";
    wood.finish(drawer);
    const fridge=group(0,1.57,-.742,icebox),ice=art.kit();
    ice.box(0x183962,0,0,0,.77,.303,.047,.018);
    ice.box(0x75efff,0,0,-.031,.719,.258,.027,.012);
    for(let i=-3;i<=3;i++)ice.box(0x226381,i*.09,0,-.05,.036,.206,.023);
    ice.finish(fridge);
    const [fanX,,fanZ]=r.updraft.base;
    const fan=group(fanX,.018,fanZ);
    decor.cylinder(0x125466,fanX,.012,fanZ,.44,.017,28);
    for(const radius of [.4,.425])lights.add(new T.TorusGeometry(radius,.009,6,36).rotateX(Math.PI/2),0x79fff5,fanX,.027,fanZ);
    const blades=art.kit();
    for(let i=0;i<5;i++){
      blades.add(new T.SphereGeometry(1,12,6).scale(.068,.009,.152).translate(0,.015,.207).rotateY(i*tau/5),0x4dd9e8,0,0,0);
    }
    blades.cylinder(0xffcc59,0,.024,0,.087,.027);
    blades.finish(fan);
    const wind=[];
    for(let i=0;i<3;i++){
      const layer=group(fanX,0,fanZ);
      const m=new T.Mesh(new T.TorusGeometry(.32,.012,6,24,Math.PI*1.45),
        new T.MeshBasicMaterial({color:0xc6ffff,transparent:true,depthWrite:false}));
      m.rotation.x=Math.PI/2;layer.add(m);wind.push(layer);
    }
    // Only respond to genuine airborne landings.
    const seat=placed(sofaSeat);
    const beds=[
      {base:placed(onItem("jumpmat",0,.396,0)),radius:.59,target:placed(onItem("tv2",.016,.587,1.42)),name:"電視櫃"},
      {base:seat,radius:.38,target:placed(onItem("tea2",0,.795,-.53)),name:"茶几書堆"}
    ];
    // The decorative torus has a solid bounding box that pushes a jumper
    // off the mat. Keep the real cylinder as the only landing surface.
    MESH_COLLIDERS=MESH_COLLIDERS.filter(b=>!(b.mesh?.geometry?.type==="TorusGeometry"&&
      Math.abs((b.minX+b.maxX)/2-beds[0].base[0])<.04&&Math.abs((b.minZ+b.maxZ)/2-beds[0].base[2])<.04&&
      Math.abs(b.maxY-.476)<.02));
    // Keep the full-size trampoline and sofa cushion as the real surfaces.
    for(const {base:[x,y,z],radius:size} of beds){
      lights.add(new T.CircleGeometry(size*.83,40).rotateX(-Math.PI/2),0x172540,x,y+.009,z);
      lights.add(new T.TorusGeometry(size*.83,.012,6,32).rotateX(Math.PI/2),0x7effd9,x,y+.012,z);
      art.jumpMark(lights,x,y+.014,z,size*.74);
    }
    decor.finish(room);lights.finish(room,false);
    const keyArt=art.kit();
    keyArt.add(new T.TorusGeometry(.081,.028,8,22),0xffa61a,0,.112,0);
    keyArt.add(new T.OctahedronGeometry(.05),0x79fff2,0,.112,0);
    keyArt.box(0xffcb36,0,-.071,0,.045,.218,.046,.009);
    keyArt.box(0xffbb26,.045,-.157,0,.095,.043,.046);
    keyArt.box(0xffbb26,.038,-.097,0,.069,.037,.046);
    const firstKey=keyArt.finish(group(0,0,0),false);
    const {drawerKey,pull,portal:portalAt,fridgeKey}=r.cabinet;
    const keys=[[...drawerKey,"電視櫃"],[...seat,"沙發"],[...fridgeKey,"冰箱"]].map(([x,y,z,name],i)=>{
      const obj=i?firstKey.clone():firstKey;
      if(!i){
        // Hang the ring on the actual pull; the drawer moves both together.
        drawer.add(obj);
        obj.scale.setScalar(.86);
        obj.rotation.y=Math.PI/2;
        obj.position.set(.085,-.112*.86,0);
      }else{
        room.add(obj);
        obj.scale.setScalar(1);
        obj.rotation.set(0,0,-.5,"YXZ");
        // Leave room for the star on the same mat. Both share its trigger.
        obj.position.set(...(i===1?placed(onItem("windowseat",.23,0,.10)):fridgeKey));
        restOnSurface(obj,y);
      }
      return {x,y,z,name,obj};
    });
    const gates=[portalAt,r.cabinet.loft];
    const portal=group(...gates[0]),loft=group(...gates[1]);
    loft.rotation.y=icebox.rotation.y;
    // The two sides of the pop-up observatory fold around the fridge top.
    const backdrop=paint(512,512,c=>{
      c.beginPath();c.roundRect(8,8,496,496,44);c.clip();
      const glow=c.createRadialGradient(160,461,20,256,256,330);
      for(const [t,ink] of [[0,"#48ded7"],[.4,"#416ec7"],[.77,"#302778"],[1,"#131235"]])glow.addColorStop(t,ink);
      c.fillStyle=glow;c.fillRect(0,0,512,512);
      for(let i=0;i<92;i++)star(c,(49*i+81)%511,(124*i+27)%507,2+i%4,"#fffee6");
      c.strokeStyle="#88dcff";c.lineWidth=2;c.beginPath();
      for(const [x,y] of [[65,208],[96,134],[197,203],[237,98],[317,157],[438,95]]){
        c.lineTo(x,y);
      }
      c.stroke();
      for(const [x,y] of [[65,208],[96,134],[197,203],[237,98],[317,157],[438,95]])star(c,x,y,13,"#fff4ab");
      c.beginPath();c.moveTo(4,416);c.lineTo(103,351);c.lineTo(191,413);
      c.lineTo(354,304);c.lineTo(422,355);c.lineTo(512,313);c.lineTo(512,512);c.lineTo(4,512);
      c.fillStyle="#1e1b57";c.fill();
      c.fillStyle="#ffec99";c.textAlign="center";c.font="bold 54px sans-serif";c.fillText("星光基地",256,291);
      c.strokeStyle="#ffda72";c.lineWidth=6;c.beginPath();c.roundRect(14,14,484,484,40);c.stroke();
    });
    const mapPanel=plane(backdrop,-.865,.85,.01,1.72,1.75,true);
    loft.add(mapPanel);
    const sigil=paint(256,256,c=>{
      const g=c.createRadialGradient(128,128,3,128,128,127);
      g.addColorStop(0,"#1342ae");g.addColorStop(.65,"#793bc9");g.addColorStop(.86,"#23dfdc");g.addColorStop(1,"#8eaeff00");
      c.fillStyle=g;c.fillRect(0,0,256,256);
      c.strokeStyle="#fff7be";c.lineWidth=3;
      for(const radius of [83,112]){c.beginPath();c.arc(128,128,radius,0,tau);c.stroke()}
      star(c,128,128,65,"#ffda57");
      for(let i=0;i<12;i++)star(c,128+97*Math.cos(i*tau/12),128+97*Math.sin(i*tau/12),8,"#fafbf6");
    });
    const discs=[portal,loft].map(g=>{
      const disc=plane(sigil,0,.021,0,1,1);
      g.add(disc);g.visible=false;
      return disc;
    });
    const rail=art.kit();
    for(let i=0;i<13;i++){
      const a=i/12*Math.PI*1.4-Math.PI*.7,x=Math.sin(a)*.55,z=Math.cos(a)*.58;
      const y=.23+.16*Math.cos(4*a);
      rail.cylinder(0x55388f,x,y/2,z,.03,y);
      rail.add(new T.OctahedronGeometry(.052),i%2?0x80ebff:0xffcc41,x,y,z);
    }
    rail.finish(loft);
    const reward=art.chest();reward.position.set(0,.018,.38);reward.rotation.y=Math.PI;loft.add(reward);
    const orbit=group(0,.93,.5,loft),planet=art.kit();
    planet.add(new T.SphereGeometry(.153,20,12),0x69d7ff,0,0,0);
    planet.add(new T.TorusGeometry(.25,.022,8,32).rotateX(1.16),0xffc44a,0,0,0);
    planet.add(new T.SphereGeometry(.054,10,8),0xff7391,.32,.01,0);
    planet.finish(orbit,false);
    const state={count:0,boost:1,keys,gates,beds,rewarded:false,update,unlock};
    const travel=secretCrossing(r,state,"客廳","冰箱頂的星光基地","magnet");
    state.token="鑰匙";
    let drawerSlide=0;
    const near=(x,z,radius)=>Math.hypot(playerPos.x-x,playerPos.z-z)<radius;
    state.refreshKeys=()=>{
      drawScreen(screen.image.getContext("2d"),state.count,keys.map(k=>!k.obj.visible));
      screen.needsUpdate=true;
      loft.visible=!r.bossGate&&state.count===3;
    };
    function unlock(key){
      key.obj.visible=false;state.count++;
      state.refreshKeys();
      burst(key.obj.getWorldPosition(new T.Vector3()),gold,11,.61);
      if(!window.DetailAudio?.cue?.("chest",1))tone(530,940,.13,"sine",.11);
      if(state.count===3){
        state.message=r.bossGate?"":"鑰匙集齊！站上電視前的星星光圈";
      }else{
        const next=keys.find(k=>k.obj.visible);
        state.message="拿到鑰匙 "+state.count+" / 3　再找找"+next.name;
      }
    }
    function update(p,dt){
      const t=r.time,visual=r.reduced?0:t;
      dust.position.set(.13*Math.sin(visual*.76),.09*Math.sin(visual*1.4),.09*Math.cos(visual));
      dust.material.opacity=.57+.22*Math.sin(visual*1.5);
      fan.rotation.y=-visual*4.6;
      for(const [i,g] of wind.entries()){
        const u=(visual*.76+i/3)%1;
        g.position.y=.08+u*1.16;g.rotation.y=i*2+visual;g.scale.setScalar(.63+.59*u);
        g.children[0].material.opacity=.57*(1-u);
      }
      const drawerNear=near(pull[0],pull[2],.95)&&p.y<.86;
      drawerSlide+=((drawerNear?.23:0)-drawerSlide)*(1-Math.exp(-dt*9));
      drawer.position.x=drawerSlide;
      for(const [i,key] of keys.entries()){
        if(!key.obj.visible)continue;
        if(i)key.obj.rotation.y=r.reduced?Math.PI/4:t*2+i;
        if(i===0?drawerNear&&drawerSlide>.08:i===1?near(key.x,key.z,pickupReach)&&p.y>.51&&p.y<1.55:
          near(key.x,key.z,.75)&&p.y<1.1)touchKey(r,state,key,i);
      }
      const carpet=G.grounded&&p.y<.08&&Math.abs(p.x-.48)<.58&&Math.abs(p.z-1.93)<1.39;
      state.boost=carpet?1.18:1;
      if(state.count!==3)return;
      travel(p,t);
      discs[0].rotation.z=discs[1].rotation.z=.54*visual;
      orbit.rotation.y=visual;orbit.position.y=.93+.077*Math.sin(2.2*visual);
      if(state.rewarded)reward.userData.lid.rotation.x+=(-1.5-reward.userData.lid.rotation.x)*(1-Math.exp(-7*dt));
    }
    return state;
  }

  function coursePadAt(r,p){
    return r.pads.find(q=>Math.abs(p.y-q.y)<.02&&Math.hypot(p.x-q.x,p.z-q.z)<=q.r);
  }
  function bedAt(route,p){
    return route?.beds.find(({base:[x,y,z],radius})=>
      Math.abs(p.y-y)<.065&&Math.hypot(p.x-x,p.z-z)<=radius);
  }

  // Let temporary rewards and quest messages finish. Restore the instruction
  // while the runner is still on the mat, including on a later visit.
  function bedHint(r,bed){
    if(r.tip>0||bed===r.bedHint)return;
    r.bedHint=bed;
    $("runTip").textContent=bed?"放開搖桿按「跳躍」\n落回跳床，彈上"+bed.name:"";
  }

  // A fan catches a walking player. A mat only loads on the downward
  // crossing after a real jump or drop. Both use normal collision and gravity.
  function updateLift(r,p){
    const route=r.journey;
    if(!route||r.gateClear)return;
    const contact=G.grounded&&!G.climb&&!r.windFlight ? bedAt(route,p) : null;
    const bed=contact&&r.airTime>.12&&r.prevY>p.y ? contact : null;
    route.pressed=bed ? null : contact||null;
    bedHint(r,route.pressed);
    if(r.windFlight){
      if(G.grounded||G.climb||r.windFlight.age>3)r.windFlight=null;
      return;
    }
    if(!G.grounded||G.climb)return;
    const [x,y,z]=route.vent.base;
    const on=Math.abs(p.y-y)<.08&&Math.hypot(p.x-x,p.z-z)<.43;
    if(!on)r.ventLock=false;
    if(!bed&&(!on||r.ventLock||G.jumpT>0))return;

    const lift=bed||route.vent,gravity=r.number===13?6.35:9.8;
    const rise=Math.max(lift.target[1]-p.y+.56+(lift.rail||0),bed?1.63:0);
    r.windFlight={lift,gravity,age:0,peak:Math.sqrt(2*rise/gravity),
      span:Math.sqrt(2*(bed?rise+p.y-lift.target[1]-.08:.48)/gravity)};
    G.grounded=false;G.airJump=true;G.vy=Math.sqrt(2*gravity*rise);
    G.airVX=G.airVZ=moveVel.x=moveVel.z=0;
    if(bed){
      route.rebound=r.time;
      burst(p.clone(),expeditions[r.number]?.accent||0x7effd9,10,.6);
      if(!window.DetailAudio?.cue?.("spring",.4))sfxWhoosh();
    }else{
      r.ventLock=true;
      burst(p.clone(),0x79fff5,9,.54);sfxWhoosh();
      if(!r.shown.has("vent")){tip("乘風直上"+lift.name+"！",1.25);r.shown.add("vent")}
    }
  }
  function steerLift(r,dt){
    const f=r.windFlight,{base,target}=f.lift;
    if(G.climb||G.grounded){r.windFlight=null;return}
    f.age+=dt;
    const p=playerPos,span=f.span;
    const t=G.vy>0&&p.y<target[1]+.025?0:clamp((f.age-f.peak+span)/(1.55*span),0,1);
    const blend=t*t*(3-2*t);
    const dx=base[0]+(target[0]-base[0])*blend-p.x;
    const dz=base[2]+(target[2]-base[2])*blend-p.z;
    const fraction=Math.min(1,5*dt/Math.max(.001,Math.hypot(dx,dz)));
    walkPlayerBy(dx*fraction,dz*fraction);
  }
  function keyProgress(r){
    const count=r.journey.count;
    if(r.bossGate&&count===3){
      if(!r.waiting)r.journey.message="鑰匙集齊！擊敗"+r.boss.name+"開啟密道";
    }else if(!r.waiting)voice.say(count===1?"key1":count===2?"key2":r.gateRun?"portal":"bonus");
    if(!r.gateRun)return;
    if(count===3)guideToExit(r);
    else keyGuide(r);
  }
  function exploreTick(r,p,dt){
    const before=r.journey?.count;
    r.journey?.update(p,dt);
    updateLift(r,p);
    if(r.gateClear)return finish(true);
    if(r.enhanced&&!r.sharedKeys&&before!==r.journey.count)keyProgress(r);
    landing(r,dt);
    if(r.enhanced)tickPowers(r,p);
    updateAmmo(r,p);
    for(const [i,s] of r.items.entries()){
      if(s.taken||!s.obj.visible)continue;
      const m=s.obj;
      m.position.y=s.y+.038*Math.sin(r.time*3+i);
      m.quaternion.copy(camera.quaternion);
      m.rotateY(.5*Math.sin(r.time*2+i));
      m.scale.setScalar((i<20?1.74:1.30)*(r.enhanced?clamp(m.position.distanceTo(camera.position)/1.85,.12,1):1));
      const horizontal=Math.hypot(p.x-m.position.x,p.z-m.position.z);
      const inReach=horizontal<=starReach(r)+1e-6&&Math.abs(p.y+BODY_CENTER-m.position.y)<=.43;
      const magnet=r.time<r.magnetUntil&&horizontal<=2.6&&Math.abs(p.y+BODY_CENTER-s.y)<=1.1;
      if(!inReach&&!magnet)continue;
      if((!inReach||r.boosted)&&!clearStarPath(p,m.position))continue;
      pickup(r,"star",i);
      if(G.phase!=="play"||r.waiting){drawStars(r);return}
    }
    drawStars(r);
    if(r.resume)rememberTrail(r);
    enemies(r,dt);
    if(r.loss)return;
    if(!r.unarmed){holdBlaster(r);heldFire(r)}
    if(!r.trail.visible&&r.time>=r.remindAt){
      r.remindAt=Infinity;
      $("starGuide").classList.add("guideReady");
        if(r.tip<=0)tip("點「顯示路線」找"+(!r.seekingKeys?"附近的星星":huntingBoss(r)?"魔王":gateReady(r)?"密道":r.journey.token),2);
    }
    if(r.trail.visible&&(r.stars<r.goal||r.gateRun)){
      if(!r.nextRoute||(r.time>=r.nextRoute&&(r.seekingKeys&&huntingBoss(r)||p.distanceToSquared(r.routedAt)>.01)))routeToStar(r,p);
      // Advance past short turns without waiting for the next path search.
      while(r.bend>=0&&r.bend+1<r.bends.length&&Math.hypot(r.turn[0]-p.x,r.turn[1]-p.z)<.23)
        r.turn=r.bends[++r.bend];
      const [x,z]=r.turn;
      $("starGuide").querySelector("svg").style.transform="rotate("+(Math.atan2(x-p.x,p.z-z)+camYaw)+"rad)";
    }
    updateEffects(r);
    if(r.journey?.message){tip(r.journey.message,2.5);r.journey.message=""}
    r.runnerFX?.update(dt);
    landingSpot(r,p);
  }
  // One instance stream for the faceted stars and their additive glows.
  // Keep IDs stable for pickups and guides, compact only the rendered slots.
  function drawStars(r){
    if(!r.starBatches)return;
    let count=0;
    for(const {obj,taken} of r.items){
      if(taken||!obj.visible)continue;
      obj.updateMatrix();
      r.starBatches[0].setMatrixAt(count++,obj.matrix);
    }
    for(const batch of r.starBatches)batch.count=count;
    r.starBatches[0].instanceMatrix.needsUpdate=true;
  }
  function decorate(){
    const r=level,art=HomeRunArt;
    const layout=[null,homeLayout,officeLayout,parkCourse,canyonCourse,nightCourse,townCourse,towerCourse,
      level8,level9,chronoCourse,level10,level11,level12,level13,level14,level15,level16,level17,level18,level19];
    if(r.explore)exploreLayout(r);
    else{
      if(r.trial)trialLayout(r);
      else layout[r.number](r);
      if(!r.finishPad)buildFinishPad(r);
      addSecret(r);
      guardFlag(r);
    }
    // Fade only the parts actually between the camera and the player.
    // The regular view system handles ray tests and restores their materials.
    r.root.updateMatrixWorld(true);
    function blocker(mesh){
      if(mesh.userData.distant)return;
      if(mesh.isMesh&&!Array.isArray(mesh.material)&&mesh.material.opacity>=.22)
        occlusionTargets.push(mesh);
    }
    if(!r.explore)r.world.home.traverseVisible(blocker);
    r.root.traverseVisible(blocker);
    for(const [x,y,z] of r.checks){
      const marker=add(art.checkpoint(),x-(r.native ? .32:1.05),y,z-(r.native ? .24:.62));
      if(r.trial)marker.rotation.y=Math.PI/2;
    }
    supplies(r);
    const star=art.star();
    if(r.explore&&r.goal>20){
      const transforms=new THREE.InstancedBufferAttribute(new Float32Array(r.markers.length*16),16);
      transforms.setUsage(THREE.DynamicDrawUsage);
      r.starBatches=star.children.map(({geometry,material})=>{
        const batch=add(new THREE.InstancedMesh(geometry,material,r.markers.length),0,0,0);
        batch.frustumCulled=false;batch.userData.distant=true;
        batch.instanceMatrix=transforms;
        return batch;
      });
      r.items=r.markers.map(([x,y,z])=>{
        const obj=new THREE.Object3D();
        obj.position.set(x,y,z);
        return {obj,y};
      });
      drawStars(r);
    }else r.items=r.markers.map(([x,y,z],i)=>({obj:add(i?star.clone():star,x,y,z),y}));
    for(const [x,y,z,axis,range] of r.patrols){
      const model=seeker.ghost.clone();
      model.scale.setScalar(.425);model.visible=true;
      const f={obj:add(model,x,y,z),x,y,z,axis,range};
      if(r.explore)RoamGhosts.dress(r,f,r.foes.length);
      else dressPatrol(r,f,r.foes.length);
      model.traverseVisible(blocker);
      r.foes.push(f);
    }
    for(const s of r.slides){
      s.riders=[];
      if(s.item!==undefined)s.riders.push(r.items[s.item].obj.position);
      if(r.native){
        for(const f of r.foes){
          if(!onDeck(s,f.x,f.y,f.z))continue;
          // Move the patrol centre too, so its own small sweep stays on deck.
          s.riders.push(f,f.obj.position);
        }
        r.ammoSpots.forEach(([x,y,z],i)=>{
          if(onDeck(s,x,y,z))s.riders.push(r.pickups[i].obj.position);
        });
      }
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
    r.reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Shared short-lived feedback. No new meshes are allocated on contact.
    for(const key of ["pulse","shield"]){
      const mesh=add(new THREE.Mesh(new THREE.RingGeometry(.85,1,40),
        new THREE.MeshBasicMaterial({color:0x63fff0,transparent:true,depthWrite:false,side:THREE.DoubleSide})),0,0,0);
      mesh.rotation.x=-Math.PI/2;
      mesh.visible=false;
      r[key]=mesh;
    }
  }
  function pulse(r,pos,color){
    r.pulse.position.copy(pos);
    r.pulse.position.y+=.05;
    r.pulse.material.color.setHex(color);
    r.pulseStart=r.time;
    r.pulse.visible=true;
  }
  function updateEffects(r){
    if(r.pulse.visible){
      const t=(r.time-r.pulseStart)/.38;
      r.pulse.visible=t<1;
      r.pulse.material.opacity=Math.max(0,1-t);
      r.pulse.scale.setScalar(r.reduced ? .38:.16+.65*t);
    }
    if(r.shield.visible){
      r.shield.visible=r.immunity>0;
      r.shield.position.copy(playerPos);
      r.shield.position.y+=.065;
      r.shield.scale.setScalar(.32+(r.reduced?0:.028*Math.sin(r.immunity*10)));
      r.shield.material.opacity=Math.min(.9,r.immunity*2.7);
    }
  }
  // A save point is not a new spawn zone. Patrols, level geometry and the
  // normal respawn checkpoint must all be built from the original map.
  function standingFloor(x,y,z){
    const w=WALK_RADIUS+.01;
    if(![x,y,z].every(Number.isFinite)||Math.abs(x)+w>ROOM.x||Math.abs(z)+w>ROOM.z||y+BODY_HEIGHT>ROOM.h)return null;
    const floor=supportHeight(x,z,y+.045,true);
    if(Math.abs(y-floor)>.04||overheadCeiling(x,z,floor)<floor)return null;
    for(const b of MESH_COLLIDERS){
      if(x+w<=b.minX||x-w>=b.maxX||z+w<=b.minZ||z-w>=b.maxZ||
         b.maxY<=floor+.02||b.minY>=floor+BODY_HEIGHT)continue;
      if(b.shape){
        const q=hideContact(b.shape,x,z,floor+.02,floor+BODY_HEIGHT);
        if(!q||q.dist>w)continue;
      }
      return null;
    }
    return floor;
  }
  function safeFooting(r,x,y,z,yaw,entering){
    const floor=standingFloor(x,y,z);
    if(floor===null||!Number.isFinite(yaw))return null;
    const near=([a,h,b])=>Math.abs(floor-h)<.22&&Math.hypot(x-a,z-b)<.73;
    if(r.journey.gates.some(near)||near(r.journey.vent.base)||bedAt(r.journey,{x,y:floor,z}))return null;
    // A cleared visit starts a new key hunt. Don't land on a fresh key
    // or in the TV drawer's activation area when returning for missing stars.
    if(r.house){
      const [a,,b]=r.cabinet.pull;
      if(floor<.86&&Math.hypot(x-a,z-b)<.97)return null;
    }
    if(r.journey.keys.some(({x:a,y:h,z:b},i)=>Math.abs(floor-h)<.85&&
        Math.hypot(x-a,z-b)<(r.house&&i===2?.78:pickupReach+.025)))return null;
    if(entering){
      for(const f of r.foes){
        if(Math.abs(f.y-floor)>.72)continue;
        const radius=f.kind==="guard"?Math.min(.62,f.range):f.range;
        const shift=radius*Math.sin(f.z+f.index);
        if(Math.hypot(f.x-x,f.z-z)<.6||
           Math.hypot(f.x-x+(f.axis==="x"?shift:0),f.z-z+(f.axis==="z"?shift:0))<.62)return null;
      }
    }
    return [x,floor,z,yaw%(2*Math.PI)];
  }
  const timedPowers=["shield","speed","magnet","wings","freeze"];
  function retryTrail(r,data){
    // The original seed and collected star IDs belong to the player. A
    // defeated boss, an open passage and spent supplies belong to this try.
    const ammo=Math.max(r.heroIndex===1?15:0,r.carry?.ammo??0);
    return {...data,pos:null,keys:0,boss:false,gate:undefined,stock:{
      lives:startingLives,credit:data.stock.credit,score:data.stock.score,ammo,unarmed:!ammo,used:0
    }};
  }
  function restoreTrail(r){
    const state=r.resume,old=read(r.number);
    // An older version could have saved a zero-life attempt on the result screen.
    const t=state.saved?.stock?.lives===0?retryTrail(r,state.saved):state.saved;
    // Legacy clears have a total but no IDs. Fill just the missing count
    // once, then keep exact IDs and the seed for every later visit.
    const best=old.won?clamp(old.stars|0,0,r.goal):0;
    let missing=Math.max(0,best-runSoloData.starCount(t));
    state.elapsed=missing||t?.done?null:(t?t.elapsed:0);
    for(const [i,s] of r.items.entries()){
      const taken=t&&(parseInt(t.bits[i>>2],16)&(1<<(i&3)));
      if(!taken&&!missing)continue;
      if(!taken)missing--;
      s.taken=true;s.obj.visible=false;r.stars++;
    }
    drawStars(r);
    if(t&&!t.done){
      for(const [i,k] of r.journey.keys.entries())if(t.keys&(1<<i)){
        k.obj.visible=false;r.journey.count++;
      }
      r.journey.refreshKeys?.();
      // Old trails could record an unrelated star-triggered defeat. Keep
      // their collectibles, but only restore a passage from this attempt.
      if(t.boss&&t.keys===7)restoreGate(r,t.gate);
      const stock=t.stock;
      if(stock&&[stock.lives,stock.credit,stock.ammo,stock.score,stock.used].every(v=>Number.isSafeInteger(v)&&v>=0)){
        r.lives=stock.lives||startingLives;r.credit=stock.credit%starsPerLife;
        r.ammo=stock.ammo;r.unarmed=!!stock.unarmed&&!r.ammo;r.score=stock.score;
        for(const kind of timedPowers){
          const seconds=stock.powers?.[kind];
          if(Number.isFinite(seconds)&&seconds>0)r[kind+"Until"]=Math.min(seconds,powerSeconds(r,kind));
        }
        for(const [i,item] of r.pickups.entries())if(stock.used&(1<<i)){
          item.taken=true;item.obj.visible=false;
        }
        if(stock.treasure){r.bonus.taken=r.treasure=true;r.bonus.obj.visible=false}
        state.loadedStock=true;
      }else if(state.elapsed!==null)r.credit=(r.credit+r.stars)%starsPerLife;
    }
    // Restored stars are already accounted for in the carried life meter.
    r.restoredStars=r.stars;
    if(t?.pos){
      state.pos=safeFooting(r,...t.pos,true);
      // A patrol may start where the player left. Prefer a clear spot on
      // the same platform nearby before falling back to the original spawn.
      const [x,y,z,yaw]=t.pos;
      if(!state.pos&&safeFooting(r,x,y,z,yaw,false)){
        for(let i=0;i<12&&!state.pos;i++){
          const dx=.86*Math.sin(i*Math.PI/6),dz=.86*Math.cos(i*Math.PI/6);
          if(safeFooting(r,x+dx*.5,y,z+dz*.5,yaw,false))
            state.pos=safeFooting(r,x+dx,y,z+dz,yaw,true);
        }
      }
    }
    if(t||r.stars)r.intro="接續探索　★ "+r.stars+" / "+r.goal+"\n"+
      (huntingBoss(r)?"擊敗"+r.boss.name+"開啟密道":gateReady(r)?"密道已開啟，站進光圈即可過關":r.journey.token+" "+r.journey.count+" / 3　跟著箭頭找信物");
    return state.pos;
  }
  function rememberTrail(r,force=false,done=false){
    const s=r?.resume;
    if(!s||s.closed||r.junction||s.name!==runSoloData.name)return;
    if(r.assistOwner&&r.team.room?.phase==="loading")return;
    if(!force&&r.time<s.next)return;
    s.next=r.time+.45;
    if(G.grounded&&!G.climb&&!r.windFlight&&!r.loss&&!r.fallen&&!r.gateClear){
      const {x,y,z}=playerPos;
      s.pos=safeFooting(r,x,y,z,camYaw,false)||s.pos;
    }
    const keys=r.journey.keys.reduce((mask,k,i)=>k.obj.visible?mask:mask|(1<<i),0);
    const boss=r.boss.hp===0;
    const used=r.pickups.reduce((mask,q,i)=>q.taken&&(!r.assistOwner||q.mine)?mask|(1<<i):mask,s.used||0);
    const stamp=[r.stars,keys,boss,r.lives,r.ammo,r.treasure,used,...(s.pos||[])].join("/");
    if(!force&&stamp===s.stamp)return;
    const digits=new Uint8Array(30);
    for(let i=0;i<r.items.length;i++)if(r.items[i].taken)digits[i>>2]|=1<<(i&3);
    let bits="";
    for(const digit of digits)bits+=digit.toString(16);
    const elapsed=s.elapsed===null||s.elapsed+r.time>86400?null:Math.ceil((s.elapsed+r.time)*100)/100;
    let data={seed:r.seed,bits,at:Date.now(),pos:s.pos||null,keys,boss,done,elapsed};
    if(!done&&boss&&r.bossGate&&gateReady(r))data.gate=r.journey.gates[0];
    if(!done){
      const powers={};
      for(const kind of timedPowers){
        let left=r[kind+"Until"]-(kind==="freeze"?(r.team?.clock??r.time):r.time);
        if(kind==="freeze"&&s.soloFreeze)left=Math.max(s.soloFreeze,left||0);
        if(left>0)powers[kind]=left;
      }
      data.stock={...nextEntry(r),treasure:r.treasure,unarmed:r.unarmed,used,powers};
      // A fallen owner can still be rescued by a teammate. Reset the
      // attempt only when the room reports that the entire party fell.
      if(r.assistOwner?r.teamWiped:!r.lives)data=retryTrail(r,data);
      else if(r.assistOwner)data.stock.lives=Math.max(1,r.lives);
    }
    const saved=runSoloData.saveTrail(r.number,data);
    if(saved)s.stamp=stamp;
    // A private browser can deny storage. Direct retry must still keep the
    // same trail instead of generating a different set of stars.
    if(!r.lives&&!done)s.retry=saved?null:data;
    if(done)s.closed=true;
  }
  const flushTrail=()=>rememberTrail(level,true);
  window.addEventListener("pagehide",flushTrail);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flushTrail()});
  function spawn(point){
    const r=level;
    r.windFlight=null;r.ventLock=false;
    stopInput();
    Object.assign(G,{grounded:true,airJump:false,vy:0,airVX:0,airVZ:0,jumpT:0,climb:false,climbBox:null,climbPole:null,
      climbStartT:0,pose:0,moving:false,shakeT:0});
    moveVel.x=moveVel.z=0;
    playerPos.fromArray(point||r.checkpoint);
    r.team?.place(r);
    const {x,y,z}=playerPos;
    player.group.position.copy(playerPos);
    // Restoring a fall quaternion can leave X and Z at π. Reset all axes
    // so turning the avatar always points its local +Z in the chosen direction.
    playerFace=Math.PI;player.group.rotation.set(0,playerFace,0);
    camYaw=camYawSm=0;
    eyeTilt=eyeSm=0;
    camTargetY=null;
    specSnap=true;
    r.prevY=r.floor=y;r.edge=0;r.poleStop=null;r.flagFlight=null;r.extraJump=false;
    r.manual=false;r.firedAt=-1;
    r.follow={dx:0,dz:-.45,angle:.54,y:y+.22,d:clamp(5.1/clamp(camera.aspect,.46,.78),7.1,10.3)};
    if(r.trial){
      r.ride=null;r.buffer=0;
      camYaw=camYawSm=Math.PI/2;
      Object.assign(r.follow,{x,y:y+.5,z:z-1.2,angle:.52});
    }
    r.ring.visible=false;r.shadow.position.copy(playerPos);r.shadow.position.y+=.026;
    r.immunity=Math.max(1.7,(r.shieldUntil??0)-r.time);
    if(r.explore){
      r.nextRoute=0;
      G.hideDist=G.hideDistTarget=1.65;
      camYaw=camYawSm=point?.[3]??r.startYaw??.82;eyeTilt=eyeSm=-.32;
      playerFace=Math.PI+camYaw;player.group.rotation.y=playerFace;
    }
    if(r.native){r.follow.angle=.69;r.follow.d=6.2}
    holdBlaster(r);
    r.ready=null;resetSight();
  }
  function lifeStars(r){
    return r.credit+r.stars-(r.restoredStars||0);
  }
  function nextEntry(r){
    return {lives:r.lives,credit:lifeStars(r)%starsPerLife,score:r.score,ammo:r.ammo};
  }
  const picker=$("runPicker"),courseList=$("runCourseList");
  // The installed phone app can swallow native dialog scrolling. Handle
  // one finger locally, leaving wheel, keyboard and short taps native.
  if(window.PointerEvent){
    courseList.style.touchAction="none";
    let drag=null,frame=0,blockTap=false;
    function stopScroll(){
      if(frame)cancelAnimationFrame(frame);
      frame=0;drag=null;
    }
    courseList.addEventListener("pointerdown",e=>{
      if(!e.isPrimary||e.button!==0)return;
      blockTap=!!frame&&e.pointerType!=="mouse";
      stopScroll();
      if(e.pointerType==="mouse")return;
      drag={id:e.pointerId,type:e.pointerType,y:e.clientY,time:e.timeStamp,speed:0,moved:false};
    });
    const ownsDrag=e=>drag&&e.pointerId===drag.id&&e.pointerType===drag.type;
    courseList.addEventListener("pointermove",e=>{
      if(!ownsDrag(e))return;
      const dy=drag.y-e.clientY;
      if(!drag.moved){
        if(Math.abs(dy)<6)return;
        drag.moved=blockTap=true;
        try{courseList.setPointerCapture(e.pointerId)}catch{}
      }
      courseList.scrollTop+=dy;
      drag.speed=dy/Math.max(8,e.timeStamp-drag.time);
      drag.y=e.clientY;drag.time=e.timeStamp;
    });
    courseList.addEventListener("pointerup",e=>{
      if(!ownsDrag(e))return;
      const last=drag;drag=null;
      if(!last.moved||e.timeStamp-last.time>80||Math.abs(last.speed)<.12||
        matchMedia("(prefers-reduced-motion: reduce)").matches)return;
      let speed=clamp(last.speed,-2.4,2.4),time=performance.now();
      function glide(now){
        const dt=clamp(now-time,1,32),top=courseList.scrollTop;
        time=now;courseList.scrollTop+=speed*dt;
        speed*=Math.exp(-dt/155);
        frame=courseList.scrollTop!==top&&Math.abs(speed)>.05?requestAnimationFrame(glide):0;
      }
      frame=requestAnimationFrame(glide);
    });
    courseList.addEventListener("click",e=>{
      if(blockTap&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
    },true);
    courseList.addEventListener("pointercancel",e=>{if(ownsDrag(e))stopScroll()});
    picker.addEventListener("close",stopScroll);
  }
  // A clear permanently opens that course and its immediate successor.
  // Earlier saves can also have a valid run without individual star records.
  function runThrough(progress){
    return progress.cleared+(progress.missing?1:0);
  }
  function canSelect(n,progress,record=read(n),previous){
    return n<=runThrough(progress)+1||!!record.won||!!(previous??read(n-1)).won;
  }
  function open(){
    const best=read(),progress=soloProgress(best);
    const {n:current,loop,entry:carry}=progress;
    if(runSoloData.tree){
      $("runLoop").hidden=true;
      $("runClearCount").textContent="已過 "+progress.cleared+" / "+last+" 關";
      const newest=drawSoloTree(courseList);
      picker.showModal();
      if(newest){
        newest.focus({preventScroll:true});
        courseList.scrollTop+=newest.getBoundingClientRect().top-courseList.getBoundingClientRect().top-(courseList.clientHeight-newest.offsetHeight)/2;
      }
      return;
    }
    let prior,clearCount=0;
    for(let n=1;n<=last;n++){
      const record=n===1?best:read(n),entry=n===1?null:continuation(n,best);
      let button=$(n===1?"runHome":n===2?"runOffice":"runCourse"+n);
      if(!button){
        const [,name]=courses[n];
        button=document.createElement("button");
        button.type="button";button.className="runChoice";button.id="runCourse"+n;button.dataset.course=n;
        button.innerHTML='<img alt=""><span><strong><b>1-'+n+'</b> '+name+'</strong><small></small></span><i aria-hidden="true">›</i>';
        button.querySelector("img").src=runSoloData.thumb(n);
        button.onclick=()=>selectCourse(n);
        courseList.append(button);
      }
      button.disabled=!canSelect(n,progress,record,prior);
      const cleared=record.won||(n!==progress.missing&&n<=runThrough(progress));
      if(cleared)clearCount++;
      button.dataset.state=button.disabled?"locked":cleared?"cleared":"available";
      const line=button.querySelector("small");
      const badge=document.createElement("span");
      badge.className="runStatus";
      badge.textContent=button.disabled?"未解鎖":cleared?"已過關":"未過關";
      line.replaceChildren(badge);
      if(button.disabled){
        line.append(" 通過 1-"+(n-1)+" 解鎖");
      }else{
        if(record.won){
          const stars=document.createElement("span");
          stars.className="runStars";
          stars.textContent="★ "+(record.stars??0)+"/"+total;
          line.append(" ",stars);
          if(Number.isFinite(record.roam120Best))line.append("　滿星 "+record.roam120Best.toFixed(1)+" 秒");
        }else if(!cleared)line.append(n===current&&carry?" 目前進度":" 可挑戰");
        const lives=document.createElement("span");
        lives.textContent=(entry?.lives??startingLives)+" 命";
        line.append(" ",lives);
      }
      prior=record;
    }
    $("runClearCount").textContent="已過 "+clearCount+" / "+last+" 關";
    const previous=picker.querySelector('[aria-current="step"]');
    previous?.classList.remove("current");
    previous?.removeAttribute("aria-current");
    const newest=loop?$("runLoop"):current===1?$("runHome"):current===2?$("runOffice"):$("runCourse"+current);
    newest.setAttribute("aria-current","step");
    if(!loop)newest.classList.add("current");
    $("runLoop").hidden=!loop;
    if(loop)$("runLoop").textContent="接續下一輪　›　"+carry.lives+" 命・"+carry.score+" 分";
    picker.showModal();
    courseList.scrollTop=loop?0:Math.max(0,newest.offsetTop-(courseList.clientHeight-newest.offsetHeight)/2);
  }
  $("runCancel").onclick=()=>$("runPicker").close();
  $("runLoop").onclick=()=>{
    $("runPicker").close();
    start(1,read().nextRound);
  };
  // The room needs only the active route and collected item IDs. Never send
  // personal inventory, positions, times or another player's campaign.
  function assistEntry(){
    if(!runSoloData.tree)return null;
    const {n,junction,loop}=soloProgress();
    if(junction||loop||!runSoloData.canPlay(n))return null;
    const t=runSoloData.trail(n),old=read(n);
    const active=t&&!t.done&&t.stock?.lives!==0;
    const digits=Array.from(t?.bits||"0".repeat(30),s=>parseInt(s,16));
    // Legacy clears recorded only a count. Match restoreTrail's ordering.
    let missing=old.won?clamp(old.stars|0,0,total)-runSoloData.starCount(t):0;
    for(let i=0;i<total&&missing>0;i++){
      const bit=1<<(i&3);
      if(!(digits[i>>2]&bit)){digits[i>>2]|=bit;missing--}
    }
    const boss=!!(active&&t.boss&&t.keys===7&&validGate(t.gate));
    return {level:n,seed:t?.seed??(Math.random()*4294967296>>>0),
      bits:digits.map(x=>x.toString(16)).join(""),keys:active?t.keys:0,
      boss,...(boss?{gate:t.gate}:{})};
  }
  function continueSolo(){
    const {n,entry,junction,loop}=soloProgress();
    if(loop&&!junction)return start(1);
    start(n,entry,currentBase,null,false,false,junction);
  }
  function selectCourse(n){
    if(runSoloData.tree){
      if(n!==1&&!runSoloData.records()[n])return;
      if(picker.open)picker.close();
      start(n,continuation(n),currentBase,null,false,!!read(n).won);
      return;
    }
    const best=read(),progress=soloProgress(best);
    if(!canSelect(n,progress))return;
    const entry=n===1?null:continuation(n,best);
    picker.close();
    start(n,entry,currentBase,null,false,progress.loop||progress.replay||n!==progress.n);
  }
  $("runHome").onclick=()=>selectCourse(1);
  $("runOffice").onclick=()=>selectCourse(2);
  function start(number=1,carry=null,previous=currentBase,team=null,trial=false,freePick=false,crossing=null,retry=null){
    if(level||G.phase!=="menu"||mp.roomCode||pcSession)return;
    if(!team&&!runStudio.ensure(()=>start(number,carry,previous,team,trial,freePick,crossing,retry)))return;
    ensureAudio();
    cancelGameAssets();
    const office=number===2,[base,name,intro]=courses[number];
    const preview=(trial==="explore"||trial==="star")&&number===1&&!team;
    const explore=preview||(!trial&&(team||new URLSearchParams(location.search).get("classicRun")!=="1"));
    const station=base==="chronocat"&&!explore?"home":base;
    if(currentBase!==station||explore)applyMap(station,null,false,true);
    G.multi=false;G.mpRole=null;
    resetCommon();
    const root=new THREE.Group();
    root.name="home-run-"+number;
    const heroIndex=team?.heroIndex??runHeroes.index;
    const assist=!!(team?.assist&&team.sharedKeys);
    const own=assist&&team.assistOwner&&runSoloData.name&&assistEntry()?.level===number;
    const trail=own&&runSoloData.trail(number);
    const assistOwner=!!own&&(!trail||trail.seed===team.seed);
    if(assistOwner)carry=continuation(number);
    // Keep patrols, side paths and moving platforms on their original timing.
    level={root,previous,office,number,difficulty:number>10?number-1:number,carry,name,team,freePick,waiting:!!team,native:number>=3,items:[],foes:[],slides:[],time:0,stars:0,
      // Old saves stored fractional seconds. Carry over the number players saw.
      heroIndex,boosted:!team||!!team.strongBoss,
      clearGates:!team||!!team.clearGates,
      ammo:Math.max(heroIndex===1?15:0,Number.isFinite(carry?.ammo)?Math.ceil(carry.ammo):0),
      shots:[],shotKills:0,fireAt:0,warningAt:0,airTime:0,
      lives:carry?.lives??startingLives,credit:carry?.credit??0,score:carry?.score??0,flagScore:0,pole:null,bonusFor:0,stomps:0,
      treasure:false,checkpoint:office?[0,1,0]:[-3,3.42,26.1],at:0,shown:new Set(),tip:0};
    level.trial=trial===true&&number===1&&!team;
    level.explore=!!explore;
    level.preview=preview;
    level.houseTrial=preview&&trial==="star";
    level.enhanced=level.explore&&(!preview||level.houseTrial);
    level.branch=runSoloData.tree&&level.enhanced&&!preview&&!team;
    // Only the original owner of a campaign assistance room can save.
    // Legacy rooms and guests keep their campaigns separate.
    level.assist=assist;
    level.assistOwner=assistOwner;
    level.sharedKeys=level.enhanced&&!!team?.sharedKeys;
    level.gateRun=level.branch||level.sharedKeys;
    level.bossGate=level.branch||!!(level.sharedKeys&&team.bossGate);
    if(level.bossGate)level.bossGateAt=bossGateAt.bind(null,level);
    if(level.branch&&!crossing&&runSoloData.name)
      level.resume={name:runSoloData.name,saved:retry??runSoloData.trail(number),next:0};
    level.goal=explore?(team?.starGoal??total):10;
    level.unarmed=!!explore&&!level.ammo;
    setStage(level);
    scene.add(root);
    decorate();
    G.mode="adventure";G.phase="play";G.won=false;G.startTime=performance.now();
    G.hideDist=G.hideDistTarget=1.5;
    player.setGhost(false);playerHand.visible=false;
    level.suit=HomeRunArt.heroSuit(player,heroIndex);
    level.gear=HomeRunArt.heroGear(player,heroIndex);
    outfit();
    $("runHeroFace").innerHTML=runHeroes.portrait(heroIndex,"hud");
    if(level.enhanced){
      if(number===1)level.house=houseAdventure(level);
      level.journey=level.house||expedition(level);
      level.journey.vent=level.updraft;
      level.runnerFX=HomeRunArt.runnerFX(level,player);
      level.intro="沿路收齊 "+level.goal+" 星過關！"+(number===1?"3 把鑰匙可開啟電視密道":
        level.journey.token+" × 3 開啟"+expeditions[number].name);
      if(level.sharedKeys){
        level.seekingKeys=true;
        level.intro="全隊找齊 3 把鑰匙"+(number===1?"":"（"+level.journey.token+"）")+
          (level.bossGate?"\n合力擊敗魔王，一人進密道全隊過關！":"\n一人站進密道光圈，全隊過關！");
      }
      if(level.branch){
        if(!crossing&&!freePick)runSoloData.remember(number,carry);
        level.seekingKeys=true;
        level.intro=number===1?"拿 3 把鑰匙，擊敗魔王走密道開辦公室\n沿路吃到 20 星，還能開雨林":
          "找齊「"+level.journey.token+"」× 3，擊敗魔王走密道過關！";
        if(level.towerRoof)level.intro+="\n爬上 101，屋頂有信物和 3 顆星";
      }
    }
    spawn(level.resume?restoreTrail(level):null);
    if(assistOwner){
      // Claims and boss health arrive from the room. Avoid restoring them
      // twice, and do not grant a solo speed record for assisted play.
      level.resume={name:runSoloData.name,elapsed:null,next:0};
      const stock=!trail?.done&&trail?.stock;
      if(stock&&stock.lives&&[stock.lives,stock.credit,stock.ammo,stock.score,stock.used].every(v=>Number.isSafeInteger(v)&&v>=0)){
        level.lives=stock.lives;level.credit=stock.credit%starsPerLife;
        level.score=stock.score;level.ammo=stock.ammo;level.unarmed=!!stock.unarmed&&!stock.ammo;
        level.treasure=!!stock.treasure;
        // The party has its own supplies. Keep track of the owner's
        // spent solo pickups too, so leaving cannot restock those slots.
        level.resume.used=stock.used;
        level.resume.loadedStock=true;
        for(const kind of timedPowers){
          const seconds=stock.powers?.[kind];
          if(!Number.isFinite(seconds)||seconds<=0)continue;
          const duration=Math.min(seconds,powerSeconds(level,kind));
          // Freezing ghosts must remain in sync on every phone. Pause the
          // owner's personal freeze until solo play resumes.
          if(kind==="freeze")level.resume.soloFreeze=duration;
          else level[kind+"Until"]=duration;
        }
      }else if(trail&&!trail.done)level.credit=(level.credit+runSoloData.starCount(trail))%starsPerLife;
    }
    menuMini.group.visible=false;
    mpSetMenuHidden(true);
    document.body.classList.add("homeRun");
    document.body.classList.toggle("homeTrial",level.trial);
    if(explore){
      document.body.classList.add("homeExplore");
      $("gateGuide").hidden=!level.gateRun;
      if(level.gateRun)keyGuide(level);
      if(level.unarmed)document.body.classList.add("unarmed");
      setGuide(level,true);
    }
    $("hud").classList.remove("hidden");$("runHUD").hidden=false;
    $("endWrap").classList.add("hidden");
    $("toast").classList.remove("show");
    equip(level);
    if((level.branch||assistOwner)&&!crossing&&!level.resume?.loadedStock&&carry?.gift&&["magnet","speed","wings","shield"].includes(carry.gift))grantPower(level,carry.gift,true);
    team?.bind(level,coverLimit);
    $("moves").hidden=true;
    $("togglePalette").hidden=true;
    saveControls();updatePrompt();updateCamera(.016);
    document.querySelector(".runLevel").innerHTML=level.houseTrial?"<b>我家</b> 試玩":preview?"<b>我家</b> 尋星":"<b>1-"+number+"</b> "+name;
    startMapBgm(base);
    hud();tip(level.intro||intro,3.4);
    if(level.branch&&crossing){
      level.routes=runSoloData.exits(number);
      level.departure=crossing.carry||nextEntry(level);
      level.stars=read(number).stars||0;
      island(level,true);
    }
    lastT=performance.now();
    if(!team&&!level.trial&&!explore)window.MapIntro?.solo("C",base,number);
  }
  function flagSound(points,earned){
    if(!window.DetailAudio?.cue?.("flag",points))combatSound("go",null,.28,points===maxFlagScore?1.24:1);
    if(earned)window.DetailAudio?.cue?.("life",1);
  }
  function celebrate(){
    const r=level;
    if(!r||r.trial||r.stopCelebration||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const finale=r.number===last;
    const ctx=finale&&soundOn&&bgmVolume()>0?audioCtx:null;
    r.stopCelebration=HomeRunArt.celebration($("endWrap"),finale,!!r.team,r.score,{
      ctx,volume:.66*bgmVolume(),output:ctx&&soundOutput(ctx,"music"),
      onMusic(playing){
        r.finaleMusic=playing;
        if(playing)stopMapBgm();
        else if(G.phase==="end"&&level===r)startMapBgm(currentBase);
      }
    });
  }
  // A junction is a small, temporary part of the current stage. Its floors
  // use the same support checks and jump arc as the rest of the adventure.
  function island(r,resumed,unsaved=false){
    weather.clear();
    stopInput();cancelAim();releaseArm(r);clearFade();
    r.unarmed=true;r.trail.visible=false;
    document.body.classList.add("runIsland","unarmed");
    sight.hidden=true;$("runNext").hidden=true;
    const sign=$("islandSign");
    sign.hidden=false;
    sign.querySelector("strong").textContent=r.name+(resumed?" · 選路":r.gateClear?" · 密道過關！":" · 滿星過關！");
    const j=r.junction={origin:[0,3,0],time:0,landed:null,previousBoxes:colliders,previousSky:scene.background,
      pads:r.routes.map((n,i)=>({n,x:r.routes.length===1?0:i?.94:-.94,y:3.32,z:-1.55}))};
    j.label=j.pads.length>1?"跳上想去的關卡":"跳到前方平台";
    if(r.number===1){
      if(r.newRoutes)sign.querySelector("strong").textContent="解鎖 "+(r.newRoutes===runSoloData.BOTH?"辦公室和雨林遺跡":
        courses[r.newRoutes===runSoloData.OFFICE?2:3][1]);
      if(j.pads.length===1)j.label="跳上平台前往"+courses[j.pads[0].n][1];
    }else if(j.pads[0].n===1){
      j.label=runSoloData.homeRoutes(read())===runSoloData.OFFICE?"跳回我家，集 20 星和 3 把鑰匙打魔王":"跳回我家，找 3 把鑰匙打魔王";
    }
    sign.querySelector("span").textContent=j.label;
    const gift=r.departure.gift;
    sign.querySelector("small").textContent=unsaved?"本次未能儲存":
      "★ "+r.stars+"/"+r.goal+"　"+r.lives+" 命"+(gift?"　"+powers[gift][0]+" "+powers[gift][1]+" 秒":"　"+r.score+" 分");
    for(const child of r.root.children)child.visible=false;
    r.world.hidden.push([r.world.home,r.world.home.visible]);
    r.world.home.visible=false;
    if(r.gear)r.gear.visible=false;
    ROOM={x:12,z:12,h:18};
    colliders=[];MESH_COLLIDERS=[];occlusionTargets=[];
    SURFACES=[{minX:-1.825,maxX:1.825,minZ:-1,maxZ:1,top:3},...j.pads.map(p=>({
      minX:p.x-.8,maxX:p.x+.8,minZ:p.z-.59,maxZ:p.z+.59,top:p.y}))];
    scene.fog=null;scene.background=new THREE.Color(0x85ceff);
    skyFill.intensity=1.95;moonLight.intensity=1.68;
    ceilLight.intensity=lampLight.intensity=0;
    cloudDeck(r,j);
    j.animate=HomeRunArt.junction(r,j);
    G.won=true;
    resetIsland(r);islandView(j);
    if(!resumed)burst(playerPos.clone(),gold,25,.94);
  }
  function cloudDeck(r,j){
    const T=THREE;
    const wall=new T.Mesh(new T.SphereGeometry(31,24,16),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,
      vertexShader:"varying float altitude; void main(){altitude=position.y/31.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:"varying float altitude; void main(){vec3 c=mix(vec3(.17,.42,.97),vec3(.35,.85,1.),smoothstep(.03,.55,-altitude));gl_FragColor=vec4(mix(c,vec3(.98,.75,.99),smoothstep(.46,1.,-altitude)),1.);}"
    }));
    wall.renderOrder=-100;wall.position.set(0,7,6);
    r.root.add(wall);
    const clouds=new T.InstancedMesh(new T.SphereGeometry(1,16,10),new T.MeshLambertMaterial({color:0xcfedff,emissive:0xb9d4ff,emissiveIntensity:.48}),90);
    const o=new T.Object3D();
    for(let i=0;i<18;i++){
      const x= (i%2?1:-1)*(3.8+Math.sin(i*31)*1.3),z=3-i*1.29,y=.35+Math.sin(i*13.7)*1.2;
      for(let k=0;k<5;k++){
        const a=.52+.38*Math.abs(Math.sin(i*2+k));
        o.position.set(x+(k-2)*.62,y+Math.cos(k*4+i)*.33,z+(k%2)*.36);
        o.scale.set(1.4*a,a,1.14*a);o.updateMatrix();clouds.setMatrixAt(i*5+k,o.matrix);
      }
    }
    j.clouds=clouds;r.root.add(clouds);
    j.shade=add(new T.Mesh(new T.CircleGeometry(.155,24),new T.MeshBasicMaterial({color:0x302955,transparent:true,opacity:.29,depthWrite:false})),0,3.014,0);
    j.shade.rotation.x=-Math.PI/2;
  }
  function islandView(j){
    const distance=Math.max(5.05,4.68/(2*Math.tan(.4276)*camera.aspect));
    if(camera.fov!==49){camera.fov=49;camera.updateProjectionMatrix()}
    // Leave extra room above the pads in shorter mobile browser viewports.
    const y=j.origin[1]+.54+clamp((camera.aspect-.50)*2.5,0,.32);
    camera.position.set(0,y+distance*.525,-.81+distance*.851);
    camera.lookAt(0,y,-.81);
    camera.updateMatrixWorld();
    j.fitScreens(camera);
  }
  function resetIsland(r){
    const j=r.junction;
    j.jumped=false;
    r.checkpoint=j.origin;
    spawn();
    camYaw=camYawSm=eyeTilt=eyeSm=0;
    G.moving=false;
    playerFace=Math.PI;player.group.rotation.set(0,Math.PI,0);
    player.group.visible=true;
  }
  function islandTick(r,dt){
    const j=r.junction,p=playerPos;
    j.time+=dt;j.animate(j.time,dt);
    if(!r.reduced)j.clouds.position.x=.22*Math.sin(.28*j.time);
    const sign=$("islandSign").querySelector("span");
    if(j.landed){
      const {x,y,z,n}=j.landed;
      p.set(x,y,z);player.group.position.copy(p);
      if(j.time>=j.changeAt)changeTo(n,r.departure,false);
      return;
    }
    if(j.resetAt&&j.time>j.resetAt){sign.textContent=j.label;j.resetAt=0}
    // Stop at the sign's backboard so a running jump doesn't pass through the thumbnail.
    if(j.jumped&&p.z< -1.98&&j.pads.some(a=>Math.abs(p.x-a.x)<.79)){
      p.z=player.group.position.z=-1.98;
      G.airVZ=moveVel.z=0;
    }
    const pad=j.pads.find(a=>Math.abs(p.x-a.x)<=.81&&Math.abs(p.z-a.z)<=.6);
    const floor=pad?.y??3;
    j.shade.visible=!!pad||Math.abs(p.x)<1.82&&Math.abs(p.z)<1;
    j.shade.position.set(p.x,floor+.016,p.z);
    j.shade.scale.setScalar(clamp(1-(p.y-floor)*.27,.55,1));
    if(p.y<2.45||Math.abs(p.x)>2.35||p.z>1.75||p.z< -2.5){
      resetIsland(r);sign.textContent="再跳一次，不扣命";j.resetAt=j.time+1.2;
      return;
    }
    if(!G.grounded)return;
    if(pad&&j.jumped&&Math.abs(p.y-pad.y)<.025){
      j.landed=pad;j.changeAt=j.time+.34;
      sign.textContent="前往"+courses[pad.n][1];
      stopInput();burst(p.clone(),aqua,18,.78);
      flagSound(0,0);
    }
    j.jumped=false;
  }

  function saveCampaign(r,record,old,carry){
    rememberTrail(r,true,true);
    record.bossDefeated=old.bossDefeated===true||r.boss?.hp===0;
    if(r.number===1){
      const previous=runSoloData.homeRoutes(old);
      const earnedRoutes=runSoloData.OFFICE|(r.stars>=rainStars?runSoloData.RAIN:0);
      record.homeRoutes=previous|earnedRoutes;
      r.newRoutes=earnedRoutes&~previous;
    }
    let saved=save(record,r.number);
    const wins=runSoloData.records();
    wins[r.number]=record;
    r.routes=runSoloData.exits(r.number,wins);
    if(r.gateClear)carry.gift=r.gateClear;
    r.departure=carry;
    if(!r.freePick)saved=saved&&save({focus:r.number,crossing:r.number===last?null:{from:r.number,carry}},1,false);
    return saved;
  }
  function finish(won){
    const r=level;
    if(G.phase!=="play")return;
    if(won&&r.gateRun&&(!r.gateClear||!gateReady(r)))return;
    if(r.team){
      if(won&&r.sharedKeys)r.flagScore=1000;
      r.waiting=true;stopInput();sight.hidden=true;
      r.team.finish(won,r.flagScore);
      return;
    }
    if(won||r.branch)voice.say(won?"win":"retry");
    const current=Math.floor((r.time+(r.resume?.elapsed||0))*10)/10;
    let text="★ "+r.stars+" / "+r.goal+"　·　踩倒 "+r.stomps+" 隻小鬼"+(r.shotKills?"　·　射中 "+r.shotKills+" 隻":"")+(r.treasure?"　·　寶箱已開":"");
    if(r.preview){
      if(won)flagSound(0,0);
      text+="\n探索 "+current.toFixed(1)+" 秒　·　試玩不影響正式進度";
    }else if(r.trial){
      if(won)flagSound(r.flagScore,0);
      text+=(won?"\n旗桿 +"+r.flagScore+" 分　·　"+current.toFixed(1)+" 秒":"")+"\n試玩不影響正式進度";
    }else if(won){
      const old=read(r.number);
      const best=Math.max(old.stars||0,r.stars);
      const record={won:true,stars:best,treasure:!!old.treasure||r.treasure};
      if(r.resume?.elapsed!==null)record.seconds=Math.min(old.seconds||Infinity,current);
      if(r.explore){
        if(r.stars===r.goal&&r.resume?.elapsed!==null)record.roam120Best=Math.min(old.roam120Best||Infinity,current);
        else if(old.roam120Best)record.roam120Best=old.roam120Best;
        if(old.roam20Best)record.roam20Best=old.roam20Best;
        r.flagScore=1000;
      }
      const earned=Math.floor((r.score+r.flagScore)/scorePerLife)-Math.floor(r.score/scorePerLife);
      r.score+=r.flagScore;
      r.lives+=earned;
      flagSound(r.flagScore,earned);
      hud();
      if(!r.explore)record.bestFlag=Math.max(old.bestFlag||0,r.flagScore);
      const carry=nextEntry(r);
      // Free picks earn real course records without skipping or rolling back the main run.
      let saved;
      if(r.branch){
        saved=saveCampaign(r,record,old,carry);
        if(r.number!==last){
          updateRunBadge();
          island(r,false,!saved);
          return;
        }
      }else if(r.freePick){
        saved=save(record,r.number);
      }else{
        const progress=read(),entries={};
        for(let i=3;i<=r.number;i++)entries[i]=continuation(i,progress);
        if(r.number<last)entries[r.number+1]=carry;
        const state={entries,nextRound:r.number===last?carry:null};
        if(r.number===1)Object.assign(record,state,{officeEntry:carry});
        saved=save(record,r.number)&&(r.number===1||save(state));
      }
      const bonus=earned+Math.floor(lifeStars(r)/starsPerLife)+(r.explore?r.lifeRewards:(r.bonus.taken&&r.bonus.kind==="life"?1:0));
      text=(r.gateClear?"密道通關":r.explore?"尋星完成":r.flagScore===maxFlagScore?"登頂":"旗桿")+" +"+r.flagScore+" 分　·　累計 "+r.score+" 分\n"+text;
      text+="\n"+current.toFixed(1)+" 秒　·　"+(saved?(r.gateClear?"下一關獎勵 "+powers[r.gateClear][0]+" "+powers[r.gateClear][1]+" 秒":r.explore&&record.roam120Best?"滿星最快 "+record.roam120Best.toFixed(1)+" 秒":"最高 ★ "+best+"/"+r.goal):"本次未能儲存");
      text+="\n"+(bonus?"獎勵 +"+bonus+" 命　":"")+"再 "+(scorePerLife-r.score%scorePerLife)+" 分或 "+(starsPerLife-carry.credit)+" 星 +1 命";
      if(r.ammo)text+="　·　剩 "+r.ammo+" 發";
    }else{
      if(r.branch)rememberTrail(r,true);
      text="累計 "+r.score+" 分　·　"+text+(r.branch?"\n本關重來，恢復 "+startingLives+" 條命，保留星星。魔王回滿血，鑰匙、寶箱和道具重新出現。":"\n從 1-"+r.number+" "+r.name+" 的起點重玩，恢復 "+startingLives+" 條命。");
    }
    updateRunBadge();
    r.shield.visible=r.pulse.visible=false;
    $("runNext").hidden=!won||r.trial||r.preview;
    $("runNext").textContent=(r.number===last?"下一輪　我家":"下一關　"+courses[r.number+1][1])+"　›　"+r.lives+" 命";
    $("btnAgain").textContent=r.trial||r.preview?"再玩一次":"重玩本關";
    stopInput();
    $("runHUD").hidden=true;
    const title=r.number===last?"恭喜破關！":r.stars===r.goal?"滿星過關！":r.name+"過關！";
    endGame(won,won?title:"生命用完了",text);
  }
  // The room settles a shared win even when a guest entered the passage.
  function teamResult(won,points,who){
    const r=level;
    if(!r?.team||G.phase!=="play")return;
    voice.say(won?"win":"teamRetry");
    stopInput();clearLoss(r);sight.hidden=true;r.waiting=true;
    $("runHUD").hidden=true;r.shield.visible=r.pulse.visible=false;
    r.bolt.visible=false;r.shots.length=0;
    const note="★ "+r.stars+"/"+r.goal+"　·　射中 "+r.shotKills+"　·　踩倒 "+r.stomps;
    if(won){
      const earned=Math.floor((r.score+points)/scorePerLife)-Math.floor(r.score/scorePerLife);
      r.lives+=earned;
      r.score+=points;
      flagSound(points,earned);
      // Bring spectators back for the next leg, keeping each runner's own rewards.
      r.lives=Math.max(1,r.lives);
    }
    let saved=false;
    if(r.assistOwner&&r.resume.name===runSoloData.name&&runSoloData.canPlay(r.number)){
      if(won&&gateReady(r)){
        const old=read(r.number);
        const record={won:true,stars:Math.max(old.stars||0,r.stars),treasure:!!old.treasure||r.treasure};
        r.gateClear=r.journey.reward||"magnet";
        saved=saveCampaign(r,record,old,nextEntry(r));
      }else if(!won){
        r.teamWiped=true;
        rememberTrail(r,true);
        r.resume.closed=true;
        document.dispatchEvent(new Event("runrecord"));
      }
      updateRunBadge();
    }
    const title=r.number===last?"全隊破關！":r.name+"・全隊過關！";
    const achievement=r.bossGate?"全隊集齊 3 把鑰匙，擊敗魔王，穿過密道":r.sharedKeys?"全隊集齊 3 把鑰匙，穿過密道":"全隊收齊 "+r.goal+" 顆星";
    const retry=r.sharedKeys?"重玩本關保留全隊星星，每人 3 條命。魔王回滿血，鑰匙、寶箱和道具重新出現。":"全隊可以重新挑戰，每人 3 條命。";
    const onward=r.assist?(r.assistOwner?(saved?(r.number===last?"已記錄破關進度":"回首頁按「續玩」選擇下個關卡"):"無法儲存房主進度"):
      "成功協助房主過關，你的單人進度不變。"):"累計 "+r.score+" 分　·　"+(r.number===last?"下一輪 ":"下一關 ")+r.lives+" 命"+(r.ammo?"　·　剩 "+r.ammo+" 發":"");
    endGame(won,won?title:"全隊生命用完了",
      (won?achievement+"　+"+points+" 分":retry)+"\n"+note+
      (won?"\n"+onward:""));
    return nextEntry(r);
  }
  // Co-located stars, refills and checkpoints can all be reached in one jump.
  // Combine their sounds without batching or delaying the actual rewards.
  function recentPickupCue(r,seconds){
    return r.pickupCueAt!=null&&r.time-r.pickupCueAt<=seconds&&
      Math.hypot(playerPos.x-r.pickupCueX,playerPos.z-r.pickupCueZ)<1.1;
  }
  function pickupCue(r){
    const play=!recentPickupCue(r,.22);
    r.pickupCueAt=r.time;r.pickupCueX=playerPos.x;r.pickupCueZ=playerPos.z;
    return play;
  }
  function collect(r,mine=true){
    // Pickups stay hidden through respawns. Award each threshold once, even at full starting lives.
    r.stars++;
    window.StarPet?.collect(r);
    const bonus=lifeStars(r)%starsPerLife===0;
    const route=r.explore&&r.goal>20;
    const play=mine&&pickupCue(r);
    const layered=route&&window.DetailAudio?.starRun;
    if(route&&mine){
      r.streak=r.time-r.lastStarAt<=1.35?r.streak+1:1;
      r.lastStarAt=r.time;
      if(layered)window.DetailAudio.starRun(r.streak,r.stars,r.goal,bonus);
    }
    const milestone=route&&r.enhanced&&!r.waiting&&
      (r.stars===60?"sixty":r.stars===100?"hundred":r.stars===r.goal?"allStars":null);
    if(milestone)voice.say(milestone);
    else if(bonus)voice.say("life");
    else if(route&&mine&&r.streak%5===0&&r.stars!==10)voice.say("chain");
    else if(mine&&r.enhanced&&!r.waiting&&r.stars!==10&&r.stars!==r.goal)voice.say("star");
    if(bonus){
      r.lives++;
      r.bonusFor=2;
      pulse(r,playerPos,0xffcd39);
      burst(playerPos.clone(),aqua,16,1.1);
      if(!layered||!mine){
        tone(800,1480,.24,"sine",.22);
        if(!window.DetailAudio?.cue?.("life",1))combatSound("shield",null,.27,1.32);
      }
    }else if(!layered&&play&&!window.DetailAudio?.cue?.("star",r.stars/r.goal)){
      const step=(r.stars-1)%10;
      tone(720+step*40,1150+step*40,.14,"sine",.15);
    }
    hud();
    // A key or boss message may replace the pickup tip on the same frame.
    if(!r.reduced&&play){
      r.starPulse?.cancel();
      r.starPulse=$("starCount").animate?.([
        {color:"#ffe476",transform:"scale(1.10)"},{transform:"scale(1)"}
      ],{duration:210,easing:"ease-out"});
    }
  }
  function bounceScale(elapsed){
    const t=Math.min(1,elapsed/.32);
    return 1-.55*Math.cos(t*3*Math.PI)*(1-t);
  }
  // Only a descending landing can load a trampoline. Walking up the rim,
  // standing on it, climbing and pressing jump are not impacts.
  function spring(r){
    const p=playerPos;
    if(!G.grounded||G.climb||r.airTime<.10||p.y>=r.prevY)return false;
    if(atFinish(r)&&padOffset(r)<=r.finishPad.r){
      launchFlag(r,true);
      return true;
    }
    const pad=coursePadAt(r,p);
    if(!pad)return false;
    pad.pressed=r.time;
    G.grounded=false;G.airJump=true;
    G.vy=r.trial?7.14:5.34;G.airVX=moveVel.x*.35;G.airVZ=moveVel.z*.35;
    burst(p.clone(),aqua,12,.78);
    if(!window.DetailAudio?.cue?.("spring",.4))sfxWhoosh();
    return true;
  }
  function beforeMove(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    r.runnerFX?.beforeMove();
    if(r.junction){
      camYaw=camYawSm=eyeTilt=eyeSm=0;
      return;
    }
    const playing=!r.loss&&!r.waiting&&!r.fallen;
    if(!playing&&!r.team)return;
    if(playing)releaseArm(r);
    if(playing&&r.windFlight)steerLift(r,dt);
    // Death and spectating stop a runner's local timer, not the room clock.
    const t=r.team?(r.team.slideTime??r.team.clock):r.time+dt;
    if(r.decks)for(const s of r.decks){
      if(s.amp)moveLift(s,r,t,playing);
      else if(playing)timedDeck(s,r,dt);
    }
    for(const s of r.slides){
      const {obj,box,axis,amp,rate,origin}=s;
      const next=origin+amp*Math.sin(t*rate);
      const carry=playing&&G.grounded&&!G.climb&&!r.flagFlight&&onDeck(s,playerPos.x,playerPos.y,playerPos.z);
      const delta=next-obj.position[axis];
      const dx=axis==="x"?delta:0,dz=axis==="z"?delta:0;
      obj.position[axis]=next;
      box.minX+=dx;box.maxX+=dx;box.minZ+=dz;box.maxZ+=dz;
      for(const p of s.riders)p[axis]+=delta;
      if(carry)movePlayerBy(dx,dz,box);
    }
    if(!playing)return;
    if(r.trial){
      camYaw=camYawSm=Math.PI/2;
      rideTunnel(r,dt);
      if(r.buffer>0){
        if(G.grounded){r.buffer=0;pressJump()}
        else r.buffer-=dt;
      }
    }
    // A brief grace window makes a jump at the last few pixels of an edge reliable.
    if(G.grounded&&!G.climb)r.edge=.105;
    else r.edge=Math.max(0,r.edge-dt);
  }
  function lateJump(){
    if(!level?.edge||G.climb||G.grounded||G.airJump||G.vy>0||G.phase!=="play")return;
    G.grounded=true;level.edge=0;
  }
  // The two loss animations share the game clock, input lock and respawn.
  // Only project the attacker once, before the camera is held still.
  function lose(r,ghost=null){
    // Ignore damage, but keep enemy movement, stomps and boss attacks active.
    if(r.heroIndex===3&&ghost)return;
    if(!r.explore&&r.boss?.active){
      r.boss.active=r.boss.marker.visible=false;
      r.boss.impact=0;
      showAmmo(r);
    }
    releaseArm(r);
    r.shots.length=0;r.bolt.visible=false;r.airTime=0;
    if(r.heroIndex===3){
      respawn(r);
      return;
    }
    sight.hidden=true;
    r.lives--;r.bonusFor=0;hud();
    stopInput();
    r.edge=0;
    r.shadow.visible=r.ring.visible=r.pulse.visible=r.shield.visible=false;
    tip("",0);
    camera.updateMatrixWorld(true);
    const screen=playerPos.clone();screen.y+=.3;screen.project(camera);
    const hit=!!ghost,node=$("runFall"),canvas=node.querySelector("canvas");
    node.classList.toggle("hit",hit);
    node.hidden=false;
    if(r.flagFlight){r.flagFlight=null;r.finishPad.obj.scale.y=1;bonusLabel()}
    const f=r.loss={
      hit,elapsed:0,popAt:hit ? .57:.54,duration:hit ? .94:.86,
      node,canvas,ctx:canvas.getContext("2d"),badge:node.querySelector("span"),
      x:clamp(.5+screen.x*.5,.24,.76),y:clamp(.5-screen.y*.5,hit ? .52:.47,.59),
      facing:player.group.quaternion.clone(),axis:new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,2),
      offset:new THREE.Vector3(),reduced:r.reduced
    };
    applyPoseInstant(player,4);
    if(r.lives>0)voice.say(hit?"bump":"fall");
    if(hit){
      const attacker=ghost.clone();attacker.y+=.3;attacker.project(camera);
      const dx=screen.x-attacker.x;
      f.dir=Math.abs(dx)>.01?Math.sign(dx):(f.x>.5?-1:1);
      tone(255,57,.14,"triangle",.24);
      tone(290,850,.25,"sine",.13,.035);
    }else tone(830,105,f.popAt,"sine",.15);
    drawLoss(f);
  }
  function drawLoss(f){
    const t=Math.min(1,f.elapsed/f.popAt),p=Math.max(0,(f.elapsed-f.popAt)/(f.duration-f.popAt));
    const wave=Math.sin(t*Math.PI*6),turn=f.reduced?0:1;
    const body=player.group;
    let x=f.x,y=f.y,roll,size;
    if(f.hit){
      // Recoil away from the ghost, then disappear at the end of the arc.
      const arc=4*t*(1-t);
      x=clamp(x+turn*f.dir*.165*(2*t-t*t),.19,.81);
      y+=.027*t-turn*.105*arc;
      roll=-turn*f.dir*(.7*Math.sin(Math.PI*t)+.17*wave);
      size=(1+.24*arc)*(1-.95*Math.pow(t,6));
    }else{
      y+=f.reduced ? .065*t:.38*t*t-.21*t;
      roll=turn*(.14*wave-4.8*t*t);
      size=1+.20*Math.sin(Math.PI*t)-.86*t*t;
    }
    body.visible=t<1;
    if(body.visible){
      // Keep the painted model in front of the scenery, even when looking down.
      const depth=1.6,span=2*depth*Math.tan(camera.fov*Math.PI/360);
      const scale=span*.135*size;
      body.quaternion.setFromAxisAngle(f.axis,roll).multiply(f.facing);
      body.scale.setScalar(HIDDEN_SCALE*1.55*scale);
      body.position.set((x-.5)*span*camera.aspect,(.5-y)*span,-depth).applyMatrix4(camera.matrixWorld);
      f.offset.set(0,-.30*scale,0).applyQuaternion(body.quaternion);
      body.position.add(f.offset);
      player.armL.rotation.z=-2.22+.55*wave;
      player.armR.rotation.z=2.22+.55*wave;
      player.legL.rotation.x=.7*wave;
      player.legR.rotation.x=-.7*wave;
    }
    f.node.style.opacity=String(Math.min(1,(1-p)*2.8));
    const bounce=1+turn*.18*Math.sin(Math.min(1,t*2.9)*Math.PI);
    f.badge.style.transform="translate(-50%,-50%) scale("+bounce+")";
    f.canvas.style.left=(100*x)+"%";
    f.canvas.style.top=(100*y)+"%";
    const c=f.ctx;
    if(!c)return;
    c.setTransform(2,0,0,2,180,180);
    c.clearRect(-90,-90,180,180);
    c.globalAlpha=1;
    c.lineCap="round";
    if(f.hit)drawHit(c,t,p,f.reduced);
    else drawFall(c,t,p,f.reduced);
  }
  const bubbleColors=["#53dfff","#f285d0","#a78bff","#73edb8","#ffc35b"];
  function drawHit(c,t,p,reduced){
    if(t<1){
      // Leave the centre open so the impact never covers the player's outfit.
      if(t<.36&&!reduced){
        const k=t/.36;
        c.globalAlpha=1-k*k;
        for(let i=0;i<10;i++){
          const a=i*Math.PI/5+.25;
          c.save();c.rotate(a);c.translate(29+20*k,0);
          c.beginPath();c.moveTo(0,-3.8);c.lineTo(i%2?13:25,0);c.lineTo(0,3.8);
          c.closePath();c.strokeStyle="#a13064";c.lineWidth=3;c.stroke();
          c.fillStyle=i%2?"#fff":"#ffdd4e";c.fill();c.restore();
        }
      }
      c.globalAlpha=Math.min(1,t*8,(1-t)*9);
      c.lineWidth=2;c.strokeStyle="#ffef99";
      c.beginPath();c.ellipse(0,-42,36,10,-.14,0,Math.PI*2);c.stroke();
      for(let i=0;i<3;i++){
        const a=(i/3+(reduced?0:t))*Math.PI*2;
        c.save();
        c.translate(36*Math.cos(a),-42+10*Math.sin(a)-5*Math.cos(a));
        c.rotate(a+.16);
        c.beginPath();
        for(let j=0;j<10;j++){
          const rad=j%2?5:11;
          c.lineTo(Math.sin(j*Math.PI/5)*rad,-Math.cos(j*Math.PI/5)*rad);
        }
        c.closePath();c.lineJoin="round";c.strokeStyle="#954219";c.lineWidth=3;c.stroke();
        c.fillStyle="#ffdd33";c.fill();c.lineWidth=1;c.strokeStyle="#fff4ad";c.stroke();
        c.restore();
      }
      return;
    }
    const spread=1-(1-p)**3;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6+.25;
      const d=5+spread*(reduced?26:35+(i*17)%34);
      const x=Math.cos(a)*d,y=Math.sin(a)*d*.85-13*p;
      const radius=(i%2?8:12)*(1-.45*p);
      const pop=.48+(i*7%11)*.042;
      c.globalAlpha=1-p*p;
      if(p<pop){
        c.beginPath();c.arc(x,y,radius,0,Math.PI*2);
        c.fillStyle=bubbleColors[i%5]+"cc";c.fill();
        c.lineWidth=1.6;c.strokeStyle="#ffffff";c.stroke();
        c.beginPath();c.arc(x,y,radius*.62,3.55,4.6);c.lineWidth=2.4;c.stroke();
      }else{
        c.strokeStyle=bubbleColors[i%5];c.lineWidth=2;
        c.beginPath();c.arc(x,y,radius*(1+2*(p-pop)),0,Math.PI*2);c.stroke();
      }
    }
  }
  function drawFall(c,t,p,reduced){
    if(t<1){
      if(reduced)return;
      // Short white streaks stream past on either side as the fall accelerates.
      for(let i=0;i<8;i++){
        const x=(i%2?-1:1)*(23+(i*7)%19),z=((i*.37+t*1.9)%1);
        c.globalAlpha=Math.sin(z*Math.PI)*.93;
        c.beginPath();c.moveTo(x,22-z*76);c.lineTo(x,15-z*76-t*t*20);
        c.lineWidth=2.7;c.strokeStyle="#61305888";c.stroke();
        c.lineWidth=1.7;c.strokeStyle="#fff";c.stroke();
      }
      return;
    }
    const spread=1-(1-p)*(1-p);
    c.globalAlpha=1-p;
    c.lineWidth=4*(1-p);c.strokeStyle="#ffdd88";
    c.beginPath();c.arc(0,0,10+spread*46,0,Math.PI*2);c.stroke();
    for(let i=0;i<9;i++){
      const a=i*Math.PI*2/9,d=8+spread*(24+5*(i%3));
      c.beginPath();c.arc(Math.cos(a)*d,Math.sin(a)*d*.76-7*p,(1-p)*(i%2?12:16),0,Math.PI*2);
      c.fillStyle=i%2?"#ffe9c8":"#fff";c.fill();
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3+.21,d=19+spread*(i%2?56:48);
      c.save();c.translate(Math.cos(a)*d,Math.sin(a)*d-6*p);c.rotate(a+2*p);
      c.beginPath();
      for(let k=0;k<8;k++){
        const radius=(k%2?3.8:11)*(1-p*.6);
        c.lineTo(Math.sin(k*Math.PI/4)*radius,Math.cos(k*Math.PI/4)*radius);
      }
      c.closePath();c.strokeStyle="#aa491a";c.lineWidth=2;c.stroke();
      c.fillStyle="#ffda4d";c.fill();c.restore();
    }
  }
  function clearLoss(r){
    const f=r.loss;
    if(!f)return;
    f.node.hidden=true;
    f.node.classList.remove("hit");
    r.loss=null;
    player.group.quaternion.copy(f.facing);
    player.group.position.copy(playerPos);
    player.group.scale.setScalar(HIDDEN_SCALE*1.55);
    player.group.visible=true;
    applyPoseInstant(player,0);
  }
  function advanceLoss(r,dt){
    const f=r.loss;
    if(f.elapsed<f.popAt&&f.elapsed+dt>=f.popAt){
      if(f.hit){
        tone(630,1280,.1,"sine",.16);
        tone(420,960,.12,"sine",.14,.08);
        tone(860,1660,.09,"sine",.12,.16);
      }else tone(210,56,.16,"triangle",.23);
    }
    f.elapsed+=dt;
    if(f.elapsed<f.duration){drawLoss(f);return}
    if(!r.lives)finish(false);
    clearLoss(r);
    if(!r.lives){
      r.fallen=true;
      player.group.visible=false;
      return;
    }
    respawn(r);
  }
  function respawn(r){
    spawn();
    r.shield.visible=true;
    pulse(r,playerPos,0xb6fff5);
    updateEffects(r);
    tip(r.gateRun?"回到起點，星星和"+r.journey.token+"已保留":r.explore?"回到起點，星星已保留":r.regrouped?"回到隊友身邊":r.at?"從存檔點繼續":"回到起點",1.2);
  }
  const shotRange=8;
  const aimVector=new THREE.Vector3(),rayVector=new THREE.Vector3(),aimPoint=new THREE.Vector3();
  const projected={origin:new THREE.Vector3(),yaw:0,pitch:0};
  const shoulder=new THREE.Vector3(),stem=new THREE.Vector3();
  function blockedMuzzle(from){
    shoulder.copy(playerPos);shoulder.y+=.37;
    const length=stem.subVectors(from,shoulder).length();
    return coverLimit(shoulder,stem.normalize(),length)<length-.001;
  }
  const sight=$("runSight");
  function canAim(){
    return level&&!level.trial&&!level.unarmed&&G.phase==="play"&&!paused&&!level.pole&&!level.flagFlight&&!level.loss&&!level.waiting;
  }
  // Keep the rendered sight and the firing ray on the same pixel. Team
  // spawn happens before input is enabled, but still needs a valid ray.
  const sightRestX=.5,sightRestY=.36,aimHoldSeconds=2;
  function setSight(x=sightRestX,y=sightRestY){
    level.sightX=x;level.sightY=y;
    level.aimUntil=x===sightRestX&&y===sightRestY?0:level.time+aimHoldSeconds;
    sight.style.left=x*100+"%";sight.style.top=y*100+"%";
  }
  function centerAim(){
    if(level?.aimUntil&&!level.drag)setSight();
  }
  function aimAt(x,y){
    if(!canAim()||level.drag)return;
    const u=x/innerWidth,v=y/innerHeight;
    // Ignore stray edge taps but preserve exact taps on a visible enemy
    // high on a platform. Never snap to a neighbouring target.
    if(u<.08||u>.92||v<.21||v>.66){
      if(u<.02||u>.98||v<.02||v>.98||!sightRay(level,false,u,v)){centerAim();return}
    }
    setSight(u,v);
  }
  function resetSight(){
    if(level?.trial||level?.unarmed){sight.hidden=true;return}
    setSight();
    sight.classList.remove("onTarget","impact");
    sight.hidden=level.waiting;
  }
  // Tap the scene to set a point, or drag on the fire key to adjust the
  // reticle without moving the camera or stealing the movement pointer.
  const fireButton=$("btnAction");
  function beginAim(e){
    if(e.button!==0||!canAim()||level.drag)return;
    ensureAudio();
    // Leave a short window for the original drag-and-release single shot.
    const drag=level.drag={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==="touch",
      repeatAt:level.time+.15,repeating:false};
    try{
      fireButton.setPointerCapture(e.pointerId);
      drag.captured=fireButton.hasPointerCapture(e.pointerId);
    }catch{}
    sight.classList.add("adjusting");
  }
  function cancelAim(){
    if(level)level.drag=null;
    sight.classList.remove("adjusting");
  }
  function dragAim(e){
    const a=level?.drag;
    if(!a||a.id!==e.pointerId)return;
    const dx=e.clientX-a.x,dy=e.clientY-a.y;
    if(dx*dx+dy*dy>16||a.moved){
      a.moved=true;
      // Consume even the clamped part of a drag so reversing direction
      // immediately moves the sight back, without a dead zone.
      setSight(clamp(level.sightX+dx/innerWidth,.14,.86),clamp(level.sightY+dy/innerHeight,.22,.64));
      a.x=e.clientX;a.y=e.clientY;
    }
  }
  fireButton.addEventListener("pointermove",dragAim);
  // Capture is best effort in mobile webviews. Listen before the release
  // target can consume the event, but only for the finger that began aiming.
  window.addEventListener("pointerup",e=>{
    if(!level?.drag||e.pointerId!==level.drag.id)return;
    const single=!level.drag.repeating;
    dragAim(e);cancelAim();
    if(single)fire();
  },true);
  for(const event of ["pointercancel","lostpointercapture"])
    window.addEventListener(event,e=>{if(e.pointerId===level?.drag?.id)cancelAim()},true);
  // Touch targets stay at the point of origin, even when dragging off the
  // button. A remaining joystick finger must not keep the gun firing.
  function checkFireTouches(e){
    const drag=level?.drag;
    if(!drag?.touch)return;
    for(let i=0;i<e.touches.length;i++)if(fireButton.contains(e.touches[i].target))return;
    if(e.type==="touchcancel"||drag.repeating)cancelAim();
    else drag.ended=true; // Allow a normal tap's pointerup before the next tick.
  }
  for(const event of ["touchend","touchcancel"])
    window.addEventListener(event,checkFireTouches,{capture:true,passive:true});
  window.addEventListener("blur",cancelAim);
  window.addEventListener("pagehide",cancelAim);
  function heldFire(r){
    const drag=r.drag;
    if(drag&&(drag.ended||drag.captured&&!fireButton.hasPointerCapture(drag.id))){
      cancelAim();
      return;
    }
    if(drag&&r.time>=drag.repeatAt){
      const first=!drag.repeating;
      drag.repeating=true;
      if(first||r.ammo||r.boss?.active)fire();
    }else if(keys.e&&(r.ammo||r.boss?.active))fire();
  }

  // Slab intersection returns the entry distance, or Infinity on a miss.
  // The same solid faces used for landing stop both the sight and the shot.
  function rayBox(o,d,x1,x2,y1,y2,z1,z2){
    let lo=0,hi=Infinity;
    if(Math.abs(d.x)<1e-8){if(o.x<x1||o.x>x2)return Infinity}
    else{
      const a=(x1-o.x)/d.x,b=(x2-o.x)/d.x;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      if(lo>hi)return Infinity;
    }
    if(Math.abs(d.z)<1e-8){if(o.z<z1||o.z>z2)return Infinity}
    else{
      const a=(z1-o.z)/d.z,b=(z2-o.z)/d.z;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      if(lo>hi)return Infinity;
    }
    if(Math.abs(d.y)<1e-8){if(o.y<y1||o.y>y2)return Infinity}
    else{
      const a=(y1-o.y)/d.y,b=(y2-o.y)/d.y;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
    }
    return lo<=hi?lo:Infinity;
  }
  function coverLimit(o,d,max,skipBefore=0){
    for(const b of MESH_COLLIDERS){
      const t=rayBox(o,d,b.minX,b.maxX,b.minY,b.maxY,b.minZ,b.maxZ);
      if(t>=skipBefore&&t<max)max=t;
    }
    return max;
  }
  const starOrigin=new THREE.Vector3(),starDirection=new THREE.Vector3();
  function clearStarPath(p,target){
    const o=starOrigin.copy(p);o.y+=BODY_CENTER;
    const d=starDirection.subVectors(target,o),distance=d.length();
    return distance<=.45||coverLimit(o,d.normalize(),distance)>=distance-.05;
  }
  function ghostDistance(o,d,p){
    return rayBox(o,d,p.x-.18,p.x+.18,p.y+.012,p.y+.53,p.z-.18,p.z+.18);
  }
  function bossDistance(o,d,b){
    const p=b.obj.position;
    return rayBox(o,d,p.x-.58,p.x+.58,p.y+.075,p.y+1.42-.38*(b.tuck||0),p.z-.52,p.z+.52);
  }
  // A pixel selects a ray, never a monster. Retain the exact point under
  // that pixel, including its lateral offset, so a moving enemy can dodge.
  function sightRay(r,launch=false,u=r.sightX,v=r.sightY){
    camera.updateMatrixWorld();
    const o=camera.position;
    const d=rayVector.set(u*2-1,1-v*2,.5).unproject(camera).sub(o).normalize();
    let depth=o.distanceTo(playerPos)+shotRange,hit=null;
    if(r.boss?.active){
      const t=bossDistance(o,d,r.boss);
      if(t<depth){depth=t;hit=r.boss}
    }
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const t=ghostDistance(o,d,f.obj.position);
      if(t<depth){depth=t;hit=f}
    }
    // Scenery between the follow camera and the avatar can fade out.
    // Only clip the sights from the player onward. Ballistics always test the full path.
    const near=Math.max(0,Math.min(depth-.1,aimVector.subVectors(playerPos,o).dot(d)-.45));
    const limit=coverLimit(o,d,depth,near);
    // Converge the offset barrel at the depth of the aimed surface's
    // mid-plane, still on the exact pixel ray. Aiming at the front edge
    // alone makes side shots skim past a retreating patrol.
    let focus=limit;
    if(hit&&limit===depth){
      const center=aimVector.copy(hit.obj.position);
      center.y+=hit===r.boss ? .75-.19*(hit.tuck||0) : .27;
      focus=Math.max(depth,center.sub(o).dot(d));
    }
    aimPoint.copy(o).addScaledVector(d,focus);
    if(!launch&&(limit<depth||!hit))return false;
    const barrel=HomeRunArt.sightPose(player,r.muzzle,aimPoint,projected);
    if(launch)return;
    const length=aimVector.subVectors(aimPoint,barrel).length();
    return length<=shotRange&&!blockedMuzzle(barrel)&&coverLimit(barrel,aimVector.normalize(),length)>=length-.001;
  }
  function refreshSight(r){
    if(r.loss||r.pole||r.flagFlight){
      sight.hidden=true;
      return;
    }
    sight.hidden=false;
    const onTarget=!!(r.ammo||r.boss?.active)&&sightRay(r);
    if(r.ready!==onTarget){
      r.ready=onTarget;
      sight.classList.toggle("onTarget",onTarget);
      $("btnAction").classList.toggle("lockedOn",onTarget);
    }
    sight.classList.toggle("impact",r.time<r.hitUntil);
  }
  // The weapon is cosmetic. Restore the underlying pose before movement so
  // the long nozzle never enlarges the body box used to test walls or ledges.
  function releaseArm(r){
    if(r.holding){
      player.armL.quaternion.copy(r.freeArm);
      r.holding=false;
    }
    r.blaster.visible=false;
  }
  function holdBlaster(r){
    if(r.trial||r.unarmed){r.blaster.visible=false;return}
    const gun=r.blaster,arm=player.armL;
    gun.visible=true;
    const elapsed=r.time-r.firedAt;
    const kick=r.reduced?0:Math.max(0,1-elapsed/.155)**2;
    r.flash.visible=elapsed<.08&&!r.reduced;
    if(r.flash.visible)r.flash.scale.setScalar(.62+elapsed*10);
    const firing=elapsed<HomeRunArt.fireHold;
    if(G.climb&&!firing){
      // Sling it diagonally across the back while both hands are on the wall.
      if(gun.parent!==player.group)player.group.add(gun);
      gun.position.set(.17,.58,player.body.position.z-.32);
      gun.rotation.set(0,-Math.PI/2,-.75,"ZXY");
      return;
    }
    if(gun.parent!==arm)arm.add(gun);
    if(!r.holding)r.freeArm.copy(arm.quaternion);
    r.holding=true;
    if(firing){
      HomeRunArt.firePose(player,gun,r.firePitch,kick*Math.min(1,elapsed/.035));
      return;
    }
    const sway=G.moving&&G.grounded?Math.sin(walkPhase)*.078:0;
    arm.rotation.set(-1.11+sway-kick*.17,0,-.47);
    const style=player.style==="X";
    gun.position.set(0,style?-.32:-.49,0);
    // The grip follows the hand, while the barrel stays level through a stride.
    gun.quaternion.copy(arm.quaternion).invert();
    r.gunAngles.set(-.08+sway*.35-kick*.23,-.28,0,"YXZ");
    gun.quaternion.multiply(r.gunRotation.setFromEuler(r.gunAngles));
  }
  function equip(r){
    const b=$("btnAction");
    r.oldButton={nodes:[...b.childNodes],className:b.className,display:b.style.display};
    b.style.display="flex";
    b.className="";
    b.innerHTML='<svg aria-hidden="true" viewBox="0 0 82 44"><path fill="#152955" d="M14 16h50v13H33l-4 12H13l5-15Z"/><path fill="#46dfff" d="M20 26h10l-3 12H17Z"/><rect x="5" y="9" width="56" height="17" rx="6" fill="#fff"/><rect x="8" y="2" width="34" height="12" rx="6" fill="#33e5ff" stroke="#fcffd9" stroke-width="2"/><rect x="3" y="5" width="7" height="9" rx="2" fill="#ff8624"/><path fill="#1473e7" d="M11 14h44v8H11zM56 9h14v17H56z"/><path stroke="#ffd960" stroke-width="4" d="M24 15l-4 6m12-6-4 6"/><rect x="64" y="7" width="12" height="21" rx="3" fill="#ff861d"/><path stroke="#ffdc61" stroke-width="4" d="M74 9v17"/></svg><b>發射</b><small></small>';
    r.counter=b.lastElementChild;
    showAmmo(r);
  }
  function refillAmmo(r){
    r.ammo+=r.explore?waterRefill:roundsPerRefill;
    showAmmo(r);
  }
  function showAmmo(r){
    // Anyone reaching the arena can keep fighting even after the last
    // can is gone or when a teammate took every refill.
    const freeShot=!r.ammo&&r.boss?.active;
    r.counter.textContent=freeShot?"魔王戰":r.ammo+" 發";
    r.counter.previousElementSibling.textContent=r.ammo?"連發":"發射";
    const button=$("btnAction");
    button.classList.toggle("empty",!r.ammo&&!freeShot);
    button.classList.toggle("runLow",r.ammo>0&&r.ammo<=5);
  }
  function supplies(r){
    r.blaster=HomeRunArt.blaster();
    const box=r.explore?null:HomeRunArt.ammo();box?.scale.setScalar(.78);
    // Float the first refill clear of the avatar's head without moving its trigger.
    r.pickups=r.ammoSpots.map(([x,y,z],i)=>{
      if(r.explore){
        const kind=r.powerKinds[i],obj=add(HomeRunArt.pickupModel(kind,r.blaster),x,y,z);
        obj.rotation.set(-.24,camYawSm,0,"YXZ");
        const lift=restOnSurface(obj,y);
        return {kind,obj,y,lift};
      }
      const hover=y+(i===0 ? .62 : .46);
      return {obj:add(i?box.clone():box,x,hover,z),y:y+.40,hover};
    });
    r.muzzle=r.blaster.getObjectByName("nozzle");
    r.freeArm=new THREE.Quaternion();
    r.gunRotation=new THREE.Quaternion();
    r.gunAngles=new THREE.Euler();
    r.firedAt=-1;
    r.flash=new THREE.Mesh(new THREE.TorusGeometry(.175,.028,6,18),
      new THREE.MeshBasicMaterial({color:0xa3ffff,toneMapped:false}));
    r.flash.visible=false;r.muzzle.add(r.flash);
    // The shot interval exceeds the flight time, so all shots reuse one mesh.
    r.bolt=add(HomeRunArt.waterBolt(),0,0,0);r.bolt.visible=false;
    r.ready=null;
  }
  function faceShot(r){
    playerFace=r.fireYaw;
    player.group.rotation.set(0,playerFace,0);
  }
  function fire(){
    const r=level;
    if(!canAim()||r.time<r.fireAt)return false;
    if(!r.ammo&&!r.boss?.active){
      voice.say("empty");
      tip(r.explore?"撿水槍補 "+waterRefill+" 發":"撿藍色閃電罐，"+ammoReward,1.4);
      tone(220,82,.05,"triangle",.12);
      return false;
    }
    // Freeze the pixel first. Turn the model before sampling its nozzle,
    // including when the gun was slung on the back during a climb.
    sightRay(r,true);
    r.firedAt=r.time;
    if(r.aimUntil)r.aimUntil=r.time+aimHoldSeconds;
    r.firePitch=projected.pitch;
    r.fireYaw=projected.yaw;
    faceShot(r);
    holdBlaster(r);
    const from=r.muzzle.getWorldPosition(new THREE.Vector3());
    // A wall closer than the muzzle must never reverse the projectile.
    const dir=r.muzzle.getWorldDirection(new THREE.Vector3());
    // Also test the short segment from the shoulder. A muzzle sticking
    // through a wall must not start the shot on the far side.
    const blocked=blockedMuzzle(from);
    r.fireAt=r.time+(r.ammo ? .18 : .34);
    r.bolt.position.copy(from);r.bolt.lookAt(aimVector.copy(from).add(dir));r.bolt.visible=true;
    r.shots.push({from,dir,blocked,start:r.time,travel:0});
    // Charge the shooter once at launch, even if the shot misses or hits a wall.
    if(r.ammo>0){
      r.ammo--;
      showAmmo(r);
    }
    if(!blocked)r.team?.shoot(from,dir);
    combatSound("shot1",null,.40,1.12);
    tone(1080,190,.105,"triangle",.075);
    return true;
  }
  // Touch feedback is local. In a team, only the desk can award the item.
  function pickup(r,kind,index){
    if(!r.team)return resolvePickup(kind,index,true);
    (kind==="bonus"?r.bonus:(kind==="star"?r.items:r.pickups)[index]).obj.visible=false;
    r.team.take(kind,index);
  }
  function guideToExit(r){
    r.seekingKeys=true;
    keyGuide(r);
    setGuide(r,true);
  }
  function resolvePickup(kind,index,mine){
    const r=level;
    if(kind==="key"){
      if(!r?.sharedKeys||!Number.isInteger(index))return;
      const state=r.journey,key=state.keys[index];
      if(!key||key.taken)return;
      key.taken=true;
      key.pending=false;
      if(r.assist&&r.team.room?.phase==="loading"){
        key.obj.visible=false;
        state.count++;
        state.refreshKeys?.();
        keyProgress(r);
        return;
      }
      state.unlock(key);
      keyProgress(r);
      state.message=state.count===3?r.bossGate?"全隊鑰匙 3/3！合力擊敗"+r.boss.name+"開啟密道":"全隊鑰匙 3/3！密道已開啟\n一人站進光圈，全隊過關！":
        (mine?"你":"隊友")+"找到"+state.token+"！全隊還缺 "+(3-state.count)+" 把鑰匙";
      return;
    }
    const item=kind==="bonus"?r.bonus:kind==="star"?r.items[index]:r.pickups[index];
    if(!item||item.taken)return;
    item.taken=true;
    if(r.assistOwner&&kind==="ammo")item.mine=mine;
    item.obj.visible=false;
    if(r.explore){
      if(kind==="star"){
        if(r.sharedKeys&&r.waiting&&!r.fallen&&!r.gateClear){
          // A same-stage retry replays the team's prior star claims while
          // loading. They do not count towards a second life bonus.
          r.stars++;
          if(r.assistOwner)r.restoredStars=r.stars;
          hud();
          return;
        }
        burst(item.obj.position.clone(),gold,index<20?11:6,.74);
        collect(r,mine);
        if(r.enhanced&&!r.waiting&&r.stars===10)voice.say(r.goal>20||r.branch?"ten":"half");
        r.nextRoute=0;
        $("starGuide").classList.remove("guideReady");
        if(!r.trail.visible)r.remindAt=r.time+15;
        if(r.stars===r.goal){
          if(r.gateRun){
            guideToExit(r);
            const missing=3-r.journey.count;
            if(r.goal<=20&&!huntingBoss(r))voice.say(missing?"findKeys":"guideGate");
            tip(r.goal+" 星集滿！"+(missing?"還缺「"+r.journey.token+"」× "+missing:huntingBoss(r)?"擊敗魔王開啟密道":"跟著箭頭站進光圈過關"),2.5);
          }else if(!r.team)finish(true);
        }else if(mine&&r.streak>=3)tip("★ "+r.streak+" 連吃！　還有 "+(r.goal-r.stars)+" 顆",1.1);
        else if(mine||!(r.time-r.lastStarAt<1.35))tip((mine?"★ ":"隊友找到 ")+r.spots[index][0]+"　還有 "+(r.goal-r.stars)+" 顆",1.25);
      }else if(mine||item.kind==="freeze"){
        if(mine&&kind==="bonus"){r.treasure=true;voice.say("chest")}
        grantPower(r,item.kind,kind==="bonus");
        if(mine&&item.kind==="life")voice.say("life");
      }
      return;
    }
    if(kind==="bonus"){
      item.beacon.visible=false;
      if(mine)grantSecret(r,item);
      return;
    }
    if(!mine)return;
    if(kind==="star"){
      burst(item.obj.position.clone(),gold,11,.74);
      collect(r);
    }else{
      refillAmmo(r);
      burst(item.obj.position.clone(),aqua,10,.8);
      if(pickupCue(r)){
        tone(360,680,.07,"triangle",.16);
        tone(710,1330,.12,"sine",.14,.065);
      }
      if(r.tip<1||r.number<=2)tip(ammoReward+"，按住可連射",1.8);
    }
  }
  function updateAmmo(r,p){
    for(const [index,{obj,y,hover,lift}] of r.pickups.entries()){
      if(!obj.visible)continue;
      if(r.explore){
        if(r.enhanced)obj.scale.setScalar(clamp(obj.position.distanceTo(camera.position)/1.85,.12,1));
        obj.rotation.y=camYawSm+(r.reduced?0:.35*Math.sin(r.time*2+index));
        obj.position.y=y+lift*obj.scale.y;
        if(Math.hypot(p.x-obj.position.x,p.z-obj.position.z)>pickupReach||Math.abs(p.y-y)>.54)continue;
      }else{
        obj.position.y=hover+(r.reduced?0:.041*Math.sin(r.time*3));
        obj.quaternion.copy(camera.quaternion);
        obj.rotateX(.29);
        if(!r.reduced)obj.rotateY(.35*Math.sin(r.time*2+index));
        if(Math.hypot(p.x-obj.position.x,p.z-obj.position.z)>.51||Math.abs(p.y+.4-y)>.98)continue;
      }
      pickup(r,"ammo",index);
    }
    const shot=r.shots[0];
    if(!shot)return;
    // Sweep the whole segment travelled since the last frame. Direction
    // is immutable after launch and impact is resolved at the first solid.
    const {from,dir,travel}=shot;
    const end=Math.min(shotRange,(r.time-shot.start)*48);
    const pos=r.bolt.position;
    let distance=shot.blocked?0:coverLimit(pos,dir,Infinity),victim=null;
    if(r.boss?.active){
      const t=bossDistance(pos,dir,r.boss);
      if(t<distance){distance=t;victim=r.boss}
    }
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const t=ghostDistance(pos,dir,f.obj.position);
      if(t<distance){distance=t;victim=f}
    }
    shot.travel=Math.min(end,travel+distance);
    pos.copy(from).addScaledVector(dir,shot.travel);
    if(travel+distance>end&&end<shotRange)return;
    r.bolt.visible=false;r.shots.pop();
    if(travel+distance>end)return;
    const hit=pos.clone();
    if(!victim){
      burst(hit,aqua,6,.42);
      combatSound("splash",hit,.23,1.1);
      return;
    }
    r.hitUntil=r.time+.15;
    if(victim===r.boss){
      burst(hit,aqua,8,.72);combatSound("splash",hit,.28,.9);
      if(r.team)r.team.bossHit();
      else resolveBoss(victim.hp-1);
      return;
    }
    if(crackArmor(r,victim))return;
    victim.obj.visible=false;r.shotKills++;
    voice.say("pop");
    r.team?.kill(r.foes.indexOf(victim));
    pulse(r,victim.obj.position,0xffca48);
    burst(hit,aqua,18,1.3);burst(hit,gold,8,.8);
    combatSound("pop",hit,.50,1.15);
    tone(740,185,.12,"sine",.11);
  }
  function landing(r,dt){
    const bounced=spring(r);
    for(const pad of r.pads)if(pad.pressed!=null){
      const elapsed=r.time-pad.pressed;
      pad.obj.scale.y=bounceScale(elapsed);
      if(elapsed>=.32)pad.pressed=null;
    }
    if(bounced){r.airTime=0;return}
    if(!G.grounded&&!G.climb){
      r.airTime+=dt;
      return;
    }
    if(r.airTime>.20&&!G.climb){
      const weight=Math.min(.12,.046+r.airTime*.06);
      if(!window.DetailAudio?.cue?.("land",weight/.12)){
        const hz=[0,155,230,126,88,190,110,260,210,95,240,165,272,194,142,120,172,214,152,133][r.difficulty];
        tone(hz,hz*.44,.093,"triangle",weight);
        tone(hz*2.18,hz*.71,.044,"sine",weight*.46,.021);
      }
    }
    r.airTime=0;
  }
  // One visible, dodgeable red shot per runner, even if several shooters
  // have a clear line. A fixed floor ring marks the target before launch.
  function makeEnemyShot(){
    function mesh(geometry,color){
      const m=add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,toneMapped:false})),0,0,0);
      m.visible=false;
      return m;
    }
    const mark=mesh(new THREE.RingGeometry(.25,.32,24),0xff2e39);
    mark.rotation.x=-Math.PI/2;
    const ball=mesh(new THREE.SphereGeometry(.106,12,8),0xff3018);
    const halo=new THREE.Mesh(new THREE.SphereGeometry(.137,12,8),
      new THREE.MeshBasicMaterial({color:0xffcc44,side:THREE.BackSide,toneMapped:false}));
    ball.add(halo);
    return {mark,ball,target:new THREE.Vector3(),dir:new THREE.Vector3(),ready:0};
  }
  function clearEnemyShot(s){
    s.owner=null;s.mark.visible=s.ball.visible=false;
  }
  function enemyFire(r,dt){
    const s=r.enemyShot,p=playerPos;
    if(!s)return;
    if(r.immunity||r.waiting||r.flagFlight||r.pole||r.fallen||r.loss||r.boss?.active){
      clearEnemyShot(s);
      return;
    }
    const {mark,ball,target,dir}=s,pos=ball.position;
    if(!s.owner){
      if(r.time<s.ready||!G.grounded||G.climb)return;
      s.ready=r.time+.20;
      const [x,y,z]=r.checkpoint;
      if(Math.abs(y-p.y)<.1&&Math.hypot(p.x-x,p.z-z)<.50)return;
      for(const f of r.foes){
        if(f.kind!=="fire"||!f.obj.visible)continue;
        pos.copy(f.obj.position);pos.y+=.34;
        target.copy(p);target.y+=BODY_HEIGHT*.46;
        const span=dir.subVectors(target,pos).length();
        if(span<1||span>4.1||Math.abs(dir.y)>1.12||coverLimit(pos,dir.normalize(),span)<span)continue;
        s.owner=f;
        s.windup=1.13-(r.difficulty-13)*.045;
        s.launch=r.time+s.windup;
        mark.position.copy(p);mark.position.y+=.035;
        mark.visible=ball.visible=true;
        tone(470,810,.16,"sine",.10);
        if(!r.shown.has("redShot")&&r.tip<=0){
          tip("紅圈鎖定！跳開或射倒紅鬼",1.4);
          r.shown.add("redShot");
        }
        break;
      }
      if(!s.owner)return;
    }
    if(!s.owner.obj.visible){
      clearEnemyShot(s);
      s.ready=r.time+.85;
      return;
    }
    if(mark.visible){
      pos.copy(s.owner.obj.position);pos.y+=.63;
      const left=Math.max(0,s.launch-r.time)/s.windup;
      mark.scale.setScalar(1+left*.75);
      ball.scale.setScalar(1-left*.65);
      if(left>0)return;
      mark.visible=false;
      pos.y-=.29;
      // Lock on to the old position, never home in on a moving player.
      s.remaining=dir.subVectors(target,pos).length()+.8;
      dir.normalize();
      s.ready=r.time+3.20-(r.difficulty-13)*.1;
      tone(680,190,.11,"triangle",.12);
    }
    const step=Math.min(s.remaining,dt*(2.9+.10*(r.difficulty-13)));
    const solid=coverLimit(pos,dir,Infinity);
    const hit=rayBox(pos,dir,p.x-.21,p.x+.21,p.y-.06,p.y+BODY_HEIGHT+.06,p.z-.21,p.z+.21);
    if(hit<solid&&hit<=step){
      clearEnemyShot(s);
      lose(r,pos);
      return;
    }
    s.remaining-=step;
    pos.addScaledVector(dir,Math.min(solid,step));
    if(solid<=step||s.remaining<=0){
      clearEnemyShot(s);
      burst(pos.clone(),[0xff5522,0xffe48f],5,.40);
    }
  }
  function enemies(r,dt){
    if(r.explore)return RoamGhosts.tick(r,dt);
    const p=playerPos;
    r.immunity=Math.max(0,r.immunity-dt);
    const pace=1.9+.12*Math.max(0,r.difficulty-2);
    const time=r.team?r.team.clock:r.time;
    const sweep=Math.sin(time*pace),float=.02*Math.sin(time*3),turn=.40*Math.cos(time*1.9);
    let nearest=null,range=2.8;
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const pos=f.obj.position;
      // At home the kitchen aisle is longer than the entry. Use different
      // patrol periods so all three ghosts don't rush past at the same time.
      const phase=r.explore?time*1.55/f.range+f.z:0;
      pos[f.axis]=f[f.axis]+(r.explore?Math.sin(phase):sweep)*f.range;
      pos.y=f.y+float;
      f.obj.rotation.y=r.explore?(f.axis==="x"?Math.PI/2:0)+(Math.cos(phase)<0?Math.PI:0):turn;
      if(f.kind==="hop"){
        // A short ballistic arc followed by a rest, so players can time a stomp.
        const phase=(time*(.52+.012*r.difficulty)+.17*f.x+.09*f.z+12)%1;
        const u=Math.min(1,phase/.54);
        pos.y=f.y+1.84*u*(1-u);
      }else if(f.kind==="fly"){
        pos.y=f.y+.43+.31*Math.sin(time*2.4+f.z);
        const flap=r.reduced ? .48:.50+.45*Math.sin(time*9);
        f.fins[0].rotation.z=-flap;f.fins[1].rotation.z=flap;
      }else if(f.kind==="dash"){
        // Accelerate through the middle of the lane, without leaving its
        // ledge. In co-op the burst uses one shared patrol clock for all.
        const alert=r.team?1:clamp((3.8-p.distanceTo(pos))*.5,0,1);
        const rush=Math.tanh(2.2*sweep)/Math.tanh(2.2);
        pos[f.axis]=f[f.axis]+f.range*(sweep+alert*(rush-sweep));
        if(!r.reduced)f.obj.rotation.z=-.24*alert*Math.cos(time*pace);
      }else if(f.armored){
        f.bands[0].visible=f.cracked<2;
        f.bands[1].visible=f.cracked<1;
        // At 30 fps a descending foot can be inside the robe on contact.
        // Allow the rebound to clear this ghost without a second collision.
        if(r.time<f.stompUntil)continue;
      }
      if(r.waiting)continue;
      const distance=Math.hypot(p.x-pos.x,p.z-pos.z);
      if(distance<range&&Math.abs(p.y-pos.y)<.52&&r.time>=r.warningAt&&!r.immunity){
        nearest=pos;range=distance;
      }
      if(distance>stompReach||p.y+BODY_HEIGHT<pos.y+.04)continue;
      const top=pos.y+.59;
      if(p.y>top)continue;
      if(!G.climb&&G.vy<=0&&r.prevY>=top-.16){
        const armored=crackArmor(r,f);
        if(armored)f.stompUntil=r.time+.20;
        else{
          f.obj.visible=false;r.stomps++;
          r.team?.kill(r.foes.indexOf(f));
          voice.say("stomp");
        }
        G.vy=3.18;G.airJump=true;G.grounded=false;
        pulse(r,pos,0x66faff);
        burst(pos.clone(),aqua,16,1);
        nearest=null;range=0;
        if(!window.DetailAudio?.cue?.("stomp",1))sfxPop();
        tip(armored?"護甲剩 "+(2-f.cracked)+" 層":"踩到小鬼！",1.1);
      }else if(distance<=ghostContact&&!r.immunity&&r.heroIndex!==3){
        lose(r,pos);return;
      }
    }
    enemyFire(r,dt);
    if(r.loss)return;
    if(nearest){
      r.warningAt=r.time+2.8;
      if(!window.DetailAudio?.cue?.("danger",1-range/2.8,nearest)){
        tone(365,570,.11,"sine",.085);tone(540,285,.13,"sine",.065,.09);
      }
    }
  }
  function guide(r,p){
    if(r.trial){
      if(p.z<9&&p.z>5&&!r.shown.has("tube")){
        r.shown.add("tube");tip("上方走風道，下方踩跳床",2.2);
      }
      return;
    }
    let msg="";
    if(r.native)return;
    if(r.office)msg=p.z< -27.5&&p.x> -2.1?"跳落金圈，彈起後推向旗桿":officeHint(p);
    else if(p.z>17.4&&p.x>5)msg="從平底鍋跳上藍書，抄近路上樓梯";
    else if(p.z>17.97&&p.z<21.14)msg="順著書本到餐桌存檔";
    else if(p.z>4&&p.z<7&&p.x< -2)msg="左邊玄關有星星，直走再右轉到客廳";
    else if(p.x>7.2&&p.z> -2.3&&p.z<4.5)msg="跟著左箭頭，走過彩色書本";
    else if(p.x>8&&p.z>=4.5)msg="沿箭頭下樓，走到綠色平台";
    else if(p.z<1.4&&p.z> -1.4&&p.x< -2)msg="往右過地毯，跳上紅色書本";
    else if(p.z>-1.8&&p.z<1.5&&p.x>4.8)msg="跳落床面，彈起後往前推到藍色積木";
    else if(p.z< -4.45&&p.z>-7.42&&p.x>4.6)msg="往左過橋，跳過或踩到小鬼";
    else if(p.z< -7.6&&p.z> -10.35)msg="等移動平台靠近，再跳上去";
    else if(p.z< -13.6&&p.z> -16.4&&p.x>5.12)msg="靠近高牆，按「爬」再向上推";
    else if(p.z< -16.75&&p.z> -19.4&&p.x< -2.1)msg="往右跳到茶几，穿過書堆到沙發";
    else if(p.z< -18&&p.z> -23.1&&p.y<2&&p.x>0)msg="沿著茶几，跳上沙發前的紫色書";
    else if(p.z< -25&&p.y<2.7)msg="往右上紅書，貼著靠墊按「爬」";
    else if(p.z< -28.55&&p.y<4.9)msg="沿著沙發椅背向左跳到旗桿";
    else if(p.z< -21.75&&p.x>4.95)msg="往左跳過書本，再往窗邊跑";
    else if(p.z< -21.75&&p.x<2.1)msg="跳落金圈，彈起後推向旗桿";
    if(msg&&!r.shown.has(msg)){r.shown.add(msg);tip(msg,2.4)}
  }
  // The landing point sets the impulse. Steering and pole contact stay manual.
  const takeoffRadius=2.55,standOff=.45,poleReach=.34,gravity=9.8;
  function buildFinishPad(r){
    // Direction of travel on the last platform, and available runway. Keep
    // short pads completely on their roof, with the runner facing the pole.
    const lanes=[null,[0,-1],[0,-1],[-1,0],[0,-1],[0,1,1.47],[0,-1,1.37],
      [0,-1],[-1,0],[-1,0,1.37],[0,1],[1,0],[1,0,1.62],[0,-1,1.30],
      [0,1,1.76],[-1,0],[0,1],[1,0],[0,1],[-1,0]];
    const [dx,dz,distance=2.02]=r.clockWorld?[0,-1]:lanes[r.difficulty];
    const g=r.arch.position,x=g.x-distance*dx,z=g.z-distance*dz;
    const obj=add(HomeRunArt.finishPad(),x,g.y+.004,z);
    obj.rotation.y=Math.atan2(-dx,-dz);
    r.finishPad={x,y:g.y,z,obj,r:.48,distance};
  }
  function atFinish(r){
    if(!r||r.explore||r.boss?.hp||r.pole||r.loss||r.waiting||G.phase!=="play")return false;
    const g=r.arch.position,p=playerPos;
    return Math.abs(p.y-g.y)<.11&&Math.hypot(g.x-p.x,g.z-p.z)<=takeoffRadius;
  }
  function padOffset(r){
    const pad=r.finishPad;
    return Math.hypot(playerPos.x-pad.x,playerPos.z-pad.z);
  }
  function approachPole(r){
    const pad=r.finishPad;
    if(!atFinish(r)||!G.grounded||G.climb){
      r.poleStop=null;
      if(!r.flagFlight?.spring)pad.obj.scale.y=1;
      return;
    }
    const g=r.arch.position,p=playerPos;
    const dx=p.x-g.x,dz=p.z-g.z,d=Math.hypot(dx,dz);
    // Don't walk through the mast or score by pushing against it.
    if(d<standOff){
      if(!r.poleStop)r.poleStop=d>0?{x:dx*standOff/d,z:dz*standOff/d}:{x:0,z:standOff};
      p.x=g.x+r.poleStop.x;
      p.z=g.z+r.poleStop.z;
      player.group.position.copy(p);
    }else r.poleStop=null;
    const onMat=padOffset(r)<=pad.r;
    pad.obj.scale.y=onMat ? .54:1;
    if(onMat)player.group.position.y=pad.obj.position.y+.086*pad.obj.scale.y;
    if(!r.shown.has("takeoff")){
      r.shown.add("takeoff");
      tip("跳落金圈，彈起後推向旗桿",3.2);
    }
  }
  function poleAction(grab){
    const r=level;
    if(r?.pole||r?.flagFlight)return true;
    if(!atFinish(r)||G.climb||!G.grounded)return false;
    if(!grab)launchFlag(r,false);
    return true;
  }
  function launchFlag(r,spring){
    r.extraJump=false;
    const pad=r.finishPad,d=padOffset(r);
    const height=spring?lerp(3.70,1.95,clamp((d-.21)/(pad.r-.21),0,1)):.90;
    // On a short runway, soften horizontal stick movement during the
    // bounce. No steering or velocity is ever injected toward the pole.
    const speed=spring?(pad.distance-poleReach)/(2.02-poleReach):1;
    r.flagFlight={previous:playerPos.clone(),speed,spring,elapsed:0};
    if(spring)pad.obj.scale.y=bounceScale(0);
    r.poleStop=null;
    sight.hidden=true;
    r.ring.visible=r.shield.visible=r.pulse.visible=false;
    Object.assign(G,{grounded:false,vy:Math.sqrt(2*gravity*height),airVX:0,airVZ:0,jumpT:0,airJump:false,pose:0});
    releaseArm(r);
    r.shots.length=0;r.bolt.visible=false;
    r.bonusFor=0;
    $("runBonus").classList.remove("gained");
    $("runBonus").classList.add("jumping");
    tip("",0);
    burst(playerPos.clone(),spring?gold:aqua,spring?18:7,.75);
    if(spring)pulse(r,playerPos,0xffcf55);
    if(!spring||!window.DetailAudio?.cue?.("spring",height/3.70)){
      if(spring)tone(240,d<=.21?1140:770,.23,"sine",.14);
      sfxWhoosh();
    }
  }
  function flagPoints(height){
    return 500+100*Math.floor(45*clamp(height/poleHeight,0,1)+1e-6);
  }
  function checkFlag(r,dt){
    const jump=r.flagFlight,g=r.arch.position,p=playerPos,a=jump.previous;
    jump.elapsed+=dt;
    if(jump.spring)r.finishPad.obj.scale.y=bounceScale(jump.elapsed);
    // Sweep the actual movement segment against the shaft. The first
    // intersection wins even on the way down or during a slow frame.
    const x=a.x-g.x,z=a.z-g.z,dx=p.x-a.x,dz=p.z-a.z;
    const aa=dx*dx+dz*dz,b=x*dx+z*dz,c=x*x+z*z-poleReach*poleReach;
    const disc=b*b-aa*c;
    const hit=c<=0?0:aa>0&&disc>=0?(-b-Math.sqrt(disc))/aa:Infinity;
    const y=hit>=0&&hit<=1?lerp(a.y,p.y,hit)-g.y:-1;
    if(y>=0&&y<=poleHeight+.25){
      p.lerpVectors(a,p,hit);
      r.flagFlight=null;
      r.finishPad.obj.scale.y=1;
      r.pole={height:y};
      r.flagScore=flagPoints(y);
      player.group.position.copy(p);
      playerFace=player.group.rotation.y=Math.atan2(g.x-p.x,g.z-p.z);
      G.moving=G.airJump=G.grounded=player.jumping=false;
      moveVel.x=moveVel.z=G.airVX=G.airVZ=G.vy=0;
      r.shadow.visible=r.ring.visible=r.pulse.visible=false;
      player.armL.rotation.x=player.armR.rotation.x=-1.95;
      burst(p.clone(),gold,30,1.9);
      finish(true);
      return;
    }
    if(G.grounded){
      r.flagFlight=null;
      r.finishPad.obj.scale.y=1;
      bonusLabel();
      if(padOffset(r)>r.finishPad.r)tip("沒碰到旗桿，落地再試一次",1.6);
      return;
    }
    // Let the arms reach up on the bounce without changing the hit position.
    const lift=clamp(jump.elapsed*6,0,1)*clamp((p.y-g.y)*3,0,1);
    player.armL.rotation.set(-2.5*lift,0,-.32*lift);
    player.armR.rotation.set(-2.1*lift,0,.32*lift);
    player.legL.rotation.x=-.56*lift;
    player.legR.rotation.x=.46*lift;
    a.copy(p);
    const label=$("runBonus"),points=flagPoints(p.y-g.y);
    if(jump.preview!==points){
      jump.preview=points;
      label.textContent="碰桿可得 "+points+" 分";
      label.style.setProperty("--rise",(100*points/maxFlagScore)+"%");
    }
  }
  function tick(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    if(r.junction)return islandTick(r,dt);
    r.clockScene?.(playerPos.z,r.time);
    // Walking stays screen-relative. Hold only the facing through recoil,
    // before the co-op frame samples the runner's orientation.
    if(!r.pole&&!r.loss&&r.time-r.firedAt<HomeRunArt.fireHold)
      faceShot(r);
    if(r.team){
      // A runner must be able to jump off a crumbling deck, even at the team limit.
      r.onTimer=G.grounded&&!!r.decks?.some(s=>!s.amp&&s.obj.visible&&onDeck(s,playerPos.x,playerPos.y,playerPos.z));
      r.team.frame(dt);
      if(r.waiting){if(r.fallen){enemies(r,dt);drawStars(r)}return}
    }
    if(r.loss){advanceLoss(r,dt);return}
    r.time+=dt;
    if(r.enhanced&&!r.preview&&(!window.assetBoot?.requireDownloads||window.GameAssets?.narration)){
      if(!r.voiceIntro&&r.time>=.7){
        r.voiceIntro=r.time;
        if(r.bossGate&&gateReady(r))voice.say("guideGate");
        else if(huntingBoss(r))voice.say("boss");
        else if(r.bossGate&&r.journey.count)voice.say("key"+r.journey.count);
        else if(!r.gateRun||!r.journey.count)voice.say("map"+r.number);
      }
      if(!r.voiceGoal&&r.time>=7&&r.time-r.voiceIntro>=4){
        r.voiceGoal=true;
        if(r.gateRun){if(!r.journey.count)voice.say("route")}
        else if(r.team&&r.stars<10)voice.say(r.goal>20?"teamTrail":"team");
      }
    }
    if(r.aimUntil&&r.time>=r.aimUntil)centerAim();
    // Use the same reach and facing test as the climb button. Throttle the
    // hint so checking a dense map does not add another scan on each frame.
    if(!r.trial&&r.time>=(r.nextClimbHint||0)){
      r.nextClimbHint=r.time+.12;
      const wall=!G.climb&&!r.loss&&!r.pole&&!r.flagFlight&&!atFinish(r)&&findClimbTarget();
      const reachable=!!wall&&wall.top>playerPos.y+.65;
      $("btnClimb").classList.toggle("reachable",reachable);
      if(reachable&&!r.climbHint&&!(r.tip>0)){
        tip("貼牆按「爬」，搖桿往上推",1.8);
        r.climbHint=true;
      }
    }
    if(r.flagFlight){
      checkFlag(r,dt);
      if(r.pole)return;
    }
    if(r.bonusFor>0&&(r.bonusFor-=dt)<=0)bonusLabel();
    if(r.tip>0&&(r.tip-=dt)<=0)$("runTip").textContent="";
    if(r.ride){
      r.ring.visible=r.shadow.visible=false;
      updateEffects(r);
      return;
    }
    const p=playerPos;
    if(G.climb||G.grounded){r.floor=p.y;r.extraJump=false}
    if(r.explore)return exploreTick(r,p,dt);
    // A running jump can clear multiple stair risers. Let the normal
    // landing physics catch the player while a real step is underfoot.
    if(r.native?p.y<.10:p.y<.34||(p.y<r.floor-(r.trial?2.25:1.44)&&!r.stairLandings?.some(b=>
      p.y>=b.maxY&&p.x>=b.minX-.01&&p.x<=b.maxX+.01&&p.z>=b.minZ-.01&&p.z<=b.maxZ+.01))){
      lose(r);return;
    }
    landing(r,dt);updateAmmo(r,p);
    secretTick(r,p);
    for(const [i,s] of r.items.entries()){
      const m=s.obj;
      if(!m.visible)continue;
      m.position.y=s.y+.055*Math.sin(r.time*3+i);
      if(r.trial)m.rotation.set(0,Math.PI/2+.52*Math.sin(r.time*2+i),.08,"YXZ");
      else m.rotation.set(-.42,.6*Math.sin(r.time*2+i),0);
      m.scale.setScalar(1.91);
      const distance=Math.hypot(p.x-m.position.x,p.z-m.position.z);
      if(distance<=starReach(r)+1e-6&&p.y<=m.position.y+.65&&p.y+BODY_HEIGHT*1.55>=m.position.y-.35&&
        (!r.boosted||clearStarPath(p,m.position))){
        pickup(r,"star",i);
      }
    }
    const chest=r.chest.position;
    if(!r.treasure&&Math.hypot(p.x-chest.x,p.z-chest.z)<.64&&p.y>chest.y-.11&&p.y<chest.y+.91){
      r.treasure=true;
      const heal=r.lives<startingLives;
      if(heal)r.lives++;
      burst(r.chest.position.clone(),gold,20,1.3);hud();
      if(!window.DetailAudio?.cue?.("chest",1))sfxFound();
      tip(heal?"找到隱藏寶箱！+1 命":"找到隱藏寶箱！");
    }
    if(r.treasure)r.chest.userData.lid.rotation.x=Math.max(-1.3,r.chest.userData.lid.rotation.x-dt*5);
    guide(r,p);
    if(G.grounded&&!G.climb){
      for(let i=r.at;i<r.checks.length;i++){
        const [x,y,z]=r.checks[i];
        if(Math.abs(p.x-x)<1.32&&Math.abs(p.z-z)<1.27&&Math.abs(p.y-y)<.04){
          r.checkpoint=r.checks[i];r.at=i+1;
          pulse(r,p,0x79ffa2);
          burst(p.clone(),aqua,16,1.15);
          if(!recentPickupCue(r,.55)){
            tone(578,966,.25,"sine",.13);
            combatSound("shield",null,.16,1.18);
          }
          tip(r.hints[i],2.1);
          break;
        }
      }
    }
    enemies(r,dt);
    if(!r.loss&&r.boss)bossTick(r,p);
    if(r.loss||G.phase!=="play")return;
    if(!r.flagFlight){holdBlaster(r);heldFire(r)}
    updateEffects(r);
    approachPole(r);
    landingSpot(r,p);
  }
  function landingSpot(r,p){
    const floor=supportHeight(p.x,p.z,p.y+.05,true);
    r.shadow.visible=!G.climb&&(r.explore||floor>0);
    r.shadow.position.set(p.x,floor+.026,p.z);
    r.ring.position.copy(r.shadow.position);
    r.ring.visible=r.shadow.visible&&!G.grounded;
    r.prevY=p.y;
  }

  function trialView(r,p,dt){
    const a=r.follow,ratio=camera.aspect;
    const k=(1.51-player.head.position.y)/.23;
    r.scarf.position.y=-.21*k;r.scarf.scale.setScalar(k);
    r.tail.rotation.x=G.moving ? .24+.16*Math.sin(r.time*19) : -.6;
    if(!r.reduced&&G.moving&&G.grounded&&!r.ride&&!r.pole&&r.time>=r.nextPuff){
      const puff=r.dust[r.puffIndex++%r.dust.length];
      puff.visible=true;puff.position.copy(p);puff.userData.floor=p.y;puff.userData.at=r.time;r.nextPuff=r.time+.085;
    }
    for(const puff of r.dust)if(puff.visible){
      const t=(r.time-puff.userData.at)/.4;
      puff.visible=t<1;
      puff.position.y=puff.userData.floor+.07+.14*t;
      puff.scale.setScalar(.046+.064*Math.sin(t*Math.PI));
      puff.material.opacity=.81*(1-t);
    }
    // Frame a consistent stretch of the course in both phone orientations.
    // Look ahead along the course, without yawing when a player doubles back.
    const flag=p.z<-23.55&&p.x>.06;
    const vertical=Math.max(6.45,Math.min(14,6.9/ratio));
    const d=clamp(vertical*1.12,8,10.5),fov=Math.atan(vertical/(2*d))*360/Math.PI;
    const follow=1-Math.exp(-dt*10),ease=1-Math.exp(-dt*5);
    const lead=clamp(vertical*ratio*.145,.95,2.15);
    const cross=p.z<-12.6&&p.z>-18.7;
    a.dz+=((cross||flag?0:moveVel.z>.4?lead*.68:-lead)-a.dz)*ease;
    a.z+=(p.z+a.dz-a.z)*follow;
    a.x+=(p.x+(cross?clamp((1-p.x)*.48,-.5,1.5):0)-a.x)*follow;
    a.angle+=((flag ? .32 : cross ? .78 : r.ride ? .36 : .53)-a.angle)*ease;
    const y=flag?r.arch.position.y+1.66:r.floor+.52+clamp(p.y-r.floor,-.75,1.6)*.28;
    a.y+=(y-a.y)*(1-Math.exp(-dt*7));
    if(Math.abs(camera.fov-fov)>.001){camera.fov=fov;camera.updateProjectionMatrix()}
    camera.position.set(a.x+Math.cos(a.angle)*d,a.y+Math.sin(a.angle)*d,a.z);
    camera.lookAt(a.x,a.y,a.z);
    player.group.visible=true;player.group.scale.setScalar(HIDDEN_SCALE*1.55);
    if(fpHand)fpHand.visible=false;
  }
  // Lead turns while leaving the joystick screen-relative. Track the ground
  // more strongly than jump height, so takeoff and landing stay visible together.
  function view(dt){
    const r=level,p=playerPos;
    if(!r)return;
    if(r.junction)return islandView(r.junction);
    if(r.fallen&&r.team){r.team.watch(dt);return}
    if(r.loss||r.fallen)return;
    if(r.trial)return trialView(r,p,dt);
    if(r.explore){
      followView(dt);
      if(!r.unarmed)refreshSight(r);
      return;
    }
    const a=r.follow;
    let lead=p.z>-2?1:p.z>-8?-1:p.z>-12?0:p.z>-17?1:-1;
    if((p.z>-4.5&&(p.x>4.8||p.z<-1.8))||
       (p.z< -4.5&&p.z> -13.5&&p.x< -2.1&&p.x> -4.7)||
       (p.z< -13&&p.z> -22&&p.x>5.2)||(p.z< -21&&p.x<1.9))lead=0;
    if(p.z>1.4)lead=p.x>6&&p.z<4?-1:0;
    if(!r.office&&p.z< -16.7&&p.y<4.5)lead=p.z< -28.55?-1:p.z< -25&&p.x<5?1:p.z> -19.5&&p.x<1?1:0;
    const onStairs=!r.office&&!r.native&&p.x>7.2&&p.z>=-2.3&&p.z<17.1;
    const stairTurn=onStairs&&p.z<5.2;
    if(stairTurn)lead=-1;
    if(r.office)lead=officeLead(p);
    if(r.native)lead=0;
    const zoom=clamp(G.hideDistTarget/1.5,.52,1.4);
    const vf=53,wide=clamp(camera.aspect,.46,.78);
    const d=(r.native?clamp(3.55/wide,5.5,7.05):clamp(5.1/wide,7.1,10.3))*zoom;
    const dir=Math.abs(moveVel.x)>.72?Math.sign(moveVel.x):lead;
    // A swipe takes ownership of the camera until recenter or respawn.
    if(camYaw!==0||eyeTilt!==0)r.manual=true;
    const k=1-Math.exp(-dt*7);
    const nearFlag=!r.boss?.hp&&Math.hypot(p.x-r.arch.position.x,p.z-r.arch.position.z)<3.5&&p.y>=r.arch.position.y-.20;
    a.dx+=((r.manual?0:nearFlag ? .36 : stairTurn ? -1.35 : dir*.74)-a.dx)*k;
    a.dz+=((r.manual||nearFlag ? 0 : r.native ? clamp(moveVel.z*.38,-.83,.83) : lead===0 ? -1.24 : -.38)-a.dz)*k;
    const autoPitch=nearFlag ? .28 : r.number===9 ? .91 : r.native ? .69 : onStairs ? .81 : lead===0 ? .54 : .50;
    const pitch=r.manual?clamp(.68-eyeTilt,-.48,1.48):autoPitch;
    a.angle+=(pitch-a.angle)*k;
    const aimFlag=nearFlag&&!r.manual;
    // The warehouse column immediately behind the last container blocks
    // the normal orbit when aiming west. Stay on the player's side of it.
    const warehouseFight=r.number===8&&r.boss?.active;
    const distance=warehouseFight?Math.min(d,3.05):aimFlag?7.65*zoom:d;
    a.d+=(distance-a.d)*k;
    const floor=r.floor+clamp(p.y-r.floor,-.42,1.7)*.32;
    const targetY=aimFlag?r.arch.position.y+2.25:r.pole?p.y+.3:floor+(warehouseFight?1.14:.22);
    a.y+=(targetY-a.y)*(1-Math.exp(-dt*8));
    if(Math.abs(camera.fov-vf)>.001){camera.fov=vf;camera.updateProjectionMatrix()}
    const x=p.x+a.dx,z=p.z+a.dz;
    // Keep the orbit inside the current room, even when looking back from the goal.
    const vx=Math.sin(camYaw)*Math.cos(a.angle),vy=Math.sin(a.angle),vz=Math.cos(camYaw)*Math.cos(a.angle);
    const width=r.native?ROOM.x+8:r.office?24.8:14.02,back=r.native?ROOM.z+8:r.office?14.6:31.38,front=r.native?-back:r.office?-34.6:-32.5;
    const low=r.native ? .16 : r.office?-5:-1.4,high=r.office?14.85:20;
    let dist=a.d;
    if(Math.abs(vx)>.001)dist=Math.min(dist,((vx>0?width:-width)-x)/vx);
    if(Math.abs(vz)>.001)dist=Math.min(dist,((vz>0?back:front)-z)/vz);
    if(Math.abs(vy)>.001)dist=Math.min(dist,((vy>0?high:low)-a.y)/vy);
    dist=Math.max(1.1,dist);
    camera.position.set(x+vx*dist,a.y+vy*dist,z+vz*dist);
    camera.lookAt(x,a.y,z);
    if(r.team&&!r.waiting)r.team.frameView(dt,false,low,high);
    player.group.visible=true;
    player.group.scale.setScalar(HIDDEN_SCALE*1.55);
    if(fpHand)fpHand.visible=false;
    if(!r.waiting)refreshSight(r);
  }
  function faceArena(r){
    const g=r.explore?r.boss.obj.position:r.arch.position;
    camYaw=camYawSm=Math.atan2(playerPos.x-g.x,playerPos.z-g.z);
    eyeTilt=eyeSm=.21;r.manual=true;
  }
  $("runRecenter").onclick=()=>{
    if(!level||level.loss||G.phase!=="play")return;
    camYaw=camYawSm=eyeTilt=eyeSm=0;
    level.manual=false;resetSight();
    if(level.boss?.active)faceArena(level);
    G.hideDistTarget=1.5;
  };
  function exit(restoreMap=true){
    const r=level;
    if(!r)return;
    if(r.resume&&!r.resume.closed){
      flushTrail();
      document.dispatchEvent(new Event("runrecord"));
    }
    voice.stop();
    r.stopCelebration?.();
    r.runnerFX?.dispose();
    window.MapIntro?.stop();
    r.team?.release();
    cancelAim();sight.hidden=true;
    $("btnClimb").classList.remove("reachable");
    releaseArm(r);
    r.root.add(r.blaster); // Dispose the gun with its own level, never with the shared player.
    if(r.scarf)r.root.add(r.scarf);
    if(r.gear)r.root.add(r.gear);
    if(r.suit){r.suit.usePaint(true);r.root.add(r.suit.badge)}
    resetPaintSet(paintParts);
    $("runHeroProfile").hidden=true;
    $("runHeroProfile").replaceChildren();
    $("runHeroFace").replaceChildren();
    clearLoss(r);
    const button=$("btnAction");
    button.replaceChildren(...r.oldButton.nodes);
    button.className=r.oldButton.className;
    button.style.display=r.oldButton.display;
    level=null;
    $("runNext").hidden=true;
    $("btnAgain").textContent="再玩一次";
    $("runHUD").hidden=true;document.body.classList.remove("homeRun");
    if(r.trial){document.body.classList.remove("homeTrial");camYaw=camYawSm=0}
    if(r.explore){
      document.body.classList.remove("homeExplore","unarmed");
      $("gateGuide").hidden=true;
      $("gateGuide").classList.remove("teamKeys");
      $("gateGuide").setAttribute("aria-pressed","false");
      $("starGuide").hidden=true;
      $("runPowers").hidden=true;
      $("runPowers").replaceChildren();
      r.trail.dispose?.();
      r.starPulse?.cancel();
      r.starBatches?.forEach(batch=>batch.dispose?.());
      camYaw=camYawSm=eyeTilt=eyeSm=0;
    }
    $("runTip").textContent="";
    clearFade();
    scene.remove(r.root);
    // The enemy clones reuse the hide-and-seek ghost's live geometry.
    for(const f of r.foes)r.root.remove(f.obj);
    r.patrolArt?.forEach(resource=>resource.dispose());
    const resources=new Set();
    r.root.traverse(o=>{
      if(o.geometry)resources.add(o.geometry);
      if(o.material){
        resources.add(o.material);
        if(o.material.map&&!o.material.userData.stationTexture)resources.add(o.material.map);
      }
    });
    for(const res of resources)res.dispose();
    r.root.remove(r.blaster);
    restoreStage(r);G.climb=false;G.climbBox=null;G.climbPole=null;
    if(restoreMap&&r.previous!==currentBase)applyMap(r.previous,null,false,true);
    if(restoreMap&&(r.branch||r.assistOwner))updateRunBadge();
  }
  function changeTo(number,carry,freePick=level.freePick){
    const {previous,trial,preview,houseTrial,resume}=level;
    exit(false);
    stopMapBgm();
    G.phase=G.mode="menu";
    start(number,carry,previous,null,houseTrial?"star":preview?"explore":trial,freePick,null,resume?.retry);
  }
  $("runNext").onclick=()=>{
    if(level?.team)return level.team.command("next");
    if(level?.branch&&level.number!==last)return;
    if(level&&G.phase==="end"&&G.won)
      changeTo(level.number===last?1:level.number+1,nextEntry(level));
  };
  function restart(){
    if(level?.team)return level.team.command("retry");
    // Retry from the entry snapshot. Never bank pickups from the failed attempt.
    changeTo(level.number,G.won?level.carry:{...level.carry,lives:startingLives});
  }
  window.HomeRun={start,open,continueSolo,selectCourse,fire,aimAt,centerAim,beginAim,cancelAim,exit,restart,help,tick,view,beforeMove,lateJump,poleAction,
    assistEntry,celebrate,teamResult,resolvePickup,resolveBoss,courseNames:()=>courses.slice(1).map(c=>c[1]),
    courseThumb:runSoloData.thumb,
    get waiting(){return !!level?.waiting},
    get finaleMusic(){return !!level?.finaleMusic},
    armJump(){
      if(level.junction)level.junction.jumped=true;
      level.extraJump=level.heroIndex===2&&!level.trial;
      // A release and a tap may arrive in the same frame. Drop only stale
      // ground momentum on a mat. Directional jumps keep their normal run-up.
      if(!level.junction&&inputVector().mag<=.03&&
         (bedAt(level.journey,playerPos)||coursePadAt(level,playerPos))){
        moveVel.x=moveVel.z=0;
      }
    },
    get thirdJump(){return !!level?.extraJump&&!G.grounded&&!G.climb&&!G.airJump&&!level.flagFlight&&!level.pole},
    useThirdJump(){if(!this.thirdJump)return false;level.extraJump=false;return true},
    get nearPole(){return atFinish(level)&&!G.climb&&G.grounded},
    get springReady(){return !!level?.finishPad&&!level.boss?.hp&&padOffset(level)<=level.finishPad.r},
    get flagFlight(){return !!level?.flagFlight},
    get trial(){return !!level?.trial},
    get exploring(){return !!level?.explore},
    get choosing(){return !!level?.junction},
    updateWeather(){
      if(!level||level.junction||G.phase!=="play")return weather.clear();
      weather.adventure(level.team?.clock??level.time,level.seed);
    },
    get homeCamera(){return level?.enhanced&&!level.junction&&!level.waiting&&!level.loss&&!level.fallen&&!paused&&G.phase==="play"?level:null},
    get riding(){return !!level?.ride},
    get windFlight(){return !!level?.windFlight},
    bufferJump(){if(level?.trial&&G.vy<0)level.buffer=.12},
    get canFly(){return !!level&&!level.junction&&level.time<level.wingsUntil},
    get gravity(){return level?.windFlight?.gravity??(level?.junction?9.8:this.canFly?5.1:level?.explore&&level.number===13?6.35:9.8)},
    get groundBoost(){return level?.enhanced&&!level.junction?(level.time<level.speedUntil?1.5:level.journey?.boost??1):1},
    get flightSpeed(){return level?.junction?1.15:level?.flagFlight?.speed??(level?.trial?1.82:level?.explore?level.pace*this.groundBoost:1)},
    get onPole(){return !!level?.pole},get dying(){return !!(level?.loss||level?.waiting)},
    get falling(){return level?.loss?.hit===false},get hit(){return !!level?.loss?.hit},get active(){return !!level}};
})();
