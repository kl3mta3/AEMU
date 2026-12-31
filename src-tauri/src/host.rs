use crate::core::{fail, random_hex, text, Core, Fail, Res};
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, Notify};

pub const PUBLIC_RELAY: &str = "https://relay.aemu.app";
const DEFAULT_PORT: u16 = 4791;
const INVITE_MINUTES: i64 = 15;
const CHUNK: usize = 15_000;
const MAX_MESSAGE: usize = 24 * 1024 * 1024;
const MAX_FILE: u64 = 2 * 1024 * 1024;
const FALLBACK_STUN: [&str; 2] = ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"];
const BLOCKED: [&str; 33] = [
    "setupStart", "resetApp", "loginStart", "loginWeb", "loginToken", "loginDevice", "devicePoll", "logout", "answer", "gitLocate", "gitClone", "gitPublish", "gitOpen", "reveal", "open", "settingsPickFolder",
    "settingsPickEditor", "scriptPick", "savedExport", "savedImport", "taskExport", "taskImport", "runnerSecret", "runnerSecretShow", "runnerSecretPending",
    "hookKeyCreate", "hookKeyUpdate", "hookKeyRevoke", "hookKeyPut", "hookKeyDrop", "hookSet", "ntfyPublish", "ntfyTopic",
];

pub struct Pipe {
    pub tx: mpsc::Sender<Vec<u8>>,
    pub rx: mpsc::Receiver<Vec<u8>>,
}

struct Live {
    phone: String,
    via: String,
    since: i64,
}

struct Host {
    core: Arc<Core>,
    wake: Notify,
    relays: Mutex<HashMap<String, String>>,
    stun: Mutex<Vec<String>>,
    live: Mutex<HashMap<u64, Live>>,
    serial: std::sync::atomic::AtomicU64,
    cut: Mutex<HashMap<String, Arc<Notify>>>,
    misses: Mutex<HashMap<IpAddr, (u32, Option<Instant>)>>,
    listening: Mutex<Option<u16>>,
    peers: Mutex<Vec<Arc<webrtc::peer_connection::RTCPeerConnection>>>,
}

static HOST: OnceLock<Arc<Host>> = OnceLock::new();

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn unhex(given: &str) -> Option<Vec<u8>> {
    if given.len() % 2 != 0 {
        return None;
    }
    (0..given.len()).step_by(2).map(|at| u8::from_str_radix(given.get(at..at + 2)?, 16).ok()).collect()
}

pub fn room_of(key: &[u8]) -> String {
    let mut hash = Sha256::new();
    hash.update(b"aemu room v1");
    hash.update(key);
    hex(&hash.finalize())
}

fn setting_bool(core: &Core, name: &str) -> bool {
    core.db.setting(name) == Some(json!(true))
}

fn setting_text(core: &Core, name: &str) -> String {
    core.db.setting(name).and_then(|value| value.as_str().map(String::from)).unwrap_or_default()
}

fn port_of(core: &Core) -> u16 {
    core.db.setting("remotePort").and_then(|value| value.as_u64()).map(|port| port as u16).filter(|port| *port >= 1024).unwrap_or(DEFAULT_PORT)
}

fn folder_of(core: &Core) -> PathBuf {
    let given = setting_text(core, "remoteFolder");
    if given.is_empty() {
        dirs::document_dir().or_else(dirs::home_dir).unwrap_or_else(|| PathBuf::from(".")).join("AEMU")
    } else {
        PathBuf::from(given)
    }
}

fn local_addresses() -> Vec<String> {
    let mut found = Vec::new();
    for probe in ["192.0.2.1:9", "[2001:db8::1]:9"] {
        let bind = if probe.starts_with('[') { "[::]:0" } else { "0.0.0.0:0" };
        if let Ok(socket) = std::net::UdpSocket::bind(bind) {
            if socket.connect(probe).is_ok() {
                if let Ok(address) = socket.local_addr() {
                    let ip = address.ip();
                    if !ip.is_loopback() && !ip.is_unspecified() && !found.contains(&ip.to_string()) {
                        found.push(ip.to_string());
                    }
                }
            }
        }
    }
    found
}

fn relay_choice(core: &Core) -> (String, String, String) {
    let kind = setting_text(core, "remoteRelay");
    if kind == "private" {
        let id = setting_text(core, "remoteRunner");
        if let Some(doc) = core.db.get("runner", &id) {
            let base = text(&doc, "url").to_string();
            let token = core.store.load(&format!("runner.{id}")).unwrap_or_default();
            if !base.is_empty() && !token.is_empty() {
                return ("private".into(), base, token);
            }
        }
    }
    if PUBLIC_RELAY.is_empty() {
        (String::new(), String::new(), String::new())
    } else {
        ("public".into(), PUBLIC_RELAY.trim_end_matches('/').to_string(), core.store.load("remote.relaykey").unwrap_or_default())
    }
}

fn socket_address(base: &str) -> String {
    let swapped = if let Some(rest) = base.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = base.strip_prefix("http://") {
        format!("ws://{rest}")
    } else {
        base.to_string()
    };
    format!("{}/relay", swapped.trim_end_matches('/'))
}

fn connection_info(core: &Core) -> Value {
    let (kind, base, _) = relay_choice(core);
    json!({
        "pc": { "id": pc_id(core), "name": pc_name() },
        "relay": if base.is_empty() { Value::Null } else { json!({ "kind": kind, "url": socket_address(&base) }) },
        "always": setting_bool(core, "remoteAlways") && kind == "private",
        "local": local_addresses().iter().map(|ip| json!({ "host": ip, "port": port_of(core) })).collect::<Vec<_>>()
    })
}

