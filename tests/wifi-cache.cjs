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
    "vendor/qr.min.js", "wifi-qr.js", "scene-audio.js", "detail-audio.js", "scene-bank.js", "water-bank.js", "home-run-art.js", "home-run.js",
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
  let fieldRequests=0,otherMaps=0;
  const offsets=[];
  const server = http.createServer((req, res) => {
    let {pathname, searchParams} = new URL(req.url, "http://127.0.0.1");
    if (searchParams.has("join")) inviteRequests++;
    if (pathname === prefix+"seed") return res.writeHead(200, {"Content-Type":"text/html"}).end("<!doctype html>");
    if (pathname === prefix+"assets/navigation.json")
      return res.writeHead(200,{"Content-Type":"application/json"}).end(nav);
    if (pathname === prefix+"assets/harbor.bin"){
      fieldRequests++;
      const data=fs.readFileSync(path.join(__dirname,"../assets/harbor.bin"));
      const start=Number(/^bytes=(\d+)-$/.exec(req.headers.range||"")?.[1]||0);
      offsets.push(start);
      if(start){
        res.statusCode=206;
        res.setHeader("Content-Range","bytes "+start+"-"+(data.length-1)+"/"+data.length);
      }
      res.setHeader("Content-Length",data.length-start);
      if(fieldRequests<=2){
        // Leave a partial map in flight for refresh, then loss of connectivity.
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
    const context = await browser.newContext({serviceWorkers:"allow",viewport:{width:320,height:510},isMobile:true,hasTouch:true});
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
    const complete=tab=>tab.waitForFunction(()=>window.assetBoot?.ready&&!document.getElementById("bootCover"),
      null,{timeout:90000,polling:200}).catch(async error=>{
        console.error("startup",offsets,otherMaps,errors.slice(0,2),await tab.locator("#bootCover").allTextContents());
        throw error;
      });
    // waitForFunction treats returned Promise objects as a truthy predicate in
    // some Playwright builds. Poll the resolved value of each Cache API read.
    async function eventually(probe,timeout,message){
      const until=Date.now()+timeout;
      while(!await probe()){
        if(Date.now()>until)throw Error(message+" "+offsets);
        await new Promise(r=>setTimeout(r,150));
      }
    }
    const savedPrefix=async bytes=>{
      await eventually(()=>page.evaluate(async bytes=>{
        const base=new URL("./assets/",location.href).href;
        const cache=await caches.open("duomaomao-assets:"+base);
        let size=0;
        for (const key of await cache.keys()){
          if(key.url.includes("harbor.bin")&&key.url.includes("&part="))size+=(await (await cache.match(key)).blob()).size;
        }
        return size>=bytes;
      },bytes),35000,"Missing saved prefix "+bytes);
      assert(await page.isVisible("#bootCover"));
      assert.match(await page.innerText("#bootPercent"),/^[0-9]{1,2}%$/);
    };
    await savedPrefix(512*1024);
    assert.equal(fieldRequests,1);
    await page.reload({timeout:90000});
    await savedPrefix(1536*1024);
    assert.equal(fieldRequests,2);
    await context.setOffline(true);
    await page.waitForSelector("#bootRetry",{state:"visible",timeout:25000});
    assert(!await page.evaluate(()=>!!window.assetBoot.ready));
    await context.setOffline(false);
    await complete(page);
    assert.equal(fieldRequests,3);
    assert.equal(offsets[0],0);
    assert(offsets.slice(1).every((start,i)=>start>offsets[i]),JSON.stringify(offsets));
    assert.equal(otherMaps,40);
    assert.equal(await page.evaluate(()=>GameAssets.finishes.ids.length),19);
    console.log("PASS automatic startup, reload and network resume at",offsets);
    await eventually(()=>page.evaluate(()=>window.WifiOffline?.ready()),50000,"Offline game unavailable");
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), root);
    const cachedHeaders=await page.evaluate(async query=>Promise.all(["wifi.css","arena.js"].map(async file=>
      (await caches.match(new URL(file+query, location.href))).headers.get("x-wifi-source")
    )), query);
    assert.deepEqual(cachedHeaders,["carried","snapshot"]);
    await page.tap('nav [data-page="3"]');
    const button=page.locator("#wifiStoreMaps");
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").disabled,null,{timeout:20000});
    assert.match(await button.textContent(),/地圖已預存/);

    // Same home uses the cached shell, explicit version URLs still reach the server.
    source = "live";
    const same = await page.goto(root, {timeout:90000});
    assert.equal(same.headers()["x-wifi-source"], "snapshot");
    assert.equal(same.fromServiceWorker(), true);
    await complete(page);
    await page.tap('nav [data-page="3"]');
    await page.waitForFunction(()=>document.getElementById("wifiStoreMaps").disabled,null,{timeout:60000});
    assert.equal(otherMaps,40,"reopening Wi-Fi must reuse maps, probes, audio and surfaces");
    const online = await page.goto(root + query, {timeout:90000});
    assert.equal(online.headers()["x-wifi-source"], "live");
    assert.equal(online.fromServiceWorker(), true);
    await complete(page);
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
      await complete(tab);
      assert.deepEqual(errors, []);
      assert.equal(await tab.evaluate(async () => !!(
        document.querySelector("#game canvas") && document.querySelector('link[data-loaded="wifi.css"]')?.sheet &&
        window.GameAssets?.navigation && typeof window.GameAssets.prepare === "function" &&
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
