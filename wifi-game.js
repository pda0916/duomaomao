// Same-Wi-Fi rooms use the game's built-in player host. The pairing layer owns
// the WebRTC links and passes complete, ordered messages to this adapter.
(() => {
  "use strict";

  const HOST = "wifiHost";
  let room = null;
  const active = () => !!room;

  function enter(code, isHost) {
    code = String(code);
    if (!/^\d{4}$/.test(code) || G.multi) return false;
    if (room) return mp.isHost === isHost && mp.roomCode === code;
    ensureAudio();
    mpEnsureName();
    mpLeaveRoom("");

    // mpCleanupPeer() calls destroy() for every way out, including the
    // existing leave button, the in-game menu and switching to solo play.
    const session = room = {
      links: new Map(),
      destroy() {
        if (room !== session) return;
        room = null;
        clearInterval(session.ping);
        clearTimeout(session.resultTimer);
        for (const link of session.links.values()) link.close();
        mp.welcomed = false;
        window.dispatchEvent(new CustomEvent("wifigameleave", {
          detail: {reason: session.reason || ""}
        }));
      }
    };
    Object.assign(mp, {
      peer: session, transport: "wifi", roomCode: code, isHost,
      hostId: HOST, myId: isHost ? HOST : null, lastStart: null,
      hostReady: isHost, welcomed: isHost, resumeId: null
    });
    if (isHost) {
      useHostMap(selectedMapId);
      mp.players = [{id: HOST, name: mpName(), slot: 0, host: true, avatar: myAvatar || null}];
      mpSetSeekerIds([HOST]);
      showRoom();
    } else {
      mpStatus("正在加入 Wi-Fi 房間 " + code + "…");
    }
    return true;
  }

  function showRoom() {
    mpSetBusy(false);
    mpShowRoomBox();
    renderMpPlayers();
    mpAliveSet(mp.isHost ? "Wi-Fi 房主 · 請保持遊戲畫面開啟" : "Wi-Fi · 已直連房主", true);
    window.dispatchEvent(new CustomEvent("wifigameready"));
  }

  function leave(reason = "") {
    if (!room) return;
    room.reason = reason;
    const playing = G.multi;
    mpLeaveRoom("");
    if (playing) goMenu();
    if (reason) {
      mpStatus(reason, true);
      showToast(reason, 4000);
    }
  }

  // The legacy host assumes a matching nickname means a reconnect. Two
  // different local players can share a nickname without losing a seat.
  function availableName(raw) {
    const base = String(raw || "").trim().slice(0, 12) || "玩家";
    let name = base;
    for (let n = 2; mp.players.some(p => p.name === name); n++) {
      const suffix = "·" + n;
      name = base.slice(0, 12 - suffix.length) + suffix;
    }
    return name;
  }

  function receiveGuest(link, msg) {
    const id = link.peer;
    if (msg.type === "hello") {
      if (link.admitted) return;
      if (mp.phase === "end") {
        link.send({type: "reject", reason: "正在結算，請等房主回到房間後再加入。"});
        return;
      }
      mp.conns[id] = link;
      mpHostHello(id, availableName(msg.name), false, msg.avatar);
      link.admitted = mp.players.some(p => p.id === id);
      if (!link.admitted) delete mp.conns[id];
      return;
    }
    if (!link.admitted || mp.phase === "end") return;
    if (msg.type === "ping" || msg.type === "avatar") {
      mpHostHandle(msg, id);
      return;
    }
    // Never let a delayed movement or shot from the previous round alter
    // the next one, even if the host skips the results countdown.
    if (!G.multi || msg.wifiRound !== mp.lastStart?.round) return;
    if (msg.type === "state") {
      const player = mp.players.find(p => p.id === id);
      if (!player || ![msg.x, msg.y, msg.z, msg.face].every(Number.isFinite)) return;
      msg.name = player.name;
      msg.role = player.role;
      msg.found = !!mp.foundIds[id];
      delete msg.camo;
    }
    msg.direct = false;
    mpHostHandle(msg, id);
  }

  function receiveHost(session, msg) {
    if (!mp.welcomed) {
      if (msg.type === "reject") {
        leave("加入失敗，" + (msg.reason || "請重新連線。"));
        return;
      }
      if (msg.type !== "welcome" || msg.myId !== mp.myId || msg.roomCode !== mp.roomCode) return;
      mpDispatch(msg, HOST);
      showRoom();
      const ping = () => mpSend({type: "ping", t0: Date.now()});
      ping();
      session.ping = setInterval(ping, 3000);
      return;
    }
    if (msg.type === "welcome" || msg.type === "backToLobby") return;
    if (mp.phase === "end") {
      if (msg.type === "lobby") session.nextLobby = msg;
      if (msg.type !== "start") return;
      back();
    }
    if (msg.type === "end" && !G.multi) return;
    mpDispatch(msg, HOST);
  }

  function attach(id, channel, isHost, myId) {
    const session = room;
    const guest = isHost ? id : myId;
    if (!session || isHost !== mp.isHost || (!isHost && id !== HOST) ||
        typeof guest !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(guest) ||
        guest === HOST || guest in Object.prototype || session.links.has(id)) {
      channel.close();
      return false;
    }
    const link = {
      peer: id, open: true, admitted: false,
      send(msg) {
        if (!link.open) return;
        if (!isHost && G.multi) msg = {...msg, wifiRound: mp.lastStart?.round};
        channel.send(msg);
      },
      close() {
        if (!link.open) return;
        link.open = false;
        session.links.delete(id);
        channel.onmessage = channel.onclose = null;
        channel.close();
      }
    };
    session.links.set(id, link);
    channel.onmessage = msg => {
      if (room !== session || !link.open || typeof msg?.type !== "string") return;
      if (isHost) receiveGuest(link, msg);
      else receiveHost(session, msg);
    };
    channel.onclose = () => {
      if (!link.open || room !== session) return;
      link.open = false;
      session.links.delete(id);
      if (!isHost) {
        leave("與房主的 Wi-Fi 連線已中斷，請重新加入房間。");
      } else if (mp.conns[id] === link) {
        delete mp.conns[id];
        if (link.admitted) mpPlayerLeft(id);
      }
    };
    if (!isHost) {
      mp.myId = myId;
      mp.hostConn = link;
      mp.joinTimer = setTimeout(() => {
        if (room === session && !mp.welcomed) leave("房主沒有回應，請重新加入 Wi-Fi 房間。");
      }, 15000);
      link.send({type: "hello", name: mpName(), avatar: myAvatar || null});
    }
    return true;
  }

  // Give every player time to see the results independently. A new start
  // from the host takes priority over an unfinished local countdown.
  function result(delay) {
    const session = room;
    const show = seconds => {
      if (room !== session || mp.phase !== "end") return;
      if (seconds === 0) return back();
      $("endWrap").classList.remove("hidden");
      $("btnEndMenu").textContent = "回到房間（" + seconds + " 秒）";
      session.resultTimer = setTimeout(() => show(seconds - 1), 1000);
    };
    clearTimeout(session.resultTimer);
    session.resultTimer = setTimeout(() => show(5), delay);
  }

  function back() {
    if (!room || mp.phase !== "end") return;
    clearTimeout(room.resultTimer);
    mpResetRoomRound();
    if (mp.isHost) {
      // mpPlayerLeft deliberately ignores disconnects during the results.
      mp.players = mp.players.filter(p => p.bot || p.host || mp.conns[p.id]?.open);
      mpSetSeekerIds(mp.seekerIds.filter(id => mp.players.some(p => p.id === id)));
      mpBroadcast(mpLobbyMsg());
    } else if (room.nextLobby) {
      mpDispatch(room.nextLobby, HOST);
      room.nextLobby = null;
    }
    goMenu();
    mpClearRemotes();
    showRoom();
  }

  window.WifiGame = {host: code => enter(code, true), join: code => enter(code, false),
    attach, leave, active, result, back};
})();
