// node tests/wifi-cache.cjs • Edge 真實 Service Worker，本機模擬 GitHub Pages 路徑。
// 只替換 WebGL 繪製、停用公開大廳和外部字型。快取、下載和離線啟動都使用遊戲原始程式。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {once} = require("node:events");
const {chromium} = require("playwright-core");

async function main() {
  const prefix = "/duomaomao/";
  const assets = ["arena.js", "game-assets.js", "wifi.js", "wifi-game.js", "wifi-link.js", "wifi-offline.js", "wifi.css",
    "vendor/qr.min.js", "wifi-qr.js", "scene-audio.js", "scene-bank.js", "water-bank.js", "home-run-art.js", "home-run.js",
    "home-run-link.js", "home-run-friends.js", "home-run-coop.js", "home-run-wifi.js", "server/home-run.js"];
  const files = new Map();
  const nav=fs.readFileSync(path.join(__dirname,"../assets/navigation.json"));
  for (const name of ["index.html", "wifi-sw.js", ...assets]) {
    let body = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    if (name === "index.html") body = body
      .replaceAll("new THREE.WebGLRenderer(", "new window.NoGpu(")
      .replace(/<link [^>]*fonts\.googleapis\.com[^>]*>/g, "");
    files.set(prefix + name, body);
  }
  let source = "snapshot", inviteRequests = 0;
  let downloading,resuming,fieldRequests=0,otherMaps=0;
  const offsets=[];
  const secondField = new Promise(resolve=>resuming=resolve);
  const firstField = new Promise(resolve => downloading=resolve);
  const server = http.createServer((req, res) => {
    let {pathname, searchParams} = new URL(req.url, "http://127.0.0.1");
    if (searchParams.has("join")) inviteRequests++;
    if (pathname === prefix+"seed") return res.writeHead(200, {"Content-Type":"text/html"}).end("<!doctype html>");
    if (pathname === prefix+"assets/navigation.json")
      return res.writeHead(200,{"Content-Type":"application/json"}).end(nav);
    if (pathname === prefix+"assets/harbor.bin"){
      downloading();
      if(++fieldRequests===2)resuming();
      const data=fs.readFileSync(path.join(__dirname,"../assets/harbor.bin"));
      const start=Number(/^bytes=(\d+)-$/.exec(req.headers.range||"")?.[1]||0);
      offsets.push(start);
      if(start){
        res.statusCode=206;
        res.setHeader("Content-Range","bytes "+start+"-"+(data.length-1)+"/"+data.length);
      }
      res.setHeader("Content-Length",data.length-start);
      if(fieldRequests<=3){
        // Leave a partial map in flight for manual pause, tab switch, then offline.
        res.write(data.subarray(start,fieldRequests*1024*1024));
        return;
      }
      otherMaps++;
      return res.end(data.subarray(start));
    }
    if(/^assets\/[a-z0-9]+\.(bin|pack)$/.test(pathname.slice(prefix.length))){
      otherMaps++;
      return res.writeHead(200,{"Content-Type":"application/octet-stream","Cache-Control":"no-store"})
        .end(fs.readFileSync(path.join(__dirname,"..",pathname.slice(prefix.length))));
    }
    if (pathname === prefix) pathname += "index.html";
    if (!files.has(pathname)) return res.writeHead(404).end();
    const type = pathname.endsWith(".html") ? "text/html" :
      pathname.endsWith(".css") ? "text/css" : "text/javascript";
    res.writeHead(200, {"Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store",
      "X-Wifi-Source": source, "Content-Security-Policy": "connect-src 'self'; worker-src 'self'"});
    res.end(files.get(pathname));
  });
  function stopServer() {
    if (!server.listening) return;
    server.close();
    server.closeAllConnections();
  }
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const root = "http://127.0.0.1:" + server.address().port + prefix;
  let browser;
  try {
    browser = await chromium.launch({channel: process.env.CHANNEL || "msedge", args: [
      "--disable-background-networking", "--mute-audio", "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"
    ]});
    const context = await browser.newContext({serviceWorkers:"allow",viewport:{width:320,height:530},isMobile:true,hasTouch:true});
    const errors = [];
    context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
    await context.addInitScript(() => {
      window.WebSocket = class { constructor(){ this.readyState = 3; } send(){} close(){} };
      window.NoGpu = class {
        constructor(){ this.domElement = document.createElement("canvas"); this.shadowMap = {}; }
        setPixelRatio(){} setSize(){} render(){}
      };
      const raf = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = f => f.name === "animate" ? 0 : raf(f);
    });

    // 不點任何按鈕，也不呼叫 prepare()，以免測試代替首頁完成自動下載。
    const page = await context.newPage();
    assert.equal(context.serviceWorkers().length, 0);
    // Emulate an earlier release. Migrate the same CSS but never the stale script.
    await page.goto(root+"seed");
    await page.evaluate(async css => {
      const dir = new URL("./", location.href).href;
      const cache = await caches.open("duomaomao-wifi:"+dir+":before");
      await cache.put(dir+"wifi.css?v=before",new Response(css,{headers:{"content-type":"text/css","x-wifi-source":"carried"}}));
      await cache.put(dir+"arena.js?v=before",new Response("throw Error('old build')",{headers:{"content-type":"text/javascript","x-wifi-source":"stale"}}));
    },files.get(prefix+"wifi.css"));
    const first = await page.goto(root, {timeout:90000});
    assert.equal(first.fromServiceWorker(), false);
    assert.deepEqual(errors, []);
    const build = await page.locator('meta[name="build-version"]').getAttribute("content");
    assert(build);
    const query = "?v=" + encodeURIComponent(build);
    await page.waitForFunction(async () => await window.WifiOffline?.ready(), null,
      {timeout:50000, polling:300});
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), root);
    const cachedHeaders=await page.evaluate(async query=>Promise.all(["wifi.css","arena.js"].map(async file=>
      (await caches.match(new URL(file+query, location.href))).headers.get("x-wifi-source")
    )), query);
    assert.deepEqual(cachedHeaders,["carried","snapshot"]);
    assert.equal(fieldRequests,0,"home must not start bulk downloads");
    await page.tap('nav [data-page="3"]');
    const button=page.locator("#wifiStoreMaps");
    await Promise.race([firstField,new Promise((_,fail)=>setTimeout(()=>fail(Error("No field request")),10000).unref())]);
    const progress=percent=>page.waitForFunction(n=>document.getElementById("wifiStoreMaps").textContent.includes(n+"%"),percent,{timeout:18000});
    await progress(3);
    const box=await button.boundingBox();
    assert(box.x>=0&&box.x+box.width<=320&&await button.evaluate(el=>el.offsetHeight>=44));
    assert.match(await button.textContent(),/暫停下載/);
    await button.tap();
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").textContent.includes("繼續"));
    assert.match(await button.textContent(),/3%/);
    await page.tap('#nearbyRefresh');
    assert.equal(fieldRequests,1,"manual pause should survive radar refresh");
    await button.tap();
    await Promise.race([secondField,new Promise((_,fail)=>setTimeout(()=>fail(Error("No resumed request")),10000).unref())]);
    await progress(6);
    await page.tap('nav [data-page="0"]');
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").textContent.includes("繼續"));
    assert.match(await button.textContent(),/6%/);
    await page.tap('nav [data-page="3"]');
    await progress(8);
    await page.context().setOffline(true);
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").textContent.includes("連網後繼續"));
    assert.match(await button.textContent(),/8%/);
    await page.context().setOffline(false);
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").disabled,null,{timeout:60000});
    assert.equal(fieldRequests,4);
    assert.equal(offsets[0],0);
    assert(offsets.slice(1).every((start,i)=>start>offsets[i]),JSON.stringify(offsets));
    console.log("PASS Wi-Fi pause, tab and network resume at",offsets);
    assert.equal(otherMaps,19);
    assert.match(await button.textContent(),/地圖已預存/);

    // Same home uses the cached shell, explicit version URLs still reach the server.
    source = "live";
    const same = await page.goto(root, {timeout:90000});
    assert.equal(same.headers()["x-wifi-source"], "snapshot");
    assert.equal(same.fromServiceWorker(), true);
    await page.tap('nav [data-page="3"]');
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").disabled,null,{timeout:60000});
    assert.equal(otherMaps,19,"reopening Wi-Fi must reuse saved maps");
    const online = await page.goto(root + query, {timeout:90000});
    assert.equal(online.headers()["x-wifi-source"], "live");
    assert.equal(online.fromServiceWorker(), true);
    // 檢查兩個入口，連同背景請求都不應重抓同版邀請的 HTML。
    const getSource = url => page.evaluate(async href => {
      const response = await fetch(href, {cache:"no-store"});
      await response.body.cancel();
      return response.headers.get("x-wifi-source");
    }, url);
    const invite = query + "&wifi=1&join=1";
    assert.equal(await getSource(root + invite), "snapshot");
    assert.equal(await getSource(root + "index.html" + invite), "snapshot");
    assert.equal(inviteRequests, 0);
    assert.equal(await getSource(root + "?wifi=1&join=1&v=other"), "live");
    assert.equal(inviteRequests, 1);
    assert.equal(await getSource(root + query + "&wifi=1"), "live");
    await context.setOffline(true);
    stopServer(); // 部分瀏覽器的背景 worker 不受分頁的模擬斷網影響。
    async function checkOffline(tab, response) {
      assert.equal(response.status(), 200);
      assert.equal(response.fromServiceWorker(), true);
      assert.equal(response.headers()["x-wifi-source"], "snapshot");
      assert.equal(await tab.evaluate(() => navigator.onLine), false);
      await tab.waitForSelector("#bootCover", {state:"detached"});
      assert.deepEqual(errors, []);
      assert.equal(await tab.evaluate(async () => !!(
        document.querySelector("#game canvas") && document.querySelector('link[href^="wifi.css"]')?.sheet &&
        window.GameAssets?.ready && typeof window.GameAssets.prepare === "function" &&
        window.Arena && window.WifiGame?.host && window.Wifi?.select && await window.WifiOffline?.ready()
      )), true, "離線時遊戲或 Wi-Fi 功能沒有載入");
    }
    await checkOffline(page, await page.reload({timeout:90000}));
    await page.close();
    const fresh = await context.newPage();
    await checkOffline(fresh, await fresh.goto(root + "index.html", {timeout:90000}));

    // 確認含版號及不含版號的請求皆拿到原檔，並實際執行平時延後載入的 QR 工具。
    for (const file of assets) {
      for (const suffix of ["", query]) {
        const text = await fresh.evaluate(async url => {
          const response = await fetch(url, {cache:"no-store"});
          if (!response.ok) throw Error(url + " " + response.status);
          return response.text();
        }, file + suffix);
        assert.equal(text, files.get(prefix + file), file + suffix);
      }
    }
    for (const name of ["vendor/qr.min.js", "wifi-qr.js"]) {
      await fresh.addScriptTag({url:root + name + query});
    }
    assert.equal(await fresh.evaluate(() => [
      window.WifiQR?.draw, window.WifiQR?.scan, window.WifiQRCodec?.create, window.WifiQRCodec?.read
    ].every(fn => typeof fn === "function")), true);
    assert.deepEqual(errors, []);
    console.log("Wi-Fi 離線快取通過", build, "增量升級、首頁和同版邀請免重載、指定版本優先連網、離線重整、重新開啟與 QR 工具");
  } finally {
    stopServer();
    await browser?.close();
  }
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
