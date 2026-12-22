// Load alongside vendor/qr.min.js only for Wi-Fi pairing. No camera access on load.
(() => {
  "use strict";
  const active = new WeakMap();

  function draw(canvas, text) {
    const {create} = window.WifiQRCodec;
    create.stringToBytes = create.stringToBytesFuncs["UTF-8"];
    const qr = create(0, "M");
    qr.addData(text);
    qr.make();
    // Integer modules and a four-module quiet zone on every edge.
    const count = qr.getModuleCount(), scale = 8;
    canvas.width = canvas.height = (count + 8) * scale;
    canvas.style.imageRendering = "pixelated";
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) ctx.fillRect((col + 4) * scale, (row + 4) * scale, scale, scale);
      }
    }
  }

  // Call on a scan button tap. The returned stop works while permission is pending.
  function scan(video, onText, onError) {
    active.get(video)?.();
    let stopped = false, stream, timer, canvas, ctx, frame = 0;
    function release(source) {
      for (const track of source.getTracks()) {
        track.removeEventListener("ended", interrupted);
        track.stop();
      }
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      active.delete(video);
      clearTimeout(timer);
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", visibility);
      video.removeEventListener("error", interrupted);
      if (stream) {
        release(stream);
        if (video.srcObject === stream) {
          video.pause();
          video.srcObject = null;
        }
        stream = null;
      }
      if (canvas) canvas.width = canvas.height = 0;
    }
    function fail(error) {
      if (stopped) return;
      stop();
      onError(error);
    }
    function interrupted() { fail(new Error("相機已中斷，請重新開啟掃描。")); }
    function visibility() { if (document.hidden) interrupted(); }

    function readFrame() {
      if (stopped) return;
      let match;
      try {
        const w = video.videoWidth, h = video.videoHeight;
        if (video.readyState >= 2 && w && h) {
          // Match the square viewfinder without distorting portrait video.
          const side = Math.min(w, h);
          // Dense phone-to-phone codes can alias at one scale. Try one scale per frame.
          const size = Math.min(side, [768, 620, 576][frame++ % 3]);
          if (canvas.width < size || canvas.height < size) canvas.width = canvas.height = size;
          ctx.drawImage(video, (w-side)/2, (h-side)/2, side, side, 0, 0, size, size);
          const pixels = ctx.getImageData(0, 0, size, size).data;
          match = window.WifiQRCodec.read(pixels, size, size, {inversionAttempts:"dontInvert"});
        }
      } catch (error) { fail(error); return; }
      if (match?.data) {
        stop();
        onText(match.data);
      } else {
        timer = setTimeout(readFrame, 150);
      }
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("請用支援相機的瀏覽器開啟 HTTPS 遊戲網址。");
      if (document.hidden) throw new Error("請回到遊戲畫面再開啟掃描。");
      video.playsInline = true;
      video.muted = true;
      video.setAttribute("playsinline", "");
      const source = await navigator.mediaDevices.getUserMedia({
        audio:false, video:{facingMode:{ideal:"environment"}, width:{ideal:1280}, height:{ideal:720}}
      });
      if (stopped) { release(source); return; }
      stream = source;
      for (const track of source.getTracks()) track.addEventListener("ended", interrupted);
      video.addEventListener("error", interrupted);
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      canvas = document.createElement("canvas");
      ctx = canvas.getContext("2d", {willReadFrequently:true});
      readFrame();
    }

    active.set(video, stop);
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", visibility);
    start().catch(fail);
    return stop;
  }

  window.WifiQR = {draw, scan};
})();
