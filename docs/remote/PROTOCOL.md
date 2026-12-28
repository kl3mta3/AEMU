# AEMU remote connection, version 1

How a phone app connects to AEMU on a PC, and to an AEMU runner. Written for whoever builds the phone app. `phone-client.js` in this folder is a working reference client in plain JavaScript (WebSocket, WebCrypto, RTCPeerConnection); it runs in a browser, in a WKWebView and in Node, and it was used to test everything described here.

## Words

- **PC**: the AEMU desktop app with Remote control turned on (Settings, Remote control). It is the host.
- **Phone**: the guest.
- **Relay**: a server both sides connect out to when they cannot reach each other. Every AEMU runner has one built in. There is also a public relay.
- **Pairing key**: 32 random bytes the PC makes for one phone. It never passes through a relay.

## 1. Pairing

The PC shows a QR code and the same thing as text. The text is `AEMU1:` followed by base64url (no padding) of this JSON:

```json
{
  "v": 1,
  "id": "16 hex characters, this phone's id",
  "key": "64 hex characters, the pairing key",
  "pc": { "id": "16 hex", "name": "KENNY-PC" },
  "relay": { "kind": "public or private", "url": "wss://host/relay" },
  "always": false,
  "local": [ { "host": "192.168.1.20", "port": 4791 } ]
}
```

- `relay` is `null` when the PC has no relay to offer.
- `always` true means: skip the local and direct tries and use the relay only.
- Store `id`, `key` and the rest in the phone's keychain. The code is valid for 15 minutes and until its first use; after the first successful session the phone stays paired until it is revoked on the PC.
- Do not show `relay.url` to the user when `kind` is `public`.

Every session begins with the PC sending a fresh copy of this information (see `hello` below). Save it each time, because the PC's addresses and relay choice can change.

## 2. Order of connection

1. Unless `always` is true: try each `local` address with a short wait (the reference client uses 1.5 seconds each).
2. Connect to the relay. This also gives the signalling path for step 3.
3. Unless `always` is true: start a direct WebRTC connection, using the relay session to swap the offer and answer. If it is up within 3 seconds, use it. If not, use the relay session now, keep the direct attempt going, and move to it if it comes up.

All three carry the same encrypted session (section 4). A phone may hold a relay session and a direct session at once; each is its own session with its own keys.

## 3. Transports

### 3.1 Local network

WebSocket to `ws://HOST:PORT/remote`. Binary frames only. The first frame the phone sends is the handshake frame from section 4. Plain `ws://` is used because the PC has no certificate; everything inside is encrypted by section 4. On iOS this needs the local-network permission and an App Transport Security exception for local networking.

After 10 failed handshakes from one address the PC refuses that address for 15 minutes.

### 3.2 Relay

WebSocket to the relay URL (`wss://HOST/relay`).

1. Phone sends one text frame: `{"v":1,"role":"guest","room":"ROOM"}`. It may add `"token":"..."`, up to about 12 KB in all. It is the proof of purchase. A runner's relay ignores it. The public relay checks it when its purchase check is on. It is either Apple's signed transaction as it is (the compact JWS from StoreKit 2), or JSON: `{"store":"apple","jws":"..."}` or `{"store":"google","data":"<the purchase's original JSON, unchanged>","signature":"<its signature>"}`. A refusal carries `error` and a `code`: `purchase_missing`, `purchase_expired`, `purchase_wrong`, `purchase_invalid` or `purchase_shared`. `connect()` in the reference client sends `options.token` there, on the relay route only.
   `ROOM` is the lowercase hex of `SHA-256("aemu room v1" || pairing key bytes)`.
2. Relay answers with a text frame: `{"ok":true,"role":"guest","stun":"host:port"}`, or `{"error":"..."}` and closes. `stun` is optional.
   The error `That computer is not connected to this relay right now.` means the PC is off, has Remote control off, or uses another relay.
3. When the PC has joined, the relay sends `{"ready":true}`. This can take up to 15 seconds.
4. From then on the relay passes every frame both ways unchanged. Send the handshake frame from section 4 as binary.

Limits on a runner's relay: 256 KB per frame, a speed cap per link (2 MB a second by default), 4 phones per PC at once, closed after 150 seconds with no frames in either direction, and 60 connection tries a minute per address. The public relay has its own limits of the same kinds. Send a `ping` request (section 5) every 30 to 60 seconds to keep a session open.

A runner's relay only lets a phone in when a PC that is paired with that runner is already waiting under the same room. The phone itself does not need to be paired with the runner to use its relay.

### 3.3 Direct (WebRTC data channel)

