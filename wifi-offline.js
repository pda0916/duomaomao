(() => {
  "use strict";
  // Keep the installed app's worker URL and cache protocol across upgrades.
  const build = document.querySelector('meta[name="build-version"]').content;
  const scope = new URL("./", location.href).href;
  const script = new URL("wifi-sw.js?v=" + encodeURIComponent(build), scope);
  const unavailable = "請用支援離線儲存的瀏覽器，從 HTTPS 遊戲網址開啟。";
  const failed = "無法完整儲存遊戲，請確認網路連線和裝置空間後重試。";
  let pending;

  function ours(worker) {
    if (!worker) return false;
    const url = new URL(worker.scriptURL);
    return url.origin === script.origin && url.pathname === script.pathname;
  }

  function ask(worker, action) {
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = ok => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), action === "wifi:ready" ? 4000 : 60000);
      channel.port1.onmessage = event => finish(event.data === true);
      try { worker.postMessage({ action, build }, [channel.port2]); }
      catch { finish(false); }
    });
  }

  async function ready() {
    try {
      if (!window.isSecureContext || !navigator.serviceWorker) return false;
      const reg = await navigator.serviceWorker.getRegistration(scope);
      return reg?.scope === scope && ours(reg.active) && reg.active.state === "activated" &&
        await ask(reg.active, "wifi:ready");
    } catch { return false; }
  }

  function activate(worker) {
    return new Promise((resolve, reject) => {
      const finish = ok => {
        clearTimeout(timer);
        worker.removeEventListener("statechange", changed);
        if (ok) resolve();
        else reject(Error(failed));
      };
      const changed = () => {
        if (worker.state === "activated") finish(true);
        else if (worker.state === "redundant") finish(false);
      };
      const timer = setTimeout(() => finish(false), 60000);
      worker.addEventListener("statechange", changed);
      changed();
    });
  }

  async function install() {
    if (!window.isSecureContext || !navigator.serviceWorker) throw Error(unavailable);
    if (await ready()) return true;
    try {
      const reg = await navigator.serviceWorker.register(script.href, { scope, updateViaCache: "none" });
      const worker = reg.installing || reg.waiting || reg.active;
      if (!ours(worker)) throw Error(failed);
      await activate(worker);
      if (await ask(worker, "wifi:prepare")) return true;
    } catch { /* 統一顯示可採取的處理方式。 */ }
    throw Error(failed);
  }

  // 首頁啟動、回到前景及恢復連線時共用同一個安裝工作。
  async function prepare() {
    if (!pending) pending = install().finally(() => { pending = null; });
    return pending;
  }
  window.WifiOffline = { prepare, ready };
  if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
  window.assetBoot.whenReady(() => {
    // Let the lobby save its optional audio modules before scanning the shell.
    // Complete the offline shell without blocking the lobby or starting a second map download.
    let saved = false;
    async function saveShell() {
      if (saved || pending || document.hidden || navigator.onLine === false || window.mpLobbyPaused) return;
      try { saved = await prepare(); }
      catch { /* Storage can be unavailable in an embedded browser. Retry on return. */ }
    }
    window.addEventListener("online", saveShell);
    window.addEventListener("pageshow", saveShell);
    document.addEventListener("visibilitychange", saveShell);
    Promise.resolve(window.GameAssets?.banksReady).finally(saveShell);
  });
})();
