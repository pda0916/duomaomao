// 編輯器只保留自己的六張貼圖。儲存時才轉回遊戲和連線使用的格式。
(()=>{
  "use strict";
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const white="#ffffff@7f7f7f";

  // Use the same mesh, UVs, face and lighting for the studio and lobby.
  function makeFigure(index,size){
    const T=window.THREE, set=makePaintSet(size);
    const battle=index===4||index===5,ghost=index===5;
    resetPaintSet(set);
    const kid=makeKid({paintSet:set,style:window.myStyle,scale:1,ghost});
    // Keep the hands clear of the torso and expose the inner edges of the boots.
    kid.armL.rotation.z=-.24;
    kid.armR.rotation.z=.24;
    kid.legL.rotation.z=-.065;
    kid.legR.rotation.z=.065;
    // Ghost eyes and mouth stay visible. Never route a hit through the robe
    // to the hidden human limbs, or encode paint for those unused parts.
    const meshes=ghost?kid.ghostPaint:{head:kid.head.children[0],torso:kid.torso};
    const keys=Object.keys(ghost?meshes:set);
    for(const key of keys){
      const mesh=meshes[key]??=kid[key].userData.mesh;
      if(!ghost)mesh.material=set[key].material;
      mesh.userData.paintPart=key;
    }
    const surfaces=Object.values(meshes);
    if(ghost)kid.setBattleLook(true);
    const gear=battle?null:HomeRunArt.heroGear(kid,index);
    const scene=new T.Scene(), pivot=new T.Group();
    pivot.add(kid.group);
    scene.add(pivot,new T.HemisphereLight(0xfffaff,0xc3ccef,1.84));
    function light(shade,power,x,y,z){
      const sun=new T.DirectionalLight(shade,power);
      sun.position.set(x,y,z);
      scene.add(sun);
    }
    light(0xfff3dc,2.05,-3,5,5);
    light(0xc3e7ff,1.45,3,2,-2);
    const camera=new T.OrthographicCamera(-1,1,1,-1,.1,12);
    camera.position.z=4;
    camera.updateMatrixWorld();
    function load(art){
      return Promise.all(keys.map(key=>new Promise(resolve=>applyStudioPaint(set,key,art,resolve))));
    }
    function release(){
      scene.traverse(o=>{
        if(!o.isMesh)return;
        o.geometry.dispose();
        o.material.dispose();
      });
      for(const p of Object.values(set)){
        p.pending=null;
        p.tex.dispose();
        p.canvas.width=p.canvas.height=1;
      }
    }
    return {set,kid,ghost,gear,meshes,keys,surfaces,scene,pivot,camera,load,release};
  }

  // One offscreen frame on the existing game renderer. Only a small, static
  // 2D canvas survives on each card. No new WebGL contexts or animation loops.
  window.drawPaintPortrait=async function(renderer,index,art,current){
    const T=window.THREE,side=192;
    const {kid,gear,ghost,scene,pivot,camera,load,release}=makeFigure(index,256);
    try{
      await load(art);
      if(!current()||renderer.getContext().isContextLost())return;
      gear?.userData.setHat(art.hat);
      if(ghost){
        kid.setBattleLook(true);
      }else{
        // A friendly pose for each card, independent of gameplay animations.
        const [left,right,lean]=[[-.52,2.48,-.12],[-2.38,.6,.15],
          [-1.99,2.04,-.09],[-.95,.91,.09],[-.54,.56,0]][index];
        kid.armL.rotation.z=left;
        kid.armR.rotation.z=right;
        kid.legL.rotation.set(-.56,0,-.18);
        kid.legR.rotation.set(.28,0,.13);
        kid.head.rotation.z=lean;
      }
      pivot.rotation.set(.08,-.16,0);
      pivot.updateMatrixWorld(true);
      const bounds=new T.Box3();
      pivot.traverseVisible(o=>{if(o.isMesh)bounds.expandByObject(o,true)});
      pivot.position.sub(bounds.getCenter(new T.Vector3()));
      const size=bounds.getSize(new T.Vector3());
      camera.zoom=1.88/Math.max(size.x,size.y);
      camera.updateProjectionMatrix();
      const target=new T.WebGLRenderTarget(side,side,{colorSpace:T.SRGBColorSpace});
      const previous=renderer.getRenderTarget(),color=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
      const pixels=new Uint8Array(side*side*4);
      try{
        renderer.setRenderTarget(target);
        renderer.setClearColor(0,0);
        renderer.render(scene,camera);
        renderer.readRenderTargetPixels(target,0,0,side,side,pixels);
      }finally{
        renderer.setRenderTarget(previous);
        renderer.setClearColor(color,alpha);
        target.dispose();
      }
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=side;
      const ctx=canvas.getContext("2d"),image=ctx.createImageData(side,side);
      const stride=side*4;
      for(let y=0;y<side;y++){
        image.data.set(pixels.subarray(y*stride,(y+1)*stride),(side-1-y)*stride);
      }
      ctx.putImageData(image,0,0);
      return canvas;
    }finally{release()}
  };

  window.createRunPaintModel=function({canvas,index=0,art=null,onChange=()=>{}}){
    const T=window.THREE;
    const {set,kid,ghost,gear,meshes,keys,surfaces,scene,pivot,camera,load,release}=makeFigure(index);
    const n=set.head.canvas.width,bare=new T.Box3();
    kid.group.updateMatrixWorld(true);
    for(const mesh of surfaces)bare.expandByObject(mesh,true);
    const dressed=gear?bare.clone().expandByObject(gear,true):bare;
    let tall;
    const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
    const ray=new T.Raycaster(),ndc=new T.Vector2();
    const tools={tool:"brush",color:"#ef3961",size:12,sticker:null};
    const projection=new Map(), fingers=new Map(), pending=new Set();
    let width=0,height=0,scale=1,frame=0,disposed=false,ready=false;
    let states=[],cursor=0,original,live,gesture,lastSticker;
    const anyPaint=()=>keys.some(key=>live[key].solid!==white);
    function notify(){
      if(!disposed)onChange({ready,dirty:ready&&live!==original,hasPaint:ready&&anyPaint(),
        hat:!!live?.hat,canUndo:cursor>0,canRedo:cursor<states.length-1,back:Math.cos(pivot.rotation.y)<0});
    }
    // Pointer samples can arrive much faster than display frames. Flush at most
    // once per part per frame, or immediately before a synchronous save.
    function flush(){
      for(const key of pending){
        const p=set[key],entry=live[key];
        if(entry.solid)setCamoFill(p,entry.solid);
        else{
          clearCamoFill(p);
          p.ctx.putImageData(entry.image,0,0);
          p.tex.needsUpdate=true;
          if(entry.url)p.encodedPaint={version:p.tex.version,url:entry.url};
        }
      }
      if(ghost&&pending.size)kid.setBattleLook(true);
      pending.clear();
    }
    function render(){
      if(!frame&&!disposed)frame=requestAnimationFrame(()=>{
        frame=0;
        flush();
        renderer.render(scene,camera);
      });
    }
    function orient(yaw,pitch){
      const wasBack=Math.cos(pivot.rotation.y)<0;
      pivot.rotation.set(clamp(pitch,-.55,.55),yaw,0);
      pivot.updateMatrixWorld(true);
      projection.clear();
      lastSticker=null;
      if(wasBack!==(Math.cos(yaw)<0))notify();
      render();
    }
    function resize(){
      const r=canvas.getBoundingClientRect();
      if(disposed||!r.width||!r.height||(width===r.width&&height===r.height))return;
      finish();
      width=r.width;
      height=r.height;
      renderer.setSize(Math.round(width),Math.round(height),false);
      frameHero();
    }
    function frameHero(){
      const hat=!!gear&&(live?.hat??!!art?.hat),bounds=hat?dressed:bare;
      gear?.userData.setHat(hat);
      kid.group.position.y=-(bounds.max.y+bounds.min.y)/2;
      tall=bounds.max.y-bounds.min.y;
      if(!width||!height)return;
      scale=.93*Math.min(height/tall,width/Math.max(1.12,bounds.max.x-bounds.min.x));
      camera.right=width/scale/2;
      camera.left=-camera.right;
      camera.top=height/scale/2;
      camera.bottom=-camera.top;
      camera.updateProjectionMatrix();
      orient(pivot.rotation.y,pivot.rotation.x);
    }
    function pick({x,y}){
      ray.setFromCamera(ndc.set(2*x/width-1,1-2*y/height),camera);
      return ray.intersectObjects(surfaces,false)[0]?.object.userData.paintPart;
    }

    // Project each visible triangle into CSS pixels. Keep the original UVs
    // unwrapped until sampling so both sides of a seam receive the same ink.
    function triangles(key){
      if(projection.has(key))return projection.get(key);
      const mesh=meshes[key],{index,attributes:{position,uv}}=mesh.geometry;
      const points=[],faces=[],v=new T.Vector3();
      for(let i=0;i<position.count;i++){
        v.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).project(camera);
        points.push({x:(1+v.x)*width/2,y:(1-v.y)*height/2,
          u:(uv.getX(i)+set[key].tex.offset.x)*n-.5,v:(1-uv.getY(i))*n-.5});
      }
      for(let i=0;i<index.count;i+=3){
        const a=points[index.getX(i)], b=points[index.getX(i+1)], c=points[index.getX(i+2)];
        if((b.x-a.x)*(c.y-a.y)>=(b.y-a.y)*(c.x-a.x))continue;
        faces.push({a,b,c,left:Math.min(a.x,b.x,c.x),right:Math.max(a.x,b.x,c.x),
          top:Math.min(a.y,b.y,c.y),bottom:Math.max(a.y,b.y,c.y)});
      }
      projection.set(key,faces);
      return faces;
    }
    function project(key,left,top,right,bottom,apply){
      for(const face of triangles(key)){
        if(face.right<left||face.left>right||face.bottom<top||face.top>bottom)continue;
        const {a,b,c}=face,bu=b.u-a.u,bv=b.v-a.v,cu=c.u-a.u,cv=c.v-a.v;
        const det=bu*cv-bv*cu;
        if(!det)continue;
        const lo=Math.min(a.u,b.u,c.u),hi=Math.max(a.u,b.u,c.u);
        const x0=Math.ceil(lo), x1=Math.floor(hi);
        const y0=Math.ceil(Math.min(a.v,b.v,c.v)), y1=Math.floor(Math.max(a.v,b.v,c.v));
        // Each triangle at the crown uses only half its UV rectangle. Extend
        // its edge colours into the gaps sampled by JPEG and mipmap filters.
        const crown=key==="head"&&y0===0,mid=(lo+hi)/2;
        const slope=crown?(hi-lo)/2/(Math.max(a.v,b.v,c.v)+.5):0;
        for(let v=y0;v<=y1;v++)for(let u=x0;u<=x1;u++){
          const reach=(v+.5)*slope;
          const du=(crown?clamp(u,mid-reach,mid+reach):u)-a.u;
          const s=(du*cv-(v-a.v)*cu)/det,t=((v-a.v)*bu-du*bv)/det;
          if(s<-.00001||t<-.00001||s+t>1.00001)continue;
          const x=a.x+s*(b.x-a.x)+t*(c.x-a.x),y=a.y+s*(b.y-a.y)+t*(c.y-a.y);
          if(x>=left&&x<=right&&y>=top&&y<=bottom)apply(x,y,4*(v*n+u%n));
        }
      }
    }

    // Only the first touch of a part in a stroke copies its pixels. Unchanged
    // parts and solid fills cost just one reference per undo step.
    function bitmap(entry){
      if(entry.image)return new ImageData(new Uint8ClampedArray(entry.image.data),n,n);
      const image=new ImageData(n,n),hex=parseInt(entry.solid.slice(1,7),16);
      for(let i=0;i<image.data.length;i+=4){
        image.data[i]=hex>>16;
        image.data[i+1]=(hex>>8)&255;
        image.data[i+2]=hex&255;
        image.data[i+3]=255;
      }
      return image;
    }
    function upload(key){
      pending.add(key);
      render();
    }
    function restore(state){
      const prev=live;
      live=state;
      if(prev.hat!==live.hat)frameHero();
      for(const key of keys)if(prev[key]!==live[key])upload(key);
      lastSticker=null;
      notify();
    }
    function commit(){
      if(live===states[cursor])return;
      states.splice(cursor+1);
      states.push(live);
      // A diagonal stroke can cover several 1 MiB maps. Bound distinct
      // bitmaps as well as steps on phones with a limited memory budget.
      const images=new Set();
      for(let i=states.length-1;i>=0;i--){
        for(const key of keys)if(states[i][key].image)images.add(states[i][key].image);
        if(images.size>18||states.length-i>17){
          states.splice(0,i+1);
          original=null;
          break;
        }
      }
      cursor=states.length-1;
      notify();
    }
    function fill(parts,color=tools.color){
      if(!ready||disposed)return;
      finish();
      const solid=color.toLowerCase()+"@7f7f7f";
      for(const key of parts){
        if(!keys.includes(key)||live[key].solid===solid)continue;
        if(live===states[cursor])live={...live};
        live[key]={solid};
        upload(key);
      }
      lastSticker=null;
      commit();
    }
    function line(key,a,b){
      if(live[key].solid===gesture.solid)return;
      if(live===states[cursor])live={...live};
      if(live[key]===states[cursor][key])live[key]={image:bitmap(live[key])};
      const data=live[key].image.data, rgb=gesture.ink;
      const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy||1;
      const r=gesture.radius+.5;
      project(key,Math.min(a.x,b.x)-r,Math.min(a.y,b.y)-r,Math.max(a.x,b.x)+r,Math.max(a.y,b.y)+r,
        (x,y,i)=>{
          const f=clamp(((x-a.x)*dx+(y-a.y)*dy)/len2,0,1);
          const distance=Math.sqrt((x-a.x-f*dx)**2+(y-a.y-f*dy)**2);
          if(distance>=r)return;
          const alpha=Math.min(1,r-distance);
          for(let k=0;k<3;k++)data[i+k]+=(rgb[k]-data[i+k])*alpha;
        });
      upload(key);
    }
    function stroke(p){
      const a=gesture.point||p;
      const steps=Math.min(64,Math.max(1,Math.ceil(Math.hypot(p.x-a.x,p.y-a.y)/6)));
      // A fast swipe may cross an arm, a gap and the body in a single event.
      let start=a,end=a,part=gesture.part;
      for(let i=1;i<=steps;i++){
        const next={x:a.x+(p.x-a.x)*i/steps,y:a.y+(p.y-a.y)*i/steps};
        const key=pick(next);
        if(key!==part){
          if(part)line(part,start,end);
          part=key;
          start=next;
        }
        end=next;
      }
      if(part)line(part,start,end);
      gesture.point=p;
      gesture.part=part;
    }

    // Re-project onto the clean pixels beneath the last sticker at every move.
    // Its preview is part of the real map, so it curves around arms and seams.
    function stamp(){
      const s=gesture.stamp,key=pick(s);
      if(!key)return;
      const {base}=s;
      if(gesture.target!==key){
        const previous=gesture.target;
        live={...base};
        if(previous)upload(previous);
        gesture.target=key;
        gesture.under=base[key].image||bitmap(base[key]);
        live[key]={image:new ImageData(n,n)};
      }
      const src=s.source,dest=live[key].image.data,bg=gesture.under.data;
      dest.set(bg);
      const half=s.size/2,r=half*Math.SQRT2,cos=Math.cos(s.angle),sin=Math.sin(s.angle);
      const ratio=Math.max(src.width,src.height)/s.size;
      project(key,s.x-r,s.y-r,s.x+r,s.y+r,(x,y,i)=>{
        const dx=x-s.x,dy=y-s.y;
        const u=Math.floor(src.width/2+ratio*(dx*cos+dy*sin));
        const v=Math.floor(src.height/2+ratio*(dy*cos-dx*sin));
        if(u<0||v<0||u>=src.width||v>=src.height)return;
        const j=4*(v*src.width+u),a=src.data[j+3]/255;
        for(let k=0;k<3;k++)dest[i+k]=bg[i+k]+(src.data[j+k]-bg[i+k])*a;
      });
      upload(key);
      lastSticker={...s,part:key};
    }
    function startSticker(p){
      const image=tools.sticker;
      if(!image?.width||!image.height)return;
      const last=lastSticker;
      const editing=last&&last.image===image&&Math.hypot(p.x-last.x,p.y-last.y)<=last.size*.55;
      const s=editing?{...last}:{...p,image,base:live,angle:0,
        size:tools.stickerSize||scale*tall*.17,
        source:image.getContext("2d").getImageData(0,0,image.width,image.height)};
      gesture.stamp=s;
      gesture.target=editing?last.part:null;
      if(editing){
        // Do not modify an earlier undo step while dragging the same sticker.
        gesture.under=s.base[last.part].image||bitmap(s.base[last.part]);
        gesture.fork=true;
      }
      else stamp();
    }
    function pinch(){
      const [a,b]=fingers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),
        angle:Math.atan2(b.y-a.y,b.x-a.x)};
    }
    function moveSticker(p){
      const s=gesture.stamp;
      if(!s)return;
      if(gesture.fork){
        live={...live,[gesture.target]:{image:bitmap(live[gesture.target])}};
        gesture.fork=false;
      }
      if(fingers.size===2){
        const now=pinch(),prev=gesture.pinch;
        s.size=clamp(s.size*now.d/prev.d,10,scale*tall*.7);
        s.angle+=now.angle-prev.angle;
        s.x+=now.x-prev.x;
        s.y+=now.y-prev.y;
        gesture.pinch=now;
      }else{
        s.x+=p.x-gesture.point.x;
        s.y+=p.y-gesture.point.y;
      }
      stamp();
    }
    function point(e){
      const r=canvas.getBoundingClientRect();
      return {x:e.clientX-r.left,y:e.clientY-r.top};
    }
    function down(e){
      if(!ready||disposed||e.button!==0||fingers.size>=2)return;
      if(fingers.size&&gesture?.tool!=="sticker")return;
      e.preventDefault();
      const p=point(e),tool=tools.tool;
      if(tool==="fill"){
        const key=pick(p);
        if(key)fill([key]);
        return;
      }
      if(canvas.hasPointerCapture&&e.isTrusted)canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId,p);
      if(fingers.size===2){
        gesture.pinch=pinch();
        return;
      }
      gesture={tool,point:p};
      if(tool==="sticker")startSticker(p);
      else if(tool!=="rotate"){
        lastSticker=null;
        const solid=tool==="erase"?white:tools.color.toLowerCase()+"@7f7f7f";
        const rgb=parseInt(solid.slice(1,7),16);
        Object.assign(gesture,{solid,ink:[rgb>>16,(rgb>>8)&255,rgb&255],
          radius:Math.max(1,Number(tools.size)/2)});
        stroke(p);
      }
    }
    function move(e){
      if(!fingers.has(e.pointerId))return;
      e.preventDefault();
      const p=point(e),a=fingers.get(e.pointerId);
      if(p.x===a.x&&p.y===a.y)return;
      fingers.set(e.pointerId,p);
      if(gesture.tool==="rotate"){
        orient(pivot.rotation.y+Math.PI*1.7*(p.x-a.x)/width,pivot.rotation.x+2*(p.y-a.y)/height);
      }else if(gesture.tool==="sticker")moveSticker(p);
      else stroke(p);
      gesture.point=p;
    }
    function end(e){
      if(!fingers.has(e.pointerId))return;
      if(e.type==="pointerup")move(e);
      fingers.delete(e.pointerId);
      if(fingers.size)gesture.point=fingers.values().next().value;
      else finish();
    }
    function finish(){
      if(!gesture)return;
      const erase=gesture.solid===white;
      gesture=null;
      for(const id of fingers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      fingers.clear();
      if(erase)for(const key of keys){
        const entry=live[key];
        if(entry!==states[cursor][key]&&entry.image&&entry.image.data.every(channel=>channel===255)){
          live[key]={solid:white};
          upload(key);
        }
      }
      commit();
    }
    function snapshot(){
      if(!ready||disposed)return art;
      finish();
      flush();
      const out=mpPaintSnapshot(set);
      if(live.hat)out.hat=true;
      // Keep even a dense, high-frequency design inside the multiplayer budget.
      const fits=()=>keys.every(key=>out[key].length<=95000)&&JSON.stringify(out).length<=360000;
      if(!fits()){
        const temp=document.createElement("canvas"),ctx=temp.getContext("2d");
        for(const [side,quality] of [[256,.78],[224,.7],[160,.65],[96,.5]]){
          temp.width=temp.height=side;
          for(const key of keys){
            if(set[key].solid)continue;
            ctx.drawImage(set[key].canvas,0,0,side,side);
            const url=temp.toDataURL("image/jpeg",quality);
            if(url.length<out[key].length)out[key]=url;
          }
          if(fits())break;
        }
      }
      return out;
    }

    const listeners={pointerdown:down,pointermove:move,pointerup:end,pointercancel:end,
      lostpointercapture:end,webglcontextrestored:render};
    const oldTouch=canvas.style.touchAction;
    canvas.style.touchAction="none";
    for(const [name,fn] of Object.entries(listeners))canvas.addEventListener(name,fn);
    const observer=window.ResizeObserver&&new ResizeObserver(resize);
    observer?.observe(canvas);
    window.addEventListener("resize",resize);
    resize();
    load(art).then(()=>{
      if(disposed)return;
      if(ghost)kid.setBattleLook(true);
      original={hat:!!gear&&art?.hat===true};
      for(const key of keys){
        const p=set[key];
        if(p.solid)original[key]={solid:p.solid};
        else{
          original[key]={image:p.ctx.getImageData(0,0,n,n),url:art[key]};
          p.encodedPaint={version:p.tex.version,url:art[key]};
        }
      }
      live=original;
      states=[original];
      ready=true;
      render();
      notify();
    });
    function dispose(){
      if(disposed)return;
      disposed=true;
      if(frame)cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize",resize);
      for(const [name,fn] of Object.entries(listeners))canvas.removeEventListener(name,fn);
      canvas.style.touchAction=oldTouch;
      fingers.clear();
      projection.clear();
      states.length=0;
      live=original=lastSticker=gesture=null;
      release();
      renderer.dispose();
      renderer.forceContextLoss();
    }
    return {
      setTools(next){
        if(gesture&&next.tool&&next.tool!==gesture.tool)finish();
        Object.assign(tools,next);
      },
      undo(){finish();if(cursor>0)restore(states[--cursor]);},
      redo(){finish();if(cursor<states.length-1)restore(states[++cursor]);},
      toggleHat(){
        if(!gear||!ready||disposed)return;
        finish();
        live={...live,hat:!live.hat};
        frameHero();
        commit();
      },
      fill,clear(){fill(keys,"#ffffff");},
      face(back=false){finish();orient(back?Math.PI:0,0);},
      turn(delta){finish();orient(pivot.rotation.y+delta,pivot.rotation.x);},
      resize,snapshot,dispose
    };
  };
})();
