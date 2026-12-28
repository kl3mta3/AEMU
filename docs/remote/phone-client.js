const text = new TextEncoder();
const untext = new TextDecoder();
const CHUNK = 15000;

const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = given => new Uint8Array(given.match(/.{2}/g).map(pair => parseInt(pair, 16)));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};

export function readCode(code) {
  const body = code.trim().replace(/^AEMU1:/, '').replace(/-/g, '+').replace(/_/g, '/');
  const found = JSON.parse(untext.decode(Uint8Array.from(atob(body), char => char.charCodeAt(0))));
  if (found.v !== 1 || !found.id || !found.key) throw new Error('That is not an AEMU pairing code');
  return found;
}

export async function roomOf(keyHex) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', join(text.encode('aemu room v1'), unhex(keyHex)))));
}

export class Session {
  constructor(pairing, send, via) {
    this.pairing = pairing;
    this.send = send;
    this.via = via;
    this.waiting = new Map();
    this.next = 1;
    this.parts = [];
    this.sent = 0;
    this.got = 0;
    this.hello = null;
    this.closed = false;
    this.ready = new Promise((ok, bad) => { this.readyOk = ok; this.readyBad = bad; });
    this.queue = Promise.resolve();
  }

  async start() {
    this.pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const mine = new Uint8Array(await crypto.subtle.exportKey('raw', this.pair.publicKey));
    this.nonce = crypto.getRandomValues(new Uint8Array(16));
    this.send(join(new Uint8Array([1]), unhex(this.pairing.id), mine, this.nonce));
    return this.ready;
  }

  feed(frame) {
    this.queue = this.queue.then(() => this.take(new Uint8Array(frame))).catch(error => this.fail(error));
  }

  async take(frame) {
    if (!this.toHost) {
      if (frame.length !== 82 || frame[0] !== 2) throw new Error('The PC answered in a way this app does not understand');
      const theirs = await crypto.subtle.importKey('raw', frame.slice(1, 66), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, this.pair.privateKey, 256);
      const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
      const info = join(text.encode('aemu remote v1'), this.nonce, frame.slice(66, 82));
      const keys = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: unhex(this.pairing.key), info }, base, 512));
      this.toHost = await crypto.subtle.importKey('raw', keys.slice(0, 32), 'AES-GCM', false, ['encrypt']);
      this.fromHost = await crypto.subtle.importKey('raw', keys.slice(32), 'AES-GCM', false, ['decrypt']);
      return;
    }
    if (frame[0] !== 3) throw new Error('Unexpected data from the PC');
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: this.count(this.got++) }, this.fromHost, frame.slice(1)).catch(() => {
      throw new Error('This phone is no longer paired with that PC');
    }));
    this.parts.push(plain.slice(1));
    if (plain[0] === 1) return;
    const message = JSON.parse(untext.decode(join(...this.parts)));
    this.parts = [];
    if (message.hello) {
      this.hello = message.hello;
      this.call('ping').then(() => this.readyOk(this.hello), error => this.fail(error));
      return;
    }
    const waiter = this.waiting.get(message.id);
    if (!waiter) return;
    this.waiting.delete(message.id);
    if (message.ok) waiter.ok(message.result);
    else waiter.bad(Object.assign(new Error(message.error || 'The PC refused that'), { status: message.status }));
  }

  count(value) {
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setBigUint64(4, BigInt(value));
    return iv;
  }

  call(op, body) {
    if (this.closed) return Promise.reject(new Error('The connection to the PC is closed'));
    const id = this.next++;
    const answer = new Promise((ok, bad) => this.waiting.set(id, { ok, bad }));
    const bytes = text.encode(JSON.stringify({ id, op, body: body || {} }));
    this.outbox = (this.outbox || Promise.resolve()).then(async () => {
      for (let at = 0; at < bytes.length || at === 0; at += CHUNK) {
        const part = bytes.slice(at, at + CHUNK);
        const more = at + CHUNK < bytes.length ? 1 : 0;
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: this.count(this.sent++) }, this.toHost, join(new Uint8Array([more]), part)));
        this.send(join(new Uint8Array([3]), sealed));
      }
    });
    return answer;
  }

  fail(error) {
    if (this.closed) return;
    this.closed = true;
    this.readyBad(error);
    for (const waiter of this.waiting.values()) waiter.bad(error);
    this.waiting.clear();
  }
}

