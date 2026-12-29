import dgram from "node:dgram";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import https from "node:https";

const WAIT = 20000;
const rows = [];
let failed = false;

function note(target, step, result, detail) {
  rows.push({ target, step, result, detail });
  const mark = result === "ok" ? "OK  " : result === "note" ? "NOTE" : "FAIL";
  console.log(`${mark}  ${target}: ${step}${detail ? " - " + detail : ""}`);
  if (result === "fail") failed = true;
}

function clean(address) {
  let given = (address || "").trim().replace(/\/+$/, "");
  if (!given) return "";
  if (!/^https?:\/\//i.test(given)) given = "https://" + given;
  return given;
}

function hidden(text, secrets) {
  let shown = String(text);
  for (const one of secrets) {
    if (one) shown = shown.split(one).join("(hidden)");
  }
  return shown;
}

function open(address, hello) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const socket = new WebSocket(address.replace(/^http/i, "ws") + "/relay");
    socket.binaryType = "arraybuffer";
    const waiting = [];
    const held = [];
    let shut = false;
    const timer = setTimeout(() => {
      reject(new Error("no answer in " + WAIT / 1000 + " seconds"));
      try {
        socket.close();
      } catch (error) {}
    }, WAIT);
    const link = {
      socket,
      took: 0,
      next(limit = WAIT) {
        if (held.length) return Promise.resolve(held.shift());
        if (shut) return Promise.reject(new Error("the connection closed"));
        return new Promise((give, drop) => {
          const stop = setTimeout(() => drop(new Error("nothing arrived in " + limit / 1000 + " seconds")), limit);
          waiting.push((found) => {
            clearTimeout(stop);
            if (found === null) drop(new Error("the connection closed"));
            else give(found);
          });
        });
      },
      close() {
        try {
          socket.close();
        } catch (error) {}
      },
    };
    socket.addEventListener("open", () => {
      clearTimeout(timer);
      link.took = Date.now() - started;
      socket.send(JSON.stringify(hello));
      resolve(link);
    });
    socket.addEventListener("message", (event) => {
      const waiter = waiting.shift();
      if (waiter) waiter(event.data);
      else held.push(event.data);
    });
    socket.addEventListener("close", () => {
      shut = true;
      while (waiting.length) waiting.shift()(null);
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("the connection was refused or dropped before it opened"));
    });
  });
}

function reason(address) {
  return new Promise((resolve) => {
    let target;
    try {
      target = new URL(address + "/relay");
    } catch (error) {
      return resolve("");
    }
    const asked = (target.protocol === "http:" ? http : https).request(target, {
      headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64") },
      timeout: WAIT,
    });
    asked.on("upgrade", (found, socket) => {
      socket.destroy();
      resolve("");
    });
    asked.on("response", (found) => {
      let body = "";
      found.on("data", (part) => {
        if (body.length < 2000) body += part;
      });
      found.on("end", () => {
        let said = "";
        try {
          said = JSON.parse(body).error || "";
        } catch (error) {}
        const server = String(found.headers.server || "");
        resolve("the server answered " + found.statusCode + (said ? ": " + said : server ? " (from " + server + ", so most likely a proxy in front of it, not AEMU)" : ""));
      });
    });
    asked.on("timeout", () => {
      asked.destroy();
      resolve("no answer to the connection request");
    });
    asked.on("error", (error) => resolve(error.message));
    asked.end();
  });
}

async function explained(error, address) {
  if (!/refused or dropped/.test(error.message)) return error.message;
  const why = await reason(address);
  return why ? error.message + "; " + why : error.message;
}

async function answer(link) {
  const got = await link.next();
  if (typeof got !== "string") throw new Error("the first answer was not text");
  return JSON.parse(got);
}

