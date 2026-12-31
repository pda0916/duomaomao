// Explore independently. Team contact and the shared camera are only for
// the classic courses. Keep every teammate out of the blaster raycast.
(()=>{
  "use strict";
  const colors=["#5df4cc","#ffce65","#bfa5ff","#72d7ff"];
  const MOVING=1,AIR=2,CLIMB=4,DOWN=8,OUT=16,PUSH=32;
  const diameter=.46,spacing=.47,reach=4.2;
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  function movingDeck(r,x,y,z){
    const on=s=>Math.abs(y-s.box.maxY)<.08&&x>=s.box.minX-.18&&x<=s.box.maxX+.18&&
      z>=s.box.minZ-.18&&z<=s.box.maxZ+.18;
    return r.slides.some(on)||r.decks?.some(on);
  }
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
    const anchor=!r.explore&&friends?.rejoin(r);
    const [x,y,z]=anchor||r.checkpoint;
    const seat=room.people.findIndex(p=>p.id===room.me);
    const spots=[];
    // Run the game's precise wall test on the real player, restoring the
    // step-up state between probes. This runs only at start and respawn.
    const {grounded,vy}=G;
    for(const [dx,dz] of sites){
      const a=x+dx*spacing,b=z+dz*spacing;
      if(Math.abs(supportHeight(a,b,y+.025,true)-y)>.025||overheadCeiling(a,b,y)<y||
        (anchor&&movingDeck(r,a,y,b)))continue;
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
    r.regrouped=!!anchor;
    r.waitForTeam=0;
    r.freeFlight=true;
  }

  function makeTag(color,invincible){
    const canvas=document.createElement("canvas");
    canvas.width=320;canvas.height=64;
    const ctx=canvas.getContext("2d"),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({
      map,transparent:true,depthWrite:false,depthTest:false,sizeAttenuation:false,toneMapped:false
    }));
    sprite.renderOrder=12;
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
      ctx.fillStyle=color;ctx.fillText(invincible?"無敵":lives+"命",left+27+w,34,66);
      map.needsUpdate=true;
    }
    // Sprite geometry is shared by THREE. Only our own canvas and material
    // belong to this session.
    return {sprite,draw,dispose(){map.dispose();sprite.material.dispose()}};
  }

  function create({root,people,me,coverLimit,explore=false}){
    const peers=new Map();
    const size=HIDDEN_SCALE*(explore?1:1.55);
    const axis=new THREE.Vector3(),offset=new THREE.Vector3(),aim=new THREE.Vector3();
    const pitch=new THREE.Euler(0,0,0,"YXZ"),rotation=new THREE.Quaternion();
    let time=0,disposed=false;

    function add(person,color){
      const paintSet=makePaintSet(256);
      const kid=makeKid({skin:0xffffff,body:0xffffff,pants:0xffffff,scale:size,paintSet});
      const gun=HomeRunArt.blaster(),bolt=HomeRunArt.waterBolt(),tag=makeTag(color,person.hero===3);
      const g=kid.group;
      g.name="run-friend-"+person.id;
      // The roster locks at start. Attach once so both fading and disposal
      // include the headgear without changing moves or hit volumes.
      const gear=HomeRunArt.heroGear(kid,person.hero??0);
      gear.userData.setHat(false);
      const suit=HomeRunArt.heroSuit(kid,person.hero??0);
      kid.armL.add(gun);
      gun.position.y=-.49;
      const materials=new Set(),owned=new Set();
      for(const part of Object.values(paintSet))owned.add(part.tex);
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
      return {kid,gun,bolt,tag,ring,materials,owned,gear,suit,paintSet,name:"",lives:-1,flags:0,seen:false,
        walk:0,face:0,at:0,fired:-1,opacity:1,remaining:0,
        target:new THREE.Vector3(),direction:new THREE.Vector3(),arm:new THREE.Quaternion()};
    }
    function remove(key,p){
      root.remove(p.kid.group,p.bolt,p.tag.sprite,p.ring);
      for(const part of Object.values(p.paintSet))part.pending=null;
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
        p.pet=Number.isInteger(person.pet)&&person.pet>=0&&person.pet<=6?person.pet:-1;
        // A drawing can arrive after the first pose. Keep this runner's
        // animation, aim, fade and material instances through the update.
        if(p.art!==person.art){
          p.art=person.art;
          p.gear.userData.setHat(!!p.art?.hat);
          p.suit.usePaint(!!p.art);
          resetPaintSet(p.paintSet);
          if(p.art)for(const k of Object.keys(p.paintSet))applyStudioPaint(p.paintSet,k,p.art);
        }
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
      if(!(flags&(AIR|CLIMB|DOWN|OUT)))(p.ground??=new THREE.Vector3()).copy(p.target);
      p.face=face%(Math.PI*2);
      if(explore)p.gun.visible=!!(flags&32);
      // A respawn must not look like sliding through the whole course.
      if(!p.seen||(p.flags&(DOWN|OUT))||p.target.distanceToSquared(group.position)>6.25){
        group.position.copy(p.target);group.rotation.y=p.face;
      }
      p.flags=flags;p.at=time;p.seen=true;
      if(lives!==p.lives){p.lives=lives;p.tag.draw(p.name,lives)}
    }
    function position(id){
      const p=peers.get(id);
      return p&&active(p)?p.kid.group.position:null;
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
      if(moving&&!G.mpFound&&G.phase==="play"&&player.group.visible)
        window.DetailAudio?.footsteps?.(g.position,!k.jumping);
      // Store the gun on the back before the game measures a climbing pose.
      if(k.climbing&&!firing&&gun.parent!==g)g.add(gun);
      k.armL.quaternion.copy(p.arm);
      animateKid(k,moving&&!k.climbing,p.walk,dt,0,null);
      p.arm.copy(k.armL.quaternion);
      if(explore&&!gun.visible)return;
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
    function visitPets(visit){
      for(const [id,p] of peers){
        if(p.pet>=0&&p.kid.group.visible&&active(p))visit(id,p.pet,p.kid.group);
      }
    }
    // Only limit voluntary steps that increase the separation. Do not
    // move either runner to a network position or cancel vertical physics.
    function step(r,dx,dz,ignore){
      if(r.explore||r.flagFlight||r.onTimer||(!G.grounded&&!G.climb&&r.freeFlight)){
        movePlayerBy(dx,dz,ignore);return 1;
      }
      let fraction=1;
      for(const p of peers.values()){
        if(!active(p))continue;
        const x=playerPos.x-p.target.x,z=playerPos.z-p.target.z;
        const old=Math.hypot(x,z),next=Math.hypot(x+dx,z+dz);
        if(next<=old||next<=reach)continue;
        // A sideways step along the limit is an arc. Follow it instead
        // of locking the stick when a runner turns at a platform corner.
        if(old>=reach-.01&&next-old<Math.hypot(dx,dz)*.12&&!G.climb){
          const scale=old/next;
          dx=(x+dx)*scale-x;dz=(z+dz)*scale-z;
          continue;
        }
        // A fraction of a collision-tested step, never a pull off a ledge.
        fraction=Math.min(fraction,Math.max(0,(reach-old)/(next-old)));
      }
      if(fraction<1)r.waitForTeam=r.time+.4;
      if(fraction>0)movePlayerBy(dx*fraction,dz*fraction,ignore);
      return fraction;
    }
    const lastGround=playerPos.clone();
    function rejoin(r){
      // Checkpoints can be many platforms apart. Only a respawning player
      // may relocate, and only to a real, stationary landing.
      const checkpoint=offset.fromArray(r.checkpoint);
      let best=null,score=Infinity,span=0;
      for(const p of peers.values()){
        if(!active(p))continue;
        span=Math.max(span,gap(checkpoint,p.target));
        if(p.ground)consider(p.ground);
      }
      if(span<=reach)return null;
      consider(lastGround);
      function consider(pos){
        const {x,y,z}=pos;
        if(y<(r.native ? .1 : .34)||movingDeck(r,x,y,z)||
          Math.abs(supportHeight(x,z,y+.025,true)-y)>.025||overheadCeiling(x,z,y)<y)return;
        let far=0;
        for(const p of peers.values())if(active(p))far=Math.max(far,gap(pos,p.target));
        if(far<score){score=far;best=pos}
      }
      return best&&score<span?best.toArray():null;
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
        if(!active(p))continue;
        visible.push(p.kid.group.position.lerp(p.target,blend));
      }
      if(r.explore)return;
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
      if(!r.explore&&(G.grounded||G.climb)&&!r.loss&&!r.fallen&&!r.waiting){
        // A jump begun together always gets its complete flight. Jumping
        // again while held at the boundary cannot bypass the limit.
        r.freeFlight=true;
        if(!r.onTimer)for(const p of peers.values())if(active(p)&&gap(playerPos,p.target)>=reach-.05)r.freeFlight=false;
        if(!G.climb&&!movingDeck(r,playerPos.x,playerPos.y,playerPos.z))lastGround.copy(playerPos);
      }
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
        if(!active(p)){
          g.visible=label.visible=p.ring.visible=false;
          continue;
        }
        if(time-p.fired<HomeRunArt.fireHold)g.rotation.y=p.fireYaw;
        else faceTowards(g,p.face,dt,16);
        // Fade only a runner in the local player's space or line of sight.
        offset.subVectors(g.position,playerPos);
        const near=player.group.visible&&offset.lengthSq()<.62*.62;
        offset.addScaledVector(axis,-Math.min(1,Math.max(0,offset.dot(axis)/length2)));
        const alpha=player.group.visible?Math.min(1,Math.max(.32,(offset.length()-.13)/.48)):1;
        g.visible=true;
        // Keep names legible during close contact and respawns.
        label.visible=!explore||g.position.distanceToSquared(camera.position)<90;
        label.position.copy(near?playerPos:g.position);label.position.y+=explore ? .56 : .84;
        if(near)label.center.set(index%2?-.22:1.22,index<2?.55:1.63);
        else label.center.set(.5,0);
        // The sprite ignores distance, so these are already screen pixels.
        label.scale.set(labelSize*5,labelSize,1);
        p.ring.visible=g.visible&&!(p.flags&(AIR|CLIMB));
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
    // Fit the runner capsules to the phone's actual perspective, after
    // the normal look/zoom and room bounds. Keep each player's own yaw.
    const points=Array.from({length:4},()=>new THREE.Vector3());
    const inverse=new THREE.Quaternion(),back=new THREE.Vector3();
    let pan=0,lift=0,pull=0;
    function frameView(dt,watching=false,low=.16,high=20){
      if(explore)return;
      let count=0;
      if(!watching)points[count++].copy(playerPos);
      for(const p of peers.values())if(active(p))points[count++].copy(p.kid.group.position);
      if(count<2){pan=lift=pull=0;return}
      inverse.copy(camera.quaternion).invert();
      let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,depth=0;
      for(let i=0;i<count;i++){
        const v=points[i];v.y+=.37;
        v.sub(camera.position).applyQuaternion(inverse);
        depth-=v.z/count;
        left=Math.min(left,v.x);right=Math.max(right,v.x);
        bottom=Math.min(bottom,v.y);top=Math.max(top,v.y);
      }
      const ease=1-Math.exp(-10*dt);
      pan+=((left+right)*.5-pan)*ease;
      lift+=((bottom+top)*.5-lift)*ease;
      // Reserve the timer, two thumbs and some room above the name tags.
      // Calculate the distance for each depth, not just the midpoint.
      const tan=Math.tan(camera.fov*Math.PI/360);
      const w=tan*camera.aspect*.84,h=tan*.48;
      let need=0;
      for(let i=0;i<count;i++){
        const v=points[i];
        need=Math.max(need,v.z+.38+Math.max((Math.abs(v.x-pan)+.30)/w,(Math.abs(v.y-lift)+.53)/h));
      }
      // Zoom out immediately at the edge, ease back as the team regroups.
      pull=Math.max(need,pull+(need-pull)*(1-Math.exp(-5*dt)));
      camera.translateX(pan);camera.translateY(lift);camera.translateZ(pull);
      // Looking upward while zooming out can place the lens under the
      // stage. Pivot about the team and refit at the nearest legal height.
      const limit=Math.min(high,Math.max(low,camera.position.y));
      if(limit===camera.position.y)return;
      let distance=Math.max(1,depth+pull);
      const angle=Math.asin(back.set(0,0,1).applyQuaternion(camera.quaternion).y);
      camera.translateZ(-distance);
      const rise=limit-camera.position.y;
      distance=Math.max(distance,Math.abs(rise)+.01);
      let turn;
      for(let n=0;n<4;n++){
        turn=angle-Math.asin(rise/distance);
        const c=Math.cos(turn),s=Math.sin(turn);
        let fit=distance;
        for(let i=0;i<count;i++){
          const v=points[i],y=v.y-lift,z=v.z+depth;
          fit=Math.max(fit,z*c-y*s+.38+Math.max((Math.abs(v.x-pan)+.30)/w,(Math.abs(y*c+z*s)+.53)/h));
        }
        if(fit===distance||n===3)break;
        distance=fit+.05;
      }
      camera.rotateX(turn);camera.translateZ(distance);
    }
    function dispose(){
      disposed=true;
      for(const [id,p] of peers)remove(id,p);
    }
    roster(people);
    return {move,shoot,roster,position,free,separate,tick,dispose,step,rejoin,frameView,visitPets};
  }
  window.RunFriends={create,place};
})();
