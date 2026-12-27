// 小白大冒險 1-1 to 1-7. Share the scenes, player, input and camera with hide-and-seek.
// Only props and collision boxes owned by this level live for the duration of a run.
(()=>{
  "use strict";
  if(window.HomeRun)return;
  const KEY="homeRun.course.",total=10,startingLives=3,starsPerLife=20;
  const poleHeight=3.6,maxFlagScore=5000,scorePerLife=10000;
  const gold=[0xffb425,0xffef83,0xffffff],aqua=[0x64ecd5,0xd9faff,0xffffff];
  const courses=[
    null,["home","我家","前跳上吧台，滑動畫面環看"],
    ["office2","辦公室","跳上數字鍵，小心 2 號鍵"],
    ["park","雨林遺跡","登石門，右轉過吊橋"],
    ["canyon","黃沙古城","沿著箭頭攻上古城拱廊"],
    ["yangmei","楊梅夜市","跳過攤棚，繞夜市一圈"],
    ["market","鐘樓小鎮","跟著箭頭，跳上街屋"],
    ["taipei","台北 101","穿過空橋，爬上 101"]
  ];
  const last=courses.length-1;
  let level=null;
  function read(number=1){
    try{
      const data=JSON.parse(localStorage.getItem(KEY+number));
      // Preserve the previous room's record separately, including its choice of outfit.
      return data||{slot:JSON.parse(localStorage.getItem("homeRun.1"))?.slot};
    }catch{return {}}
  }
  function save(change,number=1){
    try{localStorage.setItem(KEY+number,JSON.stringify({...read(number),...change}));return true}catch{return false}
  }
  function tip(message,seconds=2){
    $("runTip").textContent=message;
    level.tip=seconds;
  }
  function bonusLabel(){
    const {stars,credit,bonusFor}=level;
    const label=$("runBonus");
    label.classList.remove("jumping");
    label.classList.toggle("gained",bonusFor>0);
    if(bonusFor>0)label.textContent=stars===total?"滿星！+1 命":"星星獎勵 +1 命";
    else label.textContent="再 "+(starsPerLife-(stars+credit)%starsPerLife)+" 星 +1 命";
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
    box.innerHTML='<div class="gameBrief"><b>'+('1-'+level.number+'　'+level.name)+'</b>　勾勾是重生點。<br>撿藍色閃電罐補 6 發。點「發射」或按 E，自動瞄準附近的小鬼。<br>左手移動，右手滑動環看、雙指縮放。連按兩次跳躍可二段跳，貼牆按「爬」後往上推。<br>終點只能跳一次，朝旗桿助跑再跳會更高。跳到最高點自動計分，最高 '+maxFlagScore+' 分。<br>每 '+scorePerLife+' 分或 '+starsPerLife+' 顆星各加 1 命，跨關累積。命數不足 '+startingLives+' 時寶箱可補 1 命。掉落或撞鬼從勾勾繼續，命用完從第一關重來。</div>';
    const balance=document.createElement("b");
    balance.textContent="累計 "+level.score+" 分　★ "+(level.credit+level.stars)%starsPerLife+" / "+starsPerLife;
    box.firstElementChild.append(document.createElement("br"),balance);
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
    r.world.hidden=[];
    const hide=mesh=>{r.world.hidden.push([mesh,mesh.visible]);mesh.visible=false};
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
        if((z===2.33&&y>2)||(x===2.513&&z>3.9))hide(mesh);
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
    const w=r.world;
    for(const [obj,y] of r.raisedLamps||[])obj.position.y=y;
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
    return {obj,box:solid(obj,w,h,d)};
  }
  function sign(x,y,z,dir){
    const obj=add(HomeRunArt.sign(dir,dir===0?0x009f8c:0x146cc9),x,y,z);
    obj.scale.setScalar(1.38);obj.rotation.x=-.27;
  }
  function slide({obj,box},axis,amp,rate,item){
    level.slides.push({obj,box,axis,amp,rate,item,origin:obj.position[axis]});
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
    const pad=add(art.pad(.75),5.95,1.48,-3.24);
    solid(pad,1.30,.21,1.30);
    r.pads=[{x:5.95,z:-3.24,y:1.69,r:.54}];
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
    const pad=add(art.pad(.74),-7,1.81,-9.94);
    solid(pad,1.29,.21,1.29);
    r.pads=[{x:-7,z:-9.94,y:2.02,r:.54}];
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
    key(-.64,-29,5.49,2.76,2.72,teal,"↑");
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
    if(p.z< -7.95&&p.z> -10.79&&p.x< -5.6)return "踩影印機跳床，往前彈到資料夾";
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
    trail(arrows);
  }
  // The jungle trail climbs the west lintel, crosses the original rope
  // bridge and descends the east staircase to the far gallery.
  function parkCourse(r){
    plinth(-13.4,3.31,1.53,1.76,1.52,0x859979,"stone");
    plinth(-13.4,1.67,2.09,1.65,1.43,0xa8a678,"stone");
    plinth(10.78,-4.82,1.16,2.06,1.80,0x839f7c,"stone");
    plinth(11.77,-8.93,1.08,4.60,1.65,0x8b9876,"stone");
    setupCourse(r,{
      start:[-13.45,.94,7.10],goal:[6.27,.84,-9.10],chest:[7.91,1.92,1.08],
      checks:[[-12.85,2.67,0],[-8.07,1.92,0],[7.89,1.92,0],[13.31,.94,-5.78]],
      hints:["右轉，從石門跳到吊橋入口","瞄準橋上的小鬼，向右過橋","前方下石階，右轉跳上石墩","跳過轉角的長石台，向左衝刺"],
      stars:[[-13.45,.94,5.35],[-13.4,1.53,3.31],[-11.63,2.67,0],[-5.76,1.92,0],
        [0,1.92,0],[5.75,1.92,0],[7.8,1.44,-2.95],[10.78,1.16,-4.82],
        [13.36,.94,-6.83],[11.06,1.08,-8.93]],
      ammo:[[-13.45,.94,6.22],[-8.10,1.92,0],[7.84,1.92,-.92]],
      foes:[[-10.88,2.67,0,"z",.44],[-4.32,1.92,0,"z",.50],[.33,1.92,0,"x",.76],
        [4.48,1.92,0,"z",.45],[10.79,1.16,-4.80,"x",.49]],
      arrows:[[-13.45,.94,4.95,0],[-13.40,2.09,1.65,0],[-13.35,2.67,0,1],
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
    plinth(-11.12,-6.22,2.10,1.34,1.73,0xe7b370,"stone");
    setupCourse(r,{
      start:[13.24,3.15,8.77],goal:[-13.23,3.15,-9.02],chest:[6.96,1.44,.82],
      checks:[[9.57,1.44,5.85],[6.03,1.44,.64],[-6,1.44,-.48],[-9.57,1.44,-4.41]],
      hints:["沿城牆往前，向左跳上木箱","左前方踩箱登拱廊，右側有寶箱","往前下石階，左轉跳木箱","左跳上石柱，二段跳登終點屋頂"],
      stars:[[13.21,3.15,6.31],[9.57,1.44,4.91],[7.83,1.08,3.55],[6,.96,2.80],
        [3.25,2.94,0],[0,2.94,0],[-3.32,2.94,0],[-6,.96,-2.80],
        [-7.83,1.16,-3.57],[-11.12,2.10,-6.22]],
      ammo:[[13.20,3.15,7.61],[5.96,1.44,1.13],[-6,1.44,-1.18]],
      foes:[[9.57,1.44,3.86,"z",.72],[6.1,1.44,.37,"z",.55],[3.54,2.94,0,"x",.53],
        [-2.82,2.94,0,"x",.48],[-7.80,1.16,-3.54,"z",.52],[-9.61,1.44,-5.44,"z",.55]],
      arrows:[[13.19,3.15,6.44,-1],[12.26,3.15,6.44,-1],[9.58,1.44,6.11,0],
        [9.57,1.44,3.55,-1],[7.83,1.08,3.55,-1],[6.02,.64,3.60,0],[6.01,1.44,.93,-1],
        [5.05,1.97,.99,0],[5.06,2.46,0,-1],[3.15,2.94,0,-1],[0,2.94,0,-1],
        [-3.33,2.94,0,-1],[-6,1.44,0,0],[-6,.64,-3.60,-1],[-7.83,1.16,-3.57,-1],
        [-9.58,1.44,-3.57,0],[-9.58,1.44,-6.15,-1],[-11.12,2.10,-6.22,-1],[-13.23,3.15,-6.37,0]]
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
      plinth(side*4.99,-7.88,1.76,2.14,1.84,0xb66d34,"wood");
    }
    setupCourse(r,{
      start:[5.65,roof,6.61],goal:[-5.65,roof,6.60],chest:[4.28,1.76,-8.44],
      checks:[[5.65,roof,-1.40],[5.45,1.76,-7.88],[-5.36,1.76,-7.88],[-5.65,roof,-1.40]],
      hints:["連跳到鹽酥雞，再跳木箱","向左越過胡椒餅和蚵仔煎","往回跳到大腸包小腸，沿攤頂前進","跳過臭豆腐，到香腸攤衝刺跳旗"],
      stars:[[5.65,roof,2.22],[5.65,roof,-1.4],[5.65,roof,-5.02],[4.54,1.76,-7.88],
        [2,roof,-7.88],[-2,roof,-7.88],[-4.54,1.76,-7.88],[-5.65,roof,-5.02],
        [-5.65,roof,-1.40],[-5.65,roof,2.22]],
      ammo:[[5.65,roof,5.92],[5.58,1.76,-7.88],[-5.65,roof,-5.80]],
      foes:[[5.65,roof,2.19,"z",.57],[5.65,roof,-1.4,"x",.43],[5.65,roof,-5.15,"z",.48],
        [1.96,roof,-7.88,"x",.54],[-2.05,roof,-7.88,"z",.41],
        [-5.65,roof,-1.28,"z",.54],[-5.65,roof,2.22,"x",.42]],
      arrows:[[5.65,roof,5.02,0],[5.65,roof,1.43,0],[5.65,roof,-2.16,0],[5.65,roof,-5.80,0],
        [4.35,1.76,-7.88,-1],[1.18,roof,-7.88,-1],[-2.83,roof,-7.88,-1],[-5.60,1.76,-7.52,2],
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
      hints:['從屋頂跳下木箱，沿庭院石階往下走','跳過街市貨箱，爬上左邊的紅瓦屋','沿屋頂右轉，踩木箱跳到鐘樓前','從拱門跳下庭院，再往北跳上屋頂','朝旗桿助跑，跳一次挑戰滿分'],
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
      hints:['沿右側屋頂向前，二段跳越過巷口','左跳上捷運站，沿玻璃天橋折返','跨過站牌跳到公車頂，往左走','跳過花圃和木箱，繞到西側平台','往右跳到計程車，再上塔前石階','貼著塔面按爬，登頂後助跑跳旗桿'],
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
  function decorate(){
    const r=level,art=HomeRunArt;
    const layout=[null,homeLayout,officeLayout,parkCourse,canyonCourse,nightCourse,townCourse,towerCourse];
    layout[r.number](r);
    // Fade only the parts actually between the camera and the player.
    // The regular view system handles ray tests and restores their materials.
    r.root.updateMatrixWorld(true);
    function blocker(mesh){
      if(mesh.isMesh&&!Array.isArray(mesh.material)&&mesh.material.opacity>=.22)
        occlusionTargets.push(mesh);
    }
    r.world.home.traverseVisible(blocker);
    r.root.traverseVisible(blocker);
    for(const [x,y,z] of r.checks)add(art.checkpoint(),x-(r.native ? .32:1.05),y,z-(r.native ? .24:.62));
    supplies(r);
    const star=art.star();
    r.items=r.markers.map(([x,y,z],i)=>({obj:add(i?star.clone():star,x,y,z),y}));
    for(const [x,y,z,axis,range] of r.patrols){
      const model=seeker.ghost.clone();
      model.scale.setScalar(.425);model.visible=true;
      model.traverseVisible(blocker);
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
    r.prevY=r.floor=y;r.edge=0;r.poleStop=null;
    r.manual=false;
    r.follow={dx:0,dz:-.45,angle:.54,y:y+.22,d:clamp(5.1/clamp(camera.aspect,.46,.78),7.1,10.3)};
    r.ring.visible=false;r.shadow.position.set(x,y+.026,z);
    r.immunity=1.7;
    if(r.native){r.follow.angle=.69;r.follow.d=6.2}
    r.onPad=false;
    holdBlaster(r);
  }
  function continuation(n=2,best=read()){
    if(!best.won||best.officeEntry===null)return null;
    if(n===2)return best.officeEntry??{lives:startingLives,credit:0,score:0};
    // A completed two-course save continues directly at the first new map.
    if(n===3&&!best.entries)return best.nextRound;
    return best.entries?.[n];
  }
  function nextEntry(r){
    return {lives:r.lives,credit:(r.credit+r.stars)%starsPerLife,score:r.score};
  }
  function open(){
    const carry=continuation();
    if(!carry){start();return}
    const office=read(2);
    $("runHomeRecord").textContent="過關 ★ "+read().stars+"/10　重玩";
    $("runOfficeRecord").textContent=(office.won?"過關 ★ "+office.stars+"/10　":"接續冒險　")+carry.lives+" 命";
    const best=read();
    let newest=$("runOffice");
    for(let n=3;n<=last;n++){
      const [map,name]=courses[n],entry=continuation(n,best),record=read(n);
      let button=$("runCourse"+n);
      if(!button){
        button=document.createElement("button");
        button.type="button";button.className="runChoice";button.id="runCourse"+n;button.dataset.course=n;
        button.innerHTML='<img alt=""><span><strong><b>1-'+n+'</b> '+name+'</strong><small></small></span><i aria-hidden="true">›</i>';
        button.querySelector("img").src=stationMaps[map].thumb;
        button.onclick=()=>{
          const carry=continuation(n);
          if(carry){$("runPicker").close();start(n,carry)}
        };
        $("runPicker").append(button);
      }
      button.disabled=!entry;
      button.querySelector("small").textContent=entry?
        (record.won?"過關 ★ "+record.stars+"/10　":"接續冒險　")+entry.lives+" 命":"通過 1-"+(n-1)+" 解鎖";
      button.classList.remove("current");
      if(entry)newest=button;
    }
    $("runOffice").classList.remove("current");
    newest.classList.add("current");
    const loop=best.entries&&best.nextRound;
    $("runLoop").hidden=!loop;
    if(loop)$("runLoop").textContent="接續下一輪　›　"+loop.lives+" 命・"+loop.score+" 分";
    $("runPicker").showModal();
    const picker=$("runPicker");
    picker.scrollTop=loop?0:Math.max(0,newest.offsetTop+newest.offsetHeight-picker.clientHeight+22);
  }
  $("runCancel").onclick=()=>$("runPicker").close();
  $("runLoop").onclick=()=>{
    $("runPicker").close();
    start(1,read().nextRound);
  };
  $("runHome").onclick=()=>{$("runPicker").close();start()};
  $("runOffice").onclick=()=>{
    $("runPicker").close();
    const carry=continuation();
    if(carry)start(2,carry);else start();
  };
  function start(number=1,carry=null,previous=currentBase){
    if(level||G.phase!=="menu"||mp.roomCode||pcSession)return;
    ensureAudio();
    cancelGameAssets();
    const office=number===2,[base,name,intro]=courses[number];
    if(currentBase!==base)applyMap(base,null,false,true);
    G.multi=false;G.mpRole=null;
    resetCommon();
    const root=new THREE.Group();
    root.name="home-run-"+number;
    level={root,previous,office,number,carry,name,native:number>=3,items:[],foes:[],slides:[],time:0,stars:0,
      ammo:0,shots:[],shotKills:0,fireAt:0,warningAt:0,airTime:0,
      lives:carry?.lives??startingLives,credit:carry?.credit??0,score:carry?.score??0,flagScore:0,pole:null,bonusFor:0,stomps:0,
      treasure:false,checkpoint:office?[0,1,0]:[-3,3.42,26.1],at:0,shown:new Set(),slot:read().slot,tip:0};
    setStage(level);
    scene.add(root);
    decorate();
    G.mode="adventure";G.phase="play";G.won=false;G.startTime=performance.now();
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
    equip(level);
    $("moves").hidden=true;
    $("togglePalette").hidden=true;
    saveControls();updatePrompt();updateCamera(.016);
    document.querySelector(".runLevel").innerHTML="<b>1-"+number+"</b> "+name;
    startMapBgm(base);
    hud();tip(level.intro||intro,3.4);
    lastT=performance.now();
  }
  function finish(won){
    const r=level;
    if(G.phase!=="play")return;
    const current=Math.floor(r.time*10)/10;
    let text="★ "+r.stars+" / "+total+"　·　踩倒 "+r.stomps+" 隻小鬼"+(r.shotKills?"　·　射中 "+r.shotKills+" 隻":"")+(r.treasure?"　·　寶箱已開":"");
    if(won){
      const old=read(r.number);
      const best=Math.max(old.stars||0,r.stars);
      const record={won:true,stars:best,treasure:!!old.treasure||r.treasure,seconds:Math.min(old.seconds||Infinity,current)};
      const earned=Math.floor((r.score+r.flagScore)/scorePerLife)-Math.floor(r.score/scorePerLife);
      r.score+=r.flagScore;
      r.lives+=earned;
      hud();
      record.bestFlag=Math.max(old.bestFlag||0,r.flagScore);
      const carry=nextEntry(r);
      // Replaying a course uses its entry snapshot, never its previous payout.
      const progress=read(),entries={};
      for(let i=3;i<=r.number;i++)entries[i]=continuation(i,progress);
      if(r.number<last)entries[r.number+1]=carry;
      const state={entries,nextRound:r.number===last?carry:null};
      if(r.number===1)Object.assign(record,state,{officeEntry:carry});
      const saved=save(record,r.number)&&(r.number===1||save(state));
      const bonus=earned+(r.stars+r.credit>=starsPerLife?1:0);
      text=(r.flagScore===maxFlagScore?"登頂":"旗桿")+" +"+r.flagScore+" 分　·　累計 "+r.score+" 分\n"+text;
      text+="\n"+current.toFixed(1)+" 秒　·　"+(saved?"最高 ★ "+best+"/10":"本次未能儲存");
      text+="\n"+(bonus?"獎勵 +"+bonus+" 命　":"")+"再 "+(scorePerLife-r.score%scorePerLife)+" 分或 "+(starsPerLife-carry.credit)+" 星 +1 命";
      updateRunBadge();
    }else{
      save({officeEntry:null,entries:{},nextRound:null});
      text="累計 "+r.score+" 分　·　"+text+"\n從第一關起點重新挑戰，恢復 "+startingLives+" 條命。";
    }
    r.shield.visible=r.pulse.visible=false;
    $("runNext").hidden=!won;
    $("runNext").textContent=(r.number===last?"下一輪　我家":"下一關　"+courses[r.number+1][1])+"　›　"+r.lives+" 命";
    $("btnAgain").textContent=won?"再玩一次":"從第一關重來";
    stopInput();
    $("runHUD").hidden=true;
    endGame(won,won?(r.stars===total?"滿星過關！":r.name+"過關！"):"生命用完了",text);
  }
  function collect(r){
    // Pickups stay hidden through respawns. Award each threshold once, even at full starting lives.
    r.stars++;
    if((r.stars+r.credit)%starsPerLife===0){
      r.lives++;
      r.bonusFor=2;
      pulse(r,playerPos,0xffcd39);
      burst(playerPos.clone(),aqua,16,1.1);
      tone(800,1480,.24,"sine",.22);
      combatSound("shield",null,.27,1.32);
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
    if(!r||r.loss||G.phase!=="play")return;
    releaseArm(r);
    for(const {obj,box,axis,amp,rate,item,origin} of r.slides){
      const next=origin+amp*Math.sin((r.time+dt)*rate);
      const carry=G.grounded&&!G.climb&&Math.abs(playerPos.y-box.maxY)<.015&&
        playerPos.x>=box.minX-.01&&playerPos.x<=box.maxX+.01&&playerPos.z>=box.minZ-.01&&playerPos.z<=box.maxZ+.01;
      const delta=next-obj.position[axis];
      const dx=axis==="x"?delta:0,dz=axis==="z"?delta:0;
      obj.position[axis]=next;
      box.minX+=dx;box.maxX+=dx;box.minZ+=dz;box.maxZ+=dz;
      if(item!==undefined)r.items[item].obj.position[axis]=next;
      if(carry)movePlayerBy(dx,dz,box);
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
    releaseArm(r);
    r.shots.length=0;r.bolt.visible=false;r.airTime=0;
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
    const f=r.loss={
      hit,elapsed:0,popAt:hit ? .57:.54,duration:hit ? .94:.86,
      node,canvas,ctx:canvas.getContext("2d"),badge:node.querySelector("span"),
      x:clamp(.5+screen.x*.5,.24,.76),y:clamp(.5-screen.y*.5,hit ? .52:.47,.59),
      facing:player.group.quaternion.clone(),axis:new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,2),
      offset:new THREE.Vector3(),reduced:r.reduced
    };
    applyPoseInstant(player,4);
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
    spawn();
    r.shield.visible=true;
    pulse(r,playerPos,0xb6fff5);
    updateEffects(r);
    tip(r.at?"從存檔點繼續":"回到起點",1.2);
  }
  const shotRange=4.8;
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
    const gun=r.blaster,arm=player.armL;
    gun.visible=true;
    const elapsed=r.time-r.firedAt;
    const kick=r.reduced?0:Math.max(0,1-elapsed/.155)**2;
    r.flash.visible=elapsed<.08&&!r.reduced;
    if(r.flash.visible)r.flash.scale.setScalar(.62+elapsed*10);
    if(G.climb){
      // Sling it diagonally across the back while both hands are on the wall.
      if(gun.parent!==player.group)player.group.add(gun);
      gun.position.set(.17,.58,player.body.position.z-.32);
      gun.rotation.set(0,-Math.PI/2,-.75,"ZXY");
      return;
    }
    if(gun.parent!==arm)arm.add(gun);
    if(!r.holding)r.freeArm.copy(arm.quaternion);
    r.holding=true;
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
  function showAmmo(r){
    r.counter.textContent="彈藥 "+r.ammo;
    $("btnAction").classList.toggle("empty",!r.ammo);
  }
  function supplies(r){
    const box=HomeRunArt.ammo();box.scale.setScalar(.78);
    // Float the first refill clear of the avatar's head without moving its trigger.
    r.pickups=r.ammoSpots.map(([x,y,z],i)=>{
      const hover=y+(i===0 ? .62 : .46);
      return {obj:add(i?box.clone():box,x,hover,z),y:y+.40,hover};
    });
    r.blaster=HomeRunArt.blaster();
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
    r.tangent=new THREE.Vector3();
  }
  function fire(){
    const r=level;
    if(!r||G.phase!=="play"||paused||r.pole||r.loss||r.time<r.fireAt)return false;
    if(!r.ammo){
      tip("找藍色閃電罐，補 6 發",1.4);
      r.fireAt=r.time+.20;
      tone(220,82,.05,"triangle",.12);
      return false;
    }
    const p=playerPos;
    let target=null,dist=shotRange;
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const d=f.obj.position.distanceTo(p);
      if(d<=dist){target=f;dist=d}
    }
    const from=r.muzzle.getWorldPosition(new THREE.Vector3());
    r.firedAt=r.time;
    const to=target?target.obj.position.clone():from.clone().add(new THREE.Vector3(
      Math.sin(playerFace)*shotRange,0,Math.cos(playerFace)*shotRange));
    if(target)to.y+=.34;
    r.ammo--;showAmmo(r);
    r.fireAt=r.time+.18;
    r.bolt.position.copy(from);r.bolt.lookAt(to);r.bolt.visible=true;
    r.shots.push({from,to,target,start:r.time,duration:clamp(dist*.026,.06,.125)});
    combatSound("shot1",null,.40,1.12);
    tone(1080,190,.105,"triangle",.075);
    return true;
  }
  function updateAmmo(r,p){
    for(const {obj,y,hover} of r.pickups){
      if(!obj.visible)continue;
      obj.position.y=hover+(r.reduced?0:.041*Math.sin(r.time*3));
      obj.quaternion.copy(camera.quaternion);
      obj.rotateX(.29);
      if(!r.reduced)obj.rotateY(.35*Math.sin(r.time*2));
      if(Math.hypot(p.x-obj.position.x,p.z-obj.position.z)>.51||Math.abs(p.y+.4-y)>.98)continue;
      obj.visible=false;r.ammo+=6;showAmmo(r);
      burst(obj.position.clone(),aqua,10,.8);
      tone(360,680,.07,"triangle",.16);
      tone(710,1330,.12,"sine",.14,.065);
      if(r.tip<1||r.number<=2)tip("彈藥 +6　亮圈時發射",1.8);
    }
    const ready=r.ammo>0&&r.foes.some(f=>f.obj.visible&&f.obj.position.distanceToSquared(p)<=shotRange*shotRange);
    if(ready!==r.ready){
      r.ready=ready;
      $("btnAction").classList.toggle("lockedOn",ready);
    }
    const shot=r.shots[0];
    if(!shot)return;
    const {from,to,target,start,duration}=shot;
    const t=Math.min(1,(r.time-start)/duration);
    if(target){to.copy(target.obj.position);to.y+=.34}
    r.bolt.position.lerpVectors(from,to,t);
    r.tangent.subVectors(to,from);
    r.tangent.y+=4*(1-2*t)*.46;
    r.bolt.lookAt(r.tangent.add(r.bolt.position));
    // The guided round arcs over the edges of the next step.
    r.bolt.position.y+=4*t*(1-t)*.46;
    if(t<1)return;
    r.bolt.visible=false;r.shots.pop();
    if(!target?.obj.visible)return;
    target.obj.visible=false;r.shotKills++;
    pulse(r,target.obj.position,0xffca48);
    burst(to,aqua,18,1.3);burst(to,gold,8,.8);
    combatSound("pop",to,.50,1.15);
    tone(740,185,.12,"sine",.11);
  }
  function landing(r,dt){
    if(!G.grounded&&!G.climb){
      r.airTime+=dt;
      return;
    }
    if(r.airTime>.20&&!G.climb){
      const weight=Math.min(.12,.046+r.airTime*.06);
      const hz=[0,155,230,126,88,190,110,260][r.number];
      tone(hz,hz*.44,.093,"triangle",weight);
      tone(hz*2.18,hz*.71,.044,"sine",weight*.46,.021);
    }
    r.airTime=0;
  }
  function enemies(r,dt){
    const p=playerPos;
    r.immunity=Math.max(0,r.immunity-dt);
    for(const f of r.foes){
      if(!f.obj.visible)continue;
      const pos=f.obj.position;
      const pace=1.9+.12*Math.max(0,r.number-2);
      pos[f.axis]=f[f.axis]+Math.sin(r.time*pace)*f.range;
      pos.y=f.y+.02*Math.sin(r.time*3);
      f.obj.rotation.y=.40*Math.cos(r.time*1.9);
      const distance=Math.hypot(p.x-pos.x,p.z-pos.z);
      if(distance<1.45&&Math.abs(p.y-pos.y)<.52&&r.time>=r.warningAt&&!r.immunity){
        r.warningAt=r.time+2.8;
        tone(365,570,.11,"sine",.085);tone(540,285,.13,"sine",.065,.09);
      }
      if(distance>.305||p.y+BODY_HEIGHT<pos.y+.04)continue;
      const top=pos.y+.59;
      if(p.y>top)continue;
      if(!G.climb&&G.vy<=0&&r.prevY>=top-.16){
        f.obj.visible=false;r.stomps++;
        G.vy=3.18;G.airJump=true;G.grounded=false;
        pulse(r,pos,0x66faff);
        burst(pos.clone(),aqua,16,1);sfxPop();tip("踩到小鬼！",1.1);
      }else if(!r.immunity){
        lose(r,pos);return;
      }
    }
  }
  function guide(r,p){
    let msg="";
    if(r.native)return;
    if(r.office)msg=p.z< -27.5&&p.x> -2.1?"朝旗桿助跑，按一次跳躍":officeHint(p);
    else if(p.z>17.4&&p.x>5)msg="從平底鍋跳上藍書，抄近路上樓梯";
    else if(p.z>17.97&&p.z<21.14)msg="順著書本到餐桌存檔";
    else if(p.z>4&&p.z<7&&p.x< -2)msg="左邊玄關有星星，直走再右轉到客廳";
    else if(p.x>7.2&&p.z> -2.3&&p.z<4.5)msg="跟著左箭頭，走過彩色書本";
    else if(p.x>8&&p.z>=4.5)msg="沿箭頭下樓，走到綠色平台";
    else if(p.z<1.4&&p.z> -1.4&&p.x< -2)msg="往右過地毯，跳上紅色書本";
    else if(p.z>-1.8&&p.z<1.5&&p.x>4.8)msg="往上推，踩跳床彈到藍色積木";
    else if(p.z< -4.45&&p.z>-7.42&&p.x>4.6)msg="往左過橋，跳過或踩到小鬼";
    else if(p.z< -7.6&&p.z> -10.35)msg="等移動平台靠近，再跳上去";
    else if(p.z< -13.6&&p.z> -16.4&&p.x>5.12)msg="靠近高牆，按「爬」再向上推";
    else if(p.z< -16.75&&p.z> -19.4&&p.x< -2.1)msg="往右跳到茶几，穿過書堆到沙發";
    else if(p.z< -18&&p.z> -23.1&&p.y<2&&p.x>0)msg="沿著茶几，跳上沙發前的紫色書";
    else if(p.z< -25&&p.y<2.7)msg="往右上紅書，貼著靠墊按「爬」";
    else if(p.z< -28.55&&p.y<4.9)msg="沿著沙發椅背向左跳到旗桿";
    else if(p.z< -21.75&&p.x>4.95)msg="往左跳過書本，再往窗邊跑";
    else if(p.z< -21.75&&p.x<2.1)msg="朝旗桿助跑，按一次跳躍";
    if(msg&&!r.shown.has(msg)){r.shown.add(msg);tip(msg,2.4)}
  }
  // A single launch off the finish platform. Only approach speed at takeoff
  // matters; stick changes, climbing and repeated taps cannot change the arc.
  const takeoffRadius=2.5,standOff=.45,gravity=9.8;
  function atFinish(r){
    if(!r||r.pole||r.loss||G.phase!=="play")return false;
    const g=r.arch.position,p=playerPos;
    return p.y>=g.y-.06&&Math.hypot(g.x-p.x,g.z-p.z)<=takeoffRadius;
  }
  function approachPole(r){
    if(!atFinish(r)||!G.grounded||G.climb){r.poleStop=null;return}
    const g=r.arch.position,p=playerPos;
    const dx=p.x-g.x,dz=p.z-g.z,d=Math.hypot(dx,dz);
    // Keep the first point of contact while pushing against the pole.
    // Reprojecting every frame would slide an off-centre runner off the back.
    if(d<standOff){
      if(!r.poleStop)r.poleStop=d>0?{x:dx*standOff/d,z:dz*standOff/d}:{x:0,z:standOff};
      p.x=g.x+r.poleStop.x;
      p.z=g.z+r.poleStop.z;
      player.group.position.copy(p);
    }else r.poleStop=null;
    if(!r.shown.has("takeoff")){
      r.shown.add("takeoff");
      tip("跳一次，最高點自動計分",3.2);
    }
  }
  function poleAction(grab){
    const r=level;
    if(r?.pole)return true;
    if(!atFinish(r)||G.climb)return false;
    // Don't let an early jump from the approach turn into a second launch.
    // Keep the normal jump available when climbing up from the lower sofa.
    if(!G.grounded)return r.floor>=r.arch.position.y-.06;
    if(grab)return true;
    const g=r.arch.position,p=playerPos;
    const dx=g.x-p.x,dz=g.z-p.z,d=Math.hypot(dx,dz);
    const speed=d>0?(moveVel.x*dx+moveVel.z*dz)/d:0;
    const height=lerp(2.4,poleHeight,clamp(speed/1.55,0,1));
    const vy=Math.sqrt(2*gravity*height);
    r.pole={start:p.clone(),elapsed:0,peak:0,vy,duration:vy/gravity};
    r.shadow.visible=r.ring.visible=r.shield.visible=r.pulse.visible=false;
    Object.assign(G,{climb:false,climbStartT:0,climbBox:null,climbPole:null,grounded:false,
      vy,airVX:0,airVZ:0,jumpT:0,airJump:false,pose:0});
    moveVel.x=moveVel.z=0;
    releaseArm(r);
    r.shots.length=0;r.bolt.visible=false;
    r.bonusFor=0;
    $("runBonus").classList.remove("gained");
    $("runBonus").classList.add("jumping");
    tip("",0);
    burst(p.clone(),gold,10,.74);
    sfxWhoosh();
    jumpToPole(r,0);
    return true;
  }
  function jumpToPole(r,dt){
    const jump=r.pole,g=r.arch.position,p=playerPos;
    // Sample the apex itself even if a frame would overshoot it.
    jump.elapsed=Math.min(jump.duration,jump.elapsed+dt);
    const t=jump.elapsed;
    const u=t/jump.duration;
    G.vy=jump.vy-gravity*t;
    p.set(lerp(jump.start.x,g.x-.20,u),jump.start.y+jump.vy*t-.5*gravity*t*t,
          lerp(jump.start.z,g.z+.15,u));
    jump.peak=Math.max(jump.peak,p.y-g.y);
    player.group.position.copy(p);
    playerFace=player.group.rotation.y=Math.atan2(g.x-p.x,g.z-p.z);
    player.jumping=true;
    player.climbing=false;
    player.body.position.set(0,0,0);player.body.rotation.set(0,0,0);
    player.head.rotation.x=-.15;
    player.armL.rotation.set(-1.8-.54*(1-u),0,-.38*(1-u));
    player.armR.rotation.set(-1.8-.26*u,0,.38*(1-u));
    player.legL.rotation.set(-.35-.65*Math.sin(u*Math.PI),0,-.06);
    player.legR.rotation.set(.6-.95*u,0,.06);
    const rise=clamp(jump.peak/poleHeight,0,1);
    const top=rise>=1-1e-6;
    const score=top?maxFlagScore:500+100*Math.floor((maxFlagScore-500)*rise/100+1e-6);
    if(!t||score!==r.flagScore){
      r.flagScore=score;
      const label=$("runBonus");
      label.textContent="旗桿 "+score+" / "+maxFlagScore;
      label.style.setProperty("--rise",(100*score/maxFlagScore)+"%");
    }
    if(t<jump.duration)return;
    // Lock the winning pose at the measured peak, with no extra lift.
    G.moving=player.jumping=false;
    G.vy=0;
    burst(p.clone(),gold,30,1.9);
    combatSound("go",null,.28,top?1.24:1);
    finish(true);
    if(top){
      player.group.rotation.y=0;
      player.armL.rotation.z=-2.55;
      player.armR.rotation.z=2.55;
    }else player.armL.rotation.x=player.armR.rotation.x=-1.95;
  }
  function tick(dt){
    const r=level;
    if(!r||G.phase!=="play")return;
    if(r.loss){advanceLoss(r,dt);return}
    r.time+=dt;
    if(r.pole){jumpToPole(r,dt);return}
    if(r.bonusFor>0&&(r.bonusFor-=dt)<=0)bonusLabel();
    if(r.tip>0&&(r.tip-=dt)<=0)$("runTip").textContent="";
    const p=playerPos;
    if(G.climb||G.grounded)r.floor=p.y;
    // A running jump can clear multiple stair risers. Let the normal
    // landing physics catch the player while a real step is underfoot.
    if(r.native?p.y<.10:p.y<.34||(p.y<r.floor-1.44&&!r.stairLandings?.some(b=>
      p.y>=b.maxY&&p.x>=b.minX-.01&&p.x<=b.maxX+.01&&p.z>=b.minZ-.01&&p.z<=b.maxZ+.01))){
      lose(r);return;
    }
    landing(r,dt);updateAmmo(r,p);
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
    const chest=r.chest.position;
    if(!r.treasure&&Math.hypot(p.x-chest.x,p.z-chest.z)<.64&&p.y>chest.y-.11&&p.y<chest.y+.91){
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
          pulse(r,p,0x79ffa2);
          burst(p.clone(),aqua,16,1.15);tone(578,966,.25,"sine",.13);
          combatSound("shield",null,.16,1.18);
          tip(r.hints[i],2.1);
          break;
        }
      }
    }
    enemies(r,dt);
    if(r.loss||G.phase!=="play")return;
    holdBlaster(r);
    updateEffects(r);
    approachPole(r);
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
    if(r.loss||r.fallen)return;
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
    const nearFlag=Math.hypot(p.x-r.arch.position.x,p.z-r.arch.position.z)<3.5&&p.y>=r.arch.position.y-.20;
    a.dx+=((r.manual?0:nearFlag ? .36 : stairTurn ? -1.35 : dir*.74)-a.dx)*k;
    a.dz+=((r.manual||nearFlag ? 0 : r.native ? clamp(moveVel.z*.38,-.83,.83) : lead===0 ? -1.24 : -.38)-a.dz)*k;
    const autoPitch=nearFlag ? .28 : r.native ? .69 : onStairs ? .81 : lead===0 ? .54 : .50;
    const pitch=r.manual?clamp(.68-eyeTilt,-.48,1.48):autoPitch;
    a.angle+=(pitch-a.angle)*k;
    const aimFlag=nearFlag&&!r.manual;
    a.d+=((aimFlag?7.65*zoom:d)-a.d)*k;
    const floor=r.floor+clamp(p.y-r.floor,-.42,1.7)*.32;
    const targetY=aimFlag?r.arch.position.y+2.25:r.pole?p.y+.3:floor+.22;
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
    player.group.visible=true;
    player.group.scale.setScalar(HIDDEN_SCALE*1.55);
    if(fpHand)fpHand.visible=false;
  }
  $("runRecenter").onclick=()=>{
    if(!level||level.loss||G.phase!=="play")return;
    camYaw=camYawSm=eyeTilt=eyeSm=0;
    level.manual=false;
    G.hideDistTarget=1.5;
  };
  function exit(restoreMap=true){
    const r=level;
    if(!r)return;
    releaseArm(r);
    r.root.add(r.blaster); // Dispose the gun with its own level, never with the shared player.
    clearLoss(r);
    const button=$("btnAction");
    button.replaceChildren(...r.oldButton.nodes);
    button.className=r.oldButton.className;
    button.style.display=r.oldButton.display;
    level=null;
    $("runNext").hidden=true;
    $("btnAgain").textContent="再玩一次";
    $("runHUD").hidden=true;document.body.classList.remove("homeRun");
    $("runTip").textContent="";
    clearFade();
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
    r.root.remove(r.blaster);
    restoreStage(r);G.climb=false;G.climbBox=null;G.climbPole=null;
    if(restoreMap&&r.previous!==currentBase)applyMap(r.previous,null,false,true);
  }
  function changeTo(number,carry){
    const previous=level.previous;
    exit(false);
    stopMapBgm();
    G.phase=G.mode="menu";
    start(number,carry,previous);
  }
  $("runNext").onclick=()=>{
    if(level&&G.phase==="end"&&G.won)
      changeTo(level.number===last?1:level.number+1,nextEntry(level));
  };
  function restart(){
    if(G.won)changeTo(level.number,level.carry);
    else changeTo(1,null);
  }
  window.HomeRun={start,open,fire,exit,restart,help,tick,view,beforeMove,lateJump,poleAction,
    get nearPole(){return atFinish(level)&&!G.climb&&G.grounded},
    get onPole(){return !!level?.pole},get dying(){return !!level?.loss},
    get falling(){return level?.loss?.hit===false},get hit(){return !!level?.loss?.hit},get active(){return !!level}};
})();
