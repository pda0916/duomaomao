// 「我家」專用物件。合併固定配件，每件物件的幾何與材質由關卡自行釋放。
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

  // A soft, texture-free falloff for gold pickups and the finish gate.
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

  function goal() {
    const group = new T.Group(), frame = kit(), lights = kit();
    const arch = new T.Shape();
    arch.moveTo(-.486,.042);
    arch.absarc(0,.355,.486,pi,0,true);
    arch.lineTo(.486,.042);
    arch.lineTo(.39,.042);
    arch.absarc(0,.355,.39,0,pi,false);
    arch.lineTo(-.39,.042);
    arch.closePath();
    const rim = new T.ExtrudeGeometry(arch,{
      curveSegments:16,depth:.092,bevelSize:.012,bevelThickness:.012,bevelSegments:2
    });
    frame.add(rim, honey, 0,0,-.046);
    for (const s of [-1,1]) {
      frame.cylinder(gold,s*.438,.035,0,.103,.07,16);
      frame.cylinder(honey,s*.438,.081,0,.084,.022,16);
      for (const y of [.135,.31]) {
        lights.add(new T.SphereGeometry(.023,8,6),ivory,s*.438,y,.061);
      }
      for (const [x,y,r] of [[.52,.59,.035],[.31,.88,.027],[.44,.76,.016],[.21,.97,.014]]) {
        const sparkle = new T.OctahedronGeometry(1).scale(r*.54,r,r*.54);
        lights.add(sparkle,ivory,s*x,y,.055);
      }
      for (const r of [.493,.387]) {
        lights.add(new T.TorusGeometry(r,.009,5,30,pi), gold,0,.355,s*.052);
      }
      for (const x of [-.493,-.387,.387,.493]) {
        lights.cylinder(gold,x,.215,s*.052,.008,.28,6);
      }
    }
    for (let i = 1; i < 10; i++) {
      const a = i*pi/10;
      lights.add(new T.SphereGeometry(.024,8,6),ivory,.438*Math.cos(a),.355+.438*Math.sin(a),.062);
    }
    frame.finish(group);
    lights.finish(group,false);
    const crest = star();
    crest.scale.setScalar(1.68);
    crest.position.set(0,.92,.081);
    group.add(crest);
    halo(group,0,.32,0,.665,.34);
    group.userData.light=group.children[group.children.length-1];
    group.userData.light.visible=false;
    return group;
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

  function flag(color = 0x28d1b3) {
    const k = kit(), banner = new T.Shape(), ghost = new T.Shape();
    k.cylinder(0x223655,0,.023,0,.155,.046,16);
    k.cylinder(color,0,.06,0,.13,.036,16);
    k.cylinder(0xe39133,0,.605,0,.029,1.09);
    k.cylinder(0xfff3bb,0,.128,0,.053,.11);
    k.add(new T.SphereGeometry(.057,12,8),gold,0,1.143,0);
    banner.moveTo(0,0);banner.lineTo(.51,.026);banner.lineTo(.432,.181);
    banner.lineTo(.51,.346);banner.lineTo(0,.365);banner.closePath();
    k.add(new T.ExtrudeGeometry(banner,{depth:.018,bevelEnabled:false}),color,0,.715,-.009);
    for (const y of [.738,1.058])k.cylinder(ivory,0,y,0,.043,.048);
    ghost.moveTo(-.10,0);
    ghost.bezierCurveTo(-.10,.156,.10,.156,.10,0);
    ghost.quadraticCurveTo(.1,-.05,.128,-.092);
    ghost.quadraticCurveTo(.087,-.133,.05,-.098);
    ghost.quadraticCurveTo(0,-.145,-.05,-.098);
    ghost.quadraticCurveTo(-.087,-.133,-.128,-.092);
    ghost.closePath();
    for (const side of [-1,1]) {
      const face = g=>side<0?g.rotateY(pi):g;
      k.add(face(new T.ShapeGeometry(ghost,7)),0xffffff,.229,.906,.012*side);
      for (const s of [-1,1]) {
        k.add(face(new T.CircleGeometry(.019,10).scale(.8,1.33,1)),0x202652,.229+s*.042,.917,.016*side);
      }
      k.add(face(new T.CircleGeometry(.011,8)),0x202652,.229,.885,.016*side);
    }
    return k.finish(new T.Group());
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

  window.HomeRunArt = {star, goal, book, chest, arrow, pad, platform, bridge, block, sign, flag};
})();
