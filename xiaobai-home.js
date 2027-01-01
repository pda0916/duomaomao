// The underlying lobby owns the player, rooms, preferences
// and save files. Use its entry points even for the one-tap adventure launch.
(() => {
  "use strict";
  const source = new URL(document.currentScript.src);
  const css = document.createElement("link"), art = new Image();
  css.rel = "stylesheet";
  css.href = source.href.replace("xiaobai-home.js", "xiaobai-home.css");
  art.src = new URL("assets/xiaobai-menu.webp", source).href;
  const styleReady = new Promise((ok, fail) => {
    css.onload = ok;
    css.onerror = fail;
    document.head.append(css);
  });
  const $ = id => document.getElementById(id);
  function petPortrait(i) {
    return PetArt.portrait(i,StarPet.art(i)||PetArt.design(i));
  }
  function available() {
    return G.phase === "menu" && !$("menuWrap").classList.contains("hidden") &&
      !mp.roomCode && !mp.autoJoin && !pcSession && !window.RunCrew?.connected &&
      !window.HomeRun?.active && !pendingRunInvite;
  }
  // Only the boot sequence may mount the launcher. A late download cannot
  // take focus back from a player who already entered the fallback lobby.
  window.assetBoot.launcher = Promise.all([styleReady, art.decode()]).then(() => () => {
    if (assetBoot.invite || available()) mount();
  }, () => {
    css.remove();
  });

  function mount() {
    const menu = $("menuWrap"), card = menu.querySelector(".card");
    const header = card.querySelector(".homeHero"), grid = card.querySelector(".homeGrid");
    const home = document.createElement("section");
    home.id = "xiaobaiHome";
    home.hidden = true;
    home.setAttribute("aria-label", "小白大冒險");
    home.innerHTML = `
      <div class="xbFrame">
        <div class="xbSky">
          <header>
            <button id="xbProfile" type="button" aria-controls="xbIdentity">
              <span class="xbFace"><img id="xbPhoto" alt="" hidden></span><b id="xbNickname"></b>
              <span class="xbEditLabel"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 16 15 4l5 5L8 21l-6 1zm13-13 2-2q1-1 2 0l3 3q1 1 0 2l-2 2z"/></svg>改名・彩繪</span>
            </button>
            <button id="xbSound" type="button" aria-label="遊戲聲音"></button>
            <button id="xbSettings" type="button" aria-label="遊戲設定" aria-haspopup="dialog"></button>
          </header>
          <i class="xbGlimmer"></i><i class="xbGlimmer"></i>
          <button id="xbPet" type="button" hidden aria-haspopup="dialog" aria-controls="xbPetBook">
            <span id="xbPetIcon"></span><b>戰鬥陀螺</b>
          </button>
        </div>
        <div class="xbActions">
          <button id="xbPlay" type="button">
            <svg viewBox="0 0 28 32" aria-hidden="true"><path d="M2 4Q2 0 6 2L25 13.5Q29 16 25 18.5L6 30Q2 32 2 28Z"/></svg>
            <b>開始冒險</b>
          </button>
          <button id="xbStage" type="button">
            <svg viewBox="0 0 24 30" aria-hidden="true"><path fill-rule="evenodd" d="M12 29S1 17 1 11a11 11 0 1 1 22 0c0 6-11 18-11 18Zm0-13a5 5 0 1 0 0-10 5 5 0 1 0 0 10Z"/></svg>
            <span></span><small>單人進度</small><svg viewBox="0 0 14 22" aria-hidden="true"><path d="m3 3 8 8-8 8" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <div class="xbRow">
            <button id="xbLevels" type="button" aria-label="選擇關卡" aria-haspopup="dialog"></button>
            <button id="xbCoop" type="button" aria-label="好友合作"></button>
          </div>
          <div class="xbRow xbExtras">
            <button id="xbHide" type="button" aria-label="躲貓貓"></button>
            <button id="xbBattle" type="button" aria-label="水槍大戰"></button>
          </div>
          <button id="xbRecords" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14q2 0 2 2v11q0 2-2 2h-9l-6 4v-4q-1-1-1-2V5q0-2 2-2ZM8 13v-2m4 2V7m4 6V9"/></svg>
            紀錄與聊天
          </button>
        </div>
      </div>
      <section id="xbIdentity" aria-labelledby="xbIdentityTitle" hidden>
        <header>
          <button type="button" id="xbIdentityBack"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="m14 4-8 8 8 8" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>首頁</button>
          <h2 id="xbIdentityTitle">我的角色</h2>
        </header>
        <form id="xbNameForm">
          <div class="xbAvatarEdit">
            <button type="button" id="xbAvatar" aria-label="更換大頭照">
              <span class="xbFace"><img alt="" hidden></span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" fill="currentColor"/><circle cx="12" cy="14" r="4" fill="#ffc943"/></svg>
            </button>
            <input id="xbPhotoFile" type="file" accept="image/*" hidden>
            <button type="button" id="xbRemovePhoto" hidden>移除照片</button>
          </div>
          <div class="xbNameEdit">
            <label for="xbName">玩家暱稱</label>
            <div><input id="xbName" maxlength="12" type="text" placeholder="輸入暱稱" autocomplete="off" enterkeyhint="done" aria-describedby="xbNameNote">
            <button id="xbSaveName" type="submit">儲存</button></div>
          </div>
          <p id="xbNameNote"></p>
          <p id="xbNameStatus" role="status"></p>
        </form>
        <section class="xbStickPanel" aria-labelledby="xbStickTitle">
          <h3 id="xbStickTitle"><svg viewBox="0 0 28 26" aria-hidden="true"><path fill="#8fd3ff" d="M12 9h4v10h-4z"/><circle cx="14" cy="7" r="6" fill="#ffbd38"/><circle cx="12" cy="5" r="2" fill="#fff3ac"/><path fill="#42c1f4" d="M4 15h20l3 5v3q0 2-3 2H4q-3 0-3-2v-3z"/><path fill="#b7eaff" d="M4 15h20l3 5H1z"/><ellipse cx="14" cy="17" rx="4" ry="1.6" fill="#186aae"/></svg>搖桿操作<small>三款遊戲共用</small></h3>
          <div id="xbStickModes" role="group" aria-labelledby="xbStickTitle" aria-describedby="xbStickHint"></div>
          <p id="xbStickHint" aria-live="polite"></p>
        </section>
        <div class="xbBrushTitle"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M10 17C13 11 23 1 27 2c2 3-8 15-14 18Zm-2 1c-6 1-2 7-7 9 7 2 13-1 11-6Z" fill="#ffcf48" stroke="#fff4aa" stroke-width="1.4" stroke-linejoin="round"/></svg>
          <h3>選角與彩繪</h3><span id="xbBrushNote" role="status"></span>
        </div>
        <h4>小白大冒險<span id="xbEquipped"></span></h4>
        <div id="xbHeroes" class="xbOutfits"></div>
        <h4>水槍大戰</h4>
        <p class="xbTeamNote">分隊後自動套用對應的彩繪。躲貓貓則在遊戲中上色。</p>
        <div id="xbTeams" class="xbOutfits"></div>
      </section>
      <dialog id="xbPetBook" aria-labelledby="xbPetTitle">
        <header><h2 id="xbPetTitle">戰鬥陀螺</h2>
          <button type="button" id="xbPetClose" aria-label="關閉陀螺圖鑑"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>
        </header>
        <div class="xbPetScroll">
          <div class="xbPetSky" aria-live="polite">
            <div id="xbPetArt"></div>
            <div><h3><span id="xbPetName"></span><small id="xbPetState"></small></h3>
              <div id="xbPetStars"></div>
              <div class="xbPetMeter" aria-hidden="true"><i id="xbPetFill"></i></div>
              <div id="xbPetNext"></div>
            </div>
          </div>
          <h3 class="xbPetHeading">陀螺圖鑑 <small>點圖換裝・未解鎖可預覽</small></h3>
          <div id="xbPetSteps" role="group" aria-label="更換或預覽戰鬥陀螺"></div>
          <p>選最高階會自動成長。累積 50 星後，陀螺會指向 3 公尺內漏掉的星星。躲貓貓的鬼看不到它。</p>
        </div>
        <div class="xbTopActions"><button type="button" id="xbTopEdit">彩繪</button><button type="button" id="xbPetEquip"></button></div>
      </dialog>
      <dialog id="xbTopPaint" aria-labelledby="xbTopTitle">
        <header>
          <button type="button" id="xbTopCancel" aria-label="取消彩繪">${StudioArt.icon("back")}</button>
          <h2 id="xbTopTitle">陀螺彩繪</h2>
          <button type="button" id="xbTopUndo" aria-label="復原">${StudioArt.icon("undo")}</button>
          <button type="button" id="xbTopRedo" aria-label="重做">${StudioArt.icon("redo")}</button>
        </header>
        <div class="xbTopBody">
          <p id="xbTopTip" role="status"></p>
          <div class="xbTopView">
            <canvas id="xbTopFace" width="256" height="256" aria-label="陀螺彩繪區"></canvas>
            <span id="xbWingCount"></span>
            <button type="button" id="xbTopReset" aria-label="清空彩繪">${StudioArt.icon("clear")}</button>
          </div>
          <div class="xbTopPanel">
            <div id="xbTopTools" role="group" aria-label="彩繪工具"></div>
            <div id="xbTopColors" role="group" aria-label="調色盤"><input type="color" aria-label="自選顏色" id="xbTopPicker"></div>
            <div id="xbTopStamps" role="group" aria-label="選擇貼紙" hidden></div>
            <div id="xbTopFill" role="group" aria-label="指定部位">
              <button type="button">主體</button><button type="button">全部刀翼</button><button type="button">核心</button>
            </div>
            <div class="xbTopSize" id="xbTopBrush" hidden>
              <button type="button" id="xbTopEraser">${StudioArt.icon("erase")}橡皮擦</button>
              <span></span><input aria-label="筆刷粗細" type="range" id="xbTopSize" min="2" max="42" value="12"><span></span>
            </div>
            <div class="xbTopSize" id="xbTopScale" hidden>
              <label for="xbStampSize">貼紙大小</label><input type="range" id="xbStampSize" min="16" max="184" value="68">
            </div>
            <div id="xbTopRotate" hidden>
              <button type="button" id="xbTurnLeft">向左轉</button><button type="button" id="xbTurnHome">回正</button><button type="button" id="xbTurnRight">向右轉</button>
            </div>
          </div>
        </div>
        <small>彩繪依暱稱保存在這個瀏覽器</small>
        <button type="button" id="xbTopSave">儲存並裝備</button>
      </dialog>
      <dialog id="xbPrefs" aria-labelledby="xbPrefsTitle">
        <h2 id="xbPrefsTitle">遊戲設定</h2>
        <label>遊戲聲音<input type="checkbox" data-setting="btnSound"></label>
        <label>語音解說<input type="checkbox" data-setting="runVoice"></label>
        <label>背景音樂<input type="range" min="0" max="100" step="5" data-setting="musicVolume"><output></output></label>
        <label>畫質<select data-setting="detail"></select></label>
        <label>搖桿操作<select data-setting="moveStyle"></select></label>
        <button id="xbClose" type="button">完成</button>
      </dialog>`;
    const back = document.createElement("button");
    back.id = "xbBack";
    back.type = "button";
    back.innerHTML = '<svg viewBox="0 0 16 24" aria-hidden="true"><path d="M13 3 4 12l9 9" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>首頁';
    header.prepend(back);
    menu.append(home);
    const boards = document.createElement("div");
    boards.id = "xbBoards";
    boards.setAttribute("role","group");
    boards.setAttribute("aria-label","選擇遊戲紀錄");
    $("visitPanel").after(boards);
    function selectBoard(game) {
      for (const button of boards.children) button.setAttribute("aria-pressed",String(button.dataset.board===game));
      markHomeGame(game,false);
    }
    for (const [game,title] of [["adventure","小白大冒險"],["hide","躲貓貓"],["battle","水槍大戰"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.board = game;
      const art = $("gameShelf").querySelector('[data-game="'+game+'"] svg');
      button.append(art.cloneNode(true),title);
      button.onclick = () => {
        selectBoard(game);
        playerBook.openRecords();
      };
      boards.append(button);
    }

    const panel = $("xbPrefs"), sound = $("xbSound"), stage = $("xbStage");
    const frame = home.querySelector(".xbFrame"), identity = $("xbIdentity"), input = $("xbName");
    const playLabel = $("xbPlay").querySelector("b"), levelLabel = stage.querySelector("span");
    const pref = id => panel.querySelector('[data-setting="'+id+'"]');
    pref("detail").innerHTML = $("detail").innerHTML;
    pref("moveStyle").innerHTML = $("moveStyle").innerHTML;
    const stickHints = {
      classic:"小白大冒險會朝移動方向跑。躲貓貓和水槍大戰左右推可橫移。",
      strafe:"左右推橫移，下拉倒退，人物一直朝前。右手滑動畫面轉向。",
      turn:"左右推原地轉身，斜推邊走邊轉。瞄準、按住發射或爬牆時改為橫移。"
    };
    const stickButtons = Array.from($("moveStyle").options,option=>{
      const button=document.createElement("button");
      button.type="button";
      button.value=option.value;
      button.textContent=option.textContent;
      button.onclick=()=>MoveStyle.set(option.value);
      $("xbStickModes").append(button);
      return button;
    });
    function refreshStick(){
      const style=MoveStyle.get();
      for(const button of stickButtons)button.setAttribute("aria-pressed",String(button.value===style));
      $("xbStickHint").textContent=stickHints[style];
      pref("moveStyle").value=style;
    }
    window.addEventListener("movestylechange",refreshStick);
    refreshStick();

    const petButton = $("xbPet"), book = $("xbPetBook"), steps = $("xbPetSteps"), equip = $("xbPetEquip");
    let preview = null;
    function refreshPet() {
      if (home.hidden) return;
      const data = window.StarPet?.read();
      petButton.hidden = !data;
      if (!data) return;
      const {stars, stage, appearance, names, thresholds, equipped} = data;
      const paintId=runSoloData.name+"|"+data.paintVersion;
      const artId=paintId+"|"+appearance;
      if (petButton.paintId !== artId) {
        petButton.paintId = artId;
        petButton.dataset.stage = appearance;
        $("xbPetIcon").replaceChildren(petPortrait(appearance));
      }
      petButton.setAttribute("aria-label","戰鬥陀螺，"+names[appearance]+"，累積 "+stars+" 星");
      if (!book.open) return;
      if (!steps.children.length) names.forEach((name,i) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.petStage = i;
        item.innerHTML = "<b></b><small></small>";
        item.querySelector("b").textContent = name;
        item.querySelector("small").textContent = i ? "★ "+thresholds[i].toLocaleString("en-US") : "初始";
        item.onclick = () => {
          if (i<=window.StarPet.read().stage && runSoloData.name) {
            preview = null;
            window.StarPet.wear(i);
            return;
          }
          preview = preview === i ? null : i;
          refreshPet();
        };
        steps.append(item);
      });
      if (preview!==null && preview<=stage) preview = null;
      const show = preview ?? appearance;
      const target = thresholds[preview ?? (stage+1)] ?? thresholds[stage];
      const remain = target - stars;
      $("xbPetArt").replaceChildren(petPortrait(show));
      $("xbTopEdit").disabled = preview!==null || !runSoloData.name;
      $("xbPetName").textContent = names[show];
      $("xbPetState").textContent = preview!==null ? "預覽" : appearance===stage ? "自動成長" : "固定造型";
      $("xbPetStars").textContent = "★ "+stars.toLocaleString("en-US")+(remain>0?" / "+target.toLocaleString("en-US"):" 星");
      $("xbPetFill").style.width = (remain>0 ? stars/target*100 : 100)+"%";
      $("xbPetNext").textContent = remain>0 ? "再集 "+remain+" 星解鎖"+(preview!==null ? "" : names[stage+1]) : "已解鎖全部造型！";
      [...steps.children].forEach((el,i) => {
        if(el.paintId!==paintId){
          el.paintId=paintId;
          el.querySelector("canvas")?.remove();
          el.prepend(petPortrait(i));
        }
        el.classList.toggle("xbPetGrown",i<=stage);
        el.setAttribute("aria-label",names[i]+(i>stage ? "，未解鎖，點選預覽" : i===appearance && equipped ? "，跟隨中" : "，點選換上"));
        el.setAttribute("aria-pressed", String(i===show));
        if (i===appearance && equipped) el.setAttribute("aria-current","true");
        else el.removeAttribute("aria-current");
      });
      if (runSoloData.name) {
        equip.setAttribute("aria-pressed",String(equipped));
        equip.textContent = names[appearance]+(equipped ? "・跟隨中" : "・未跟隨");
      } else {
        equip.removeAttribute("aria-pressed");
        equip.textContent = "先取名，再設定跟隨 ›";
      }
    }
    petButton.onclick = () => {
      if (!available() || home.hidden || !identity.hidden) return;
      preview = null;
      book.showModal();
      book.querySelector(".xbPetScroll").scrollTop = 0;
      refreshPet();
    };
    $("xbPetClose").onclick = () => book.close();
    equip.onclick = () => {
      if (!runSoloData.name) {
        book.close();
        $("xbProfile").click();
        return;
      }
      preview = null;
      window.StarPet.equip(!window.StarPet.read().equipped);
    };
    window.addEventListener("starpetchange",refreshPet);
    // Edits are local to the selected shape until Save. Old brush-only drawings
    // are valid history entries too. Never mutate a stroke after committing it.
    const studio=$("xbTopPaint"),face=$("xbTopFace"),picker=$("xbTopPicker"),tip=$("xbTopTip");
    const tools=$("xbTopTools"),palette=$("xbTopColors"),stickers=$("xbTopStamps"),scale=$("xbStampSize");
    const touches=new Map(),hints={
      fill:"選好顏色，點選主體、核心或任一片刀翼",
      brush:"用手指畫線，滑動下方圓點調整粗細",
      erase:"滑過筆跡或貼紙，露出底下的填色",
      sticker:"點一下蓋章，拖曳移動，雙指縮放或轉向",
      rotate:"滑動陀螺轉向，再選畫筆繼續畫"
    };
    let draft,model,owner,tool,ink,stamp,angle,gesture,selected,scaling;
    const history=[],redo=[];
    function render(){
      PetArt.face(model,draft,face);
      face.style.transform="rotate("+angle+"rad)";
      $("xbTopUndo").disabled=!history.length;
      $("xbTopRedo").disabled=!redo.length;
    }
    function configure(){
      const brush=tool==="brush"||tool==="erase";
      for(const button of tools.children)button.setAttribute("aria-pressed",String(button.dataset.mode===tool));
      for(const b of palette.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.value===ink));
      for(const b of stickers.children)b.setAttribute("aria-pressed",String(Number(b.value)===stamp));
      $("xbTopEraser").setAttribute("aria-pressed",String(tool==="erase"));
      tip.textContent=hints[tool];
      palette.hidden=tool!=="fill"&&!brush;
      stickers.hidden=$("xbTopScale").hidden=tool!=="sticker";
      $("xbTopFill").hidden=tool!=="fill";
      $("xbTopBrush").hidden=!brush;
      $("xbTopRotate").hidden=tool!=="rotate";
      picker.value=ink;
      render();
    }
    function snapshot(){
      history.push({colors:draft.colors.slice(),wings:draft.wings?.slice(),lines:draft.lines.slice()});
      if(history.length>40)history.shift();
      redo.length=0;
    }
    function restore(from,to){
      if(touches.size||!from.length)return;
      to.push(draft);draft=from.pop();selected=-1;scaling=false;configure();
    }
    function fill(part){
      if(part<0)return;
      if(part>=3){
        if((draft.wings?.[part-3]||draft.colors[1])===ink)return;
        snapshot();
        draft.wings??=Array(PetArt.bladeCount(model)).fill(null);
        draft.wings[part-3]=ink;
      }else{
        if(draft.colors[part]===ink&&!(part===1&&draft.wings))return;
        snapshot();draft.colors[part]=ink;
        if(part===1)delete draft.wings;
      }
      render();
    }
    function choose(mode){
      if(touches.size)return;
      tool=mode;selected=-1;scaling=false;configure();
    }
    for(const [mode,label] of Object.entries(StudioArt.tools)){
      const b=document.createElement("button");
      b.type="button";b.dataset.mode=mode;b.innerHTML=StudioArt.icon(mode)+label;
      b.onclick=()=>choose(mode);tools.append(b);
    }
    function pick(value){
      if(touches.size)return;
      ink=value;
      if(tool==="erase")tool="brush";
      configure();
    }
    for(const [label,value] of [...StudioArt.colors,["白色","#ffffff"]]){
      const b=document.createElement("button");
      b.type="button";b.value=value;b.style.backgroundColor=value;b.setAttribute("aria-label",label);
      b.onclick=()=>pick(value);picker.before(b);
    }
    picker.oninput=()=>pick(picker.value);
    for(const [k,b] of [...$("xbTopFill").children].entries())b.onclick=()=>{if(!touches.size)fill(k)};
    function setupStamps(){
      if(stickers.children.length)return;
      TopInk.stamps.forEach((i,k)=>{
        const b=document.createElement("button");
        b.type="button";b.value=k;b.setAttribute("aria-label",StudioArt.decals[i][0]);
        b.append(StudioArt.decal(i));
        b.onclick=()=>{if(!touches.size){stamp=k;choose("sticker")}};
        stickers.append(b);
      });
    }
    $("xbTopEraser").onclick=()=>choose(tool==="erase"?"brush":"erase");
    $("xbTopEdit").onclick=()=>{
      owner=runSoloData.name;
      if(!owner||preview!==null)return;
      model=StarPet.read().appearance;
      draft=StarPet.art(model)||PetArt.design(model);
      $("xbTopTitle").textContent=StarPet.read().names[model]+"彩繪";
      $("xbWingCount").textContent=PetArt.bladeCount(model)+" 片刀翼";
      history.length=redo.length=0;angle=stamp=0;scale.value="68";
      touches.clear();gesture=null;ink=StudioArt.colors[4][1];
      setupStamps();choose("fill");studio.showModal();studio.querySelector(".xbTopBody").scrollTop=0;
    };
    const clamp=(v,min=0,max=255)=>Math.max(min,Math.min(max,Math.round(v)));
    // Invert the display rotation so that the same coordinates work for
    // filling, freehand, sticker positioning and the spinning in-game mesh.
    function coords(e){
      const rect=face.getBoundingClientRect(),s=256/face.clientWidth;
      const dx=(e.clientX-rect.left-rect.width/2)*s,dy=(e.clientY-rect.top-rect.height/2)*s;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      return {x:128+dx*cos+dy*sin,y:128+dy*cos-dx*sin,dx,dy};
    }
    function turn(a){
      if(touches.size)return;
      angle=a%(2*Math.PI);
      face.style.transform="rotate("+angle+"rad)";
    }
    $("xbTurnLeft").onclick=()=>turn(angle-Math.PI/6);
    $("xbTurnRight").onclick=()=>turn(angle+Math.PI/6);
    $("xbTurnHome").onclick=()=>turn(0);
    function hasSpace(){
      if(draft.lines.length<120)return true;
      tip.textContent="已畫滿 120 筆，請先復原或清空";return false;
    }
    function stampIndex(x,y){
      for(let k=draft.lines.length-1;k>=0;k--){
        const a=draft.lines[k];
        if(a.stamp!=null&&Math.hypot(a.x-x,a.y-y)<Math.max(12,a.size*.44))return k;
      }
      return -1;
    }
    function updateStamp(change){
      draft.lines[selected]={...draft.lines[selected],...change};
      render();
    }
    scale.oninput=()=>{
      if(touches.size||selected<0)return;
      if(!scaling){snapshot();scaling=true}
      updateStamp({size:Number(scale.value)});
    };
    scale.onchange=()=>{scaling=false};
    function anchor(){
      const [p,q]=touches.values();
      const a=draft.lines[selected];
      gesture={dx:a.x-p.x,dy:a.y-p.y,size:a.size,angle:a.angle};
      if(q){
        gesture.dist=Math.max(4,Math.hypot(q.x-p.x,q.y-p.y));
        gesture.direction=Math.atan2(q.y-p.y,q.x-p.x);
      }
    }
    function trace(p){
      const line=gesture.line,x=clamp(p.x),y=clamp(p.y);
      if(line.length>=2049||Math.hypot(x-line.at(-2),y-line.at(-1))<1.5)return;
      line.push(x,y);render();
    }
    face.onpointerdown=e=>{
      if(e.button!==0||touches.size>=(tool==="sticker"?2:1))return;
      e.preventDefault();
      const p=coords(e),x=clamp(p.x),y=clamp(p.y),part=PetArt.part(model,x,y);
      if(tool==="fill"){if(!touches.size)fill(part);return}
      if(tool==="rotate")gesture={dx:p.dx,dy:p.dy,angle};
      else if(tool==="sticker"){
        if(!touches.size){
          const existing=stampIndex(x,y);
          if(existing<0&&(part<0||!hasSpace()))return;
          snapshot();scaling=false;
          if(existing>=0){
            selected=existing;scale.value=draft.lines[selected].size;
          }else{
            selected=draft.lines.length;
            draft.lines.push({stamp,x,y,size:Number(scale.value),angle:0});
          }
        }
      }else{
        if(part<0||!hasSpace())return;
        snapshot();
        const line=[Number($("xbTopSize").value),x,y];
        if(tool==="brush")line.unshift(ink);
        draft.lines.push(tool==="erase"?{erase:line}:line);
        gesture={line};
      }
      touches.set(e.pointerId,p);face.setPointerCapture(e.pointerId);
      if(tool==="sticker")anchor();
      render();
    };
    face.onpointermove=e=>{
      if(!touches.has(e.pointerId))return;
      const p=coords(e);touches.set(e.pointerId,p);
      if(tool==="rotate"){
        const {dx,dy}=gesture;
        angle=gesture.angle+(Math.hypot(dx,dy)<18?(p.dx-dx)*.02:
          Math.atan2(p.dy,p.dx)-Math.atan2(dy,dx));
        face.style.transform="rotate("+angle+"rad)";
      }else if(tool==="sticker"){
        const [a,b]=touches.values();
        if(b){
          const size=clamp(gesture.size*Math.hypot(b.x-a.x,b.y-a.y)/gesture.dist,16,184);
          const turn=(Math.atan2(b.y-a.y,b.x-a.x)-gesture.direction)*180/Math.PI;
          scale.value=size;
          updateStamp({size,angle:Math.round(gesture.angle+turn)%360});
        }else{
          const x=clamp(a.x+gesture.dx),y=clamp(a.y+gesture.dy);
          if(PetArt.part(model,x,y)>=0)updateStamp({x,y});
        }
      }else trace(p);
    };
    face.onpointerup=face.onpointercancel=face.onlostpointercapture=e=>{
      if(!touches.has(e.pointerId))return;
      if(e.type==="pointerup"&&gesture.line)trace(coords(e));
      touches.delete(e.pointerId);
      if(touches.size)anchor();else gesture=null;
    };
    $("xbTopUndo").onclick=()=>restore(history,redo);
    $("xbTopRedo").onclick=()=>restore(redo,history);
    studio.onkeydown=e=>{
      e.stopPropagation();
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){
        e.preventDefault();$(e.shiftKey?"xbTopRedo":"xbTopUndo").click();
      }
    };
    $("xbTopReset").onclick=()=>{
      if(touches.size)return;
      snapshot();draft=PetArt.design(model);turn(0);choose("fill");
    };
    $("xbTopCancel").onclick=()=>studio.close();
    $("xbTopSave").onclick=()=>{
      if(touches.size)return;
      if(!StarPet.paint(model,draft,owner)){tip.textContent="未儲存，請確認暱稱、空間或減少筆畫";return}
      studio.close();
    };

    function updateSound() {
      sound.setAttribute("aria-pressed", String(soundOn));
      pref("btnSound").checked = soundOn;
    }
    function refresh() {
      if (home.hidden) return;
      const name = runSoloData.name;
      $("xbNickname").textContent = name;
      $("xbNickname").classList.toggle("xbLong", name.length > 5);
      $("xbProfile").setAttribute("aria-label", name ? name+"，改名與角色彩繪" : "設定暱稱與角色");
      $("xbProfile").querySelector(".xbEditLabel").lastChild.nodeValue = name ? "改名・彩繪" : "取名・選角";
      for (const photo of home.querySelectorAll(".xbFace img")) {
        photo.hidden = !myAvatar;
        if (myAvatar) photo.src = myAvatar;
        else photo.removeAttribute("src");
      }
      $("xbRemovePhoto").hidden = !myAvatar;
      const progress = runSoloData.progress();
      const restart = progress.loop && !progress.junction;
      const n = restart ? 1 : progress.n;
      playLabel.textContent = progress.junction ? "續玩・選路" : restart ? "再度出發" : progress.cleared || progress.entry || runSoloData.trail(n) ? "繼續冒險" : "開始冒險";
      levelLabel.textContent = "1-"+n+"　"+runSoloData.courses[n][1];
      stage.setAttribute("aria-label", levelLabel.textContent+"，選擇角色與查看進度");
      refreshPet();
      updateSound();
    }
    function labelLobby() {
      // Background tabs may receive the team invite only on becoming visible.
      if (pendingRunInvite && homeAdventure()) menu.classList.add("xbTeam");
      header.querySelector("h1").textContent = menu.dataset.xbEntry === "records" ? "紀錄與聊天" :
        menu.classList.contains("xbTeam") ? "好友合作" :
        homeAdventure() ? "單人冒險" : homeBattle() ? "水槍大戰" : "躲貓貓";
    }
    function showHome() {
      // A team link may still be waiting for its scripts, or have failed to load.
      // Back cancels that intent. Never leave a connected room behind the player.
      if (pendingRunInvite && G.phase === "menu" && !window.RunCrew?.connected) consumeRunInvite();
      if (!available()) {
        showRoomNotice("回到首頁", mp.roomCode || window.RunCrew?.room?.code);
        return;
      }
      // Also invalidate any outstanding async map or co-op request.
      runStudio.interrupt();
      clearRoomInvite();
      // Do not keep the room search running behind the title screen.
      markHomeGame("adventure",false);
      delete menu.dataset.xbEntry;
      menu.classList.remove("xbTeam");
      identity.hidden = true;
      frame.hidden = false;
      if (home.hidden || grid.dataset.view !== "1") runTab(1);
      MenuNarration.stop();
      menu.classList.add("xbFront");
      home.hidden = false;
      refresh();
    }
    function enter(game, page, source = "") {
      if (home.hidden || !identity.hidden || !available()) return false;
      home.hidden = true;
      menu.dataset.xbEntry = source;
      menu.classList.remove("xbFront");
      menu.classList.toggle("xbTeam", game === "adventure" && page === 0);
      if (menu.dataset.homeGame !== game) {
        // Selecting Adventure opens the current tab. Avoid connecting to a team
        // lobby or loading the map picker on the way to single player.
        if (game === "adventure" && Number(grid.dataset.view) !== page) runTab(page);
        $("gameShelf").querySelector('[data-game="'+game+'"]').click();
      }
      if (Number(grid.dataset.view) !== page) runTab(page);
      labelLobby();
      card.scrollTop = 0;
      return true;
    }
    // 先完成暱稱與選角再離開首頁，取消不會跳到房間或誤開冒險。
    const launch = action => () => {
      if (home.hidden || !identity.hidden || !available()) return;
      if (requirePlayName(action)) action();
    };
    $("xbPlay").onclick = launch(() => {
      if (enter("adventure",1,"play")) $("runSolo").click();
    });
    $("xbStage").onclick = launch(() => enter("adventure",1,"progress"));
    $("xbLevels").onclick = launch(() => {
      if (enter("adventure",1,"levels")) $("runContinue").click();
    });
    // Only explicit cancellation backs out. A programmatic close starts a course.
    const cancelLevels = () => {
      if (menu.dataset.xbEntry === "levels") showHome();
    };
    $("runCancel").addEventListener("click",cancelLevels);
    $("runPicker").addEventListener("cancel",cancelLevels);
    document.addEventListener("runstartcancel",() => {
      if (menu.dataset.xbEntry === "play") showHome();
      else if (menu.dataset.xbEntry === "levels") $("runContinue").click();
    });
    $("xbRecords").onclick = () => {
      if (home.hidden || !identity.hidden || !available()) return;
      selectBoard("adventure");
      enter("adventure",3,"records");
    };
    $("xbCoop").onclick = launch(() => enter("adventure",0));
    $("xbBattle").onclick = launch(() => enter("battle",0));
    $("xbHide").onclick = launch(() => enter("hide",0));
    // Work on a draft until Save. The shared nickname selects the save slot,
    // so never load another player's progress on each keystroke.
    const nameDraft = () => runSoloData.normalizeName(input.value);
    const profile = {
      active: () => available() && !home.hidden && !identity.hidden && !!runSoloData.name && nameDraft() === runSoloData.name,
      notice(text) { $("xbBrushNote").textContent = text || "點角色開始畫"; }
    };
    function nameStatus(text, error = false) {
      $("xbNameStatus").textContent = text;
      input.setAttribute("aria-invalid", String(error));
    }
    function makeOutfit(i) {
      const button = document.createElement("button"), hero = runHeroes.list[i];
      const name = hero?.name || (i === 4 ? "人隊" : "鬼隊");
      button.type = "button";
      button.setAttribute("aria-haspopup", "dialog");
      if (hero) {
        button.dataset.xbHero = i;
        button.innerHTML = runHeroes.portrait(i,"identity");
      } else {
        button.dataset.xbRole = i === 4 ? "human" : "ghost";
        // The lobby is display:none here. Its SVG paint servers are hidden too.
        const icon = $("battleDraw").querySelector('[data-team-art="'+i+'"] svg').cloneNode(true);
        const gradient = $(i === 4 ? "lobbyArt-foam" : "lobbyArt-lav").cloneNode(true);
        gradient.id = "xbTeamFill"+i;
        const defs = document.createElementNS(icon.namespaceURI,"defs");
        defs.append(gradient);
        icon.prepend(defs);
        for (const path of icon.querySelectorAll('[fill^="url("]')) path.setAttribute("fill","url(#"+gradient.id+")");
        button.append(icon);
      }
      const caption = document.createElement("span");
      caption.append(name, document.createElement("small"));
      const description = document.createElement("strong");
      description.textContent = hero ? hero.skill+"・"+hero.detail : (i === 4 ? "加入人隊時使用" : "加入鬼隊時使用");
      button.append(caption, description);
      button.onclick = () => {
        if (!profile.active()) {
          nameStatus("請先儲存暱稱，再開始彩繪。",true);
          input.focus();
          return;
        }
        runStudio.edit(null,i,profile);
      };
      $(hero ? "xbHeroes" : "xbTeams").append(button);
      return button;
    }
    const outfits = Array.from({length:6}, (_,i) => makeOutfit(i));
    function refreshOutfits() {
      if (identity.hidden || home.hidden) return;
      $("xbEquipped").textContent = runHeroes.chosen ? "使用中・"+runHeroes.list[runHeroes.index].name : "選一位冒險夥伴";
      outfits.forEach((button,i) => {
        const art = playerBook.readHeroArt(i);
        const done = i < 4 ? !!art : !isDefaultBattleArt(art);
        button.dataset.painted = done ? "yes" : "no";
        button.classList.toggle("xbChosen", runHeroes.chosen && i === runHeroes.index);
        button.querySelector("small").textContent = done ? "已彩繪" : i < 4 ? "待彩繪" : "預設造型";
        runStudio.preview(button,i,done ? art : null);
      });
    }
    document.addEventListener("runartchange", refreshOutfits);
    document.addEventListener("runherochange", refreshOutfits);
    $("xbProfile").onclick = () => {
      if (!available() || home.hidden) return;
      input.value = runSoloData.name;
      $("xbNameNote").textContent = formerNameHint() || "進度和彩繪跟著暱稱儲存，改回原名就能找回。";
      nameStatus("");
      profile.notice("");
      frame.hidden = true;
      identity.hidden = false;
      identity.scrollTop = 0;
      refresh();
      refreshOutfits();
      playerBook.refreshHeroArt();
      $("xbIdentityBack").focus({preventScroll:true});
    };
    $("xbIdentityBack").onclick = () => {
      showHome();
      $("xbProfile").focus({preventScroll:true});
    };
    $("xbIdentity").addEventListener("keydown", e => {
      if (e.key === "Escape" && !e.isComposing) $("xbIdentityBack").click();
    });
    input.oninput = () => nameStatus("");
    $("xbNameForm").onsubmit = e => {
      e.preventDefault();
      const name = nameDraft();
      if (!name) {
        nameStatus("請輸入暱稱，最多 12 個字。",true);
        input.focus();
        return;
      }
      input.value = name;
      input.blur();
      $("mpName").value = name;
      $("mpName").dispatchEvent(new Event("change",{bubbles:true}));
      refresh();
      refreshOutfits();
      playerBook.refreshHeroArt();
      nameStatus("✓ 已儲存暱稱");
    };
    $("xbAvatar").onclick = () => $("xbPhotoFile").click();
    $("xbPhotoFile").onchange = e => {
      mpAvatarFromFile(e.target.files?.[0], (text,error) => nameStatus(error ? text : "✓ 已更新大頭照"));
      e.target.value = "";
    };
    $("xbRemovePhoto").onclick = () => {
      mpSetAvatar("");
      nameStatus("已移除大頭照");
    };
    back.onclick = showHome;
    sound.onclick = () => $("btnSound").click();
    window.addEventListener("runvoicechange", updateSound);
    $("xbSettings").onclick = () => {
      updateSound();
      pref("runVoice").checked = $("runVoice").checked;
      pref("detail").value = $("detail").value;
      pref("musicVolume").value = $("musicVolume").value;
      panel.querySelector("output").textContent = $("musicVolume").value+"%";
      panel.showModal();
    };
    panel.oninput = e => {
      if (e.target !== pref("musicVolume")) return;
      $("musicVolume").value = e.target.value;
      $("musicVolume").dispatchEvent(new Event("input"));
      panel.querySelector("output").textContent = e.target.value+"%";
    };
    panel.onchange = e => {
      const id = e.target.dataset.setting;
      if (id === "moveStyle") MoveStyle.set(e.target.value);
      if (id === "btnSound" || id === "runVoice") $(id).click();
      if (id === "detail") {
        $("detail").value = e.target.value;
        $("detail").dispatchEvent(new Event("change"));
      }
    };
    $("xbClose").onclick = () => panel.close();
    panel.onclick = e => {
      if (e.target !== panel) return;
      const r = panel.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
    };
    document.addEventListener("homegamechange", labelLobby);
    // Sync completion may update the last checkpoint while the menu is open.
    const changes = new MutationObserver(refresh);
    for (const id of ["runBest","mpAvatarBtn"]) changes.observe($(id),{childList:true});
    new MutationObserver(records => {
      if (available() && records.some(r => r.oldValue?.split(/\s+/).includes("hidden"))) showHome();
    }).observe(menu,{attributes:true,attributeOldValue:true,attributeFilter:["class"]});
    menu.classList.add("xbLauncher");
    if (assetBoot.invite && !assetBoot.inviteCancelled) {
      menu.classList.toggle("xbTeam", homeAdventure());
      labelLobby();
    } else showHome();
  }
})();