fn pc_name() -> String {
    std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| "This computer".into())
}

fn pc_id(core: &Core) -> String {
    match core.db.setting("remoteId").and_then(|value| value.as_str().map(String::from)) {
        Some(found) => found,
        None => {
            let made = random_hex(8);
            let _ = core.db.set_setting("remoteId", &json!(made));
            made
        }
    }
}

pub fn start(core: Arc<Core>) {
    let host = Arc::new(Host {
        core,
        wake: Notify::new(),
        relays: Mutex::new(HashMap::new()),
        stun: Mutex::new(Vec::new()),
        live: Mutex::new(HashMap::new()),
        serial: std::sync::atomic::AtomicU64::new(1),
        cut: Mutex::new(HashMap::new()),
        misses: Mutex::new(HashMap::new()),
        listening: Mutex::new(None),
        peers: Mutex::new(Vec::new()),
    });
    if HOST.set(host.clone()).is_ok() {
        let pushing = host.core.clone();
        let _ = crate::notify::PUSHER.set(Box::new(move |phone, note, title, body| {
            tokio::spawn(push(pushing.clone(), phone, note, title, body));
        }));
        tokio::spawn(hook_listen(host.core.clone()));
        tokio::spawn(supervise(host));
    }
}

fn push_token(platform: &str, given: &str) -> Res<String> {
    if platform != "android" {
        return Ok(given.chars().filter(|c| c.is_ascii_hexdigit()).take(200).collect());
    }
    if given.len() > 4096 || !given.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '-' | '_')) {
        return Err(fail("That is not a phone's push token"));
    }
    Ok(given.to_string())
}

async fn push(core: Arc<Core>, phone: String, note: String, title: String, body: String) {
    let Some(mut doc) = core.db.get("phone", &phone) else { return };
    let token = text(&doc["push"], "token").to_string();
    if token.is_empty() || PUBLIC_RELAY.is_empty() {
        return;
    }
    let test = if cfg!(debug_assertions) { std::env::var("AEMU_PUSH_RELAY").unwrap_or_default() } else { String::new() };
    let base = if test.is_empty() { PUBLIC_RELAY.to_string() } else { test };
    let sent = json!({
        "token": token,
        "platform": text(&doc["push"], "platform"),
        "environment": text(&doc["push"], "environment"),
        "bundle": text(&doc["push"], "bundle"),
        "title": title,
        "body": body,
        "proof": core.store.load(&format!("phone.{phone}.proof")).unwrap_or_default(),
        "key": core.store.load("remote.relaykey").unwrap_or_default()
    });
    let Ok(response) = core.http.post(format!("{base}/push")).timeout(Duration::from_secs(20)).json(&sent).send().await else { return };
    match response.status().as_u16() {
        200 => {
            let _ = core.db.remove("pnote", &note);
        }
        410 => {
            doc["push"] = Value::Null;
            let _ = core.db.put("phone", &phone, &doc);
        }
        _ => {}
    }
}

fn hook_setting(core: &Core) -> (bool, u16) {
    let port = core.db.setting("hooksPort").and_then(|value| value.as_u64()).filter(|port| (1024..=65535).contains(port)).unwrap_or(4793) as u16;
    (setting_bool(core, "hooksOn"), port)
}

async fn hook_route(
    axum::extract::State(core): axum::extract::State<Arc<Core>>,
    axum::extract::ConnectInfo(peer): axum::extract::ConnectInfo<SocketAddr>,
    method: axum::http::Method,
    uri: axum::http::Uri,
    headers: axum::http::HeaderMap,
    body: axum::body::Bytes,
) -> axum::response::Response {
    use axum::response::IntoResponse;
    let header = |name: &str| headers.get(name).and_then(|value| value.to_str().ok()).unwrap_or("").to_string();
    let (status, found) = match uri.path().strip_prefix("/hook").filter(|rest| rest.is_empty() || rest.starts_with('/')) {
        Some(rest) => {
            let bearer = header("authorization");
            let key = if header("x-aemu-key").is_empty() { bearer.strip_prefix("Bearer ").unwrap_or("").to_string() } else { header("x-aemu-key") };
            let ask = crate::schedule::HookAsk { method: method.to_string(), path: rest.to_string(), key, signature: header("x-hub-signature-256"), event: header("x-github-event"), body: body.to_vec(), from: peer.ip().to_string() };
            crate::schedule::hook_http(&core, ask).await
        }
        None => (404, json!({ "error": "AEMU's webhook address ends in /hook" })),
    };
    (axum::http::StatusCode::from_u16(status).unwrap_or(axum::http::StatusCode::BAD_REQUEST), [("content-type", "application/json; charset=utf-8"), ("cache-control", "no-store")], found.to_string()).into_response()
}

async fn hook_listen(core: Arc<Core>) {
    loop {
        let (on, port) = hook_setting(&core);
        if !on {
            tokio::time::sleep(Duration::from_secs(2)).await;
            continue;
        }
        let Ok(listener) = tokio::net::TcpListener::bind(("0.0.0.0", port)).await else {
            tokio::time::sleep(Duration::from_secs(10)).await;
            continue;
        };
        let app = axum::Router::new().fallback(hook_route).layer(axum::extract::DefaultBodyLimit::max(1024 * 1024)).with_state(core.clone());
        let watched = core.clone();
        let changed = async move {
            while hook_setting(&watched) == (true, port) {
                tokio::time::sleep(Duration::from_secs(2)).await;
            }
        };
        let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).with_graceful_shutdown(changed).await;
    }
}

