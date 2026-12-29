// 小白大冒險的專用物件。合併固定配件，每件物件的幾何與材質由關卡自行釋放。
(() => {
  "use strict";
  const T = window.THREE, pi = Math.PI;
  const honey = 0xffab26, gold = 0xffda61, ivory = 0xfff5bd, mint = 0x43e9c5;

  const {kit,book,clockFigure,pipePark}=ChronoArt;

  // Headband, suit, sleeves and boots. Use the same palette for local and remote runners.
  const heroColors = [
    [0xc26a16,0xffb61e,ivory,0xffb423,0xfff8dc,0x384d80],
    [0xb33816,0xff7020,0xffda81,0xff722b,0xffbd75,0x9c3a20],
    [0x633495,0xaa74ed,0xffd5ed,0x9a60eb,0xdec2ff,0x59349f],
    [0xb50f62,0xff509c,0xffcfe2,0xf94489,0xffc3db,0xa22060]
  ];
  function accessory(k,root,parent){
    k.finish(root);
    const mesh=root.children[0];
    mesh.castShadow=false;
    root.userData.noCollider=mesh.userData.noCollider=true;
    mesh.raycast=()=>{};
    parent.add(root);
    return root;
  }
  function starShape(r){
    return Array.from({length:10},(_,i)=>{
      const a=i*pi/5, d=i%2 ? .49*r : r;
      return new T.Vector2(d*Math.sin(a),d*Math.cos(a));
    });
  }
  // Two-sided insignia follows the torso through every pose. Keep the original
  // paint materials, so switching costumes does not change any saved pixels.
  function heroSuit(kid,heroIndex){
    const [rim,,trim,body,sleeves,boots]=heroColors[heroIndex]||heroColors[0];
    const k=kit(),badge=new T.Group();
    badge.name="runHeroSuit";
    badge.scale.setScalar(kid.torso.geometry.parameters.radius);
    function patch(geometry,color,x,y,z){
      for(const angle of [0,pi])k.add(geometry.clone().translate(x,y,z).rotateY(angle),color,0,0,0);
    }
    patch(new T.CylinderGeometry(.61,.59,.13,24).rotateX(pi/2),rim,0,0,.957);
    patch(new T.CircleGeometry(.54,24),trim,0,0,1.03);
    patch(new T.CircleGeometry(.445,24),rim,0,0,1.04);
    if(heroIndex===1){
      patch(new T.CircleGeometry(.16,12).scale(1.2,.91,1),ivory,0,-.105,1.06);
      for(const s of [-1,0,1])patch(new T.CircleGeometry(.083,10),ivory,.206*s,s ? .103 : .225,1.06);
    }else if(heroIndex===2){
      for(const y of [-.11,.15])for(const s of [-1,1])
        patch(new T.PlaneGeometry(.355,.129).rotateZ(-s*.57),0xffffff,s*.116,y,1.06);
    }else if(heroIndex===3){
      const heart=new T.Shape();
      heart.moveTo(0,-.32);
      heart.bezierCurveTo(-.74,.14,-.16,.47,0,.18);
      heart.bezierCurveTo(.16,.47,.74,.14,0,-.32);
      patch(new T.ShapeGeometry(heart,8),gold,0,0,1.06);
    }else patch(new T.ShapeGeometry(new T.Shape(starShape(.4))),gold,0,0,1.06);
    accessory(k,badge,kid.torso);
    const parts=[kid.torso,...[kid.armL,kid.armR,kid.legL,kid.legR].map(p=>p.userData.mesh)];
    const colors=[body,sleeves,sleeves,boots,boots];
    const original=parts.map(m=>m.material.color.clone());
    function usePaint(painted){
      badge.visible=!painted;
      parts.forEach((mesh,i)=>{
        if(painted)mesh.material.color.copy(original[i]);
        else mesh.material.color.setHex(colors[i]);
      });
    }
    usePaint(false);
    return {badge,usePaint};
  }

  // 頭飾和表情以頭球半徑建模，整套合併成一個網格。
  function heroGear(kid,heroIndex) {
    const root = new T.Group(), k = kit();
    root.name = "runHeroGear";
    const radius = 1.51 - kid.head.position.y;
    root.scale.set(radius,radius,radius*.95);
    const [rim,band,trim] = heroColors[heroIndex]||heroColors[0];

    function stripe(color,low,high) {
      const start = Math.acos(high);
      k.add(new T.SphereGeometry(1.028,32,2,0,2*pi,start,Math.acos(low)-start),color,0,0,0);
    }
    stripe(rim,.19,.235);
    stripe(trim,.235,.338);
    k.add(new T.SphereGeometry(1.028,32,10,0,2*pi,0,Math.acos(.338)),band,0,0,0);
    // Face the same way as the blaster (+Z). Fit the eyes and smile to the
    // curved head so the silhouette also holds up in the side view.
    const ink=0x211f42;
    function spot(x,y,w,h,color){
      const z=Math.sqrt(1-x*x-y*y);
      const dot=new T.SphereGeometry(1,12,8).scale(w,h,.042).rotateY(Math.atan2(x,z));
      k.add(dot,color,x,y,z+.006);
    }
    function stroke(points,thickness){
      const path=new T.CatmullRomCurve3(points.map(([x,y])=>new T.Vector3(x,y,Math.sqrt(1-x*x-y*y)+.019)));
      k.add(new T.TubeGeometry(path,10,thickness,6,false),ink,0,0,0);
    }
    for(const side of [-1,1]){
      if(heroIndex===1&&side===1)stroke([[.26,-.08],[.465,-.15],[.28,-.25]],.045);
      else {
        spot(.365*side,-.144,.128,.196,ink);
        spot(.365*side-.028,-.077,.045,.055,0xffffff);
      }
      spot(.60*side,-.344,.135,.068,0xff9aab);
    }
    stroke([[-.142,-.37],[0,-.452],[.142,-.37]],.036);

    function relief(points,depth,bevel) {
      const shape = new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
      return new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1})
        .translate(0,0,-depth/2);
    }
    // 徽章正反面都能辨識，沿頭帶曲面微微朝上。
    function badge(points,color,scale,offset,turn=0) {
      for (const yaw of [turn,turn+pi]) {
        const plate = relief(points,.045,.014).scale(scale,scale,1);
        plate.translate(0,0,1.045+offset).rotateX(-.36).rotateY(yaw);
        k.add(plate,color,0,0,0);
      }
    }
    if (heroIndex===1) {
      for (const side of [-1,1]) {
        const ear = relief([[-.36,0],[.32,0],[.21,.62],[.16,.64]],.25,.055);
        const inner = relief([[-.18,.07],[.20,.07],[.14,.46]],.38,.018);
        const yaw = side<0 ? pi : 0;
        k.add(ear.rotateY(yaw),band,side*.57,.69,0);
        k.add(inner.rotateY(yaw),0xffad9e,side*.57,.69,0);
      }
    } else if (heroIndex===2) {
      for (const side of [-1,1]) {
        const tilt = side===1 ? -.32 : .19;
        const ear = new T.SphereGeometry(1,12,10).scale(.245,.63,.18).rotateZ(tilt);
        k.add(ear,0xd6b9ff,side*.45,1.29,0);
        for (const z of [-.123,.123]) {
          const inner = new T.SphereGeometry(1,10,8).scale(.143,.45,.078).rotateZ(tilt);
          k.add(inner,0xff8cb9,side*.45,1.29,z);
        }
      }
    } else if (heroIndex===3) {
      // 六面金冠，前後各嵌一顆粉紅寶石。俯視時也能看到冠內的絨帽。
      k.cylinder(0xbe6611,0,.748,0,.752,.098,24);
      k.cylinder(gold,0,.82,0,.778,.07,24);
      k.add(new T.SphereGeometry(1,16,8).scale(.665,.315,.665),rim,0,.875,0);
      const crest = [[-.346,0],[.346,0],[.354,.197],[0,.68],[-.354,.197]];
      const gem = [[0,.225],[.19,0],[0,-.225],[-.19,0]];
      for (let i=0;i<6;i++) {
        const yaw = i*pi/3;
        function mount(g,color,y,z) {
          g.translate(0,y,z).rotateX(.22).translate(0,.825,.634).rotateY(yaw);
          k.add(g,color,0,0,0);
        }
        mount(relief(crest,.085,.025),0xffbd24,0,0);
        mount(new T.SphereGeometry(.085,8,6),gold,.687,0);
        if (i%3===0) {
          mount(relief(gem,.055,.026),ivory,.23,.085);
          mount(relief(gem,.08,.023).scale(.79,.79,1),0xff167d,.23,.139);
          mount(new T.SphereGeometry(.043,6,4).translate(-.042,0,0),0xffd9f5,.29,.201);
        }
      }
    } else {
      const points = starShape(.351).map(v=>[v.x,v.y]);
      badge(points,0xa14f12,1,0,.45);
      badge(points,0xffe352,.83,.053,.45);
    }
    return accessory(k,root,kid.head);
  }

  // A soft, texture-free falloff for gold pickups.
  function halo(group, x, y, z, radius, opacity) {
    const g = new T.CircleGeometry(radius, 16);
    const colors = new Float32Array(g.attributes.position.count * 4);
    for (let i = 0; i < colors.length; i += 4) colors.set([1,.55,.035,i ? 0 : opacity], i);
    g.setAttribute("color", new T.BufferAttribute(colors,4));
    const m = new T.Mesh(g, new T.MeshBasicMaterial({
      vertexColors:true, toneMapped:false, blending:T.AdditiveBlending,
      side:T.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true
    }));
    m.position.set(x,y,z);
    group.add(m);
  }

  // Radial rings form rounded tips, a cream bevel and a convex golden face.
  // Colours are independent of the room lights so stars stay legible in shade.
  function star() {
    const group = new T.Group(), edge = [], xyz = [], colors = [], index = [];
    const pts = Array.from({length:10}, (_,i) => {
      const a = i*pi/5, r = i%2 ? .048 : .092;
      return new T.Vector2(-Math.sin(a)*r, Math.cos(a)*r);
    });
    pts.forEach((p,i) => {
      const q = i%2 ? .13 : .22;
      const a = p.clone().lerp(pts[(i+9)%10],q);
      const b = p.clone().lerp(pts[(i+1)%10],q);
      edge.push(...new T.QuadraticBezierCurve(a,p,b).getPoints(3));
    });
    const n = edge.length;
    for (const side of [1,-1]) {
      const base = xyz.length/3;
      const layers = [
        [1,0,0xee760c,0xffbe0b], [.98,.012,0xffb60f,0xfffb94],
        [.895,.019,0xffe474,0xffffff], [.84,.020,0xff9c00,0xffdd17],
        [.54,.028,0xffb300,0xfff74e]
      ];
      for (const [r,z,low,high] of layers) {
        const bottom = new T.Color(low), top = new T.Color(high);
        for (const p of edge) {
          xyz.push(r*p.x, r*p.y, side*z);
          colors.push(...bottom.clone().lerp(top, T.MathUtils.clamp(.48+6*p.y-1.8*p.x,0,1)).toArray());
        }
      }
      const center = xyz.length/3;
      xyz.push(0,0,side*.034);
      colors.push(1,.78,.045);
      for (let i = base; i < center; ++i) {
        const j = (i-base+1)%n ? i+1 : i+1-n;
        const [a,b] = side === 1 ? [i,j] : [j,i];
        if (i+n < center) index.push(a,b,b+n,a,b+n,a+n);
        else index.push(a,b,center);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz,3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors,3));
    g.setIndex(index);
    group.add(new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})));
    halo(group,0,0,0,.168,.40);
    return group;
  }

  // World units match the climbing range. The brass bands mark each quarter,
  // with the cloth and finial kept clear of the climber on the left.
  function goal(height = 3.6) {
    const group = new T.Group(), pole = kit(), trim = kit();
    const navy = 0x142c4d, red = 0xef3046;
    pole.cylinder(navy,0,.036,0,.39,.072,24);
    trim.cylinder(gold,0,.077,0,.38,.034,24);
    pole.cylinder(0x146798,0,.110,0,.32,.04,24);
    trim.cylinder(ivory,0,.136,0,.235,.02,24);
    pole.cylinder(0x106c85,0,height/2+.14,0,.094,height+.08,16);
    for(let i=0;i<=4;i++){
      const y=i===0 ? .20 : height*i/4;
      pole.cylinder(navy,0,y,0,.114,.123,16);
      trim.cylinder(i===4?ivory:gold,0,y,0,.12,.071,16);
      if(i<4)trim.cylinder(mint,0,(i+.5)*height/4,0,.096,.025,16);
    }
    pole.cylinder(honey,0,height+.132,0,.122,.055,16);
    pole.add(new T.SphereGeometry(.154,16,10),gold,0,height+.276,0);
    trim.add(new T.SphereGeometry(.039,8,6),ivory,-.07,height+.35,.108);

    // Double-faced pennant with a curled swallowtail and a raised gold star.
    const mid = height-.393;
    function banner(inset,color,depth){
      const s = new T.Shape(), h=.436-inset;
      s.moveTo(.06,h);
      s.bezierCurveTo(.60,h+.12,.95,h-.16,1.42-inset*1.7,h-.015);
      s.lineTo(1.19-inset,0);
      s.lineTo(1.42-inset*1.7,-h-.015);
      s.bezierCurveTo(.95,-h-.16,.60,-h+.12,.06,-h);
      s.closePath();
      trim.add(new T.ExtrudeGeometry(s,{depth,curveSegments:10,bevelEnabled:false}),color,0,mid,-depth/2);
    }
    banner(0,gold,.042);
    banner(.048,red,.056);
    for(let row=0;row<6;row++)for(let col=0;col<2;col++){
      trim.box((row+col)%2 ? ivory:navy,.20+col*.12,mid+.33-row*.12,0,.12,.12,.07);
    }
    const badge=new T.Shape();
    for(let i=0;i<10;i++){
      const angle=i*pi/5, r=i%2 ? .48 : 1;
      const x=-Math.sin(angle)*r,y=Math.cos(angle)*r;
      if(i)badge.lineTo(x,y);else badge.moveTo(x,y);
    }
    badge.closePath();
    for(const [r,depth,color] of [[.349,.079,0xb81b3a],[.311,.09,ivory],[.241,.1,gold]]){
      const g=new T.ExtrudeGeometry(badge,{depth,bevelEnabled:false}).scale(r,r,1);
      trim.add(g,color,.78,mid-.026,-depth/2);
    }
    pole.finish(group);
    return trim.finish(group,false);
  }

  // Planks run across the shorter axis, leaving the landing surface clear.
  function bridge(w,h,d,color = 0x18caba) {
    const k = kit(), width = Math.min(w,d), length = Math.max(w,d);
    const count = T.MathUtils.clamp(Math.round(length/.28),4,12), stride = length/count;
    const radius = Math.min(.024,width*.038,h*.11,stride*.12);
    const shades = [0xffcd83,0xe9aa65,0xffbd69,0xf5b875];
    for (const s of [-1,1]) {
      k.box(0x79402e,width*s*.38,h*.25,0,width*.15,h*.5,length*.96,.012);
    }
    for (let i=0; i<count; ++i) {
      const end = !i || i === count-1;
      const z = (i+.5)*stride-length/2;
      k.box(end?color:shades[i%4],0,h*.732-.001,z,width,h*.536-.002,end?stride:stride*.973,radius);
      for (const s of [-1,1]) {
        const x = width*s*.38;
        k.add(new T.CircleGeometry(radius*1.34,8).rotateX(-pi/2),0x874628,x,h-.001,z);
        k.add(new T.CircleGeometry(radius,8).rotateX(-pi/2),end?ivory:gold,x,h,z);
      }
    }
    const group = k.finish(new T.Group());
    if (w>d)group.rotation.y=pi/2;
    return group;
  }

  // Padded building block with a pale piping seam and rows of stitches.
  function block(w,h,d,color = 0xff8654) {
    const k = kit(), shade = new T.Color(color).multiplyScalar(.65);
    const light = new T.Color(color).lerp(new T.Color(0xffffff),.21);
    const radius = Math.min(w*.1,h*.17,d*.1,.09), gap = .002;
    k.box(shade,0,h*.32,0,w-2*gap,h*.64,d-2*gap,radius);
    k.box(light,0,h*.57,0,w-radius*.44,h*.16,d-radius*.44,h*.065);
    k.box(color,0,h*.81,0,w,h*.38,d,radius);
    // Stitched border and matching fabric buttons, baked into the block.
    for(const s of [-1,1]){
      for(let i=-6;i<=6;i++){
        k.box(light,w*i*.061,h+.003,s*(d*.5-.16),w*.036,.006,.017);
        k.box(light,s*(w*.5-.16),h+.003,d*i*.061,.017,.006,d*.036);
      }
      for(const j of [-1,1]){
        const x=s*(w*.5-.16),z=j*(d*.5-.16);
        k.cylinder(shade,x,h+.004,z,.073,.008,10);
        k.cylinder(ivory,x,h+.012,z,.056,.012,10);
      }
    }
    for (const s of [-1,1]) {
      for (let i=-2;i<=2;++i) {
        k.box(ivory,w*i*.178,h*.32,s*(d/2-gap),w*.084,radius*.24,gap*2);
        k.box(ivory,s*(w/2-gap),h*.32,d*i*.178,gap*2,radius*.24,d*.084);
      }
    }
    return k.finish(new T.Group());
  }

  // White arrows remain readable from above, even in shadow under a shelf.
  function sign(dir,color = 0x137ac9) {
    const k = kit(), shape = new T.Shape();
    k.cylinder(0x703923,0,.018,0,.115,.036);
    k.cylinder(honey,0,.043,0,.092,.017);
    k.cylinder(0xe99f60,0,.185,0,.032,.33);
    k.box(0x203653,0,.425,0,.50,.45,.096,.044);
    k.box(ivory,0,.43,.025,.48,.43,.078,.038);
    k.box(color,0,.43,.036,.445,.395,.065,.032);
    shape.moveTo(-.15,-.046);
    for (const [x,y] of [[.008,-.046],[.008,-.129],[.167,0],[.008,.129],[.008,.046],[-.15,.046]])shape.lineTo(x,y);
    shape.closePath();
    const arrow = new T.ShapeGeometry(shape).rotateZ(dir<0?pi:dir===0?pi/2:0);
    k.add(arrow,0xffffff,0,.43,.072);
    return k.finish(new T.Group(),false);
  }

  // A low floating save badge keeps the finish mast unique.
  function checkpoint() {
    const k = kit(), navy=0x123753;
    k.cylinder(navy,0,.022,0,.208,.044,20);
    k.cylinder(mint,0,.052,0,.183,.022,20);
    k.cylinder(0x008b83,0,.07,0,.128,.022,20);
    k.add(new T.OctahedronGeometry(.062),mint,0,.17,0);
    const check=new T.Shape();
    check.moveTo(-.17,.006);
    for(const [x,y] of [[-.114,.065],[-.041,-.008],[.119,.147],[.172,.09],[-.041,-.123]])check.lineTo(x,y);
    check.closePath();
    for(const side of [-1,1]){
      const face = g=>g.rotateY(side<0?pi:0).rotateX(-.42);
      function layer(g,tint,z){
        k.add(face(g),tint,0,.531+side*z*Math.sin(.42),side*z*Math.cos(.42));
      }
      layer(new T.CircleGeometry(.27,24),mint,.04);
      layer(new T.CircleGeometry(.229,24),0x007b78,.046);
      layer(new T.ShapeGeometry(check),0xffffff,.052);
    }
    k.add(new T.CylinderGeometry(.294,.294,.073,24).rotateX(pi/2-.42),navy,0,.531,0);
    return k.finish(new T.Group(),false);
  }

  function chest() {
    const group = new T.Group(), base = kit(), top = kit();
    const lid = group.userData.lid = new T.Group();
    lid.position.set(0,.16,-.127);
    group.add(lid);
    base.box(0x954421,0,.082,0,.38,.15,.246,.012);
    for (const y of [.022,.148])base.box(gold,0,y,0,.398,.024,.267,.007);
    base.box(0x553326,0,.16,0,.352,.005,.228);
    top.box(0xbe5524,0,.047,.127,.38,.094,.247,.031);
    top.box(honey,0,.011,.127,.398,.019,.267,.006);
    for (const s of [-1,1]) {
      base.box(honey,s*.126,.079,0,.032,.15,.256,.005);
      top.box(gold,s*.126,.05,.127,.033,.1,.26,.012);
      base.box(0xe92f64,s*.126,.084,.13,.012,.012,.006);
    }
    top.box(gold,0,-.009,.266,.078,.079,.018,.008);
    top.add(new T.OctahedronGeometry(.028),mint,0,-.009,.278);
    top.finish(lid);
    return base.finish(group);
  }

  function arrow() {
    const k = kit();
    for (const y of [.047,.129]) {
      for (const s of [-1,1]) {
        const arm = new T.RoundedBoxGeometry(.119,.031,.015,1,.007);
        k.add(arm.rotateZ(-s*.701),mint,s*.040,y,0);
      }
    }
    return k.finish(new T.Group(),false);
  }

  function pad(radius) {
    const k = kit(), tube = Math.min(radius*.136,.056), rim = radius-tube;
    for (let i=0; i<6; ++i) {
      const a = i*pi/3+pi/6, x = rim*Math.cos(a), z = rim*Math.sin(a);
      k.cylinder(0x20539b,x,.082,z,tube*.61,.147);
      k.cylinder(0xf14342,x,.022,z,tube*.88,.044);
      const seam = new T.TorusGeometry(rim,tube*1.057,12,2,.077);
      k.add(seam.rotateZ(a-.0385).rotateX(-pi/2),0x078e8b,0,.21-tube,0);
    }
    k.add(new T.TorusGeometry(rim,tube,12,40).rotateX(pi/2),0x12d4c6,0,.21-tube,0);
    k.cylinder(0x273949,0,.194,0,rim-tube*.54,.014,40);
    k.add(new T.TorusGeometry((rim-tube)*.9,.003,5,38).rotateX(pi/2),mint,0,.201,0);
    return k.finish(new T.Group());
  }

  // Reuse the office trampoline. Only its height is reduced on the level
  // runway, leaving the outer group free to compress under the player's feet.
  function finishPad() {
    const group = new T.Group(), frame = pad(.74), target = kit();
    frame.scale.set(.48/.74,.086/.201,.48/.74);
    group.add(frame);
    // The gold ring outlines the full-power zone. Its double arrow points
    // along local -Z, so the whole trampoline can be aimed at the flag.
    target.add(new T.RingGeometry(.192,.21,40).rotateX(-pi/2),gold,0,.091,0);
    const chevron = new T.Shape();
    chevron.moveTo(0,.061);
    chevron.lineTo(.129,-.012);chevron.lineTo(.129,-.072);
    chevron.lineTo(0,.001);
    chevron.lineTo(-.129,-.072);chevron.lineTo(-.129,-.012);
    chevron.closePath();
    for (const z of [-.064,.043]) {
      target.add(new T.ShapeGeometry(chevron).rotateX(-pi/2),gold,0,.091,z);
    }
    return target.finish(group,false);
  }

  function platform(w,h,d) {
    const k = kit();
    k.box(0x0f9299,0,h*.42,0,w*.98,h*.78,d*.98,h*.13);
    k.box(mint,0,h*.34,0,w,h*.17,d,h*.075);
    for (const i of [-1,0,1]) {
      k.box(i ? 0xf1bd82 : 0xffdda1,0,h*.85,d*i/3,w,h*.3,d*.328,h*.055);
    }
    for (const s of [-1,1]) {
      k.box(honey,w*s*.39,h*.51,0,w*.063,h*.95,d,.008);
    }
    return k.finish(new T.Group());
  }

  // Keep the paired arrows parallel to the actual track, independent of
  // the camera. The entire tread, bumpers and hover engine share one mesh.
  function shuttle(w,h,d,color=0x139ad4,axis="x") {
    const k=kit(), along=axis==="z"?d:w, across=axis==="z"?w:d;
    const rubber=0x102444, tread=0x143960, strip=0x65fff1;
    k.box(rubber,0,.19*h,0,along*.82,.38*h,across*.82,.12*h);
    k.box(strip,0,.30*h,0,along*.91,.14*h,across*.91,.053*h);
    k.box(tread,0,.51*h,0,along*.97,.32*h,across*.97,.092*h);
    k.box(color,0,.79*h,0,along*.982,.34*h,across*.982,.11*h);
    k.box(rubber,0,.93*h,0,along*.845,.11*h,across*.70,.045*h);
    for(const s of [-1,1]){
      // A continuous light strip in the gap between the corner guards.
      k.box(strip,0,.52*h,s*.486*across,along*.55,.11*h,.013*across);
      k.box(strip,s*.486*along,.52*h,0,.013*along,.11*h,.45*across);
      for(const j of [-1,1]){
        const x=s*.415*along,z=j*.43*across;
        k.box(honey,x,.664*h,z,.17*along,.642*h,.14*across,.063*h);
        print(k,rubber,x,h,z,.045*along,.091*across);
      }
      print(k,strip,0,h,s*.43*across,along*.57,across*.035);
      for(const i of [0,1]){
        const a=new T.Shape();
        a.moveTo(-.096,.274);a.lineTo(.014,.274);a.lineTo(.14,0);
        a.lineTo(.014,-.274);a.lineTo(-.096,-.274);a.lineTo(.03,0);a.closePath();
        const g=new T.ShapeGeometry(a).scale(along,across,1).rotateZ(s<0?pi:0).rotateX(-pi/2);
        k.add(g,i?0xffffff:strip,s*(.104+i*.154)*along,h,0);
      }
    }
    const group=k.finish(new T.Group());
    if(axis==="z")group.rotation.y=pi/2;
    return group;
  }

  // A pair of vertical arrows and an hourglass distinguish these decks
  // even for players who cannot distinguish the teal and amber paint.
  function challengeDeck(w,h,d,timed) {
    const k=kit(),dark=0x162140,rim=timed?0xf85b25:0x068d83,light=timed?0xffda69:0x6effdb;
    const unit=Math.min(w,d);
    k.box(dark,0,h*.27,0,w*.89,h*.54,d*.89,h*.1);
    k.box(light,0,h*.39,0,w*.96,h*.12,d*.96,.012);
    k.box(rim,0,h*.69,0,w,h*.48,d,h*.09);
    k.box(dark,0,h*.93,0,w*.83,h*.10,d*.74,.014);
    for(const s of [-1,1]){
      k.box(light,s*w*.454,h*.70,0,w*.044,h*.54,d*.64,.013);
      for(const side of [-1,1]){
        k.box(dark,s*w*.429,h*.686,side*d*.42,w*.12,h*.584,d*.132,.014);
        print(k,light,s*w*.429,h,side*d*.42,w*.056,d*.062);
      }
      const symbol=new T.Shape();
      if(timed){
        symbol.moveTo(-.172,.184);symbol.lineTo(-.172,.131);
        symbol.lineTo(-.04,.021);symbol.lineTo(.04,.021);
        symbol.lineTo(.172,.131);symbol.lineTo(.172,.184);
        print(k,light,0,h,s*.241*unit,.423*unit,.054*unit);
      }else{
        symbol.moveTo(-.12,.144);symbol.lineTo(0,.307);symbol.lineTo(.12,.144);
        symbol.lineTo(.052,.144);symbol.lineTo(.052,-.208);
        symbol.lineTo(-.052,-.208);symbol.lineTo(-.052,.144);
      }
      symbol.closePath();
      k.add(new T.ShapeGeometry(symbol).scale(unit,unit,1).rotateZ(s<0?pi:0).rotateX(-pi/2),
        s<0?light:0xffffff,timed?0:-s*.158*unit,h,0);
    }
    const group=k.finish(new T.Group());
    if(timed){
      const meter=kit();
      for(const s of [-1,1])meter.box(ivory,0,h,s*d*.43,.646*w,.013,.037*d);
      const bars=meter.finish(new T.Group(),false);
      group.userData.meter=bars;
      group.add(bars);
    }
    return group;
  }

  // Office stationery. The printed faces use the same vertex colours as the
  // solids, so each platform is one mesh with no image or font dependencies.
  function print(k,color,x,y,z,w,d) {
    k.add(new T.PlaneGeometry(w,d).rotateX(-pi/2),color,x,y,z);
  }
  function dot(k,color,x,y,z,r) {
    k.add(new T.CircleGeometry(r,16).rotateX(-pi/2),color,x,y,z);
  }
  function digit(k,color,x,y,z,size,n) {
    if(n===1){
      print(k,color,x,y,z,size*.78,size*4.68);
      print(k,color,x-size*.73,y,z-size*1.67,.68*size,.74*size);
      print(k,color,x,y,z+2*size,2.56*size,.68*size);
      return;
    }
    const mask=[63,6,91,79,102,109,125,7,127,111][n];
    const bars=[[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1],[0,0]];
    for(const [i,[u,v]] of bars.entries()){
      if(!(mask&(1<<i)))continue;
      if(!u)print(k,color,x,y,z+v*size,2.68*size,.68*size);
      else{
        const edge=(mask&(v<0?1:8))?1.66:2.34;
        const mid=(mask&64)?.34:0;
        print(k,color,x+u*size,y,z+v*(mid+edge)*size/2,.68*size,(edge-mid)*size);
      }
    }
  }

  function folder(w,h,d,color=0x407de5) {
    const k=kit(), edge=new T.Color(color).multiplyScalar(.55), s=Math.min(w,d);
    const gap=Math.min(.005,h*.018), t=Math.min(h*.12,s*.026), r=Math.min(t*.42,s*.016);
    // Spine at left, stamped label and four projecting section dividers.
    k.box(edge,0,t/2,0,w,t,d,r);
    k.box(0xfff3d8,-.012*w,h*.5,0,w*.89,h-1.65*t,d*.95);
    for(let i=0;i<4;i++){
      const y=(.24+i*.16)*h;
      k.box(0xd6b58d,.01*w,y,.475*d,w*.84,h*.022,.003*d);
      k.box([0xec486b,honey,mint,0x885ce9][i],.46*w,y,(i-1.5)*d*.213,w*.08,t*.75,d*.186,r*.5);
    }
    k.box(edge,-w*.455,h/2,0,.09*w,h-t,d*.987,r);
    k.box(color,-w*.032,(h-t/2)-gap*3,0,w*.936,t,d,r);
    for(const z of [-.32,0,.32]){
      const x=-w*.366;
      dot(k,0xe0edfa,x,h-gap*2,z*d,.033*s);
      dot(k,0x20365b,x,h-gap,z*d,.016*s);
      print(k,0xdceeff,-w*.438,h,z*d,.124*w,.012*s);
    }
    print(k,0xfffcf4,.043*w,h-gap*2,-d*.15,.5*w,d*.336);
    print(k,edge,.043*w,h-gap,-d*.27,.5*w,d*.052);
    for(const i of [0,1,2])print(k,0x8293ab,(.03-i*.03)*w,h,-d*(.18-i*.06),w*(.39-i*.06),d*.019);
    print(k,honey,w*.325,h-gap,0,w*.034,d*.995);
    return k.finish(new T.Group());
  }

  function key(w,h,d,color=0x338bfa,label="↑") {
    const k=kit(),s=Math.min(w,d),gap=Math.min(.009,h*.022);
    const ink=new T.Color(color),rim=ink.clone().multiplyScalar(.49);
    const glyph=ink.g>.54&&ink.r>.72?0x20335c:0xfffdf1;
    const r=Math.min(h*.115,s*.065);
    k.box(0x233051,0,h*.117,0,w,h*.234,d,r);
    k.box(rim,0,h*.26,0,.964*w,h*.149,d*.964,r*.65);
    // The key shoulders taper away from the flat top, as on a mechanical keyboard.
    const capH=h*.71-gap*2;
    const cap=new T.RoundedBoxGeometry(.958*w,capH,.958*d,1,r);
    const pos=cap.attributes.position;
    for(let i=0;i<pos.count;i++){
      const taper=1-.13*(.5+pos.getY(i)/capH);
      pos.setXYZ(i,pos.getX(i)*taper,pos.getY(i),pos.getZ(i)*taper);
    }
    cap.computeVertexNormals();
    k.add(cap,ink,0,h*.29+capH*.5,0);
    if(/^\d$/.test(label)){
      digit(k,glyph,0,h,0,s*.099,Number(label));
    }else if(label){
      const glyphShape=new T.Shape();
      const path=label==="↵"
        ? [[-.29,-.08],[-.08,.126],[-.08,-.008],[.105,-.008],[.105,.245],[.252,.245],[.252,-.147],[-.08,-.147],[-.08,-.283]]
        : [[0,.28],[.273,.01],[.175,-.087],[.069,.019],[.069,-.26],[-.069,-.26],[-.069,.019],[-.175,-.087],[-.273,.01]];
      for(const [i,[x,y]] of path.entries()){
        if(!i)glyphShape.moveTo(x*s,y*s);
        else glyphShape.lineTo(x*s,y*s);
      }
      glyphShape.closePath();
      const angle={"←":pi/2,"→":-pi/2,"↓":pi}[label]||0;
      const stamp=new T.ShapeGeometry(glyphShape).rotateZ(angle).rotateX(-pi/2);
      k.add(stamp.clone(),rim,0,h-gap,.017*s);
      k.add(stamp,glyph,0,h,0);
    }
    return k.finish(new T.Group());
  }

  function ruler(w,h,d,color=0x04a899) {
    const k=kit(),horizontal=w>=d,L=Math.max(w,d),B=Math.min(w,d);
    const gap=Math.min(.004,h*.014),r=Math.min(B*.027,h*.125);
    const ink=0x693912;
    k.box(0x995028,0,h*.32,0,w,h*.64,d,r);
    k.box(color,0,h*.54,0,w*.992,h*.23,d*.992,r*.4);
    k.box(0xffce66,0,h*.81-gap,0,w,h*.38-gap*2,d,r);
    function line(tint,x,z,width,length){
      if(horizontal)print(k,tint,x,h-gap,z,width,length);
      else print(k,tint,z,h-gap,-x,length,width);
    }
    line(color,0,.376*B,L*.978,B*.106);
    line(ivory,0,.28*B,L*.955,.018*B);
    const n=T.MathUtils.clamp(Math.round(L/B*2),3,9);
    const unit=L*.72/n, size=Math.min(B*.055,unit*.107);
    for(let i=0;i<=n*10;i++){
      const major=i%10===0,mid=i%5===0;
      const u=(i/10-n/2)*unit;
      const length=B*(major?.295:mid?.185:.11);
      line(ink,u,length/2-.465*B,unit*(major?.046:.021),length);
      if(major)digit(k,ink,horizontal?u:B*.045,h,horizontal?B*.045:-u,size,i/10);
    }
    const x=horizontal?-L*.45:0,z=horizontal?0:L*.45;
    dot(k,ivory,x,h-gap,z,Math.min(.031*L,.136*B));
    dot(k,ink,x,h,z,Math.min(.023*L,.095*B));
    return k.finish(new T.Group());
  }

  function copier(w,h,d,color=0x1a92de) {
    const k=kit(),s=Math.min(w,d),r=Math.min(.044*s,h*.053),gap=Math.min(.004,.012*h);
    const shell=0xe6edf5,navy=0x223554,shadow=0x627b9b;
    k.box(navy,0,h*.074,-.032*d,w*.918,h*.148,d*.834,r);
    k.box(shell,0,h*.282,-.037*d,w*.963,h*.39,d*.88,r);
    k.box(shadow,0,h*.287,d*.406,w*.78,h*.233,d*.027,r*.34);
    k.box(0xf8fbff,0,h*.287,d*.425,w*.755,h*.208,d*.02,r*.22);
    k.box(navy,0,h*.324,d*.437,w*.27,h*.061,d*.022,r*.35);
    // Visible spring rails underneath the output tray and a sheet coming out.
    k.box(navy,0,h*.61,-.12*d,w*.926,h*.31,d*.66,r);
    for(const sign of [-1,1]){
      k.box(shell,sign*.421*w,h*.60,-.037*d,.127*w,h*.34,.88*d,r);
      for(let i=0;i<3;i++)k.box(shadow,sign*.42*w,h*(.54+.061*i),.407*d,.071*w,h*.026,.012*d);
      k.cylinder(shadow,sign*.249*w,h*.467,d*.452,r*.43,h*.107);
      for(const i of [0,1,2])k.cylinder(navy,sign*.249*w,h*(.43+.031*i),d*.452,r*.77,.013*h,8);
    }
    k.box(color,0,h*.53,.347*d,w*.674,.067*h,d*.306,r*.34);
    k.box(0xffffff,0,h*.572,.337*d,w*.531,.028*h,d*.302);
    k.box(shell,0,h*.767,0,w,h*.142,d,r);
    k.box(navy,0,h*.858,0,w*.975,h*.076,d*.977,r*.45);
    k.box(color,0,h*.927-gap*1.5,0,w*.973,h*.146-3*gap,d*.971,r);
    // Scanner lid, page icon, LCD and three buttons face the overhead camera.
    print(k,navy,0,h-gap*2.5,-d*.075,w*.853,d*.628);
    print(k,0x9ff7ed,0,h-gap*2,-d*.075,w*.804,d*.586);
    print(k,0xf8ffff,0,h-gap*1.5,-d*.075,w*.466,d*.49);
    const icon=new T.Shape();
    icon.moveTo(-.125,0);icon.absarc(0,0,.125,pi,0,true);
    icon.lineTo(.15,-.162);
    for(let i=0;i<3;i++)icon.quadraticCurveTo(.1-i*.1,-.12,.05-i*.1,-.162);
    icon.closePath();
    k.add(new T.ShapeGeometry(icon,6).scale(s,s,1).rotateX(-pi/2),color,0,h-gap,-d*.10);
    for(const sign of [-1,1])dot(k,navy,.052*s*sign,h,-d*.10,.022*s);
    dot(k,navy,0,h,-d*.10+.049*s,.014*s);
    print(k,navy,-w*.15,h-gap*2,d*.335,.516*w,d*.114);
    print(k,0x59ffdc,-w*.27,h-gap,d*.335,.224*w,d*.05);
    for(const [i,tint] of [0xff5a64,ivory,0x54ffb4].entries()){
      const x=(.17+i*.103)*w;
      dot(k,navy,x,h-gap*2,d*.335,s*.048);
      dot(k,tint,x,h,d*.335,s*.035);
    }
    return k.finish(new T.Group());
  }

  // Each connector is one solid prop resting on the street or a real roof.
  function plinth(w,h,d,tint,kind) {
    const k=kit(),wood=kind==="wood",tile=kind==="tile";
    const trim=wood?0xf6bc69:tile?0x497391:0xd5c9aa,edge=wood?0x713c23:tile?0x203859:0x595444;
    const rim=Math.min(.09,h*.12);
    k.box(tint,0,h/2,0,w,h,d);
    for(const y of [rim*.55,h-rim*.55])k.box(trim,0,y,0,w+.02,rim,d+.02);
    if(wood){
      for(const s of [-1,1]){
        for(const t of [-1,1])k.box(edge,s*(w/2-.055),h/2,t*(d/2-.055),.13,h-.01,.13);
        const dh=h-2*rim;
        k.add(new T.BoxGeometry(Math.hypot(w-.2,dh),.09,.024).rotateZ(s*Math.atan2(dh,w-.2)),trim,0,h/2,s*d/2);
        k.add(new T.BoxGeometry(.024,.09,Math.hypot(d-.2,dh)).rotateX(s*Math.atan2(dh,d-.2)),trim,s*w/2,h/2,0);
      }
      for(let i=-2;i<=2;i++)k.box(i%2?tint:0xcb8747,w*i/5,h+.005,0,w/5-.016,.012,d-.04);
    }else{
      const rows=Math.max(1,Math.floor(h/(tile?1:.46)));
      for(let i=1;i<rows;i++)k.box(edge,0,h*i/rows,0,w+.012,.028,d+.012);
      if(tile){
        for(let i=0;i<rows;i++)k.box(0x25445e,0,h*(i+.5)/rows,0,w+.008,.42*h/rows,d+.008);
        for(const s of [-1,1])for(const t of [-1,1])k.box(trim,s*(w/2-.05),h/2,t*(d/2-.05),.128,h,.128);
      }
      for(const s of [-1,1]){
        k.box(trim,0,h,s*(d/2-.08),w-.06,.017,.09);
        k.box(trim,s*(w/2-.08),h,0,.09,.017,d-.06);
      }
    }
    return k.finish(new T.Group());
  }

  function cabinet(w,h,d) {
    const k=kit(),count=Math.max(1,Math.round(h/1.48)),rise=h/count;
    k.box(0x425372,0,h/2,0,w-.12,h,d-.14);
    for(let i=0;i<count;i++){
      const y=rise*(i+.5);
      k.box(i%2?0xadbfd3:0xc7d6e0,0,y,0,w-.09,rise-.046,d-.11);
      for(const side of [-1,1]){
        k.box(0x394c64,0,y+.12,side*(d/2-.05),w*.38,.11,.065);
        k.box(0xf6fbff,0,y-.16,side*(d/2-.05),w*.24,.18,.028);
        k.box(0x61768b,side*(w/2-.04),y,0,.032,.115,d*.26);
      }
    }
    k.box(0x61768b,0,h-.044,0,w-.04,.088,d-.04);
    return k.finish(new T.Group());
  }

  // Keep the small silhouettes readable against bright and dark stages.
  const navy=0x0b2b63, blue=0x146cf0, cyan=0x00d5ff, ice=0xeaffff, orange=0xff6815;
  // The grip, arm and barrel pivot together at the shoulder. Work in the
  // runner's local frame to predict the muzzle without moving the visible
  // character when the player is only moving the reticle.
  const fireHold=.34,grip=new T.Quaternion().setFromEuler(new T.Euler(-1.21,0,-.26));
  const upAxis=new T.Vector3(0,1,0),sideAxis=new T.Vector3(1,0,0);
  const shoulder=new T.Vector3(),reach=new T.Vector3(),tilt=new T.Quaternion();
  function handY(kid){return kid.style==="X"?-.32:-.49}
  function sightPose(kid,nozzle,target,pose){
    const root=kid.group,s=root.scale.x;
    shoulder.copy(kid.armL.position).applyQuaternion(kid.body.quaternion).add(kid.body.position);
    reach.set(0,handY(kid),0).applyQuaternion(grip).add(nozzle.position);
    const dx=(target.x-root.position.x)/s,dz=(target.z-root.position.z)/s;
    const distance=Math.hypot(dx,dz);
    // Allow for the off-centre hand. The target stays on the exact tapped ray.
    const side=shoulder.x+reach.x;
    const offset=Math.asin(Math.max(-1,Math.min(1,side/Math.max(.001,distance))));
    pose.yaw=distance>.001?Math.atan2(dx,dz)-offset:root.rotation.y;
    const forward=distance*Math.cos(offset)-shoulder.z;
    const height=(target.y-root.position.y)/s-shoulder.y;
    const lift=Math.asin(Math.max(-1,Math.min(1,reach.y/Math.max(.001,Math.hypot(forward,height)))));
    pose.pitch=Math.max(-1.56,Math.min(1.56,lift-Math.atan2(height,Math.max(.001,forward))));
    return pose.origin.copy(reach).applyAxisAngle(sideAxis,pose.pitch).add(shoulder)
      .applyAxisAngle(upAxis,pose.yaw).multiplyScalar(s).add(root.position);
  }
  function firePose(kid,gun,pitch,kick){
    const arm=kid.armL;
    tilt.setFromAxisAngle(sideAxis,pitch-kick*.11);
    arm.quaternion.copy(kid.body.quaternion).invert().multiply(tilt).multiply(grip);
    gun.position.set(0,handY(kid),0);
    gun.quaternion.copy(grip).invert();
  }

  function blaster(){
    const k=kit(),g=new T.Group();
    g.name="adventure-blaster";
    const barrel=(color,r,z,len,y=.19)=>k.add(
      new T.CylinderGeometry(r,r,len,20).rotateX(pi/2),color,0,y,z);
    // Grip centred on the tip of the arm. Forward is the character's +Z.
    k.add(new T.RoundedBoxGeometry(.155,.345,.164,1,.034).rotateX(.21),navy,0,-.013,0);
    k.box(blue,0,-.158,-.031,.172,.07,.18,.024);
    k.box(orange,0,.012,.141,.065,.13,.05,.022);
    k.box(navy,0,.086,.157,.258,.109,.55,.042);
    k.box(ice,0,.181,.135,.293,.213,.64,.068);
    k.box(blue,0,.237,.055,.31,.143,.515,.065);
    // Rounded top reservoir and a small catch at its rear.
    barrel(navy,.131,.029,.433,.331);
    barrel(cyan,.14,.038,.37,.335);
    for(const z of [-.127,.20])barrel(ice,.146,z,.049,.335);
    barrel(orange,.103,-.21,.075,.335);
    barrel(gold,.077,-.254,.025,.335);
    // A small, inset pressure dial faces the player just behind the tank.
    barrel(navy,.067,-.268,.012,.335);
    for(let i=-2;i<=2;i++){
      const a=i*.56;
      k.add(new T.BoxGeometry(.009,.015,.004).rotateZ(a),i===-2?orange:ice,
        -.048*Math.sin(a),.335+.048*Math.cos(a),-.276);
    }
    k.add(new T.BoxGeometry(.014,.054,.005).rotateZ(-.69),gold,.012,.347,-.278);
    barrel(cyan,.014,-.282,.006,.335);
    k.box(ice,-.055,.466,.035,.043,.018,.247,.008);
    barrel(blue,.149,.419,.204);
    barrel(navy,.17,.501,.085);
    barrel(orange,.181,.58,.122);
    barrel(navy,.184,.552,.013);
    barrel(ice,.185,.569,.016);
    barrel(gold,.183,.629,.045);
    barrel(navy,.127,.657,.017);
    barrel(cyan,.089,.669,.018);
    for(const side of [-1,1]){
      k.box(blue,side*.148,.168,.112,.022,.137,.296,.01);
      for(const z of [-.072,.016,.104])k.box(ice,side*.138,.335,z,.011,.059,.023);
      for(let i=0;i<2;i++)k.add(new T.BoxGeometry(.024,.088,.041).rotateX(.49),
        gold,side*.155,.168,.073+i*.092);
    }
    k.finish(g);
    // Give the coloured casing a little fill light in the night market.
    finishWaterCasing(g.children[0]);
    g.children[0].material.emissive.setHex(0x041729);
    const muzzle=new T.Object3D();
    muzzle.name="nozzle";muzzle.position.set(0,.19,.682);g.add(muzzle);
    return g;
  }

  // A refill is a miniature of the blaster's blue reservoir, not loose rounds.
  // The curved label wraps all the way around for free camera rotation.
  function ammo(){
    const g=new T.Group(),k=kit();
    for(const side of [-1,1]){
      k.cylinder(navy,0,side*.163,0,.183,.054,28);
      k.cylinder(orange,0,side*.198,0,.195,.049,28);
      k.cylinder(gold,0,side*.217,0,.188,.022,28);
      k.cylinder(ice,0,side*.146,0,.181,.019,28);
    }
    k.cylinder(navy,0,.235,0,.131,.029,20);
    k.cylinder(cyan,0,.254,0,.093,.015,20);
    k.finish(g,false);
    const label=canvasTex(512,160,(c,w,h)=>{
      const sky=c.createLinearGradient(0,0,0,h);
      sky.addColorStop(0,"#0647c2");sky.addColorStop(.18,"#0ddfff");
      sky.addColorStop(.68,"#0779fc");sky.addColorStop(1,"#0a2694");
      c.fillStyle=sky;c.fillRect(0,0,w,h);
      for(const x of [0,256,512]){
        const gloss=c.createLinearGradient(x-100,0,x+100,0);
        gloss.addColorStop(0,"#00216299");gloss.addColorStop(.20,"#ffffffa0");
        gloss.addColorStop(.28,"#ffffff00");gloss.addColorStop(.74,"#00137400");gloss.addColorStop(1,"#001259aa");
        c.fillStyle=gloss;c.fillRect(x-128,0,256,h);
        c.beginPath();c.arc(x,80,66,0,pi*2);
        c.fillStyle="#073998";c.fill();c.strokeStyle="#a8ffff";c.lineWidth=6;c.stroke();
        c.beginPath();c.moveTo(x+2,22);c.lineTo(x+35,22);c.lineTo(x+9,67);
        c.lineTo(x+43,67);c.lineTo(x-24,140);c.lineTo(x-9,92);
        c.lineTo(x-42,92);c.closePath();c.lineJoin="round";
        c.strokeStyle="#ff8b09";c.lineWidth=5;c.stroke();c.fillStyle="#fff873";c.fill();
      }
    });
    g.add(new T.Mesh(new T.CylinderGeometry(.175,.175,.293,32,1,true),
      new T.MeshBasicMaterial({map:label,toneMapped:false})));
    return g;
  }

  function waterBolt(){
    const k=kit();
    // A rounded droplet with a bright leading glint and progressively smaller beads.
    const drop=(x,y,z,r,depth)=>{
      k.add(new T.SphereGeometry(r,14,10).scale(1,1,depth),cyan,x,y,z);
      k.add(new T.SphereGeometry(r*.62,10,7).scale(1,1,depth),0x80ffff,x,y+r*.29,z+r*.41);
      k.add(new T.SphereGeometry(r*.27,8,6),0xffffff,x-r*.39,y+r*.76,z+r*.27);
    };
    drop(0,0,0,.105,1.24);
    k.add(new T.ConeGeometry(.082,.30,12).rotateX(-pi/2),0x299eff,0,0,-.193);
    drop(.049,.018,-.225,.043,1.44);
    drop(-.054,.031,-.321,.034,1.2);
    drop(.018,-.013,-.423,.026,1.14);
    const g=k.finish(new T.Group(),false);
    g.add(new T.Mesh(new T.TorusGeometry(.116,.011,5,18),
      new T.MeshBasicMaterial({color:ice,toneMapped:false})));
    return g;
  }

  // Floating treasure pavilion and a ribbon-wrapped gift. The gold inlay on
  // the landing and the marker at the fork use the same four-point star.
  function secretDeck(w){
    const g=new T.Group(),k=kit(),indigo=0x292348;
    k.box(indigo,0,.095,0,w-.08,.19,w-.08,.07);
    k.box(honey,0,.176,0,w,.052,w,.024);
    k.box(0x774592,0,.215,0,w-.06,.05,w-.06,.023);
    for(let i=0;i<4;i++){
      const a=i*pi/2;
      k.add(new T.BoxGeometry(w*.6,.014,.036).rotateY(a),gold,Math.sin(a)*w*.39,.242,Math.cos(a)*w*.39);
      k.add(new T.OctahedronGeometry(.074),ivory,Math.sin(a+pi/4)*w*.51,.24,Math.cos(a+pi/4)*w*.51);
    }
    return k.finish(g);
  }
  function parcel(kind){
    const k=kit(),tint=kind==="life"?0xf23760:kind==="ammo"?0x168beb:0xab55e7;
    k.box(tint,0,0,0,.39,.32,.39,.04);
    k.box(0xffd065,0,.082,0,.421,.04,.421,.018);
    k.box(tint,0,.136,0,.423,.076,.423,.026);
    for(let i=0;i<2;i++)k.box(gold,0,.01,0,i?.437:.083,.35,i?.083:.437,.014);
    for(const s of [-1,1])k.add(new T.TorusGeometry(.08,.029,6,14).scale(1,.67,1).rotateZ(s*.52),ivory,s*.079,.24,0);
    k.add(new T.OctahedronGeometry(.066),gold,0,.212,.02);
    const g=k.finish(new T.Group());
    halo(g,0,.02,0,.62,.56);
    return g;
  }

  // Each moving limb is still one draw, including cuffs and held objects.
  // The boss owns its pose. Never animate the source display or the hit target.
  function bossJoint(mesh,pivot,direction,swing,step=false){
    mesh.geometry.translate(-pivot.x,-pivot.y,-pivot.z);
    mesh.position.copy(pivot);
    mesh.userData.bossJoint={direction,swing,step};
  }
  // Bake just the selected figurine, in its own coordinates. The display's
  // turntable, platform, nameplate and contact shadow stay in the scenery.
  function champion(source){
    const model=new T.Group();
    const parts=new Map(),bones=new Map(),eyes=figurineRoots.get(source)?.eyes;
    model.userData.runFigure=source.userData.runFigure;
    source.updateWorldMatrix(true,true);
    const local=source.matrixWorld.clone().invert(),transform=new T.Matrix4();
    source.traverse(o=>{
      if(!o.isMesh||o.userData.runClockRotor||Array.isArray(o.material))return;
      const m=o.material;
      if(m.transparent&&!m.depthWrite&&o.geometry.type==="PlaneGeometry")return;
      let bone;
      for(let part=o;part&&part!==source;part=part.parent){
        if(Array.isArray(eyes)&&eyes.includes(part)){bone="eyes";break}
        bone=figurineBones.get(part);
        if(bone)break;
      }
      transform.multiplyMatrices(local,o.matrixWorld);
      // At boss scale the curved helmet can cover the eyes. Keep the face
      // details in front of the visor without moving the original display.
      if(o.userData.maskDepth)transform.elements[14]=o.userData.maskDepth;
      const g=o.geometry.clone();
      if(o.userData.runClockSolid){
        // Remove the rotor from the boss copy only, before measuring its height.
        for(const a of [...Object.values(g.attributes),...(g.morphAttributes.position||[])]){
          a.count=o.userData.runClockSolid;
          a.array=a.array.subarray(0,a.count*a.itemSize);
        }
        g.boundingBox=g.boundingSphere=null;
      }
      g.applyMatrix4(transform);
      if(o.userData.runClockSolid){
        for(const a of g.morphAttributes.position||[])a.applyMatrix4(transform);
        const piece=new T.Mesh(g,m.clone());
        model.add(piece);
        if(bone)bones.set(piece,bone);
      }else if(o.userData.runAura){
        // Keep the castle figurine's translucent glow out of the opaque body batch.
        const aura=new T.Mesh(g,m.clone());
        aura.material.depthWrite=false;
        aura.userData.runAura=true;
        model.add(aura);
      }else if(m.map){
        // The stage owns the face texture. Only the material flashes on a hit.
        const surface=m.clone();
        surface.userData.stationTexture=true;
        model.add(new T.Mesh(g,surface));
      }else{
        if(!g.attributes.normal)g.computeVertexNormals();
        if(!parts.has(bone))parts.set(bone,kit());
        parts.get(bone).add(g,m.color,0,0,0);
      }
    });
    for(const [bone,batch] of parts){
      batch.finish(model);
      if(bone)bones.set(model.children.at(-1),bone);
    }
    const bounds=new T.Box3().setFromObject(model,true);
    const scale=1.56/(bounds.max.y-bounds.min.y);
    for(const mesh of model.children){
      mesh.geometry.translate(0,-bounds.min.y,0).scale(scale,scale,scale);
      for(const a of mesh.geometry.morphAttributes.position||[])
        a.applyMatrix4(new T.Matrix4().makeScale(scale,scale,scale).setPosition(0,-bounds.min.y*scale,0));
      const bone=bones.get(mesh);
      if(bone==="eyes"){
        mesh.geometry.computeBoundingBox();
        mesh.geometry.boundingBox.getCenter(mesh.position);
        mesh.geometry.translate(-mesh.position.x,-mesh.position.y,-mesh.position.z);
        mesh.userData.bossEyes=true;
      }else if(bone){
        transform.multiplyMatrices(local,bone.parent.matrixWorld);
        const pivot=bone.pivot.clone().applyMatrix4(transform);
        pivot.y-=bounds.min.y;
        bossJoint(mesh,pivot.multiplyScalar(scale),bone.direction.clone().transformDirection(transform),bone.swing,bone.step);
      }
      mesh.castShadow=mesh.receiveShadow=!mesh.userData.runAura;
    }
    // A small floating crown leaves the hair, face and weapons unobstructed.
    const crown=kit();
    crown.cylinder(0xb35816,0,1.755,0,.192,.082,16);
    crown.cylinder(gold,0,1.72,0,.206,.034,16);
    for(let i=0;i<8;i++){
      const a=i*pi/4,h=i%2?.13:.21;
      crown.add(new T.ConeGeometry(.093,h,5),gold,.156*Math.sin(a),1.78+h/2,.156*Math.cos(a));
    }
    crown.add(new T.OctahedronGeometry(.065).scale(1,1.3,.6),0xff2452,0,1.778,.205);
    crown.finish(model,false);
    return model;
  }

  // The first four designs come from the original ghost battles. Choose
  // them by appearance, independent of the course number and difficulty.
  const kingColors={glutton:0xfc673f,mech:0x197fe8,martial:0xe33155,overlord:0x9343de};
  function monarch(id,home){
    if(!kingColors[id]){
      let source;
      home.traverse(o=>{
        if(!source&&o.userData.runFigure===id)source=o;
      });
      if(source)return champion(source);
      id="glutton";
    }
    const k=kit(),ink=0x221738,face=0xfff7de,color=kingColors[id];
    const orb=(t,x,y,z,a,b=a,c=a)=>k.add(new T.SphereGeometry(1,20,14).scale(a,b,c),t,x,y,z);
    orb(color,0,.73,0,.62,.66,.53);
    orb(ink,0,.33,-.04,.61,.30,.49);
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      orb(color,.42*Math.sin(a),.26,.34*Math.cos(a),.211,.195,.183);
    }
    k.cylinder(honey,0,.4,0,.568,.072,24);
    orb(ink,0,.826,.354,.51,.314,.198);
    for(const s of [-1,1]){
      orb(0xffd253,s*.198,.837,.525,.079,.115,.029);
      orb(face,s*.18,.86,.549,.024,.043,.015);
      k.add(new T.BoxGeometry(.268,.058,.064).rotateZ(.38*s),ink,s*.207,.953,.526);
      k.add(new T.ConeGeometry(.059,.121,8).rotateZ(pi),face,s*.113,.626,.518);
      if(id==="glutton"){
        // Dumpling buns with toasted sesame dots and a striped headband.
        orb(0xffe6aa,s*.45,1.25,-.01,.218,.201,.206);
        for(let j=0;j<3;j++)orb(honey,s*(.38+j*.05),1.41,.085,.026,.042,.022);
      }else if(id==="mech"){
        k.box(ink,s*.581,.874,0,.18,.46,.35,.055);
        for(let j=0;j<3;j++)k.box(0x55f7ff,s*.595,.765+j*.106,.181,.142,.049,.03);
        k.add(new T.CylinderGeometry(.024,.047,.46,8).rotateZ(-s*.27),ink,s*.53,1.203,0);
        orb(0x55f7ff,s*.599,1.427,0,.067);
      }else{
        k.add(new T.ConeGeometry(.146,.59,10).rotateZ(-s*.65),id==="overlord"?gold:ink,s*.48,1.29,0);
        if(id==="overlord")for(let j=0;j<3;j++){
          k.add(new T.ConeGeometry(.16,.64-j*.075,6).rotateZ(-s*(.88+j*.43)),ink,s*.67,1.03-j*.179,-.16);
        }
      }
    }
    k.cylinder(id==="martial"?face:gold,0,1.202,0,.467,.107,24);
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      k.add(new T.ConeGeometry(.124,i%2?.22:.348,5),gold,.333*Math.sin(a),1.392,.333*Math.cos(a));
    }
    k.add(new T.OctahedronGeometry(.117).scale(1,1.32,.48),id==="mech"?0x4affff:0xef2960,0,1.224,.47);
    k.add(new T.OctahedronGeometry(.108),gold,0,.389,.574);
    const obj=k.finish(new T.Group());
    for(const s of [-1,1]){
      const glove=kit();
      glove.add(new T.SphereGeometry(1,20,14).scale(.172,.197,.18),color,s*.66,.5,.21);
      glove.cylinder(gold,s*.66,.42,.21,.183,.064);
      glove.finish(obj);
      bossJoint(obj.children.at(-1),new T.Vector3(s*.51,.79,.08),new T.Vector3(0,0,1),s*1.49);
    }
    obj.userData.runFigure=id;
    return obj;
  }
  // The entire celebration is local. It uses one short-lived compositing
  // layer after scoring, independent of the room clock and the 3D camera.
  function celebration(wrap,finale,team,score){
    const layer=document.createElement("div"),canvas=document.createElement("canvas");
    const c=canvas.getContext("2d");
    if(!c)return;
    layer.id=finale?"runFinale":"runCelebration";
    canvas.setAttribute("aria-hidden","true");
    layer.append(canvas);
    const title=team?"全隊破關！":"恭喜破關！";
    const tally="累計 "+score.toLocaleString("zh-TW")+" 分";
    const duration=finale?3800:1320;
    let frame,timer,closed=false;
    function close(){
      if(closed)return;
      closed=true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown",skipKey);
      layer.remove();
      canvas.width=canvas.height=0;
    }
    function skipKey(e){if(e.key==="Escape")close()}
    if(finale){
      const skip=document.createElement("button");
      skip.id="runFinaleSkip";
      skip.type="button";
      skip.innerHTML="<span>點一下跳過　»</span>";
      skip.setAttribute("aria-label",title+tally+"，跳過動畫");
      skip.onclick=close;
      layer.append(skip);
      document.addEventListener("keydown",skipKey);
    }
    // Always reveal the settled result, even if an embedded browser suspends drawing.
    timer=setTimeout(close,duration+100);
    wrap.prepend(layer);
    const tau=pi*2,colors=["#ffe47d","#5dfbde","#ff8aaa","#afabff","#fff6d8"];
    const clamp=v=>Math.min(1,Math.max(0,v));
    const ease=v=>1-(1-clamp(v))**3;
    function gradient(g,...colors){
      colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));
      return g;
    }
    function wash(y,h,...colors){return gradient(c.createLinearGradient(0,y,0,y+h),...colors)}
    function ellipse(x,y,w,h,color){
      c.beginPath();c.ellipse(x,y,w,h,0,0,tau);c.fillStyle=color;c.fill();
    }
    function path(color,...pts){
      c.beginPath();c.moveTo(pts[0],pts[1]);
      for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
      c.closePath();c.fillStyle=color;c.fill();
    }
    function shine(x,y,r,color){
      path(color,x,y-r,x+r*.2,y-r*.2,x+r*.76,y,x+r*.2,y+r*.2,x,y+r,x-r*.2,y+r*.2,x-r*.76,y,x-r*.2,y-r*.2);
    }
    function halo(x,y,r,color){
      ellipse(x,y,r,r,gradient(c.createRadialGradient(x,y,0,x,y,r),color,color.slice(0,7)+"00"));
    }
    function firework(x,y,t,r,color){
      if(t<0||t>=1)return;
      c.save();c.translate(x,y);
      c.globalAlpha=1-t*t;
      c.lineCap="round";
      const d=r*ease(t*.88),trail=Math.max(0,d-r*(1-t)*.32);
      for(let i=0;i<30;i++){
        const a=tau*i/30,dx=Math.sin(a)*(i%2?.72:1),dy=Math.cos(a)*(i%2?.72:1);
        c.strokeStyle=i%3?color:"#fff4c6";c.lineWidth=1.9-t*1.3;
        c.beginPath();c.moveTo(dx*trail,dy*trail+t*t*18);c.lineTo(dx*d,dy*d+t*t*26);c.stroke();
        if(i%2&&t>.2)ellipse(dx*d,dy*d+t*t*26,1.5,1.5,"#fff8ef");
      }
      c.restore();
    }
    function confetti(t,left,top){
      c.save();
      for(let i=0;i<54;i++){
        const u=t-(i%13)*.047;
        if(u<0)continue;
        const fall=u*(145+i%8*15)+42*u*u;
        const x=left*(2*(i*83%101)/101-1)+15*Math.sin(4*u+i);
        const y=-top+fall;
        if(y>top||finale&&Math.abs(x)<113&&Math.abs(y)<230)continue;
        c.save();c.translate(x,y);c.rotate(4*u+i);c.fillStyle=colors[i%5];
        c.fillRect(-2,-4,4*Math.cos(7*u+i),8);c.restore();
      }
      c.restore();
    }
    // An amber, bevelled star. The runner meets it at the top of the leap.
    const tips=Array.from({length:10},(_,i)=>{
      const a=i*pi/5,r=i%2?29:53;
      return [Math.sin(a)*r,-Math.cos(a)*r];
    });
    function star(y,t){
      c.save();c.translate(0,y);
      const turn=clamp(t/.79);
      c.rotate((1-ease(turn))*2.8+Math.sin(t*4)*.045);
      const size=.65+.35*turn+.18*Math.max(0,1-Math.abs(t-.78)*6);
      c.scale(size*(.18+.82*Math.abs(Math.cos(turn*tau))),size);
      c.lineJoin="round";
      path("#ffb318",...tips.flat());
      c.lineWidth=8;c.strokeStyle="#b95815";c.stroke();
      c.lineWidth=5;c.strokeStyle="#fff4ac";c.stroke();
      const facets=["#ffef80","#ffe663","#ffbf21","#f49016","#ffbd19","#eb7619","#ffb720","#ffdb3f","#ffed79","#fffed1"];
      tips.forEach(([x,y],i)=>path(facets[i],-5,-6,x,y,...tips[(i+1)%10]));
      shine(-10,-15,8,"#fffde1");
      c.restore();
    }
    function pearl(x,y,w,h){
      const color=gradient(c.createRadialGradient(x-w*.19,y-h*.6,0,x,y,Math.max(w,h)*1.1),
        "#fffde7","#ffffff","#e1edff","#8392ce");
      ellipse(x,y,w,h,color);
    }
    function runner(t,jump){
      c.save();c.translate(0,-jump);
      const lift=ease((t-.2)/.43),wave=5*Math.sin(7*t);
      // The scarf streams behind the shoulders; feet extend and tuck independently.
      c.beginPath();c.moveTo(9,48);c.bezierCurveTo(-56,24,-70,71+wave,-108,43+wave);
      c.lineTo(-91,67+wave);c.lineTo(-107,77+wave);c.bezierCurveTo(-61,84+wave,-42,51,6,62);
      c.fillStyle=wash(42,38,"#ff7061","#ef2038","#98174e");c.fill();
      for(const s of [-1,1]){
        c.save();c.translate(s*13,91);c.rotate(-s*(.16+jump*.011));
        pearl(0,15,11,23);c.restore();
        c.save();c.translate(s*19,60);
        c.rotate(-s*(.38+2.61*lift));
        const arm=gradient(c.createLinearGradient(-10,0,10,0),"#7b8cca","#f8ffff","#fff7d9");
        c.strokeStyle=arm;c.lineWidth=18;c.lineCap="round";c.beginPath();c.moveTo(0,0);
        c.quadraticCurveTo(s*12,34,s*24*(1-lift),39+62*lift);c.stroke();
        c.restore();
      }
      pearl(0,74,25,31);
      ellipse(0,49,28,10,wash(39,21,"#811639","#ff5357","#d4163c"));
      c.save();c.translate(0,10);c.rotate(-.12+.065*Math.sin(t*5));
      pearl(0,0,40,39);
      for(const side of [-1,1]){
        const x=side*14,y=7-7*lift,blink=Math.abs(t-1.09)<.055;
        ellipse(x,y,4.5,blink?1:7,"#1a2144");
        if(!blink)ellipse(x-1,y-3,1.3,1.7,"white");
        ellipse(x*1.54,y+10,5.4,2.7,"#ffafad");
      }
      c.restore();c.restore();
    }
    function sky(w,h,t){
      c.fillStyle=wash(-h,h*2,"#0a0e31","#344eaa","#6e55bb","#f87f8d","#161341");
      c.fillRect(-w,-h,w*2,h*2);
      for(let i=0;i<82;i++){
        const x=w*(2*(i*31%83)/83-1),y=-h+(h+160)*(i*13%79)/79;
        const a=1+Math.sin(t*3+i*4);
        if(i%8)ellipse(x,y,.85,.85,"#ffffffa6");else shine(x,y,1+2*a,"#fff6d9");
      }
      halo(0,32,254,"#32e9ff90");
      c.save();c.translate(0,0);c.rotate(.16*t);
      for(let i=0;i<16;i++){
        c.rotate(tau/16);
        path("#9fffff10",0,0,-15,-275,15,-275);
      }
      c.restore();
      // A miniature skyline, with the stepped tower and lit castle roofs.
      for(let i=-Math.ceil(w/21);i<=w/21;i++){
        const x=21*i,y=139+24*Math.sin(i*3.8);
        c.fillStyle="#302e78";c.fillRect(x,y,22,h);
        for(let j=0;j<3;j++){c.fillStyle="#ffdf8e9e";c.fillRect(x+6,y+6+j*8,6,3)}
      }
      c.fillStyle="#182359";c.fillRect(-151,83,26,h);c.fillRect(-139,11,2,42);
      for(let i=0;i<7;i++){
        const y=38+i*11;
        path("#19255c",-154,y,-122,y,-126,y+12,-150,y+12);
        c.fillStyle="#71efe4";c.fillRect(-152,y+1,28,1.4);
      }
      for(let i=0;i<4;i++){
        const y=77+i*20,b=15+i*3,x=147;
        c.fillStyle="#1d2257";c.fillRect(x-b,y,2*b,h);
        for(let j=-1;j<=1;j++){c.fillStyle="#ffcd81";c.fillRect(x+j*10-2,y+5,4,7)}
        path("#101947",x-b-12,y-5,x-b,y-4,x,y-20,x+b,y-4,x+b+12,y-5,x+b+4,y+3,x-b-4,y+3);
      }
      c.fillStyle=wash(116,150,"#111c5000","#161b56","#101436");c.fillRect(-w,116,2*w,h);
    }
    function podium(jump){
      const gold=wash(116,40,"#fff5b7","#ffb83c","#f98609");
      ellipse(0,157,106,22,"#0d163f");
      ellipse(0,150,104,23,gold);
      ellipse(0,146,106,22,"#172666");
      ellipse(0,137,106,23,gold);
      ellipse(0,136,99,19,"#101e51");
      ellipse(0,135,94,17,wash(118,34,"#05bdcb","#9affff"));
      ellipse(0,135,85,14,"#1c4b89");
      ellipse(0,130,42-jump*.35,8,"#051746b0");
      for(let i=-2;i<=2;i++)shine(34*i,162-2*i*i,5,"#fff5b0");
    }
    function lettering(t){
      const f=ease((t-1.05)/.43);
      if(f<=0)return;
      c.save();
      c.globalAlpha=f;c.translate(0,12*(1-f)-12);
      c.textAlign="center";c.textBaseline="middle";c.lineJoin="round";
      c.fillStyle="#fff3be";c.font="900 19px system-ui";
      c.fillText("小 白 大 冒 險",0,-221);
      for(const s of [-1,1]){
        path("#ffcb4c",s*72,-222,s*121,-220,s*72,-218);
        shine(135*s,-220,8,"#fff1a3");
      }
      c.font="1000 53px system-ui";c.strokeStyle="#24114d";c.lineWidth=11;c.strokeText(title,5,-163);
      c.lineWidth=5;c.strokeStyle="#cc5a0c";c.strokeText(title,5,-166);
      c.fillStyle=wash(-191,51,"#fffced","#ffed84","#ffb73c");c.fillText(title,5,-169);
      c.translate(0,12);
      const g=ease((t-1.43)/.43);
      c.globalAlpha=g;
      c.font="900 23px system-ui";c.fillStyle="#fff6cc";c.fillText(tally,0,210+10*(1-g));
      const x=c.measureText(tally).width/2+19;
      for(const s of [-1,1])shine(x*s,210,8,"#ffdc67");
      c.restore();
    }
    function draw(t,w,h){
      if(!finale){
        c.clearRect(-w,-h,2*w,2*h);
        firework(-.53*w,-.48*h,t,85,colors[0]);
        firework(.58*w,-.67*h,t-.14,68,colors[1]);
        firework(.12*w,-.34*h,t-.29,73,colors[2]);
        c.globalAlpha=clamp((1.32-t)*3);confetti(t,w,h);c.globalAlpha=1;
        return;
      }
      sky(w,h,t);
      const a=clamp((t-.19)/.89),jump=4*a*(1-a)*47;
      const y=-81-jump-198*(1-ease(t/.75));
      firework(-.67*w,-.44*h,(t-.57)/1.14,90,colors[1]);
      firework(.68*w,-.64*h,(t-.85)/1.08,86,colors[2]);
      firework(.64*w,.01*h,(t-1.71)/1.2,77,colors[0]);
      firework(-.56*w,-.69*h,(t-2.1)/1.26,88,colors[0]);
      firework(.61*w,-.41*h,(t-2.64)/1.16,69,colors[1]);
      podium(jump);
      halo(0,y,96+56*Math.max(0,1-4*Math.abs(t-.78)),"#ffdf54bd");
      runner(t,jump);star(y,t);
      for(let i=0;i<10;i++){
        const a=t*.29+i*2.4;
        shine(Math.cos(a)*72,y+Math.sin(a)*54,3+3*Math.sin(i+t*4),"#fff9ab");
      }
      confetti(t-.68,w,h);lettering(t);
      if(t>3.5)layer.style.opacity=String(clamp((3.8-t)/.30));
    }
    const start=performance.now();
    let last=-Infinity;
    function step(now){
      if(closed)return;
      if(now-start>=duration||!layer.isConnected)return close();
      if(now-last>=1000/30-1){
        last=now;
        const width=layer.clientWidth,height=layer.clientHeight;
        if(width&&height){
          const ratio=Math.min(window.devicePixelRatio||1,2,1080/Math.max(width,height));
          const w=Math.ceil(width*ratio),h=Math.ceil(height*ratio),s=Math.min(w/390,h/612);
          if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
          c.setTransform(s,0,0,s,w/2,h/2);
          draw((now-start)/1000,w/(2*s),h/(2*s));
        }
      }
      frame=requestAnimationFrame(step);
    }
    step(start);
    return close;
  }
  window.HomeRunArt = {kit, heroGear, heroSuit, clockFigure, pipePark, celebration, monarch, secretDeck, parcel, plinth, cabinet, ammo, blaster, fireHold, sightPose, firePose, waterBolt, star, goal, book, chest, arrow, pad, finishPad, platform, shuttle, challengeDeck, bridge, block, sign, checkpoint, folder, key, ruler, copier};
})();
