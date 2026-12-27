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
    // Leaving an old session can restore a shared map, so capture the
    // selected game's map (including battle-only maps) before cleanup.
    const choice = isHost && {battle: homeBattle(), shuffle: homeShuffle(), map: homeMapId()};
    mpLeaveRoom("");

    // mpCleanupPeer() calls destroy() for every way out, including the
    // existing leave button, the in-game menu and switching to solo play.
    const session = room = {
      links: new Map(), pending: new Map(), preparedThrough: 0,
      destroy() {
        if (room !== session) return;
        if (mp.phase === "end") mpResetRoomRound();
        clearGate(session);
        clearTimeout(session.election);
        for (const attempt of session.pending.values()) attempt.close();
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
      mp.battle = choice.battle;
      mp.shuffleMap = choice.shuffle;
      useHostMap(choice.map);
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

  const humans = () => mp.players.filter(p => !p.bot);
  const preparing = () => !!room?.gate;

  // Keep a copy of the barrier on every device. Deadlines are relative to
  // each device's monotonic clock so a change of host cannot restart the wait.
  function clearGate(s) {
    clearTimeout(s.gate?.timer);
    s.gate = null;
    pcClearPreparation(s);
  }

  function prepare() {
    const s = room;
    if (s.launching) return false;
    if (!s.gate && mp.phase === "lobby") {
      Wifi.pauseRadar();
      s.gate = {key: s.preparedThrough + 1, map: currentBase, battle: mp.battle,
        until: performance.now() + 20000, ready: new Set(), rev: 0};
      advance(s);
    }
    return true;
  }

  function load(s, msg) {
    pcPrepare(s, msg, (key, loaded) => {
      if (!loaded || s.gate?.key !== key) return;
      if (!mp.isHost) mp.hostConn?.send({type: "wifiReady", key});
      else markReady(s, mp.myId, key);
    });
  }

  function markReady(s, id, key) {
    const g = s.gate;
    if (!g || g.key !== key || g.ready.has(id)) return;
    if (performance.now() < g.until) g.ready.add(id);
    advance(s);
  }

  function receiveGate(s, msg) {
    if (mp.phase !== "lobby" || msg.key <= s.preparedThrough ||
        (s.gate && (s.gate.key !== msg.key || s.gate.rev >= msg.rev))) return;
    clearTimeout(s.gate?.timer);
    const g = s.gate = {key: msg.key, rev: msg.rev, map: msg.map, battle: msg.battle,
      ready: new Set(msg.ready), until: Math.min(s.gate?.until ?? Infinity, performance.now() + msg.left)};
    load(s, msg);
    // WebRTC can take several seconds to report a closed host tab. Show the
    // warning on each device even while the replacement is being elected.
    if (msg.left > 10000) {
      g.timer = setTimeout(() => {
        if (room !== s || s.gate !== g || mp.isHost) return;
        const missing = humans().filter(p => !g.ready.has(p.id) && !(p.id === mp.myId && s.prep?.loaded));
        load(s, {...msg, waiting: missing.map(p => p.name)});
      }, Math.ceil(g.until - performance.now() - 10000));
    }
  }

  function cancelGate(s) {
    clearGate(s);
    cancelGameAssets();
    showRoom();
    showToast("人數或隊伍不足，請在房間重新分隊。", 3600);
  }

  function advance(s) {
    if (s !== room || !mp.isHost || !s.gate) return;
    const g = s.gate;
    clearTimeout(g.timer);
    const left = g.until - performance.now();
    const waiting = humans().filter(p => !g.ready.has(p.id));
    if (left <= 0 && waiting.length) {
      for (const {id} of waiting) {
        if (id === mp.myId) continue;
        const link = mp.conns[id];
        if (link) {
          link.retired = true;
          link.send({type: "wifiEvict"});
          link.admitted = false;
          setTimeout(() => link.close(), 300);
        }
        mpPlayerLeft(id);
      }
      if (!g.ready.has(mp.myId)) {
        mpBroadcast({type: "wifiHandoff", key: g.key});
        leave("準備超過 20 秒，已離開房間。");
        return;
      }
    }
    if (!mp.seekerIds.length && mp.players.length > 1) {
      mpSetSeekerIds([mp.myId]);
      mpBroadcast(mpLobbyMsg());
      renderMpPlayers();
    }
    if (mp.players.length < 2 || !mp.players.some(p => p.role === "hider")) {
      mpBroadcast({type: "wifiCancel"});
      cancelGate(s);
      return;
    }
    if (left <= 0 || !waiting.length) {
      clearGate(s);
      s.launching = true;
      try { mpHostStart(); } finally { s.launching = false; }
      return;
    }
    const total = humans().length;
    const msg = {type: "wifiPrepare", key: g.key, map: g.map, battle: g.battle,
      rev: ++g.rev, ready: [...g.ready], left, total,
      count: total - waiting.length,
      waiting: left <= 10000 ? waiting.map(p => p.name) : []};
    g.timer = setTimeout(() => advance(s), Math.ceil(left > 10000 ? left - 10000 : left));
    mpBroadcast(msg);
    load(s, msg);
  }

  // Negotiate each pair once via the existing host. Only the active host
  // carries gameplay traffic. The other channels stay idle until election.
  function connect(s, id, offer) {
    if (!s || s.electing || s.links.has(id) || s.pending.has(id)) return;
    try {
      const attempt = Wifi.standby(offer, text => {
        mp.hostConn?.send({type: "wifiSignal", to: id, offer: !offer, text});
      }, channel => {
        s.pending.delete(id);
        if (s !== room || mp.isHost) return channel.close();
        attach(id, channel, false, mp.myId, true);
      }, () => s.pending.delete(id));
      s.pending.set(id, attempt);
    } catch { /* Retry when WebRTC resources become available. */ }
  }

  function syncPeers(s) {
    if (s.electing || mp.isHost || !mp.welcomed) return;
    const roster = humans().map(p => p.id);
    for (const [id, link] of s.links) {
      if (id !== mp.hostId && !roster.includes(id)) link.close();
    }
    for (const [id, attempt] of s.pending) if (!roster.includes(id)) attempt.close();
    for (const id of roster) if (id !== mp.hostId && mp.myId < id) connect(s, id);
  }

  function signal(s, msg) {
    if (!humans().some(p => p.id === msg.from) || msg.from === mp.hostId || msg.from === mp.myId) return;
    if (msg.offer && msg.from < mp.myId) connect(s, msg.from, msg.text);
    else if (!msg.offer) s.pending.get(msg.from)?.answer(msg.text);
  }

  function ping(s) {
    if (room !== s || mp.isHost || s.electing) return;
    const now = performance.now();
    if (now - s.heard > 10000 && now - s.lastPing < 5000 && !document.hidden) {
      mp.hostConn.close();
      lostHost(s);
      return;
    }
    s.lastPing = now;
    mpSend({type: "ping", t0: Date.now()});
    syncPeers(s);
  }

  function lostHost(s) {
    if (!mp.welcomed) return leave("連線中斷，請重新加入 Wi-Fi 房間。");
    if (s.electing || mp.isHost) return;
    if (mp.phase === "end") back();
    mp.hostConn = null;
    s.electing = true;
    for (const attempt of s.pending.values()) attempt.close();
    for (const link of s.links.values()) link.send({type: "wifiLost", host: mp.hostId, epoch: mp.hostEpoch});
    s.election = setTimeout(() => elect(s, true), 11000);
    elect(s);
  }

  // A single disconnected guest must not take over a healthy room. Count
  // only peers that independently reported losing this same host and epoch.
  function elect(s, expired = false) {
    if (s !== room || !s.electing) return;
    const others = humans().filter(p => p.id !== mp.hostId && p.id !== mp.myId);
    const agreed = others.filter(p => s.links.get(p.id)?.lost === mp.hostEpoch);
    if (others.length && !agreed.length) {
      if (expired) leave("與房間的 Wi-Fi 連線已中斷，請重新加入。");
      return;
    }
    const candidates = [...agreed, mp.players.find(p => p.id === mp.myId)];
    candidates.sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
    const first = candidates[0].id;
    const leader = s.links.get(first);
    const confirmed = leader?.claim?.epoch === mp.hostEpoch + 1;
    if (!expired && agreed.length < others.length && !confirmed) return;
    if (first !== mp.myId && !confirmed) {
      if (expired) s.election = setTimeout(() => {
        if (s === room && s.electing) leave("無法連上新房主，請重新加入。");
      }, 2000);
      return;
    }
    clearTimeout(s.election);
    s.electing = false;
    if (first !== mp.myId) {
      mp.hostConn = leader;
      mpAcceptHost(first, leader.claim.epoch);
      mpNoteHostClock(leader.claim, first);
      s.heard = performance.now();
      ping(s);
      if (s.prep?.loaded) leader.send({type: "wifiReady", key: s.prep.key});
      showToast(candidates[0].name + " 已接任房主", 3000);
      return;
    }
    clearInterval(s.ping);
    const old = mp.hostId;
    $("wifiVisible").checked = s.visible === true;
    mpTakeoverHost(true);
    for (const p of agreed) {
      const link = mp.conns[p.id] = s.links.get(p.id);
      link.send({type: "wifiClaim", host: old, epoch: mp.hostEpoch, hostNow: mpHostNow()});
    }
    for (const p of humans()) {
      if (p.id !== mp.myId && !mp.conns[p.id]) {
        s.links.get(p.id)?.close();
        mpPlayerLeft(p.id);
      }
    }
    showToast("房主已離線，由你接任房主", 3500);
    if (G.multi) {
      if (duel && mp.phase !== "end") {
        if (!mp.seekerIds.length || !mp.players.some(p => p.role === "hider")) {
          mpEndGame(!!mp.seekerIds.length, "一方已離線", "回到原房間重新分隊。");
        } else duelSendState({...duel.hp});
      } else if (mp.phase !== "end") {
        mpBroadcast({...mpLobbyMsg(), type: "timer", timeLeft: mpCurrentTimeLeft(),
          foundIds: Object.keys(mp.foundIds)});
        mpCheckAllFound();
      }
      return;
    }
    if (!mp.seekerIds.length) mpSetSeekerIds([mp.myId]);
    mpBroadcast(mpLobbyMsg());
    showRoom();
    if (s.gate) {
      if (s.prep?.loaded) s.gate.ready.add(mp.myId);
      advance(s);
    }
  }

  function receiveGuest(link, msg) {
    const id = link.peer;
    if (msg.type === "hello") {
      if (link.admitted || link.retired) return;
      if (room.gate || mp.phase !== "lobby") {
        link.send({type: "reject", reason: "已在準備或遊戲中，請回到房間後再加入。"});
        return;
      }
      mp.conns[id] = link;
      mpHostHello(id, availableName(msg.name), false, msg.avatar);
      link.admitted = mp.players.some(p => p.id === id);
      if (!link.admitted) delete mp.conns[id];
      else link.send({type: "wifiPrivacy", visible: $("wifiVisible").checked});
      return;
    }
    if (!link.admitted) return;
    if (msg.type === "wifiReady") return markReady(room, id, msg.key);
    if (msg.type === "wifiSignal") {
      const target = mp.conns[msg.to];
      if (target?.admitted && target !== link && typeof msg.text === "string" && msg.text.length <= 1800)
        target.send({type: "wifiSignal", from: id, text: msg.text, offer: !!msg.offer});
      return;
    }
    if (mp.phase === "end" && msg.type !== "ping") return;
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
    session.heard = performance.now();
    if (!mp.welcomed) {
      if (msg.type === "reject") {
        leave("加入失敗，" + (msg.reason || "請重新連線。"));
        return;
      }
      if (msg.type !== "welcome" || msg.myId !== mp.myId || msg.roomCode !== mp.roomCode) return;
      const host = mp.hostConn;
      session.links.delete(host.peer);
      host.peer = msg.hostId || HOST;
      session.links.set(host.peer, host);
      mpDispatch(msg, host.peer);
      showRoom();
      ping(session);
      session.ping = setInterval(() => ping(session), 3000);
      return;
    }
    if (msg.type === "welcome" || msg.type === "backToLobby") return;
    if (msg.type === "wifiPrivacy") { session.visible = !!msg.visible; return; }
    if (msg.type === "wifiSignal") return signal(session, msg);
    if (msg.type === "wifiEvict") return leave("準備超過 20 秒，已離開房間。");
    if (msg.type === "wifiHandoff" && msg.key === session.gate?.key) {
      mp.hostConn.close();
      return lostHost(session);
    }
    if (msg.type === "wifiCancel") return cancelGate(session);
    if (mp.phase === "end") {
      if (msg.type === "lobby") session.nextLobby = msg;
      if (msg.type !== "start" && msg.type !== "wifiPrepare") return;
      back();
    }
    if (msg.type === "end" && !G.multi) return;
    if (msg.type === "wifiPrepare") return receiveGate(session, msg);
    if (msg.type === "start") clearGate(session);
    mpDispatch(msg, mp.hostId);
    if (msg.type === "lobby") syncPeers(session);
  }

  function attach(id, channel, isHost, myId, standby = false) {
    const session = room;
    const guest = isHost ? id : myId;
    if (!session || isHost !== mp.isHost || (!standby && !isHost && id !== HOST) ||
        typeof guest !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(guest) ||
        guest === HOST || guest in Object.prototype || session.links.has(id)) {
      channel.close();
      return false;
    }
    const link = {
      peer: id, open: true, admitted: standby,
      send(msg) {
        if (!link.open) return;
        if (!mp.isHost && G.multi) msg = {...msg, wifiRound: mp.lastStart?.round};
        channel.send(msg);
      },
      close() {
        if (!link.open) return;
        link.open = false;
        session.links.delete(link.peer);
        channel.onmessage = channel.onclose = null;
        channel.close();
      }
    };
    session.links.set(id, link);
    channel.onmessage = msg => {
      if (room !== session || !link.open || typeof msg?.type !== "string") return;
      if (mp.isHost) receiveGuest(link, msg);
      else if (mp.hostConn === link) receiveHost(session, msg);
      else if (msg.host === mp.hostId) {
        if (msg.type === "wifiLost" && msg.epoch === mp.hostEpoch) link.lost = msg.epoch;
        if (msg.type === "wifiClaim" && msg.epoch === mp.hostEpoch + 1) link.claim = msg;
        elect(session);
      }
    };
    channel.onclose = () => {
      if (!link.open || room !== session) return;
      link.open = false;
      session.links.delete(link.peer);
      if (mp.isHost && mp.conns[link.peer] === link) {
        delete mp.conns[link.peer];
        if (link.admitted) mpPlayerLeft(link.peer);
        if (mp.phase === "lobby" && !mp.seekerIds.length) {
          mpSetSeekerIds([mp.myId]);
          mpBroadcast(mpLobbyMsg());
          renderMpPlayers();
        }
        advance(session);
      } else if (link === mp.hostConn) lostHost(session);
      else if (session.electing) elect(session);
    };
    if (!isHost && !standby) {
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
      if (!mp.seekerIds.length) mpSetSeekerIds([mp.myId]);
      mpBroadcast(mpLobbyMsg());
    } else if (room.nextLobby) {
      mpDispatch(room.nextLobby, mp.hostId);
      room.nextLobby = null;
    }
    goMenu();
    mpClearRemotes();
    showRoom();
  }

  window.WifiGame = {host: code => enter(code, true), join: code => enter(code, false),
    attach, leave, active, result, back, prepare, preparing, owns: s => room === s};
})();