fn host() -> Res<Arc<Host>> {
    HOST.get().cloned().ok_or_else(|| fail("Remote control is not available here"))
}

pub async fn call(name: &str, body: Value) -> Res {
    let host = host()?;
    let core = &host.core;
    match name {
        "hostGet" => Ok(state(&host)),
        "hostSet" => {
            let Some(given) = body.as_object() else { return Err(fail("Nothing to change")) };
            for (key, value) in given {
                if key == "relayKey" {
                    let Some(entered) = value.as_str().map(str::trim).filter(|entered| entered.len() <= 200) else { return Err(fail("That access key is too long")) };
                    core.store.save("remote.relaykey", if entered.is_empty() { None } else { Some(entered) });
                    continue;
                }
                let (store, ok) = match key.as_str() {
                    "on" => ("remoteOn", value.is_boolean()),
                    "always" => ("remoteAlways", value.is_boolean()),
                    "port" => ("remotePort", value.as_u64().map(|port| (1024..=65535).contains(&port)).unwrap_or(false)),
                    "relay" => ("remoteRelay", matches!(value.as_str(), Some("public") | Some("private"))),
                    "runner" => ("remoteRunner", value.as_str().map(|id| id.is_empty() || core.db.get("runner", id).is_some()).unwrap_or(false)),
                    "folder" => ("remoteFolder", value.as_str().map(|path| path.len() < 400).unwrap_or(false)),
                    _ => return Err(fail("That is not a remote control setting")),
                };
                if !ok {
                    return Err(fail(format!("That value is not allowed for {key}")));
                }
                core.db.set_setting(store, value)?;
            }
            if !setting_bool(core, "remoteOn") {
                for stop in host.cut.lock().unwrap().values() {
                    stop.notify_waiters();
                }
            }
            host.wake.notify_one();
            Ok(state(&host))
        }
        "hostPickFolder" => match crate::dialogs::pick_folder("Choose where phones may put new repository folders").await {
            Some(found) => {
                core.db.set_setting("remoteFolder", &json!(found.to_string_lossy()))?;
                Ok(state(&host))
            }
            None => Ok(state(&host)),
        },
        "hostInvite" => {
            if !setting_bool(core, "remoteOn") {
                return Err(fail("Turn remote control on first"));
            }
            let name: String = text(&body, "name").trim().chars().take(60).collect();
            if name.is_empty() {
                return Err(fail("Give the phone a name"));
            }
            let id = random_hex(8);
            let key = random_hex(32);
            let expires = now_ms() + INVITE_MINUTES * 60_000;
            core.db.put("phone", &id, &json!({ "id": id, "name": name, "added": now_ms(), "last": 0, "state": "waiting", "expires": expires }))?;
            core.store.save(&format!("phone.{id}"), Some(&key));
            let mut payload = connection_info(core);
            payload["v"] = json!(1);
            payload["id"] = json!(id);
            payload["key"] = json!(key);
            use base64::Engine;
            let code = format!("AEMU1:{}", base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(payload.to_string()));
            let svg = qrcode::QrCode::with_error_correction_level(code.as_bytes(), qrcode::EcLevel::L)
                .map(|made| made.render::<qrcode::render::svg::Color>().min_dimensions(360, 360).quiet_zone(true).build())
                .unwrap_or_default();
            host.wake.notify_one();
            Ok(json!({ "id": id, "name": name, "code": code, "svg": svg, "expires": expires }))
        }
        "hostRevoke" => {
            let id = text(&body, "id").to_string();
            core.db.remove("phone", &id)?;
            core.store.save(&format!("phone.{id}"), None);
            if let Some(stop) = host.cut.lock().unwrap().remove(&id) {
                stop.notify_waiters();
            }
            host.wake.notify_one();
            Ok(state(&host))
        }
        "hostRename" => {
            let id = text(&body, "id");
            let mut doc = core.db.get("phone", id).ok_or_else(|| fail("That phone was removed"))?;
            let name: String = text(&body, "name").trim().chars().take(60).collect();
            if name.is_empty() {
                return Err(fail("Give the phone a name"));
            }
            doc["name"] = json!(name);
            core.db.put("phone", id, &doc)?;
            Ok(state(&host))
        }
        _ => Err(Fail { status: 404, message: "Not found".into() }),
    }
}

fn phones(core: &Core) -> Vec<Value> {
    let now = now_ms();
    let mut kept = Vec::new();
    for doc in core.db.list("phone") {
        let id = text(&doc, "id").to_string();
        if text(&doc, "state") == "waiting" && doc["expires"].as_i64().unwrap_or(0) < now {
            let _ = core.db.remove("phone", &id);
            core.store.save(&format!("phone.{id}"), None);
            continue;
        }
        kept.push(doc);
    }
    kept
}