function stun(where) {
  return new Promise((resolve) => {
    const cut = where.lastIndexOf(":");
    const host = where.slice(0, cut).replace(/^\[|\]$/g, "");
    const port = Number(where.slice(cut + 1));
    const socket = dgram.createSocket("udp4");
    const id = crypto.randomBytes(12);
    const ask = Buffer.concat([Buffer.from([0x00, 0x01, 0x00, 0x00, 0x21, 0x12, 0xa4, 0x42]), id]);
    let tries = 0;
    let done = false;
    const started = Date.now();
    const finish = (result) => {
      if (done) return;
      done = true;
      clearInterval(again);
      try {
        socket.close();
      } catch (error) {}
      resolve(result);
    };
    const send = () => {
      tries += 1;
      if (tries > 4) return finish({ ok: false, why: "no answer over UDP" });
      socket.send(ask, port, host, (error) => {
        if (error) finish({ ok: false, why: "the name could not be looked up or UDP could not be sent" });
      });
    };
    const again = setInterval(send, 1500);
    socket.on("error", () => finish({ ok: false, why: "UDP could not be used on this machine" }));
    socket.on("message", (reply) => {
      if (reply.length >= 32 && reply[0] === 0x01 && reply[1] === 0x01 && reply.subarray(8, 20).equals(id)) {
        finish({ ok: true, took: Date.now() - started });
      }
    });
    send();
  });
}

async function health(target, address, secrets) {
  const started = Date.now();
  try {
    const found = await fetch(address + "/health", { signal: AbortSignal.timeout(WAIT) });
    if (!found.ok) {
      note(target, "Reach it over HTTPS", "fail", "it answered with status " + found.status);
      return false;
    }
    note(target, "Reach it over HTTPS", "ok", Date.now() - started + " ms");
    return true;
  } catch (error) {
    note(target, "Reach it over HTTPS", "fail", hidden((error.cause && error.cause.message) || error.message, secrets));
    return false;
  }
}

async function asPhoneOnly(target, address, secrets) {
  const room = crypto.randomBytes(32).toString("hex");
  try {
    const guest = await open(address, { v: 1, role: "guest", room, token: "" });
    const said = await answer(guest);
    guest.close();
    if (said.error && /not connected/i.test(said.error)) {
      note(target, "Ask for a computer, as a phone does", "ok", "the relay answered in " + guest.took + " ms that no computer is waiting, which is right for a made-up name");
      return true;
    }
    if (said.code) {
      note(target, "Ask for a computer, as a phone does", "note", "the relay answered, and asks for proof of purchase first (" + said.code + ")");
      return true;
    }
    note(target, "Ask for a computer, as a phone does", "fail", hidden(said.error || "an answer that was not expected", secrets));
  } catch (error) {
    note(target, "Ask for a computer, as a phone does", "fail", hidden(await explained(error, address), secrets));
  }
  return false;
}

