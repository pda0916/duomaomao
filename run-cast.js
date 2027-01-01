// Original quest characters and props, built in centimetres. Each articulated
// piece is a single vertex-coloured mesh owned by the current level.
(() => {
  'use strict'
  const T = window.THREE
  const pi = Math.PI, pair = [-1,1]
  const ink=0x22183e, white=0xfffcf8, cream=0xffebcb, pink=0xff829e, yellow=0xffdc45,
    gold=0xffa41e, red=0xee3051, ruby=0xac123c, mint=0x41f2d4, violet=0x8943df,
    cyan=0x44cafa, blue=0x2559c4, navy=0x293367, teal=0x0f818d, brown=0x874027, peach=0xffc190
  function make(kind) {
    const parent = new T.Group(), root = new T.Group(), ticks=[]
    parent.name='quest-'+kind
    parent.add(root)
    root.scale.setScalar(.01)
    const phase=Math.random()*2*pi
    // The stage drives this clock, so pausing and slow animation work without
    // timers, requestAnimationFrame handlers or independent listeners.
    parent.userData.animate = t => {
      for (const tick of ticks) tick(t+phase)
    }

    let k
    function batch(group,build) {
      const prev=k
      k=window.HomeRunArt.kit()
      build()
      k.finish(group)
      k=prev
    }
    function joint(x,y,z,build,animate) {
      const g=new T.Group()
      g.position.set(x,y,z)
      root.add(g)
      batch(g,build)
      ticks.push(t=>animate(g,t))
    }
    function add(geo,c,x,y,z,roll=0,tilt=0,yaw=0) {
      if (roll) geo.rotateZ(roll)
      if (tilt) geo.rotateX(tilt)
      if (yaw) geo.rotateY(yaw)
      k.add(geo,c,x,y,z)
    }
    function oval(c,x,y,z,rx,ry=rx,rz=rx,roll=0,tilt=0,n=10) {
      add(new T.SphereGeometry(1,n,Math.max(5,Math.floor(n*.64))).scale(rx,ry,rz),c,x,y,z,roll,tilt)
    }
    function box(c,x,y,z,w,h,d,roll=0) {
      add(new T.BoxGeometry(w,h,d),c,x,y,z,roll)
    }
    function cone(c,x,y,z,top,base,h,roll=0,tilt=0,n=12) {
      add(new T.CylinderGeometry(top,base,h,n),c,x,y,z,roll,tilt)
    }
    function jewel(c,x,y,z,w,h,d,roll=0) {
      add(new T.OctahedronGeometry(1).scale(w,h,d),c,x,y,z,roll)
    }
    function badge(c,x,y,z,r,turn=0) {
      const points=Array.from({length:10},(_,i)=>{
        const a=i*pi/5,s=(i%2?.47:1)*r
        return new T.Vector2(s*Math.sin(a),s*Math.cos(a))
      })
      add(new T.ExtrudeGeometry(new T.Shape(points),{depth:.9,bevelEnabled:false}),c,x,y,z,turn)
    }
    function band(c,x,y,z,r,w,tilt=pi/2) {
      add(new T.TorusGeometry(r,w,6,22),c,x,y,z,0,tilt)
    }
    function stroke(c,points,r) {
      const curve = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
      add(new T.TubeGeometry(curve,Math.max(4,points.length*2),r,5,false),c,0,0,0)
    }

    function face(w,h,d,style) {
      for (const side of pair) {
        const x=side*w*.356, y=h*.016, z=.927*d
        if(style==='angry') {
          oval(yellow,x,y,z,w*.16,h*.189,d*.092,side*.39)
          oval(ink,x,y,z+d*.08,w*.046,h*.128,d*.034)
          box(ruby,x,y+.172*h,z+.095*d,.42*w,.104*h,.1*d,side*.42)
        } else {
          oval(ink,x,y,z,w*.117,h*.196,d*.084)
          oval(white,x-w*.034,y+h*.064,z+d*.082,w*.04,h*.058,d*.032,0,0,7)
          oval(pink,side*.585*w,-.201*h,.8*d,.145*w,.079*h,.073*d,0,0,8)
        }
      }
      if(style==='boo') oval(ink,0,-.22*h,d,.085*w,.138*h,.065*d)
      else if(style==='cat'||style==='fox') {
        for (const side of pair) {
          oval(cream,side*w*.126,-h*.211,d*.975,w*.17,h*.149,d*.082)
          stroke(ink,[[0,-h*.216,d*1.075],[side*.102*w,-h*.31,d*1.037],[side*.173*w,-h*.238,d*1.053]],.59)
          if (style==='cat') for(const i of [0,1]) {
            box(0x7e5688,side*.798*w,-h*(.28+i*.126),d*.654,.236*w,.77,.92,side*(.17-.25*i))
          }
        }
        jewel(ink,0,-.165*h,1.063*d,1.54,1.2,1.06)
      } else if(style!=='angry') {
        stroke(ink,[[-.138*w,-.198*h,.996*d],[0,-.279*h,1.009*d],[.138*w,-.198*h,.996*d]],.72)
      }
    }
    function head(color,style,extras,w=20,h=17,d=17,y=40) {
      joint(0,y,0,()=>{
        oval(color,0,0,0,w,h,d,0,0,16)
        face(w,h,d,style)
        extras?.()
      },(g,t)=>{
        g.rotation.x=-.21+.037*Math.sin(t*3)
        g.rotation.z=.061*Math.cos(t*2.25)
        g.rotation.y=.13*Math.cos(t*1.71)
      })
    }
    function scarf(c) {
      band(c,0,26,0,10,2.85)
      oval(c,-7,24,8,4)
      oval(c,-9,19,10,3.6,7,1.8,-.33)
    }
    function boots(c) {
      for(const s of pair) oval(c,s*6,4,2.6,5.5,4.13,7.67)
    }
    function body(c,trim,shoes,skin) {
      boots(shoes)
      cone(c,0,17,0,8.5,12,20)
      cone(trim,0,10,0,11.8,12.2,2)
      for(const s of pair) {
        oval(c,s*11.3,18,0,4.6,8,4.6,s*.36)
        oval(skin,s*13.4,12.45,.65,4.25)
      }
      oval(trim,0,20,9.42,1.35)
      oval(trim,0,15,10.62,1.35)
    }
    function wings(dragon) {
      for(const s of pair) {
        joint(s*9,25,-6,()=>{
          if(dragon) {
            const outline=[[0,0],[8,14],[24,23],[20,14],[21,4],[14,7],[7,3],[1,-4]]
            const flap=new T.Shape(outline.map(([x,y])=>new T.Vector2(x*s,y)))
            add(new T.ExtrudeGeometry(flap,{depth:2,bevelEnabled:false}),0xe94234,0,0,-1)
            stroke(ruby,[[0,0,1],[s*8,14,1],[s*24,23,1]],1.4)
            stroke(gold,[[s*8,14,1],[s*13,8,1],[s*20,5,1]],.7)
          } else {
            for(let i=0;i<3;i++)
              oval(i===1?0xb5edff:white,(12-i*1.5)*s,13-i*6,-1,5,15-i*2.7,3.7,-s*(.90+i*.24))
            oval(0xe0f7ff,7*s,6,1,6,9,4,-s*.9)
          }
        },(g,t)=>{
          g.rotation.y=s*(.4+.29*Math.sin(7*t))
          g.rotation.z=s*(.18*Math.sin(7*t))
        })
      }
    }
    function float(amount,frequency=3) {
      ticks.push(t=>root.position.y=amount*(1+Math.sin(t*frequency)))
    }
    function kitten(fox) {
      const fur=fox?0xff7325:white
      if (!fox) {wings(false);float(.028)}
      else {
        joint(-6,10,-9,()=>{
          oval(fur,-8,8,-5,8.2,17,8,.68)
          oval(cream,-15,17,-5,6,9,6,.68)
        },(g,t)=>{g.rotation.y=-.38+.37*Math.sin(t*4.5)})
      }
      oval(fur,0,17,0,13,14,10)
      oval(fox?cream:0xc9e8ff,0,16,6,10,11,6)
      for(const s of pair) {
        oval(fur,s*11.7,17,7,4.3,7.2,4.2,-s*.38)
        oval(fox?brown:white,s*7,5,3,5.5,5,7)
      }
      scarf(fox?teal:0x39c2ef)
      oval(gold,0,23,13,3.15)
      oval(brown,0,22,16,.77)
      head(fur,fox?'fox':'cat',()=>{
        for(const s of pair) {
          cone(fur,s*12.9,14.5,0,.3,8.4,19,-s*.239,0,6)
          cone(fox?ink:pink,s*13,15.5,4.65,.1,5.75,11.7,-s*.239,0,6)
          if(fox) {
            oval(cream,s*11,-5.8,9.2,10,5.55,4.8,s*.31)
            oval(brown,s*8,6.43,15.46,3.3,1.42,1,s*.3)
          }
        }
        if(!fox)badge(gold,-10,8.9,13,4.65,.28)
      },21,16.6,17)
    }
    function ghost() {
      float(.039,3.25)
      cone(0x9fffea,0,17,0,13,16,21)
      for(let i=0;i<7;i++)oval(0x9fffea,12*Math.cos(i*2*pi/7),8,12*Math.sin(i*2*pi/7),5,6,5)
      head(0xc4fff2,'boo',()=>{
        for(const s of pair) {
          oval(white,s*8,-10,13,4.96,6,4,s*.52)
          oval(teal,s*6,6,15.1,3,.94,.9,-s*.4)
        }
        cone(mint,-4,16,1,.5,7,12,.56)
        oval(mint,-8,21,1,3)
        badge(0xff7d3c,12,8,11,4.5)
      },18,17,16,33)
    }
    function wizard() {
      body(0x5742b4,gold,navy,peach)
      cone(violet,0,16,0,8,14.5,22)
      band(gold,0,6,0,14,1.1)
      badge(yellow,0,11,13.5,4.3)
      head(peach,'sage',()=>{
        for(const s of pair) {
          band(ink,s*6.38,0,14.38,4.8,.9,0)
          oval(white,s*6.1,5.02,14.16,5.2,1.4,1.24,s*.29)
          oval(white,s*5,-5,15.2,6.13,2.9,2.8,-s*.27)
        }
        box(ink,0,0,14.9,4,1.35,1.67)
        oval(white,0,-10,6.3,12.4,9.8,9.36)
        for (const s of pair) oval(white,s*9,-8,7.4,3.82,8.83,5.94,s*.38)
        cone(white,0,-15,8.1,8.35,1.81,12)
        cone(navy,0,8,0,20,22,2)
        cone(violet,0,16,0,2,15,21,.27)
        band(gold,0,11.23,0,12.96,1.45)
        badge(yellow,0,12,14,5.5)
        oval(yellow,-3.2,26,0,2.3)
      },17,15,15,38)
      cone(brown,17,23,2,1.65,1.25,43)
      band(gold,17,48,2,5.2,1.27,0)
      badge(yellow,17,48,2,4.85)
    }
    function robot() {
      boots(navy)
      k.box(0x3470d6,0,18,0,22,22,17,3)
      k.box(0xeff6ff,0,18,8,17,15,4,1)
      jewel(cyan,0,18,10,5,6,3)
      for(const s of pair) {
        oval(gold,s*13,22,0,5.4)
        cone(navy,s*15,16,0,3.5,4,12,.2*s)
        oval(0x4277b5,s*16,10,0,5.23)
      }
      joint(0,39,0,()=>{
        k.box(0xecfcff,0,0,0,38,29,28,6)
        k.box(ink,0,0,10,32.25,20.1,12.5,4.95)
        for(const s of pair) {
          oval(cyan,s*6.35,.9,16.23,2.4,4,1.1)
          box(mint,s*6.6,-5,16.42,3.9,.9,1)
          k.box(blue,s*19,0,0,5,16,12,2)
          k.box(gold,s*21,0,0,4,8,9,1)
        }
        stroke(mint,[[-2.35,-3,16.5],[0,-4.28,16.5],[2.35,-3,16.5]],.7)
        cone(navy,3,18.2,0,1.05,1.05,9.1,-.35)
        oval(red,5,23,0,3.54)
      },(g,t)=>{g.rotation.y=.38*Math.sin(t*2);g.rotation.x=-.24;g.rotation.z=.06*Math.cos(t*3)})
    }
    function bunny() {
      body(0xff5b8f,white,red,white)
      k.box(white,0,14.5,10.4,13,12,2,1)
      box(red,0,15,12,7,2,1)
      box(red,0,15,12,2,7,1)
      head(white,'bunny',()=>{
        for(const s of pair) {
          oval(white,s*10,17,-2,5.5,13.75,4.67,-s*.21)
          oval(pink,s*10,18,1,3,10.7,2.2,-s*.21)
        }
        k.box(0xff5d97,0,12,8,19,9,10,2)
        box(white,0,12,13,8,2.3,1)
        box(white,0,12,13,2.3,7,1)
        oval(pink,0,-1.7,15.23,1.26,.91,1)
      },18,15,15,38)
    }
    function fireDrake() {
      float(.032,3.74)
      wings(true)
      oval(0xed4024,0,18,-2,13,17,14)
      oval(yellow,0,18,3,10,15,11)
      boots(ruby)
      for(const s of pair) oval(red,12*s,18,4,5,8,5,-s*.58)
      stroke(0xf9561f,[[0,10,-7],[0,9,-20],[5,11,-27],[9,18,-30]],3)
      jewel(yellow,9,20,-30,4.27,7,4.27)
      head(0xfa551c,'drake',()=>{
        for(const s of pair) {
          cone(yellow,s*10,16,-3,.4,4.45,15,-s*.32)
          cone(ruby,s*18,7,-2,.25,5,13,-s*1.03)
          cone(white,s*6,-11,15,1.7,.21,5)
        }
        oval(gold,0,-5.2,12,11.5,6.26,7.7)
        for(const s of pair) oval(ruby,s*4,-4.1,19.21,1.37,.84,1)
        jewel(yellow,0,9,11.5,2.8,5,2.55)
      },18.7,15.3,15)
    }
    function darkHero() {
      body(navy,violet,ink,0xb4c0ff)
      scarf(violet)
      head(0x433b69,'angry',()=>{
        add(new T.SphereGeometry(18.3,14,7,0,pi*2,0,1.26).scale(1,.94,1),ink,0,0,0)
        band(violet,0,6,0,16.9,1.55)
        oval(ink,0,6,16,14,1.1,7)
        badge(0xff5cca,0,10,16,4.66)
      },17.8,16.3,16.6)
    }
    function king() {
      float(.023)
      cone(ink,0,18,0,11,18,30)
      cone(ruby,0,16,-5,11,20,28)
      band(gold,0,5,0,18,1.44)
      for(const s of pair) {
        oval(violet,14*s,20,0,6,11,6,s*.55)
        oval(ink,19*s,12,3,6)
        jewel(gold,s*12.86,28,1,8,8,6,s*.45)
      }
      jewel(gold,0,23,13,6,8,4)
      jewel(red,0,23,16,4,6,2.5)
      head(ink,'angry',()=>{
        for(const s of pair) {
          cone(violet,s*17,8,0,.1,6.1,24,-s*.69)
          cone(white,s*5,-8,14.15,2,.2,5)
        }
        cone(gold,0,12,0,16,14,8)
        for(let i=0;i<7;++i){
          const a=i*2*pi/7
          jewel(yellow,15*Math.sin(a),17,15*Math.cos(a),5,i===0?12:8,3)
        }
        jewel(ruby,0,16,18.5,3.2,5.2,2.2)
      },20,17,17,42)
    }
    function person(type) {
      const small=type==='kid',trade=type==='merchant',sneak=type==='thief'
      const cloth=sneak?navy:trade?teal:small?yellow:cyan, hair=trade?navy:small?brown:ink
      body(cloth,cream,hair,peach)
      if(sneak) badge(yellow,0,17,11.54,6.27)
      if(trade) {
        k.box(brown,0,18,-11,23,22,12,2.3)
        box(gold,0,18,-16,24,4,3)
        scarf(red)
      }
      head(peach,type,()=>{
        for(const s of pair) {
          oval(peach,s*17,-1,0,3.2,4.13,2.68)
          oval(hair,s*13,6,7,4,8.5,5,s*.32)
          if(trade) oval(brown,s*4.22,-5,15,5.1,1.85,2,-s*.32)
        }
        oval(hair,0,7,-3,18.4,12,16.7)
        oval(hair,-4,10,11,10,4,3,.32)
        if(sneak) {
          oval(violet,0,13,0,18.7,7,17.6)
          oval(0x59248d,0,11,14,19.2,1.5,9)
          oval(violet,0,19,0,2.72)
          for(const s of pair) {
            oval(ink,s*6,0,13.15,8.5,4.53,2.8)
            oval(mint,s*6,0,15.45,2.12,3,1.4)
          }
        } else if(trade){
          cone(gold,0,12,0,12.5,21,3)
          cone(yellow,0,18,0,2,20,10)
          band(ruby,0,16,0,13.75,2)
          badge(red,0,14,19,4.4)
        } else if(small) {
          oval(red,0,13,0,18.7,7,17.6)
          oval(red,0,12,15,15,1.55,9)
          oval(white,0,19,0,2.71)
        }
      },17,15,15,37)
      if(small)root.scale.setScalar(.0087)
    }

    function egg() {
      oval(cream,0,17,0,13,17,13,0,0,14)
      for(let i=0;i<6;i++){
        const a=i*pi/3, offset=1-2*(i%2)
        oval(i%2?gold:0xff5839,12*Math.sin(a),17+4*offset,12*Math.cos(a),3.42,4.4,3.42)
      }
      badge(gold,4,12,12,4)
      ticks.push(t=>root.rotation.z=.083*Math.sin(5*t))
    }
    function crystal() {
      cone(navy,0,4,0,14,17,8)
      band(gold,0,7,0,14.3,1.55)
      for (let i=0;i<6;i++){
        const a=i*pi/3
        jewel(cyan,13*Math.cos(a),12,13*Math.sin(a),3,7.55,3)
      }
      joint(0,32,0,()=>{
        jewel(cyan,0,0,0,14,22,14)
        jewel(0x8cfff9,0,10,0,10,12.42,10)
        band(yellow,0,0,0,15,1.2,1.13)
      },(g,t)=>{g.rotation.y=t*1.55;g.position.y=34+Math.sin(t*3)*3})
    }
    function bomb() {
      oval(ink,0,14,0,14,14,14,0,0,16)
      box(red,0,14,11,18,10,5)
      box(ink,0,14,13,16,8,3)
      for(const x of [-5,1.5,5.5]) box(0xff583c,x,14,15,1.65,5,1.5)
      for(const y of [13,15])box(0xff583c,-1.8,y,15,1.33,1.3,1.3)
      cone(gold,0,28,0,4.56,5,5.75)
      stroke(brown,[[0,29,0],[0,34,0],[5,36,0],[8,34,0]],1.23)
      joint(9,34,0,()=>{
        badge(red,0,0,0,7)
        badge(yellow,0,0,1,5.5,.54)
      },(g,t)=>{g.rotation.z=t*3;g.scale.setScalar(.76+.26*Math.sin(t*14))})
    }
    function clock() {
      for(const s of pair) {
        oval(brown,9*s,5,0,2.8,5.5,2.8,s*.5)
        oval(red,11*s,31,0,7.3,4,4.5,-s*.54)
      }
      cone(gold,0,19,0,15,15,11,0,pi/2,20)
      cone(white,0,19,5,13,13,3,0,pi/2,20)
      for(let i=0;i<12;i++){
        const a=i*pi/6
        box(ink,10.65*Math.sin(a),19+10.65*Math.cos(a),6.8,1.15,i%3?1.68:3,.95,-a)
      }
      box(ink,-2.4,21.5,7.6,1.76,7,1.1,.75)
      joint(0,19,8.6,()=>{
        box(ruby,0,4.8,0,1.25,9.45,1.17)
        oval(red,0,0,0,2)
      },(g,t)=>{g.rotation.z=-t*1.52})
    }
    function sausage() {
      cone(cream,0,17,0,.81,.81,34)
      stroke(ruby,[[0,16,0],[-3,23,0],[-3,32,0],[1,38,0]],5.56)
      for(const [x,y] of [[0,16],[1,38]]) oval(ruby,x,y,0,5.54)
      for(let j=0;j<4;j++) {
        const x=-2.22+.29*(j-1.5)**2
        stroke(gold,[[x-3,j*4+21,4.34],[x,j*4+22,5.3],[x+2,j*4+23,4.1]],.84)
      }
    }
    function chicken() {
      cone(white,0,8,0,5,9,16,0,0,8)
      cone(red,0,11,0,6,7.5,5,0,0,8)
      for(const s of [-1,0,1]) {
        const y=s?21:26
        oval(gold,7*s,y,0,6.85,9.33,7.35,-s*.48)
        for(const x of [-2.3,2.3]) oval(brown,s*7+x,y+1.65,6.6,1.15,1.55,1.43)
        oval(mint,s*7+1,y+4,6.1,1.9,1,.84,-s*.7)
      }
      badge(yellow,0,11,7.1,4.63)
    }
    function juice() {
      cone(red,0,12,0,10,7,24)
      cone(mint,0,2,0,8,7,4)
      cone(white,0,23,0,11,11,2.6)
      cone(teal,-4,31,0,1.18,1.18,18,.3)
      for(const x of [-4,0,4]) oval(ink,x,10+(x?0:5),x?7.4:9.1,1,1.84,.91,.14*x)
      cone(0x14865a,6,29,4,7,7,2.5,0,pi/2)
      cone(pink,6,29,5,5.7,5.7,1.33,0,pi/2)
      for(const x of [4,8])oval(ink,x,29,5.88,.69,1,.55)
    }
    function ring() {
      band(gold,0,69,0,64,4.6,0)
      band(yellow,0,69,0,60.3,1.95,0)
      for(let i=0;i<8;++i) {
        const a=i*pi/4
        jewel(mint,64*Math.cos(a),69+64*Math.sin(a),0,6,8,6,a)
      }
    }
    function flag() {
      cone(navy,0,3,0,9,13,6)
      band(gold,0,5,0,9,1)
      cone(cream,0,39,0,1.8,1.8,70)
      oval(gold,0,74,0,3.74)
      joint(0,58,0,()=>{
        box(red,16,0,0,32,21,1.65)
        box(ruby,35,6,0,13,8,1.4,.48)
        box(ruby,35,-6,0,13,8,1.4,-.48)
        for(const s of pair)badge(yellow,15,0,1.6*s-.42,9)
      },(g,t)=>{g.rotation.y=.2*Math.sin(4*t)})
    }
    function chest() {
      k.box(brown,0,10,0,34,20,23,2)
      k.box(ruby,0,22,0,34,12,23,4.32)
      for(const s of pair) {
        box(gold,s*12,14,0,3,28,24)
        box(ink,s*7.23,18,12.3,3,8,1,-s*.4)
      }
      for(const y of [2,12,26])box(gold,0,y,0,35,3,24.3)
      jewel(yellow,0,13,13,6,6.25,3.4)
      jewel(teal,0,13,16,3.4,3.7,2)
    }
    function sprite() {
      wings(false)
      float(.045)
      cone(teal,0,16,0,5,13,22)
      for (let i=0;i<7;i++) {
        const a=2*pi*i/7
        oval(mint,10*Math.sin(a),10,10*Math.cos(a),4.64,8,4.64)
      }
      for (const s of pair) oval(cream,s*10,20,0,3.85,6.72,4,s*.61)
      head(cream,'sprite',()=>{
        oval(0x45c167,0,5,-3,19.7,15,17)
        for(const s of pair) {
          oval(0x66ed68,s*8,11,10,6.83,10,5.71,s*.89)
          cone(cream,s*16,2,0,.3,4.42,13.72,-s*1.05)
        }
        for(let i=0;i<5;i++)oval(white,10+4*Math.cos(i*pi*.4),9+4*Math.sin(i*pi*.4),15.53,2.8)
        oval(gold,10,9,17.52,3)
        oval(0x59cc2d,-3,22,-1,5.2,9.2,3.6,.75)
        oval(0x2aba84,5,23,-1,4.72,10.6,3.16,-.6)
      },17,14.71,14.9,37)
    }
    function tablet() {
      k.box(0xc79254,0,4,0,41,8,25,2)
      k.box(0xe0b478,0,25,0,33,42,17,4)
      k.box(0x67412d,0,26,8,25,28,4,1)
      box(yellow,0,37,11,14,2,1)
      for(const s of pair) box(gold,s*7,15,11,6,2,1)
      jewel(mint,0,26,11,8,9,3)
      oval(yellow,0,26,13.74,3,3,1)
    }
    function lever() {
      k.box(navy,0,8,0,31,16,21,2)
      k.box(yellow,0,17,0,28,4,19,1)
      box(ink,0,19,0,24,1,6)
      for(const s of pair)box(gold,s*10,8,10.54,3,9,1,-.41)
      cone(cream,5,30,0,1.7,1.7,24,-.364)
      oval(red,9.72,42,0,7.55)
      band(ruby,9.72,42,0,7.4,.83)
    }
    function seal() {
      cone(navy,0,5,0,19,23,10)
      band(gold,0,9,0,19,1.34)
      band(violet,0,36,0,23,3,0)
      band(yellow,0,36,0,21,1.13,0)
      joint(0,36,0,()=>{
        jewel(pink,0,0,0,12.52,18.4,12.52)
        for(const s of pair) band(gold,0,0,0,16,.9,1.2*s)
      },(g,t)=>{g.rotation.y=t*1.5})
    }
    function cage() {
      for(const y of [2,77]){
        cone(navy,0,y,0,31,31,4)
        band(gold,0,y,0,31,1.22)
      }
      for(let i=0;i<10;i++) {
        const a=(i+.5)*pi/5
        cone(0x454874,30*Math.sin(a),39,30*Math.cos(a),1.14,1.14,75)
      }
      k.box(gold,0,29,30,20,13,4,1.5)
      oval(ink,0,30,32.6,2.21,2.24,.74)
      box(ink,0,27,32.69,1.92,5,1)
      band(gold,0,82,0,5,1.61,0)
    }
    function valve() {
      k.box(teal,0,4,0,35,8,23,2)
      cone(navy,0,20,0,7,9,29)
      band(cyan,0,15,0,8,1)
      cone(white,0,26,5,6,6,9,0,pi/2)
      band(red,0,26,12,16,2.4,0)
      for(const a of [0,pi/3,pi*2/3])box(ruby,0,26,12,30,2.3,2.2,a)
      cone(yellow,0,26,14,4.3,4.3,3,0,pi/2,6)
      for(const side of pair) {
        joint(side*12,20,-1,()=>{oval(mint,0,0,0,3.34)},(g,t)=>{
          const v=(t*.72+side*.25+1)%1
          g.position.y=15+38*v
          g.position.x=side*(9+13*v)
          g.scale.setScalar(Math.sin(pi*v))
        })
      }
    }
    function printer() {
      k.box(navy,0,9,0,42,18,29,3)
      k.box(white,0,21,0,44,14,30,3)
      box(ink,0,28,3,32,2,5)
      box(white,0,31,3,25,17,2)
      for(let i=0;i<3;i++)box(blue,0,32+2.4*i,4,18,.92,.92)
      box(ink,0,12,15,31,6,3)
      box(cream,0,12,19,26,1.5,13)
      oval(mint,16,22,14.65,2)
      box(cyan,0,22,15,19,6,1)
    }
    const build={
      snow:()=>kitten(false),boo:ghost,sage:wizard,bolt:robot,nurse:bunny,fox:()=>kitten(true),
      drake:fireDrake,shadow:darkHero,king,citizen:()=>person(kind),kid:()=>person(kind),merchant:()=>person(kind),
      egg,crystal,bomb,clock,sausage,chicken,juice,ring,flag,chest,
      sprite,tablet,lever,seal,cage,valve,printer,thief:()=>person(kind)
    }
    if (!Object.hasOwn(build,kind)) throw new Error('Unknown quest character '+kind)
    batch(root,build[kind])
    parent.traverse(node=>{
      node.userData.noCollider=true
      if (!node.isMesh) return
      node.castShadow=false
      node.raycast=()=>{}
    })
    parent.userData.animate(0)
    return parent
  }
  window.RunCast={make}
})()