fn state(host: &Host) -> Value {
    let core = &host.core;
    let (kind, base, _) = relay_choice(core);
    let relays = host.relays.lock().unwrap();
    let said: Vec<&String> = relays.values().collect();
    let relay_state = if base.is_empty() {
        "none"
    } else if said.iter().any(|each| each.as_str() == "connected") {
        "connected"
    } else if said.is_empty() {
        "idle"
    } else {
        "trying"
    };
    let problem = said.iter().find(|each| each.as_str() != "connected" && each.as_str() != "connecting").map(|each| each.to_string());
    json!({
        "on": setting_bool(core, "remoteOn"),
        "port": port_of(core),
        "listening": *host.listening.lock().unwrap(),
        "relay": if setting_text(core, "remoteRelay") == "private" { "private" } else { "public" },
        "runner": setting_text(core, "remoteRunner"),
        "always": setting_bool(core, "remoteAlways"),
        "folder": folder_of(core).to_string_lossy(),
        "publicReady": !PUBLIC_RELAY.is_empty(),
        "hasRelayKey": core.store.load("remote.relaykey").is_some(),
        "using": kind,
        "relayState": relay_state,
        "relayProblem": problem,
        "local": local_addresses(),
        "phones": phones(core),
        "live": host.live.lock().unwrap().values().map(|each| json!({ "phone": each.phone, "via": each.via, "since": each.since })).collect::<Vec<_>>()
    })
}

async fn supervise(host: Arc<Host>) {
    let mut listener: Option<(u16, tokio::task::JoinHandle<()>)> = None;
    let mut clients: HashMap<String, tokio::task::JoinHandle<()>> = HashMap::new();
    loop {
        let core = host.core.clone();
        let on = setting_bool(&core, "remoteOn");
        let port = port_of(&core);
        if listener.as_ref().map(|(open, _)| !on || *open != port).unwrap_or(false) {
            if let Some((_, task)) = listener.take() {
                task.abort();
            }
            *host.listening.lock().unwrap() = None;
        }
        if on && listener.is_none() {
            match tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
                Ok(bound) => {
                    *host.listening.lock().unwrap() = Some(port);
                    listener = Some((port, tokio::spawn(listen(host.clone(), bound))));
                }
                Err(_) => *host.listening.lock().unwrap() = None,
            }
        }
        let mut wanted: HashMap<String, (String, String, String)> = HashMap::new();
        if on {
            let (_, base, token) = relay_choice(&core);
            if !base.is_empty() {
                for doc in phones(&core) {
                    let id = text(&doc, "id").to_string();
                    wanted.insert(format!("{id}|{base}|{}", sha_tag(&token)), (id, base.clone(), token.clone()));
                }
            }
        }
        let gone: Vec<String> = clients.keys().filter(|key| !wanted.contains_key(*key)).cloned().collect();
        for key in gone {
            if let Some(task) = clients.remove(&key) {
                task.abort();
            }
            host.relays.lock().unwrap().remove(&key);
        }
        for (key, (phone, base, token)) in wanted {
            let dead = clients.get(&key).map(|task| task.is_finished()).unwrap_or(true);
            if dead {
                clients.insert(key.clone(), tokio::spawn(relay_client(host.clone(), key, phone, base, token)));
            }
        }
        tokio::select! {
            _ = host.wake.notified() => {}
            _ = tokio::time::sleep(Duration::from_secs(30)) => {}
        }
    }
}

fn sha_tag(given: &str) -> String {
    hex(&Sha256::digest(given.as_bytes())[..4])
}

type Socket = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

async fn relay_open(base: &str, hello: Value) -> Result<(Socket, Value), String> {
    use tokio_tungstenite::tungstenite::Message;
    let address = socket_address(base);
    let (mut socket, _) = tokio::time::timeout(Duration::from_secs(20), tokio_tungstenite::connect_async(address.as_str()))
        .await
        .map_err(|_| "The relay did not answer in time".to_string())?
        .map_err(|error| format!("Could not reach the relay: {error}"))?;
    socket.send(Message::Text(hello.to_string())).await.map_err(|error| error.to_string())?;
    let said = tokio::time::timeout(Duration::from_secs(20), socket.next()).await.map_err(|_| "The relay did not answer in time".to_string())?;
    let found: Value = match said {
        Some(Ok(Message::Text(text))) => serde_json::from_str(&text).unwrap_or(Value::Null),
        _ => return Err("The relay closed the connection".into()),
    };
    if let Some(error) = found["error"].as_str() {
        return Err(error.to_string());
    }
    Ok((socket, found))
}

async fn relay_client(host: Arc<Host>, key: String, phone: String, base: String, token: String) {
    use tokio_tungstenite::tungstenite::Message;
    let mut wait = 3;
    loop {
        let Some(secret) = host.core.store.load(&format!("phone.{phone}")).and_then(|found| unhex(&found)) else { return };
        let room = room_of(&secret);
        host.relays.lock().unwrap().insert(key.clone(), "connecting".into());
        let mut hello = json!({ "v": 1, "role": "host", "room": room });
        if !token.is_empty() {
            hello["token"] = json!(token);
        }
        match relay_open(&base, hello.clone()).await {
            Ok((mut socket, said)) => {
                wait = 3;
                host.relays.lock().unwrap().insert(key.clone(), "connected".into());
                if let Some(stun) = said["stun"].as_str() {
                    let named = format!("stun:{stun}");
                    let mut list = host.stun.lock().unwrap();
                    if !list.contains(&named) {
                        list.push(named);
                    }
                }
                let mut beat = tokio::time::interval(Duration::from_secs(50));
                loop {
                    tokio::select! {
                        _ = beat.tick() => {
                            if socket.send(Message::Text("ping".into())).await.is_err() {
                                break;
                            }
                        }
                        got = socket.next() => match got {
                            Some(Ok(Message::Text(text))) => {
                                let found: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
                                if let Some(link) = found["join"].as_str() {
                                    let mut attach = hello.clone();
                                    attach["link"] = json!(link);
                                    tokio::spawn(relay_link(host.clone(), base.clone(), attach));
                                }
                            }
                            Some(Ok(_)) => {}
                            _ => break,
                        },
                    }
                }
                host.relays.lock().unwrap().insert(key.clone(), "connecting".into());
            }
            Err(error) => {
                host.relays.lock().unwrap().insert(key.clone(), error);
            }
        }
        tokio::time::sleep(Duration::from_secs(wait)).await;
        wait = (wait * 2).min(60);
    }
}