async function roundTrip(target, address, token, secrets) {
  const room = crypto.randomBytes(32).toString("hex");
  const links = [];
  let where = "";
  try {
    const host = await open(address, { v: 1, role: "host", room, token });
    links.push(host);
    const hosted = await answer(host);
    if (!hosted.ok) {
      note(target, "Wait as a computer", "fail", hidden(hosted.error || "refused", secrets));
      return "";
    }
    where = hosted.stun || "";
    note(target, "Wait as a computer", "ok", host.took + " ms to connect");

    const guest = await open(address, { v: 1, role: "guest", room, token: "" });
    links.push(guest);
    const joined = await answer(guest);
    if (!joined.ok) {
      if (joined.code) {
        note(target, "Join as a phone", "note", "the relay answered, and asks for proof of purchase before it links a phone (" + joined.code + "). A test cannot show one, so the link itself was not tried");
        return where;
      }
      note(target, "Join as a phone", "fail", hidden(joined.error || "refused", secrets));
      return where;
    }
    note(target, "Join as a phone", "ok", guest.took + " ms to connect");

    const told = JSON.parse(await host.next());
    if (!told.join) {
      note(target, "Link the phone to the computer", "fail", "the computer was not told a phone had joined");
      return where;
    }
    const other = await open(address, { v: 1, role: "host", room, token, link: told.join });
    links.push(other);
    const first = JSON.parse(await guest.next());
    const second = JSON.parse(await other.next());
    if (!first.ready || !second.ready) {
      note(target, "Link the phone to the computer", "fail", hidden(first.error || second.error || "the link did not open", secrets));
      return where;
    }
    note(target, "Link the phone to the computer", "ok", "");

    const times = [];
    for (let count = 0; count < 20; count += 1) {
      const sent = crypto.randomBytes(64);
      const started = performance.now();
      guest.socket.send(sent);
      const got = Buffer.from(await other.next());
      if (!got.equals(sent)) throw new Error("a message arrived changed");
      other.socket.send(got);
      const back = Buffer.from(await guest.next());
      if (!back.equals(sent)) throw new Error("a reply arrived changed");
      times.push(performance.now() - started);
    }
    times.sort((a, b) => a - b);
    note(target, "Pass messages both ways", "ok", "20 there and back, middle " + times[10].toFixed(0) + " ms, slowest " + times[19].toFixed(0) + " ms");

    const large = crypto.randomBytes(128 * 1024);
    const began = performance.now();
    for (let count = 0; count < 8; count += 1) {
      other.socket.send(large);
      const got = Buffer.from(await guest.next());
      if (got.length !== large.length) throw new Error("a large message arrived the wrong size");
    }
    const seconds = (performance.now() - began) / 1000;
    note(target, "Pass 1 MB from the computer to the phone", "ok", seconds.toFixed(2) + " seconds, about " + (8 / seconds).toFixed(1) + " megabits a second");
  } catch (error) {
    note(target, "Use the link", "fail", hidden(await explained(error, address), secrets));
  } finally {
    for (const one of links) one.close();
  }
  return where;
}

async function direct(target, where, address, secrets) {
  let named = where;
  if (!named) {
    try {
      named = new URL(address).hostname + ":3478";
    } catch (error) {
      return;
    }
  }
  const found = await stun(named);
  if (found.ok) {
    note(target, "Direct-connection check over UDP", "ok", found.took + " ms");
  } else {
    note(target, "Direct-connection check over UDP", "note", hidden(found.why, secrets) + ". The relay still works without it; phones just cannot try a direct connection through this server");
  }
}

async function main() {
  const relay = clean(process.env.RELAY_URL);
  const relayKey = (process.env.RELAY_KEY || "").trim();
  const runner = clean(process.env.RUNNER_URL);
  const runnerToken = (process.env.RUNNER_TOKEN || "").trim();
  const secrets = [relay, runner, relayKey, runnerToken];
  for (const address of [relay, runner]) {
    try {
      if (address) secrets.push(new URL(address).hostname);
    } catch (error) {}
  }

  console.log(`Testing from ${os.type()} ${os.release()} (${os.arch()}), Node ${process.version}`);
  if (typeof WebSocket === "undefined") {
    console.log("This test needs Node 22 or later.");
    process.exit(1);
  }
  if (!relay && !runner) {
    console.log("Nothing to test: neither a relay address nor a runner address was given.");
    process.exit(1);
  }

  if (relay) {
    const target = "Public relay";
    if (await health(target, relay, secrets)) {
      const where = await roundTrip(target, relay, relayKey, secrets);
      await direct(target, where, relay, secrets);
    }
  } else {
    note("Public relay", "Skipped", "note", "no address was given");
  }

  if (runner) {
    const target = "Runner";
    if (await health(target, runner, secrets)) {
      let where = "";
      if (runnerToken) {
        where = await roundTrip(target, runner, runnerToken, secrets);
      } else {
        await asPhoneOnly(target, runner, secrets);
      }
      await direct(target, where, runner, secrets);
    }
  } else {
    note("Runner", "Skipped", "note", "no address was given");
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    const words = { ok: "Passed", note: "Note", fail: "Failed" };
    const lines = [`### Connection test from ${os.type()} (${os.arch()})`, "", "| Server | Step | Result | Detail |", "|---|---|---|---|"];
    for (const row of rows) lines.push(`| ${row.target} | ${row.step} | ${words[row.result]} | ${row.detail.replace(/\|/g, "/")} |`);
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
  process.exit(failed ? 1 : 0);
}

main();
