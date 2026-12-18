'use strict';
/**
 * 极简 MQTT 3.1.1 over WebSocket 客户端（零依赖）。
 * 只实现联机中继用到的能力：CONNECT（含 Last Will）、SUBSCRIBE / UNSUBSCRIBE、
 * PUBLISH QoS 0、PING，以及断线后的自动重连与重订阅。
 */
(function (SB) {
  const CONNECT_TIMEOUT_MS = 6000;
  const SUB_TIMEOUT_MS = 5000;
  const RECONNECT_MIN_MS = 1000;
  const RECONNECT_MAX_MS = 8000;
  const PING_RATIO = 0.45;

  function utf8Encode(str) {
    return new TextEncoder().encode(String(str));
  }

  function utf8Decode(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function concatBytes(parts) {
    let len = 0;
    for (let i = 0; i < parts.length; i++) len += parts[i].length;
    const out = new Uint8Array(len);
    let off = 0;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], off);
      off += parts[i].length;
    }
    return out;
  }

  function varint(n) {
    const out = [];
    let v = n;
    do {
      let b = v % 128;
      v = Math.floor(v / 128);
      if (v > 0) b |= 128;
      out.push(b);
    } while (v > 0);
    return new Uint8Array(out);
  }

  function field(str) {
    const b = utf8Encode(str);
    const head = new Uint8Array(2);
    head[0] = (b.length >>> 8) & 0xff;
    head[1] = b.length & 0xff;
    return concatBytes([head, b]);
  }

  function packet(header, parts) {
    const body = concatBytes(parts);
    return concatBytes([new Uint8Array([header]), varint(body.length), body]);
  }

  function connectPacket(o) {
    const flags = 0x02 | (o.will ? 0x04 : 0); // cleanSession + 可选 will(QoS0, 不 retain)
    const ka = o.keepalive || 30;
    const parts = [
      field('MQTT'),
      new Uint8Array([4, flags, (ka >>> 8) & 0xff, ka & 0xff]),
      field(o.clientId)
    ];
    if (o.will) {
      parts.push(field(o.will.topic));
      parts.push(field(o.will.payload));
    }
    return packet(0x10, parts);
  }

  function subscribePacket(pid, topic) {
    return packet(0x82, [new Uint8Array([(pid >>> 8) & 0xff, pid & 0xff]), field(topic), new Uint8Array([0])]);
  }

  function unsubscribePacket(pid, topic) {
    return packet(0xA2, [new Uint8Array([(pid >>> 8) & 0xff, pid & 0xff]), field(topic)]);
  }

  function publishPacket(topic, payload, retain) {
    return packet(0x30 | (retain ? 1 : 0), [field(topic), utf8Encode(payload == null ? '' : payload)]);
  }

  function createClient(opts) {
    opts = opts || {};
    const urls = (opts.urls && opts.urls.length) ? opts.urls.slice() : [opts.url || 'wss://broker.emqx.io:8084/mqtt'];
    const keepalive = opts.keepalive || 30;
    const clientId = opts.clientId;
    const topicSet = new Set();
    const subWaiters = new Map();
    let resubPending = new Set();
    let ws = null;
    let connected = false;
    let destroyed = false;
    let hadConnected = false;
    let pendingConnectCb = false;
    let failCount = 0;
    let urlIndex = 0;
    let pidSeq = 0;
    let rx = new Uint8Array(0);
    let reconnectTimer = null;
    let connectTimer = null;
    let pingTimer = null;

    function nextPid() {
      pidSeq = (pidSeq % 65535) + 1;
      return pidSeq;
    }

    function sendRaw(bytes) {
      if (!ws || ws.readyState !== 1) return false;
      try {
        ws.send(bytes);
        return true;
      } catch (e) {
        return false;
      }
    }

    function stopPing() {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    }

    function startPing() {
      stopPing();
      const every = Math.max(3000, Math.round(keepalive * 1000 * PING_RATIO));
      pingTimer = setInterval(() => {
        if (connected) sendRaw(new Uint8Array([0xC0, 0x00]));
      }, every);
    }

    function fireConnected() {
      if (!pendingConnectCb) return;
      pendingConnectCb = false;
      const reconnected = hadConnected;
      hadConnected = true;
      if (opts.onConnect) opts.onConnect({ reconnected });
    }

    function maybeFireOnConnect() {
      if (pendingConnectCb && resubPending.size === 0) fireConnected();
    }

    function onConnected() {
      connected = true;
      failCount = 0;
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      startPing();
      resubPending = new Set();
      topicSet.forEach((topic) => {
        const id = nextPid();
        resubPending.add(id);
        sendRaw(subscribePacket(id, topic));
      });
      pendingConnectCb = true;
      if (resubPending.size === 0) fireConnected();
    }

    function dispatch(header, body) {
      const type = header & 0xf0;
      if (type === 0x20) { // CONNACK
        const rc = body.length >= 2 ? body[1] : 1;
        if (rc !== 0) {
          if (ws) { try { ws.close(); } catch (e) { /* ignore */ } }
          return;
        }
        onConnected();
      } else if (type === 0x30) { // PUBLISH
        if (body.length < 2) return;
        const qos = (header >> 1) & 0x03;
        const tlen = (body[0] << 8) | body[1];
        if (body.length < 2 + tlen) return;
        const topic = utf8Decode(body.subarray(2, 2 + tlen));
        let idx = 2 + tlen;
        if (qos > 0) idx += 2;
        const payload = utf8Decode(body.subarray(idx));
        if (opts.onMessage) opts.onMessage(topic, payload, !!(header & 0x01));
      } else if (type === 0x90) { // SUBACK
        if (body.length < 3) return;
        const pid = (body[0] << 8) | body[1];
        const waiter = subWaiters.get(pid);
        if (waiter) {
          subWaiters.delete(pid);
          clearTimeout(waiter.timer);
          waiter.resolve(body[2] !== 0x80);
        }
        resubPending.delete(pid);
        maybeFireOnConnect();
      }
    }

    function handleData(data) {
      let chunk = null;
      if (data instanceof Uint8Array) chunk = data;
      else if (data instanceof ArrayBuffer) chunk = new Uint8Array(data);
      else if (data && data.buffer instanceof ArrayBuffer) chunk = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      else if (typeof data === 'string') chunk = utf8Encode(data);
      if (!chunk) return;
      rx = rx.length ? concatBytes([rx, chunk]) : chunk.slice();
      let off = 0;
      while (rx.length - off >= 2) {
        let mult = 1;
        let len = 0;
        let i = off + 1;
        let byte;
        let valid = true;
        do {
          if (i >= rx.length) { valid = false; break; }
          byte = rx[i++];
          len += (byte & 127) * mult;
          mult *= 128;
          if (mult > 128 * 128 * 128 * 128) { valid = false; break; }
        } while (byte & 128);
        if (!valid) return;
        const total = (i - off) + len;
        if (rx.length - off < total) break;
        const header = rx[off];
        const body = rx.subarray(i, off + total);
        off += total;
        dispatch(header, body);
      }
      if (off > 0) rx = rx.slice(off);
    }

    function scheduleReconnect() {
      if (destroyed || reconnectTimer) return;
      const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * Math.pow(2, Math.min(Math.max(failCount - 1, 0), 3)));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        open();
      }, delay);
    }

    function open() {
      if (destroyed || ws) return;
      const url = urls[urlIndex % urls.length];
      let sock;
      try {
        sock = new WebSocket(url, 'mqtt');
        sock.binaryType = 'arraybuffer';
      } catch (e) {
        urlIndex++;
        failCount++;
        scheduleReconnect();
        return;
      }
      ws = sock;
      connected = false;
      rx = new Uint8Array(0);
      let down = false;

      function onDown() {
        if (down || ws !== sock) { down = true; return; }
        down = true;
        ws = null;
        const wasConnected = connected;
        connected = false;
        if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
        stopPing();
        subWaiters.forEach((w) => { clearTimeout(w.timer); w.resolve(false); });
        subWaiters.clear();
        resubPending.clear();
        pendingConnectCb = false;
        if (opts.onDisconnect) opts.onDisconnect({ wasConnected });
        if (!destroyed) {
          if (!wasConnected && !hadConnected) urlIndex++;
          failCount++;
          scheduleReconnect();
        }
      }

      sock.onopen = () => {
        if (ws !== sock) return;
        if (!sendRaw(connectPacket({ clientId, keepalive, will: opts.will }))) { onDown(); return; }
        connectTimer = setTimeout(() => {
          if (ws === sock && !connected) {
            try { sock.close(); } catch (e) { /* ignore */ }
            onDown();
          }
        }, CONNECT_TIMEOUT_MS);
      };
      sock.onmessage = (ev) => {
        if (ws !== sock) return;
        handleData(ev.data);
      };
      sock.onerror = () => { /* 浏览器随后会触发 onclose */ };
      sock.onclose = () => { onDown(); };
    }

    function subscribe(topic) {
      topicSet.add(topic);
      return new Promise((resolve) => {
        if (destroyed || !connected) { resolve(false); return; }
        const id = nextPid();
        const waiter = { resolve, timer: null };
        waiter.timer = setTimeout(() => {
          if (subWaiters.get(id) === waiter) {
            subWaiters.delete(id);
            resolve(false);
          }
        }, SUB_TIMEOUT_MS);
        subWaiters.set(id, waiter);
        if (!sendRaw(subscribePacket(id, topic))) {
          clearTimeout(waiter.timer);
          subWaiters.delete(id);
          resolve(false);
        }
      });
    }

    function unsubscribe(topic) {
      topicSet.delete(topic);
      if (connected) sendRaw(unsubscribePacket(nextPid(), topic));
    }

    function publish(topic, payload, retain) {
      if (!connected) return false;
      return sendRaw(publishPacket(topic, payload, !!retain));
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      connected = false;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      stopPing();
      subWaiters.forEach((w) => { clearTimeout(w.timer); w.resolve(false); });
      subWaiters.clear();
      const sock = ws;
      ws = null;
      if (sock) {
        try { sendRawDisconnect(sock); } catch (e) { /* ignore */ }
        try { sock.close(); } catch (e) { /* ignore */ }
      }
    }

    function sendRawDisconnect(sock) {
      if (sock.readyState === 1) sock.send(new Uint8Array([0xE0, 0x00]));
    }

    open();

    return {
      clientId,
      subscribe,
      unsubscribe,
      publish,
      destroy,
      get connected() { return connected; }
    };
  }

  Object.assign(SB, { MQTT: { createClient, DEFAULT_URLS: ['wss://broker.emqx.io:8084/mqtt'] } });
})(window.SB = window.SB || {});