async fn relay_link(host: Arc<Host>, base: String, hello: Value) {
    use tokio_tungstenite::tungstenite::Message;
    let Ok((mut socket, said)) = relay_open(&base, hello).await else { return };
    if said["ready"] != true {
        return;
    }
    let (out_tx, mut out_rx) = mpsc::channel::<Vec<u8>>(64);
    let (in_tx, in_rx) = mpsc::channel::<Vec<u8>>(64);
    let pump = tokio::spawn(async move {
        loop {
            tokio::select! {
                sending = out_rx.recv() => match sending {
                    Some(bytes) => {
                        if socket.send(Message::Binary(bytes)).await.is_err() {
                            break;
                        }
                    }
                    None => break,
                },
                got = socket.next() => match got {
                    Some(Ok(Message::Binary(bytes))) => {
                        if in_tx.send(bytes).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    Some(Ok(_)) => {}
                },
            }
        }
        let _ = socket.close(None).await;
    });
    session(host, Pipe { tx: out_tx, rx: in_rx }, "relay", None).await;
    pump.abort();
}

async fn listen(host: Arc<Host>, listener: tokio::net::TcpListener) {
    use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
    use axum::extract::{ConnectInfo, State};
    use axum::response::{IntoResponse, Response};
    async fn upgrade(State(host): State<Arc<Host>>, ConnectInfo(peer): ConnectInfo<SocketAddr>, upgrade: WebSocketUpgrade) -> Response {
        let ip = peer.ip();
        if barred(&host, &ip) {
            return (axum::http::StatusCode::TOO_MANY_REQUESTS, "Too many wrong tries. Try again later.").into_response();
        }
        upgrade.max_message_size(64 * 1024).max_frame_size(64 * 1024).on_upgrade(move |socket: WebSocket| async move {
            let (mut sink, mut stream) = socket.split();
            let (out_tx, mut out_rx) = mpsc::channel::<Vec<u8>>(64);
            let (in_tx, in_rx) = mpsc::channel::<Vec<u8>>(64);
            let writer = tokio::spawn(async move {
                while let Some(bytes) = out_rx.recv().await {
                    if sink.send(Message::Binary(bytes)).await.is_err() {
                        break;
                    }
                }
                let _ = sink.close().await;
            });
            let reader = tokio::spawn(async move {
                while let Some(Ok(got)) = stream.next().await {
                    match got {
                        Message::Binary(bytes) => {
                            if in_tx.send(bytes).await.is_err() {
                                break;
                            }
                        }
                        Message::Close(_) => break,
                        _ => {}
                    }
                }
            });
            session(host, Pipe { tx: out_tx, rx: in_rx }, "local", Some(ip)).await;
            reader.abort();
            writer.abort();
        })
    }
    let app = axum::Router::new().route("/remote", axum::routing::get(upgrade)).with_state(host);
    let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).await;
}

fn barred(host: &Host, ip: &IpAddr) -> bool {
    let mut misses = host.misses.lock().unwrap();
    match misses.get_mut(ip) {
        Some((_, Some(until))) if Instant::now() < *until => true,
        Some(entry) if entry.1.is_some() => {
            *entry = (0, None);
            false
        }
        _ => false,
    }
}

fn missed(host: &Host, ip: Option<IpAddr>) {
    let Some(ip) = ip else { return };
    let mut misses = host.misses.lock().unwrap();
    if misses.len() > 5000 {
        misses.clear();
    }
    let entry = misses.entry(ip).or_insert((0, None));
    entry.0 += 1;
    if entry.0 >= 10 {
        *entry = (0, Some(Instant::now() + Duration::from_secs(15 * 60)));
    }
}

struct Sealer {
    cipher: Aes256Gcm,
    count: u64,
}

impl Sealer {
    fn new(key: &[u8]) -> Sealer {
        Sealer { cipher: Aes256Gcm::new_from_slice(key).expect("32 byte key"), count: 0 }
    }

    fn nonce(&mut self) -> [u8; 12] {
        let mut nonce = [0u8; 12];
        nonce[4..].copy_from_slice(&self.count.to_be_bytes());
        self.count += 1;
        nonce
    }

    fn seal(&mut self, plain: &[u8]) -> Option<Vec<u8>> {
        let nonce = self.nonce();
        let mut frame = vec![0x03];
        frame.extend(self.cipher.encrypt(Nonce::from_slice(&nonce), plain).ok()?);
        Some(frame)
    }

    fn open(&mut self, frame: &[u8]) -> Option<Vec<u8>> {
        if frame.first() != Some(&0x03) {
            return None;
        }
        let nonce = self.nonce();
        self.cipher.decrypt(Nonce::from_slice(&nonce), &frame[1..]).ok()
    }
}

