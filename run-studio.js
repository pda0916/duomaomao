// 小白大冒險 · 角色彩繪。Only the saved textures leave this editor.
(()=>{
  "use strict";
  const paths={
    back:"M15 5 8 12l7 7",undo:"M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12h-2",
    redo:"M16 5l5 5-5 5m5-5H10a6 6 0 0 0 0 12h2",
    brush:"m7 15 11-12q3-2 4 1L11 18ZM7 15c-4 0-2 4-5 6 5 1 8 0 9-3Z",
    sticker:"M12 2c6 0 10 4 10 10l-10 10C-1 22-1 2 12 2Zm0 20v-5c0-3 2-5 5-5h5M8 9v1m5-3v1m-6 5q1 2 3 2",
    rotate:"M3 7v6h6M21 17v-6h-6M3 13a9 9 0 0 1 16-7M21 11A9 9 0 0 1 5 18",
    fill:"m9 4 9 9-7 7L2 11Zm-5 9h13M7 2l5 5m8 9q-4 5 0 6 4-1 0-6Z",
    erase:"m3 13 10-10 8 8-10 10H8l-5-5Zm4-4 8 8m-5 4h11",
    clear:"M3 6h18m-13 0V3h8v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
    ok:"m4 12 5 5L20 6"
  };
  const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>';
  // Draw each die-cut decal once at texture resolution. No OS emoji font or downloads.
  const decals=[
    ["愛心","#ff7196","#f51d61","M50 87Q-7 47 17 23Q32 7 50 29Q68 7 83 23Q107 47 50 87Z","M25 38Q25 28 35 28"],
    ["閃電","#fff06d","#ff9615","M52 9H75L58 37H84L34 91L44 56H19Z","M51 20L37 42"],
    ["肉球","#ffacc8","#f35291","M20 69C19 60 31 56 37 46C45 36 55 36 63 46C69 56 81 60 80 69Q79 85 50 77Q21 85 20 69ZM34 10a10 13 0 1 0 .01 0M65 10a10 13 0 1 0 .01 0M14 32a9 11 0 1 0 .01 0M86 32a9 11 0 1 0 .01 0","M32 64l7-6"],
    ["流星","#ffeb53","#ff9217","M38 24L48 43L70 46L54 61L58 82L38 72L18 82L22 61L7 46L28 43Z","M38 36L32 48"],
    ["月亮","#fff578","#ffa91a","M60 11A40 40 0 1 0 90 61Q37 72 60 11Z","M39 24Q29 29 26 40"],
    ["彩虹","#ff6791","#ff3e70","M7 74a43 43 0 0 1 86 0H63a13 13 0 0 0-26 0Z",""],
    ["草莓","#ff7784","#f42649","M50 92C21 78 2 32 33 29Q50 29 67 29C98 32 79 78 50 92Z","M32 45L33 48M49 57l1 3M64 43l-1 3M39 66l2 2M57 72l-1 1"],
    ["蝴蝶結","#dd90ff","#803af4","M50 44C5 1 5 48 17 74Q22 86 50 59Q78 86 83 74C95 48 95 1 50 44Z","M23 40l-1 9"],
    ["火箭","#afefff","#2083fa","M20 52L33 39L45 39Q60 13 89 11Q87 40 61 55L61 67L48 80L46 63L37 54Z","M65 29l10-6"],
    ["星球","#cb9ffe","#712ae6","M50 12a38 38 0 1 0 .1 0Z","M29 32Q34 25 42 24"]
  ];
  function decal(i){
    const c=document.createElement("canvas");
    c.width=c.height=192;
    const g=c.getContext("2d"),[,top,bottom,d,shine]=decals[i];
    g.scale(1.92,1.92);g.lineCap=g.lineJoin="round";
    function line(path,color,w){
      g.lineWidth=w;g.strokeStyle=color;g.stroke(new Path2D(path));
    }
    function paint(path,color,w=0){
      if(w)line(path,"#fff",w);
      g.fillStyle=color;g.fill(new Path2D(path));
    }
    if(i===3){
      ["#f45576","#ffbb24","#23d8ff"].forEach((s,n)=>{
        const y=16+n*13,path="M45 54Q61 "+y+" 87 "+y;
        line(path,"white",18);line(path,s,12);
      });
    }
    if(i===8)paint("M34 63L14 71L24 73L11 91L33 80L31 88L44 70Z","#ff9227",7);
    const gradient=g.createLinearGradient(0,18,0,87);
    gradient.addColorStop(0,top);gradient.addColorStop(1,bottom);
    paint(d,gradient,8);
    if(i===5){
      ["#ffde47","#6af8c6","#70aeff"].forEach((s,j)=>{
        const r=31-j*8;line("M"+(50-r)+" 74a"+r+" "+r+" 0 0 1 "+2*r+" 0",s,8);
      });
    }
    if(i===6)paint("M50 19Q37 11 30 14L37 26L22 31L45 33L50 42L57 33L78 31L64 23L69 13Q60 12 50 19Z","#43ca74",5);
    if(i===7)paint("M50 40a11 12 0 1 0 .1 0Z","#ffdc44",4);
    if(i===8)paint("M63 31a7 7 0 1 0 .1 0Z","#143478",5);
    if(i===9){
      const ring="M15 55C-32 100 131 32 82 39";
      line(ring,"#fff",12);line(ring,"#ffce47",7);
    }
    if(shine)line(shine,"#ffffffbf",5);
    return c;
  }
  const colors=[["紅色","#ff375e"],["橘色","#ff8730"],["黃色","#ffcf27"],["綠色","#94dc3a"],["薄荷","#16d2b1"],["藍色","#337dff"],["紫色","#9f67ff"],["粉紅","#ff78ca"],["黑色","#1b2440"]];
  const tools={fill:"填色",brush:"畫筆",sticker:"貼紙",rotate:"旋轉"};
  const hints={fill:"選好顏色，點一下角色就能上色",brush:"在身上畫畫，轉個身也能畫背面",erase:"滑過要擦掉的地方",sticker:"點身體貼上，再拖曳或雙指縮放",rotate:"滑動角色轉一圈，看看你的作品"};
  const parts=[["頭部","head"],["身體","torso"],["雙手","armL","armR"],["雙腳","legL","legR"]];
  const ghostParts=[["幽靈身體","torso"],["左手","armL"],["右手","armR"]];
  const teams=[{name:"人隊",shade:"#247b77"},{name:"鬼隊",shade:"#87476c"}];
  // A host can start a round while a guest is painting. Keep interrupted work
  // in this tab only, separate from the last saved design seen by teammates.
  const interrupted=new Map();
  function names(items,attr){
    return Object.entries(items).map(([key,title])=>'<button type="button" data-'+attr+'="'+key+'">'+(paths[key]?icon(key):"")+title+'</button>').join("");
  }
  window.openRunStudio=function({index,name,next}){
    const battle=index===4||index===5,base=battle?4:0,roles=battle?teams:runHeroes.list;
    const role=i=>roles[i-base];
    const root=document.createElement("dialog");
    root.id="runStudio";
    if(battle)root.className="rs-battle";
    root.setAttribute("aria-labelledby","rsTitle");
    root.innerHTML=`
      <div class="rs-page">
        <div class="rs-top">
          <button id="rsBack" aria-label="返回選角">${icon("back")}</button>
          <h2 id="rsTitle">${battle?"對戰彩繪":"角色彩繪"}</h2>
          <button id="rsUndo" aria-label="復原" disabled>${icon("undo")}</button>
          <button id="rsRedo" aria-label="取消復原" disabled>${icon("redo")}</button>
        </div>
        <div class="rs-cards" role="group" aria-label="選擇彩繪角色"></div>
        <div class="rs-hint" role="status">準備畫筆…</div>
        <div class="rs-stage">
          <span class="rs-spark">✦</span><span class="rs-spark">✦</span><span class="rs-spark">✧</span>
          <button id="rsHat" aria-pressed="false">戴上頭飾</button>
          <button id="rsFlip">${icon("rotate")}<span>背面</span></button>
          <button id="rsClear" aria-label="清空彩繪">${icon("clear")}</button>
        </div>
        <div class="rs-dock">
          <div class="rs-row rs-tools" role="group" aria-label="彩繪工具">${names(tools,"tool")}</div>
          <div class="rs-panel">
            <div class="rs-colors" role="group" aria-label="調色盤">
              <label><input type="color" aria-label="自訂顏色" value="#9955bb"></label>
            </div>
            <div class="rs-row rs-zones"></div>
            <div class="rs-row rs-brush" hidden>
              <button id="rsEraser">${icon("erase")}橡皮擦</button>
              <i></i><input type="range" min="2" max="36" value="9" aria-label="筆刷大小"><i></i>
            </div>
            <div class="rs-stamps" role="group" aria-label="選擇貼紙" hidden></div>
            <div class="rs-row rs-turn" hidden><button data-turn="-1">向左轉</button><button data-turn="0">回正面</button><button data-turn="1">向右轉</button></div>
          </div>
          <button id="rsSave" disabled></button>
        </div>
      </div>
      <div class="rs-alert" role="alertdialog" aria-modal="true" aria-labelledby="rsMsg" hidden>
        <article><p id="rsMsg"></p><div class="rs-row"><button id="rsCancel">繼續畫</button><button class="rs-ok"></button></div></article>
      </div>`;
    const find=q=>root.querySelector(q),all=q=>root.querySelectorAll(q);
    const page=find(".rs-page"),notice=find(".rs-alert"),hint=find(".rs-hint"),save=find("#rsSave");
    let hero=index,model,state,source,tool="fill",color=colors[4][1],stamp=0,view,draft;
    const same=(a,b)=>a===b||!!a&&!!b&&!!a.hat===!!b.hat&&Object.keys(paintParts).every(key=>a[key]===b[key]);
    function ask(text,action,ok,cancel="繼續畫"){
      const prev=document.activeElement;
      notice.hidden=false;page.inert=true;
      find("#rsMsg").textContent=text;
      const back=find("#rsCancel"),yes=find(".rs-ok");
      const close=()=>{notice.hidden=true;page.inert=false;prev?.focus?.({preventScroll:true})};
      back.hidden=!cancel;back.textContent=cancel;back.onclick=close;
      yes.textContent=action;yes.onclick=()=>{close();ok()};
      (cancel?back:yes).focus({preventScroll:true});
    }
    function leave(){
      document.removeEventListener("runartchange",refresh);
      model?.dispose();root.close();root.remove();
    }
    root.interrupt=()=>{
      if(state?.ready&&(state.dirty||draft)&&name===runSoloData.name){
        try{interrupted.set(hero,{name,source,art:model.snapshot()})}catch{}
      }
      leave();
    };
    function discard(fn){
      if(!state?.dirty&&!draft)return fn();
      ask("這次的修改還沒儲存，要放棄嗎？","放棄修改",()=>{interrupted.delete(hero);fn()});
    }
    function back(){
      discard(()=>{
        leave();
        if(next)document.dispatchEvent(new Event("runstartcancel"));
      });
    }
    root.oncancel=e=>{
      e.preventDefault();
      if(notice.hidden)back();
      else if(!find("#rsCancel").hidden)find("#rsCancel").click();
    };
    root.onkeydown=e=>{
      e.stopPropagation();
      if(!notice.hidden||!state?.ready)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){
        e.preventDefault();if(e.shiftKey)model.redo();else model.undo();
      }
    };
    find("#rsBack").onclick=back;
    find("#rsHat").hidden=battle;
    find("#rsHat").onclick=()=>model.toggleHat();
    find("#rsFlip").onclick=()=>model.face(!state?.back);
    find("#rsClear").onclick=()=>ask("要清空"+role(hero).name+"的彩繪嗎？\n儲存前都可以復原。","清空",()=>model.clear());
    find("#rsUndo").onclick=()=>model.undo();
    find("#rsRedo").onclick=()=>model.redo();
    const chips=roles.map((h,k)=>{
      const i=base+k;
      const b=document.createElement("button");
      if(battle)b.append(document.querySelector('#battleDraw [data-team-art="'+i+'"] svg').cloneNode(true),h.name);
      else b.innerHTML=runHeroes.portrait(i,"studio")+h.name;
      b.style.setProperty("--shade",h.shade);
      b.onclick=()=>{if(hero!==i)discard(()=>load(i))};
      find(".rs-cards").append(b);
      return b;
    });
    const pictures=decals.map(([title],i)=>{
      const b=document.createElement("button"),img=decal(i);
      b.setAttribute("aria-label",title);
      b.append(img);
      b.onclick=()=>{stamp=i;configure()};
      find(".rs-stamps").append(b);
      return img;
    });
    const palette=find(".rs-colors"),custom=find(".rs-colors input"),size=find(".rs-brush input");
    colors.forEach(([title,value])=>{
      const b=document.createElement("button");
      b.style.setProperty("--color",value);b.setAttribute("aria-label",title);
      b.dataset.ink=value;
      b.onclick=()=>choose(value);
      palette.insertBefore(b,custom.parentElement);
    });
    custom.oninput=()=>{custom.parentElement.style.setProperty("--custom",custom.value);choose(custom.value)};
    function choose(value){
      color=value;
      if(tool==="erase")tool="brush";
      configure();
    }
    size.oninput=()=>configure();
    for(const b of all("[data-tool]"))b.onclick=()=>{tool=b.dataset.tool;configure()};
    for(const b of all("[data-turn]"))b.onclick=()=>{
      const dir=Number(b.dataset.turn);
      if(dir)model.turn(dir*Math.PI/4);else model.face(false);
    };
    find("#rsEraser").onclick=()=>{tool=tool==="erase"?"brush":"erase";configure()};
    function configure(){
      for(const b of all("[data-tool]"))b.setAttribute("aria-pressed",b.dataset.tool===(tool==="erase"?"brush":tool));
      for(const b of all("[data-ink]"))b.setAttribute("aria-pressed",b.dataset.ink===color&&tool!=="erase");
      pictures.forEach((img,i)=>img.parentElement.setAttribute("aria-pressed",i===stamp));
      find("#rsEraser").setAttribute("aria-pressed",tool==="erase");
      palette.hidden=tool==="sticker"||tool==="rotate";
      find(".rs-zones").hidden=tool!=="fill";
      find(".rs-brush").hidden=tool!=="brush"&&tool!=="erase";
      find(".rs-stamps").hidden=tool!=="sticker";
      find(".rs-turn").hidden=tool!=="rotate";
      hint.textContent=hints[tool];
      model.setTools({tool,color,size:Number(size.value),sticker:pictures[stamp]});
    }
    function change(status){
      state=status;
      const changed=status.dirty||!!draft;
      save.disabled=!status.ready||(!battle&&!status.hasPaint);
      find("#rsUndo").disabled=!status.canUndo;
      find("#rsRedo").disabled=!status.canRedo;
      find("#rsClear").disabled=!status.hasPaint;
      const hat=find("#rsHat");
      hat.disabled=!status.ready;
      hat.textContent=status.hat?"拿下頭飾":"戴上頭飾";
      hat.setAttribute("aria-pressed",!!status.hat);
      for(const layer of chips[hero-base].querySelectorAll(".heroHat"))layer.setAttribute("visibility",status.hat?"visible":"hidden");
      find("#rsFlip span").textContent=status.back?"正面":"背面";
      const action=battle?(!changed?"完成":status.hasPaint?"儲存"+role(hero).name+"造型":"恢復預設造型"):
        (next?"儲存並出發":changed?"儲存造型":"使用這個造型");
      save.innerHTML=!status.ready?"準備畫筆…":save.disabled?"先替"+role(hero).name+"畫上顏色":icon("ok")+action;
    }
    function badges(){
      chips.forEach((b,k)=>{
        const i=base+k;
        b.setAttribute("aria-pressed",i===hero);
        const saved=playerBook.readHeroArt(i);
        b.dataset.done=String(battle?!isDefaultBattleArt(saved):!!saved);
        if(i!==hero)for(const layer of b.querySelectorAll(".heroHat"))layer.setAttribute("visibility",saved?.hat?"visible":"hidden");
        b.setAttribute("aria-label",role(i).name+(b.dataset.done==="true"?"，已彩繪":battle?"，預設造型":"，待彩繪"));
      });
    }
    function load(i){
      model?.dispose();model=null;view?.remove();
      hero=i;badges();
      draft=interrupted.get(i);
      if(draft?.name!==name)draft=null;
      source=draft?draft.source:playerBook.readHeroArt(i);
      const zones=i===5?ghostParts:parts;
      find(".rs-zones").innerHTML=names(zones.map(p=>p[0]),"part");
      for(const b of all("[data-part]"))b.onclick=()=>model.fill(zones[b.dataset.part].slice(1));
      view=document.createElement("canvas");
      view.className="rs-view";
      view.setAttribute("aria-label",role(i).name+"的立體畫布");
      find(".rs-stage").insertBefore(view,find("#rsHat"));
      change({ready:false,hasPaint:false});
      try{
        model=createRunPaintModel({canvas:view,index:i,art:draft?.art||source,onChange:change});
        configure();
        const h=role(i);
        hint.textContent=battle?"分到"+h.name+"時自動套用這套彩繪":h.skill+"・"+h.detail;
        if(draft)hint.textContent="已接續上一場前還沒畫完的造型";
      }catch(err){
        console.error("Editor preview",err);
        ask("暫時無法顯示角色，請重新開啟彩繪。","返回選角",leave,"");
      }
    }
    function refresh(){
      if(name!==runSoloData.name){leave();return}
      badges();
      // A fresh phone may finish downloading this design while the editor is open.
      if(!draft&&!state?.dirty&&!same(source,playerBook.readHeroArt(hero)))load(hero);
    }
    function commit(){
      if(!state?.ready||(!battle&&!state.hasPaint)||runSoloData.name!==name)return;
      if(state.dirty||draft){
        try{playerBook.saveHeroArt(hero,model.snapshot())}
        catch(err){
          ask("未能儲存造型。請檢查瀏覽器的儲存空間後再試。","繼續畫",()=>{},"");
          return;
        }
      }
      interrupted.delete(hero);
      leave();
      if(!battle)runHeroes.select(hero);
      next?.();
    }
    save.onclick=()=>{
      if(!same(source,playerBook.readHeroArt(hero)))ask("剛同步了另一套造型，要用這次的彩繪覆蓋嗎？","儲存這套",commit);
      else commit();
    };
    document.body.append(root);
    root.showModal();
    document.addEventListener("runartchange",refresh);
    load(index);
  };
})();
