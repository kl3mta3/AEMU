#![allow(dead_code)]

#[path = "../../src-tauri/src/core.rs"]
mod core;
#[path = "../../src-tauri/src/db.rs"]
mod db;
#[path = "../../src-tauri/src/dialogs.rs"]
mod dialogs;
#[path = "../../src-tauri/src/git.rs"]
mod git;
#[path = "../../src-tauri/src/notify.rs"]
mod notify;
#[path = "../../src-tauri/src/remote.rs"]
mod remote;
#[path = "../../src-tauri/src/schedule.rs"]
mod schedule;

use crate::core::{random_hex, Core, Store};
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const OPS: [&str; 26] = [
    "state", "loginDevice", "devicePoll", "logout", "taskList", "taskSave", "taskDelete", "taskCopy", "taskRun", "taskStop", "savedList", "notifyList", "notifySave",
    "notifyDelete", "notifyTest", "historyList", "statsList", "settingsGet", "settingsSet", "deviceList", "deviceRevoke", "deviceForget", "jobStart", "jobStatus", "jobStop", "about",
];

struct Pairing {
    code: String,
    ends: Instant,
    misses: u32,
}

struct Runner {
    core: Arc<Core>,
    id: String,
    name: String,
    pairing: Mutex<Option<Pairing>>,
}

type Shared = State<Arc<Runner>>;

fn answer(status: StatusCode, body: Value) -> Response {
    (status, [("content-type", "application/json; charset=utf-8"), ("cache-control", "no-store")], body.to_string()).into_response()
}

fn refuse(status: StatusCode, message: &str) -> Response {
    answer(status, json!({ "error": message }))
}

fn secure(headers: &HeaderMap) -> bool {
    match headers.get("x-forwarded-proto").and_then(|value| value.to_str().ok()) {
        Some(found) => found.split(',').next().map(str::trim) == Some("https"),
        None => true,
    }
}

fn same(left: &str, right: &str) -> bool {
    left.len() == right.len() && left.bytes().zip(right.bytes()).fold(0u8, |sum, (a, b)| sum | (a ^ b)) == 0
}

fn caller(runner: &Runner, headers: &HeaderMap) -> Option<String> {
    let given = headers.get("authorization")?.to_str().ok()?.strip_prefix("Bearer ")?;
    let (id, secret) = given.split_once('.')?;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    runner.core.db.get("device", id)?;
    let kept = runner.core.store.load(&format!("device.{id}"))?;
    same(&kept, secret).then(|| id.to_string())
}

fn about(runner: &Runner) -> Value {
    json!({
        "app": "aemu-runner",
        "version": env!("CARGO_PKG_VERSION"),
        "runner": runner.id,
        "name": runner.name,
        "devices": runner.core.db.list("device").len()
    })
}

async fn health(State(runner): Shared) -> Response {
    answer(StatusCode::OK, about(&runner))
}

async fn pair(State(runner): Shared, headers: HeaderMap, body: Bytes) -> Response {
    if !secure(&headers) {
        return refuse(StatusCode::BAD_REQUEST, "Use https:// to reach this runner");
    }
    let given: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let code: String = given["code"].as_str().unwrap_or("").chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase();
    {
        let mut pairing = runner.pairing.lock().unwrap();
        let Some(open) = pairing.as_mut() else {
            return refuse(StatusCode::FORBIDDEN, "This runner is not accepting new devices. Restart it to get a new pairing code.");
        };
        if Instant::now() > open.ends || open.misses >= 10 {
            *pairing = None;
            return refuse(StatusCode::FORBIDDEN, "The pairing code has expired. Restart the runner to get a new one.");
        }
        if code.is_empty() || !same(&open.code, &code) {
            open.misses += 1;
            return refuse(StatusCode::FORBIDDEN, "That pairing code is not right");
        }
        *pairing = None;
    }
    let id = random_hex(8);
    let secret = random_hex(32);
    let name: String = given["name"].as_str().unwrap_or("AEMU").chars().take(80).collect();
    let now = chrono::Utc::now().timestamp_millis();
    if runner.core.db.put("device", &id, &json!({ "id": id, "name": name, "added": now, "last": now })).is_err() {
        return refuse(StatusCode::INTERNAL_SERVER_ERROR, "The runner could not save the pairing");
    }
    runner.core.store.save(&format!("device.{id}"), Some(&secret));
    println!("Paired with \"{name}\". Restart the runner to pair another device.");
    answer(StatusCode::OK, json!({ "runner": runner.id, "name": runner.name, "token": format!("{id}.{secret}") }))
}