async fn send_message(tx: &mpsc::Sender<Vec<u8>>, sealer: &mut Sealer, body: &Value) -> bool {
    let bytes = body.to_string().into_bytes();
    let mut parts = bytes.chunks(CHUNK).peekable();
    if parts.peek().is_none() {
        return true;
    }
    while let Some(part) = parts.next() {
        let mut plain = Vec::with_capacity(part.len() + 1);
        plain.push(if parts.peek().is_some() { 1 } else { 0 });
        plain.extend_from_slice(part);
        let Some(frame) = sealer.seal(&plain) else { return false };
        if tx.send(frame).await.is_err() {
            return false;
        }
    }
    true
}

async fn session(host: Arc<Host>, mut pipe: Pipe, via: &str, from: Option<IpAddr>) {
    let core = host.core.clone();
    let Ok(Some(first)) = tokio::time::timeout(Duration::from_secs(15), pipe.rx.recv()).await else { return };
    if first.len() != 90 || first[0] != 0x01 {
        return missed(&host, from);
    }
    let phone = hex(&first[1..9]);
    let Some(doc) = phones(&core).into_iter().find(|doc| text(doc, "id") == phone) else { return missed(&host, from) };
    let Some(secret) = core.store.load(&format!("phone.{phone}")).and_then(|found| unhex(&found)) else { return missed(&host, from) };
    let Ok(theirs) = p256::PublicKey::from_sec1_bytes(&first[9..74]) else { return missed(&host, from) };
    let mine = p256::ecdh::EphemeralSecret::random(&mut rand::thread_rng());
    let my_public = p256::EncodedPoint::from(mine.public_key());
    let shared = mine.diffie_hellman(&theirs);
    let mut nonce = [0u8; 16];
    rand::RngCore::fill_bytes(&mut rand::thread_rng(), &mut nonce);
    let mut info = b"aemu remote v1".to_vec();
    info.extend_from_slice(&first[74..90]);
    info.extend_from_slice(&nonce);
    let mut keys = [0u8; 64];
    if hkdf::Hkdf::<Sha256>::new(Some(&secret), shared.raw_secret_bytes().as_slice()).expand(&info, &mut keys).is_err() {
        return;
    }
    let mut reply = vec![0x02];
    reply.extend_from_slice(my_public.as_bytes());
    reply.extend_from_slice(&nonce);
    if pipe.tx.send(reply).await.is_err() {
        return;
    }
    let mut opener = Sealer::new(&keys[..32]);
    let mut sealer = Sealer::new(&keys[32..]);
    let mut hello = connection_info(&core);
    hello["version"] = json!(env!("CARGO_PKG_VERSION"));
    hello["via"] = json!(via);
    hello["phone"] = json!({ "id": phone, "name": text(&doc, "name") });
    if !send_message(&pipe.tx, &mut sealer, &json!({ "hello": hello })).await {
        return;
    }
    let stop = host.cut.lock().unwrap().entry(phone.clone()).or_insert_with(|| Arc::new(Notify::new())).clone();
    let (reply_tx, mut reply_rx) = mpsc::channel::<Value>(32);
    let out = pipe.tx.clone();
    let writer = tokio::spawn(async move {
        while let Some(body) = reply_rx.recv().await {
            if !send_message(&out, &mut sealer, &body).await {
                break;
            }
        }
    });
    let serial = host.serial.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let mut proven = false;
    let mut parts: Vec<u8> = Vec::new();
    loop {
        let frame = tokio::select! {
            got = tokio::time::timeout(Duration::from_secs(if proven { 150 } else { 20 }), pipe.rx.recv()) => match got {
                Ok(Some(found)) => found,
                _ => break,
            },
            _ = stop.notified() => break,
        };
        let Some(plain) = opener.open(&frame) else {
            if !proven {
                missed(&host, from);
            }
            break;
        };
        if plain.is_empty() || parts.len() + plain.len() > MAX_MESSAGE {
            break;
        }
        if !proven {
            proven = true;
            if let Some(mut found) = core.db.get("phone", &phone) {
                found["state"] = json!("paired");
                found["last"] = json!(now_ms());
                if let Some(fields) = found.as_object_mut() {
                    fields.remove("expires");
                }
                let _ = core.db.put("phone", &phone, &found);
            }
            host.live.lock().unwrap().insert(serial, Live { phone: phone.clone(), via: via.to_string(), since: now_ms() });
            if let Some(ip) = from {
                host.misses.lock().unwrap().remove(&ip);
            }
        }
        parts.extend_from_slice(&plain[1..]);
        if plain[0] == 1 {
            continue;
        }
        let asked: Value = serde_json::from_slice(&parts).unwrap_or(Value::Null);
        parts.clear();
        let id = asked["id"].clone();
        let op = text(&asked, "op").to_string();
        if op.is_empty() {
            continue;
        }
        let body = asked.get("body").cloned().unwrap_or(json!({}));
        let back = reply_tx.clone();
        let host_too = host.clone();
        let phone_too = phone.clone();
        tokio::spawn(async move {
            let answer = match handle(&host_too, &phone_too, &op, body).await {
                Ok(found) => json!({ "id": id, "ok": true, "result": found }),
                Err(error) => json!({ "id": id, "ok": false, "status": error.status, "error": error.message }),
            };
            let _ = back.send(answer).await;
        });
    }
    host.live.lock().unwrap().remove(&serial);
    writer.abort();
}

fn boxed_session(host: Arc<Host>, pipe: Pipe) -> std::pin::Pin<Box<dyn std::future::Future<Output = ()> + Send>> {
    Box::pin(session(host, pipe, "direct", None))
}

