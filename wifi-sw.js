"use strict";

// 首頁自動準備。不同部署目錄和版本各自保存完整遊戲。
const BUILD = "1219-340";
const scope = self.registration.scope;
const prefix = "duomaomao-wifi:" + scope + ":";
const cacheName = prefix + BUILD;
const files = ["index.html", "arena.js", "game-assets.js", "wifi.js", "wifi-game.js", "wifi-link.js", "wifi-qr.js",
  "vendor/qr.min.js", "wifi-offline.js", "wifi.css"];
const urls = files.map(file => new URL(file + "?v=" + BUILD, scope).href);
const paths = new Map(urls.map(url => [new URL(url).pathname, url]));
// 兩種入口共用一份內含地圖與材質的 HTML，不重複下載。
paths.set(new URL(scope).pathname, urls[0]);

async function complete() {
  if (!await caches.has(cacheName)) return false;
  const keys = await (await caches.open(cacheName)).keys();
  const available = new Set(keys.map(key => key.url));
  return urls.every(url => available.has(url));
}

async function download() {
  if (await complete()) return true;
  const cache = await caches.open(cacheName);
  try {
    // addAll 一次寫入整組檔案。任何一項失敗都不會取代仍在使用的前一版。
    await cache.addAll(urls.map(url => new Request(url, {
      mode: "same-origin", credentials: "omit", redirect: "error", cache: "no-store"
    })));
    // 熱點登入頁或部署中的混合版本也可能回傳 200，必須在啟用前攔下。
    for (const url of urls) {
      const response = await cache.match(url);
      const type = response?.headers.get("content-type") || "";
      const expected = url === urls[0] ? /^text\/html\b/i :
        url.includes(".css?") ? /^text\/css\b/i : /^(text|application)\/(x-)?(java|ecma)script\b/i;
      if (response?.status !== 200 || !expected.test(type)) throw Error("Invalid game file");
      if (url === urls[0] && !(await response.text()).includes('name="build-version" content="' + BUILD + '"')) {
        throw Error("Game version changed");
      }
    }
    return true;
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

let preparing;
function prepare() {
  if (!preparing) preparing = download().finally(() => { preparing = null; });
  return preparing;
}

self.addEventListener("install", event => {
  event.waitUntil(prepare().then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName);
    await Promise.all(old.map(key => caches.delete(key)));
  })());
});

// 瀏覽器可能先清除快取而保留註冊。查詢不下載，再按一次可補回整組。
self.addEventListener("message", event => {
  const port = event.ports[0], action = event.data?.action;
  if (!port || !event.source?.url || (action !== "wifi:ready" && action !== "wifi:prepare")) return;
  const source = new URL(event.source.url);
  if (source.origin !== self.location.origin || paths.get(source.pathname) !== urls[0]) return;
  if (event.data.build !== BUILD) { port.postMessage(false); return; }
  const result = action === "wifi:prepare" ? prepare() : preparing || complete();
  event.waitUntil(result.then(ok => port.postMessage(ok), () => port.postMessage(false)));
});

async function serve(request, key, cacheFirst) {
  const cached = () => caches.match(key, { cacheName });
  if (cacheFirst) {
    const local = await cached();
    if (local) return local;
  }
  // 連著無外網的 Wi-Fi 時請求可能一直卡住，等候數秒後再用完整的離線版。
  const network = fetch(request, { cache: "no-store" }).catch(() => null);
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 4500); });
  const response = await Promise.race([network, timeout]);
  clearTimeout(timer);
  if (response && response.status < 500) return response;
  return await cached() || await network || Response.error();
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.searchParams.has("__vcheck")) return;
  const key = paths.get(url.pathname);
  if (!key) return;
  const version = url.searchParams.get("v");
  // 新版頁面可立即讀取自己的檔案，不能把舊程式當作新版回傳。
  if (key !== urls[0] && version !== null && version !== BUILD) return;
  // 同版邀請直接讀取已儲存的遊戲，慢網只需交換配對資料。一般首頁仍優先檢查線上版。
  const invite = url.searchParams.get("wifi") === "1" && url.searchParams.get("join") === "1";
  event.respondWith(serve(request, key, version === BUILD && (key !== urls[0] || invite)));
});
