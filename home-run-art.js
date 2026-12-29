// 小白大冒險的專用物件。合併固定配件，每件物件的幾何與材質由關卡自行釋放。
(() => {
  "use strict";
  const T = window.THREE, pi = Math.PI;
  const honey = 0xffab26, gold = 0xffda61, ivory = 0xfff5bd, mint = 0x43e9c5;

  // Bake the colours into the geometry so bands, trim and hardware do not
  // require a separate material or render call for every little part.
  function kit() {
    const parts = [];
    function add(geometry, tint, x, y, z) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.deleteAttribute("uv");
      const color = new T.Color(tint), count = g.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; ++i) color.toArray(colors, 3 * i);
      g.setAttribute("color", new T.BufferAttribute(colors, 3));
      g.translate(x, y, z);
      parts.push(g);
    }
    function box(tint, x, y, z, w, h, d, r = 0) {
      add(r ? new T.RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d), tint, x,y,z);
    }
    function cylinder(tint, x, y, z, r, h, n = 12) {
      add(new T.CylinderGeometry(r,r,h,n), tint, x,y,z);
    }
    function finish(group, lit = true) {
      const material = lit
        ? new T.MeshStandardMaterial({vertexColors:true, roughness:.55})
        : new T.MeshBasicMaterial({vertexColors:true, toneMapped:false});
      const m = new T.Mesh(T.BufferGeometryUtils.mergeGeometries(parts), material);
      m.castShadow = m.receiveShadow = lit;
      group.add(m);
      return group;
    }
    return {add, box, cylinder, finish};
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

  function book(w,h,d,color) {
    const k = kit(), t = Math.min(.02,h*.116), spine = Math.min(w*.16,h*.44);
    const pages = w*.978-spine, center = (spine-w*.022)/2;
    k.box(0xffefcc,center,h/2,0,pages,h-1.8*t,d*.956,.005);
    for (const s of [-1,1]) {
      k.box(color,0,h/2+s*(h-t)/2,0,w,t,d,t*.38);
      for (const row of [.28,.48,.74]) {
        k.box(0xd7b38b,center,h*row,s*d*.478,pages*.985,h*.029,.002);
      }
      k.box(0xd7b38b,w*.478,h*(.5+s*.19),0,.002,h*.029,d*.93);
    }
    k.box(new T.Color(color).multiplyScalar(.72),(spine-w)/2,h/2,0,spine,h-t,d*.992,spine*.4);
    // Bookmark tucked under the cover with a little swallowtail.
    const ribbon = new T.Shape(), a = Math.min(.054,w*.053);
    ribbon.moveTo(-a,0);ribbon.lineTo(a,0);ribbon.lineTo(a,-.56*h);
    ribbon.lineTo(0,-.41*h);ribbon.lineTo(-a,-.56*h);ribbon.closePath();
    k.add(new T.ShapeGeometry(ribbon),0xdc335d,.24*w,h-t,.486*d);
    return k.finish(new T.Group());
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

  // 時光奇旅的五位發條公仔。每尊合成一個有頂點色的網格，連齒輪、
  // 錶針、瞳孔都跟著模型轉動，不需載入貼圖或逐幀更新。
  function clockFigure(id){
    const k=kit(),cream=0xfff1d6,ink=0x261729,brass=0xe49a38,bronze=0x834316;
    const skin=0xffbc91,teal=0x19bcbc,orange=0xff5715,leaf=0x205644,sides=[-1,1];
    function oval(color,x,y,z,w,h=w,d=w,roll=0,n=9){
      const g=new T.SphereGeometry(1,n,Math.max(5,Math.round(n*.56))).scale(w,h,d);
      if(roll)g.rotateZ(roll);
      k.add(g,color,x,y,z);
    }
    function ring(color,x,y,z,r,t,n=16){
      k.add(new T.TorusGeometry(r,t,6,n),color,x,y,z);
    }
    function disk(color,x,y,z,r,d=.016,n=18){
      k.add(new T.CylinderGeometry(r,r,d,n).rotateX(pi/2),color,x,y,z);
    }
    function rod(color,start,end,r,tip=r,n=9){
      const v=new T.Vector3(...start),d=new T.Vector3(...end).sub(v);
      const g=new T.CylinderGeometry(tip,r,d.length(),n);
      v.addScaledVector(d,.5);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
      k.add(g,color,v.x,v.y,v.z);
    }
    function arc(color,r,...points){
      const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
      k.add(new T.TubeGeometry(path,points.length*2,r,6,false),color,0,0,0);
    }
    function badge(x,y,z,r){
      const shape=new T.Shape();
      for(let i=0;i<10;i++){
        const a=pi*i/5,s=i%2?r*.53:r;
        shape[i?"lineTo":"moveTo"](Math.sin(a)*s,Math.cos(a)*s);
      }
      shape.closePath();
      k.add(new T.ExtrudeGeometry(shape,{depth:r*.23,bevelThickness:r*.1,bevelSize:r*.1,bevelSegments:2}),0xffc02e,x,y,z);
    }
    function key(x,y,z){
      rod(brass,[x+.2,y-.12,z],[x,y,z],.031);
      for(const s of sides)ring(brass,x+s*.042,y+s*.062,z,.069,.024,14);
    }
    function cog(x,y,z,r){
      ring(brass,x,y,z,.71*r,.19*r,14);
      disk(gold,x,y,z,.22*r);
      for(let i=0;i<8;i++){
        const a=i*pi/4;
        k.add(new T.BoxGeometry(r*.24,r*.32,r*.23).rotateZ(a),brass,x-.9*r*Math.sin(a),y+.9*r*Math.cos(a),z);
      }
    }
    function watch(y,z,r,dial){
      disk(bronze,0,y,z,r,.07,28);
      ring(brass,0,y,z+.034,r*.95,.021,26);
      disk(dial?cream:0x472838,0,y,z+.038,r*.9,.015,28);
      if(dial){
        for(let i=0;i<12;i++){
          const a=i*pi/6;
          k.add(new T.BoxGeometry(i%3?.009:.016,.036,.006).rotateZ(a),ink,-r*.755*Math.sin(a),y+r*.755*Math.cos(a),z+.047);
        }
        disk(0x683b25,0,y,z+.05,.101);
        cog(.028,y-.028,z+.064,.066);
        cog(-.045,y+.04,z+.064,.044);
        rod(honey,[0,y,z+.082],[-.076,y+.061,z+.082],.013,.006);
        rod(honey,[0,y,z+.082],[.101,y+.093,z+.082],.013,.006);
        disk(gold,0,y,z+.082,.022,.02);
      }else{
        cog(-.076,y+.045,z+.057,.083);
        cog(.07,y+.095,z+.057,.058);
        cog(.043,y-.069,z+.057,.099);
      }
    }
    function robot(){
      // Striped tail runs behind the paw and curls back out to a star.
      const path=new T.CatmullRomCurve3([[-.16,.25,-.1],[-.41,.2,-.15],[-.62,.28,-.15],[-.69,.48,-.12]].map(p=>new T.Vector3(...p)));
      const tail=new T.TubeGeometry(path,18,.063,10,false);
      const stripe=tail.index.array,band=stripe.length/6;
      for(let i=0;i<6;i++){
        const segment=tail.clone().setIndex(new T.BufferAttribute(stripe.slice(i*band,(i+1)*band),1));
        k.add(segment,i%2?cream:teal,0,0,0);
      }
      badge(-.693,.505,-.114,.082);
      key(-.512,.684,-.144);
      oval(teal,0,.406,0,.323,.316,.269,0,18);
      watch(.407,.24,.187,true);
      for(const s of sides){
        oval(teal,s*.179,.156,0,.151,.152,.15);
        oval(cream,s*.2,.088,.048,.154,.114,.154,0,14);
        oval(teal,s*.337,.483,.007,.096,.163,.107,s*.62);
        oval(cream,s*.399,.426,.065,.101,.112,.113,s*.57,12);
        for(const h of [.3,.56])oval(brass,s*.218,h,.186,.021);
        for(const q of sides)oval(0xd99568,s*.2+q*.04,.063,.196,.004,.037,.007);
      }
      oval(orange,0,.664,0,.343,.097,.317,.06,20);
      oval(orange,0,.702,0,.35,.079,.301,-.18,20);
      for(const h of [.508,.715]){
        const pts=[[.2,.677,0],[.368,.65,0],[.521,(.68+h)/2,-.03],[.643,h,-.068]];
        const fabric=new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),9,.067,8,false);
        k.add(fabric.scale(1,1,.39),orange,0,0,0);
        for(let j=-2;j<=2;j++)rod(orange,[.638,h+j*.023,-.026],[.702,h+j*.026-.018,-.026],.009);
      }
      // Rounded teal shell, raised inlaid ears and a convex navy visor.
      for(const s of sides){
        function ear(inset,color,z){
          const shape=new T.Shape();
          shape.moveTo(-.2,0);
          shape.quadraticCurveTo(-.1,.28,.058,.384);
          shape.quadraticCurveTo(.102,.414,.119,.35);
          shape.quadraticCurveTo(.17,.21,.155,0);
          shape.closePath();
          const g=new T.ExtrudeGeometry(shape,{depth:inset?.009:.126,curveSegments:5,
            bevelSize:inset?.009:.036,bevelThickness:inset?.006:.036,bevelSegments:3});
          const size=inset?.78:1;
          g.scale(size,size,1);
          if(s<0)g.rotateY(pi);
          k.add(g,color,s*.229,1.144,z-(s===1?(inset?.009:.126):0));
        }
        ear(false,teal,.116);
        ear(true,0xff9074,.158);
      }
      oval(teal,0,1.044,0,.467,.341,.365,0,26);
      oval(0x171638,0,1.042,.148,.381,.256,.254,0,28);
      const light=new T.Color(0.28,2.1,1.45);
      for(const s of sides){
        oval(0x4fe7cf,s*.29,.933,.287,.068,.061,.034,0,14);
        oval(brass,s*.44,1.04,.108,.016,.019,.019);
        arc(light,.014,[s*.088,1.043,.396],[s*.122,1.091,.385],[s*.184,1.094,.367],[s*.231,1.046,.344]);
        oval(light,s*.088,1.043,.396,.014);oval(light,s*.231,1.046,.344,.014);
      }
      oval(0xb1c9ff,-.12,1.221,.307,.069,.009,.008,.33);
      oval(light,0,.975,.394,.05,.042,.01);
      oval(0x51253b,0,.978,.401,.039,.031,.009);
      oval(0xff8c66,0,.963,.408,.031,.016,.004);
    }
    function owl(){
      // Gold owl: clockwork chest, two rows of flight feathers and a leather helmet.
      key(-.453,1.277,-.093);
      oval(brass,0,.451,0,.419,.422,.352,0,20);
      oval(cream,0,.441,.176,.345,.343,.218,0,18);
      watch(.433,.357,.226,false);
      for(const s of sides){
        for(let i=-1;i<=1;i++)oval(gold,s*.206+i*.06,.065,.041,.058,.07,.106);
        for(let i=0;i<4;i++){
          const y=.413+i*.115;
          oval(i%2?gold:brass,s*(.524+i*.018),y,0,.262,.088,.065,s*(.04+.175*i),12);
          oval(cream,s*(.464+i*.011),y+.011,.067,.163,.078,.051,s*(.04+.175*i),12);
        }
        oval(0xae6125,s*.363,.562,.155,.074,.11,.085);
        oval(gold,s*.363,.562,.189,.058,.081,.085);
        oval(cream,s*.075,.73,.301,.089,.145,.046,s*.32);
      }
      const leather=0x763d28;
      oval(leather,0,1.032,0,.471,.417,.392,0,22);
      oval(brass,0,1.002,.031,.451,.368,.399,0,22);
      for(const s of sides){
        oval(leather,s*.42,.979,-.056,.086,.224,.229,s*.42,14);
        oval(bronze,s*.183,1.037,.308,.221,.24,.118,s*.1,18);
        oval(cream,s*.183,1.037,.336,.216,.231,.113,s*.1,18);
        oval(0x352236,s*.18,1.062,.435,.118,.134,.035,0,16);
        oval(0x009a65,s*.18,1.053,.446,.11,.121,.039,0,16);
        oval(0x11222f,s*.18,1.069,.472,.077,.086,.024,0,16);
        oval(0xffffff,s*.18-.031,1.112,.493,.026);
        oval(mint,s*.18+.054,1.01,.488,.011);
        oval(brass,s*.162,1.391,.167,.155,.071,.148,-s*.172,14);
        oval(0x50322c,s*.162,1.422,.176,.142,.063,.132,-s*.172,14);
        oval(0x485c93,s*.162,1.441,.179,.114,.059,.125,-s*.172,14);
        oval(0xb4dfed,s*.162-.039,1.459,.252,.048,.012,.025,-s*.172);
      }
      oval(0x9c4637,0,.973,.437,.074,.079,.034);
      oval(honey,0,1.015,.457,.079,.055,.083);
      oval(gold,0,.918,.434,.05,.029,.042);
    }
    function human(){
      const maker=id==="maker",girl=id==="door",captain=id==="ball";
      const coat=maker?0xffb616:girl?0x669c83:cream,pants=maker?0x26609a:girl?0xed7543:cream;
      const hair=maker?0x703424:girl?0x632772:0xdb5919,shoe=maker?0xebe9d6:0x6f3d32;
      // Two-part boots, flared trousers, jacket and belt.
      for(const s of sides){
        oval(shoe,s*.163,.087,.042,.114,.09,.167,0,12);
        oval(maker?0xfffafa:0xd8965b,s*.163,.041,.045,.121,.048,.17,0,12);
        for(let j=0;j<2;j++)k.box(cream,s*.163,.154-j*.017,.126+j*.023,.119,.013,.021);
        rod(captain?leaf:shoe,[s*.16,.085,0],[s*.145,.24,0],.08);
        oval(pants,s*.14,.281,0,.134,.146,.149,s*.15,12);
        rod(maker?0x6d91ad:pants,[s*.155,.155,0],[s*.15,.203,0],.113,.117,14);
      }
      oval(coat,0,.581,0,.249,.24,.197,0,14);
      k.cylinder(girl?0x693123:captain?leaf:pants,0,.431,0,.218,.061,16);
      k.box(brass,0,.431,.218,.109,.067,.025,.008);
      k.box(0x55372e,0,.431,.234,.083,.038,.009);
      if(maker){
        k.box(pants,0,.513,.141,.36,.198,.134,.044);
        k.box(0x4a77ad,0,.517,.217,.179,.098,.018,.008);
        for(const s of sides){
          rod(pants,[s*.133,.544,.19],[s*.184,.761,.105],.036);
          disk(brass,s*.138,.601,.19,.031,.029);
        }
        k.box(0xa95428,-.233,.424,.056,.149,.131,.153,.036);
        for(let i=0;i<3;i++)rod(brass,[-.277+.036*i,.446,.093],[-.298+.057*i,.538-(i%2)*.031,.102],.014);
      }else if(girl){
        k.box(0xb47037,0,.572,-.182,.416,.384,.232,.071);
        k.box(pants,0,.576,.172,.174,.248,.074,.024);
        for(const s of sides)rod(0x325d48,[s*.146,.45,.159],[s*.146,.715,.15],.028);
      }else{
        for(let i=-2;i<=2;i++){
          const t=i*.089,f=Math.sqrt(1-t*t/.062);
          arc(leaf,.0045,[t,.43,.16*f],[t,.565,.201*f],[t,.7,.177*f]);
        }
        for(const s of sides)rod(leaf,[0,.704,.161],[s*.13,.779,.126],.014);
        for(const y of [.51,.599,.684])oval(brass,0,y,.21,.018);
        ring(leaf,.118,.614,.19,.061,.009);
        disk(0xfff5d6,.118,.614,.189,.061);
        arc(0xba4126,.006,[.096,.573,.203],[.109,.61,.203],[.098,.655,.203]);
      }
      // Shared chibi face. The catcher has a laughing expression and freckles.
      oval(hair,0,1.137,-.064,.413,.368,.353,0,20);
      oval(skin,0,1.031,.002,.366,.3,.316,0,22);
      for(const s of sides){
        oval(skin,s*.354,.977,.026,.075,.085,.055);
        oval(0xff8878,s*.235,.97,.238,.043,.019,.014,s*.055);
        if(captain){
          arc(ink,.012,[s*.083,1.048,.312],[s*.14,1.088,.289],[s*.195,1.048,.269]);
          for(let i=0;i<3;i++)oval(0xce593d,s*(.191+.022*i),.983+.017*(i%2),.267-i*.011,.008);
        }else{
          oval(ink,s*.136,1.068,.281,.078,.091,.031,-s*.172,12);
          oval(cream,s*.136,1.058,.285,.073,.085,.032,-s*.172,12);
          oval(girl?0x6b3056:0x793822,s*.127,1.057,.31,.046,.068,.016,0,14);
          oval(ink,s*.127,1.078,.319,.04,.045,.014);
          oval(0xffffff,s*.127-.015,1.098,.333,.014);
          if(girl)rod(ink,[s*.192,1.098,.283],[s*.222,1.126,.278],.012,.002);
        }
        arc(hair,.012,[s*.088,1.182,.261],[s*.142,1.195,.24],[s*.181,1.179,.228]);
      }
      oval(0xee8b70,0,1.026,.316,.016,.011,.011);
      oval(0x7a2027,0,.94,.308,captain?.084:.059,.063,.012,0,14);
      oval(0xff6e60,0,.919,.315,captain?.069:.046,.038,.009,0,12);
      // Tousled bangs and character-specific headgear.
      if(girl){
        for(const s of sides){
          oval(hair,s*.331,1.097,-.122,.135,.309,.218,s*.316,14);
          oval(0x832c8a,s*.343,.95,-.107,.128,.174,.219,-s*.625,12);
          oval(hair,s*.232,1.268,.145,.123,.225,.13,s*.68,14);
        }
        oval(hair,-.046,1.301,.207,.128,.189,.115,.53,14);
        badge(.27,1.27,.282,.083);
      }else{
        for(let i=-3;i<=3;i++){
          const x=Math.sin(i*.404),y=Math.cos(i*.404);
          oval(hair,x*.34,1.108+y*.228,.151,.119,.149,.136,i*.42+.29);
          oval(hair,x*.358,1.121+y*.22,-.177,.118,.132,.137);
        }
        if(maker){
          for(const s of sides){
            oval(0x512918,s*.141,1.377,.208,.155,.116,.12,-s*.2);
            disk(bronze,s*.145,1.399,.279,.124,.119);
            ring(brass,s*.145,1.399,.336,.111,.021);
            oval(0x3d517a,s*.145,1.399,.328,.104,.1,.039,0,14);
            oval(0xc7e0ff,s*.145-.022,1.441,.362,.043,.012,.008,.43);
          }
          k.box(0x44201b,0,1.392,.247,.13,.07,.056);
          k.box(brass,0,1.392,.279,.043,.071,.016);
        }else{
          oval(leaf,0,1.296,-.013,.419,.241,.363,0,20);
          oval(0x132f2e,0,1.341,.217,.392,.061,.278,-.086,18);
          oval(leaf,0,1.358,.217,.391,.06,.277,-.086,18);
          oval(cream,0,1.536,0,.034,.018,.034);
          badge(.012,1.447,.278,.052);
        }
      }
      for(const s of sides){
        const handX=girl?s*.163:s*.35,handY=girl?.629:s===1?.768:.69;
        const handZ=girl?.341:.227;
        rod(coat,[s*.171,.66,0],[s*.317,.574,.103],.1,.088);
        oval(coat,s*.314,.582,.11,.09);
        rod(captain?leaf:coat,[s*.317,.574,.105],[handX,handY-.019,handZ-.022],.088,.068);
        oval(skin,handX,handY,handZ,.079,.081,.07);
        oval(skin,handX-s*.05,handY+.029,handZ+.041,.035);
      }
      if(maker){
        rod(bronze,[.355,.666,.232],[.471,.897,.238],.022);
        for(let i=0;i<3;i++){
          const a=.28+i*2*pi/3;
          oval(brass,.471-.076*Math.sin(a),.897+.076*Math.cos(a),.236,.037,.083,.013,a);
        }
        oval(gold,.471,.897,.245,.046);
      }else if(girl){
        // Hand-held door with its own miniature starry tunnel.
        k.box(0xff7895,0,.754,.357,.246,.294,.055,.026);
        k.box(0x251546,0,.75,.39,.19,.247,.018,.008);
        ring(0x954aff,0,.75,.403,.071,.009);
        ring(0xff74bd,0,.75,.403,.036,.011);
        disk(cream,0,.75,.403,.019);
        for(let j=0;j<11;j++)oval(0xffefd3,.078*Math.sin(7*j),.75+.103*Math.cos(j*.62),.404,.004);
        k.add(new T.RoundedBoxGeometry(.174,.292,.031,1,.011).rotateY(.891),0xff96ad,-.165,.755,.455);
        oval(brass,-.198,.748,.524,.019);
      }else{
        oval(0x713311,.379,.797,.213,.137,.119,.088,.63);
        for(let i=0;i<4;i++){
          const t=.03-.18*i;
          oval(0xa84b1b,.309+.058*i,.871-.011*i,.238,.042,.126,.049,t);
          oval(0xf7ba67,.309+.058*i,.978-.013*i,.262,.026,.018,.014);
        }
        oval(0x9e4019,.29,.788,.256,.059,.114,.05,.68);
        arc(brass,.011,[.3,.775,.314],[.387,.731,.286],[.471,.791,.248]);
      }
    }

    if(id==="tickcat")robot();
    else if(id==="owl")owl();
    else human();

    const result=k.finish(new T.Group());
    result.userData.runFigure=id;
    const mesh=result.children[0],g=mesh.geometry;
    mesh.userData.runClockSolid=true;
    mesh.material.roughness=.41;
    g.computeBoundingBox();
    const box=g.boundingBox,scale=1.55/(box.max.y-box.min.y);
    g.translate(0,-box.min.y,0).scale(scale,scale,scale);
    return result;
  }

  // 時光奇旅 B 區。下半圈留下管壁，攝影機進入時只淡出遮擋視線的上半圈和頂管。
  function pipePark(){
    const park=new T.Group(),k=kit(),roof=kit(),sides=[-1,1];
    const tau=2*pi,wood=0x945633,ash=0x624032,linen=0xffedbe;
    let state=431;
    const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
    function rod(color,from,to,r,r2=r,n=7){
      const v=new T.Vector3(...from),d=new T.Vector3(...to).sub(v);
      const g=new T.CylinderGeometry(r2,r,d.length(),n);
      v.addScaledVector(d,.5);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
      k.add(g,color,v.x,v.y,v.z);
    }
    function blob(color,x,y,z,w,h=w,d=w){
      k.add(new T.DodecahedronGeometry(1).scale(w,h,d).rotateY(rand()*pi),color,x,y,z);
    }
    // Lathe around Z. Interior radius 1.31 leaves a 1.64-wide chord at y=1.53.
    function pipe(x,y,upper){
      const length=upper?tau:pi,n=upper?40:20;
      for(const s of upper?[1]:sides){
        const batch=s>0?roof:k,start=s>0?pi/2:pi*1.5;
        function lathe(color,...profile){
          const path=profile.map(([r,h])=>new T.Vector2(r,h));
          batch.add(new T.LatheGeometry(path,n,start,length).rotateX(pi/2),color,x,y,3.25);
        }
        lathe(0xb2b5b4,[1.5,-2.04],[1.5,2.04]);
        lathe(0x929599,[1.31,2.04],[1.31,1.65],[1.31,0],[1.31,-1.65],[1.31,-2.04]);
        for(const end of sides){
          const bevel=[[1.5,2.04*end],[1.45,2.09*end],[1.345,2.09*end],[1.31,2.04*end]];
          lathe(0xd1d0c8,...(end>0?bevel:bevel.reverse()));
          const seam=end*1.87;
          lathe(0x868988,[1.504,seam-.022],[1.504,seam+.022]);
          // Recessed sockets are clear of the traversable floor.
          for(let i=0;i<(upper?8:4);i++){
            const a=(i+.5)*pi/4;
            batch.add(new T.CylinderGeometry(.032,.032,.006,8).rotateX(pi/2),0x747772,
              x+1.397*Math.cos(a),y+s*1.397*Math.sin(a),3.25+end*2.09);
          }
        }
      }
    }
    pipe(0,2.55,false);pipe(-3,2.55,false);pipe(-1.5,2.55+Math.sqrt(6.75),true);
    // A pair of timber cradles sit on a raised concrete footing.
    k.box(0x958e80,-1.5,.4,3.25,5.99,.82,4.09);
    k.box(0xc6baa4,-1.5,.825,3.25,6.05,.12,4.16);
    for(const s of sides){
      const z=3.25+s*1.66;
      k.box(wood,-1.5,.963,z,6,.175,.51);
      for(const x of [0,-3])for(const side of sides){
        k.add(new T.BoxGeometry(.52,.276,.48).rotateZ(.58*side),0xca8751,x+.85*side,1.135,z);
      }
    }
    // The apron shares the same mesh as the scenery. Vertex colours below
    // paint a sandy play field without a separate texture or transparent layer.
    k.add(new T.PlaneGeometry(20,14.7,48,36).rotateX(-pi/2),0x98cc52,0,-.01,3.65);
    function fence(s){
      for(const y of [.36,1.1])k.box(ash,s*7.046,y,3.65,.119,.136,14.7);
      for(let i=0;i<42;i++){
        const z=-3.525+i*.35,h=1.42+rand()*.073;
        k.box([0xbb7946,0xcd8e55,0xcc8548,0xb47748][i%4],s*7.125,h/2,z,.089,h,.334);
        if(i%7===0){
          k.box(ash,s*6.963,.773,z,.17,1.56,.178);
          k.box(wood,s*6.963,1.544,z,.19,.1,.21);
        }
      }
    }
    // Gabled tiled roofs, shoji windows and copper gutters beyond the fence.
    function house(s,z,h,tile,wall){
      const x=s*8.85,edge=s*7.7,beam=0x834637,glass=0x78acc0;
      k.box(wall,x,h/2,z,2.3,h,4.38);
      k.box(beam,edge,h-.083,z,.084,.161,4.51);
      const gable=new T.Shape();
      gable.moveTo(-2.19,0);gable.lineTo(0,1.041);gable.lineTo(2.19,0);gable.closePath();
      k.add(new T.ExtrudeGeometry(gable,{depth:2.3,bevelEnabled:false}).rotateY(pi/2),wall,x-1.15,h,z);
      k.box(beam,edge,h+.43,z,.116,.86,.084);
      for(const end of sides){
        const pitch=.444*end;
        k.add(new T.BoxGeometry(2.9,.152,2.86).rotateX(pitch),tile,x,h+.464,z+end*1.29);
        k.add(new T.BoxGeometry(.153,.13,2.855).rotateX(pitch),linen,x-s*1.45,h+.464,z+end*1.29);
        for(let i=-4;i<=4;i++){
          k.add(new T.CylinderGeometry(.071,.071,2.887,6).rotateX(pitch+pi/2),
            tile,x+i*.32,h+.564,z+end*1.282);
        }
        const wz=z+end*.966;
        k.box(beam,edge,h-.891,wz,.105,1.202,1.43);
        k.box(glass,edge-s*.056,h-.888,wz,.029,1.073,1.31);
        k.box(0xc1e4e4,edge-s*.073,h-.539,wz,.017,.35,1.31);
        k.box(linen,edge-s*.074,h-.901,wz,.029,1.107,.041);
        k.box(beam,edge-s*.084,h-.687,wz,.027,.071,1.362);
        k.box(beam,edge-s*.066,h-1.49,wz,.241,.103,1.574);
        k.box(beam,edge,h/2,z+end*2.128,.11,h,.122);
      }
      k.add(new T.CylinderGeometry(.126,.126,3.03,8).rotateZ(pi/2),tile,x,h+1.128,z);
    }
    for(const s of sides){
      fence(s);
      house(s,-1.05,s<0?3.21:4.12,0x365982,0xffe1ae);
      house(s,4.05,s<0?4.32:3.25,s<0?0x994439:0x277276,0xfff4d5);
      house(s,9.11,3.69,s<0?0x426487:0xbd4f37,0xfbdca5);
    }
    function tree(s,z,scale,swing){
      const x=6.1*s;
      rod(ash,[x,0,z],[x+.132*s,2.63*scale,z],.302,.144);
      for(const e of sides){
        rod(wood,[x,.296,z],[x-.434*s,0,z+e*.35],.18,.068);
        rod(wood,[x,1.665*scale,z],[x-.42*s,2.887*scale,z+e*.892],.127,.069);
      }
      if(swing){
        rod(wood,[x,2.48,z],[4.072,2.798,z],.143,.089);
        rod(wood,[5.21,2.62,z],[4.73,3.243,z+.21],.102,.067);
        for(const e of sides){
          const xx=4.776+e*.214;
          rod(0xf4bc62,[xx,2.816-e*.04,z],[xx,1.508,z],.029);
          k.cylinder(0xf8d286,xx,1.516,z,.048,.141,8);
        }
        k.add(new T.TorusGeometry(.451,.129,8,24),0x293349,4.776,1.084,z);
        for(let j=0;j<18;j++){
          const a=j*tau/18;
          k.add(new T.BoxGeometry(.064,.068,.163).rotateZ(-a),0x404b61,4.776+.56*Math.sin(a),1.084+.56*Math.cos(a),z);
        }
      }
      for(let i=0;i<8;i++){
        const a=tau*i/8;
        blob(i%2?0x4f993f:0x238249,x+.86*Math.cos(a),3.15*scale+rand()*.475,z+Math.sin(a),.985,.905,1);
        if(i%2===0)blob(i%4?0x86b837:0x71b440,x+.66*Math.sin(a),3.94*scale,z+.814*Math.cos(a),1.14,.96,1.14);
      }
    }
    tree(1,6.97,1.069,true);tree(1,-1.88,.828,false);
    tree(-1,8.377,.883,false);tree(-1,1.108,1.187,false);
    // A bat propped up against a wooden ball crate.
    function baseball(x,y,z,r){
      k.add(new T.SphereGeometry(r,16,9),0xfff6e3,x,y,z);
      for(const s of sides)for(let i=-3;i<=3;i++){
        const a=i*.243,t=.338+.482*(1-Math.cos(a));
        const yy=Math.sin(a),zz=Math.sqrt(1-t*t-yy*yy);
        k.add(new T.BoxGeometry(r*.134,r*.037,r*.09).rotateZ(s*.352),0xc03431,x+s*t*r,y+yy*r,z+zz*r);
      }
    }
    for(const s of sides){
      const x=-5.227,z=6.013;
      for(let i=0;i<3;i++){
        k.box(0xd7904a,x,.167+i*.246,z+s*.61,1.488,.214,.074);
        k.box(0xa4612f,x+s*.709,.167+i*.246,z,.066,.214,1.18);
      }
      for(const e of sides)k.box(wood,x+s*.621,.413,z+e*.497,.137,.806,.13);
    }
    baseball(-5.536,.791,6.068,.342);baseball(-4.983,.783,5.86,.311);baseball(-4.272,.285,7.082,.297);
    const point=t=>[-4.043-.965*t,.097+1.621*t,6.912];
    rod(0xe3a760,point(.28),point(.932),.069,.142,12);
    rod(0x874732,point(.932),point(1),.142,.122,12);
    rod(0x245076,point(0),point(.291),.061,.067,10);
    rod(0xdda156,point(0),point(.041),.087,.084,10);
    for(let i=0;i<4;i++)rod(linen,point(.081+i*.05),point(.093+i*.05),.067);
    // Low hedges, scattered grass clumps and summer flowers behind the path.
    for(const s of sides){
      for(let i=0;i<23;i++){
        const z=-3.37+i*.623;
        blob(i%2?0x78b441:0x479443,s*(6.606-rand()*.32),.194,z,.651,.299+rand()*.409,.601);
      }
      for(let i=0;i<49;i++){
        const x=s*(4.63+rand()*1.71),z=-3.48+rand()*14.168;
        for(const dir of [-1,0,1]){
          k.add(new T.ConeGeometry(.074,.148+rand()*.213,3).rotateZ(dir*.55),dir?0x4a9d32:0xa5d23b,x-dir*.079,.072,z);
        }
        if(i%7===0){
          const y=.396+rand()*.254;
          rod(0x5f9c2f,[x,0,z],[x,y,z],.024,.016,4);
          k.add(new T.CylinderGeometry(.13,.119,.048,8).rotateX(1.101),i%2?0xffcb31:0xfff7d5,x,y,z);
          blob(i%2?0x883e21:0xffa312,x,y+.024,z+.057,.069);
        }
      }
    }
    k.finish(park);
    const tubes=roof.finish(new T.Group());
    park.userData.tubes=tubes;
    park.add(tubes);
    const sand=new T.Color(0xe4bd7c),grass=new T.Color(0x8ec63c);
    for(const batch of [park,tubes]){
      const {position:p,color:c,normal:n}=batch.children[0].geometry.attributes;
      const tint=new T.Color();
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        if(Math.abs(y+.01)<.0001&&n.getY(i)>.99){
          const d=Math.hypot(x*.242,(z-3.48)*.124)+.045*Math.sin(x*2-z)+.06*Math.cos(z*1.48);
          const value=.972+.063*Math.sin(x*7+z*5)+.024*Math.cos(x*13-z*4);
          tint.copy(grass).lerp(sand,T.MathUtils.smoothstep(1-d,-.086,.121)).multiplyScalar(value);
          c.setXYZ(i,tint.r,tint.g,tint.b);
        }else if(y>1.12&&Math.abs(z-3.25)<2.06&&x>-4.51&&x<1.51){
          const cx=y>4.05?-1.5:x<-1.5?-3:0,cy=y>4.05?2.55+Math.sqrt(6.75):2.55;
          if((x-cx)*n.getX(i)+(y-cy)*n.getY(i)<-1){
            const shade=.46+.54*Math.pow(Math.abs(z-3.25)/2.04,2);
            c.setXYZ(i,c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade);
          }
        }
      }
    }
    return park;
  }

  // Bake just the selected figurine, in its own coordinates. The display's
  // turntable, platform, nameplate and contact shadow stay in the scenery.
  function champion(source){
    const model=new T.Group();
    let parts;
    model.userData.runFigure=source.userData.runFigure;
    source.updateWorldMatrix(true,true);
    const local=source.matrixWorld.clone().invert(),transform=new T.Matrix4();
    source.traverse(o=>{
      if(!o.isMesh||Array.isArray(o.material))return;
      const m=o.material;
      if(m.transparent&&!m.depthWrite&&o.geometry.type==="PlaneGeometry")return;
      transform.multiplyMatrices(local,o.matrixWorld);
      // At boss scale the curved helmet can cover the eyes. Keep the face
      // details in front of the visor without moving the original display.
      if(o.userData.maskDepth)transform.elements[14]=o.userData.maskDepth;
      const g=o.geometry.clone().applyMatrix4(transform);
      if(o.userData.runClockSolid){
        // The entire painted toy is already one vertex-coloured draw call.
        model.add(new T.Mesh(g,m.clone()));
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
        (parts??=kit()).add(g,m.color,0,0,0);
      }
    });
    parts?.finish(model);
    const bounds=new T.Box3().setFromObject(model,true);
    const scale=1.56/(bounds.max.y-bounds.min.y);
    for(const mesh of model.children){
      mesh.geometry.translate(0,-bounds.min.y,0).scale(scale,scale,scale);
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
      orb(color,s*.66,.5,.21,.172,.197,.18);
      k.cylinder(gold,s*.66,.42,.21,.183,.064);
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
  window.HomeRunArt = {kit, clockFigure, pipePark, celebration, monarch, secretDeck, parcel, plinth, cabinet, ammo, blaster, fireHold, sightPose, firePose, waterBolt, star, goal, book, chest, arrow, pad, finishPad, platform, shuttle, challengeDeck, bridge, block, sign, checkpoint, folder, key, ruler, copier};
})();