fn inside(core: &Core, body: &Value) -> Res<(PathBuf, PathBuf)> {
    let repo = crate::core::need_repo(body)?;
    let root = core.clone_path(&repo).ok_or_else(|| fail("That repository is not on this PC. Clone it first."))?;
    let given = text(body, "path");
    let relative = Path::new(given);
    if !relative.components().all(|part| matches!(part, Component::Normal(_))) {
        return Err(fail("That path is not inside the repository"));
    }
    if relative.components().next().map(|part| part.as_os_str().eq_ignore_ascii_case(".git")).unwrap_or(false) {
        return Err(fail("The .git folder cannot be opened from a phone"));
    }
    let full = root.join(relative);
    if let (Ok(real_root), Ok(real)) = (root.canonicalize(), full.canonicalize()) {
        if !real.starts_with(&real_root) {
            return Err(fail("That path is not inside the repository"));
        }
    }
    Ok((root, full))
}

async fn handle(host: &Arc<Host>, phone: &str, op: &str, body: Value) -> Res {
    let core = &host.core;
    if !setting_bool(core, "remoteOn") || core.db.get("phone", phone).is_none() {
        return Err(Fail { status: 403, message: "Remote control is turned off on the PC".into() });
    }
    match op {
        "ping" => Ok(json!({ "at": now_ms() })),
        "hostInfo" => {
            let mut info = connection_info(core);
            info["folder"] = json!(folder_of(core).to_string_lossy());
            Ok(info)
        }
        "rtcOffer" => direct(host, &body).await,
        "hostPushToken" => {
            let platform = if text(&body, "platform") == "android" { "android" } else { "ios" };
            let token = push_token(platform, text(&body, "token"))?;
            let mut doc = core.db.get("phone", phone).ok_or_else(|| fail("This phone is no longer paired"))?;
            let proof = text(&body, "proof");
            core.store.save(&format!("phone.{phone}.proof"), if token.is_empty() || proof.is_empty() || proof.len() > 20_000 { None } else { Some(proof) });
            doc["push"] = if token.is_empty() {
                Value::Null
            } else {
                json!({
                    "token": token,
                    "platform": platform,
                    "environment": if text(&body, "environment") == "development" { "development" } else { "production" },
                    "bundle": text(&body, "bundle").chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').take(120).collect::<String>(),
                    "at": now_ms()
                })
            };
            core.db.put("phone", phone, &doc)?;
            Ok(json!({ "saved": !token.is_empty() }))
        }
        "hostNotices" => {
            let mut mine: Vec<Value> = core.db.list("pnote").into_iter().filter(|note| text(note, "phone") == phone).collect();
            mine.sort_by_key(|note| note["at"].as_i64().unwrap_or(0));
            if body["keep"] != true {
                for note in &mine {
                    let _ = core.db.remove("pnote", text(note, "id"));
                }
            }
            Ok(json!({ "notices": mine }))
        }
        "hostFiles" => {
            let (_, full) = inside(core, &body)?;
            let mut found = Vec::new();
            for entry in std::fs::read_dir(&full).map_err(|error| fail(error.to_string()))?.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name == ".git" {
                    continue;
                }
                let data = entry.metadata().ok();
                found.push(json!({ "name": name, "folder": data.as_ref().map(|each| each.is_dir()).unwrap_or(false), "size": data.as_ref().map(|each| each.len()).unwrap_or(0) }));
            }
            found.sort_by(|a, b| (b["folder"] == true).cmp(&(a["folder"] == true)).then_with(|| text(a, "name").to_lowercase().cmp(&text(b, "name").to_lowercase())));
            Ok(json!({ "path": text(&body, "path"), "entries": found }))
        }
        "hostFileRead" => {
            let (_, full) = inside(core, &body)?;
            let size = std::fs::metadata(&full).map_err(|_| fail("That file was not found"))?.len();
            if size > MAX_FILE {
                return Err(fail("That file is too large to open from a phone (over 2 MB)"));
            }
            let bytes = std::fs::read(&full).map_err(|error| fail(error.to_string()))?;
            match String::from_utf8(bytes) {
                Ok(found) => Ok(json!({ "path": text(&body, "path"), "text": found, "size": size })),
                Err(_) => Err(fail("That file is not text, so it cannot be edited from a phone")),
            }
        }
        "hostFileWrite" => {
            let (_, full) = inside(core, &body)?;
            let Some(given) = body["text"].as_str() else { return Err(fail("There is nothing to save")) };
            if given.len() as u64 > MAX_FILE || text(&body, "path").is_empty() {
                return Err(fail("That file is too large to save from a phone (over 2 MB)"));
            }
            if full.is_dir() {
                return Err(fail("That is a folder"));
            }
            if let Some(parent) = full.parent() {
                std::fs::create_dir_all(parent).map_err(|error| fail(error.to_string()))?;
            }
            std::fs::write(&full, given).map_err(|error| fail(error.to_string()))?;
            Ok(json!({ "path": text(&body, "path"), "size": given.len() }))
        }
        "hostClone" => {
            let repo = crate::core::need_repo(&body)?;
            if let Some(found) = core.clone_path(&repo) {
                return Ok(json!({ "path": found.to_string_lossy(), "already": true }));
            }
            let parent = folder_of(core);
            let dest = parent.join(repo.rsplit('/').next().unwrap_or("repository"));
            let taken = std::fs::read_dir(&dest).map(|mut entries| entries.next().is_some()).unwrap_or(false);
            if taken {
                return Err(fail(format!("{} already exists on the PC and is not empty", dest.display())));
            }
            std::fs::create_dir_all(&dest).map_err(|error| fail(error.to_string()))?;
            let ctx = core.git_ctx(dest.clone())?;
            let url = format!("https://github.com/{repo}.git");
            tokio::task::spawn_blocking(move || crate::git::clone(&ctx, &url)).await.map_err(|_| fail("The clone did not finish"))??;
            core.remember_clone(&repo, &dest);
            Ok(json!({ "path": dest.to_string_lossy(), "already": false }))
        }
        name if name.starts_with("host") || BLOCKED.contains(&name) => Err(Fail { status: 403, message: "That can only be done at the PC itself".into() }),
        name => core.call(name, body).await,
    }
}