async fn api(State(runner): Shared, headers: HeaderMap, Path(name): Path<String>, body: Bytes) -> Response {
    if !secure(&headers) {
        return refuse(StatusCode::BAD_REQUEST, "Use https:// to reach this runner");
    }
    let Some(device) = caller(&runner, &headers) else {
        return refuse(StatusCode::UNAUTHORIZED, "This device is not paired with the runner");
    };
    if !OPS.contains(&name.as_str()) {
        return refuse(StatusCode::NOT_FOUND, "The runner does not do that");
    }
    let given: Value = if body.is_empty() { json!({}) } else { serde_json::from_slice(&body).unwrap_or(json!({})) };
    if let Some(mut doc) = runner.core.db.get("device", &device) {
        let now = chrono::Utc::now().timestamp_millis();
        if now - doc["last"].as_i64().unwrap_or(0) > 60_000 {
            doc["last"] = json!(now);
            let _ = runner.core.db.put("device", &device, &doc);
        }
    }
    match name.as_str() {
        "about" => {
            let mut found = about(&runner);
            let state = runner.core.call("state", json!({})).await.unwrap_or(Value::Null);
            found["signedIn"] = state["signedIn"].clone();
            found["user"] = state["user"].clone();
            found["login"] = state["login"].clone();
            found["device"] = json!(device);
            answer(StatusCode::OK, found)
        }
        "deviceForget" | "deviceRevoke" => {
            let target = if name == "deviceForget" { device } else { given["id"].as_str().unwrap_or("").to_string() };
            if target.is_empty() || !target.chars().all(|c| c.is_ascii_alphanumeric()) {
                return refuse(StatusCode::BAD_REQUEST, "Choose a device");
            }
            runner.core.store.save(&format!("device.{target}"), None);
            let _ = runner.core.db.remove("device", &target);
            answer(StatusCode::OK, json!({}))
        }
        _ => match runner.core.call(&name, given).await {
            Ok(found) => answer(StatusCode::OK, found),
            Err(error) => {
                let status = if error.status == 401 { 409 } else { error.status };
                answer(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_REQUEST), json!({ "error": error.message }))
            }
        },
    }
}

#[tokio::main]
async fn main() {
    if std::env::var("AEMU_HOME").map(|found| found.trim().is_empty()).unwrap_or(true) {
        if std::path::Path::new("/data").is_dir() {
            std::env::set_var("AEMU_HOME", "/data");
        }
    }
    if let Ok(extra) = std::env::var("AEMU_EXTRA_CA") {
        match std::fs::read_to_string(extra.trim()) {
            Ok(added) => {
                let system = ["/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/cert.pem"]
                    .iter()
                    .find_map(|file| std::fs::read_to_string(file).ok())
                    .unwrap_or_default();
                let folder = std::path::PathBuf::from(std::env::var("AEMU_HOME").unwrap_or_else(|_| ".".into())).join(".aemu");
                let _ = std::fs::create_dir_all(&folder);
                let bundle = folder.join("ca-bundle.pem");
                if std::fs::write(&bundle, format!("{system}\n{added}\n")).is_ok() {
                    std::env::set_var("SSL_CERT_FILE", &bundle);
                    std::env::set_var("GIT_SSL_CAINFO", &bundle);
                    std::env::set_var("CURL_CA_BUNDLE", &bundle);
                    println!("Trusting the extra certificate in {}.", extra.trim());
                }
            }
            Err(error) => eprintln!("The certificate file in AEMU_EXTRA_CA could not be read: {error}"),
        }
    }
    let core = Arc::new(Core::new(Store::desktop(), false));
    core.attach();
    core.set_runner();
    let id = match core.db.setting("runnerId").and_then(|value| value.as_str().map(String::from)) {
        Some(found) => found,
        None => {
            let made = random_hex(8);
            let _ = core.db.set_setting("runnerId", &json!(made));
            made
        }
    };
    let name = std::env::var("AEMU_NAME").ok().filter(|given| !given.trim().is_empty()).unwrap_or_else(|| "AEMU runner".to_string());
    let port: u16 = std::env::var("AEMU_PORT").ok().and_then(|given| given.parse().ok()).unwrap_or(4790);
    let _ = core.call("state", json!({})).await;
    if !core.signed_in() {
        if let Ok(token) = std::env::var("AEMU_GITHUB_TOKEN") {
            if !token.trim().is_empty() {
                match core.call("loginToken", json!({ "token": token.trim() })).await {
                    Ok(_) => println!("Signed in to GitHub with the token from AEMU_GITHUB_TOKEN."),
                    Err(error) => eprintln!("The token in AEMU_GITHUB_TOKEN was not accepted: {}", error.message),
                }
            }
        }
    }
    tokio::spawn(schedule::engine(core.clone()));
    let preset: String = std::env::var("AEMU_PAIR_CODE").unwrap_or_default().chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase();
    let code = if preset.len() >= 8 { preset } else { random_hex(4).to_uppercase() };
    let runner = Arc::new(Runner {
        core: core.clone(),
        id: id.clone(),
        name: name.clone(),
        pairing: Mutex::new(Some(Pairing { code: code.clone(), ends: Instant::now() + Duration::from_secs(30 * 60), misses: 0 })),
    });
    let app = Router::new().route("/health", get(health)).route("/pair", post(pair)).route("/api/:name", post(api)).with_state(runner);
    let listener = match tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
        Ok(found) => found,
        Err(error) => {
            eprintln!("The AEMU runner could not listen on port {port}: {error}");
            std::process::exit(1);
        }
    };
    println!("AEMU runner \"{name}\" ({id}) is listening on port {port}.");
    println!("Signed in to GitHub: {}.", if core.signed_in() { "yes" } else { "not yet (sign it in from AEMU after pairing)" });
    println!("Paired devices: {}.", core.db.list("device").len());
    println!("Pairing code: {}-{} (valid for 30 minutes, one use).", &code[..4], &code[4..]);
    println!("In AEMU open Settings, Runners, click +, and enter this runner's address and that code.");
    if let Err(error) = axum::serve(listener, app).await {
        eprintln!("The AEMU runner stopped: {error}");
    }
}