Over an established session (normally the relay one):

1. Phone creates an `RTCPeerConnection` with STUN servers: the relay's `stun` value if it gave one, plus any of its own. It creates one ordered data channel (any label) and an offer, and waits for ICE gathering to finish (cap the wait at 3 seconds).
2. Phone calls the request `rtcOffer` with `{"sdp": "...", "stun": ["stun:host:port"]}`.
3. The PC answers `{"type":"answer","sdp":"..."}` (it also waits up to 3 seconds for its own candidates; there is no trickle).
4. When the data channel opens, the phone sends the handshake frame from section 4 on it, as binary. Keep each data channel message under 16 KB; the framing in section 4 already does.

## 4. The encrypted session

Same on every transport. All frames are binary.

**Frame 1, phone to PC, 90 bytes**

| Bytes | Content |
|---|---|
| 1 | `0x01` |
| 8 | the phone id (the 16 hex characters as 8 bytes) |
| 65 | the phone's one-time P-256 public key, uncompressed (starts with `0x04`) |
| 16 | a random nonce |

**Frame 2, PC to phone, 82 bytes**

| Bytes | Content |
|---|---|
| 1 | `0x02` |
| 65 | the PC's one-time P-256 public key, uncompressed |
| 16 | a random nonce |

**Keys**

- `shared` = the 32-byte ECDH result of the two one-time keys.
- 64 bytes = HKDF-SHA-256 with `salt` = the pairing key (32 bytes), input key = `shared`, `info` = the ASCII text `aemu remote v1` followed by the phone's nonce and then the PC's nonce.
- Bytes 0 to 31: the key for frames the phone sends. Bytes 32 to 63: the key for frames the PC sends.

Only someone holding the pairing key gets the same keys, so a successful decrypt proves both sides. A new one-time key pair is made for every session.

**Frames after that**

`0x03` followed by AES-256-GCM output (ciphertext then the 16-byte tag). The 12-byte nonce is 4 zero bytes followed by a 64-bit big-endian counter. Each direction has its own counter, starting at 0 and going up by one per frame. There is no extra authenticated data.

The decrypted content is one byte, `0x01` if more parts of this message follow or `0x00` if this is the last part, followed by a piece of UTF-8 JSON. Join the pieces to get one JSON message. Cut messages into pieces of at most 15,000 bytes. A whole message may be up to 24 MB.

If the PC cannot decrypt the phone's first encrypted frame it closes the connection. The phone should treat a decrypt failure as "this phone is no longer paired".

## 5. Messages

Right after frame 2 the PC sends:

```json
{ "hello": { "pc": {...}, "relay": {...}, "always": false, "local": [...], "version": "0.1.0", "via": "local, relay or direct", "phone": { "id": "...", "name": "..." } } }
```

Then the phone sends requests and the PC answers each one. Requests may overlap; match them by `id`.

```json
{ "id": 1, "op": "state", "body": {} }
{ "id": 1, "ok": true, "result": { } }
{ "id": 1, "ok": false, "status": 403, "error": "A sentence that can be shown to the user" }
```

The phone must send at least one request soon after `hello` (the reference client sends `ping`); the PC closes a session that sends nothing for 20 seconds at the start, and 150 seconds later on.

### Requests only the remote session has

| `op` | `body` | Result |
|---|---|---|
| `ping` | none | `{ "at": time in ms }` |
| `hostInfo` | none | the same connection information as `hello`, plus `folder` |
| `rtcOffer` | `{ sdp, stun }` | `{ type: "answer", sdp }` |
| `hostClone` | `{ repo: "owner/name" }` | `{ path, already }`. Clones into the folder chosen on the PC |
| `hostFiles` | `{ repo, path }` | `{ path, entries: [{ name, folder, size }] }`. `path` is relative to the repository; empty for the top |
| `hostFileRead` | `{ repo, path }` | `{ path, text, size }`. Text files up to 2 MB |
| `hostFileWrite` | `{ repo, path, text }` | `{ path, size }`. Up to 2 MB. Makes missing folders |

Paths may not leave the repository or enter `.git`.

### Everything else

