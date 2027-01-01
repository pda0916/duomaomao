// node tests/wifi-cache.cjs • Edge 真實 Service Worker，本機模擬 GitHub Pages 路徑。
// 只替換 WebGL 繪製、停用公開大廳和外部字型。快取、下載和離線啟動都使用遊戲原始程式。
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {once} = require("node:events");
const {chromium} = require("playwright-core");

async function main() {
  const prefix = "/duomaomao/";
  const worker = fs.readFileSync(path.join(__dirname, "../wifi-sw.js"), "utf8");
  const assets = JSON.parse(worker.match(/const files = (\[[\s\S]*?\]);/)[1]).filter(f => f !== "index.html");
  const retired = ["wifi.js","wifi-game.js","wifi-link.js","wifi.css","wifi-qr.js","vendor/qr.min.js","home-run-wifi.js","server/home-run.js","home-run-coop.js","home-run-link.js","home-run-friends.js"];
  for (const name of retired) assert(!assets.includes(name), "unexpected client download: " + name);
  for (const name of ["run-cast.js","run-events.js","run-missions.js"]) assert(assets.includes(name),"missing offline adventure script: "+name);
  const files = new Map();
  const nav=fs.readFileSync(path.join(__dirname,"../assets/navigation.json"));
  for (const name of ["index.html", "wifi-sw.js", ...assets]) {
    let body = fs.readFileSync(path.join(__dirname, "..", name), name.endsWith(".webp") ? null : "utf8");
    if (name === "index.html") body = body
      .replaceAll("new THREE.WebGLRenderer(", "new window.NoGpu(")
      .replace(/<link [^>]*fonts\.googleapis\.com[^>]*>/g, "");
    files.set(prefix + name, body);
  }
  let source = "snapshot", inviteRequests = 0;
  let fieldRequests=0;
  const expectedMaps=fs.readdirSync(path.join(__dirname,"../assets")).filter(name=>/\.(bin|pack)$/.test(name)).sort();
  const completedMaps=[];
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
      completedMaps.push("harbor.bin");
      return res.end(data.subarray(start));
    }
    const assetName=pathname.slice((prefix+"assets/").length);
    if(pathname.startsWith(prefix+"assets/")&&expectedMaps.includes(assetName)){
      completedMaps.push(assetName);
      return res.writeHead(200,{"Content-Type":"application/octet-stream","Cache-Control":"no-store"})
        .end(fs.readFileSync(path.join(__dirname,"..",pathname.slice(prefix.length))));
    }
    if (pathname === prefix) pathname += "index.html";
    if (!files.has(pathname)) return res.writeHead(404).end();
    const type = pathname.endsWith(".webp") ? "image/webp" : pathname.endsWith(".html") ? "text/html; charset=utf-8" :
      pathname.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8";
    res.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store",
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
      if(location.protocol==="http:"||location.protocol==="https:"){
        localStorage.setItem('hideSeekName','小白');
        localStorage.setItem('homeRun.hero.小白','0');
      }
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
      await cache.put(dir+"map-intro.css?v=before",new Response(css,{headers:{"content-type":"text/css","x-wifi-source":"carried"}}));
      await cache.put(dir+"wifi.js?v=before",new Response("throw Error('retired room module')"));
      await cache.put(dir+"arena.js?v=before",new Response("throw Error('old build')",{headers:{"content-type":"text/javascript","x-wifi-source":"stale"}}));
    },files.get(prefix+"map-intro.css"));
    const first = await page.goto(root, {timeout:90000});
    assert.equal(first.fromServiceWorker(), false);
    assert.deepEqual(errors, []);
    const build = await page.locator('meta[name="build-version"]').getAttribute("content");
    assert(build);
    const query = "?v=" + encodeURIComponent(build);
    const complete=tab=>tab.waitForFunction(()=>window.assetBoot?.ready&&!document.getElementById("bootCover"),
      null,{timeout:90000,polling:200}).catch(async error=>{
        console.error("startup",offsets,completedMaps.length,errors.slice(0,2),await tab.locator("#bootCover").allTextContents());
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
      await complete(page);
      await page.waitForSelector("#xiaobaiHome #xbPlay",{state:"visible"});
      assert(await page.evaluate(()=>GameAssets.essentialBytes>0&&GameAssets.essentialBytes<1000000&&!GameAssets.complete),
        "the lobby must be interactive before the interrupted map finishes");
    };
    await savedPrefix(512*1024);
    assert.equal(fieldRequests,1);
    await page.reload({timeout:90000});
    await savedPrefix(1536*1024);
    assert.equal(fieldRequests,2);
    await context.setOffline(true);
    await page.waitForFunction(()=>!navigator.onLine);
    assert(await page.evaluate(()=>window.assetBoot.ready&&!document.querySelector("#bootCover")));
    await context.setOffline(false);
    await complete(page);
    await page.waitForFunction(()=>window.GameAssets?.backgroundReady,null,{timeout:120000});
    assert.equal(fieldRequests,3);
    assert.equal(offsets[0],0);
    assert(offsets.slice(1).every((start,i)=>start>offsets[i]),JSON.stringify(offsets));
    assert.deepEqual(completedMaps.slice().sort(),expectedMaps,"each map, lighting, audio and surface file once");
    assert.equal(await page.evaluate(()=>GameAssets.finishes.ids.length),20);
    console.log("PASS automatic startup, reload and network resume at",offsets);
    await eventually(()=>page.evaluate(()=>window.WifiOffline?.ready()),50000,"Offline game unavailable");
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), root);
    const cachedHeaders=await page.evaluate(async query=>Promise.all(["map-intro.css","arena.js"].map(async file=>
      (await caches.match(new URL(file+query, location.href))).headers.get("x-wifi-source")
    )), query);
    assert.deepEqual(cachedHeaders,["carried","snapshot"]);
    assert(await page.evaluate(async () => !(await caches.match(new URL("wifi.js?v=before", location.href)))));
    assert(await page.evaluate(() => !document.querySelector("#wifiStoreMaps, #wifiPrepare")));

    // Same home uses the cached shell, explicit version URLs still reach the server.
    source = "live";
    const same = await page.goto(root, {timeout:90000});
    assert.equal(same.headers()["x-wifi-source"], "snapshot");
    assert.equal(same.fromServiceWorker(), true);
    await complete(page);
    assert.deepEqual(completedMaps.slice().sort(),expectedMaps,"reopening the lobby must reuse maps, probes, audio and surfaces");
    const online = await page.goto(root + query, {timeout:90000});
    assert.equal(online.headers()["x-wifi-source"], "live");
    assert.equal(online.fromServiceWorker(), true);
    await complete(page);
    // 退役的舊邀請連結也要讀取新版首頁。
    const getSource = url => page.evaluate(async href => {
      const response = await fetch(href, {cache:"no-store"});
      await response.body.cancel();
      return response.headers.get("x-wifi-source");
    }, url);
    const invite = query + "&wifi=1&join=1";
    assert.equal(await getSource(root + invite), "live");
    assert.equal(await getSource(root + "index.html" + invite), "live");
    assert.equal(inviteRequests, 2);
    assert.equal(await getSource(root + "?wifi=1&join=1&v=other"), "live");
    assert.equal(inviteRequests, 3);
    assert.equal(await getSource(root + query + "&wifi=1"), "live");
    await context.setOffline(true);
    stopServer(); // 部分瀏覽器的背景 worker 不受分頁的模擬斷網影響。
    async function checkOffline(tab, response) {
      assert.equal(response.status(), 200);
      assert.equal(response.fromServiceWorker(), true);
      assert.equal(response.headers()["x-wifi-source"], "snapshot");
      assert.equal(await tab.evaluate(() => navigator.onLine), false);
      await complete(tab);
      await tab.waitForFunction(()=>window.GameAssets?.backgroundReady,null,{timeout:90000});
      if (!new URL(tab.url()).searchParams.has("roam")) {
        await tab.waitForSelector("#xiaobaiHome #xbPlay", {state:"visible",timeout:10000});
        assert.equal(await tab.locator("#xbStage").count(),0);
        assert.equal(await tab.innerText("#xbPlay"),"開始冒險");
        assert(await tab.isHidden("#gameShelf"),"離線時應顯示新版首頁");
      }
      assert.deepEqual(errors, []);
      assert.equal(await tab.evaluate(async () => !!(
        document.querySelector("#game canvas") && document.querySelector('link[data-loaded="map-intro.css"]')?.sheet &&
        window.GameAssets?.navigation && typeof window.GameAssets.prepare === "function" &&
        window.Arena && window.MapIntro && !window.WifiGame && !window.Wifi && await window.WifiOffline?.ready()
      )), true, "離線啟動或快取檢查失敗");
    }
    await checkOffline(page, await page.reload({timeout:90000}));
    await page.close();
    const fresh = await context.newPage();
    await checkOffline(fresh, await fresh.goto(root + "index.html", {timeout:90000}));

    // The original tab is gone and the server is stopped. Decode from the
    // automatically restored pack, without calling a loader or fetching clips.
    const narration=await fresh.evaluate(async()=>{
      const {audio,clips}=window.GameAssets.narration||{};
      if(!(audio instanceof Blob)||!audio.size||!clips)throw Error("Missing preloaded narration");
      const ctx=new AudioContext();
      const decoded=[];
      try{
        const entries=Object.entries(clips).sort((a,b)=>a[1][0]-b[1][0]);
        let previousEnd=0;
        for(const [id,[start,length]] of entries){
          if(!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start!==previousEnd||
             length<=0||start+length>audio.size)throw Error("Invalid narration range: "+id);
          previousEnd=start+length;
          const bytes=await audio.slice(start,previousEnd,"audio/mpeg").arrayBuffer();
          // Web Audio resamples to the device rate. Read the original MPEG-1
          // Layer III header after the optional ID3v2 tag (sync-safe size).
          const mp3=new Uint8Array(bytes);
          const tag=String.fromCharCode(...mp3.subarray(0,3))==="ID3";
          const frame=tag?10+mp3.subarray(6,10).reduce((size,v)=>size*128+v,0)
            +(mp3[3]===4&&(mp3[5]&16)?10:0):0;
          if(mp3[frame]!==0xff||(mp3[frame+1]&0xfe)!==0xfa||((mp3[frame+2]>>2)&3)>1)
            throw Error("Expected 44.1/48 kHz MP3: "+id);
          const clip=await ctx.decodeAudioData(bytes).catch(e=>{throw Error("Narration "+id+": "+e.message)});
          if(!(clip.duration>.25&&clip.numberOfChannels))throw Error("Short narration: "+id);
          const edge=Math.ceil(clip.sampleRate*.005);
          for(let c=0;c<clip.numberOfChannels;c++){
            const samples=clip.getChannelData(c);
            let energy=0,clipped=0;
            for(let i=0;i<samples.length;i++){
              const a=Math.abs(samples[i]);
              if(!Number.isFinite(a))throw Error("Non-finite narration: "+id);
              energy+=a*a;
              // Allow a tiny isolated MP3 overshoot but not a full-scale plateau.
              clipped=a>=.999?clipped+1:0;
              if(a>1.01||clipped>=4)throw Error("Clipped narration: "+id+" at sample "+i);
              if((i<edge||i>=samples.length-edge)&&a>.05)
                throw Error("Abrupt narration "+(i<edge?"start: ":"end: ")+id);
            }
            if(Math.sqrt(energy/samples.length)<.01)throw Error("Quiet narration: "+id);
          }
          decoded.push(id);
        }
        if(previousEnd!==audio.size)throw Error("Unindexed narration audio");
      }finally{await ctx.close()}
      return decoded;
    });
    const maps=await fresh.evaluate(()=>Object.keys(stationMaps).sort());
    assert.equal(maps.length,20);
    assert.deepEqual(narration.filter(id=>id.startsWith("menuMap_")).sort(),maps.map(id=>"menuMap_"+id));
    // The former generic pick prompt may be kept for older screens.
    const required=narration.filter(id=>id!=="menuMapPick");
    const popLines=["pop","pop2","pop3","pop4","pop5","pop6"];
    assert.deepEqual(narration.filter(id=>/^pop\d*$/.test(id)).sort(),popLines);
    const oldMatch=["hide","wait","seek","incoming","found","caught","battle","kill","down","revive",
      "minute","overtime","shield","speed","fireUp","invisible","heal","grenades","victory","loss","draw"];
    const matchIds=[...oldMatch,"throw","whistle","paint","swap","lowHP","triple","blastHit","splash",
      "jump","climb","shoot","weapon","pose"];
    const variants=Object.fromEntries(matchIds.map(id=>{
      const lines=narration.filter(name=>new RegExp("^"+id+"(?:Fun|[0-9]+)?$").test(name));
      assert(lines.includes(id)&&lines.length>=4,"missing match variants for "+id);
      return [id,lines.sort()];
    }));
    for(const id of oldMatch)assert(variants[id].includes(id+"Fun"),"missing earlier alternative "+id);
    const matchLines=new Set(Object.values(variants).flat());
    const guns=Array.from({length:16},(_,i)=>"gun"+String(i+2).padStart(2,"0"));
    assert.deepEqual(narration.filter(id=>/^gun\d+$/.test(id)).sort(),guns);
    for(const id of guns)matchLines.add(id);
    const starLines=["chain","chain2","chain3","chain4","chain5","chain6","sixty","hundred","allStars","teamTrail"];
    for(const id of starLines)assert(narration.includes(id),"missing star narration "+id);
    const adventureLines=["runStart","runStar","runHit","runBoss","runWin"];
    for(const id of adventureLines)assert(narration.includes(id),"missing adventure narration "+id);
    // Keep checking the original non-match contents without limiting new voice packs.
    assert.equal(required.filter(id=>!matchLines.has(id)).length,124+popLines.length+maps.length+starLines.length+adventureLines.length);
    assert.equal(required.filter(id=>id.startsWith("menu")).length,40+maps.length);
    assert(narration.includes("bump"),"missing hit warning");
    for(const id of ["ten","guideGate","findKeys"])assert(narration.includes(id),"missing portal narration "+id);
    for(let i=1;i<=20;i++)assert(narration.includes("map"+i),"missing narration for map "+i);
    for(const id of narration.filter(id=>id.endsWith("Fun")))
      assert(narration.includes(id.slice(0,-3)),"missing original narration for "+id);
    for(let i=1;i<=20;i++)assert(narration.includes("map"+i+"Fun"),"missing alternate for map "+i);
    for(const id of ["whistle","key2","life","chest","paint","swap","empty","fall","stomp","pop","teamRetry","lowHP","triple","blastHit","splash"])
      assert(narration.includes(id),"missing new event "+id);
    console.log("PASS offline MP3 rate, decode, levels and edges for "+narration.length+" clips including maps 1–20");

    // Drive the real, offline lobby with trusted touch events. Track Web Audio
    // sources by pack offset so clips of identical length are distinguishable.
    await fresh.evaluate(()=>{
      const {audio,clips}=GameAssets.narration;
      const names=new Map(Object.entries(clips).map(([key,[offset]])=>[offset,key]));
      const buffers=new WeakMap(),sources=new Set();
      const log=window.voiceLog={started:[],overlaps:0,active:()=>sources.size};
      audio.slice=function(start,...args){
        const part=Blob.prototype.slice.call(this,start,...args);
        part.arrayBuffer=async function(){
          const data=await Blob.prototype.arrayBuffer.call(this);
          buffers.set(data,names.get(start));
          return data;
        };
        return part;
      };
      const decode=AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData=function(data,...args){
        const promise=decode.call(this,data,...args),id=buffers.get(data);
        if(!id)return promise;
        return promise.then(buffer=>{buffers.set(buffer,id);return buffer});
      };
      const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start=function(...args){
        const id=buffers.get(this.buffer);
        if(id){
          if(sources.size)log.overlaps++;
          sources.add(this);log.started.push(id);
          this.addEventListener("ended",()=>sources.delete(this));
        }
        return start.apply(this,args);
      };
      AudioBufferSourceNode.prototype.stop=function(...args){
        sources.delete(this);return stop.apply(this,args);
      };
    });
    const expectVoice=async(selector,id)=>{
      const n=await fresh.evaluate(()=>voiceLog.started.length);
      await fresh.tap(selector,{timeout:6000});
      try{
        await fresh.waitForFunction(n=>voiceLog.started.length>n,n,{polling:100,timeout:15000});
      }catch(e){
        console.error("Missing voice",selector,id,errors,await fresh.evaluate(()=>({
          game:$("menuWrap").dataset.homeGame,tab:document.querySelector(".homeGrid").dataset.view,
          audio:audioCtx?.state,previous:voiceLog.started.slice(-3),visible:!document.hidden,
          dialog:document.querySelector("dialog[open]")?.id,ready:voiceReady(),hint:$("runDraw")?.innerText
        })));
        throw e;
      }
      assert.deepEqual(await fresh.evaluate(n=>voiceLog.started.slice(n),n),[id],selector);
    };
    const launch=async(selector,id)=>{
      if (await fresh.isHidden("#xiaobaiHome")) await fresh.tap("#xbBack");
      if (id) await expectVoice(selector,id);
      else await fresh.tap(selector);
    };
    const tab=n=>'#menuWrap nav [data-page="'+n+'"]';
    const checkRoomLobby=async()=>{
      assert.equal(await fresh.getAttribute(".homeGrid","data-view"),"0");
      assert(await fresh.isVisible(tab(0))&&await fresh.isHidden(tab(1)));
      assert.match(await fresh.innerText(tab(0)),/房間/);
      assert(await fresh.isHidden("#battleDraw"));
      assert(await fresh.isVisible("#mpCreate"));
    };
    await launch("#xbBattle","menuBattleFun");
    await checkRoomLobby();
    // Browsing categories should only announce the menu. The battle catalogue
    // offers every map, so check each actual selection against its audio offset.
    await expectVoice(tab(2),"menuMapsFun");
    await expectVoice("#catalogShuffle","menuRoll");
    // Reopen without a user tap so the tab's own voice never masks the map name.
    const reopenCatalog=async()=>{
      assert.equal(await fresh.getAttribute(".homeGrid","data-view"),"0");
      await fresh.evaluate(()=>runTab(2));
    };
    await reopenCatalog();
    await expectVoice('#mapFilters [data-filter="all"]',"menuMaps");
    for(const id of maps){
      const pick='#mapChips [data-map="'+id+'"]';
      await expectVoice(pick,"menuMap_"+id);
      assert.equal(await fresh.getAttribute(pick,"aria-pressed"),"true",pick);
      await reopenCatalog();
    }
    // Same-frame changes cancel superseded map names before they can speak.
    const beforeMap=await fresh.evaluate(()=>{
      const n=voiceLog.started.length;
      for(const id of ["home","office2","taipei"]){
        const pick=$("mapChips").querySelector('[data-map="'+id+'"]');
        MenuNarration.explain(pick);
        pick.click();
      }
      return n;
    });
    await fresh.waitForFunction(n=>voiceLog.started.length>n,beforeMap,{timeout:4000});
    assert.deepEqual(await fresh.evaluate(n=>voiceLog.started.slice(n),beforeMap),["menuMap_taipei"]);
    await launch("#xbHide","menuHideFun");
    await checkRoomLobby();
    await expectVoice(tab(2),"menuMapsFun");
    await expectVoice('#mapChips [data-map="office2"]',"menuMap_office2");
    await checkRoomLobby();
    // First “小白大冒險，全力衝刺吧！”, then “小白，跳起來收集星星！”.
    // The new Play button starts a run directly. Use the fallback game shelf
    // to exercise both menu cues and the solo character picker.
    const beforeRun=await fresh.evaluate(()=>{
      $("adventureEntry").click();
      return voiceLog.started.length;
    });
    const announceAdventure=async n=>{
      await fresh.evaluate(()=>MenuNarration.explain($("adventureEntry")));
      await fresh.waitForFunction(n=>voiceLog.started.length===n,beforeRun+n,{timeout:7000});
    };
    await announceAdventure(1);
    // A duplicate request must not interrupt the line currently playing.
    assert.equal(await fresh.evaluate(()=>{
      MenuNarration.explain($("adventureEntry"));
      return voiceLog.active();
    }),1);
    for(const n of [2,3]){
      await fresh.waitForFunction(()=>voiceLog.active()===0,null,{timeout:7000});
      await announceAdventure(n);
    }
    assert.deepEqual(await fresh.evaluate(n=>voiceLog.started.slice(n),beforeRun),["menuRunFun","menuRun","menuRunFun"]);
    // Only Adventure's progress screen has a solo tab. Separate the two
    // variants with real hero taps so the cue deduplication stays active.
    await expectVoice(tab(1),"menuSoloFun");
    await expectVoice('#runHeroCards [data-hero="3"]',"menuStar");
    await fresh.tap("#rsBack");
    await expectVoice('#runHeroCards [data-hero="0"]',"menuWhite");
    await fresh.tap("#rsBack");
    await expectVoice(tab(1),"menuSolo");
    assert(await fresh.isHidden(tab(2)));
    assert.equal(await fresh.locator('#xbCoop, #runOnline, #runStagePicker, #runCatalog, button#runStage').count(),0);
    for(const [hero,clip] of [[1,"menuCat"],[2,"menuJump"]]){
      await expectVoice('#runHeroCards [data-hero="'+hero+'"]',clip);
      await fresh.tap("#rsBack");
    }
    assert(await fresh.isHidden(tab(2)));
    console.log("PASS 20 offline map names, browsing, shuffle, rapid picks and four solo hero voices");
    // Room, chat and record cues now belong to the other games only.
    await launch("#xbHide","menuHide");
    await checkRoomLobby();
    await expectVoice(tab(0),"menuMultiFun");
    await expectVoice(tab(3),"menuRecordsFun");
    await expectVoice("#mpEmojiBtn","menuEmoji");
    await expectVoice(tab(0),"menuMulti");
    await launch("#xbRecords","menuRecords");
    await launch("#xbHide","menuHideFun");
    await checkRoomLobby();
    // A rapid second tap must cancel the first hint before decoding it.
    const recent=await fresh.evaluate(()=>{
      const n=voiceLog.started.length;
      MenuNarration.explain($("mpCreate"));
      MenuNarration.explain($("mpRefreshRooms"));
      return n;
    });
    await fresh.waitForFunction(n=>voiceLog.started.length>n,recent,{timeout:4000});
    assert.deepEqual(await fresh.evaluate(n=>voiceLog.started.slice(n),recent),["menuRefresh"]);
    const count=await fresh.evaluate(()=>{
      $("runVoice").click();
      document.querySelector('nav [data-page="2"]').click();
      return voiceLog.started.length;
    });
    await launch("#xbBattle");
    await fresh.waitForTimeout(210);
    assert.deepEqual(await fresh.evaluate(()=>[voiceLog.started.length,voiceLog.active(),voiceLog.overlaps]),
      [count,0,0],"voice mute must stop a live clip and suppress new ones");
    await fresh.evaluate(()=>{$("runVoice").click();$("btnSound").click()});
    await launch("#xbHide");
    await fresh.waitForTimeout(180);
    assert.equal(await fresh.evaluate(()=>voiceLog.started.length),count,"master mute");
    await fresh.evaluate(()=>{$("btnSound").click();document.querySelector('nav [data-page="0"]').click()});
    await fresh.waitForTimeout(180);
    assert.equal(await fresh.evaluate(()=>voiceLog.started.length),count,"synthetic click must stay silent");
    await launch("#xbBattle","menuBattle"); // muted clicks never consume a variant
    await launch("#xbHide","menuHide");
    assert.equal(await fresh.evaluate(()=>{mpSetMenuHidden(true);return voiceLog.active()}),0,"leaving the lobby cuts off hints");
    console.log("PASS offline touch narration for game cards, tabs, maps, heroes, chat, mute and screen changes");

    // Decode real offline bytes. A cancelled or expired cue must not consume a draw.
    const knockouts=await fresh.evaluate(async()=>{
      const channel=createGameNarrator(()=>true);
      const from=voiceLog.started.length;
      const play=until=>channel.play({id:"pop",until});
      for(let i=0;i<18;i++){
        if(i%6===5){
          const cancelled=play(Infinity);
          channel.stop();
          await cancelled;
          await play(-1);
        }
        await play(Infinity);
        channel.stop();
      }
      return voiceLog.started.slice(from);
    });
    assert.equal(knockouts.length,18);
    for(let n=0;n<18;n+=6){
      assert.deepEqual(knockouts.slice(n,n+6).sort(),popLines,"every line once per round");
      if(n)assert.notEqual(knockouts[n],knockouts[n-1],"no duplicate across rounds");
    }
    console.log("PASS 3 offline knockout rotations, no repeats or lost lines after cancellation");

    // Force opposite ends of the random range. The second draw should
    // reuse an unheard whistle after scheduling was cancelled or expired.
    const handoff=await fresh.evaluate(async()=>{
      const random=crypto.getRandomValues,heard=[];
      try{
        for(const value of [0,0xffffffff]){
          crypto.getRandomValues=array=>array.fill(value);
          const channel=createGameNarrator(()=>true);
          const play=(startAt,until=Infinity)=>channel.play({id:"whistle",shuffle:true,volume:.375,startAt,until});
          const from=voiceLog.started.length;
          await play(audioCtx.currentTime+30);
          channel.stop();
          await play(0,-1);
          await play(0);
          const gain=channel.current?.gain?.gain.value;
          channel.stop();
          heard.push({gain,lines:voiceLog.started.slice(from)});
        }
      }finally{crypto.getRandomValues=random}
      return heard;
    });
    for(const {gain,lines} of handoff){
      assert.equal(gain,.375,"whistle distance gain");
      assert(variants.whistle.includes(lines[0]));
      assert.deepEqual(lines,[lines[0],lines[0]],"cancelled or expired whistle did not consume a line");
    }
    assert.notEqual(handoff[0].lines[0],handoff[1].lines[0],"whistle selection varies with random draw");

    // Replay the actual offline clips. Resetting per-match cooldowns must not
    // reset the bag of lines. Each rotation exercises cancellation mid-decode.
    const rotations=await fresh.evaluate(async pools=>{
      const before={mode:G.mode,phase:G.phase};
      const {audio,clips}=GameAssets.narration;
      const result={};
      async function waitForLine(from,label){
        for(let j=0;voiceLog.started.length===from&&j<200;j++)await new Promise(resolve=>setTimeout(resolve,5));
        if(voiceLog.started.length!==from+1)throw Error("Unexpected playback count for "+label);
      }
      try{
        G.mode="hide";
        for(const [id,lines] of Object.entries(pools)){
          const signatures=new Set();
          for(const name of lines){
            const [start,length]=clips[name];
            const data=await audio.slice(start,start+length).arrayBuffer();
            const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",data));
            signatures.add(hash.join(","));
          }
          if(signatures.size!==lines.length)throw Error("Duplicate recording for "+id);
          G.phase=["victory","loss","draw"].includes(id)?"end":"seekPhase";
          const from=voiceLog.started.length;
          for(let i=0;i<2*lines.length;i++){
            MatchNarration.reset();
            if(i%lines.length===1){
              MatchNarration.say(id);
              MatchNarration.reset();
            }
            MatchNarration.say(id);
            await waitForLine(from+i,id+" rotation "+i);
          }
          result[id]=voiceLog.started.slice(from);
        }
        // A hit should replace routine shooting chatter, never vice versa.
        MatchNarration.reset();
        const from=voiceLog.started.length;
        G.phase="seekPhase";
        MatchNarration.say("shoot");
        MatchNarration.say("splash");
        MatchNarration.say("jump");
        await waitForLine(from,"first hit priority");
        if(!pools.splash.includes(voiceLog.started[from]))throw Error("Hit suppressed by movement cue");

        // Restore the one/two-line inventory of an earlier offline install.
        MatchNarration.reset();
        GameAssets.narration.clips={throw:clips.throw,hide:clips.hide,hideFun:clips.hideFun};
        for(const id of ["throw","throw","hide","hide"]){
          const index=voiceLog.started.length;
          MatchNarration.reset();
          MatchNarration.say("shoot"); // no clip in this pack
          MatchNarration.say(id);
          await waitForLine(index,"legacy "+id);
        }
        const legacy=voiceLog.started.slice(from+1);
        if(legacy.slice(0,2).join()!=="throw,throw"||legacy.slice(2).sort().join()!=="hide,hideFun")
          throw Error("Unexpected legacy clips "+legacy);
      }finally{
        MatchNarration.reset();
        GameAssets.narration.clips=clips;
        Object.assign(G,before);
      }
      if(voiceLog.overlaps||voiceLog.active())throw Error("Overlapping match voices");
      return result;
    },variants);
    for(const [id,lines] of Object.entries(variants)){
      const heard=rotations[id],n=lines.length;
      assert.deepEqual(heard.slice(0,n).sort(),lines,"first rotation "+id);
      assert.deepEqual(heard.slice(n).sort(),lines,"second rotation "+id);
      assert.notEqual(heard[n-1],heard[n],"duplicate across rotations "+id);
    }
    console.log("PASS 2 offline rotations per event for",matchIds.length,"actions and",matchLines.size,"match lines");

    // Exercise the same user gesture, lazy scripts and audio graph as a phone.
    await fresh.evaluate(()=>localStorage.setItem("hideSeekName","旁白測試"));
    await checkOffline(fresh,await fresh.goto(root+"index.html?roam=1",{timeout:90000}));
    await fresh.tap("#runSolo");
    await fresh.waitForSelector("#runStudio .rs-view");
    await fresh.tap("#runStudio [data-part='1']");
    await fresh.tap("#rsSave");
    await fresh.waitForFunction(()=>window.HomeRun?.exploring&&audioCtx?.state==="running");
    const played=await fresh.evaluate(async()=>{
      const ctx=audioCtx,decode=ctx.decodeAudioData.bind(ctx),decoded=new WeakMap();
      const started=[],stopped=[],times=[];
      const original=AudioBufferSourceNode.prototype.start;
      const stop=AudioBufferSourceNode.prototype.stop;
      // Track both offline voice packs by clip offset. Other sound effects can
      // share the same byte length, so count only the actual narration buffers.
      const packs=[GameAssets.narration,GameAssets.missionVoice];
      for(const {audio,clips} of packs){
        const names=new Map(Object.entries(clips).map(([key,[offset]])=>[offset,key]));
        audio.slice=function(start,...args){
          const part=Blob.prototype.slice.call(this,start,...args);
          part.arrayBuffer=async function(){
            const bytes=await Blob.prototype.arrayBuffer.call(this);
            decoded.set(bytes,names.get(start));
            return bytes;
          };
          return part;
        };
      }
      ctx.decodeAudioData=function(bytes,...rest){
        const id=decoded.get(bytes);
        if(!id)return decode(bytes,...rest);
        return decode(bytes,...rest).then(buffer=>{decoded.set(buffer,id);return buffer});
      };
      AudioBufferSourceNode.prototype.start=function(...args){
        if(decoded.has(this.buffer)){
          started.push(this);
          times.push({at:args[0],offset:args[1]||0,now:ctx.currentTime});
        }
        return original.apply(this,args);
      };
      AudioBufferSourceNode.prototype.stop=function(...args){
        if(started.includes(this))stopped.push(this);
        return stop.apply(this,args);
      };
      try{
        for(let i=0;i<72;i++){lastT=performance.now()-1000/60;animate()}
        for(let i=0;!started.length&&i<100;i++)await new Promise(res=>setTimeout(res,25));
        if(decoded.get(started[0]?.buffer)!=="mission1")throw Error("Missing offline mission 1 introduction");
        const intro=started.length;
        HomeRunNarration.say("water");
        settings();
        $("runVoice").click();
        $("resumeGame").click();
        HomeRunNarration.say("boss");
        await new Promise(res=>setTimeout(res,120));
        const observations=[intro,stopped.length,started.length,runVoiceEnabled()];
        goMenu();
        startHide();
        window.MapIntro?.stop();
        updateTimers(.016);
        await new Promise(res=>setTimeout(res,120));
        observations.push(started.length);
        settings();
        $("runVoice").click();
        $("resumeGame").click();
        startSeekerPhase();
        for(let i=0;started.length<2&&i<100;i++)await new Promise(res=>setTimeout(res,25));
        observations.push(started.length);
        goMenu();
        observations.push(stopped.length);
        startSoloBattle(false,"home");
        window.MapIntro?.stop();
        duel.at=mpHostNow()-50;
        duelTick(.016);
        for(let i=0;started.length<3&&i<100;i++)await new Promise(res=>setTimeout(res,25));
        observations.push(started.length);
        MatchNarration.say("kill");
        MatchNarration.say("heal");
        await new Promise(res=>setTimeout(res,120));
        observations.push(started.length);
        MatchNarration.say("throw");
        for(let i=0;started.length<4&&i<100;i++)await new Promise(res=>setTimeout(res,25));
        MatchNarration.say("throw");
        await new Promise(res=>setTimeout(res,100));
        observations.push(started.length);
        settings();
        observations.push(stopped.length);
        $("resumeGame").click();
        MatchNarration.say("minute");
        goMenu();
        await new Promise(res=>setTimeout(res,140));
        observations.push(started.length);
        startHide();
        window.MapIntro?.stop();
        startSeekerPhase();
        // Check the real decoded voice against each pair of oscillator stops.
        async function whistle(){
          const before=started.length,ends=[],end=OscillatorNode.prototype.stop;
          OscillatorNode.prototype.stop=function(at){ends.push(at);return end.call(this,at)};
          try{blowWhistle()}finally{OscillatorNode.prototype.stop=end}
          for(let i=0;started.length===before&&i<100;i++)await new Promise(res=>setTimeout(res,10));
          const line=times[before];
          if(ends.length!==2||!line||line.at<ends[1]||line.at>Math.max(line.now,ends[1])+.005)
            throw Error("Whistle handoff "+JSON.stringify({ends,line}));
          if(line.offset>.06)throw Error("First syllable clipped");
          return line.at;
        }
        const first=await whistle();
        if(ctx.currentTime<first){
          const second=await whistle();
          if(!stopped.includes(started[4])||second<first)throw Error("Overlapping whistle lines");
        }
        // Once speech begins, another button press must not start a second line.
        await new Promise(res=>setTimeout(res,500));
        const scheduled=started.length;
        blowWhistle();
        await new Promise(res=>setTimeout(res,120));
        if(started.length!==scheduled)throw Error("Repeated spoken taunt");
        observations.push(started.filter(s=>!stopped.includes(s)).length);
        goMenu();
        observations.push(started.filter(s=>!stopped.includes(s)).length);
        return observations;
      }finally{
        for(const {audio} of packs)delete audio.slice;
        ctx.decodeAudioData=decode;
        AudioBufferSourceNode.prototype.start=original;
        AudioBufferSourceNode.prototype.stop=stop;
        goMenu();
      }
    });
    assert.deepEqual(played,[1,1,1,false,1,2,2,3,3,4,4,4,1,0],"opening, shared mute, unmute, cooldown and stale playback");
    console.log("PASS offline narration playback, mode switches, mute, priority and late decoding for all three games");

    // Use the same solo pickup handler as the random star rewards. Check
    // both a duplicate reward and another star during the voice cooldown.
    const selected=await fresh.evaluate(()=>{
      const start=RunMissions.start;
      let take;
      RunMissions.start=api=>{take=api.star;return start(api)};
      try{HomeRun.start(1)}finally{RunMissions.start=start}
      // Advance beyond the mission opening before testing short pickup cues.
      for(let i=0;i<45;i++)HomeRun.tick(1/60);
      HomeRunNarration.stop();
      const {audio,clips}=GameAssets.narration,requests=[];
      const names=new Map(Object.entries(clips).map(([id,[start]])=>[start,id]));
      audio.slice=function(start,...args){
        requests.push(names.get(start));
        return Blob.prototype.slice.call(this,start,...args);
      };
      try{
        const voice=HomeRunNarration;
        voice.say("map1");
        voice.stop();
        take(0);
        voice.stop();
        take(0);
        if(HomeRun.homeCamera.stars!==1)throw Error("Duplicate reward");
        take(1);
        if(HomeRun.homeCamera.stars!==2)throw Error("Second reward missing");
        voice.say("bump");
        voice.say("boss");
        voice.say("win");
        return requests;
      }finally{
        delete audio.slice;
        goMenu();
      }
    });
    assert.deepEqual(selected,adventureLines,"adventure voice selection and star cooldown");

    // 確認含版號及不含版號的請求皆拿到原檔。
    for (const file of assets) {
      for (const suffix of ["", query]) {
        const body = await fresh.evaluate(async url => {
          const response = await fetch(url, {cache:"no-store"});
          if (!response.ok) throw Error(url + " " + response.status);
          if (new URL(url, location.href).pathname.endsWith(".webp")) {
            if (!response.headers.get("content-type")?.startsWith("image/webp")) throw Error("Invalid image type for "+url);
            return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await response.arrayBuffer())));
          }
          return response.text();
        }, file + suffix);
        const original=files.get(prefix+file);
        if (Buffer.isBuffer(original)) assert.deepEqual(body,Array.from(createHash("sha256").update(original).digest()),file+suffix);
        else assert.equal(body, original, file + suffix);
      }
    }
    assert.deepEqual(errors, []);
    console.log("遊戲離線快取通過", build, "增量升級、舊邀請回到首頁、指定版本優先連網、離線重整、重新開啟");
  } finally {
    stopServer();
    await browser?.close();
  }
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
