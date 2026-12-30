// Optional ?comic=1 trial. Keep game launches, rooms and profile edits in
// the existing lobby so there is only one set of gameplay state and handlers.
(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const menu = get("menuWrap"), card = menu.querySelector(".card");
  const grid = card.querySelector(".homeGrid");
  const names = { hide: "躲貓貓", battle: "水槍對戰", adventure: "小白大冒險" };
  const template = new URL(document.currentScript.src);
  template.pathname = template.pathname.replace(/\.js$/, ".html");
  function available() {
    return G.phase === "menu" && !menu.classList.contains("hidden") &&
      !mp.roomCode && !mp.autoJoin && !pcSession && !window.RunCrew?.connected && !window.HomeRun?.active;
  }

  // Don't interrupt someone who already started using the regular lobby
  // while the trial artwork was loading over a slow connection.
  let started = false;
  function touched() { started = true; }
  card.addEventListener("pointerdown", touched, { once: true });
  card.addEventListener("keydown", touched, { once: true });
  fetch(template).then(async response => {
    if (!response.ok) throw Error("Missing comic home");
    const root = document.createElement("div");
    root.id = "comicHome";
    root.hidden = true;
    root.innerHTML = await response.text();
    if (!root.querySelector("#comicChoices") || !root.querySelector("#comicBar")) throw Error("Incomplete comic home");
    assetBoot.whenReady(() => {
      if (started || assetBoot.invite || !available()) return;
      mount(root);
    });
  }).catch(() => {
    showToast("漫畫首頁尚未載入，先使用原版首頁。", 2800);
  });

  function mount(root) {
    const frame = root.querySelector(".gh-frame");
    const choices = root.querySelector("#comicChoices");
    const sound = root.querySelector('[data-comic-action="sound"]');
    const bar = root.querySelector("#comicBar");
    const pages = choices.querySelectorAll("[data-comic-page]");
    const prefs = choices.querySelectorAll("[data-pref]");
    let selected = menu.dataset.homeGame, lastButton;
    menu.append(root);
    card.prepend(bar);
    const health = new MutationObserver(updateHealth);

    function updateHealth() {
      get("comicHealth").textContent = navigator.onLine ? get("pcHealth").textContent : "目前離線";
    }
    function refresh() {
      selected = menu.dataset.homeGame;
      get("comicName").textContent = mpName();
      get("comicMode").textContent = names[selected];
      const photo = get("comicPhoto");
      photo.hidden = !myAvatar;
      photo.previousElementSibling.style.display = myAvatar ? "none" : "";
      if (myAvatar) photo.src = myAvatar;
      else photo.removeAttribute("src");
      sound.setAttribute("aria-pressed", String(soundOn));
    }
    function closeSheet(focus = true) {
      health.disconnect();
      choices.hidden = true;
      frame.inert = false;
      if (focus) {
        selected = menu.dataset.homeGame;
        lastButton?.focus({ preventScroll: true });
      }
    }
    function sheet(button, kind) {
      lastButton = button;
      const settings = kind === "settings", wifi = kind === "wifi";
      get("comicChoiceTitle").textContent = settings ? "遊戲設定" : wifi ? "連線狀態" : names[selected];
      get("comicSettings").hidden = !settings;
      get("comicConnection").hidden = !wifi;
      for (const b of pages) b.hidden = settings || wifi;
      if (settings) {
        for (const p of prefs) p.checked = p.dataset.pref === "btnSound" ? soundOn : get(p.dataset.pref).checked;
      }
      if (wifi) {
        updateHealth();
        health.observe(get("pcHealth"), { childList: true });
        const offline = get("comicOffline");
        offline.textContent = "正在確認離線遊戲…";
        Promise.resolve(window.WifiOffline?.ready()).then(ok => {
          offline.textContent = ok ? "單人遊戲已可離線開啟" : "尚未確認離線儲存完成";
        });
      }
      frame.inert = true;
      choices.hidden = false;
      choices.querySelector(".gh-sheet").scrollTop = 0;
      choices.querySelector(".gh-close").focus({ preventScroll: true });
    }
    function home() {
      if (!available()) {
        showRoomNotice("回到首頁", mp.roomCode || window.RunCrew?.room?.code);
        return;
      }
      closeSheet(false);
      refresh();
      root.hidden = false;
      menu.classList.add("comicCover");
      frame.scrollTop = 0;
    }
    function enter(page, target) {
      if (!available()) return;
      closeSheet(false);
      root.hidden = true;
      menu.classList.remove("comicCover");
      const shelf = get("gameShelf").querySelector('[data-game="' + selected + '"]');
      // Adventure opens the current tab when selected. Set the desired tab
      // first to avoid loading team scripts on a solo start.
      if (selected !== menu.dataset.homeGame) {
        if (selected === "adventure" && Number(grid.dataset.view) !== page) runTab(page);
        shelf.click();
      }
      if (Number(grid.dataset.view) !== page || selected !== "adventure") runTab(page);
      get("comicMode").textContent = names[menu.dataset.homeGame];
      card.scrollTop = 0;
      if (target === "mpName") get(target).focus({ preventScroll: true });
      if (target) requestAnimationFrame(() => get(target).scrollIntoView({ block: "start" }));
      if (soundOn) MenuNarration.explain(grid.querySelector('[data-page="' + page + '"]'));
    }
    get("comicBack").addEventListener("click", home);
    root.addEventListener("keydown", event => {
      if (event.key === "Escape" && !choices.hidden) closeSheet();
    });
    root.addEventListener("change", event => {
      if (event.target.dataset.pref) get(event.target.dataset.pref).click();
    });
    root.addEventListener("click", event => {
      if (event.target === choices) return closeSheet();
      const b = event.target.closest("button");
      if (!b) return;
      const { comicGame, comicPage, comicAction } = b.dataset;
      if (comicGame) {
        selected = comicGame;
        return sheet(b, "mode");
      }
      if (comicPage !== undefined) return enter(Number(comicPage));
      switch (comicAction) {
        case "close": closeSheet(); break;
        case "sound": get("btnSound").click(); break;
        case "settings": case "wifi": sheet(b, comicAction); break;
        case "map": enter(2); break;
        case "rank": enter(3, selected === "adventure" ? "hubAdventure" : "rankPanel"); break;
        case "chat": enter(3, "mpChatWrap"); break;
        case "profile": enter(0, "mpName"); break;
        case "online": enter(0); break;
      }
    });
    window.addEventListener("runvoicechange", () => sound.setAttribute("aria-pressed", String(soundOn)));
    document.addEventListener("homegamechange", refresh);
    // Solo exits go back to the cards. A live room keeps its lobby and
    // original leave/ready buttons until the player leaves the room.
    new MutationObserver(records => {
      if (available() && records.some(r => r.oldValue?.split(/\s+/).includes("hidden"))) home();
    }).observe(menu, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    menu.classList.add("comicTrial");
    home();
  }
})();
