// Only live teammates collide. Keep them out of the static stage geometry
// and the blaster raycast so the same routes and shots work solo and online.
(()=>{
  "use strict";
  const colors=["#5df4cc","#ffce65","#bfa5ff","#72d7ff"];
  const MOVING=1,AIR=2,CLIMB=4,DOWN=8,OUT=16,PUSH=32;
  const diameter=.46,spacing=.47;
  // A vertical capsule lets a jump clear a teammate's head.
  function clearance(dy){
    const cap=Math.max(0,Math.abs(dy)-(BODY_HEIGHT*1.55-diameter));
    return cap>=diameter?0:Math.sqrt(diameter*diameter-cap*cap);
  }
  // Use the same seat order on each device, including when four friends
  // launch together before we have received the first motion packet.
  const sites=[[0,0],[-1,0],[1,0],[0,1],[0,-1],[-1,1],[1,1],[-1,-1],[1,-1],
    [-2,0],[2,0],[0,2],[0,-2],[-2,-1],[2,-1],[-2,1],[2,1],[-1,2],[1,2],[-1,-2],[1,-2]];
  function place(r,room,friends){
    const [x,y,z]=r.checkpoint;
    const seat=room.people.findIndex(p=>p.id===room.me);
    const spots=[];
    // Run the game's precise wall test on the real player, restoring the
    // step-up state between probes. This runs only at start and respawn.
    const {grounded,vy}=G;
    for(const [dx,dz] of sites){
      const a=x+dx*spacing,b=z+dz*spacing;
      if(Math.abs(supportHeight(a,b,y+.025,true)-y)>.025||overheadCeiling(a,b,y)<y)continue;
      playerPos.set(a,y,b);
      collide(playerPos,WALK_RADIUS,y);
      G.grounded=grounded;G.vy=vy;
      if(Math.hypot(a-playerPos.x,y-playerPos.y,b-playerPos.z)>.001)continue;
      const onItem=r.ammoSpots.some(([u,v,w])=>Math.abs(y-v)<=1&&Math.hypot(a-u,b-w)<=.52)
        ||r.markers.some(([u,v,w])=>Math.abs(y+.4-v)<=1&&Math.hypot(a-u,b-w)<=.52);
      spots.push({a,b,onItem});
    }
    spots.sort((a,b)=>a.onItem-b.onItem);
    const available=s=>s&&(!friends||friends.free(s.a,y,s.b));
    const pick=available(spots[seat])?spots[seat]:spots.find(available)||spots[seat]||spots[0];
    playerPos.set(pick?.a??x,y,pick?.b??z);
  }

  function makeTag(color){
    const canvas=document.createElement("canvas");
    canvas.width=320;canvas.height=64;
    const ctx=canvas.getContext("2d"),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({
      map,transparent:true,depthWrite:false,sizeAttenuation:false,toneMapped:false
    }));
    sprite.center.y=0;
    function draw(name,lives){
      const letters=Array.from(name);
      const title=letters.length>6?letters.slice(0,5).join("")+"…":name;
      ctx.clearRect(0,0,320,64);
      ctx.font="bold 36px sans-serif";
      const w=Math.min(206,ctx.measureText(title).width),left=(320-w-106)/2;
      ctx.fillStyle="rgba(9,20,49,.92)";
      ctx.beginPath();ctx.roundRect(left,4,w+106,56,26);ctx.fill();
      ctx.lineWidth=3;ctx.strokeStyle=color;ctx.stroke();
      ctx.textBaseline="middle";
      ctx.fillStyle="white";ctx.fillText(title,left+16,34,w);
      ctx.fillStyle=color;ctx.fillText(lives+"命",left+27+w,34,66);
      map.needsUpdate=true;
    }
    // Sprite geometry is shared by THREE. Only our own canvas and material
    // belong to this session.
    return {sprite,draw,dispose(){map.dispose();sprite.material.dispose()}};
  }

  function create({root,people,me,coverLimit}){
    const peers=new Map();
    const size=HIDDEN_SCALE*1.55;
    const axis=new THREE.Vector3(),offset=new THREE.Vector3(),aim=new THREE.Vector3();
    const pitch=new THREE.Euler(0,0,0,"YXZ"),rotation=new THREE.Quaternion();
    let time=0,disposed=false;

    function add(person,color){
      const kid=makeKid({skin:0xffffff,body:0xffffff,pants:0xffffff,scale:size});
      const gun=HomeRunArt.blaster(),bolt=HomeRunArt.waterBolt(),tag=makeTag(color);
      const g=kid.group;
      g.name="run-friend-"+person.id;
      kid.armL.add(gun);
      gun.position.y=-.49;
      const materials=new Set(),owned=new Set();
      // These meshes were constructed specifically for this runner. Do not
      // traverse the rest of the course or release any station material.
      for(const model of [g,bolt])model.traverse(o=>{
        if(!o.isMesh)return;
        o.castShadow=false;
        owned.add(o.geometry);owned.add(o.material);
        if(model===g)materials.add(o.material);
      });
      const ring=new THREE.Mesh(new THREE.RingGeometry(.16,.19,24),
        new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
      ring.rotation.x=-Math.PI/2;
      owned.add(ring.geometry);owned.add(ring.material);
      g.visible=bolt.visible=tag.sprite.visible=ring.visible=false;
      root.add(g,ring,tag.sprite,bolt);
      return {kid,gun,bolt,tag,ring,materials,owned,name:"",lives:-1,flags:0,seen:false,
        walk:0,face:0,at:0,fired:-1,opacity:1,remaining:0,
        target:new THREE.Vector3(),direction:new THREE.Vector3(),arm:new THREE.Quaternion()};
    }
    function remove(key,p){
      root.remove(p.kid.group,p.bolt,p.tag.sprite,p.ring);
      for(const item of p.owned)item.dispose();
      p.tag.dispose();peers.delete(key);
    }
    function roster(list){
      if(disposed)return;
      const ids=new Set();
      for(const [i,person] of list.entries()){
        if(person.id===me||ids.size>=3)continue;
        ids.add(person.id);
        let p=peers.get(person.id);
        if(!p)peers.set(person.id,p=add(person,colors[i%colors.length]));
        const name=String(person.name||"隊友");
        if(name!==p.name){
          p.name=name;
          if(p.seen)p.tag.draw(name,p.lives);
        }
      }
      for(const [id,p] of peers)if(!ids.has(id))remove(id,p);
    }
    function move(id,pose){
      const p=peers.get(id);
      if(!p||!Array.isArray(pose)||pose.length<6)return;
      for(let i=0;i<6;i++)if(!Number.isFinite(pose[i]))return;
      const [x,y,z,face,flags,lives]=pose;
      const group=p.kid.group;
      p.target.set(x,y,z);
      p.face=face%(Math.PI*2);
      // A respawn must not look like sliding through the whole course.
      if(!p.seen||(p.flags&(DOWN|OUT))||p.target.distanceToSquared(group.position)>6.25){
        group.position.copy(p.target);group.rotation.y=p.face;
      }
      p.flags=flags;p.at=time;p.seen=true;
      if(lives!==p.lives){p.lives=lives;p.tag.draw(p.name,lives)}
    }
    function position(id){
      const p=peers.get(id);
      return p?.seen&&!(p.flags&(DOWN|OUT))?p.kid.group.position:null;
    }
    function shoot(id,from,dir){
      const p=peers.get(id);
      if(!p||!Array.isArray(from)||!Array.isArray(dir)||from.length!==3||dir.length!==3||
         !from.every(Number.isFinite)||!dir.every(Number.isFinite))return;
      p.direction.fromArray(dir).normalize();
      const b=p.bolt;
      b.position.fromArray(from);b.lookAt(aim.copy(b.position).add(p.direction));
      // The shot can arrive before the next movement snapshot.
      p.fireYaw=Math.atan2(p.direction.x,p.direction.z);
      p.firePitch=-Math.asin(Math.max(-1,Math.min(1,p.direction.y)));
      p.remaining=coverLimit?coverLimit(b.position,p.direction,8):8;
      b.visible=p.remaining>.001;p.fired=time;
    }

    function poseKid(p,dt){
      const k=p.kid,g=k.group,gun=p.gun;
      const moving=!!(p.flags&MOVING)&&time-p.at<.4;
      if(moving)p.walk+=dt*11;
      const elapsed=time-p.fired,firing=elapsed<HomeRunArt.fireHold;
      k.climbing=!!(p.flags&CLIMB);
      k.jumping=k.climbing||!!(p.flags&AIR);
      // Store the gun on the back before the game measures a climbing pose.
      if(k.climbing&&!firing&&gun.parent!==g)g.add(gun);
      k.armL.quaternion.copy(p.arm);
      animateKid(k,moving&&!k.climbing,p.walk,dt,0,null);
      p.arm.copy(k.armL.quaternion);
      if(firing){
        if(gun.parent!==k.armL)k.armL.add(gun);
        const kick=Math.max(0,1-elapsed/.155)**2*Math.min(1,elapsed/.035);
        HomeRunArt.firePose(k,gun,p.firePitch,kick);
      }else if(k.climbing){
        gun.position.set(.17,.58,k.body.position.z-.32);
        gun.rotation.set(0,-Math.PI/2,-.75,"ZXY");
      }else{
        if(gun.parent!==k.armL)k.armL.add(gun);
        k.armL.rotation.set(-1.11,0,-.47);
        gun.position.set(0,-.49,0);
        pitch.set(-.08,-.28,0,"YXZ");
        gun.quaternion.copy(k.armL.quaternion).invert().multiply(rotation.setFromEuler(pitch));
      }
    }
    const previous=playerPos.clone();
    function active(p){
      return p.seen&&!(p.flags&(DOWN|OUT))&&time-p.at<2.4;
    }
    function free(x,y,z){
      for(const p of peers.values()){
        if(!active(p))continue;
        const q=p.target;
        if(Math.hypot(x-q.x,z-q.z)<clearance(y-q.y))return false;
      }
      return true;
    }
    // Resolve against the last real pose, not the smoothed mesh (which
    // trails a moving player). Bits 5–7 of the existing movement flags
    // signal sustained pressure and the other player's roster seat.
    function separate(dt,people,r){
      const pos=playerPos;
      if(r.waiting||r.fallen||r.loss||r.pole){
        previous.copy(pos);return 0;
      }
      const vx=pos.x-previous.x,vz=pos.z-previous.z;
      let flags=0,best=0;
      for(let pass=0;pass<3;pass++){
        let moved=false;
        for(const [id,p] of peers){
          if(!active(p))continue;
          const q=p.target,dx=pos.x-q.x,dz=pos.z-q.z;
          if(Math.abs(dx)>.56||Math.abs(dz)>.56)continue;
          const gap=clearance(pos.y-q.y);
          if(!gap)continue;
          const distance=Math.hypot(dx,dz);
          const nx=distance>.0001?dx/distance:(me<id?-1:1),nz=distance>.0001?dz/distance:0;
          const into=-(vx*nx+vz*nz);
          const pressing=into>.0001&&into<.22&&distance<gap+.002;
          if(pressing&&into>best){
            const seat=people.findIndex(person=>person.id===id);
            if(seat>=0){flags=PUSH|(seat<<6);best=into}
          }
          // Remote players can push an idle runner. Bound the response to
          // a few cm and expire it quickly when a phone stops reporting.
          const pushed=!pressing&&(p.flags&PUSH)&&people[p.flags>>6]?.id===me&&time-p.at<.24;
          const overlap=gap+(pushed ? .065 : 0)-distance;
          if(overlap<.0001)continue;
          let ax=nx,az=nz;
          if(G.climb){
            // Slide along the wall, never through it or away from it.
            const dot=nx*G.climbNX+nz*G.climbNZ;
            ax-=dot*G.climbNX;az-=dot*G.climbNZ;
            if(ax*ax+az*az<.001){
              ax=(me<id?-1:1)*G.climbNZ;az=(me<id?1:-1)*G.climbNX;
            }
          }
          const x=pos.x,z=pos.z;
          const shift=Math.min(overlap,.105+dt*2);
          movePlayerBy(ax*shift,az*shift,G.climb?G.climbBox:null);
          if(G.climb)snapClimbContact();
          if(Math.abs(x-pos.x)+Math.abs(z-pos.z)>.00001)moved=true;
        }
        if(!moved||peers.size===1)break;
      }
      previous.copy(pos);
      player.group.position.copy(pos);
      return flags;
    }
    // Interpolated positions can cross even when both phones solved their
    // own contacts. Separate the three replicas too, including in spectator
    // view. This never writes back into a received pose or player physics.
    const visible=[];
    function apart(a,b,split){
      const dx=a.x-b.x,dz=a.z-b.z;
      if(Math.abs(dx)>=diameter||Math.abs(dz)>=diameter)return false;
      const d=Math.hypot(dx,dz),gap=clearance(a.y-b.y);
      if(gap-d<.0001)return false;
      const step=(gap-d)*(split ? .5 : 1);
      const x=(d>.0001?dx/d:1)*step,z=(d>.0001?dz/d:0)*step;
      a.x+=x;a.z+=z;
      if(split){b.x-=x;b.z-=z}
      return true;
    }
    function interpolate(blend,r){
      visible.length=0;
      for(const p of peers.values()){
        if(!p.seen||(p.flags&(DOWN|OUT)))continue;
        visible.push(p.kid.group.position.lerp(p.target,blend));
      }
      for(let pass=0;pass<6;pass++){
        let touched=false;
        for(let i=0;i<visible.length;i++){
          for(let j=0;j<i;j++)if(apart(visible[i],visible[j],true))touched=true;
        }
        if(!r.fallen&&!r.loss&&!r.pole){
          for(const v of visible)if(apart(v,playerPos,false))touched=true;
        }
        if(!touched||visible.length<2)break;
      }
    }
    function tick(dt,r){
      if(disposed)return;
      time+=dt;
      interpolate(1-Math.exp(-dt*22),r);
      const labelPx=Math.max(18,Math.min(21,innerWidth*.053));
      const labelSize=2*Math.tan(camera.fov*Math.PI/360)*labelPx/innerHeight;
      axis.subVectors(camera.position,playerPos);axis.y-=.35;
      const length2=axis.lengthSq()||1;
      let seat=0;
      for(const p of peers.values()){
        const index=seat++;
        const g=p.kid.group,label=p.tag.sprite;
        if(p.bolt.visible){
          const step=Math.min(p.remaining,48*dt);
          p.bolt.position.addScaledVector(p.direction,step);
          p.remaining-=step;
          if(p.remaining<=0)p.bolt.visible=false;
        }
        if(!p.seen||(p.flags&(DOWN|OUT))){
          g.visible=label.visible=p.ring.visible=false;
          continue;
        }
        if(time-p.fired<HomeRunArt.fireHold)g.rotation.y=p.fireYaw;
        else faceTowards(g,p.face,dt,16);
        // Fade only a runner in the local player's space or line of sight.
        offset.subVectors(g.position,playerPos);
        const near=player.group.visible&&offset.lengthSq()<.62*.62;
        offset.addScaledVector(axis,-Math.min(1,Math.max(0,offset.dot(axis)/length2)));
        const alpha=player.group.visible?Math.min(1,Math.max(0,(offset.length()-.13)/.48)):1;
        g.visible=alpha>.02;
        // Keep names legible during close contact and respawns.
        label.visible=near||(alpha>.55&&camera.position.distanceToSquared(g.position)<22*22);
        label.position.copy(near?playerPos:g.position);label.position.y+=.84;
        if(near)label.center.set(index%2?-.22:1.22,index<2?.55:1.63);
        else label.center.set(.5,0);
        label.scale.set(labelSize*5,labelSize,1);
        p.ring.visible=g.visible&&!(p.flags&(AIR|CLIMB));
        if(!g.visible)continue;
        if(alpha!==p.opacity){
          for(const mat of p.materials){
            if((alpha<1)!==mat.transparent){
              mat.transparent=alpha<1;mat.depthWrite=alpha===1;mat.needsUpdate=true;
            }
            mat.opacity=alpha;
          }
          p.opacity=alpha;
        }
        poseKid(p,dt);
        p.ring.position.copy(g.position);p.ring.position.y+=.018;
        p.ring.material.opacity=.85*alpha;
      }
    }
    function dispose(){
      disposed=true;
      for(const [id,p] of peers)remove(id,p);
    }
    roster(people);
    return {move,shoot,roster,position,free,separate,tick,dispose};
  }
  window.RunFriends={create,place};
})();
