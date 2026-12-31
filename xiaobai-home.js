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
  // Each instance owns its paint servers. A closed dialog must not hide
  // the gradients used by the little companion on the title screen.
  function petPortrait(i, id) {
    const fur = ["#87e8ef","#ffcc62","#4ce0bb","#4ac4ff","#9190ff","#ffae32","#1b3279"][i];
    const shade = ["#4c8ede","#f29844","#189ca2","#296be4","#5446c4","#ed6937","#0b1657"][i];
    const edge = "#122456", gold = "#ffbf26", ivory = "#fff8df";
    const star = (x,y,r) => `<path transform="translate(${x} ${y}) scale(${r/10})" fill="${gold}" stroke="#af530d" stroke-width="1.4" d="M0-10 3-4 10-3 5 2 6 9 0 6-6 9-5 2-10-3-3-4Z"/><path transform="translate(${x} ${y}) scale(${r/10})" stroke="#fff988" stroke-width="2" fill="none" d="M-6-2-2-3 0-7"/> `;
    const wing = i === 6 ? "#75ffdf" : i === 5 ? "#fff082" : "#def6ff";
    const pair = content => content + '<g transform="translate(120 0) scale(-1 1)">'+content+'</g>';
    const wings = i===1 || i>=4 ? pair(`<path fill="${wing}" d="M36 58Q17 55 5 39Q-1 58 13 64Q8 74 21 75Q20 84 37 83Z"/><path fill="${i===6?"#ba8bff":fur}" stroke="none" d="M30 68Q17 64 12 54Q15 66 30 72M30 74Q22 73 17 68Q19 75 30 78"/>`) : "";
    const crown = i>=5 ? `<path fill="${gold}" d="M47 25 42 9 53 16 60 5 67 16 78 9 73 25Z"/><path fill="#ff4d77" stroke-width="1.8" d="m60 12 4 5-4 5-4-5Z"/>` : "";
    const coat = 'url(#'+id+')';
    const egg = `<path fill="${coat}" d="M60 9C38 9 25 45 25 65A35 33 0 0 0 95 65C95 45 82 9 60 9Z"/>
      <g stroke="none" fill="#29c8df"><ellipse cx="51" cy="32" rx="7" ry="10" transform="rotate(24 51 32)"/><circle cx="78" cy="43" r="5"/><circle cx="48" cy="79" r="6"/><circle cx="76" cy="76" r="4"/></g>
      <path fill="${gold}" d="M25 49Q60 61 95 49L97 60Q60 74 23 60Z"/>${star(60,59,15)}`;
    const kitten = () => `${wings}
      ${i>1?`<path d="M76 85Q99 94 106 71" fill="none" stroke-width="12"/><path d="M76 85Q99 94 106 71" fill="none" stroke="${fur}" stroke-width="7"/>${star(105,71,10)}`:""}
      <ellipse fill="${coat}" cx="60" cy="76" rx="25" ry="21"/>
      <ellipse fill="${ivory}" stroke="none" cx="60" cy="82" rx="15" ry="13"/>
      ${pair(`<ellipse cx="42" cy="91" rx="10" ry="8" fill="${fur}"/><ellipse cx="39" cy="78" rx="8" ry="9" fill="${ivory}"/>`)}
      ${i>1?`<path fill="${coat}" d="M24 41Q19 23 24 11Q38 14 46 23Q60 19 74 23Q82 14 96 11Q101 23 96 41C113 95 7 95 24 41Z"/>
        ${pair('<path d="M27 19Q26 27 28 34L39 26Z" fill="#ff9aaa" stroke="none"/>')}${crown}`:
        `<path fill="${coat}" d="M53 16Q49 10 47 8Q59 5 66 16C112 21 115 83 60 83S8 21 53 16Z"/>`}
      <ellipse fill="${ivory}" stroke="none" cx="60" cy="56" rx="32" ry="21"/>
      ${star(60,34,9)}
      ${pair('<g stroke="none"><ellipse fill="#ff9da3" cx="37" cy="63" rx="6" ry="3.6"/><ellipse fill="#152757" cx="46" cy="54" rx="5" ry="7.4"/><circle fill="white" cx="47" cy="51" r="2.1"/></g>')}
      <path d="M54 62q3 6 6 0 3 6 6 0" fill="none" stroke-width="2.5"/>
      ${i===6?'<ellipse cx="60" cy="10" rx="30" ry="7" fill="none" stroke="#ffe66a" stroke-width="4"/>':""}`;
    const size = [.54,.64,.71,.78,.85,.93,1][i];
    return `<svg viewBox="0 0 120 104" aria-hidden="true" focusable="false">
      <defs><radialGradient id="${id}" cx=".4" cy=".25" r=".75">
        <stop stop-color="${i===6?"#715ceb":"#fff"}"/><stop offset=".58" stop-color="${i?fur:ivory}"/><stop offset="1" stop-color="${i?shade:"#8acde8"}"/>
      </radialGradient></defs>
      <g transform="translate(60 78) scale(${size}) translate(-60 -78)" stroke="${edge}" stroke-linejoin="round" stroke-linecap="round" stroke-width="3.4">${i?kitten():egg}</g>
    </svg>`;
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
            <span id="xbPetIcon"></span><b>我的寵物</b>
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
        <header><h2 id="xbPetTitle">我的寵物</h2>
          <button type="button" id="xbPetClose" aria-label="關閉寵物圖鑑"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>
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
          <h3 class="xbPetHeading">成長圖鑑 <small>點圖換造型・未解鎖可預覽</small></h3>
          <div id="xbPetSteps" role="group" aria-label="更換或預覽寵物造型"></div>
          <p>選已解鎖的最高階，寵物就會自動成長。單人冒險每顆星只算一次。孵化後，牠會指向 3 公尺內漏掉的星星。玩躲貓貓時，鬼看不到牠。</p>
        </div>
        <button type="button" id="xbPetEquip"></button>
      </dialog>
      <dialog id="xbPrefs" aria-labelledby="xbPrefsTitle">
        <h2 id="xbPrefsTitle">遊戲設定</h2>
        <label>遊戲聲音<input type="checkbox" data-setting="btnSound"></label>
        <label>語音解說<input type="checkbox" data-setting="runVoice"></label>
        <label>背景音樂<input type="range" min="0" max="100" step="5" data-setting="musicVolume"><output></output></label>
        <label>畫質<select data-setting="detail"></select></label>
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

    const petButton = $("xbPet"), book = $("xbPetBook"), steps = $("xbPetSteps"), equip = $("xbPetEquip");
    let preview = null;
    function refreshPet() {
      if (home.hidden) return;
      const data = window.StarPet?.read();
      petButton.hidden = !data;
      if (!data) return;
      const {stars, stage, appearance, names, thresholds, equipped} = data;
      if (petButton.dataset.stage !== String(appearance)) {
        petButton.dataset.stage = appearance;
        $("xbPetIcon").innerHTML = petPortrait(appearance,"xbPetBadge");
      }
      petButton.setAttribute("aria-label","我的寵物，"+names[appearance]+"，累積 "+stars+" 星");
      if (!book.open) return;
      if (!steps.children.length) names.forEach((name,i) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.petStage = i;
        item.innerHTML = petPortrait(i,"xbPetStep"+i)+"<b></b><small></small>";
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
      $("xbPetArt").innerHTML = petPortrait(show,"xbPetLarge");
      $("xbPetName").textContent = names[show];
      $("xbPetState").textContent = preview!==null ? "預覽" : appearance===stage ? "自動成長" : "固定造型";
      $("xbPetStars").textContent = "★ "+stars.toLocaleString("en-US")+(remain>0?" / "+target.toLocaleString("en-US"):" 星");
      $("xbPetFill").style.width = (remain>0 ? stars/target*100 : 100)+"%";
      $("xbPetNext").textContent = remain>0 ? "再集 "+remain+" 星"+(preview!==null ? "解鎖" : stage ? "解鎖"+names[stage+1] : "就能孵化") : "已解鎖全部造型！";
      [...steps.children].forEach((el,i) => {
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
