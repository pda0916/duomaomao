// 小白大冒險的專用物件。合併固定配件，每件物件的幾何與材質由關卡自行釋放。
(() => {
  "use strict";
  const T = window.THREE, pi = Math.PI;
  // The same Canvas2D reel can be viewed without loading a map or creating a WebGL context.
  if(document.currentScript?.hasAttribute("data-finale-preview")){
    window.playStarExpress=(wrap,options)=>celebration(wrap,true,false,null,options);
    return;
  }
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
    const root = new T.Group(), k = kit(), face=kit();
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
      face.add(dot,color,x,y,z+.006);
    }
    function stroke(points,thickness){
      const path=new T.CatmullRomCurve3(points.map(([x,y])=>new T.Vector3(x,y,Math.sqrt(1-x*x-y*y)+.019)));
      face.add(new T.TubeGeometry(path,10,thickness,6,false),ink,0,0,0);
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
    // Keep the expression on the head even when the player paints over the cap area.
    accessory(face,root,kid.head);
    const hat=accessory(k,new T.Group(),root);
    hat.name="runHeroHat";
    hat.visible=false;
    root.userData.setHat=on=>{hat.visible=!!on};
    return root;
  }

  const relicNames=[null,"鑰匙","識別證","翠玉璧","聖甲蟲","紅燈籠","金懷錶","迷你塔","鋼齒輪","熔岩盾",
    "時光沙漏","電能核心","霓虹車","星環儀","烈焰徽章","船舵","冠軍盃","雲翼鐘","紫晶墜","蒸汽火車","月影扇"];
  // One mesh per collectible. Bake the dimensions and pivot into the
  // geometry so all three clones can share it and spin independently.
  function relic(number){
    const k=kit(),{add,box,cylinder}=k;
    const blue=0x2073e2,ice=0x54e8ff,ink=0x202d51,steel=0x859cc0,white=0xfffcf2;
    const red=0xe83138,amber=0xe57d17,wood=0x8e4225,jade=0x17c58c,pink=0xff5894;
    const ball=(c,x,y,z,w,h=w,d=w)=>add(new T.SphereGeometry(1,10,7).scale(w,h,d),c,x,y,z);
    const rim=(c,r,t,x=0,y=0,z=0)=>add(new T.TorusGeometry(r,t,6,24),c,x,y,z);
    const disc=(c,r,h,x=0,y=0,z=0,n=24)=>add(new T.CylinderGeometry(r,r,h,n).rotateX(pi/2),c,x,y,z);
    const ray=(c,a,r,l,w,d,z=0)=>add(new T.BoxGeometry(w,l,d).translate(0,r,0).rotateZ(a),c,0,0,z);
    const plate=(c,p,d,z=0)=>{
      const path=new T.Shape(p.map(([x,y])=>new T.Vector2(x,y)));
      add(new T.ExtrudeGeometry(path,{depth:d,bevelSegments:1,bevelSize:.014,bevelThickness:.012}),c,0,0,z-d/2);
    };
    const sides=[-1,1];
    switch(number){
      case 1:
        rim(gold,.38,.12,0,.52);box(gold,0,-.52,0,.23,1.23,.2,.04);
        for(const y of [-.7,-1])box(honey,.16,y,0,.52,.18,.18);
        break;
      case 2: // Portrait on the front, magnetic stripe and barcode on the back.
        box(blue,0,0,0,1.55,1.79,.19,.09);
        box(white,0,-.11,.087,1.38,1.36,.071,.033);
        box(ice,0,.69,.1,1.08,.113,.043);
        box(ink,0,.95,0,.4,.44,.21,.057);
        box(gold,0,1.01,0,.45,.22,.25,.046);
        disc(blue,.258,.068,-.28,.14,.13);
        ball(blue,-.28,-.336,.13,.36,.178,.057);
        for(let i=0;i<3;i++)box(i===0?amber:ink,.35,.22-i*.22,.13,.45,.089,.05);
        box(ink,0,.35,-.095,1.54,.32,.046);
        for(let i=0;i<7;i++)box(white,i*.145-.45,-.26,-.098,i%2?.055:.097,.32,.037);
        break;
      case 3:
        rim(jade,.62,.3);rim(gold,.913,.057);rim(mint,.331,.078);
        for(const s of sides){
          rim(0x93ffce,.549,.047,0,0,s*.288);
          for(let i=0;i<8;i++)ray(i%2?ivory:gold,i*pi/4,.76,.233,.113,.157,s*.237);
        }
        rim(honey,.169,.054,0,1.035);
        break;
      case 4:
        ball(ink,0,0,0,.648,.831,.268);
        for(const s of sides){
          ball(0x119cb4,s*.312,-.101,0,.282,.637,.322);
          for(let i=0;i<3;i++){
            const y=.383-i*.316;
            add(new T.BoxGeometry(.48,.158,.239).rotateZ(s*y),i===1?honey:gold,s*.69,y,0);
          }
        }
        box(gold,0,-.077,0,.066,1.25,.61);
        ball(gold,0,.48,0,.459,.24,.36);
        ball(blue,0,.726,0,.291,.268,.253);
        disc(0xff672b,.258,.128,0,1.105);rim(gold,.247,.051,0,1.105);
        break;
      case 5:
        ball(red,0,0,0,.863,.767,.863);
        for(let i=-2;i<=2;i++)cylinder(0xfa5931,0,i*.226,0,.886*Math.sqrt(1-(i*.293)**2),.041,22);
        for(const s of sides){
          cylinder(wood,0,s*.694,0,.425,.18,16);
          cylinder(gold,0,s*.74,0,.457,.071,16);
          add(new T.BoxGeometry(.546,.546,.054).rotateZ(pi/4),gold,0,0,s*.86);
          disc(amber,.114,.048,0,0,s*.901,8);
        }
        rim(honey,.169,.052,0,.868);
        add(new T.CylinderGeometry(.086,.16,.451,10),red,0,-1.01,0);
        cylinder(gold,0,-.856,0,.121,.094);
        break;
      case 6:
        disc(honey,.93,.32);disc(ivory,.83,.346);
        for(const s of sides){
          rim(gold,.85,.085,0,0,s*.135);
          for(let i=0;i<12;i++)ray(ink,i*pi/6,.666,i%3?.122:.201,.061,.044,s*.18);
          ray(ink,s*.98,.252,.514,.082,.064,s*.205);
          ray(ink,-s*.92,.184,.398,.092,.064,s*.205);
        }
        disc(red,.092,.5);
        cylinder(amber,0,.965,0,.158,.165);rim(gold,.204,.062,0,1.218);
        break;
      case 7:
        box(ink,0,-.968,0,.88,.312,.88);
        box(honey,0,-.806,0,.812,.071,.812);
        for(let i=0;i<8;i++){
          const r=.428-i*.014,y=-.666+i*.196;
          add(new T.CylinderGeometry(r,r-.075,.19,4).rotateY(pi/4),i%2?0x02bbbd:0x0b91a6,0,y,0);
          add(new T.CylinderGeometry(r,r,.044,4).rotateY(pi/4),mint,0,y+.091,0);
        }
        cylinder(ink,0,.918,0,.14,.233,8);cylinder(gold,0,1.191,0,.038,.377,8);
        ball(honey,0,1.412,0,.065);
        break;
      case 8:
        disc(steel,.774,.328,0,0,0,20);
        for(let i=0;i<10;i++)ray(i%2?steel:0xb7d5ea,i*pi/5,.815,.39,.263,.308);
        for(const s of sides)rim(ink,.551,.085,0,0,s*.137);
        disc(honey,.357,.413,0,0,0,6);disc(ink,.191,.455,0,0,0,6);
        for(let i=0;i<6;i++)ray(gold,i*pi/3,.536,.114,.13,.486);
        break;
      case 9:
        plate(amber,[[-.884,.625],[0,.96],[.884,.625],[.68,-.41],[0,-1.023],[-.68,-.41]],.31);
        plate(ink,[[-.723,.543],[0,.795],[.723,.543],[.544,-.346],[0,-.837],[-.544,-.346]],.36);
        plate(0xff5228,[[-.233,.541],[.358,.541],[.027,.064],[.414,.064],[-.231,-.576],[-.056,-.099],[-.481,-.099]],.414);
        for(const s of sides)disc(gold,.083,.435,s*.516,.332,0,8);
        break;
      case 10:
        for(const s of sides){
          cylinder(blue,0,s*.86,0,.74,.196,16);cylinder(gold,0,s*.748,0,.702,.072,16);
          add(new T.CylinderGeometry(.538,.069,.685,14).rotateZ(s<0?pi:0),s<0?honey:ice,0,s*.344,0);
          cylinder(white,0,s*.46,0,.409,.044,14);
          cylinder(honey,s*.572,0,0,.061,1.52,8);
        }
        cylinder(gold,0,0,0,.14,.151);
        break;
      case 11:
        disc(ink,.877,.346,0,0,0,6);disc(blue,.75,.423,0,0,0,6);
        for(let i=0;i<6;i++)ray(i%2?gold:ice,pi*i/3,.76,.416,.26,.457);
        for(const s of sides)rim(ice,.484,.068,0,0,s*.209);
        add(new T.OctahedronGeometry(.44).rotateZ(pi/4),0xb6ffff,0,0,0);
        break;
      case 12: // City cab, luminous trim and a rooftop taxi light.
        box(honey,0,-.14,0,1.84,.517,1.071,.155);
        box(ink,-.082,.229,0,1.203,.517,.907,.206);
        box(gold,-.08,.476,0,1.007,.126,.869,.053);
        box(ice,-.08,.61,0,.378,.18,.435,.067);
        box(honey,-.033,.225,0,.104,.442,.926);
        for(const s of sides){
          box(ice,0,-.137,s*.533,1.79,.091,.037);
          box(ivory,.915,-.061,s*.319,.068,.151,.244,.028);
          disc(ink,.257,1.175,s*.574,-.346);disc(ice,.131,1.224,s*.574,-.346,0,10);
        }
        break;
      case 13:
        ball(0x815df5,0,0,0,.572);
        for(const s of sides){
          add(new T.TorusGeometry(.859,.068,6,28).rotateX(1.16).rotateZ(s*.56),s>0?ice:gold,0,0,0);
        }
        ball(white,.716,.442,0,.163);ball(pink,-.675,.438,0,.115);
        break;
      case 14:
        disc(amber,.885,.295,0,-.039,0,8);
        disc(ink,.749,.352,0,-.039,0,8);
        plate(red,[[-.556,-.179],[-.395,.412],[-.222,.14],[.04,.977],[.294,.207],[.474,.515],[.565,-.221],[.298,-.551],[-.14,-.64]],.406);
        plate(gold,[[-.276,-.339],[.061,.285],[.31,-.28],[.061,-.52]],.464);
        break;
      case 15:
        rim(wood,.689,.094);
        for(const s of sides)rim(honey,.68,.036,0,0,s*.092);
        for(let i=0;i<8;i++){
          const a=i*pi/4;
          ray(wood,a,.548,1.01,.088,.135);
          ball(gold,Math.sin(a),Math.cos(a),0,.104);
        }
        disc(gold,.285,.275);disc(0x0e9aaa,.157,.323,0,0,0,8);
        break;
      case 16:
        for(const s of sides)rim(amber,.303,.092,s*.642,.359);
        cylinder(wood,0,-.812,0,.533,.274,8);
        cylinder(gold,0,-.656,0,.47,.089,12);
        cylinder(honey,0,-.447,0,.16,.44);
        ball(amber,0,-.145,0,.396,.21,.396);
        add(new T.CylinderGeometry(.676,.312,.883,18),gold,0,.3,0);
        cylinder(amber,0,.761,0,.704,.114,18);
        cylinder(wood,0,.825,0,.548,.02,18);
        for(const s of sides)add(new T.ExtrudeGeometry(new T.Shape(starShape(.236)),{depth:.058,bevelEnabled:false}).rotateX(-.36).rotateY(s<0?pi:0),red,0,.328,s*.514);
        break;
      case 17:
        for(const s of sides)for(let j=0;j<3;j++){
          add(new T.SphereGeometry(1,10,6).scale(.523-.073*j,.169,.144).rotateZ(s*.48),j===1?ice:white,s*(.707-.06*j),.346-.25*j,0);
        }
        ball(gold,0,.343,0,.501,.479,.501);
        add(new T.CylinderGeometry(.46,.667,.785,20),honey,0,-.123,0);
        cylinder(gold,0,-.51,0,.729,.143,20);
        cylinder(ice,0,-.385,0,.654,.067,20);
        ball(amber,0,-.604,0,.21);rim(gold,.179,.065,0,.93);
        break;
      case 18:
        rim(gold,.194,.068,0,.942);
        add(new T.CylinderGeometry(.286,.676,.376,7),0xd09cfa,0,.392,0);
        add(new T.CylinderGeometry(.68,.032,1.084,7),0x8b35dc,0,-.327,0);
        cylinder(gold,0,.201,0,.705,.097,7);
        cylinder(amber,0,.633,0,.363,.176,7);
        for(const s of sides)ball(ice,s*.655,.203,0,.108);
        break;
      case 19:
        box(red,0,-.263,0,1.889,.216,.951,.055);
        box(ink,-.533,.167,0,.69,.795,.8,.066);
        box(red,-.533,.566,0,.816,.147,.951,.053);
        box(ice,-.53,.284,0,.372,.264,.822);
        add(new T.CylinderGeometry(.384,.384,1.075,14).rotateZ(pi/2),ink,.321,.111,0);
        for(const x of [.129,.761])add(new T.CylinderGeometry(.394,.394,.073,14).rotateZ(pi/2),gold,x,.111,0);
        cylinder(wood,.517,.604,0,.134,.367);cylinder(gold,.517,.792,0,.192,.113);
        ball(ivory,.87,.139,0,.135);
        for(const x of [-.554,.047,.601]){
          disc(ink,.249,1.014,x,-.424);disc(honey,.159,1.067,x,-.424,0,12);
        }
        break;
      case 20:
        for(let i=-4;i<=4;i++){
          const a=i*.25;
          const panel=new T.CylinderGeometry(1.22,1.22,.109,3,1,false,-.131,.262).rotateX(-pi/2).rotateZ(a);
          add(panel,i%2?0x92105e:0xf8487e,0,0,0);
        }
        for(const s of sides){
          for(let i=-4.5;i<=4.5;i++)ray(gold,i*.25,.595,1.23,.035,.038,s*.061);
          disc(gold,.241,.04,0,.837,s*.08);
          disc(0xc72764,.191,.046,.077,.884,s*.093);
        }
        disc(ink,.217,.209);disc(gold,.121,.245);
        cylinder(amber,0,-.272,0,.034,.269);cylinder(red,0,-.477,0,.078,.275,9);
        break;
      default: throw new RangeError("Unknown relic course "+number);
    }
    const model=k.finish(new T.Group()),mesh=model.children[0],geo=mesh.geometry;
    geo.center();geo.computeBoundingBox();
    const size=geo.boundingBox.getSize(new T.Vector3()),scale=.38/Math.max(size.x,size.y,size.z);
    geo.scale(scale,scale,scale);
    model.name="runRelic-"+number;
    model.userData.noCollider=mesh.userData.noCollider=true;
    mesh.castShadow=mesh.receiveShadow=false;
    mesh.material.roughness=.32;
    mesh.material.emissive.setHex(0x181425);
    return model;
  }

  // Local ambience, independent of the shared weather and game clock.
  // Glyph, colour, half-size, vertical cycles/s (negative falls), drift, opacity.
  const landmarkThemes=[null,null,
    ["glint",   0xc5f2ff,.036, .29,.09,.65], // projector dust
    ["firefly", 0xe4ff70,.052, .23,.18,.92],
    ["sand",    0xffdc85,.032, .26,.35,.73],
    ["paper",   0xffbf41,.038,-.31,.19,.75],
    ["leaf",    0xff9840,.053,-.24,.23,.86],
    ["beam",    0x70ffe6,.068, .44,.04,.75],
    ["spark",   0xffcb66,.045, .61,.12,.82],
    ["ember",   0xff7338,.048, .39,.14,.87],
    ["hoop",    0xd0abff,.042, .32,.09,.74],
    ["pixel",   0x4cfff1,.038, .37,.03,.8],
    ["bokeh",   0xffcf6b,.048, .25,.13,.8],
    ["star",    0xa8ecff,.047, .16,.12,.92],
    ["snow",    0xb5edff,.058,-.29,.16,.86],
    ["bubble",  0xcaffff,.044, .34,.11,.88],
    ["ribbon",  0xf55649,.056,-.33,.21,.89],
    ["feather", 0xfff5c9,.061,-.21,.24,.94],
    ["gem",     0xe38aff,.047, .23,.07,.86],
    ["steam",   0xffe7d2,.188, .35,.14,.24],
    ["petal",   0xff98be,.048,-.23,.26,.94]
  ];
  function landmarkTexture(kind){
    return canvasTex(64,64,c=>{
      c.translate(32,32);c.lineCap=c.lineJoin="round";c.lineWidth=3.4;
      c.fillStyle=c.strokeStyle="white";
      const glow=(a,b)=>{
        const gradient=c.createRadialGradient(0,0,0,0,0,31);
        gradient.addColorStop(0,"white");
        gradient.addColorStop(a,"rgba(255,255,255,"+b+")");
        gradient.addColorStop(1,"rgba(255,255,255,0)");
        c.fillStyle=gradient;c.fillRect(-32,-32,64,64);c.fillStyle="white";
      };
      const line=(x,y,u,v)=>{c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()};
      const path=(d,outline=false)=>{
        const p=new Path2D(d);
        if(outline)c.stroke(p);else c.fill(p);
      };
      switch(kind){
        case "pool":glow(.57,.37);break;
        case "firefly":glow(.28,.83);break;
        case "bokeh":glow(.54,.62);break;
        case "steam":glow(.46,.42);break;
        case "spark":case "beam":case "glint":
          c.scale(kind==="beam"?.28:.49,1);glow(.38,.38);
          if(kind==="glint")line(-21,0,21,0);
          line(0,-24,0,24);break;
        case "ember":glow(.39,.39);path("M0 -23 Q22 12 0 17 Q-19 10 0 -23");break;
        case "sand":path("M-24 1 L8 -10 L26 0 L6 11 Z");break;
        case "paper":c.rotate(.52);c.fillRect(-11,-21,22,42);break;
        case "ribbon":path("M-12 -28 Q16 -18 1 4 Q-10 14 17 24 L6 29 Q-22 15 -9 -4 Q-1 -14 -18 -18 Z");break;
        case "leaf":path("M-1 28 Q-36 -4 0 -28 Q34 -7 3 22 L0 -14 Z");break;
        case "feather":path("M-13 29 Q-21 0 -10 -3 L-15 -5 Q-11 -23 23 -28 Q22 -5 0 3 L9 2 Q6 15 -8 19 L11 -15 Z");break;
        case "petal":path("M-1 26 C-42 -7 -14 -37 0 -17 C15 -38 36 -2 -1 26");break;
        case "star":glow(.41,.32);path("M0 -28 Q2 -2 23 0 Q2 2 0 28 Q-2 2 -23 0 Q-2 -2 0 -28");break;
        case "gem":glow(.37,.34);path("M0 -25 L16 0 L0 25 L-16 0 Z",true);break;
        case "pixel":c.strokeRect(-16,-16,32,32);c.fillRect(-5,-5,10,10);break;
        case "snow":
          for(let i=0;i<6;i++){
            line(0,0,0,-27);line(-7,-19,0,-13);line(7,-19,0,-13);c.rotate(pi/3);
          }
          break;
        case "bubble":case "hoop":
          c.beginPath();c.arc(0,0,24,0,2*pi);
          c.globalAlpha=kind==="bubble"?.6:1;c.stroke();
          if(kind==="bubble"){
            c.globalAlpha=1;c.lineWidth=6;c.beginPath();c.arc(0,0,16,3.7,4.48);c.stroke();
          }
          break;
      }
    });
  }
  // Bake the illuminated floor and curtain once, then animate transforms only.
  // Both entrances share the art. No lights, colliders or extra render passes.
  function openPassage(r,gates){
    const tau=2*pi;
    function flare(c,x,y,w,h,color){
      c.fillStyle=color;c.beginPath();c.moveTo(x,y-h);
      c.quadraticCurveTo(x+.09*w,y-.09*h,x+w,y);
      c.quadraticCurveTo(x+.09*w,y+.09*h,x,y+h);
      c.quadraticCurveTo(x-.09*w,y+.09*h,x-w,y);
      c.quadraticCurveTo(x-.09*w,y-.09*h,x,y-h);c.fill();
    }
    const seal=canvasTex(512,512,c=>{
      c.translate(256,256);
      const halo=c.createRadialGradient(0,0,0,0,0,256);
      for(const [at,tint] of [[0,"#fffbed"],[.16,"#69fff1"],[.44,"#09679e"],[.55,"#092953"],
        [.58,"#ffe696"],[.64,"#ffc34070"],[.8,"#50fff350"],[1,"#00d5ff00"]])halo.addColorStop(at,tint);
      c.fillStyle=halo;c.fillRect(-256,-256,512,512);
      const ring=(rad,width,ink)=>{
        c.strokeStyle=ink;c.lineWidth=width;c.beginPath();c.arc(0,0,rad,0,tau);c.stroke();
      };
      c.shadowBlur=14;c.shadowColor="#fff6a3";
      ring(148,10,"#fff4ad");ring(137,2,"#ffd563");ring(94,3,"#b1ffff");
      c.shadowBlur=0;
      for(let i=0;i<16;i++){
        c.rotate(tau/16);
        flare(c,0,115,9,i%2?12:22,i%2?"#a9fbff":"#ffde81");
        if(i%4===0){
          c.strokeStyle="#abfffc";c.lineWidth=4;c.beginPath();c.arc(0,0,174,.12,pi/2-.12);c.stroke();
          flare(c,0,174,17,25,"#fff4ad");
        }
      }
      c.shadowColor="#008ada";c.shadowBlur=10;c.fillStyle="#063351";
      c.beginPath();c.arc(0,-21,31,0,tau);c.fill();
      c.beginPath();c.moveTo(-12,-12);c.lineTo(-26,53);c.lineTo(26,53);c.lineTo(12,-12);c.fill();
    });
    const rays=canvasTex(512,256,c=>{
      const fade=c.createLinearGradient(0,256,0,0);
      fade.addColorStop(0,"#fff1a4ec");fade.addColorStop(.17,"#72fdfc70");
      fade.addColorStop(.64,"#46ddff19");fade.addColorStop(1,"#59faff00");
      c.fillStyle=fade;c.fillRect(0,0,512,256);
      for(let i=0;i<36;i++){
        const x=i*14+9,h=70+(i*89)%180,w=i%3?1.8:6;
        const line=c.createLinearGradient(0,256,0,256-h);
        line.addColorStop(0,i%3?"#a4ffffcf":"#ffed97f0");line.addColorStop(1,"#80fffc00");
        c.fillStyle=line;c.fillRect(x-w/2,256-h,w,h);
      }
    });
    const banner=canvasTex(512,192,c=>{
      c.shadowColor="#ffbd30";c.shadowBlur=15;
      c.fillStyle="#092443";c.strokeStyle="#ffe58d";c.lineWidth=7;
      c.beginPath();c.roundRect(36,28,440,110,54);c.fill();c.stroke();
      c.shadowBlur=0;
      c.fillStyle="#fff3ba";c.textAlign="center";c.textBaseline="middle";c.font="900 63px system-ui";
      c.fillText("密道已開啟",256,85);
      for(const x of [74,438])flare(c,x,83,15,23,"#83fff0");
      c.fillStyle="#ffdf70";c.beginPath();c.moveTo(230,139);c.lineTo(282,139);c.lineTo(256,169);c.fill();
    });
    // Portal particles are cool, round lights. Save gold stars for pickups.
    const sparkle=canvasTex(64,64,c=>{
      const glow=c.createRadialGradient(32,32,0,32,32,31);
      glow.addColorStop(0,"#edffff");glow.addColorStop(.42,"#84fff6");
      glow.addColorStop(1,"rgba(79,227,255,0)");
      c.fillStyle=glow;c.fillRect(0,0,64,64);
    });
    function piece(parent,geometry,map,y,options={}){
      const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false,...options});
      const m=new T.Mesh(geometry,mat);
      m.raycast=()=>{};m.userData.noCollider=true;
      m.position.y=y;parent.add(m);
      return m;
    }
    const ends=gates.map((pos,i)=>{
      const group=new T.Group();
      group.name="openPassage"+i;group.visible=false;group.position.fromArray(pos);r.root.add(group);
      const ground=piece(group,new T.PlaneGeometry(1.36,1.36).rotateX(-pi/2),seal,.068);
      const light=piece(group,new T.CylinderGeometry(.32,.399,.88,36,1,true),rays,.506,{side:T.DoubleSide});
      light.material.forceSinglePass=true;
      const plate=piece(group,new T.PlaneGeometry(.94,.3525),banner,1.06);
      const progress=piece(group,new T.RingGeometry(.416,.453,64,1,pi/2).rotateX(-pi/2),null,.085,{color:0xfff490});
      const count=15,buffer=new T.BufferGeometry();
      const positions=new T.BufferAttribute(new Float32Array(count*3),3);
      buffer.setAttribute("position",positions);
      const stars=new T.Points(buffer,new T.PointsMaterial({map:sparkle,size:.092,transparent:true,
        depthWrite:false,toneMapped:false,opacity:.94}));
      stars.raycast=()=>{};stars.userData.noCollider=true;group.add(stars);
      buffer.boundingSphere=new T.Sphere(new T.Vector3(0,.5,0),.92);
      return {group,ground,light,plate,stars,positions,progress,count};
    });
    let start;
    return (time,which,amount)=>{
      start??=time;
      const t=r.reduced?0:time-start;
      for(const [i,{group,ground,light,plate,stars,positions,progress,count}] of ends.entries()){
        const d=camera.position.distanceTo(group.position),active=i===which;
        group.visible=d<22||active;
        if(!group.visible)continue;
        const appear=r.reduced?1:Math.min(1,t*2.5);
        ground.rotation.y=t*.31;
        ground.scale.setScalar(.78+.22*appear);
        light.rotation.y=-t*.85;
        light.scale.y=.24+appear*(.76+.05*Math.sin(3*t));
        light.position.y=.066+.44*light.scale.y;
        light.material.opacity=active ? .38 : .82;
        plate.visible=!active&&d>1.28&&d<12;
        plate.position.y=(i?1.45:1.03)+.034*Math.sin(2.6*t);
        plate.quaternion.copy(camera.quaternion);
        plate.scale.setScalar(Math.min(1.68,Math.max(.84,d*.36)));
        plate.material.opacity=appear;
        progress.visible=active;
        if(active)progress.geometry.setDrawRange(0,6*Math.floor(64*amount));
        stars.visible=!r.reduced;
        if(!stars.visible)continue;
        for(let j=0;j<count;j++){
          const phase=(t*(.41+.036*(j%5))+j*.618)%1;
          const a=j*2.4+t*.64,dist=.34+.21*phase;
          positions.setXYZ(j,dist*Math.cos(a),.095+phase*.78,dist*Math.sin(a));
        }
        positions.needsUpdate=true;
      }
    };
  }

  function landmarkLight(r,points,tint,accent){
    const [kind,hue,size,rate,drift,alpha]=landmarkThemes[r.number];
    const luminous=["glint","firefly","beam","spark","ember","hoop","pixel","bokeh","star","gem"].includes(kind);
    const spinning=["paper","leaf","snow","ribbon","feather","petal"].includes(kind);
    // Eight floor accents and all motes use two batches. Each mesh owns
    // its texture, so normal level teardown also frees the generated maps.
    function batch(n,glyph,bright){
      const geo=new T.BufferGeometry(),indices=[],uv=[];
      const pos=new T.BufferAttribute(new Float32Array(12*n),3);
      const rgba=new T.BufferAttribute(new Float32Array(16*n),4);
      for(let i=0,j=0;i<n;i++,j+=4){
        indices.push(j,j+1,j+2,j,j+2,j+3);uv.push(0,0,1,0,1,1,0,1);
      }
      geo.setIndex(indices);geo.setAttribute("position",pos);geo.setAttribute("color",rgba);
      geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
      const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({
        map:landmarkTexture(glyph),vertexColors:true,toneMapped:false,transparent:true,
        depthWrite:false,blending:bright?T.AdditiveBlending:T.NormalBlending
      }));
      mesh.name="runLight-"+glyph;mesh.raycast=()=>{};mesh.userData.noCollider=true;
      mesh.frustumCulled=false;mesh.visible=false;r.root.add(mesh);
      function quad(j,x,y,z,ux,uy,uz,vx,vy,vz,color,strength){
        const a=j*4;
        pos.setXYZ(a,x-ux-vx,y-uy-vy,z-uz-vz);
        pos.setXYZ(a+1,x+ux-vx,y+uy-vy,z+uz-vz);
        pos.setXYZ(a+2,x+ux+vx,y+uy+vy,z+uz+vz);
        pos.setXYZ(a+3,x-ux+vx,y-uy+vy,z-uz+vz);
        for(let i=a;i<a+4;i++)rgba.setXYZW(i,color.r,color.g,color.b,strength);
      }
      function commit(count){
        mesh.visible=count>0;
        geo.setDrawRange(0,count*6);pos.needsUpdate=rgba.needsUpdate=true;
      }
      return {quad,commit};
    }
    const pools=batch(points.length,"pool",true);
    const count=kind==="steam"?3:5;
    const motes=r.reduced?null:batch(points.length*count,kind,luminous);
    const primary=new T.Color(tint),edge=new T.Color(accent);
    const bright=new T.Color(hue),soft=bright.clone().lerp(new T.Color(0xffffff),.32);
    return (time,dt,unlocked)=>{
      const t=r.reduced?0:time,cam=motes&&camera.matrixWorld.elements;
      let lit=0,particles=0;
      for(let i=0;i<points.length;i++){
        if(i<3&&r.journey?.keys[i].obj.visible!==true||i===4&&!unlocked||r.bossGate&&(i===3||i===4))continue;
        const p=points[i],x=p[0],y=p[1],z=p[2];
        const exit=i===4,gate=i===3||exit;
        const breath=r.reduced?0:Math.sin(t*2.1+i*1.7);
        const radius=(i<3?.365:gate?.68:.52)*(1+breath*.043);
        pools.quad(lit++,x,y+.014,z,radius,0,0,0,0,-radius,i<3||exit?edge:primary,
          (exit?.46:gate&&!unlocked?.13:.29)+breath*.033);
        if(!motes)continue;
        for(let j=0;j<count;j++){
          const seed=(i*count+j)*2.39996;
          const phase=(t*Math.abs(rate)*(1+.13*Math.sin(seed))+.79*i+j/count)%1;
          const h=rate>0?phase:1-phase,fade=4*phase*(1-phase);
          const angle=seed+t*.4,rad=(gate?.51:.33)+.095*Math.sin(seed*7);
          const u=x+rad*Math.cos(angle)+drift*Math.sin(t*1.59+seed);
          const v=y+.105+h*(exit?1.25:.84)+.051*Math.sin(seed+t*3.2);
          const w=z+rad*Math.sin(angle)+drift*.42*Math.cos(t*1.22+seed);
          const d2=(u-cam[12])**2+(v-cam[13])**2+(w-cam[14])**2;
          if(d2<.24||d2>169)continue;
          const tilt=spinning?seed+t*1.95:kind==="spark"?.44*Math.cos(seed):0;
          const span=size*(.72+.26*Math.cos(seed))*(kind==="steam"?.45+phase:1);
          const a=Math.cos(tilt)*span,b=Math.sin(tilt)*span;
          const strength=alpha*fade*Math.min(1,(d2-.24)*2)*(exit?1:.86);
          motes.quad(particles++,u,v,w,
            cam[0]*a+cam[4]*b,cam[1]*a+cam[5]*b,cam[2]*a+cam[6]*b,
            cam[4]*a-cam[0]*b,cam[5]*a-cam[1]*b,cam[6]*a-cam[2]*b,
            j%2?bright:soft,strength);
        }
      }
      pools.commit(lit);motes?.commit(particles);
    };
  }

  // Dropped gear and worn gear use the same silhouettes and trim.
  function flightWing(){
    const ice=0x59dcff,snow=0xfffdf5;
    // Swept, overlapping feathers with a dark leading edge and a gold pin.
    const feather=new T.Shape();
    feather.moveTo(0,0);
    feather.bezierCurveTo(.025,.16,.27,.075,.62,.28);
    feather.bezierCurveTo(.545,.027,.325,-.085,.09,-.072);
    feather.quadraticCurveTo(.015,-.07,0,0);
    const quill=new T.ExtrudeGeometry(feather,{depth:.048,curveSegments:6,bevelEnabled:false});
    const wing=kit();
    for(let i=0;i<3;i++){
      const len=1-.19*i,angle=.27-i*.41;
      wing.add(quill.clone().scale(len,1,1).rotateZ(angle),[0x539aff,0x89d8ef,0x72b2ef][i],0,0,-i*.051);
      wing.add(quill.clone().scale(len*.86,.74,1.28).rotateZ(angle),i===2?ice:snow,.034,0,-i*.051-.007);
    }
    wing.add(new T.SphereGeometry(.116,10,6).scale(1,1,1.33),gold,0,0,-.018);
    wing.add(new T.OctahedronGeometry(.081),0x3a98fc,0,0,-.137);
    return wing;
  }
  function horseshoeMagnet(){
    const ice=0x59dcff,snow=0xfffdf5,red=0xff4148;
    const magnet=kit();
    magnet.add(new T.TorusGeometry(.117,.052,8,18,pi),red,0,.022,0);
    for(const s of [-1,1]){
      magnet.cylinder(red,s*.117,-.027,0,.052,.102);
      magnet.cylinder(snow,s*.117,-.077,0,.054,.023);
      magnet.cylinder(ice,s*.117,-.117,0,.052,.066);
      magnet.box(gold,s*.225,.022,0,.034,.105,.034,.012);
      magnet.box(gold,s*.225,.022,0,.096,.033,.034,.012);
    }
    return magnet;
  }
  function stopwatch(){
    const ice=0x59dcff,snow=0xfffdf5,ink=0x233665,red=0xff4148;
    const watch=kit();
    watch.cylinder(gold,0,.198,0,.05,.069);
    watch.cylinder(ink,0,.239,0,.047,.024);
    for(const s of [-1,1])
      watch.add(new T.CylinderGeometry(.03,.024,.066,10).rotateZ(-s*.78),honey,s*.144,.146,0);
    watch.add(new T.CylinderGeometry(.188,.188,.065,24).rotateX(pi/2),honey,0,0,0);
    watch.add(new T.CylinderGeometry(.158,.158,.073,24).rotateX(pi/2),ice,0,0,0);
    watch.add(new T.CylinderGeometry(.129,.129,.083,24).rotateX(pi/2),snow,0,0,0);
    for(let i=0;i<12;i++){
      const a=pi*i/6;
      watch.add(new T.BoxGeometry(.012,i%3?.014:.026,.088).rotateZ(a),ink,-.109*Math.sin(a),.109*Math.cos(a),0);
    }
    watch.add(new T.BoxGeometry(.022,.092,.095).rotateZ(-.8),ink,.031,.031,0);
    watch.add(new T.BoxGeometry(.025,.077,.095).rotateZ(1.05),ink,-.028,.016,0);
    watch.add(new T.SphereGeometry(.035,8,6).scale(1,1,1.7),red,0,0,0);
    return watch;
  }

  // The outer group owns camera-facing motion and near-camera scaling.
  // Keep the inner model centred on the existing pickup trigger.
  function pickupModel(kind,gun){
    const root=new T.Group();
    root.name="runPickup-"+kind;
    root.userData.noCollider=true;
    if(kind==="water"){
      // Share only the casing. No muzzle effects or firing state on a drop.
      const shell=gun.children[0].clone();
      shell.scale.setScalar(.56);
      shell.rotation.set(0,1.24,.2,"ZXY");
      shell.position.set(0,-.144,-.198).multiplyScalar(.56).applyQuaternion(shell.quaternion);
      root.add(shell);
    }else if(kind==="wings"){
      const right=flightWing().finish(new T.Group()).children[0],left=right.clone();
      for(const [mesh,s] of [[right,1],[left,-1]]){
        mesh.position.set(s*.051,-.033,0);
        mesh.scale.set(.40*s,.45,-.45);
        mesh.rotation.z=s*.11;
        root.add(mesh);
      }
    }else if(kind==="magnet"||kind==="freeze"){
      const magnet=kind==="magnet";
      const mesh=(magnet?horseshoeMagnet():stopwatch()).finish(root).children[0];
      mesh.scale.setScalar(magnet?1.14:1.04);
      mesh.position.y=magnet?-.018:-.032;
      mesh.rotation.z=magnet?-.31:-.16;
    }else{
      root.add(createSupplyModel({shield:0,speed:1,life:4}[kind]));
    }
    for(const mesh of root.children){
      mesh.castShadow=mesh.receiveShadow=false;
      mesh.userData.noCollider=true;
      mesh.raycast=()=>{};
    }
    return root;
  }

  // 各關的道具跟隨人物，但不掛在 body 下。爬牆與碰撞會走訪 body
  // 所有可見網格，翅膀、磁鐵、飛鞋的尺寸不該影響玩家能不能穿過門。
  function runnerFX(r,kid){
    const rig=new T.Group(),coat=new T.Group();
    rig.name="runPowerGear";rig.userData.noCollider=true;
    kid.group.add(rig);rig.add(coat);
    const add=(k,parent,name)=>{
      const g=accessory(k,new T.Group(),parent);
      g.name=name;g.visible=false;
      return g;
    };
    function sidePair(k,name){
      const left=add(k,coat,name),right=left.clone();
      right.children[0].raycast=left.children[0].raycast;
      coat.add(right);
      return [left,right];
    }
    const wings=sidePair(flightWing(),"runFlightWing");
    const boot=kit();
    boot.box(0xe2401d,0,.095,.029,.208,.183,.306,.051);
    boot.box(ivory,0,.036,.024,.216,.067,.33,.028);
    boot.cylinder(honey,0,.185,0,.119,.065);
    boot.box(0x914036,0,.106,-.13,.14,.088,.056,.019);
    boot.box(0xffe54a,0,.106,-.166,.092,.056,.021,.01);
    for(const x of [-.105,.105]){
      boot.add(new T.BoxGeometry(.016,.055,.18).rotateX(.47),gold,x,.129,-.022);
    }
    const boots=sidePair(boot,"runSpeedBoot");
    const legs=[kid.legL,kid.legR];
    for(let i=0;i<2;i++){
      const leg=legs[i],m=leg.userData.mesh;
      // Rotate the sole around the hip with the same stride as the leg.
      const heel=m.position.y-m.geometry.parameters.height/2-m.geometry.parameters.radius;
      boots[i].children[0].position.y=heel;
    }
    const horseshoe=add(horseshoeMagnet(),coat,"runMagnet");
    const clock=add(stopwatch(),coat,"runFreezeClock");
    // A transparent rim leaves the face, clothing and aim line unobstructed.
    const shield=new T.Mesh(new T.SphereGeometry(.947,24,14),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying float edge;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          edge=1.-max(0.,dot(normalize(normalMatrix*normal),normalize(-eye.xyz)));
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`varying float edge;
        void main(){
          gl_FragColor=vec4(.4,.95,1.,.04+.72*edge*edge);
        }`
    }));
    shield.name="runShieldBubble";shield.position.y=.78;shield.visible=false;
    shield.raycast=()=>{};shield.userData.noCollider=true;rig.add(shield);

    // A single world-space pool for footfalls, liftoff, heel slides and landing.
    const dust=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshBasicMaterial({
      color:ivory,transparent:true,opacity:.67,depthWrite:false,toneMapped:false
    }),16);
    dust.name="runFootfalls";dust.frustumCulled=false;dust.raycast=()=>{};
    dust.userData.noCollider=true;dust.count=0;dust.visible=false;r.root.add(dust);
    const pool=Array.from({length:16},()=>({age:1})),stamp=new T.Matrix4();
    const last=kid.group.position.clone();
    let cursor=0,stride=0,grounded=G.grounded,air=0,land=0,brake=0,run=0;
    function puff(n,x,y,z,vx,vz,size){
      if(r.reduced)return;
      for(let i=0;i<n;i++){
        const a=2*pi*i/n+cursor*2.39,d=pool[cursor];
        cursor=(cursor+1)%pool.length;
        d.age=0;d.size=size*(.81+.19*Math.sin(a));
        d.x=x;d.y=y+.02;d.z=z;d.vx=.173*Math.cos(a)+vx;d.vz=.173*Math.sin(a)+vz;
      }
    }
    function drift(dt){
      let count=0;
      for(const d of pool){
        if(d.age>=1)continue;
        const age=d.age=Math.min(1,d.age+dt/.29),s=d.size*(1-age*age);
        const t=age*(2-age);
        stamp.makeScale(s,s*.79,s);
        stamp.setPosition(d.x+d.vx*t,d.y+.092*age,d.z+d.vz*t);
        dust.setMatrixAt(count++,stamp);
      }
      dust.visible=count>0;
      dust.count=count;
      if(count)dust.instanceMatrix.needsUpdate=true;
    }
    // Only add a pose between physics and the rendered frame. The firing
    // shoulder and body transform remain untouched throughout.
    const parts=[kid.legL,kid.legR,kid.armR,kid.torso,kid.head,kid.armL];
    const saved=parts.map(()=>({rotation:new T.Quaternion(),offset:new T.Vector3()}));
    let posed=0;
    function beforeMove(){
      while(posed){
        const i=--posed;
        parts[i].quaternion.copy(saved[i].rotation);
        parts[i].position.copy(saved[i].offset);
      }
      rig.visible=dust.visible=false;
    }
    function pose(){
      if(r.reduced||G.climb)return;
      posed=r.unarmed?parts.length:parts.length-1;
      for(let i=0;i<posed;i++){
        saved[i].rotation.copy(parts[i].quaternion);
        saved[i].offset.copy(parts[i].position);
      }
      const bend=Math.sin(pi*land),lean=run*.18-.22*brake+.14*bend;
      kid.torso.rotation.x+=lean;
      kid.torso.position.y-=.087*bend;kid.torso.position.z+=lean*.26;
      kid.head.position.y-=.111*bend;kid.head.position.z+=lean*.61;
      kid.head.rotation.x-=lean*.29;
      kid.armR.rotation.z+=.33*(bend+brake);
      kid.legL.rotation.z-=.38*bend;kid.legR.rotation.z+=.38*bend;
      if(!G.grounded){
        const lift=Math.min(1,air*11),rise=Math.min(1,Math.max(0,G.vy*.33+.4));
        kid.armR.rotation.x-=lift*(.62+rise);
        kid.armR.rotation.z+=lift*(.95-.41*rise);
        if(r.unarmed)kid.armL.rotation.z-=lift*(1.07-.53*rise);
        kid.legL.rotation.x-=lift*(.23+rise*.73);
        kid.legR.rotation.x+=lift*.61;
      }
    }
    function update(dt){
      if(posed)beforeMove();
      const p=kid.group.position,t=r.time;
      const dx=p.x-last.x,dz=p.z-last.z,d=Math.hypot(dx,dz);
      const speed=d/Math.max(.001,dt);
      if(d>.65||Math.abs(p.y-last.y)>.8){
        run=brake=land=air=stride=0;
        for(const part of pool)part.age=1;
      }else if(!G.climb){
        if(grounded&&!G.grounded&&G.vy>0)puff(4,p.x,last.y,p.z,0,0,.042);
        if(!grounded&&G.grounded&&air>.13){
          land=1;
          puff(8,p.x,p.y,p.z,0,0,.06);
        }
        if(G.grounded&&speed>1.53&&(stride+=d)>.31){
          stride%=.31;
          puff(2,p.x,p.y,p.z,-dx/d*.105,-dz/d*.105,.041);
        }
        if(grounded&&G.grounded&&run>.64&&speed<1.06&&brake<=0){
          brake=1;
          puff(5,p.x,p.y,p.z,0,0,.045);
        }
      }
      last.copy(p);
      air=G.grounded||G.climb?0:air+dt;
      grounded=G.grounded&&!G.climb;
      run+=((grounded?Math.min(1,Math.max(0,(speed-1.25)/1.5)):0)-run)*(1-Math.exp(-12*dt));
      land=Math.max(0,land-dt/.23);brake=Math.max(0,brake-dt/.21);
      drift(dt);pose();
      rig.visible=true;
      coat.quaternion.copy(kid.body.quaternion);coat.position.copy(kid.body.position);
      const wave=r.reduced?0:Math.sin(4*t),flying=r.permanentWings||t<r.wingsUntil;
      const beat=r.reduced?0:Math.sin(t*(grounded?7:16));
      const y=kid.torso.position.y;
      for(let i=0;i<2;i++){
        const s=i*2-1,wing=wings[i],shoe=boots[i];
        wing.visible=flying;
        if(flying){
          wing.position.set(.165*s,y+.133,-.189);
          wing.scale.x=s;
          wing.rotation.set(.13,s*(.32+beat*.32),s*(.08+beat*.36));
        }
        shoe.visible=t<r.speedUntil;
        if(shoe.visible){
          shoe.position.copy(legs[i].position);shoe.quaternion.copy(legs[i].quaternion);
        }
      }
      horseshoe.visible=t<r.magnetUntil;
      horseshoe.position.set(0,y-.087+.018*wave,-.288);
      horseshoe.rotation.set(.2,0,.12*wave);
      clock.visible=(r.team?.clock??t)<r.freezeUntil;
      clock.position.set(.49,kid.head.position.y+.1+.05*wave,-.235);
      clock.rotation.set(.29,0,-.22+.12*wave);
      shield.visible=t<r.shieldUntil&&r.immunity>0;
      shield.scale.setScalar(1+.018*wave);
    }
    function dispose(){
      beforeMove();kid.group.remove(rig);r.root.remove(dust);
      const owned=new Set([dust.geometry,dust.material,dust]);
      rig.traverse(o=>{if(o.isMesh){owned.add(o.geometry);owned.add(o.material)}});
      for(const item of owned)item.dispose();
    }
    return {update,beforeMove,dispose};
  }

  // 星光岔路。平台上緣與實際踩踏區同高，牌樓後仰面向直式鏡頭。
  // 縮圖、關卡名稱共用一張貼圖，圖片載入前仍能讀到關名。
  function junction(r,j){
    const root=new T.Group(),navy=0x2a2455,brass=0xb76425,pearl=0xfff8e1;
    root.name="runJunction";root.userData.noCollider=true;r.root.add(root);
    root.position.set(...j.origin);
    const palettes=[
      {base:0x136875,trim:0x22d6bd,deep:"#06435c",mid:"#058f91",lit:"#98fff2"},
      {base:0x77378e,trim:0xf27ac1,deep:"#4b226d",mid:"#a249a3",lit:"#ffd3fa"}
    ];
    const start={base:0x264f92,trim:0x4eacff,deep:"#22336b",mid:"#366ac5",lit:"#bceaff"};
    const panel=(parent,map,w,h,x,y,z,tilt)=>{
      const plane=new T.Mesh(new T.PlaneGeometry(w,h),
        new T.MeshBasicMaterial({map,transparent:true,toneMapped:false,depthWrite:false}));
      plane.position.set(x,y,z);plane.rotation.x=tilt;
      parent.add(plane);return plane;
    };
    function starMedal(k,x,y,z,rad){
      const points=new T.Shape(starShape(rad));
      const base=new T.ExtrudeGeometry(points,{depth:rad*.18,bevelSize:rad*.06,bevelThickness:rad*.045,bevelSegments:1});
      k.add(base,honey,x,y,z);
      k.add(new T.ShapeGeometry(points).scale(.77,.77,1),ivory,x,y,z+rad*.25);
    }
    // Face the screens toward the junction camera. Their feet stay on the rear
    // rim of the landing pads, so the player can jump in front of the image.
    const screens=[];
    function board(g,pad,pal){
      const n=pad.n,[id,name]=runSoloData.courses[n],display=new T.Group();
      display.position.z=-.59;
      g.add(display);
      const feet=kit();
      for(const side of [-1,1]){
        feet.box(navy,side*.53,.087,0,.093,.21,.075,.016);
        feet.box(gold,side*.53,.045,0,.125,.055,.092,.012);
        feet.box(pal.trim,side*.53,.127,.041,.045,.115,.01);
      }
      feet.finish(display,false);
      // Keep the GPU texture dimensions stable across browser bar changes.
      const split=j.pads.length>1,w=split?170:360;
      const art=canvasTex(split?512:1024,576,()=>{});
      const plane=panel(display,art,1,1,0,0,0,0);
      plane.name="runDestination-"+n;
      let still,h;
      function draw(){
        if(!h)return;
        const c=art.image.getContext("2d");
        c.save();c.scale(art.image.width/w,art.image.height/h);
        const round=(x,y,W,H,r,color)=>{
          c.beginPath();c.roundRect(x,y,W,H,r);c.fillStyle=color;c.fill();
        };
        const wash=(y,b,stops)=>{
          const grad=c.createLinearGradient(0,y,0,b);
          for(const [t,color] of stops)grad.addColorStop(t,color);
          return grad;
        };
        c.clearRect(0,0,w,h);
        // Gold bevel, recessed lens and warm bulbs along the sides.
        const edge=wash(0,h,[[0,"#fff8c4"],[.1,"#ffce61"],[.5,"#c07c31"],[.84,"#fff193"],[1,"#ffae36"]]);
        round(0,0,w,h,12,"#111735");
        round(1,1,w-2,h-2,11,edge);
        round(3,3,w-6,h-6,9,"#101634");
        const rail=split?7:10,trim=5;
        for(const x of [rail*.62,w-rail*.62]){
          c.fillStyle="#fff2bd";c.shadowBlur=8;c.shadowColor="#ffb32e";
          for(let i=0;i<6;i++){
            c.beginPath();c.arc(x,h*(.12+.152*i),1.1,0,2*pi);c.fill();
          }
          c.shadowBlur=0;
        }
        const W=w-2*rail,H=h-2*trim;
        c.translate(rail,trim);
        round(0,0,W,H,6,wash(0,H,[[0,pal.mid],[1,pal.deep]]));c.clip();
        if(still){
          const scale=Math.max(W/still.width,H/still.height);
          const iw=still.width*scale,ih=still.height*scale;
          c.drawImage(still,(W-iw)/2,(H-ih)/2,iw,ih);
        }
        const font=Math.min((split?18:24),H*.185);
        c.fillStyle=wash(H-2.5*font,H,[[0,"#04112800"],[.64,"#041128ab"],[1,"#041128fc"]]);
        c.fillRect(0,0,W,H);
        const tag=split?40:54,margin=split?6:12;
        const y=H-.97*font;
        round(margin,y-font*.52,tag,font*1.04,font*.26,pal.lit);
        round(margin+1,y-font*.52+1,tag-2,font*1.04-2,font*.24,pal.deep);
        c.textAlign="center";c.textBaseline="middle";c.fillStyle="#fff6cf";
        c.font="900 "+font*.71+"px system-ui,sans-serif";
        c.fillText(runCode(n),margin+tag*.5,y,tag-4);
        c.textAlign="left";c.font="900 "+font+"px system-ui,sans-serif";
        c.shadowColor="#050a1c";c.shadowOffsetY=3;c.shadowBlur=6;
        c.fillStyle="#fff";c.fillText(name,margin+tag+margin*.8,y,W-tag-2.8*margin);
        c.shadowBlur=c.shadowOffsetY=0;
        c.fillStyle=pal.lit;c.fillRect(0,H-2,W,2);
        c.restore();art.needsUpdate=true;
      }
      const ctl=new AbortController(),thumb=new Image();
      thumb.onload=()=>{if(!still&&thumb.naturalWidth){still=thumb;draw()}};
      thumb.src=runSoloData.thumb(n);
      window.GameAssets?.cinema?.(id,ctl.signal).then(image=>{
        if(image&&!ctl.signal.aborted){still=image;draw()}
      }).catch(()=>{}); // The original cover remains available offline.
      art.addEventListener("dispose",()=>{thumb.onload=null;ctl.abort()});
      screens.push((cam,units,width,height,center,lift)=>{
        display.quaternion.copy(cam.quaternion);
        plane.position.set(center*units-pad.x,height*units*.5+lift,0);
        plane.scale.set(width*units,height*units,1);
        h=w*height/width;
        draw();
      });
    }
    const sign=document.getElementById("islandSign");
    let lastWidth,lastHeight,lastAspect,lastLabel;
    j.fitScreens=cam=>{
      const W=innerWidth,H=innerHeight,label=sign.textContent;
      if(W===lastWidth&&H===lastHeight&&cam.aspect===lastAspect&&label===lastLabel)return;
      lastWidth=W;lastHeight=H;lastAspect=cam.aspect;lastLabel=label;
      const pad=j.pads[0],back=new T.Vector3(0,pad.y,pad.z-.59).applyMatrix4(cam.matrixWorldInverse);
      const units=-2*back.z/(H*cam.projectionMatrix.elements[5]); // World units per CSS pixel.
      const lift=.14,top=sign.getBoundingClientRect().bottom+10;
      const room=Math.max(1,H/2-(back.y+lift)/units-top);
      const split=screens.length>1,gap=split?Math.min(10,W*.022):0;
      const span=Math.min(W*.94,room*2.55),width=(span-gap)/screens.length;
      const height=Math.min(room,span/(split?2.2:1.79));
      screens.forEach((fit,i)=>fit(cam,units,width,height,split?(i-.5)*(width+gap):0,lift));
    };
    function deck(g,w,d,pal,main){
      const k=kit(),depth=main?.34:.28;
      k.box(navy,0,-depth*.67,0,w-.11,depth,d-.12,.097);
      k.box(pal.base,0,-.154,0,w-.042,.192,d-.048,.068);
      k.box(brass,0,-.099,0,w,.054,d,.024);
      k.box(gold,0,-.056,0,w,.06,d,.029);
      k.box(pearl,0,-.027,0,w-.045,.054,d-.043,.024);
      k.box(pal.trim,0,-depth+.012,0,w-.218,.036,d-.193,.017);
      // Enamel front, gold studs, cut-glass keel and star insignia.
      for(const s of [-1,1]){
        for(let i=0;i<(main?6:3);i++){
          const x=s*(.248+i*(main?.274:.183));
          k.add(new T.SphereGeometry(.027,7,4),ivory,x,-.185,d/2-.024);
        }
        const x=s*(w*.5-.123);
        k.box(honey,x,-.169,d/2-.038,.074,.224,.077,.025);
        k.add(new T.OctahedronGeometry(.068),pal.trim,x,-.177,d/2+.006);
        for(let i=0;i<3;i++){
          k.add(new T.OctahedronGeometry(.116-i*.022).scale(1,1.76,1),
            i===1?gold:pal.trim,x-s*(.145+i*.129),-depth+.014,d/2-.202);
        }
      }
      k.add(new T.CylinderGeometry(.137,.137,.072,20).rotateX(pi/2),brass,0,-.156,d/2-.019);
      k.add(new T.CylinderGeometry(.121,.121,.081,20).rotateX(pi/2),pal.base,0,-.156,d/2-.01);
      starMedal(k,0,-.156,d/2+.039,.097);
      k.finish(g,false);
      const top=canvasTex(main?1024:512,main?548:364,(c,W,H)=>{
        c.save();c.beginPath();c.roundRect(0,0,W,H,31);c.clip();
        const grad=c.createRadialGradient(W/2,H*.44,2,W/2,H*.45,W*.55);
        grad.addColorStop(0,pal.mid);grad.addColorStop(1,pal.deep);
        c.fillStyle=grad;c.fillRect(0,0,W,H);
        // Quilted inlay, corner gems and a double border.
        c.strokeStyle="#fff7e21e";c.lineWidth=3;
        for(let x=-H;x<W+H;x+=77){
          c.beginPath();c.moveTo(x,0);c.lineTo(x+H,H);c.moveTo(x,0);c.lineTo(x-H,H);c.stroke();
        }
        for(const v of [8,20]){
          c.beginPath();c.roundRect(v,v,W-2*v,H-2*v,29-v/2);
          c.lineWidth=v===8?7:3;c.strokeStyle=v===8?pal.lit:"#ffe1a0";c.stroke();
        }
        for(const x of [34,W-34])for(const y of [34,H-34]){
          c.save();c.translate(x,y);c.rotate(pi/4);c.fillStyle="#ffe094";c.fillRect(-11,-11,22,22);c.restore();
        }
        c.translate(W/2,H*(main?.55:.59));
        const radius=main?150:115;
        c.fillStyle="#0a15464a";c.beginPath();c.arc(0,0,radius,0,2*pi);c.fill();
        for(const inset of [0,13]){
          c.lineWidth=inset===0?9:4;c.strokeStyle=inset===0?pal.lit:"#fff3ba";
          c.beginPath();c.arc(0,0,radius-inset,0,pi*2);c.stroke();
        }
        if(!main){
          c.fillStyle="#ffde76";c.beginPath();
          for(const p of starShape(91))c.lineTo(p.x,-p.y);
          c.closePath();c.fill();
        }
        c.restore();
      });
      panel(g,top,w-.109,d-.109,0,.004,0,-pi/2);
    }
    deck(root,3.65,2,start,true);
    const focus=j.pads.map((pad,i)=>{
      const pal=palettes[i],g=new T.Group();
      g.position.set(pad.x-j.origin[0],pad.y-j.origin[1],pad.z-j.origin[2]);root.add(g);
      deck(g,1.6,1.18,pal,false);board(g,pad,pal);
      // The arrow travels only over the take-off pad, leaving the real
      // landing star and the level preview clear of the trail.
      const art=canvasTex(256,256,c=>{
        c.lineCap=c.lineJoin="round";
        for(const v of [0,76]){
          c.shadowColor=pal.lit;c.shadowBlur=24;c.strokeStyle=pal.lit;c.lineWidth=38;
          c.beginPath();c.moveTo(46,103+v);c.lineTo(128,43+v);c.lineTo(210,103+v);c.stroke();
          c.strokeStyle="#fffde8";c.lineWidth=23;c.stroke();
        }
      });
      const arrow=panel(root,art,.505,.554,0,.014,0,-pi/2);
      arrow.rotation.order="YXZ";
      arrow.rotation.y=-Math.atan2(g.position.x,-g.position.z);
      arrow.renderOrder=2;
      const glow=halo(g,0,.041,.086,.52,.46);
      const burst=kit();
      for(let k=0;k<12;k++){
        const a=k*pi/6;
        burst.add(new T.OctahedronGeometry(.041).scale(1,1.75,1),k%2?gold:pearl,
          Math.sin(a)*.548,.05+.089*(k%4),Math.cos(a)*.363);
      }
      const sparks=burst.finish(new T.Group(),false);
      sparks.children[0].material.transparent=true;
      sparks.children[0].material.depthWrite=false;
      sparks.visible=false;g.add(sparks);
      return {pad,arrow,glow,sparks,dx:g.position.x};
    });
    root.traverse(m=>{m.userData.noCollider=true;if(m.isMesh)m.raycast=()=>{}});
    let touchdown;
    function update(t,dt){
      const wave=r.reduced?0:Math.sin(t*4.2);
      if(j.landed&&touchdown==null)touchdown=t;
      for(const {pad,arrow,glow,sparks,dx} of focus){
        const hit=pad===j.landed;
        const s=hit?Math.min(1,(t-touchdown)/.64):0;
        arrow.visible=!j.landed;
        arrow.position.set(dx*(.692+wave*.04),.015,-.555-wave*.065);
        arrow.material.opacity=.86+wave*.14;
        glow.material.opacity=hit?.86-s*.52:.29+.098*wave;
        glow.scale.setScalar(hit?1+s*.36:1+wave*.032);
        sparks.visible=hit&&!r.reduced&&s<1;
        if(sparks.visible){
          sparks.position.y=s*.56;
          sparks.rotation.y=s*.86;
          sparks.scale.setScalar(.65+.57*s);
          sparks.children[0].material.opacity=1-s*s;
        }
      }
    }
    update(0,0);
    return update;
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
    return m;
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

  // A jumping runner over a bent bed, legible without a direction of travel.
  // Bake the emblem into the same mesh as the stitching and spring clips.
  function jumpMark(k,x,y,z,size){
    const figure=new T.Shape();
    figure.moveTo(-.21,.16);
    figure.lineTo(-.52,.41);
    figure.bezierCurveTo(-.64,.50,-.79,.33,-.65,.20);
    figure.lineTo(-.28,-.11);
    figure.lineTo(-.54,-.40);
    figure.bezierCurveTo(-.66,-.56,-.46,-.68,-.34,-.56);
    figure.lineTo(0,-.27);
    figure.lineTo(.34,-.56);
    figure.bezierCurveTo(.46,-.68,.66,-.56,.54,-.40);
    figure.lineTo(.28,-.11);
    figure.lineTo(.65,.20);
    figure.bezierCurveTo(.79,.33,.64,.50,.52,.41);
    figure.lineTo(.21,.16);
    figure.closePath();
    k.add(new T.ShapeGeometry(figure,6).scale(size,size,1).rotateX(-pi/2),0xffffff,x,y,z);
    k.add(new T.CircleGeometry(size*.27,22).rotateX(-pi/2),0xffffff,x,y,z-size*.51);
    const arc=new T.Shape();
    arc.moveTo(-.74,-.57);
    arc.quadraticCurveTo(0,-.88,.74,-.57);
    arc.quadraticCurveTo(0,-1.18,-.74,-.57);
    k.add(new T.ShapeGeometry(arc,12).scale(size,size,1).rotateX(-pi/2),gold,x,y,z);
  }

  function pad(radius,finish=false) {
    const frame=kit(),trim=kit(),tube=radius*.113,rim=radius-tube;
    const fabric=radius*.685;
    for(let i=0;i<8;i++){
      const a=i*pi/4, x=rim*Math.cos(a), z=rim*Math.sin(a);
      frame.cylinder(0x20539b,x,.082,z,tube*.49,.147);
      frame.cylinder(0xfa6846,x,.022,z,tube*.75,.044);
      const seam=new T.TorusGeometry(rim,tube*1.055,10,4,.126);
      trim.add(seam.scale(1,1,.053/tube).rotateZ(a-.063).rotateX(-pi/2),i%2?ivory:gold,0,.157,0);
    }
    // Recessed navy webbing, radial steel springs and a padded mint rim.
    frame.add(new T.TorusGeometry(rim,tube,10,48).scale(1,1,.053/tube).rotateX(pi/2),0x19e4cd,0,.157,0);
    frame.cylinder(0x122340,0,.144,0,rim,.014,40);
    trim.cylinder(0x172540,0,.184,0,fabric,.022,48);
    for(let i=0;i<24;i++){
      const a=i*pi/12;
      for(const side of [-1,1]){
        const coil=new T.PlaneGeometry(.038*radius,.096*radius)
          .rotateZ(side*.50).rotateX(-pi/2).translate(0,.173,radius*(.73+.027*side));
        trim.add(coil.rotateY(a),side===1?0xa1c3d7:0xf6ffff,0,0,0);
      }
    }
    const line=finish ? .4 : .615;
    trim.add(new T.RingGeometry(line*radius,(line+(finish ? .0375 : .019))*radius,48).rotateX(-pi/2),
      finish?gold:mint,0,.198,0);
    jumpMark(trim,0,.201,0,radius*(finish ? .39 : .60));
    const group=frame.finish(new T.Group());
    return trim.finish(group,false);
  }

  // Only the finish mat has a gold scoring ring.
  function finishPad() {
    const group=new T.Group(),frame=pad(.48,true);
    frame.scale.y=.086/.201;
    group.add(frame);
    return group;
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
      if(!o.isMesh||o.userData.displayOnly||o.userData.runClockRotor||Array.isArray(o.material))return;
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
  // A single canvas after scoring, independent of the room clock and camera.
  function celebration(wrap,finale,team,score,options={}){
    const layer=document.createElement("div"),canvas=options.poster||document.createElement("canvas");
    const c=canvas.getContext("2d");
    if(!c)return;
    layer.id=finale?"runFinale":"runCelebration";
    canvas.setAttribute("aria-hidden","true");
    const title=team?"全隊破關！":"恭喜破關！";
    const tally=score==null?"謝謝你陪小白走到這裡":"累計 "+score.toLocaleString("zh-TW")+" 分";
    const duration=finale?60000:1320;
    // This cue is optional. Neither network latency nor an unavailable audio
    // device should hold the result screen open or delay the start of a run.
    const start=performance.now();
    let track,abort,frame,timer,closed=false,buffer;
    async function soundtrack(){
      if(!options.ctx)return;
      const ctx=options.ctx;
      abort=new AbortController();
      try{
        const response=await fetch("assets/star-express.mp3",{signal:abort.signal});
        if(!response.ok||closed)return;
        buffer=await ctx.decodeAudioData(await response.arrayBuffer());
        resumeTrack();
      }catch(_){/* Offline and muted games keep the usual map ambience. */}
    }
    function resumeTrack(){
      const ctx=options.ctx,offset=(performance.now()-start)/1000;
      if(closed||document.hidden||track||!buffer||offset>=buffer.duration||ctx.state!=="running")return;
      const src=ctx.createBufferSource(),gain=ctx.createGain();
      src.buffer=buffer;gain.gain.value=options.volume;
      src.connect(gain);gain.connect(options.output||ctx.destination);
      src.start(0,offset);
      track=src;
      options.onMusic?.(true);
    }
    function stopTrack(){
      if(!track)return;
      track.stop();track.disconnect();track=null;
      options.onMusic?.(false);
    }
    function visibility(){if(document.hidden)stopTrack();else resumeTrack()}
    function close(){
      if(closed)return;
      closed=true;
      abort?.abort();stopTrack();buffer=null;
      document.removeEventListener("visibilitychange",visibility);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown",skipKey);
      layer.remove();
      canvas.width=canvas.height=0;
      options.done?.();
    }
    function skipKey(e){if(e.key==="Escape")close()}
    function show(){
      layer.append(canvas);
      wrap.prepend(layer);
      // Always reveal the settled result, even if a browser suspends drawing.
      timer=setTimeout(close,duration);
      if(!finale)return;
      const skip=document.createElement("button");
      skip.id="runFinaleSkip";
      skip.type="button";
      skip.innerHTML="<span>點一下跳過　»</span>";
      skip.setAttribute("aria-label",title+tally+"，跳過動畫");
      skip.onclick=close;
      layer.append(skip);
      document.addEventListener("keydown",skipKey);
      document.addEventListener("visibilitychange",visibility);
      soundtrack();
    }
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
    function round(x,y,width,height,radius,color){
      c.fillStyle=color;c.beginPath();c.roundRect(x,y,width,height,radius);c.fill();
    }
    function line(x,y,X,Y,color,width=1){
      c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
    }
    function smooth(t){
      const f=clamp(t);return f*f*(3-2*f);
    }
    function letteringLine(text,y,size,color,outline="#0a143bbb"){
      c.font="900 "+size+'px system-ui,"Microsoft JhengHei",sans-serif';
      c.textAlign="center";c.textBaseline="middle";c.lineJoin="round";
      c.lineWidth=Math.max(4,size*.155);c.strokeStyle=outline;c.strokeText(text,0,y,350);
      c.fillStyle=color;c.fillText(text,0,y,350);
    }
    function caption(t,from,to,text){
      if(t<=from||t>=to)return;
      const f=smooth((t-from)/.5)*smooth((to-t)/.5);
      c.save();c.globalAlpha=f;
      letteringLine(text,195+7*(1-f),19,"#fff6d9");
      c.restore();
    }
    // One little guide, with a rippling hem, independently moving arms and a star pin.
    function spirit(x,y,size,t,happy=true,hue=0){
      const wave=Math.sin(t*3.5),ink="#20214e";
      c.save();c.translate(x,y);c.scale(size,size);c.rotate(.085*wave);
      halo(0,0,87,hue===1?"#ff80b866":"#62fbff59");
      for(const side of [-1,1]){
        c.save();c.translate(side*33,10);c.rotate(side*(happy?.85+.52*wave:.23));
        ellipse(0,0,9,16,"#ceeeff");c.restore();
      }
      c.beginPath();c.moveTo(-35,30);
      c.bezierCurveTo(-33,4,-40,-42,0,-42);c.bezierCurveTo(39,-42,32,4,35,30);
      for(let i=0;i<4;i++){
        const x=35-i*17.5;
        c.quadraticCurveTo(x-7,52+6*Math.sin(i+t*5),x-17.5,30);
      }
      c.fillStyle=wash(-42,84,"#fffef9","#efffff",hue===1?"#ffb1d9":hue===2?"#a0f1cd":"#82e7ff","#9683eb");
      c.fill();c.strokeStyle="#effcffaa";c.lineWidth=1.5;c.stroke();
      for(const side of [-1,1]){
        const X=side*13,Y=happy?-4:1;
        if(happy){
          c.beginPath();c.arc(X,Y,5,pi,2*pi);c.lineWidth=4.6;c.strokeStyle=ink;c.lineCap="round";c.stroke();
        }else{
          ellipse(X,Y,4.8,7,ink);ellipse(X-1,Y-3,1.6,1.8,"white");
          if(side>0)ellipse(X+1,Y+10+(t*16)%24,2.8,4,"#52aef3");
        }
        ellipse(side*20,7,5,3,"#ff97a9");
      }
      ellipse(0,7,3.9,happy?4.9:2.6,ink);
      shine(19,-36,12,"#ffad22");shine(19,-36,7,"#fff7a8");
      c.restore();
    }
    // Draw from the feet so the runner can land, balance on the train and salute.
    function hero(x,y,size,t,lift=0,look=0,leap=0){
      const wave=5*Math.sin(5*t),ink="#1a2144",bob=1.9*Math.sin(t*3);
      c.save();c.translate(x,y);c.scale(size,size);c.translate(0,-129);
      for(const side of [-1,1]){
        c.save();c.translate(side*13,91);c.rotate(-side*(.14+leap*.85));
        pearl(0,15,11,22);round(-11,16,23,21,8,"#26467a");
        round(-11,31,24,6,3,"#ffb21b");c.restore();
      }
      c.translate(0,bob);c.rotate(.06*look);
      c.beginPath();c.moveTo(9,48);c.bezierCurveTo(-56,24,-70,71+wave,-108,43+wave);
      c.lineTo(-91,67+wave);c.lineTo(-107,77+wave);c.bezierCurveTo(-61,84+wave,-42,51,6,62);
      c.fillStyle=wash(42,38,"#ff7061","#ef2038","#98174e");c.fill();
      for(const s of [-1,1]){
        c.save();c.translate(s*19,60);c.rotate(-s*(.45+2.16*lift+.14*Math.sin(5*t+s)));
        round(-10,-2,20,46,10,wash(-2,44,"#ffad29","#fff7df","#b0caf9"));
        pearl(0,40,10,11);c.restore();
      }
      round(-26,44,52,59,21,wash(44,58,"#ffa312","#ffdb40","#eb770e"));
      ellipse(0,78,15,15,"#a53432");ellipse(0,78,13,13,"#fff0a0");
      shine(0,78,13,"#c84d2d");
      ellipse(0,49,28,10,wash(39,21,"#811639","#ff5357","#d4163c"));
      c.save();c.translate(0,10);c.rotate(-.085+.05*Math.sin(t*4)+.13*look);
      pearl(0,0,40,39);
      round(-40,-21,80,12,5,wash(-21,12,"#ffec6d","#ffa91a"));
      c.translate(8*look,0);
      ellipse(0,-19,13,13,"#ed870d");ellipse(0,-19,11,11,"#ffdc36");shine(0,-19,11,"#fffdeb");
      for(const side of [-1,1]){
        const x=side*14,y=6-3*lift,blink=t%3.13<.12;
        ellipse(x,y,4.8,blink?1:7,ink);
        if(!blink)ellipse(x-1,y-3,1.45,1.7,"white");
        ellipse(x*1.5,y+10,5.4,2.7,"#ffafad");
      }
      c.beginPath();c.arc(0,13,4,0,pi);c.lineWidth=2.4;c.strokeStyle=ink;c.stroke();
      c.restore();c.restore();
    }
    function guidingStar(x,y,size,t){
      c.save();c.translate(x,y);c.scale(size,size);halo(0,0,118+10*Math.sin(3*t),"#ffcb42cf");
      star(0,t+1);
      for(let i=0;i<9;i++){
        const a=t*.56+i*2.4;
        shine(Math.cos(a)*74,Math.sin(a)*63,4+3*Math.sin(i+t*4),"#fff9ab");
      }
      c.restore();
    }
    function passengers(x,y,size,t){
      c.save();c.translate(x,y);c.scale(size,size);
      spirit(-92,-139+7*Math.sin(3*t),.83,t);
      hero(0,0,1,t,.32+.23*Math.sin(t*2.5),Math.sin(t*1.3));
      guidingStar(62,-147+6*Math.cos(t*2.8),.42,t);
      c.restore();
    }
    function night(t,w,h,light=0){
      c.fillStyle=wash(-h,h*1.68,"#070d32","#1c2867","#674584","#ef8581");
      c.fillRect(-w,-h,2*w,2*h);
      for(let i=0;i<104;i++){
        const x=w*(2*(i*59%107)/107-1),y=-h+(h+105)*(i*31%107)/107;
        if(i%8)ellipse(x,y,.85,.85,"#dedffbb0");else shine(x,y,3+2*Math.sin(t*2+i*7),"#fff3c0");
      }
      const x=light?0:-w*.51+8*Math.sin(t*.22),y=light?-99:-h*.58+24*smooth(t/10);
      const r=light?100:42;
      halo(x,y,r*2.4,light?"#6ddfffa3":"#ffb66599");
      ellipse(x,y,r,r,wash(y-r,2*r,"#fffbdd","#ffcf83"));
      for(let i=0;i<15;i++){
        const x=(t*(4+i%3)+i*113)%(2*w+200)-w-100,y=-h+(h+20)*(i*11%15)/15;
        ellipse(x,y,50+(i*7)%31,1.5+i%4,"#eecfec38");
        ellipse(x+23,y-4,33,3,"#eecfec20");
      }
    }
    function keep(x,y,scale){
      c.save();c.translate(x,y);c.scale(scale,scale);
      line(0,-39,0,-7,"#311944",2);shine(0,-39,6,"#ffd57d");
      for(let i=0;i<4;i++){
        const Y=i*44,b=22+i*9;
        round(-b,Y,2*b,66,1,"#311a40");
        for(let j=-i-1;j<=i+1;j++){
          const p=j*9;
          round(p-3,Y+11,6,24,1,wash(Y+10,26,"#ffe583","#dd5034"));
          line(p-3,Y+21,p+3,Y+21,"#762536");
        }
        path("#161933",-b-19,Y-6,-b,Y-4,0,Y-21,b,Y-4,b+19,Y-6,b+10,Y+6,-b-10,Y+6);
        line(-b-11,Y+5,b+11,Y+5,"#fead59",2);
        for(const side of [-1,1]){
          const X=side*(b+7);
          line(X,Y+6,X,Y+16,"#391f3f",2);
          halo(X,Y+20,16,"#ff934c8e");ellipse(X,Y+20,4,6.4,"#ff9347");
        }
      }
      c.restore();
    }
    function castle(t,w,h){
      night(t,w,h);
      // Tilt down from the title to the last tiled roof of the castle.
      const pan=ease(t/6),floor=105+210*(1-pan);
      for(let i=-Math.ceil(w/95);i<=Math.ceil(w/95);i++){
        const x=i*95,y=floor*.35+Math.sin(i*3.7)*39;
        path("#3b3165",x-104,floor+6,x-48,y,x,y-92,x+104,floor+6);
      }
      keep(124,floor-202,.94);keep(-140,floor-129,.76);
      c.fillStyle=wash(floor-140,140,"#57245900","#391444bb");c.fillRect(-w,floor-140,2*w,140);
      c.fillStyle=wash(floor,h,"#292353","#080f31","#0a1031");c.fillRect(-w,floor,2*w,h);
      for(let j=-Math.ceil(w/32);j<=Math.ceil(w/32);j++){
        const X=32*j;
        path("#151634",X,floor,X+9,floor,1.6*X+13,floor+50,1.6*X,floor+50);
        line(X,floor,1.6*X,floor+50,"#716091",2);
      }
      line(-w,floor,w,floor,"#ffd87b",3);line(-w,floor+52,w,floor+52,"#dd7d48",4);
      line(-w,floor+57,w,floor+57,"#70354e",6);
      for(let i=0;i<33;i++){
        const y=floor-((t*(22+i%8)+i*79)%(h+floor)),x=w*Math.sin(i*12)+6*Math.sin(y*.03);
        ellipse(x,y,1.1,2.3,i%2?"#ffbc57":"#ff928a");
      }
      const titleIn=smooth(t/.65)*smooth((4.8-t)/.84);
      if(titleIn>0){
        c.save();c.globalAlpha=titleIn;c.translate(0,11*(1-titleIn));
        letteringLine("小 白 大 冒 險   ·   終 章",-112,16,"#fff2ba");
        letteringLine("星光列車",-62,51,wash(-86,49,"#fffef9","#ffe38a","#ffa82f"));
        for(const s of [-1,1]){
          shine(129*s,-63,10,"#ffe898");line(15*s,-21,94*s,-21,"#fed79c",1);
        }
        shine(0,-21,8,"#ffecaa");c.restore();
      }
      const meet=smooth((t-7)/2.8),leap=clamp((t-14.87)/1.15),up=4*leap*(1-leap);
      const X=-6-63*meet+leap*(w+175),Y=floor-142*up;
      ellipse(X,floor+2,40*(1-up),8*(1-up),"#080e29a9");
      hero(X,Y,1,t,.08+.8*smooth((t-4.4)/1.2)-.76*meet+.43*smooth((t-10)/2)+up*.35,.58,up);
      if(t>7){
        const x=81+(1-meet)*(w+28)+leap*(w+40);
        spirit(x,12+12*Math.sin(t*2)-155*up,1.08,t,t>=11.4);
      }
      if(t>3.1){
        const u=ease((t-3.1)/3.2),hand=smooth((t-6.9)/2.95);
        const x=(w+52)*(1-u)+8*hand+leap*(w+126),y=-110-(h+12)*(1-u)+94*hand+6*Math.sin(3*t)-169*up;
        if(u<1){
          for(let i=1;i<24;i++)shine(x+i*5,y-i*8,9-i*.36,"#ffdaa6ad");
        }
        guidingStar(x,y,.53+.18*u-.32*hand,t);
      }
      caption(t,4.45,8.1,"最後一顆星，停在小白頭頂。");
      caption(t,8.25,11.54,"「等一下！那是我家的燈……」");
      caption(t,11.7,15.67,"「上車吧，我陪你送回去！」");
    }
    function cloudBank(t,w,h,base){
      for(let j=0;j<3;j++){
        const y=base+j*40;
        const color=wash(y-43,112,...[["#edbeba","#925699"],["#9f89cb","#594882"],["#48447c","#171c49"]][j]);
        c.fillStyle=color;c.fillRect(-w,y,2*w,h+Math.abs(y));
        for(let i=-Math.ceil(w/54)-1;i<=Math.ceil(w/54)+1;i++){
          const x=i*54+24*Math.sin(t*.34+j);
          ellipse(x,y,59,29+14*Math.cos(i*2.3+j),color);
        }
      }
    }
    function homeward(t,w,h){
      night(t,w,h,1);
      const launch=smooth((t-2)/4),rise=smooth((t-8.4)/4.3);
      const floor=96+50*rise;
      cloudBank(t,w,h,floor+4);
      // The twenty points of light trace the windows, eaves and roof of a house.
      const house=[[-86,5],[-86,-39],[-86,-86],[-118,-86],[-78,-124],[-40,-159],[0,-194],
        [40,-159],[78,-124],[118,-86],[86,-86],[86,-39],[86,5],[64,5],[42,5],[20,5],
        [20,-42],[-20,-42],[-20,5],[-51,5],[-86,5]];
      const count=clamp((t-3.65)/4.98)*(house.length-1),fade=smooth((t-7)/1.45);
      c.save();c.globalAlpha=.82*fade;
      path("#384878",-86,-86,0,-170,86,-86,86,5,-86,5);
      path("#f75055",-118,-86,0,-194,118,-86,83,-86,0,-161,-83,-86);
      round(-20,-42,40,47,3,"#ffbe49");
      for(const s of [-1,1]){
        const X=s*54;
        round(X-19,-69,38,44,6,"#252259");round(X-15,-65,30,36,4,"#ffce73");
        line(X,-65,X,-29,"#975445",3);line(X-15,-47,X+15,-47,"#975445",3);
      }
      c.restore();
      for(let i=0;i<=count;i++){
        const [x,y]=house[i];
        if(i<house.length-1){
          const [X,Y]=house[i+1],f=clamp(count-i);
          line(x,y,x+(X-x)*f,y+(Y-y)*f,"#fff5ce",2.5);
        }
        if(count>0){halo(x,y,16,"#ffb921d6");shine(x,y,6+1.5*Math.cos(i+t*4),"#fffce8")}
      }
      const x=28-114*Math.sin(launch*pi)-28*launch,y=-23-204*launch+4*Math.sin(t*3);
      if(t>1.9&&t<6.2)for(let j=1;j<=16;j++){
        const a=smooth((t-2-j*.038)/4);
        shine(28-114*Math.sin(a*pi)-28*a,-23-204*a,6-j*.3,"#fff9c7");
      }
      guidingStar(x,y,.37+.15*launch,t);
      if(t>8.4){
        const welcome=smooth((t-8.4)/2.2);
        for(const s of [-1,1]){
          spirit(s*(39+60*welcome),-44-27*welcome+9*Math.sin(2*t+s),welcome*1.17,t+s,true,s===1?1:2);
        }
      }
      const wave=smooth((t-9.2)/2);
      hero(-68-37*rise,floor,1-.29*rise,t,.19+.44*launch+.22*wave*Math.sin(5*t),.65);
      spirit(68*(1-rise)+21*Math.sin(rise*pi*2),21-94*rise+8*Math.sin(3*t),.92+.3*rise,t);
      if(t>10)for(let i=0;i<9;i++){
        const f=(t*.47+i/9)%1;
        c.save();c.globalAlpha=Math.sin(f*pi);
        shine(165*Math.sin(i*3.8),-224*f,4+6*f,"#fff4a1");c.restore();
      }
      caption(t,0,3.64,"「奇怪，我家怎麼不見了？」");
      caption(t,4.18,8.72,"星星一亮，屋頂就出現了。");
      caption(t,9.02,12.51,"「是爸爸、媽媽！」");
      caption(t,12.62,16.94,"「小白，下次換我去找你！」");
    }

    // The camera catches up to the engine, tracks the open car, then lets it pass.
    function express(t,w,h){
      const smooth=u=>{u=clamp(u);return u*u*(3-2*u)};
      const blue="#101935",gold="#ffc35f",cream="#fff0ae";
      const rect=(x,y,a,b,color)=>{c.fillStyle=color;c.fillRect(x,y,a,b)};
      const near=smooth((t-1)/8),out=smooth((t-11)/3.8);
      const s=.32+.73*near-.37*out;
      const x=-w-102+(w+44)*ease(t/4.8)+94*smooth((t-5)/4.8)-57*out+
        (w+200)*clamp((t-13.6)/2.35)**2;
      const y=41+6*Math.cos(t*.78),rail=y+74*s;
      const market=smooth((t-6)/3)*(1-smooth((t-13)/2.7));
      c.save();
      rect(-w,-h,2*w,2*h,wash(-h,h+100,"#0b1033","#19326a","#397aa0","#e49591"));
      if(market){
        c.save();c.globalAlpha=market;
        rect(-w,-h,2*w,2*h,wash(-h,h+100,"#25144000","#8e236090","#ff613300"));c.restore();
      }
      for(let i=1;i<=78;i++){
        const X=(i*149%79)/79*2*w-w,Y=(i*29%83)/83*h-h;
        if(i%9)ellipse(X,Y,.82,.82,"#ffeec194");
        else shine(X,Y,3+2*Math.cos(t*3+i),cream);
      }
      const mx=-w*.46-2*t,my=-h*.61;
      halo(mx,my,110,"#f4d89788");
      ellipse(mx,my,34,34,wash(my-35,70,"#fffbda","#ffd987"));
      for(let i=0;i<2;i++){
        const Y=my+24-i*50;
        for(let j=0;j<4;j++)ellipse(mx+27*j-8*t-20+i*50,Y,36,1.8+3*j%5,"#acb6e273");
      }
      for(let i=0;i<2;i++){
        c.beginPath();c.moveTo(-w,116);
        for(let j=-w;j<w+16;j+=16){
          const a=j+t*(10+i*10);
          c.lineTo(j,-78+44*i+19*Math.cos(a*.025)+27*Math.sin(a*.01)+5*Math.sin(a*.16));
        }
        c.lineTo(w,116);c.fillStyle=i?"#254776":"#39608c";c.fill();
      }
      // Eight stepped lanterns on the skyline.
      c.save();c.translate((w+54)*(1-t/3.3),6);
      halo(0,-168,110,"#53fff753");
      rect(-1,-257,2,60,"#8fdacf");rect(-8,-223,16,35,"#1c4568");
      halo(0,-257,9+5*Math.sin(t*4),"#ff6d67");ellipse(0,-257,1.6,1.6,"#ffb286");
      for(let i=0;i<8;i++){
        const Y=-202+i*25,d=18+i*.74;
        path("#164266",-d,Y,d,Y,d-5,Y+25,5-d,Y+25);
        path("#258d96",-d,Y,0,Y+3,0,Y+25,5-d,Y+25);
        path("#81ffdf",-d,Y-2,0,Y+1,d,Y-2,d,Y+1,0,Y+3,-d,Y+1);
        for(let j=0;j<4;j++)rect(5-d,Y+6+4*j,2*d-10,1.2,j===2?"#ffe398":"#75dace8f");
      }
      rect(-24,-2,48,100,"#143960");shine(0,2,13,gold);
      c.restore();
      for(let i=Math.floor((t*39-w)/32);i*32<t*39+w;i++){
        const X=i*32-t*39,Y=6+22*Math.sin(i*11)+19*Math.sin(i*2.9);
        rect(X,Y,33,105,"#1b345c");rect(X+4,Y-6,14,6,"#1b345c");
        for(let j=0;j<7;j++)rect(X+5+11*(j%2),Y+5+6*j,8,2,j%3?"#f5c47f":"#63d2da");
      }
      rect(-w,74,2*w,h,wash(74,h-74,"#39779c","#0e2654","#080e2c"));
      for(let i=0;i<52;i++){
        const X=w*Math.sin(3*i)+7*Math.sin(i+t),Y=80+(i*47%53)*.017*(h-80);
        rect(X-10,Y,20+13*Math.sin(t*2+i),1.7,i%3?"#ffde9960":"#6ec2ec55");
      }
      // The market's awnings and the suspended lamps move on separate depth planes.
      if(market>0){
        c.save();c.globalAlpha=market;
        for(let i=Math.floor((t*82-w)/106);i*106<t*82+w;i++){
          const X=106*i-t*82,Y=-28+Math.sin(i*4)*16;
          rect(X+2,Y,102,108,wash(Y,95,"#743758","#f5784d","#291d4d"));
          rect(X+10,Y+18,86,42,"#ffd97d");rect(X+6,Y-27,94,27,"#411d47");
          rect(X+10,Y-23,86,19,"#ab384b");
          for(let j=0;j<4;j++)shine(X+23+j*20,Y-14,5,cream);
          for(let j=0;j<8;j++)round(X+j*13.25,Y,13.5,18,3,j%2?cream:i%2?"#129795":"#dc4452");
          for(let j=0;j<3;j++)rect(X+14+j*38,Y+17,4,55,"#83374e");
        }
        const Y=-h*.58;
        for(let i=Math.floor((t*120-w-106)/106);i*106<t*120+w+106;i++){
          const X=106*i-t*120,B=Y+Math.sin(i*1.7)*39;
          c.strokeStyle=blue;c.lineWidth=2;c.beginPath();c.moveTo(X,B);
          c.quadraticCurveTo(X+54,B+23,X+106,Y+Math.sin((i+1)*1.7)*39);c.stroke();
          c.save();c.translate(X,B);c.rotate(.14*Math.sin(i*1.6+t*2.5));
          rect(-1,0,2,19,blue);rect(-2,54,4,17,gold);halo(0,35,66,"#ff834499");
          ellipse(0,35,21,23,gradient(c.createLinearGradient(-21,35,21,35),"#b32f47","#ffae43","#f34236"));
          for(const j of [0,1]){
            round(-11,11+j*43,22,6,2,"#5c243b");rect(-10,13+j*43,20,1.5,gold);
          }
          shine(0,35,11,cream);c.restore();
        }
        c.restore();
      }
      // A riveted viaduct. The sleepers and the wheel crank share the same travel.
      const distance=242*t,span=s*187;
      for(let i=Math.floor((distance*s-w-x)/span)-1;i*span<w+distance*s-x;i++){
        const X=i*span-distance*s+x;
        c.fillStyle=blue;c.beginPath();c.moveTo(X-10,h);c.lineTo(X-10,rail+11);
        c.lineTo(X+span+10,rail+11);c.lineTo(X+span+10,h);c.lineTo(X+span-9,h);
        c.lineTo(X+span-9,rail+110*s);c.bezierCurveTo(X+span-9,rail+7*s,X+9,rail+7*s,X+9,rail+110*s);
        c.lineTo(X+9,h);c.fill();rect(X-15,rail+23,30,4,"#44748b");
        for(let j=0;j<5;j++)rect(X+j*span/5,rail+5,span*.14,5,"#4f5674");
      }
      rect(-w,rail,2*w,5,"#7ac9c5");rect(-w,rail+10,2*w,11,blue);
      rect(-w,rail+11,2*w,2,"#e29c67");
      // Puffs leave the stack at the train's speed, cool and spread into the wake.
      c.save();c.translate(x,y);c.scale(s,s);
      for(let i=0;i<16;i++){
        const a=(t+i*.145)%2.32,r=8+18*a;
        c.globalAlpha=.78*(1-a/2.32);
        ellipse(224-235*a*ease(a/1.1),-58-92*(1-Math.exp(-a*2))-38*a+6*Math.sin(i*7+a*3),
          r*1.27,r,"#d4e8ff");
      }
      c.globalAlpha=1;
      const beam=gradient(c.createLinearGradient(272,0,482,0),"#ffe19598","#ffe19500");
      path(beam,268,-12,482,-75,482,50,268,3);
      rect(-142,22,418,22,blue);
      for(const X of [-105,28,111,165,215,252]){
        const r=X===252?15:22;
        c.save();c.translate(X,74-r);c.rotate(distance/r);
        for(const [R,col] of [[r,blue],[r-3,gold],[r-5,"#912d41"],[5,cream]])ellipse(0,0,R,R,col);
        for(let i=0;i<8;i++){c.rotate(pi/4);rect(-1.4,4,2.8,r-9,"#e37653")}
        c.restore();
      }
      const dx=12*Math.cos(distance/22),dy=12*Math.sin(distance/22);
      round(106+dx,49+dy,114,6,3,"#ffeba2");
      for(const X of [111,165,215])ellipse(X+dx,52+dy,3,3,"#74323f");
      c.translate(0,Math.sin(t*12)*1.15);
      // Brass-trimmed engine and glass cab.
      round(84,-46,66,74,5,"#113953");round(78,-51,78,9,4,"#d64043");
      rect(80,-45,74,3,gold);
      for(let i=0;i<2;i++)round(90+i*28,-36,23,33,5,wash(-36,33,cream,"#f88b37"));
      round(163,-39,25,31,12,gold);round(208,-59,31,47,6,"#142449");
      round(202,-64,43,10,4,"#ec5941");rect(207,-54,33,5,gold);
      round(142,-24,121,54,14,wash(-24,54,"#54d7c6","#117e84","#0a334c"));
      for(const X of [151,194,239])rect(X,-24,6,54,gold);
      round(250,-27,17,61,8,"#173453");ellipse(265,-5,9,10,cream);halo(268,-6,43,"#ffdd79");
      rect(81,26,195,9,"#e54932");rect(81,26,195,2,gold);
      path("#cd4644",269,35,296,64,269,64);
      round(-141,-5,205,38,6,wash(-5,38,"#009896","#103b59"));
      for(const Y of [-5,27])rect(-142,Y,207,5,gold);
      for(const X of [-120,-84,-48,-12,24,113,174,220])shine(X,12,X===113?13:7,cream);
      halo(-18,-58,126,"#65ffed42");
      passengers(0,0,.79,t);
      c.restore();
      rect(-w,rail+24,2*w,h,wash(rail+24,115,"#08113200","#081132aa"));
      c.restore();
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
    function award(t,w,h){
      sky(w,h,t);
      const jump=48*Math.sin(pi*clamp((t-.18)/.95))+Math.max(0,Math.sin((t-3.5)*2.1))*13*smooth(t-3.5);
      const y=-81-jump-228*(1-ease(t/.75))+4*Math.sin(t*3);
      for(let i=0;i<17;i++){
        const x=(i%2?1:-1)*w*(.34+.47*(i*7%13)/13);
        firework(x,-h*(.09+.66*(i*5%11)/11),(t-.35-i*.52)/1.37,72+(i%4)*10,colors[i%5]);
      }
      podium(jump);
      const arrival=ease((t-2.1)/1.4);
      for(const side of [-1,1])spirit(side*(124+(w+30)*(1-arrival)),23+12*Math.sin(t*3+side),.71,t+side,true,side===1?1:0);
      hero(0,130-jump,1,t,.89+.11*Math.sin(6*t),.3*Math.sin(2*t),jump/48);
      guidingStar(0,y,.93,t);
      confetti((t+.29)%3.4,w,h);
      lettering(t);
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
      // Camera cuts on musical cues. Every pose is reconstructed from elapsed
      // time, including after a suspended tab or a slow device drops frames.
      c.save();
      if(t<16)castle(t,w,h);
      else if(t<32){
        express(t-16,w,h);
        caption(t,16.36,18.64,"星光列車，出發！");
        caption(t,18.83,22.62,"「那棟好高好高的，是你家嗎？」");
        caption(t,23.3,26.86,"「還要再過一個夜市喔！」");
        caption(t,27.14,30.85,"「看！前面就是我家！」");
      }else if(t<49)homeward(t-32,w,h);
      else award(t-49,w,h);
      for(const cut of [16,32,49]){
        const f=1-smooth(Math.abs(t-cut)/.46);
        if(f>0){
          c.globalAlpha=f;c.fillStyle=cut===49?"#fff4ce":"#101637";c.fillRect(-w,-h,2*w,2*h);
        }
      }
      c.restore();
      c.fillStyle="#99adff33";c.fillRect(-w,h-4,2*w,4);
      c.fillStyle="#ffda69";c.fillRect(-w,h-4,2*w*t/60,4);
      if(t>59.57)layer.style.opacity=String(clamp((60-t)/.43));
    }

    if(options.poster){
      const s=Math.min(canvas.width/390,canvas.height/612);
      c.setTransform(s,0,0,s,canvas.width/2,canvas.height/2);
      express(10.35,canvas.width/(2*s),canvas.height/(2*s));
      return;
    }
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
          try{draw(Math.max(0,now-start)/1000,w/(2*s),h/(2*s))}
          catch(error){console.warn("Celebration",error);return close()}
        }
      }
      frame=requestAnimationFrame(step);
    }
    show();step(start);
    return close;
  }
  // Roaming guardian models
  // Stage guardians 1–9. Every piece is baked into the body or a swinging arm.
  function guardianFirst(n,body,left,right){
    const B=body,ink=0x191935,cream=0xfff2ce,white=0xffffff,gold=0xffbf27,red=0xf33445;
    function ball(k,c,x,y,z,w,h=w,d=w,angle=0,segments=12){
      k.add(new T.SphereGeometry(1,segments,Math.ceil(segments*.6)).scale(w,h,d).rotateZ(angle),c,x,y,z);
    }
    function bar(k,c,x,y,z,w,h,d,angle=0){
      k.add(new T.BoxGeometry(w,h,d).rotateZ(angle),c,x,y,z);
    }
    function post(k,c,x,y,z,top,bottom,h,segments=12){
      k.add(new T.CylinderGeometry(top,bottom,h,segments),c,x,y,z);
    }
    function disk(k,c,x,y,z,r,thickness,segments=16){
      k.add(new T.CylinderGeometry(r,r,thickness,segments).rotateX(pi/2),c,x,y,z);
    }
    function bend(k,c,r,pts){
      const line=new T.CatmullRomCurve3(pts.map(a=>new T.Vector3(...a)));
      k.add(new T.TubeGeometry(line,pts.length*2,r,5,false),c,0,0,0);
    }
    function pair(draw){
      draw(-1,left);draw(1,right);
    }
    function eye(s,x,y,z,w=.052,h=.073,c=ink){
      ball(B,c,s*x,y,z,w,h,.024,-s*.08,10);
      ball(B,white,s*x-.013,y+.023,z+.021,w*.32,w*.32,.01,0,8);
    }
    function boots(base,toe,sole=ink){
      pair(s=>{
        const x=s*.16;
        B.cylinder(base,x,.245,0,.091,.22,8);
        B.box(sole,x,.037,.043,.235,.073,.316,.025);
        B.box(toe,x,.139,.043,.235,.164,.31,.059);
      });
    }
    function arms(upper,glove,cuff){
      pair((s,k)=>{
        ball(k,upper,s*.371,.563,.006,.102,.21,.109,s*.35);
        k.cylinder(cuff,s*.421,.478,.063,.119,.086);
        ball(k,glove,s*.43,.377,.111,.14,.132,.142);
        ball(k,glove,s*.337,.415,.194,.065,.068,.063,0,8);
      });
    }
    function gem(k,c,x,y,z,w,h){
      k.add(new T.OctahedronGeometry(1).scale(w,h,w*.6),c,x,y,z);
    }
    if(n===1){
      // A well-loved cushion bear with a sewn-on button eye and padded paws.
      const fur=0xe88235,belly=0xffda8c,thread=0x823831;
      ball(B,fur,0,.46,0,.315,.35,.268);
      ball(B,belly,0,.414,.14,.226,.24,.147);
      pair((s,k)=>{
        ball(B,fur,s*.197,.152,.081,.169,.152,.207);
        ball(B,belly,s*.197,.132,.239,.119,.112,.061);
        ball(B,thread,s*.197,.11,.301,.052,.04,.012);
        ball(k,fur,s*.39,.505,.072,.145,.242,.157,s*.32);
        ball(k,belly,s*.441,.397,.172,.134,.138,.14);
        for(let i=-1;i<=1;i++)ball(k,thread,s*.441+i*.052,.44,.297,.021,.025,.018,0,8);
        ball(B,fur,s*.307,1.242,-.018,.157,.166,.123);
        ball(B,belly,s*.307,1.242,.054,.109,.112,.073);
      });
      ball(B,red,0,.718,0,.358,.118,.32);
      bar(B,red,.192,.543,.26,.119,.297,.061,.42);
      bar(B,cream,.231,.458,.293,.122,.032,.011,.42);
      ball(B,0xffa34a,0,1.019,0,.429,.356,.344,0,20);
      eye(-1,.173,1.046,.319,.046,.07);
      disk(B,thread,.17,1.044,.318,.086,.039);
      disk(B,0x334867,.17,1.044,.34,.067,.015);
      for(const a of [-.76,.76])bar(B,cream,.17,1.044,.357,.087,.016,.012,a);
      ball(B,cream,0,.924,.31,.157,.116,.085);
      ball(B,thread,0,.962,.392,.058,.038,.023);
      bend(B,ink,.009,[[-.049,.898,.389],[0,.88,.39],[.049,.898,.389]]);
      bar(B,0xe45954,-.127,1.237,.25,.126,.098,.021,.3);
      for(const x of [-.16,-.119])bar(B,cream,x,1.278+(x+.127)*.3,.266,.01,.051,.008,.3);
    }else if(n===2){
      // A tiny beige office terminal in a shirt and tie, with a keyboard fist.
      const navy=0x264473,teal=0x42caf5,caseColor=0xe8e7cd;
      boots(navy,navy);arms(caseColor,navy,teal);
      B.box(0x78bce1,0,.504,0,.55,.512,.397,.08);
      bar(B,navy,0,.33,.203,.555,.087,.035);
      pair(s=>bar(B,white,s*.079,.626,.223,.16,.102,.048,s*.54));
      gem(B,red,0,.501,.262,.067,.156);
      B.box(navy,0,1.018,-.148,.69,.52,.45,.067);
      B.box(caseColor,0,1.02,.051,.891,.626,.442,.083);
      B.box(navy,0,1.071,.275,.806,.434,.058,.025);
      B.box(0x102640,0,1.071,.309,.752,.381,.03,.014);
      pair(s=>{
        bar(B,teal,s*.155,1.076,.332,.064,.121,.016);
        bar(B,teal,s*.155,1.159,.332,.167,.031,.017,s*.355);
        bar(B,0x207fa3,s*.271,.981,.332,.08,.019,.017);
      });
      bar(B,teal,0,.973,.332,.103,.024,.015);
      for(let i=0;i<4;i++)bar(B,navy,-.289+i*.059,.802,.275,.028,.049,.014);
      disk(B,0x1cc89e,.301,.801,.28,.037,.03);
      left.box(cream,-.439,.382,.245,.313,.179,.069,.024);
      for(let i=-1;i<=1;i++)for(const j of [-1,1])
        bar(left,i===1&&j===-1?red:navy,-.439+.087*i,.382+j*.036,.293,.07,.053,.031);
    }else if(n===3){
      // A broad tree frog wearing a crown of leaves and a carved stone collar.
      const green=0x40db91,jade=0x027f6b,lime=0xb6ed51,stone=0x24535c;
      ball(B,jade,0,.457,0,.33,.349,.277);
      ball(B,0xffefac,0,.433,.139,.238,.278,.168);
      pair((s,k)=>{
        ball(B,green,s*.24,.224,0,.146,.178,.166,s*.42);
        for(let i=-1;i<=1;i++)ball(B,lime,s*.23+.089*i,.074,.128,.064,.073,.149);
        ball(k,stone,s*.355,.632,0,.148,.135,.16);
        gem(k,lime,s*.364,.627,.156,.057,.074);
        ball(k,green,s*.425,.463,.071,.102,.189,.119,s*.36);
        for(let i=-1;i<=1;i++)ball(k,lime,s*.46+.075*i,.342,.148,.053,.078,.066);
        ball(B,green,s*.254,1.119,0,.178,.183,.182);
        ball(B,cream,s*.254,1.153,.102,.139,.147,.115);
        eye(s,.254,1.166,.212,.083,.098);
        ball(B,jade,s*.105,1.254,-.075,.065,.222,.048,-s*.65);
      });
      ball(B,green,0,.96,0,.467,.239,.341,0,18);
      ball(B,lime,0,.879,.068,.413,.154,.29);
      ball(B,lime,0,1.282,-.076,.075,.21,.063,-.095);
      bend(B,stone,.015,[[-.303,.949,.27],[-.17,.9,.331],[0,.875,.362],[.17,.9,.331],[.303,.949,.27]]);
      pair(s=>ball(B,jade,s*.061,1.029,.331,.019,.022,.013,0,8));
      B.cylinder(stone,0,.709,0,.337,.091);
      gem(B,gold,0,.647,.335,.096,.11);
    }else if(n===4){
      // A jackal mask, striped nemes and sun-tipped sceptre.
      const blue=0x1254b3,bronze=0xb46019,cyan=0x3cf8ee;
      boots(ink,bronze);arms(blue,ink,gold);
      post(B,blue,0,.463,0,.202,.302,.54);
      post(B,gold,0,.238,0,.292,.31,.08);
      post(B,gold,0,.647,0,.357,.19,.204);
      gem(B,cyan,0,.622,.293,.061,.099);
      B.box(blue,0,1.01,-.079,.788,.492,.354,.116);
      pair(s=>{
        B.add(new T.ConeGeometry(.132,.426,5).rotateZ(-s*.24),ink,s*.237,1.287,0);
        B.add(new T.ConeGeometry(.073,.29,5).rotateZ(-s*.24),gold,s*.239,1.296,.049);
        for(let i=0;i<6;i++)
          bar(B,i%2?blue:gold,s*(.332+i*.012),1.145-i*.094,.072,.165,.097,.225,s*.13);
      });
      ball(B,ink,0,.998,.089,.32,.301,.237);
      B.box(ink,0,.882,.285,.264,.177,.195,.055);
      ball(B,bronze,0,.922,.38,.087,.048,.044);
      pair(s=>{
        ball(B,gold,s*.144,1.017,.304,.098,.049,.025,s*.26);
        ball(B,ink,s*.144,1.017,.33,.016,.043,.01);
      });
      B.box(gold,0,1.193,.193,.643,.084,.132,.024);
      gem(B,cyan,0,1.199,.271,.064,.106);
      right.cylinder(bronze,.477,.603,.21,.024,1.121,8);
      right.add(new T.TorusGeometry(.099,.024,6,16),gold,.477,1.128,.21);
      disk(right,0xff6837,.477,1.128,.21,.062,.046);
    }else if(n===5){
      // 西瓜伯 retains the exact stall features, scaled up from the face centre.
      const size=1.4,skin=0xffbd87,shirt=0x27674d,fruit=0xff3756;
      const Y=y=>1.029+(y-1.21)*size,Z=z=>(z+.22)*size;
      function oval(x,y,z,w,h,d,c){
        B.add(new T.SphereGeometry(1,14,10).scale(w*size,h*size,d*size),c,x*size,Y(y),Z(z));
      }
      yangmeiVendorHead(false,(x,y,z,r,c,a=1,b=1,d=1)=>oval(x,y,z,r*a,r*b,r*d,c),
        oval,(x,y,z,r,h,c)=>B.cylinder(c,x*size,Y(y),Z(z),r*size,h*size,12));
      boots(ink,0x303447);
      B.cylinder(shirt,0,.515,0,.281,.543,16);
      pair((s,k)=>{
        ball(k,0x277b59,s*.329,.637,.007,.128,.139,.143,s*.29);
        ball(k,skin,s*.393,.497,.046,.095,.162,.099,s*.41);
        ball(k,skin,s*.447,.384,.136,.115,.11,.119);
        disk(B,gold,s*.125,.626,.252,.021,.024,8);
      });
      // A whole striped melon in one hand, a fresh cup in the other.
      ball(left,0x83bb43,-.449,.515,.249,.169,.179,.169,0,20);
      for(let i=0;i<10;i++){
        const stripe=new T.SphereGeometry(.172,2,12,i*pi/5,.27).scale(1,1.06,1);
        left.add(stripe,0x116039,-.449,.515,.249);
      }
      right.cylinder(fruit,.459,.529,.232,.109,.336);
      right.cylinder(0xffedba,.459,.704,.232,.118,.038);
      bar(right,0x21b47e,.445,.8,.232,.029,.179,.029,.15);
      for(const dx of [-.036,.027])disk(right,ink,.459+dx,.499,.334,.016,.022,8);
    }else if(n===6){
      // Twin brass bells, a wind-up key and eyebrows made of clock hands.
      const brass=0xed963c,bronze=0x743e32,coat=0x27616e;
      boots(ink,bronze);arms(coat,cream,brass);
      post(B,coat,0,.456,0,.228,.3,.527);
      bar(B,cream,0,.512,.25,.166,.282,.033);
      for(const y of [.378,.47])disk(B,gold,0,y,.285,.036,.026,8);
      pair(s=>{
        ball(B,red,s*.072,.568,.281,.081,.056,.048,-s*.34);
        B.add(new T.CylinderGeometry(.055,.146,.129,12).rotateZ(-s*.58),brass,s*.259,1.287,0);
        ball(B,gold,s*.302,1.354,0,.036);
        B.add(new T.TorusGeometry(.071,.02,6,14),gold,.128*s,.657,-.35);
        bar(B,brass,.08*s,.597,-.35,.213,.042,.04,s*.69);
      });
      bar(B,gold,0,.526,-.272,.047,.06,.203);
      bend(B,bronze,.021,[[-.25,1.185,0],[-.123,1.401,0],[.123,1.401,0],[.25,1.185,0]]);
      disk(B,bronze,0,.964,0,.379,.394,24);
      disk(B,brass,0,.964,.188,.391,.115,24);
      disk(B,cream,0,.964,.246,.343,.024,24);
      for(let i=0;i<12;i++){
        const a=i*pi/6;
        bar(B,bronze,.301*Math.sin(a),.964+.301*Math.cos(a),.264,.023,i%3?.044:.069,.012,-a);
      }
      pair(s=>{
        eye(s,.124,.957,.265,.038,.058);
        bar(B,ink,s*.097,1.078,.282,.257,.027,.026,s*.49);
        ball(B,bronze,s*.069,.838,.284,.091,.042,.037,s*.28);
      });
      disk(B,red,0,1.026,.3,.046,.033);
    }else if(n===7){
      // Reversed taper of the skyline, with a pair of thunderclouds for hands.
      const aqua=0x22d4ce,glass=0x007d92,navy=0x12365c;
      boots(navy,glass);
      post(B,glass,0,.467,0,.324,.223,.53,4);
      gem(B,gold,0,.487,.306,.091,.156);
      pair((s,k)=>{
        bar(B,aqua,s*.157,.455,.208,.051,.387,.069,-s*.18);
        ball(k,navy,s*.364,.599,0,.097,.155,.108,s*.41);
        for(let i=-1;i<=1;i++)ball(k,i===0?white:0xade5ff,s*.426+i*.106,.43,.105,i===0?.139:.1,i===0?.162:.119,.153);
        bar(k,gold,s*.426,.293,.178,.072,.159,.064,-.44);
        bar(k,gold,s*.426+.008,.194,.178,.06,.149,.058,-.56);
      });
      B.box(navy,0,.854,0,.624,.363,.489,.078);
      B.box(ink,0,.846,.241,.582,.214,.078,.036);
      pair(s=>{
        bar(B,aqua,s*.134,.846,.289,.159,.049,.021,s*.29);
        disk(B,gold,s*.32,.861,.181,.081,.081);
      });
      for(let i=0;i<3;i++){
        const w=.805-i*.138,y=1.044+.107*i;
        B.add(new T.CylinderGeometry(w*.585,w*.475,.115,4).rotateY(pi/4).scale(1,1,.8),glass,0,y,0);
        B.box(aqua,0,y+.051,0,w*.856,.031,w*.693,.011);
        for(let j=-2;j<=2;j++)bar(B,0x8ee6f9,j*w*.126,y,w*.302,.018,.078,.015);
      }
      post(B,gold,0,1.396,0,.014,.079,.177,8);
    }else if(n===8){
      // Cargo loader with a riveted cab, a jaw clamp and a steel crane hook.
      const yellow=0xffbc22,iron=0x344058,silver=0xb3cadd;
      boots(iron,yellow);
      B.box(iron,0,.489,0,.587,.455,.449,.052);
      B.box(yellow,0,.515,.148,.571,.326,.228,.042);
      for(let i=-1;i<=1;i++)bar(B,iron,0,.536+i*.058,.267,.301,.03,.017);
      B.box(iron,0,1,0,.733,.482,.574,.098);
      B.box(ink,0,1,.243,.685,.231,.123,.059);
      pair((s,k)=>{
        bar(B,yellow,s*.149,1,.312,.17,.061,.022,s*.196);
        disk(B,silver,s*.222,.509,.268,.024,.017,8);
        k.box(iron,s*.39,.534,0,.16,.345,.228,.054);
        k.box(yellow,s*.411,.64,0,.244,.192,.296,.031);
        disk(k,silver,s*.414,.64,.146,.059,.039,8);
        disk(B,iron,s*.372,.997,0,.066,.165);
      });
      B.box(yellow,0,1.207,0,.799,.235,.62,.071);
      B.box(yellow,0,1.118,.293,.896,.069,.152,.032);
      B.cylinder(iron,0,1.332,0,.114,.05);
      ball(B,red,0,1.378,0,.079,.088,.079);
      for(let i=-2;i<=2;i++)bar(B,ink,i*.126,1.231,.312,.063,.113,.018,-.44);
      left.box(silver,-.461,.403,.051,.236,.21,.294,.043);
      for(const s of [-1,1])bar(left,iron,-.461+s*.085,.311,.122,.082,.167,.216,-s*.25);
      right.cylinder(silver,.424,.461,.068,.045,.2);
      bend(right,yellow,.053,[[.424,.427,.068],[.525,.308,.07],[.408,.21,.124],[.337,.302,.193]]);
    }else if(n===9){
      // Basalt battlements framing a fiery visor, plus a spiked tower shield.
      const basalt=0x353652,steel=0x6d7491,flame=0xff633d;
      boots(basalt,steel);arms(basalt,steel,flame);
      B.box(basalt,0,.471,0,.597,.489,.41,.077);
      pair((s,k)=>{
        bar(B,flame,s*.108,.466,.204,.213,.061,.053,s*.446);
        k.box(steel,s*.394,.648,0,.248,.186,.358,.036);
        post(k,flame,s*.425,.775,0,0,.076,.154,6);
      });
      B.box(steel,0,.97,0,.709,.512,.543,.103);
      B.box(ink,0,.967,.227,.637,.235,.155,.047);
      pair(s=>{
        bar(B,flame,s*.137,.971,.312,.221,.079,.024,s*.311);
        bar(B,gold,s*.14,.966,.33,.104,.035,.018,s*.311);
        bar(B,basalt,s*.246,.827,.245,.137,.231,.083,s*.371);
      });
      B.box(basalt,0,1.195,0,.831,.125,.609,.029);
      for(const z of [-.219,.219])for(let i=-1;i<=1;i++)
        B.box(basalt,i*.322,1.303,z,.174,.175,.17,.018);
      gem(B,flame,0,1.207,.332,.074,.149);
      left.box(basalt,-.446,.417,.249,.416,.533,.123,.055);
      left.box(steel,-.446,.417,.312,.347,.449,.064,.031);
      gem(left,flame,-.446,.431,.344,.123,.178);
      gem(left,gold,-.446,.404,.391,.061,.096);
      right.cylinder(ink,.468,.498,.228,.03,.556);
      right.add(new T.DodecahedronGeometry(.146),basalt,.468,.791,.228);
      right.cylinder(flame,.468,.791,.228,.155,.056);
      post(right,steel,.468,.965,.228,0,.074,.151,6);
    }
  }

  // Each creature owns three merged meshes. Rotate the arms at their real
  // shoulders so that a charge can be read even with the effects turned off.
  function guardian(n){
    const body=kit(),left=kit(),right=kit();
    guardianFirst(n,body,left,right);
    const root=new T.Group(),model=body.finish(new T.Group());
    root.add(model);
    function arm(part,x){
      const pivot=part.finish(new T.Group());
      pivot.position.set(x,.67,0);
      pivot.children[0].position.copy(pivot.position).negate();
      model.add(pivot);
      return pivot;
    }
    const a=arm(left,-.36),b=arm(right,.36);
    const materials=[model,a,b].map(g=>g.children[0].material);
    root.name="guardian-"+n;
    root.userData.pose=(t,wind,attack,flash,reduced)=>{
      const sway=reduced?0:Math.sin(5*t);
      model.position.y=.024+.024*Math.cos(t*10);
      model.rotation.set(.16*attack-.09*wind,0,.026*sway);
      model.scale.set(1+.04*wind,1-.09*wind-.06*flash,1+.04*wind);
      a.rotation.x=-.23*sway-1.55*wind-.92*attack;
      b.rotation.x=.23*sway-1.55*wind-.92*attack;
      a.rotation.z=-.25*wind;
      b.rotation.z=.25*wind;
      const glow=.36*flash+.075*wind;
      for(const m of materials)m.emissive.setRGB(glow,glow*.65,glow*.45);
    };
    return root;
  }
  // Layer the anticipation and release over the normal pose, which resets
  // the joints each frame. Neither the aiming root nor the collision box tilts.
  function castPose(root,n,s,t){
    const age=t-s.launch,load=T.MathUtils.smoothstep((t-s.start)/s.delay,0,.88);
    const wind=load*(1-T.MathUtils.smoothstep(age,-.12,.055));
    const strike=load*T.MathUtils.smoothstep(age,-.1,.06)*(1-T.MathUtils.smoothstep(age,.09,.48));
    const hand=s.alt?-1:1;
    const swing=hand*Math.sin((t-s.start)*pi*5)*wind;
    if(n<10){
      const model=root.children[0],left=model.children[1],right=model.children[2];
      switch(n){
        case 1: // Hug, compress and rebound.
          model.scale.y*=1-.14*wind+.07*strike;
          left.rotation.z+=.87*wind;right.rotation.z-=.87*wind;break;
        case 2:
          left.rotation.x+=.56*swing;right.rotation.x-=.56*swing;
          model.rotation.y=.13*swing;break;
        case 3:
          model.scale.x*=1+.19*wind;
          model.scale.z*=1+.18*wind;model.rotation.x+=.18*strike;break;
        case 4:
          model.rotation.y=hand*(.34*wind-.24*strike);
          right.rotation.x-=.73*wind;left.rotation.z-=.62*wind;break;
        case 5:
          model.rotation.z=.14*swing;
          model.rotation.y=hand*(.62*wind-.36*strike);break;
        case 6:
          left.rotation.z-=wind;right.rotation.z+=.6*wind;
          model.rotation.z=.16*hand*wind;break;
        case 7:
          model.position.y+=.13*wind;
          left.rotation.z-=.8*wind;right.rotation.z+=.8*wind;break;
        case 8:
          right.rotation.x-=1.12*wind;
          model.rotation.x+=.23*strike;break;
        case 9:
          left.rotation.x+=.81*wind;model.rotation.y=-.39*wind;
          model.rotation.x+=.29*strike;break;
      }
      return;
    }
    for(const m of root.children){
      const joint=m.userData.bossJoint;
      if(!joint||joint.step)continue;
      const side=Math.sign(m.position.x),lead=side===hand;
      switch(n){
        case 10:m.rotateZ(side*(.6*wind-.4*strike));break;
        case 11:m.rotateX(.8*wind-.64*strike);break;
        case 12:m.rotateX(-.9*wind+.71*strike);break;
        case 13:m.rotateX(lead?-1.2*wind:.34*strike);break;
        case 14:m.rotateZ(side*.36*swing);break;
        case 15:m.rotateY(-side*.62*wind);m.rotateX(-.7*strike);break;
        case 16:m.rotateY(hand*(.68*wind-.36*strike));break;
        case 17:m.rotateZ(side*1.08*wind);break;
        case 18:m.rotateX(lead?-.58*wind:.28*wind);m.rotateZ(.48*swing);break;
        case 19:m.rotateX(lead?.67*swing-.95*strike:-.67*swing);break;
        case 20:m.rotateY(side*(.82*wind-.64*strike));m.rotateZ(.55*swing);break;
      }
    }
  }
  // A lightweight pair of shared meshes per target. The red circle remains
  // authoritative, including where a target is rejected by cover or stairs.
  function strikeArt(n,color,count){
    const group=new T.Group(),prop=kit(),impact=kit();
    const keys=n===2,cargo=n===8,quake=n===12;
    const ink=0x172346,white=0xfffada,amber=0xffb821;
    group.name=keys?"typing":cargo?"cargoDrop":quake?"upheaval":"cannonade";
    group.userData.noCollider=true;
    if(keys){
      // Sculpted return key with a bent arrow on top and a glowing switch.
      prop.box(ink,0,.13,0,.83,.26,.72,.055);
      prop.box(color,0,.23,0,.80,.12,.69,.047);
      prop.box(white,0,.30,0,.73,.085,.62,.037);
      prop.box(ink,.178,.348,-.038,.079,.014,.226);
      prop.box(ink,.023,.348,.058,.383,.014,.078);
      for(const side of [-1,1]){
        prop.add(new T.BoxGeometry(.205,.014,.075).rotateY(-side*.74),ink,-.159,.348,.058+side*.063);
        prop.box(color,0,.114,side*.362,.28,.048,.012);
      }
    }else if(cargo){
      // Ribbed steel freight box, striped spreader and twin lifting slings.
      prop.box(0x146184,0,.21,0,.91,.41,.56);
      for(const side of [-1,1]){
        for(let j=-3;j<=3;j++)prop.box(0x34a7bd,j*.115,.21,side*.286,.054,.37,.024);
        prop.box(ink,0,.222,side*.31,.39,.18,.015);
        for(let j=-1;j<=1;j++)
          prop.add(new T.BoxGeometry(.062,.161,.012).rotateZ(-.42),color,j*.115,.222,side*.323);
        prop.box(color,0,.207+side*.193,0,.958,.052,.625);
        prop.box(0xf37620,side*.445,.2,0,.057,.407,.617);
        prop.add(new T.CylinderGeometry(.015,.015,.51,6).rotateZ(side*.95),ink,side*.204,.571,0);
      }
      prop.cylinder(ink,0,.78,0,.021,.17,6);
      prop.box(color,0,.847,0,.186,.143,.14,.025);
      prop.add(new T.CylinderGeometry(.046,.046,.157,8).rotateX(pi/2),ink,0,.847,0);
    }else if(quake){
      // Leave the centre open. Each tilted shard has a dark foot and a
      // luminous, irregular tip like fractured stone lit up from below.
      for(let j=0;j<7;j++){
        const a=j*2*pi/7,h=.36+.095*(j%4);
        const x=Math.sin(a),z=Math.cos(a);
        prop.add(new T.CylinderGeometry(.125,.176,h*.7,5).rotateX(.34).rotateY(a),
          0x24505a,.40*x,h*.29,.40*z);
        prop.add(new T.ConeGeometry(.154,h*.5,5).rotateX(.34).rotateY(a),
          j%2?0xcaff70:color,(.40+h*.139)*x,h*.79,(.40+h*.139)*z);
      }
    }else{
      // Naval shell with a brass collar, coal-black core and a lit fuse.
      prop.add(new T.SphereGeometry(.243,12,8),ink,0,.245,0);
      prop.add(new T.TorusGeometry(.246,.019,6,16).rotateX(pi/2),amber,0,.245,0);
      prop.add(new T.SphereGeometry(.054,7,5),white,-.111,.359,.154);
      prop.cylinder(amber,0,.486,0,.075,.065,10);
      prop.add(new T.CylinderGeometry(.019,.018,.14,6).rotateZ(.54),0xd6823b,-.033,.565,0);
      prop.add(new T.OctahedronGeometry(.083),0xff5231,-.066,.626,0);
      prop.add(new T.ConeGeometry(.057,.26,5).rotateZ(.35),0xffe949,-.101,.743,0);
    }
    for(let j=0;j<10;j++){
      const a=j*pi/5,x=Math.sin(a),z=Math.cos(a);
      const ray=quake?new T.DodecahedronGeometry(j%2 ? .067:.092):
        new T.OctahedronGeometry(.07).scale(.74,keys ? .56:1.5,keys?2.5:1.25);
      impact.add(ray.rotateX(-.48).rotateY(a),j%2?color:quake?0x415260:white,
        x*.79,.10+.19*(j%3),z*.79);
    }
    const material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
    const body=prop.bake(),burst=impact.bake(),targets=[];
    for(let i=0;i<count;i++){
      const anchor=new T.Group(),item=new T.Mesh(body,material),bits=new T.Mesh(burst,material);
      anchor.add(item,bits);group.add(anchor);targets.push({anchor,item,bits});
    }
    function update(s,wind,elapsed,reduced){
      for(let i=0;i<count;i++){
        const part=s.parts[i],mark=part.mesh,{anchor,item,bits}=targets[i];
        const age=elapsed-(part.delay||0);
        anchor.visible=mark.visible&&age<.32;
        if(!anchor.visible)continue;
        anchor.position.copy(mark.position);
        anchor.rotation.y=s.yaw;
        anchor.scale.setScalar(mark.scale.x);
        const u=Math.max(0,age/.32),fade=1-u*u;
        const drop=T.MathUtils.smoothstep(age,keys?-.19:cargo?-.36:-.49,0);
        const motion=reduced ? .3:1;
        if(keys){
          const type=reduced?0:Math.sin(pi*T.MathUtils.clamp(wind*3-i,0,1));
          item.position.y=(.8*motion+.16-.37*type)*(1-drop)+.24*Math.sin(pi*u)*motion;
          item.scale.set(fade,fade*(1-.61*drop*(1-u)**6-.22*type),fade);
          item.rotation.x=.19*(1-drop)*motion;
        }else if(cargo){
          item.position.y=(.18+motion*(.56+.35*Math.sin(pi*wind)))*(1-drop)+.38*u*u*motion;
          item.rotation.z=.088*(1-drop)*Math.sin(2*pi*wind)*motion;
          item.scale.setScalar(fade);
        }else if(quake){
          item.rotation.y=i*1.7;
          item.scale.set(.67+.33*drop,(age<0 ? .11+.16*wind:fade)*(.35+.65*motion),.67+.33*drop);
        }else{
          const arc=(1-drop)*motion;
          item.position.set((i-2)*.14*arc,.23*(1-drop)+arc*(1.22+.4*Math.sin(pi*drop)),-.48*arc);
          item.rotation.z=arc*(i%2?-1:1);
          item.scale.setScalar(Math.max(0,1-2*u));
        }
        bits.visible=age>=0&&!reduced;
        if(bits.visible){
          const radius=(.65+.57*u)*fade;
          bits.scale.set(radius,(keys ? .29:.92)*fade,radius);
          bits.position.y=(quake ? .48:keys ? .08:.21)*4*u*(1-u);
        }
      }
    }
    return {group,update};
  }
  // All missiles in one draw. Local +Z follows the real firing direction,
  // so a tail stays behind its hit point even on an uphill or radial shot.
  function volleyArt(n,color,count){
    const group=new T.Group(),k=kit(),white=0xfffcef,ink=0x14224f;
    group.name=({3:"bubble",4:"sun",5:"seed",10:"clock",14:"flare",17:"beam",20:"crescent"})[n];
    const ball=(c,x,y,z,r,d=r)=>k.add(new T.SphereGeometry(r,r<.06?8:12,r<.06?5:8).scale(1,1,d/r),c,x,y,z);
    const rim=(c,z,r,w)=>k.add(new T.TorusGeometry(r,w,5,20),c,0,0,z);
    const tail=(c,x,y,z,r,len)=>k.add(new T.ConeGeometry(r,len,7).rotateX(-pi/2),c,x,y,z);
    const gem=(c,x,y,z,w,d)=>k.add(new T.OctahedronGeometry(w).scale(1,1,d/w),c,x,y,z);
    let spin=5;
    if(n===3){
      // A green glass pearl with two little bubbles caught in its wake.
      ball(0x0b966e,0,0,0,.133);
      ball(color,0,0,.027,.127);
      rim(0xc2ff8d,.046,.121,.012);
      ball(white,-.046,.055,.126,.032,.014);
      ball(0xdaffb7,.002,.077,.122,.014);
      ball(0x83ffcf,.082,-.041,-.147,.05);
      ball(white,.096,-.026,-.107,.014);
      ball(0x31dfdb,-.059,.039,-.222,.029);
      spin=3;
    }else if(n===4){
      // Gold wheel with alternating solar rays and a hot white centre.
      for(let i=0;i<12;i++){
        const a=i*pi/6;
        k.add(new T.ConeGeometry(.035,i%2?.065:.096,4).rotateZ(a),
          i%2?0xff7914:color,-.123*Math.sin(a),.123*Math.cos(a),0);
      }
      ball(0xf55a23,0,0,0,.111,.069);
      rim(color,.015,.101,.018);
      ball(0xfff266,0,0,.039,.086,.068);
      ball(white,0,0,.075,.055,.042);
      tail(color,0,0,-.131,.063,.204);
      spin=4;
    }else if(n===5){
      // Dark teardrop seed inside a red dart with striped rind fins.
      for(let i=0;i<3;i++){
        const a=i*2*pi/3,x=Math.sin(a),y=Math.cos(a);
        for(const [c,r,w] of [[0x118055,.107,.033],[0x9eff66,.084,.038]]){
          k.add(new T.BoxGeometry(w,.06,.147).rotateX(-.56).rotateZ(-a),c,r*x,r*y,-.102);
        }
      }
      ball(color,0,0,0,.111,.132);
      rim(0xfff6b7,-.04,.099,.013);
      ball(ink,0,0,.09,.063,.079);
      ball(white,-.019,.019,.16,.014);
      spin=8;
    }else if(n===10){
      // The gold case tips gently as the little clock flies.
      ball(ink,0,0,0,.139,.08);
      rim(0xffb222,.026,.126,.019);
      k.add(new T.CylinderGeometry(.116,.116,.017,24).rotateX(pi/2),0xecfcff,0,0,.078);
      for(let i=0;i<12;i++){
        const a=i*pi/6;
        k.add(new T.BoxGeometry(.013,i%3?.015:.028,.009).rotateZ(a),0x1486c9,-.098*Math.sin(a),.098*Math.cos(a),.09);
      }
      k.box(ink,0,.035,.097,.016,.078,.01);
      k.add(new T.BoxGeometry(.018,.071,.011).rotateZ(-2.12),ink,.025,-.015,.099);
      ball(0xff6538,0,0,.107,.02);
      k.box(0xffb222,0,.149,0,.052,.03,.045);
      tail(color,0,0,-.149,.081,.22);
    }else if(n===14){
      ball(0xf33a19,0,0,0,.13);
      ball(color,0,0,.058,.119,.088);
      ball(0xffeb52,0,0,.105,.081,.058);
      ball(white,0,0,.135,.049,.037);
      tail(0xff6122,0,0,-.182,.11,.334);
      for(let i=0;i<5;i++){
        const a=i*2*pi/5;
        tail(i%2?0xffb212:0xf33719,.087*Math.sin(a),.087*Math.cos(a),-.105,.057,.23+i*.032);
      }
      spin=10;
    }else if(n===17){
      gem(color,0,0,-.054,.126,.232);
      gem(white,0,0,.042,.096,.162);
      rim(0x33dfb5,-.034,.125,.015);
      rim(0xf5ff91,-.116,.098,.009);
      for(let i=-1;i<=1;i+=2)gem(0xdeff67,i*.102,0,-.16,.031,.151);
      spin=7;
    }else{
      // A curved ruby blade with a pale cutting edge around a dark pearl.
      const arc=new T.Shape();
      arc.moveTo(.082,.143);
      arc.bezierCurveTo(-.226,.23,-.226,-.23,.082,-.143);
      arc.bezierCurveTo(-.079,-.097,-.079,.097,.082,.143);
      const blade=new T.ExtrudeGeometry(arc,{depth:.044,curveSegments:12,bevelEnabled:false});
      k.add(blade.clone().scale(1.06,1.06,1).translate(-.006,0,-.027),white,0,0,0);
      k.add(blade.translate(0,0,-.019),color,0,0,0);
      ball(0x5c093e,.052,0,0,.08);
      gem(0xff164f,.052,0,.044,.065,.084);
      gem(white,.052,0,.111,.021,.026);
      tail(0xde105e,.052,0,-.141,.067,.22);
      spin=6;
    }
    // Bake a soft highlight so even the darkest map keeps a clear outline.
    const geometry=k.bake(),{normal,color:rgb}=geometry.attributes;
    for(let i=0;i<rgb.count;i++){
      const light=.74+.26*(.74*normal.getZ(i)+.57*normal.getY(i)-.35*normal.getX(i));
      rgb.setXYZ(i,rgb.getX(i)*light,rgb.getY(i)*light,rgb.getZ(i)*light);
    }
    const batch=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),count);
    const pose=new T.Object3D();
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled=false;batch.raycast=()=>{};batch.count=0;
    group.userData.noCollider=batch.userData.noCollider=true;
    geometry.addEventListener("dispose",()=>batch.dispose());
    // Short chevrons point along the *locked* line of each upcoming shot.
    // Clip them against the exact same cover distance as the projectile.
    const tip=kit();
    for(const side of [-1,1]){
      tip.add(new T.BoxGeometry(.067,.022,.18).rotateY(-side*.66),0xe92b47,side*.049,0,0);
      tip.add(new T.BoxGeometry(.034,.025,.143).rotateY(-side*.66),white,side*.043,0,.018);
    }
    const cues=new T.InstancedMesh(tip.bake(),batch.material,count);
    cues.instanceMatrix.setUsage(T.DynamicDrawUsage);
    cues.frustumCulled=false;
    cues.geometry.addEventListener("dispose",()=>cues.dispose());
    group.add(batch,cues);
    function update(s,wind,elapsed,reduced){
      let j=0,hints=0;
      for(let i=0;i<count;i++){
        const part=s.parts[i],{mesh,dir}=part;
        if(!mesh.visible)continue;
        const age=elapsed-(part.delay||0);
        const phase=reduced?0:spin*(Math.min(age,0)*.3+Math.max(age,0));
        const roll=n===10?.31*Math.sin(phase+i):phase+i*2.4;
        pose.position.copy(mesh.position);
        pose.rotation.set(-Math.atan2(dir.y,Math.hypot(dir.x,dir.z)),Math.atan2(dir.x,dir.z),roll,"YXZ");
        pose.scale.setScalar(mesh.scale.x);
        pose.updateMatrix();
        batch.setMatrixAt(j++,pose.matrix);
        if(age<0&&part.reach>1.05){
          pose.position.copy(s.origin).addScaledVector(dir,.91);
          pose.rotation.z=0;pose.scale.setScalar(1);pose.updateMatrix();
          cues.setMatrixAt(hints++,pose.matrix);
        }
      }
      cues.count=hints;cues.visible=hints>0;
      if(hints)cues.instanceMatrix.needsUpdate=true;
      batch.count=j;
      if(j)batch.instanceMatrix.needsUpdate=true;
    }
    return {group,update};
  }
  // All radii here are fractions of the collision ring. Bake the themed
  // rim once and scale it with that ring, including on slower devices.
  function waveArt(n,color){
    const group=new T.Group(),k=kit(),white=0xfffadd;
    group.name=({1:"cotton",6:"chime",13:"voltage",18:"shadow"})[n];
    const count=n===6?12:n===1?18:24;
    for(let i=0;i<count;i++){
      const a=2*pi*i/count,x=Math.sin(a),z=Math.cos(a);
      function trim(g,c,r,h){k.add(g.rotateY(a),c,r*x,h,r*z)}
      if(n===1){
        // Scalloped tufts with a biscuit-coloured underside.
        trim(new T.SphereGeometry(1,8,5).scale(.145,.091,.088),0xffbd73,.913,.048);
        trim(new T.SphereGeometry(1,8,5).scale(.12,i%2?.123:.17,.064),white,.93,.092);
        trim(new T.OctahedronGeometry(.034),0xffdb76,.954,i%2?.28:.35);
      }else if(n===6){
        const major=i%3===0;
        trim(new T.BoxGeometry(.075,.04,.18),0x89352a,.885,.032);
        trim(new T.BoxGeometry(.04,.05,.13),white,.886,.06);
        trim(new T.OctahedronGeometry(.068).scale(1,major?3:1,.77),major?0xffc129:color,.94,.15);
        if(major)trim(new T.TorusGeometry(.096,.017,5,12),white,.91,.22);
      }else if(n===13){
        // Jagged arcing electricity between blue crystal terminals.
        trim(new T.OctahedronGeometry(.054).scale(.7,2,.8),0x4995ff,.94,.076);
        const h=i%3===0?.36:.21;
        trim(new T.BoxGeometry(.031,h,.022).rotateZ(.41),white,.93,h*.5);
        trim(new T.BoxGeometry(.028,h*.63,.026).rotateZ(-.84),0x5bfcff,.93,h*.99);
      }else{
        trim(new T.ConeGeometry(.081,.36,5).rotateZ(-.91),0x532387,.92,.116);
        trim(new T.ConeGeometry(.045,.32,5).rotateZ(-.91),0xeabaff,.952,.157);
        if(i%3===0)trim(new T.OctahedronGeometry(.046).scale(1,2,1),0xff6eb6,.914,.35);
      }
    }
    const rim=k.finish(group,false).children[0];
    function update(s,wind,elapsed,reduced){
      const ring=s.parts[0].mesh;
      group.position.copy(ring.position);
      const r=ring.scale.x,u=Math.max(0,elapsed/s.duration);
      const beat=n===6?Math.floor(12*u)*pi/6:n===18?-3*u:n===1?u:1.6*u;
      rim.rotation.y=s.yaw+(reduced?0:beat*(s.alt?-1:1));
      const lift=reduced?.58:elapsed<0?.12+.48*wind:1+.22*Math.sin(u*pi*(n===6?4:7));
      rim.scale.set(r,lift,r);
    }
    return {group,update};
  }
  // The telegraphed strip is the full checked route. Build a separate crest
  // that rides the actual guardian. Local +Z runs towards the target.
  function rushArt(n,color){
    const group=new T.Group(),body=kit(),trail=kit(),road=kit(),white=0xfffbe8;
    group.name=({7:"cloud",9:"magma",11:"jet",16:"comet",19:"frost"})[n];
    for(const side of [-1,1]){
      for(let i=0;i<5;i++){
        const h=.15+i*.126,z=-.08-(i%3)*.11;
        trail.add(new T.ConeGeometry(.036,.64+i*.14,5).rotateX(-pi/2),
          i%2?white:color,side*(.33+.045*Math.sin(i)),h,z-.35);
      }
      for(let i=0;i<4;i++){
        road.add(new T.BoxGeometry(.19,.015,.035).rotateY(side*.69),white,.076*side,0,(i+.44)/4);
      }
      if(n===7){
        for(let i=0;i<5;i++){
          const a=.86*i;
          body.add(new T.SphereGeometry(.125-i*.011,9,6),i%2?0x92f9fa:white,
            side*(.38+.144*Math.sin(a)),.1+.17*(1-Math.cos(a)),.32-.13*i);
        }
        body.add(new T.TorusGeometry(.185,.026,6,18,1.64*pi).rotateZ(side*.67),color,side*.41,.41,.22);
      }else if(n===9){
        const a=side*.53;
        body.add(new T.CylinderGeometry(.31,.27,.12,6).rotateX(pi/2).rotateY(a),0x552633,side*.22,.34,.375);
        body.add(new T.CylinderGeometry(.255,.255,.126,6).rotateX(pi/2).rotateY(a),color,side*.24,.34,.411);
        body.add(new T.OctahedronGeometry(.118).scale(1,1.65,1),0xffeb78,side*.26,.34,.48);
      }else if(n===11){
        for(let i=0;i<3;i++){
          const x=side*(.275+i*.087);
          body.add(new T.ConeGeometry(.087,.72-i*.09,6).rotateX(-1.9),i===1?white:color,x,.46,-.45);
          body.add(new T.TorusGeometry(.095,.019,6,12),white,x,.36,-.18);
        }
        body.add(new T.TorusGeometry(.27,.026,6,24),color,side*.31,.38,.31);
      }else if(n===16){
        for(let i=0;i<6;i++){
          const a=i*.47;
          body.add(new T.ConeGeometry(.09,.38+i*.074,5).rotateZ(-side*.59).rotateX(-.63),
            i%2?0xff7325:0xffdf32,side*(.25+.18*Math.sin(a)),.03+i*.12,.19-.05*i);
        }
        body.add(new T.SphereGeometry(.131,9,6),white,side*.39,.45,.32);
      }else{
        // A pair of flying ice fans.
        for(let i=-2;i<=2;i++){
          const a=i*.42;
          body.add(new T.OctahedronGeometry(.079).scale(.77,1,3.75).rotateX(-a),
            i%2?white:color,side*.37,.38+.27*Math.sin(a),.21+.27*Math.cos(a));
        }
      }
    }
    const crest=body.finish(new T.Group(),false),wake=trail.finish(new T.Group(),false);
    const arrows=road.finish(new T.Group(),false);
    group.add(crest,wake,arrows);
    function update(s,wind,elapsed,reduced,p){
      const strip=s.parts[0].mesh;
      group.position.copy(s.origin);
      group.rotation.y=s.yaw;
      const d=p.distanceTo(s.origin);
      arrows.visible=elapsed<0;
      arrows.position.y=.065;
      arrows.scale.set(1,1,strip.scale.z);
      crest.position.set(0,0,d);
      const v=elapsed<0?.32+.66*wind:1;
      crest.scale.set(v,v,v);
      if(!reduced){
        const t=elapsed<0?wind:1+elapsed*3;
        crest.position.y=.033*Math.sin(9*t);
        crest.rotation.z=.11*Math.sin(5*t);
      }
      wake.visible=!reduced&&d>.02;
      wake.position.z=d;
      wake.scale.z=Math.min(d*.68,1);
    }
    return {group,update};
  }
  function signature(n,{kind,color},count){
    const art=kind==="wave"?waveArt(n,color):kind==="rush"?rushArt(n,color):
      kind==="strike"?strikeArt(n,color,count):volleyArt(n,color,count);
    art.group.traverse(o=>{
      o.userData.noCollider=true;
      o.raycast=()=>{};
    });
    return art;
  }
  // One unlit batch per fight. Local +Z points down the attack lane. The
  // caller supplies the combat clock so freezing a cast freezes every trail.
  function bossShow(color,n){
    const group=new T.Group(),geo=new T.BufferGeometry();
    group.name="bossShow";group.visible=false;group.userData.noCollider=true;
    const capacity=720; // Five 57-pair strips plus up to 14 eight-vertex sparks.
    const xyz=new T.BufferAttribute(new Float32Array(capacity*3),3);
    const rgba=new T.BufferAttribute(new Float32Array(capacity*4),4);
    const idx=new T.BufferAttribute(new Uint16Array(capacity*3),1);
    for(const attr of [xyz,rgba,idx])attr.setUsage(T.DynamicDrawUsage);
    geo.setAttribute("position",xyz);geo.setAttribute("color",rgba);geo.setIndex(idx);
    const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
      side:T.DoubleSide,toneMapped:false,fog:false});
    mat.forceSinglePass=true;
    const mesh=new T.Mesh(geo,mat);
    mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.userData.noCollider=true;
    group.add(mesh);
    const red=new T.Color(0xff352d),orange=new T.Color(0xff901a),ink=new T.Color(0x9a1235);
    const white=new T.Color(0xfffcdf),tint=new T.Color(color),light=tint.clone().lerp(white,.48);
    const sides=56,sine=[],cosine=[];
    for(let i=0;i<=sides;i++){
      sine.push(Math.sin(2*pi*i/sides));cosine.push(Math.cos(2*pi*i/sides));
    }
    let count,indices;
    function point(x,y,z,c,a){
      xyz.setXYZ(count,x,y,z);
      rgba.setXYZW(count++,c.r,c.g,c.b,a);
    }
    // Connect the last two pairs of vertices into a strip.
    function stitch(){
      const a=count-4;
      idx.setXYZ(indices,a,a+1,a+2);
      idx.setXYZ(indices+3,a+2,a+1,a+3);
      indices+=6;
    }
    function band(z,r1,h1,c1,a1,r2,h2,c2,a2){
      for(let i=0;i<=sides;i++){
        const x=sine[i],v=cosine[i];
        point(x*r1,h1,z+v*r1,c1,a1);
        point(x*r2,h2,z+v*r2,c2,a2);
        if(i)stitch();
      }
    }
    // The narrow bright rim is the contact edge. Fade up into a flared
    // translucent crest, visible even looking nearly parallel to the floor.
    function wave(z,r,strength,height,warn){
      const hue=warn?red:tint,glint=warn?orange:light;
      const w=Math.min(.10,.15*r);
      band(z,r-3*w,0,hue,0,r-w,.014,hue,.82*strength);
      band(z,r-w,.014,hue,strength,r,.026,white,strength);
      band(z,r,.026,white,strength,r+w,.012,glint,strength);
      band(z,r+w,.012,hue,.75*strength,r+2*w,0,hue,0);
      band(z,r,.027,glint,.76*strength,r-.09,height,hue,0);
    }
    // Repeat the guardian's motif on the shared physical attacks. Keep
    // these embers short-lived and anchored to the actual contact edge.
    function sparks(z,r,u,height,alpha){
      for(let i=0;i<sides;i+=4){
        const t=(u+.071*i)%1,dx=sine[i],dz=cosine[i];
        const x=dx*r,v=z+dz*r,y=.055+height*t;
        const w=(.022+.035*(1-t))*alpha;
        if(n===2||n===8||n===12||n===15){
          const width=w*1.42;
          point(x+dz*width,y,v-dx*width,tint,alpha);
          point(x-dz*width,y,v+dx*width,tint,alpha);
          point(x+dz*width,y+.105,v-dx*width,white,alpha*(1-t));
          point(x-dz*width,y+.105,v+dx*width,light,alpha*(1-t));
          stitch();continue;
        }
        if(n===13||n===18||n===19||n===20){
          const side=n===18||n===20?-1:1;
          for(let j=0;j<4;j++){
            const offset=side*(j%2?.075:-.045),h=y+j*.09;
            point(x+dz*offset,h,v-dx*offset,white,alpha*(1-t));
            point(x+dz*(offset+w*1.7),h,v-dx*(offset+w*1.7),tint,alpha*(1-t));
            if(j)stitch();
          }
          continue;
        }
        point(x,y-.05,v,tint,0);
        point(x+dz*w,y,v-dx*w,light,alpha*(1-t));
        point(x-dz*w,y,v+dx*w,white,alpha*(1-t));
        point(x+dx*.065,y+.19,v+dz*.065,white,0);
        stitch();
      }
    }
    function lane(d,r,fade){
      for(let side=-1;side<=1;side+=2){
        const x=side*r;
        point(0,0,0,red,fade*.19);point(x,0,0,red,fade*.53);
        point(0,0,d,red,fade*.19);point(x,0,d,red,fade*.53);
        stitch();
        point(x,0,0,ink,fade);point(x*.90,0,0,white,fade);
        point(x,0,d,ink,fade);point(x*.90,0,d,white,fade);
        stitch();
        const n=Math.max(1,Math.floor(d/.77));
        for(let i=0;i<n;i++){
          const z=d*(i+.5)/n;
          point(x*.68,.012,z-.18,orange,fade);point(0,.012,z+.04,white,fade);
          point(x*.68,.012,z-.06,orange,fade);point(0,.012,z+.16,white,fade);
          stitch();
        }
      }
    }
    function spin(z,u){
      for(let side=-1;side<=1;side+=2){
        // Tapered blades spin about the same transverse axis as the roll.
        for(let i=0;i<=20;i++){
          const f=i/20,a=(3+n%4)*pi*u-(3.7+n%5*.3)*f+side*1.12;
          const y=Math.cos(a),v=Math.sin(a),x=side*(.32+.19*f);
          point(x,.52+y*.42,z+v*.42,white,1-f*f);
          point(x+side*.11*(1-f),.52+y*.59,z+v*.59,tint,1-f*f);
          if(i)stitch();
        }
        for(let i=0;i<6;i++){
          const f=(i/6+u*3)%1,x=side*(.43+.31*f);
          const y=.04+f*(.16+i*.05),v=z-f*1.23;
          point(x,y-.035,v,white,1-f);point(x,y+.035,v,light,1-f);
          point(x*1.18,y+.11,v-.72,tint,0);point(x*1.18,y+.14,v-.72,tint,0);
          stitch();
        }
      }
    }
    function update(kind,phase,u,distance,radius,reduced,height){
      count=indices=0;
      const warn=phase==="warn",active=phase==="active",fade=1-u;
      if(kind==="roll"){
        if(warn||active)lane(distance,radius,warn?.65+.35*u:.37+.4*fade);
        if(active&&!reduced)spin(distance*u,u);
        if(!warn&&!active&&!reduced)sparks(distance,.35+.42*u,u,.34,fade);
      }else if(kind==="leap"&&(warn||active)){
        // The outer danger zone stays fixed as the countdown closes in.
        const timer=radius*(warn?1-.58*u:.42*fade);
        band(distance,0,0,red,.22,radius,0,red,.52);
        band(distance,radius*.91,0,white,1,radius,0,red,1);
        band(distance,radius,0,ink,.92,radius+.09,0,red,0);
        band(distance,timer,.012,orange,1,timer+.047,.012,white,1);
        if(active&&!reduced){
          const lift=4*height*u*(1-u);
          band(distance*u,.34,lift,white,.86,.54,lift+.08,tint,0);
        }
      }else if(warn){
        wave(0,.55,.85,.19+.31*u,true);
        if(!reduced)sparks(0,.72-.17*u,u,.56,.76);
      }else{
        const z=kind==="leap"?distance:0;
        const r=active?.55+(radius-.55)*u:radius;
        const alpha=active?1:fade;
        wave(z,r,alpha,(active?.38:.54*fade)+.04,false);
        if(!reduced)sparks(z,r,u,active?.45:.75,alpha);
      }
      mesh.visible=indices>0;
      geo.setDrawRange(0,indices);
      xyz.needsUpdate=rgba.needsUpdate=idx.needsUpdate=true;
    }
    return {group,update};
  }
  window.HomeRunArt = {kit, guardian, signature, castPose, bossShow, heroGear, heroSuit, runnerFX, pickupModel, relicNames, relic, landmarkLight, openPassage, junction, clockFigure, pipePark, celebration, monarch, secretDeck, parcel, plinth, cabinet, ammo, blaster, fireHold, sightPose, firePose, waterBolt, star, goal, book, chest, arrow, jumpMark, pad, finishPad, platform, shuttle, challengeDeck, bridge, block, sign, checkpoint, folder, key, ruler, copier};
})();
