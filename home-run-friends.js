// Teammates are visual replicas only. They never enter the collision, pickup
// or aiming lists, so waiting on a narrow platform cannot block another runner.
(()=>{
  "use strict";
  const colors=["#5df4cc","#ffce65","#bfa5ff","#72d7ff"];
  const MOVING=1,AIR=2,CLIMB=4,DOWN=8,OUT=16;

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
    function tick(dt){
      if(disposed)return;
      time+=dt;
      const blend=1-Math.exp(-dt*22);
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
        g.position.lerp(p.target,blend);
        if(time-p.fired<HomeRunArt.fireHold)g.rotation.y=p.fireYaw;
        else faceTowards(g,p.face,dt,16);
        // Fade only a runner in the local player's space or line of sight.
        offset.subVectors(g.position,playerPos);
        const near=player.group.visible&&offset.lengthSq()<.62*.62;
        offset.addScaledVector(axis,-Math.min(1,Math.max(0,offset.dot(axis)/length2)));
        const alpha=player.group.visible?Math.min(1,Math.max(0,(offset.length()-.13)/.48)):1;
        g.visible=alpha>.02;
        // At a shared start/checkpoint, arrange tags beside the local player
        // even when the overlapping models have faded all the way out.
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
    return {move,shoot,roster,position,tick,dispose};
  }
  window.RunFriends={create};
})();