function socket(url) {
  return new Promise((ok, bad) => {
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ok(ws);
    ws.onerror = () => bad(new Error(`Could not connect to ${url.split('/')[2]}`));
  });
}

export async function connectLocal(pairing, host, port) {
  const ws = await socket(`ws://${host.includes(':') ? `[${host}]` : host}:${port}/remote`);
  const session = new Session(pairing, bytes => ws.send(bytes), 'local');
  ws.onmessage = event => session.feed(event.data);
  ws.onclose = () => session.fail(new Error('The connection to the PC closed'));
  session.close = () => ws.close();
  await session.start();
  return session;
}

export async function connectRelay(pairing, url, token) {
  const ws = await socket(url);
  const said = [];
  let waiter = null;
  ws.onmessage = event => { if (waiter) { const take = waiter; waiter = null; take(event.data); } else said.push(event.data); };
  const next = () => said.length ? Promise.resolve(said.shift()) : new Promise((ok, bad) => { waiter = ok; setTimeout(() => bad(new Error('The relay did not answer in time')), 20000); });
  const hello = { v: 1, role: 'guest', room: await roomOf(pairing.key) };
  if (token) hello.token = token;
  ws.send(JSON.stringify(hello));
  const first = JSON.parse(await next());
  if (first.error) { ws.close(); throw Object.assign(new Error(first.error), { code: first.code || '' }); }
  const second = JSON.parse(await next());
  if (!second.ready) { ws.close(); throw Object.assign(new Error(second.error || 'The PC did not answer through the relay'), { code: second.code || '' }); }
  const session = new Session(pairing, bytes => ws.send(bytes), 'relay');
  session.stun = first.stun ? [`stun:${first.stun}`] : [];
  ws.onmessage = event => { if (typeof event.data !== 'string') session.feed(event.data); };
  ws.onclose = () => session.fail(new Error('The connection through the relay closed'));
  session.close = () => ws.close();
  await session.start();
  return session;
}

export async function connectDirect(pairing, through, stun) {
  const servers = [...new Set([...(through.stun || []), ...(stun || [])])];
  const peer = new RTCPeerConnection({ iceServers: servers.length ? [{ urls: servers }] : [] });
  const channel = peer.createDataChannel('aemu', { ordered: true });
  channel.binaryType = 'arraybuffer';
  const session = new Session(pairing, bytes => channel.send(bytes), 'direct');
  channel.onmessage = event => session.feed(event.data);
  channel.onclose = () => session.fail(new Error('The direct connection closed'));
  session.close = () => peer.close();
  const opened = new Promise((ok, bad) => {
    channel.onopen = ok;
    peer.onconnectionstatechange = () => { if (['failed', 'closed'].includes(peer.connectionState)) bad(new Error('A direct connection could not be made')); };
    setTimeout(() => bad(new Error('A direct connection could not be made')), 20000);
  });
  await peer.setLocalDescription(await peer.createOffer());
  await new Promise(done => {
    if (peer.iceGatheringState === 'complete') return done();
    peer.onicegatheringstatechange = () => { if (peer.iceGatheringState === 'complete') done(); };
    setTimeout(done, 3000);
  });
  const answer = await through.call('rtcOffer', { sdp: peer.localDescription.sdp, stun: servers });
  await peer.setRemoteDescription(answer);
  try {
    await opened;
    await session.start();
  } catch (error) {
    peer.close();
    throw error;
  }
  return session;
}

export async function connect(pairing, options = {}) {
  const info = options.info || pairing;
  const relay = info.relay && info.relay.url;
  const tried = [];
  if (!(info.always && relay)) {
    for (const place of info.local || []) {
      try {
        return await Promise.race([connectLocal(pairing, place.host, place.port), new Promise((_, bad) => setTimeout(() => bad(new Error('No answer on the local network')), options.localWait || 1500))]);
      } catch (error) {
        tried.push(`local ${place.host}: ${error.message}`);
      }
    }
  }
  if (!relay) throw new Error(`The PC could not be reached. ${tried.join('; ')}`);
  const through = await connectRelay(pairing, relay, options.token);
  if (info.always || typeof RTCPeerConnection === 'undefined') return through;
  through.upgrade = connectDirect(pairing, through, options.stun).catch(() => null);
  const fast = await Promise.race([through.upgrade, new Promise(done => setTimeout(() => done(null), options.directWait || 3000))]);
  return fast || through;
}
