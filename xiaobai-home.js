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
