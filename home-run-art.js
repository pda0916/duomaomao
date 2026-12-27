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
    const k = kit(), t = Math.min(.016,h*.116), spine = Math.min(d*.16,h*.42);
    const depth = d-spine-.014, center = (.014-spine)/2;
    k.box(0xffedca,0,h/2,center,w*.952,h-1.8*t,depth,.006);
    for (const s of [-1,1]) {
      k.box(color,0,h/2+s*(h-t)/2,0,w,t,d,t*.38);
      for (const row of [.31,.45,.72]) {
        k.box(0xdeb890,s*w*.476,h*row,center,.0015,h*.022,depth*.93);
      }
    }
    k.box(color,0,h/2,(d-spine)/2,w,h,spine,spine*.45);
    const band = new T.Color(color).multiplyScalar(.58);
    for (const s of [-1,1]) {
      for (const pos of [.377,.409]) {
        k.box(gold,w*s*pos,h/2,(d-spine)*.5,w*.015,h+.001,spine+.002,spine*.4);
      }
      k.box(band,w*s*.393,h/2,d*.5,w*.013,h*.8,.0018);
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

  window.HomeRunArt = {star, goal, book, chest, arrow, pad, platform};
})();