async fn direct(host: &Arc<Host>, body: &Value) -> Res {
    use webrtc::api::APIBuilder;
    use webrtc::data_channel::data_channel_message::DataChannelMessage;
    use webrtc::data_channel::RTCDataChannel;
    use webrtc::ice_transport::ice_server::RTCIceServer;
    use webrtc::peer_connection::configuration::RTCConfiguration;
    use webrtc::peer_connection::peer_connection_state::RTCPeerConnectionState;
    use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;
    let sdp = text(body, "sdp").to_string();
    if sdp.is_empty() || sdp.len() > 20_000 {
        return Err(fail("That is not a direct-connection offer"));
    }
    let mut servers: Vec<String> = host.stun.lock().unwrap().clone();
    for extra in crate::core::items(body, "stun") {
        if let Some(named) = extra.as_str().filter(|named| named.starts_with("stun:") && named.len() < 120) {
            if !servers.contains(&named.to_string()) {
                servers.push(named.to_string());
            }
        }
    }
    for named in FALLBACK_STUN {
        if !servers.contains(&named.to_string()) {
            servers.push(named.to_string());
        }
    }
    servers.truncate(4);
    let wrong = |error: webrtc::Error| fail(format!("The direct connection could not be set up: {error}"));
    let config = RTCConfiguration { ice_servers: vec![RTCIceServer { urls: servers, ..Default::default() }], ..Default::default() };
    let peer = Arc::new(APIBuilder::new().build().new_peer_connection(config).await.map_err(wrong)?);
    {
        let mut peers = host.peers.lock().unwrap();
        peers.retain(|each| !matches!(each.connection_state(), RTCPeerConnectionState::Closed | RTCPeerConnectionState::Failed));
        if peers.len() >= 16 {
            return Err(fail("Too many direct connections are open on the PC"));
        }
        peers.push(peer.clone());
    }
    let owner = host.clone();
    peer.on_data_channel(Box::new(move |channel: Arc<RTCDataChannel>| {
        let owner = owner.clone();
        Box::pin(async move {
            let (out_tx, mut out_rx) = mpsc::channel::<Vec<u8>>(64);
            let (in_tx, in_rx) = mpsc::channel::<Vec<u8>>(64);
            channel.on_message(Box::new(move |message: DataChannelMessage| {
                let in_tx = in_tx.clone();
                let bytes = message.data.to_vec();
                Box::pin(async move {
                    let _ = in_tx.send(bytes).await;
                })
            }));
            let sender = channel.clone();
            let opened = channel.clone();
            channel.on_open(Box::new(move || {
                Box::pin(async move {
                    tokio::spawn(async move {
                        while let Some(bytes) = out_rx.recv().await {
                            if sender.send(&bytes::Bytes::from(bytes)).await.is_err() {
                                break;
                            }
                        }
                    });
                    let ended = opened.clone();
                    let run = boxed_session(owner, Pipe { tx: out_tx, rx: in_rx });
                    tokio::spawn(async move {
                        run.await;
                        let _ = ended.close().await;
                    });
                })
            }));
        })
    }));
    let watched = peer.clone();
    peer.on_peer_connection_state_change(Box::new(move |state: RTCPeerConnectionState| {
        let watched = watched.clone();
        Box::pin(async move {
            if matches!(state, RTCPeerConnectionState::Failed | RTCPeerConnectionState::Disconnected) {
                let _ = watched.close().await;
            }
        })
    }));
    peer.set_remote_description(RTCSessionDescription::offer(sdp).map_err(wrong)?).await.map_err(wrong)?;
    let answer = peer.create_answer(None).await.map_err(wrong)?;
    let mut gathered = peer.gathering_complete_promise().await;
    peer.set_local_description(answer).await.map_err(wrong)?;
    let _ = tokio::time::timeout(Duration::from_secs(3), gathered.recv()).await;
    let local = peer.local_description().await.ok_or_else(|| fail("The direct connection could not be set up"))?;
    Ok(json!({ "type": "answer", "sdp": local.sdp }))
}

#[cfg(test)]
mod push_tests {
    use super::push_token;

    #[test]
    fn iphone_tokens_are_read_as_before() {
        assert_eq!(push_token("ios", "<AB12 cd34>").unwrap(), "AB12cd34");
        assert_eq!(push_token("ios", &"a".repeat(300)).unwrap().len(), 200);
        assert_eq!(push_token("ios", "").unwrap(), "");
    }

    #[test]
    fn android_tokens_are_kept_whole() {
        let token = format!("dQw4_w9-XcQ:APA91b{}", "Zz-_9".repeat(60));
        assert_eq!(push_token("android", &token).unwrap(), token);
        assert_eq!(push_token("android", "").unwrap(), "");
        assert!(push_token("android", "has a space").is_err());
        assert!(push_token("android", "a/b").is_err());
        assert!(push_token("android", &"a".repeat(4097)).is_err());
    }
}
