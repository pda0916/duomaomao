// Runs in the normal animation loop. One camera, no video or second WebGL context.
// Online intros belong to the exact preparation object, never to the round clock.
(() => {
  const durations={A:4200,B:3700,C:3300};
  const panel=document.createElement("div");
  panel.id="mapIntro";
  panel.hidden=true;
  panel.innerHTML=`
    <div class="miPoster"></div>
    <div class="miFilm"><small>躲 貓 貓</small><strong></strong><span></span></div>
    <div class="miRadar">
      <div class="miGrid"></div><div class="miCircle"><i></i></div>
      <b></b>
      <span class="miMark miNorth"></span><span class="miMark miSouth"></span>
    </div>
    <div class="miHero">
      <div class="miPop"><i>小白</i><em>出動！</em></div>
      <span></span>
    </div>
    <div class="miCut"></div>
    <button id="introSkip" type="button" aria-label="跳過開場動畫">跳過 <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 3L14 10 3 17ZM15 3H18V17H15Z"/></svg></button>`;
  document.body.append(panel);
  const get=q=>panel.querySelector(q);
  const lens=new THREE.PerspectiveCamera(),pin=new THREE.Vector3();
  const shade=get(".miCut"),poster=get(".miPoster");
  let live=null;
  const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
  const sounds={
    A:[[0,"swish",.7],[.6,"metal",1.25],[2.27,"swish",.72]],
    B:[[0,"swish",1.5],[.43,"drip",1.6],[1.1,"drip",1.8],[1.88,"swish",.75],[3.1,"pump",1]],
    C:[[0,"water",1.2],[.18,"splash",1.13],[1.18,"swish",1.1],[2.74,"pump",1.15]]
  };
  function start(kind,id,number,owner){
    const map=stationMaps[id]||(kind==="C"&&id==="chronocat"&&{name:runSoloData.courses[number][1]});
    if(!map||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches||
       !window.IntroViews||!window.IntroHero||(mp.isHost&&mp.transport==="central"))return;
    if(live?.owner===owner&&owner)return;
    stop();
    const state=live={kind,id,owner,time:performance.now(),audio:0,hidden:[],last:-Infinity};
    try{
      const name=map.name;
      panel.dataset.kind=kind;
      panel.dataset.long=String(name.length>=8);
      if(kind==="A"){
        get(".miFilm strong").textContent=name;
        get(".miFilm span").textContent=map.tag||"躲貓貓";
      }else if(kind==="B"){
        const north=mpIsSeekerId(mp.myId);
        get(".miRadar b").textContent=name;
        for(const top of [false,true]){
          const tag=get(top?".miNorth":".miSouth"),ours=north===top;
          tag.classList.toggle("ours",ours);
          tag.textContent=ours?"我方起點":"對方起點";
        }
      }else{
        get(".miHero span").textContent="1-"+number+"　"+name;
        if(owner&&$("runReady").open)$("runReady").appendChild(panel);
      }
      if(!owner){
        stopInput();
        if(kind!=="C")updateCamera(.016);
      }
      poster.style.backgroundImage=owner&&kind!=="C"&&map.thumb?'url("'+map.thumb+'")':"none";
      poster.hidden=!owner||kind==="C";
      shade.style.opacity="0";
      panel.hidden=false;
      document.body.classList.add("introShowing");
    }catch(e){fail(e)}
  }
  function stop(owner){
    const s=live;
    if(!s||owner&&owner!==s.owner)return;
    live=null;
    panel.hidden=true;
    if(panel.parentNode!==document.body)document.body.append(panel);
    document.body.classList.remove("introShowing");
    poster.style.backgroundImage="none";
    if(!s.owner){
      // Same clock convention as resumePlay. Never credit online time.
      const ms=performance.now()-s.time;
      if(s.kind==="B"&&mp.soloBattle&&duel){
        // Include cold shader/map setup before the first frame, too.
        mp.soloPauseMs+=Math.max(0,mpHostNow()-(duel.at-DUEL_PREP_MS));
        duel.next+=ms;
      }
      G.startTime=performance.now();
      if(s.kind==="A")gSetTimeLeft(G.mode==="hide"?hideSecs():seekSecs());
      lastT=performance.now();
    }
  }
  function fail(e){
    stop();
    console.warn("略過開場動畫",e);
  }
  function mark(s,top){
    const z=MAP_BOUNDS[s.id][1]*(s.id==="office2"?.73:.82);
    pin.set(0,0,top?-z:z).project(lens);
    // Indoor roofs can limit the view. These are team zones, never live coordinates.
    const y=top?Math.max(24,Math.min(39,50-pin.y*50)):Math.min(79,Math.max(62,50-pin.y*50));
    get(top?".miNorth":".miSouth").style.top=y.toFixed(1)+"%";
  }
  // A staged map is still owned by the loader. Draw the already-uploaded
  // geometry with a temporary light rig; leave the room map and physics alone.
  function waitingView(s){
    if(!s.owner.loaded||mapStage?.id!==s.id||!mapStage.ready)return;
    const root=mapStage.plan?.root||stationMaps[s.id].root;
    if(!root)return;
    if(!s.preview){
      const view=s.preview=new THREE.Scene();
      view.background=new THREE.Color(arenaSky[s.id]||0x627fa2);
      const sun=new THREE.DirectionalLight(0xffe5c0,2.15);
      sun.position.set(-5,9,-3);
      view.add(new THREE.HemisphereLight(0xfff8ff,0xbf9d97,1.78),sun);
    }
    // A read-only render list. Do not reparent the loader's root or its meshes.
    const list=s.preview.children,visible=root.visible;
    list.push(root);root.visible=true;
    try{renderer.render(s.preview,lens)}finally{list.pop();root.visible=visible}
    poster.hidden=true;
  }
  function render(s,t){
    const {kind,id,owner}=s;
    const cues=sounds[kind];
    while(s.audio<cues.length&&cues[s.audio][0]<=t){
      const [at,name,rate]=cues[s.audio++];
      if(t-at<.19)window.DetailAudio?.intro?.(name,rate);
    }
    lens.copy(camera,false);
    if(kind==="C"){
      IntroHero.shot(id,t/2.9,lens);
      renderer.render(scene,lens);
      return;
    }
    const film=kind==="A",cut=film?2.96:2.48;
    if(!owner&&t>=cut){
      // A short light wipe masks an interior cut, so the camera never has
      // to travel through walls, floors or the roof on its way to the player.
      shade.style.opacity=String(1-smooth((t-cut)/.32));
      lens.fov+=9*(1-smooth((t-cut)/.82));
      lens.updateProjectionMatrix();
      renderer.render(scene,lens);
      return;
    }
    const [x,y,z,tx,ty,tz,fov]=film?IntroViews.shot(id,t/(owner?4.2:3)):IntroViews.radar(id);
    lens.position.set(x,y,z);
    lens.lookAt(tx,ty,tz);
    lens.fov=fov;
    if(!film){
      lens.rotateZ(.042*(1-smooth(t/2)));
      lens.fov-=3*smooth(t/2)+10*smooth((t-1.7)/1.2);
    }
    lens.updateProjectionMatrix();
    if(!film&&t<2.09){
      lens.updateMatrixWorld();
      mark(s,true);mark(s,false);
    }
    if(owner){waitingView(s);return}
    shade.style.opacity=String(smooth((t-cut+.2)/.2));
    // Keep even the solo seeker's camera from revealing AI hiding spots.
    const hide=o=>{if(o?.visible){s.hidden.push(o);o.visible=false}};
    hide(player.group);hide(seeker.group);hide(freeRing);
    for(const kid of hiders)hide(kid.group);
    try{renderer.render(scene,lens)}finally{
      for(const o of s.hidden)o.visible=true;
      s.hidden.length=0;
    }
  }
  function frame(now){
    const s=live;
    if(!s)return false;
    const elapsed=now-s.time;
    if(elapsed>=durations[s.kind]||document.hidden){stop();return false}
    // Limit the opening to 30 fps. Do not turn skipped frames into gameplay ticks.
    if(now-s.last<30)return true;
    s.last=now;
    try{render(s,elapsed*.001);return true}catch(error){fail(error);return false}
  }
  panel.addEventListener("pointerdown",e=>{
    if(e.button!==0)return;
    e.preventDefault();e.stopPropagation();stop();
  });
  panel.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();stop()});
  window.addEventListener("keydown",e=>{
    if(!live||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==="Tab")return;
    e.preventDefault();e.stopImmediatePropagation();stop();
  },true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()},true);
  window.MapIntro={get active(){return !!live},frame,stop,skip:()=>stop(),
    solo:(kind,id,number)=>start(kind,id,number,null),
    wait:(owner,id,kind,number)=>start(kind,id,number,owner)};
})();
