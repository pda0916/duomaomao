// The title and lobby share nickname-based progress and artwork.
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
      !mp.roomCode && !mp.autoJoin && !pcSession && !window.HomeRun?.active;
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
            <span id="xbPetIcon"></span><b>我的寵物</b>
          </button>
        </div>
        <div class="xbActions">
          <button id="xbPlay" type="button">
            <svg viewBox="0 0 28 32" aria-hidden="true"><path d="M2 4Q2 0 6 2L25 13.5Q29 16 25 18.5L6 30Q2 32 2 28Z"/></svg>
            <span><b>開始冒險</b><small hidden></small></span>
          </button>
          <div class="xbRow">
            <button id="xbLevels" type="button" aria-label="選擇關卡" aria-haspopup="dialog"></button>
            <button id="xbMissions" type="button" aria-haspopup="dialog" aria-controls="xbQuestBook">
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <g stroke="#10205a" stroke-width="3" stroke-linejoin="round">
                  <path d="M8 8Q10 5 17 6L53 8L57 55Q54 59 47 59L13 56Q8 56 8 52Z" fill="#5045b9"/>
                  <path d="M14 45L53 46V55L14 54Q7 50 14 45" fill="#fff0bc"/>
                  <path d="M7 49L8 10Q8 5 15 5L55 8V46L13 44Q9 44 7 49Z" fill="#9550e7"/>
                  <path d="M7 49L8 10Q8 5 17 5L16 44Q8 44 7 49" fill="#60cdff"/>
                  <path d="M36 11L40 20L51 22L43 30L44 39L35 34L26 38L28 28L21 21L31 20Z" fill="#ffdf40"/>
                  <path d="M22 49L31 49V61L26 58L21 61Z" fill="#ff575d"/>
                </g>
                <path d="M20 10L31 11M43 12L50 13" fill="none" stroke="#ffbcfd" stroke-linecap="round" stroke-width="3"/>
              </svg>任務圖鑑
            </button>
          </div>
          <div class="xbRow xbExtras">
            <button id="xbHide" type="button" aria-label="躲貓貓"></button>
            <button id="xbBattle" type="button" aria-label="水槍大戰"></button>
          </div>
          <button id="xbRecords" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14q2 0 2 2v11q0 2-2 2h-9l-6 4v-4q-1-1-1-2V5q0-2 2-2ZM8 13v-2m4 2V7m4 6V9"/></svg>
            紀錄與聊天
          </button>
          <button id="xbTrailer" type="button" aria-haspopup="dialog" aria-controls="xbTrailerDialog" aria-label="播放小白大冒險遊戲預告，30 秒">
            <img src="${new URL('assets/xiaobai-share-30.jpg',source).href}" alt="" decoding="async" fetchpriority="low">
            <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#07183fc9" stroke="white" stroke-width="2"/><path d="M15 12Q15 10 17 11L30 19Q31.5 20 30 21L17 29Q15 30 15 28Z" fill="#ffdc49"/></svg>
            <span>小白大冒險<small>遊戲預告</small></span>
            <b>0:30</b>
          </button>
        </div>
        <div id="xbDeparture" hidden>
          <span aria-hidden="true">★</span>
          <strong role="status"></strong>
          <button type="button">取消</button>
        </div>
      </div>
      <dialog id="xbTrailerDialog" aria-labelledby="xbTrailerTitle">
        <header>
          <h2 id="xbTrailerTitle">小白大冒險 <small>遊戲預告</small></h2>
          <button type="button" id="xbTrailerClose" aria-label="關閉預告" autofocus>×</button>
        </header>
        <video id="xbTrailerVideo" aria-labelledby="xbTrailerTitle" controls playsinline preload="none">
          <track kind="captions" srclang="zh-TW" label="繁體中文">
        </video>
        <p id="xbTrailerError" role="status" hidden>影片暫時無法播放，請確認網路連線後再試。</p>
      </dialog>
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
          <p id="xbNameNote" role="status"></p>
          <p>同名玩家能讀寫同一份紀錄，請用不重複的暱稱。</p>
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
      <dialog id="xbQuestBook" aria-labelledby="xbQuestTitle">
        <header><h2 id="xbQuestTitle">任務圖鑑</h2>
          <button type="button" id="xbQuestClose" aria-label="關閉任務圖鑑">×</button>
        </header>
        <p>點已解鎖的任務開始挑戰，完成後魔王就會現身。</p>
        <div id="xbQuestTabs" role="group" aria-label="選擇篇章"></div>
        <div id="xbQuestList"></div>
        <small id="xbCampaignStatus">第一次從我家出發，之後接續上次關卡。</small>
      </dialog>
      <dialog id="xbPetBook" aria-labelledby="xbPetTitle">
        <header><h2 id="xbPetTitle">我的寵物</h2>
          <button type="button" id="xbPetClose" aria-label="關閉成長圖鑑"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>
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
          <h3 class="xbPetHeading">成長圖鑑 <small>點圖換裝・未解鎖可預覽</small></h3>
          <div id="xbPetSteps" role="group" aria-label="更換或預覽飛行寵物"></div>
          <p id="xbPetPaintHint" role="status">點「彩繪」就能把這隻的配色和圖案套用到全部造型。</p>
          <small id="xbPetSync" role="status"></small>
          <p>選最高階，星星越多，寵物越大。集滿 50 星孵化後，會幫你找 3 公尺內的星星。躲貓貓的鬼看不到牠。</p>
        </div>
        <div class="xbTopActions"><button type="button" id="xbTopEdit">彩繪</button><button type="button" id="xbPetEquip"></button></div>
      </dialog>
      <dialog id="xbTopPaint" aria-labelledby="xbTopTitle">
        <header>
          <button type="button" id="xbTopCancel" aria-label="取消彩繪">${StudioArt.icon("back")}</button>
          <h2 id="xbTopTitle">寵物彩繪</h2>
          <button type="button" id="xbTopUndo" aria-label="復原">${StudioArt.icon("undo")}</button>
          <button type="button" id="xbTopRedo" aria-label="重做">${StudioArt.icon("redo")}</button>
        </header>
        <div class="xbTopBody">
          <p id="xbTopTip" role="status"></p>
          <div class="xbTopView">
            <canvas id="xbTopFace" width="512" height="512" aria-label="寵物彩繪區"></canvas>
            <span id="xbPetSide"></span>
            <button type="button" id="xbTopReset" aria-label="清空彩繪">${StudioArt.icon("clear")}</button>
          </div>
          <div class="xbTopPanel">
            <div id="xbTopTools" role="group" aria-label="彩繪工具"></div>
            <div id="xbTopColors" role="group" aria-label="調色盤"><input type="color" aria-label="自選顏色" id="xbTopPicker"></div>
            <div id="xbTopStamps" role="group" aria-label="選擇貼紙" hidden></div>
            <div id="xbTopFill" role="group" aria-label="指定部位"></div>
            <div class="xbTopSize" id="xbTopBrush" hidden>
              <button type="button" id="xbTopEraser">${StudioArt.icon("erase")}橡皮擦</button>
              <span></span><input aria-label="筆刷粗細" type="range" id="xbTopSize" min="2" max="42" value="12"><span></span>
            </div>
            <div class="xbTopSize" id="xbTopScale" hidden>
              <label for="xbStampSize">貼紙大小</label><input type="range" id="xbStampSize" min="16" max="184" value="68">
            </div>
          </div>
        </div>
        <small>彩繪會依暱稱同步，換手機輸入同名即可取回</small>
        <div class="xbPaintActions">
          <button type="button" id="xbTopSave">只存這隻</button>
          <button type="button" id="xbTopAll">套用全部</button>
        </div>
      </dialog>
      <dialog id="xbPetReplace" aria-labelledby="xbReplaceTitle" aria-describedby="xbReplaceNote">
        <h2 id="xbReplaceTitle">套用到全部 7 種造型？</h2>
        <p id="xbReplaceNote">其他造型的彩繪會被取代。未解鎖的造型也會沿用這份彩繪。</p>
        <div class="xbPaintActions">
          <button type="button" id="xbReplaceCancel" autofocus>取消</button>
          <button type="button" id="xbReplaceApply">確定套用</button>
        </div>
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
    const homeBack = document.createElement("button");
    homeBack.id = "xbBack";
    homeBack.type = "button";
    homeBack.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.6 2.7a2.2 2.2 0 0 1 2.8 0L23 11a1.3 1.3 0 0 1-1.7 2l-1.1-.9v7.4a2 2 0 0 1-2 2h-4.1v-7H9.9v7H5.8a2 2 0 0 1-2-2v-7.4l-1.1.9A1.3 1.3 0 0 1 1 11z"/></svg>回首頁';
    header.prepend(homeBack);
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
    for (const [game,title] of [["hide","躲貓貓"],["battle","水槍大戰"]]) {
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

    const panel = $("xbPrefs"), sound = $("xbSound");
    const trailerButton = $("xbTrailer"), trailer = $("xbTrailerDialog");
    const video = $("xbTrailerVideo"), videoError = $("xbTrailerError");
    const captions = video.querySelector("track");
    // Keep the game's jump shortcut and page-level touch guard off native controls.
    trailerButton.onkeydown = trailer.onkeydown = e => e.stopPropagation();
    video.addEventListener("touchmove", e => e.stopPropagation(), {passive:true});
    trailerButton.onclick = () => {
      videoError.hidden = true;
      trailer.showModal();
      video.muted = !soundOn;
      video.poster = new URL("assets/xiaobai-trailer-30.jpg", source).href;
      captions.src = new URL("assets/xiaobai-trailer-30.vtt", source).href;
      video.src = new URL("assets/xiaobai-trailer-30.mp4", source).href;
      // Some in-app browsers require another tap on the native controls.
      video.play()?.catch(() => {});
    };
    video.onerror = () => {
      if (trailer.open && video.error) videoError.hidden = false;
    };
    function stopTrailer() {
      if (!video.hasAttribute("src")) return;
      video.pause();
      video.removeAttribute("poster");
      captions.removeAttribute("src");
      video.removeAttribute("src");
      video.load();
    }
    $("xbTrailerClose").onclick = () => trailer.close();
    trailer.onclick = e => { if (e.target === trailer) trailer.close() };
    trailer.onclose = () => { if (!trailer.open) stopTrailer() };
    window.addEventListener("pagehide", () => {
      if (trailer.open) trailer.close();
      stopTrailer();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && trailer.open) video.pause();
    });
    const frame = home.querySelector(".xbFrame"), identity = $("xbIdentity"), input = $("xbName");
    const playLabel = $("xbPlay").querySelector("b"), destination = $("xbPlay").querySelector("small");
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
      petButton.setAttribute("aria-label","飛行寵物，"+names[appearance]+"，累積 "+stars+" 星");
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
      $("xbPetPaintHint").textContent=preview!==null?"解鎖後就能換上這個造型。":"點「彩繪」可將配色和圖案套用到全部造型。";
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
      StarPet.queueArt();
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
    window.addEventListener("petartstatus",()=>{
      $("xbPetSync").textContent=StarPet.artStatus;
    });
    // Keep drawings and undo history local to the selected stage until Save.
    const studio=$("xbTopPaint"),face=$("xbTopFace"),picker=$("xbTopPicker"),tip=$("xbTopTip");
    const tools=$("xbTopTools"),palette=$("xbTopColors"),stickers=$("xbTopStamps"),scale=$("xbStampSize");
    const touches=new Map(),hints={
      fill:"選好顏色，再點要上色的部位",
      brush:"用手指畫線，滑動下方圓點調整粗細",
      erase:"滑過筆跡或貼紙，露出底下的填色",
      sticker:"點一下蓋章，拖曳移動，雙指縮放或轉向"
    };
    let draft,model,owner,tool,ink,stamp,back,gesture,selected,scaling;
    const history=[],redo=[];
    function render(){
      PetArt.face(model,draft,face,back);
      $("xbPetSide").textContent=back?"背面":"正面";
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
      picker.value=ink;
      render();
    }
    function snapshot(){
      history.push({back,data:{colors:draft.colors.slice(),lines:draft.lines.slice()}});
      if(history.length>40)history.shift();
      redo.length=0;
    }
    function restore(from,to){
      if(touches.size||!from.length)return;
      to.push({back,data:draft});
      ({back,data:draft}=from.pop());selected=-1;scaling=false;configure();
    }
    function fill(part){
      if(part<0||draft.colors[part]===ink)return;
      snapshot();draft.colors[part]=ink;
      render();
    }
    function choose(mode){
      if(touches.size)return;
      if(mode==="rotate")back=!back;
      else tool=mode;
      selected=-1;scaling=false;configure();
    }
    for(const [mode,label] of Object.entries(StudioArt.tools)){
      const b=document.createElement("button");
      b.type="button";b.dataset.mode=mode;b.innerHTML=StudioArt.icon(mode)+(mode==="rotate"?"翻面":label);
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
    function setupParts(){
      const panel=$("xbTopFill");
      panel.replaceChildren();
      const parts=model?["身體","臉和腳","左翅膀","右翅膀","星飾","細節"]:["蛋殼","斑點",null,null,"星飾"];
      parts.forEach((label,k)=>{
        if(!label)return;
        const b=document.createElement("button");
        b.type="button";b.textContent=label;b.dataset.part=k;
        b.onclick=()=>{if(!touches.size)fill(k)};
        panel.append(b);
      });
    }
    function setupStamps(){
      if(stickers.children.length)return;
      PetInk.stamps.forEach((i,k)=>{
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
      history.length=redo.length=0;back=false;stamp=0;scale.value="68";
      touches.clear();gesture=null;ink=StudioArt.colors[4][1];
      setupParts();setupStamps();choose("fill");studio.showModal();studio.querySelector(".xbTopBody").scrollTop=0;
    };
    const clamp=(v,min=0,max=255)=>Math.max(min,Math.min(max,Math.round(v)));
    function coords(e){
      const r=face.getBoundingClientRect();
      return {x:256*(e.clientX-r.left)/r.width,y:256*(e.clientY-r.top)/r.height};
    }
    function hasSpace(){
      if(draft.lines.length<120)return true;
      tip.textContent="已畫滿 120 筆，請先復原或清空";return false;
    }
    function stampIndex(x,y){
      for(let k=draft.lines.length-1;k>=0;k--){
        const a=draft.lines[k];
        if(a.back===back&&a.stamp!=null&&Math.hypot(a.x-x,a.y-y)<Math.max(12,a.size*.44))return k;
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
      const p=coords(e),x=clamp(p.x),y=clamp(p.y),part=PetArt.part(model,x,y,back);
      if(tool==="fill"){if(!touches.size)fill(part);return}
      if(tool==="sticker"){
        if(!touches.size){
          const existing=stampIndex(x,y);
          if(existing<0&&(part<0||!hasSpace()))return;
          snapshot();scaling=false;
          if(existing>=0){
            selected=existing;scale.value=draft.lines[selected].size;
          }else{
            selected=draft.lines.length;
            draft.lines.push({back,stamp,x,y,size:Number(scale.value),angle:0});
          }
        }
      }else{
        if(part<0||!hasSpace())return;
        snapshot();
        const line=[Number($("xbTopSize").value),x,y];
        if(tool==="brush")line.unshift(ink);
        draft.lines.push(tool==="erase"?{back,erase:line}:{back,brush:line});
        gesture={line};
      }
      touches.set(e.pointerId,p);face.setPointerCapture(e.pointerId);
      if(tool==="sticker")anchor();
      render();
    };
    face.onpointermove=e=>{
      if(!touches.has(e.pointerId))return;
      const p=coords(e);touches.set(e.pointerId,p);
      if(tool==="sticker"){
        const [a,b]=touches.values();
        if(b){
          const size=clamp(gesture.size*Math.hypot(b.x-a.x,b.y-a.y)/gesture.dist,16,184);
          const turn=(Math.atan2(b.y-a.y,b.x-a.x)-gesture.direction)*180/Math.PI;
          scale.value=size;
          updateStamp({size,angle:Math.round(gesture.angle+turn)%360});
        }else{
          const x=clamp(a.x+gesture.dx),y=clamp(a.y+gesture.dy);
          if(PetArt.part(model,x,y,back)>=0)updateStamp({x,y});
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
      snapshot();draft=PetArt.design(model);back=false;choose("fill");
    };
    $("xbTopCancel").onclick=()=>studio.close();
    function savePet(all){
      if(touches.size)return;
      if(!StarPet.paint(model,draft,owner,all)){tip.textContent="未儲存，請確認暱稱、空間或減少筆畫";return}
      studio.close();
      $("xbPetPaintHint").textContent=all?"✓ 已套用到全部 7 種造型，包含未解鎖的寵物。":"✓ 已儲存這隻寵物的彩繪。";
    }
    const replace=$("xbPetReplace");
    $("xbTopSave").onclick=()=>savePet(false);
    $("xbTopAll").onclick=()=>{
      if(touches.size)return;
      if(StarPet.read().names.some((_,i)=>i!==model&&StarPet.art(i)))replace.showModal();
      else savePet(true);
    };
    $("xbReplaceCancel").onclick=()=>replace.close();
    $("xbReplaceApply").onclick=()=>{replace.close();savePet(true)};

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
      const resume = !!progress.started && !restart;
      playLabel.textContent = resume ? "繼續冒險" : restart ? "再度出發" : "開始冒險";
      destination.textContent = resume ? runCode(progress.n)+" "+runSoloData.courses[progress.n][1]+(progress.junction?"・選路":"") : "";
      $("xbCampaignStatus").textContent = !name ? "第一次從我家出發，之後接續上次關卡。" :
        progress.synced ? "冒險進度與夥伴已依暱稱同步。" : "進度依暱稱保留，連上伺服器後自動同步。";
      destination.hidden = !resume;
      playLabel.parentElement.classList.toggle("xbContinue",resume);
      refreshPet();
      updateSound();
    }
    function labelLobby() {
      header.querySelector("h1").textContent = menu.dataset.xbEntry === "records" ? "紀錄與聊天" :
        homeAdventure() ? "單人冒險" : homeBattle() ? "水槍大戰" : "躲貓貓";
    }
    function showHome() {
      if (!available()) {
        showRoomNotice("回到首頁", mp.welcomed || mp.isHost ? mp.roomCode : null, true);
        return;
      }
      // Cancel any pending map request.
      runStudio.interrupt();
      clearRoomInvite();
      // Do not keep the room search running behind the title screen.
      markHomeGame("adventure",false);
      delete menu.dataset.xbEntry;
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
      if (menu.dataset.homeGame !== game) {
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
    // Adventure dialogs live on the document top layer. Keep the title behind
    // them, including during asynchronous painting, script and checkpoint loads.
    const departure=$("xbDeparture"), cancel=departure.querySelector("button");
    const actions=frame.querySelector(".xbActions"), sky=frame.querySelector(".xbSky");
    let release=null;
    window.beginAdventureLoad=(action,course)=>{
      if(home.hidden||frame.hidden||!menu.classList.contains("xbFront"))return;
      release?.();
      actions.inert=sky.inert=true;
      menu.classList.add("xbDeparting");
      const label=departure.querySelector("strong");
      label.textContent=action==="paint"?"準備畫筆中…":action==="resume"?"準備路線圖…":
        action==="branch"?"前往 "+runCode(course)+"…":"準備冒險中…";
      cancel.textContent="取消";
      departure.classList.remove("xbFailed");
      const show=()=>{
        departure.hidden=false;
        frame.classList.add("xbWaiting");
      };
      // Cached launches can complete in the same frame. Don't blink a spinner.
      const timer=setTimeout(show,180);
      function close(){
        if(release!==close)return;
        clearTimeout(timer);
        release=null;
        menu.classList.remove("xbDeparting");
        frame.classList.remove("xbWaiting");
        departure.hidden=true;
        actions.inert=sky.inert=false;
      }
      release=close;
      cancel.onclick=()=>{
        close();
        cancelAdventureLoad();
        showHome();
      };
      return failed=>{
        if(release!==close)return;
        clearTimeout(timer);
        if(failed){
          label.textContent=action==="paint"?"畫筆載入失敗":"載入失敗，請重試";
          cancel.textContent="返回";
          departure.classList.add("xbFailed");
          show();
        }else if(window.HomeRun?.active){
          // The main render loop is already scheduled. Reveal its first game
          // frame instead of exposing the previously rendered menu camera.
          requestAnimationFrame(close);
        }else close();
      };
    };
    const explore=(action,course)=>launch(()=>{
      if(release||home.hidden||!identity.hidden||!available())return;
      menu.dataset.xbEntry=action==="resume"?"levels":"play";
      openAdventure(action,course);
    });
    $("xbPlay").onclick = explore("start");
    $("xbLevels").onclick = explore("resume");
    // Only explicit cancellation backs out. A programmatic close starts a course.
    const cancelLevels = () => {
      if (menu.dataset.xbEntry === "levels") showHome();
    };
    $("runCancel").addEventListener("click",cancelLevels);
    $("runPicker").addEventListener("cancel",cancelLevels);
    document.addEventListener("runstartcancel",() => {
      if (menu.dataset.xbEntry === "play") showHome();
      else if (menu.dataset.xbEntry === "levels") openAdventure("resume");
    });
    $("xbRecords").onclick = () => {
      if (home.hidden || !identity.hidden || !available()) return;
      selectBoard("hide");
      enter("hide",3,"records");
    };
    const questBook = $("xbQuestBook"), questList = $("xbQuestList"), tabs = $("xbQuestTabs");
    const chapters = ["幽靈入侵","神祕的時空裂縫","英雄的誕生","最終決戰"];
    function showChapter(chapter) {
      [...tabs.children].forEach((tab,i)=>tab.setAttribute("aria-pressed",String(i===chapter)));
      const heading=document.createElement("h3");
      heading.textContent=chapters[chapter];
      questList.replaceChildren(heading);
      const wins=runSoloData.records();
      for(let n=chapter*5+1;n<=chapter*5+5;n++) {
        const info=RunMissions.info(n),locked=runSoloData.lockHint(n,wins);
        const b=document.createElement("button");
        b.type="button";
        b.innerHTML='<img alt=""><span><b></b><strong></strong><small></small></span><i aria-hidden="true">›</i>';
        b.querySelector("img").src=runSoloData.thumb(n);
        b.querySelector("b").textContent=runCode(n)+" "+runSoloData.courses[n][1]+(wins[n]?"　✓":"");
        b.querySelector("strong").textContent=info.title;
        b.querySelector("small").textContent=info.brief;
        const party=document.createElement("span");
        party.className="xbParty";
        for(const ally of RunMissions.party(n)){
          const badge=document.createElement("em");
          badge.dataset.ally=ally.kind;
          badge.textContent=ally.name+" "+(runSoloData.hasAlly(ally.kind)?ally.skill:"完成任務加入");
          badge.setAttribute("aria-label",badge.textContent+"，"+ally.help);
          party.append(badge);
        }
        b.querySelector("span").append(party);
        if(locked){
          b.disabled=true;
          b.querySelector("i").textContent="🔒";
          const hint=document.createElement("small");
          hint.className="xbLockHint";
          hint.textContent="未解鎖 · "+locked;
          b.querySelector("span").append(hint);
        }else b.onclick=()=>{
          questBook.close();
          explore("branch",n)();
        };
        questList.append(b);
      }
      questList.scrollTop=0;
    }
    chapters.forEach((name,i)=>{
      const b=document.createElement("button");
      b.type="button";
      b.textContent="第"+(i+1)+"篇";
      b.setAttribute("aria-label",b.textContent+"　"+name);
      b.onclick=()=>showChapter(i);
      tabs.append(b);
    });
    $("xbMissions").onclick=async()=>{
      tabs.hidden=true;
      questList.textContent="準備任務中…";
      questBook.showModal();
      try{
        await runScript("run-missions",window.RunMissions);
        if(!questBook.open)return;
        tabs.hidden=false;
        showChapter(Math.floor((runSoloData.progress().n-1)/5));
      }catch{questList.textContent="無法載入任務，請重新開啟圖鑑。"}
    };
    $("xbQuestClose").onclick=()=>questBook.close();
    $("xbBattle").onclick = launch(() => enter("battle",0));
    $("xbHide").onclick = launch(() => enter("hide",0));
    // Keep edits in a draft so typing cannot clear the current run or switch artwork.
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
    function syncNote(){
      const name=runSoloData.name;
      if(identity.hidden||home.hidden||!name||nameDraft()!==name)return;
      const progress=runSoloData.progress(), pet=StarPet.artState, art=playerBook.artState;
      const failed=art==="retry"||pet==="retry"||runSoloData.syncFailed;
      const ready=art==="ready"&&pet==="ready"&&progress.synced;
      $("xbNameNote").textContent=!navigator.onLine?"目前離線，連線後會自動同步。":
        failed?"同步尚未完成，會自動重試。也可以再按一次儲存。":
        ready?"✓ 已同步「"+name+"」・通關 "+progress.cleared+"/"+runSoloData.last+"・夥伴 "+(runSoloData.read().allies||[]).length+" 位・彩繪與設定已同步":
        "正在載入「"+name+"」的進度、夥伴、角色、寵物與設定…";
    }
    function refreshOutfits() {
      if (identity.hidden || home.hidden) return;
      $("xbEquipped").textContent = runHeroes.chosen ? "使用中・"+runHeroes.list[runHeroes.index].name : "選一位冒險夥伴";
      outfits.forEach((button,i) => {
        const art = playerBook.readHeroArt(i);
        const done = i < 4 ? !!art : !isDefaultBattleArt(art);
        button.dataset.painted = done ? "yes" : "no";
        button.classList.toggle("xbChosen", runHeroes.chosen && i === runHeroes.index);
        button.querySelector("small").textContent = done ? "已彩繪" : playerBook.loading(i) ? "載入中…" : i < 4 ? "待彩繪" : "預設造型";
        runStudio.preview(button,i,done ? art : null);
      });
    }
    document.addEventListener("runartchange", refreshOutfits);
    document.addEventListener("profilesync",()=>{refreshOutfits();syncNote()});
    document.addEventListener("runprogresschange",syncNote);
    window.addEventListener("petartstatus",syncNote);
    window.addEventListener("offline",syncNote);
    window.addEventListener("online",syncNote);
    document.addEventListener("runherochange", refreshOutfits);
    $("xbProfile").onclick = () => {
      if (!available() || home.hidden) return;
      input.value = runSoloData.name;
      $("xbNameNote").textContent = formerNameHint() || "儲存暱稱後，會載入進度、夥伴、選角、彩繪與設定。";
      nameStatus("");
      profile.notice("");
      frame.hidden = true;
      identity.hidden = false;
      identity.scrollTop = 0;
      refresh();
      refreshOutfits();
      playerBook.refreshHeroArt();
      syncNote();
      $("xbIdentityBack").focus({preventScroll:true});
    };
    $("xbIdentityBack").onclick = () => {
      showHome();
      $("xbProfile").focus({preventScroll:true});
    };
    $("xbIdentity").addEventListener("keydown", e => {
      if (e.key === "Escape" && !e.isComposing) $("xbIdentityBack").click();
    });
    input.oninput = () => {
      nameStatus("");
      $("xbNameNote").textContent="按「儲存」載入這個暱稱的遊戲紀錄和彩繪。";
      syncNote();
    };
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
      const same=name===runSoloData.name;
      $("mpName").value = name;
      $("mpName").dispatchEvent(new Event("change",{bubbles:true}));
      refresh();
      refreshOutfits();
      if(same)playerBook.reload();
      nameStatus("");
      syncNote();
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
    homeBack.onclick = showHome;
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
    // Refresh the current chapter after a run.
    const changes = new MutationObserver(refresh);
    for (const id of ["runBest","mpAvatarBtn"]) changes.observe($(id),{childList:true});
    new MutationObserver(records => {
      if (trailer.open && (home.hidden || menu.classList.contains("hidden"))) trailer.close();
      if (available() && records.some(r => r.oldValue?.split(/\s+/).includes("hidden"))) showHome();
    }).observe(menu,{attributes:true,attributeOldValue:true,attributeFilter:["class"]});
    menu.classList.add("xbLauncher");
    document.addEventListener("runprogresschange",()=>{
      if(!home.hidden)refresh();
      if(questBook.open&&!tabs.hidden&&window.RunMissions){
        const scroll=questList.scrollTop;
        const chapter=[...tabs.children].findIndex(b=>b.getAttribute("aria-pressed")==="true");
        if(chapter>=0)showChapter(chapter);
        questList.scrollTop=scroll;
      }
    });
    if (assetBoot.invite && !assetBoot.inviteCancelled) {
      labelLobby();
    } else showHome();
  }
})();
