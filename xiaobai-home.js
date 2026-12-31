// Opt-in via ?xiaobai=1. The regular lobby owns the player, rooms, preferences
// and save files. Use its entry points even for the one-tap adventure launch.
(() => {
  "use strict";
  const source = new URL(document.currentScript.src);
  const css = document.createElement("link"), art = new Image();
  css.rel = "stylesheet";
  css.href = source.href.replace("xiaobai-home.js", "xiaobai-home.css");
  art.src = new URL("assets/xiaobai-menu.webp", source).href;
  let touched = false;
  const interaction = e => { if (e.target.closest("#menuWrap")) touched = true };
  document.addEventListener("pointerdown", interaction, true);
  document.addEventListener("keydown", interaction, true);
  const styleReady = new Promise((ok, fail) => {
    css.onload = ok;
    css.onerror = fail;
    document.head.append(css);
  });
  const ready = new Promise(resolve => {
    const afterParse = () => window.assetBoot.whenReady(resolve);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", afterParse, {once:true});
    else afterParse();
  });
  const $ = id => document.getElementById(id);
  function available() {
    return G.phase === "menu" && !$("menuWrap").classList.contains("hidden") &&
      !mp.roomCode && !mp.autoJoin && !pcSession && !window.RunCrew?.connected &&
      !window.HomeRun?.active && !pendingRunInvite;
  }
  Promise.all([styleReady, art.decode(), ready]).then(() => {
    if (!touched && !assetBoot.invite && available()) mount();
  }).catch(() => {
    // Leave the original functional menu available if the optional files are offline.
    css.remove();
    if (window.assetBoot.ready) showToast("試玩首頁未載入，已開啟原本大廳", 2500);
  }).finally(() => {
    document.removeEventListener("pointerdown", interaction, true);
    document.removeEventListener("keydown", interaction, true);
  });

  function mount() {
    const menu = $("menuWrap"), card = menu.querySelector(".card");
    const header = card.querySelector(".homeHero"), grid = card.querySelector(".homeGrid");
    const home = document.createElement("section");
    home.id = "xiaobaiHome";
    home.setAttribute("aria-label", "小白大冒險");
    home.innerHTML = `
      <div class="xbFrame">
        <div class="xbSky">
          <header>
            <button id="xbProfile" type="button"><span class="xbFace"><img id="xbPhoto" alt="" hidden></span><b id="xbNickname"></b></button>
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
            <span></span><svg viewBox="0 0 14 22" aria-hidden="true"><path d="m3 3 8 8-8 8" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <div class="xbRow">
            <button id="xbLevels" type="button" aria-label="選擇關卡" aria-haspopup="dialog"></button>
            <button id="xbCoop" type="button" aria-label="好友合作"></button>
          </div>
          <h2 aria-label="更多玩法"></h2>
          <div class="xbRow xbExtras">
            <button id="xbHide" type="button" aria-label="躲貓貓"></button>
            <button id="xbBattle" type="button" aria-label="水槍大戰"></button>
          </div>
        </div>
      </div>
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

    const panel = $("xbPrefs"), sound = $("xbSound"), stage = $("xbStage");
    const playLabel = $("xbPlay").querySelector("b"), levelLabel = stage.querySelector("span");
    const pref = id => panel.querySelector('[data-setting="'+id+'"]');
    pref("detail").innerHTML = $("detail").innerHTML;

    function updateSound() {
      sound.setAttribute("aria-pressed", String(soundOn));
      pref("btnSound").checked = soundOn;
    }
    function refresh() {
      if (home.hidden) return;
      const name = mpName(), photo = $("xbPhoto");
      $("xbNickname").textContent = name;
      $("xbProfile").setAttribute("aria-label", "編輯個人資料，"+name);
      photo.hidden = !myAvatar;
      if (myAvatar) photo.src = myAvatar;
      else photo.removeAttribute("src");
      const progress = runSoloData.progress();
      const restart = progress.loop && !progress.junction;
      const n = restart ? 1 : progress.n;
      playLabel.textContent = restart ? "再度出發" : progress.cleared || progress.entry || runSoloData.trail(n) ? "繼續冒險" : "開始冒險";
      levelLabel.textContent = "1-"+n+"　"+runSoloData.courses[n][1];
      stage.setAttribute("aria-label", levelLabel.textContent+"，選擇角色與查看進度");
      updateSound();
    }
    function labelLobby() {
      header.querySelector("h1").textContent = homeAdventure() ? "小白大冒險" : homeBattle() ? "水槍大戰" : "躲貓貓";
    }
    function showHome() {
      if (!available()) {
        showRoomNotice("回到首頁", mp.roomCode || window.RunCrew?.room?.code);
        return;
      }
      // Also invalidate any outstanding async map or co-op request.
      runStudio.interrupt();
      runTab(1);
      MenuNarration.stop();
      menu.classList.add("xbFront");
      home.hidden = false;
      refresh();
    }
    function enter(game, page) {
      if (home.hidden || !available()) return false;
      home.hidden = true;
      menu.classList.remove("xbFront");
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
    $("xbPlay").onclick = () => {
      if (enter("adventure",1)) $("runSolo").click();
    };
    $("xbStage").onclick = () => enter("adventure",1);
    $("xbLevels").onclick = () => {
      if (enter("adventure",1)) $("runContinue").click();
    };
    $("xbCoop").onclick = () => enter("adventure",0);
    $("xbBattle").onclick = () => enter("battle",1);
    $("xbHide").onclick = () => enter("hide",1);
    $("xbProfile").onclick = () => {
      if (!enter("adventure",0)) return;
      // A keyboard Done while editing the profile must not trigger the
      // multiplayer lobby's Enter-to-create shortcut.
      const input = $("mpName");
      function finish(e) {
        if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        input.blur();
        showHome();
      }
      input.focus({preventScroll:true});
      if (document.activeElement === input) {
        input.addEventListener("keydown", finish, true);
        input.addEventListener("blur", () => input.removeEventListener("keydown", finish, true), {once:true});
      }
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
    menu.classList.add("xbTrial");
    showHome();
  }
})();