Any other `op` is passed to AEMU exactly as the desktop's own screens call it, with the same `body` and the same result. That covers sessions (`repos`, `repo`, `workflow`, `start`, `runs`, `run`, `cancel`), the schedule (`taskList`, `taskSave`, `taskRun`, `taskStop`, `taskDelete`, `savedList`, `historyList`), repositories on the PC (`gitStatus`, `gitDiff`, `gitCommit`, `gitPush`, `gitPull`, `gitFetch`, `gitCheckout`, `gitMerge`, `gitBranchNew` and the rest of the `git...` family), runners (`runnerList`, `runnerCall`), notifications and settings. Secrets and variables are `vaultList`, `vaultSecretSave`, `vaultSecretDelete`, `vaultVarSave`, `vaultVarDelete` and `vaultEnvCreate`, each with `{ repo, env }` where `env` is empty for the whole repository, plus `name` and `value` where they apply. `ui/app.js`, `ui/schedule.js` and `ui/editor.js` in the desktop app show each call and what it returns. `ui/vault.js` shows the secrets calls.

These are refused with status 403, because they open a window on the PC, change its sign-in, or reveal secrets: `setupStart`, `resetApp`, `loginStart`, `loginWeb`, `loginToken`, `loginDevice`, `devicePoll`, `logout`, `answer`, `gitLocate`, `gitClone` (use `hostClone`), `gitOpen`, `reveal`, `open`, `settingsPickFolder`, `settingsPickEditor`, `scriptPick`, `savedExport`, `savedImport`, `runnerSecret`, `runnerSecretShow`, `runnerSecretPending`, and every `host...` request not listed above.

## 6. Talking to a runner without a PC

A phone can also pair with a runner directly, the same way a second computer does: the user clicks **Add a device** on a paired AEMU, and types the key into the phone.

- `POST {runner}/pair` with `{"key":"THE KEY","name":"My iPhone"}` returns `{"token":"...","runner":"id","name":"...","owner":false}`. Keep the token in the keychain.
- `POST {runner}/api/{op}` with header `Authorization: Bearer TOKEN` and a JSON body.

Requests a runner accepts: `about`, `monitor`, `state`, `taskList`, `taskSave`, `taskDelete`, `taskCopy`, `taskRun`, `taskStop`, `savedList`, `notifyList`, `notifySave`, `notifyDelete`, `notifyTest`, `historyList`, `statsList`, `settingsGet`, `settingsSet`, `deviceList`, `deviceForget`, `jobStart`, `jobStatus`, `jobStop`, `cacheInfo`, `cacheClear`, `repoList`, `repoClone` (`{ repo }`, clones to the runner), and the repository family on the runner's own copies: `gitStatus`, `gitDiff`, `gitHistory`, `gitCommitDiff`, `gitCommit`, `gitUndo`, `gitPush`, `gitPull`, `gitFetch`, `gitCheckout`, `gitUnstash`, `gitBranchNew`, `gitBranchRename`, `gitBranchDelete`, `gitMerge`, `gitCompare`, `gitDiscard`, `gitAbort`, `gitRevert`, `gitBranchAt`, `gitTag`, `gitCheckoutCommit`, `gitCherryPick`, `gitReset`.

A device added with a key cannot add or revoke devices, change the secret, lift blocks, or switch the relay. Wrong keys are rate limited per address, and repeat offenders are blocked.

### Video relay for live screens

A live screen is a separate WebRTC connection between the viewer and GitHub's machine. When no direct path exists it needs a relay (TURN). Only the viewer needs it; the machine does not.

- Ask a runner: `POST {runner}/api/turnPass` returns `{ "urls": ["turn:host:3479?transport=udp"], "username": "...", "credential": "...", "minutes": 45 }`, or status 409 when the runner has no video relay or it is turned off.
- Through a PC, or with the engine on the phone: the request `runnerTurn` asks each paired runner in turn and returns `{ "servers": [ { urls, username, credential, runner } ] }`, empty when none offers one.
- Add those servers to `iceServers` when creating the viewer's `RTCPeerConnection`, before making the offer, so the relay addresses are in the offer. `liveOffer()` in `ui/app.js` does this.
- A pass stops working after 45 minutes, and at once if the owner turns the video relay off.

### Console

`run` with `{ repo, id }` returns the run's jobs, each with `id`, `name`, `status`, `conclusion`, `runner`, `started`, `ended`, `url` and `steps` (`name`, `number`, `status`, `conclusion`, `started`, `ended`). `jobLog` with `{ repo, job }` returns `{ ready: false }` while the job is running, and `{ ready: true, text, cut, size }` once GitHub has released its console text. `ui/console.js` shows both.

## 7. What has and has not been tested

Tested with the reference client against the desktop app and a runner on one machine: pairing code, local connection, relay connection, direct connection, requests, large messages in both directions, file read and write, clone, refused requests, wrong key, unknown phone, revoke cutting open sessions, relay switched off.

Not tested: a real phone; two different networks (so real NAT traversal through STUN is unproven); the public relay on the internet; iOS background behaviour.
