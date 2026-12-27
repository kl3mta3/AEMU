use base64::Engine;
use futures::StreamExt;
use rand::RngCore;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::Digest;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::io::AsyncWriteExt;

const API: &str = "https://api.github.com";
const TOKEN_URL: &str = "https://github.com/login/oauth/access_token";
const DEVICE_URL: &str = "https://github.com/login/device/code";
const SESSION_WORKFLOW: &str = "aemu-session.yml";
const SESSION_YAML: &str = include_str!("../../workflows/aemu-session.yml");
const OAUTH_CLIENT: &str = "Ov23liryR5afmEMtFbMF";
const OAUTH_SCOPE: &str = "repo workflow read:org";
const MAX_FILE: u64 = 40 * 1024 * 1024;
const MAX_FILES: usize = 20000;
const MAX_CHANGED: usize = 450;
const WAIT_MS: u64 = 15 * 60 * 1000;
pub const PORTS: [u16; 5] = [4780, 4781, 4782, 4783, 4784];

#[derive(Debug, Serialize)]
pub struct Fail {
    pub status: u16,
    pub message: String,
}

pub type Res<T = Value> = Result<T, Fail>;

fn fail(message: impl Into<String>) -> Fail {
    Fail { status: 400, message: message.into() }
}

fn signed_out() -> Fail {
    Fail { status: 401, message: "Not signed in".into() }
}

impl From<reqwest::Error> for Fail {
    fn from(error: reqwest::Error) -> Fail {
        Fail { status: 502, message: format!("Could not reach GitHub: {}", error.without_url()) }
    }
}

impl From<std::io::Error> for Fail {
    fn from(error: std::io::Error) -> Fail {
        Fail { status: 500, message: error.to_string() }
    }
}

pub enum Page {
    Html(u16, String),
    Redirect(String),
}

pub enum Store {
    Keyring,
    Memory(Mutex<HashMap<String, String>>),
}

impl Store {
    pub fn memory() -> Store {
        Store::Memory(Mutex::new(HashMap::new()))
    }

    fn load(&self, name: &str) -> Option<String> {
        match self {
            Store::Keyring => {
                if let Some(found) = keyring::Entry::new("AEMU", name).ok().and_then(|entry| entry.get_password().ok()) {
                    return Some(found);
                }
                let old = keyring::Entry::new("IEMU", name).ok()?;
                let found = old.get_password().ok()?;
                self.save(name, Some(&found));
                let _ = old.delete_credential();
                Some(found)
            }
            Store::Memory(map) => map.lock().unwrap().get(name).cloned(),
        }
    }

    fn save(&self, name: &str, value: Option<&str>) {
        match self {
            Store::Keyring => {
                if let Ok(entry) = keyring::Entry::new("AEMU", name) {
                    let _ = match value {
                        Some(text) => entry.set_password(text),
                        None => entry.delete_credential(),
                    };
                }
            }
            Store::Memory(map) => {
                let mut map = map.lock().unwrap();
                match value {
                    Some(text) => map.insert(name.to_string(), text.to_string()),
                    None => map.remove(name),
                };
            }
        }
    }
}

#[derive(Default, Clone, Serialize, Deserialize)]
struct AppInfo {
    #[serde(default)]
    id: u64,
    #[serde(default)]
    slug: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    owner: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    client_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    app: Option<AppInfo>,
}

#[derive(PartialEq)]
enum Kind {
    Setup,
    Auth,
}

struct Pending {
    kind: Kind,
    state: Option<String>,
    org: String,
    expires: u64,
}

struct Device {
    code: String,
    user_code: String,
    verify_url: String,
    client: String,
    interval: u64,
    next: u64,
    expires: u64,
    error: Option<String>,
}

#[derive(Default)]
struct Session {
    device: Option<Device>,
    refresh_client: Option<String>,
    token: Option<String>,
    refresh: Option<String>,
    expires: u64,
    user: Option<Value>,
    secret: Option<String>,
    config: Config,
    pending: Option<Pending>,
    folder: Option<PathBuf>,
}

pub struct Core {
    pub dev: bool,
    pub key: String,
    http: reqwest::Client,
    store: Store,
    session: Mutex<Session>,
    renewing: tokio::sync::Mutex<()>,
    base: OnceLock<String>,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|time| time.as_millis() as u64).unwrap_or(0)
}

fn random_hex(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buffer);
    buffer.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn word(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
}

fn code_ok(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn workflow_file(text: &str) -> bool {
    word(text) && (text.ends_with(".yml") || text.ends_with(".yaml"))
}

fn text<'a>(body: &'a Value, key: &str) -> &'a str {
    body.get(key).and_then(Value::as_str).unwrap_or("").trim()
}

fn need_repo(body: &Value) -> Res<String> {
    let repo = text(body, "repo");
    let mut parts = repo.split('/');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(owner), Some(name), None) if word(owner) && word(name) => Ok(repo.to_string()),
        _ => Err(fail("Pick a repository first")),
    }
}

fn need_id(body: &Value) -> Res<u64> {
    body.get("id")
        .and_then(|value| value.as_u64().or_else(|| value.as_str().and_then(|text| text.parse().ok())))
        .filter(|id| *id > 0)
        .ok_or_else(|| fail("Bad id"))
}

fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

struct Scan {
    files: Vec<(String, PathBuf, u64)>,
    skipped: Vec<String>,
}

fn scan(root: &std::path::Path) -> Scan {
    let mut found = Scan { files: Vec::new(), skipped: Vec::new() };
    let walk = ignore::WalkBuilder::new(root)
        .hidden(false)
        .require_git(false)
        .filter_entry(|entry| entry.file_name() != ".git")
        .build();
    for entry in walk.flatten() {
        if !entry.file_type().map(|kind| kind.is_file()).unwrap_or(false) {
            continue;
        }
        let Ok(inside) = entry.path().strip_prefix(root) else { continue };
        let name = inside.components().map(|part| part.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/");
        if name.is_empty() {
            continue;
        }
        let size = entry.metadata().map(|data| data.len()).unwrap_or(0);
        if size > MAX_FILE {
            found.skipped.push(name);
            continue;
        }
        found.files.push((name, entry.path().to_path_buf(), size));
        if found.files.len() > MAX_FILES {
            break;
        }
    }
    found
}

fn blob_sha(bytes: &[u8]) -> String {
    let mut hasher = sha1::Sha1::new();
    hasher.update(format!("blob {}\0", bytes.len()).as_bytes());
    hasher.update(bytes);
    hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

fn branch_ok(name: &str) -> bool {
    !name.is_empty() && !name.contains("..") && name.chars().all(|c| c.is_ascii_alphanumeric() || "_.-/".contains(c))
}

fn config_file() -> PathBuf {
    home().join(".aemu").join("config.json")
}

fn adopt_old_config() {
    let new = config_file();
    let old = home().join(".iemu").join("config.json");
    if new.exists() || !old.exists() {
        return;
    }
    if let Some(dir) = new.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if std::fs::copy(&old, &new).is_ok() {
        let _ = std::fs::remove_file(&old);
        let _ = std::fs::remove_dir(home().join(".iemu"));
    }
}

fn downloads_dir() -> PathBuf {
    dirs::download_dir().unwrap_or_else(|| home().join("Downloads")).join("AEMU")
}

pub fn esc(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;")
}

pub fn page(title: &str, body: &str) -> String {
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{title}</title><style>body{{font:16px \"Segoe UI\",system-ui,sans-serif;background:#0e1014;color:#e6e9ef;display:grid;place-items:center;height:100vh;margin:0}}main{{max-width:460px;padding:24px;text-align:center}}p{{color:#8b93a3}}button{{font:inherit;padding:10px 18px;border-radius:7px;border:0;background:#4f8cff;color:#fff;cursor:pointer}}</style></head><body><main><h1>{title}</h1>{body}</main></body></html>",
        title = esc(title),
        body = body
    )
}

fn expired_page() -> Page {
    Page::Html(400, page("This link has expired", "<p>Go back to AEMU and start again.</p>"))
}

fn scalar(value: &serde_yaml::Value) -> String {
    match value {
        serde_yaml::Value::String(text) => text.clone(),
        serde_yaml::Value::Bool(flag) => flag.to_string(),
        serde_yaml::Value::Number(number) => number.to_string(),
        _ => String::new(),
    }
}

fn dispatch_inputs(source: &str) -> (bool, Vec<Value>) {
    let none = (false, Vec::new());
    let Ok(doc) = serde_yaml::from_str::<serde_yaml::Value>(source) else { return none };
    let Some(top) = doc.as_mapping() else { return none };
    let Some(on) = top.iter().find(|(key, _)| key.as_str() == Some("on") || key.as_bool() == Some(true)).map(|(_, value)| value) else {
        return none;
    };
    match on {
        serde_yaml::Value::String(name) => (name == "workflow_dispatch", Vec::new()),
        serde_yaml::Value::Sequence(items) => (items.iter().any(|item| item.as_str() == Some("workflow_dispatch")), Vec::new()),
        serde_yaml::Value::Mapping(events) => {
            let Some(dispatch) = events.get("workflow_dispatch") else { return none };
            let mut inputs = Vec::new();
            if let Some(specs) = dispatch.get("inputs").and_then(|value| value.as_mapping()) {
                for (name, spec) in specs {
                    let field = |key: &str| spec.get(key).map(scalar).unwrap_or_default();
                    let options: Vec<String> = spec
                        .get("options")
                        .and_then(|value| value.as_sequence())
                        .map(|items| items.iter().map(scalar).collect())
                        .unwrap_or_default();
                    let kind = field("type");
                    inputs.push(json!({
                        "name": scalar(name),
                        "description": field("description"),
                        "type": if kind.is_empty() { "string".to_string() } else { kind },
                        "default": field("default"),
                        "required": spec.get("required").and_then(|value| value.as_bool()).unwrap_or(false),
                        "options": options
                    }));
                }
            }
            (true, inputs)
        }
        _ => none,
    }
}

fn slim_run(run: &Value) -> Value {
    json!({
        "id": run["id"],
        "name": if run["display_title"].is_string() { run["display_title"].clone() } else { run["name"].clone() },
        "workflow": run["name"],
        "status": run["status"],
        "conclusion": run["conclusion"],
        "branch": run["head_branch"],
        "event": run["event"],
        "created": run["created_at"],
        "updated": run["updated_at"],
        "url": run["html_url"]
    })
}

fn slim_artifact(artifact: &Value) -> Value {
    json!({
        "id": artifact["id"],
        "name": artifact["name"],
        "size": artifact["size_in_bytes"],
        "expired": artifact["expired"],
        "created": artifact["created_at"],
        "runId": artifact["workflow_run"]["id"]
    })
}

fn slim_repo(repo: &Value) -> Value {
    json!({
        "full": repo["full_name"],
        "owner": repo["owner"]["login"],
        "name": repo["name"],
        "private": repo["private"],
        "pushed": repo["pushed_at"],
        "canPush": repo["permissions"]["push"].as_bool().unwrap_or(false)
    })
}

fn items(value: &Value, key: &str) -> Vec<Value> {
    value.get(key).and_then(Value::as_array).cloned().unwrap_or_default()
}

impl Core {
    pub fn new(store: Store, dev: bool) -> Core {
        if matches!(store, Store::Keyring) {
            adopt_old_config();
        }
        let config = std::fs::read_to_string(config_file())
            .ok()
            .and_then(|text| serde_json::from_str::<Config>(&text).ok())
            .unwrap_or_default();
        let secret = store.load("secret");
        Core {
            dev,
            key: random_hex(24),
            http: reqwest::Client::builder().user_agent("aemu").build().expect("could not build the HTTP client"),
            store,
            session: Mutex::new(Session { config, secret, ..Session::default() }),
            renewing: tokio::sync::Mutex::new(()),
            base: OnceLock::new(),
        }
    }

    pub fn set_base(&self, url: String) {
        let _ = self.base.set(url);
    }

    pub fn base(&self) -> &str {
        self.base.get().map(String::as_str).unwrap_or("")
    }

    pub fn port(&self) -> u16 {
        self.base().trim_end_matches('/').rsplit(':').next().and_then(|port| port.parse().ok()).unwrap_or(0)
    }

    fn save_config(&self) {
        let text = serde_json::to_string_pretty(&self.session.lock().unwrap().config).unwrap_or_default();
        let file = config_file();
        if let Some(dir) = file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(file, text);
    }

    fn sign_out(&self) {
        {
            let mut session = self.session.lock().unwrap();
            session.token = None;
            session.refresh = None;
            session.expires = 0;
            session.user = None;
            session.device = None;
            session.refresh_client = None;
        }
    }

    fn live(&self, kind: Kind, state: Option<&str>) -> bool {
        let session = self.session.lock().unwrap();
        match &session.pending {
            Some(pending) if pending.kind == kind && now() < pending.expires => match &pending.state {
                Some(expected) => state == Some(expected.as_str()),
                None => true,
            },
            _ => false,
        }
    }

    async fn set_token(&self, token: String, refresh: Option<String>, expires: u64) -> Res<()> {
        {
            let mut session = self.session.lock().unwrap();
            session.token = Some(token);
            session.refresh = refresh;
            session.expires = expires;
        }
        match self.gh(Method::GET, "/user", None).await {
            Ok(user) => {
                self.session.lock().unwrap().user = Some(user);
                Ok(())
            }
            Err(error) => {
                let mut session = self.session.lock().unwrap();
                session.token = None;
                session.refresh = None;
                session.expires = 0;
                session.user = None;
                Err(error)
            }
        }
    }

    async fn grant(&self, body: Value) -> Res<()> {
        let answer: Value = self
            .http
            .post(TOKEN_URL)
            .header("Accept", "application/json")
            .json(&body)
            .send()
            .await?
            .json()
            .await
            .unwrap_or(Value::Null);
        let Some(token) = answer["access_token"].as_str() else {
            return Err(Fail {
                status: 401,
                message: answer["error_description"].as_str().unwrap_or("GitHub did not accept the sign-in").to_string(),
            });
        };
        let expires = answer["expires_in"].as_u64().map(|seconds| now() + seconds * 1000).unwrap_or(0);
        self.set_token(token.to_string(), answer["refresh_token"].as_str().map(String::from), expires).await
    }

    fn renew_due(&self) -> bool {
        let session = self.session.lock().unwrap();
        session.refresh.is_some() && session.expires > 0 && now() + 120_000 >= session.expires
    }

    async fn fresh(&self) -> Res<()> {
        if !self.renew_due() {
            return Ok(());
        }
        let _guard = self.renewing.lock().await;
        if !self.renew_due() {
            return Ok(());
        }
        let body = {
            let session = self.session.lock().unwrap();
            let mut body = json!({
                "client_id": session.refresh_client.clone().or_else(|| session.config.client_id.clone()),
                "grant_type": "refresh_token",
                "refresh_token": session.refresh
            });
            if session.refresh_client.is_none() {
                if let Some(secret) = &session.secret {
                    body["client_secret"] = json!(secret);
                }
            }
            body
        };
        let answer: Value = self
            .http
            .post(TOKEN_URL)
            .header("Accept", "application/json")
            .json(&body)
            .send()
            .await?
            .json()
            .await
            .unwrap_or(Value::Null);
        let Some(token) = answer["access_token"].as_str() else {
            self.sign_out();
            return Err(Fail { status: 401, message: "Your sign-in expired. Sign in again.".into() });
        };
        {
            let mut session = self.session.lock().unwrap();
            session.token = Some(token.to_string());
            session.refresh = answer["refresh_token"].as_str().map(String::from);
            session.expires = answer["expires_in"].as_u64().map(|seconds| now() + seconds * 1000).unwrap_or(0);
        }
        Ok(())
    }

    fn token(&self) -> Res<String> {
        self.session.lock().unwrap().token.clone().ok_or_else(signed_out)
    }

    async fn gh(&self, method: Method, path: &str, body: Option<Value>) -> Res {
        self.token()?;
        self.fresh().await?;
        let token = self.token()?;
        let mut request = self
            .http
            .request(method, format!("{API}{path}"))
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .bearer_auth(token);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let response = request.send().await?;
        let status = response.status();
        if status.as_u16() == 204 {
            return Ok(Value::Null);
        }
        let raw = response.text().await?;
        let data: Value = serde_json::from_str(&raw).unwrap_or(Value::String(raw));
        if !status.is_success() {
            let message = data["message"].as_str().map(String::from).unwrap_or_else(|| format!("GitHub answered {}", status.as_u16()));
            return Err(Fail { status: status.as_u16(), message });
        }
        Ok(data)
    }

    pub async fn call(&self, name: &str, body: Value) -> Res {
        let result = match name {
            "state" => self.state(),
            "setupStart" => self.setup_start(&body),
            "resetApp" => self.reset_app(),
            "loginStart" => self.login_start(),
            "loginToken" => self.login_token(&body).await,
            "loginDevice" => self.login_device(&body).await,
            "devicePoll" => self.device_poll().await,
            "logout" => {
                self.sign_out();
                self.session.lock().unwrap().pending = None;
                Ok(json!({}))
            }
            "repos" => self.repos().await,
            "repo" => self.repo(&body).await,
            "workflow" => self.workflow(&body).await,
            "install" => self.install(&body).await,
            "start" => self.start(&body).await,
            "runs" => self.runs(&body).await,
            "run" => self.run(&body).await,
            "download" => self.download(&body).await,
            "createRepo" => self.create_repo(&body).await,
            "pickFolder" => self.pick_folder().await,
            "push" => self.push(&body).await,
            "reveal" => self.reveal(&body),
            "open" => self.open(&body),
            _ => Err(Fail { status: 404, message: "Not found".into() }),
        };
        if let Err(error) = &result {
            if error.status == 401 {
                self.sign_out();
            }
        }
        result
    }

    fn state(&self) -> Res {
        let session = self.session.lock().unwrap();
        Ok(json!({
            "signedIn": session.token.is_some() && session.user.is_some(),
            "user": session.user.as_ref().map(|user| json!({ "login": user["login"], "name": user["name"], "avatar": user["avatar_url"] })),
            "appReady": session.config.app.is_some() && session.secret.is_some(),
            "appName": session.config.app.as_ref().map(|app| app.name.clone()).unwrap_or_default(),
            "pending": session.pending.as_ref().map(|pending| now() < pending.expires).unwrap_or(false),
            "login": session.device.as_ref().map(|device| json!({ "userCode": device.user_code, "verifyUrl": device.verify_url, "error": device.error })),
            "downloadsDir": downloads_dir().to_string_lossy(),
            "sessionWorkflow": SESSION_WORKFLOW
        }))
    }

    fn setup_start(&self, body: &Value) -> Res {
        let org = text(body, "org");
        if !org.is_empty() && !word(org) {
            return Err(fail("That is not a valid organization name"));
        }
        let state = random_hex(16);
        self.session.lock().unwrap().pending =
            Some(Pending { kind: Kind::Setup, state: Some(state.clone()), org: org.to_string(), expires: now() + WAIT_MS });
        Ok(json!({ "url": format!("{}setup?state={}", self.base(), state) }))
    }

    fn reset_app(&self) -> Res {
        {
            let mut session = self.session.lock().unwrap();
            session.config.app = None;
            session.config.client_id = None;
            session.secret = None;
            session.pending = None;
        }
        self.save_config();
        self.store.save("secret", None);
        Ok(json!({}))
    }

    fn login_start(&self) -> Res {
        let mut session = self.session.lock().unwrap();
        let client = match (&session.config.app, &session.secret, &session.config.client_id) {
            (Some(_), Some(_), Some(client)) => client.clone(),
            _ => return Err(fail("Connect GitHub first")),
        };
        let state = random_hex(16);
        session.pending = Some(Pending { kind: Kind::Auth, state: Some(state.clone()), org: String::new(), expires: now() + WAIT_MS });
        let redirect = urlencoding::encode(&format!("{}auth/callback", self.base())).into_owned();
        Ok(json!({
            "url": format!(
                "https://github.com/login/oauth/authorize?client_id={}&redirect_uri={}&state={}",
                urlencoding::encode(&client),
                redirect,
                state
            )
        }))
    }

    async fn login_token(&self, body: &Value) -> Res {
        let token = text(body, "token");
        if token.len() < 20 || token.len() > 400 || !code_ok(token) {
            return Err(fail("That does not look like a GitHub token"));
        }
        match self.set_token(token.to_string(), None, 0).await {
            Ok(()) => Ok(json!({})),
            Err(error) if error.status == 401 => Err(fail("GitHub rejected that token")),
            Err(error) => Err(fail(error.message)),
        }
    }

    async fn login_device(&self, body: &Value) -> Res {
        let given = text(body, "clientId");
        let client = if given.is_empty() { OAUTH_CLIENT } else { given };
        if !word(client) {
            return Err(fail("Enter the GitHub App client ID first"));
        }
        let answer: Value = self
            .http
            .post(DEVICE_URL)
            .header("Accept", "application/json")
            .json(&json!({ "client_id": client, "scope": OAUTH_SCOPE }))
            .send()
            .await?
            .json()
            .await
            .unwrap_or(Value::Null);
        let (Some(code), Some(user_code), Some(verify_url)) =
            (answer["device_code"].as_str(), answer["user_code"].as_str(), answer["verification_uri"].as_str())
        else {
            let reason = answer["error_description"].as_str().or(answer["error"].as_str()).unwrap_or("GitHub refused to start the sign-in");
            return Err(fail(reason));
        };
        let interval = answer["interval"].as_u64().unwrap_or(5) * 1000;
        self.session.lock().unwrap().device = Some(Device {
            code: code.to_string(),
            user_code: user_code.to_string(),
            verify_url: verify_url.to_string(),
            client: client.to_string(),
            interval,
            next: now() + interval,
            expires: now() + answer["expires_in"].as_u64().unwrap_or(900) * 1000,
            error: None,
        });
        Ok(json!({}))
    }

    async fn device_poll(&self) -> Res {
        let (code, client) = {
            let mut session = self.session.lock().unwrap();
            let Some(device) = session.device.as_mut() else { return Ok(json!({})) };
            if device.error.is_some() || now() < device.next {
                return Ok(json!({}));
            }
            if now() > device.expires {
                device.error = Some("The sign-in code expired".into());
                return Ok(json!({}));
            }
            device.next = now() + device.interval;
            (device.code.clone(), device.client.clone())
        };
        let answer: Value = self
            .http
            .post(TOKEN_URL)
            .header("Accept", "application/json")
            .json(&json!({ "client_id": client, "device_code": code, "grant_type": "urn:ietf:params:oauth:grant-type:device_code" }))
            .send()
            .await?
            .json()
            .await
            .unwrap_or(Value::Null);
        if let Some(token) = answer["access_token"].as_str() {
            let expires = answer["expires_in"].as_u64().map(|seconds| now() + seconds * 1000).unwrap_or(0);
            let result = self.set_token(token.to_string(), answer["refresh_token"].as_str().map(String::from), expires).await;
            let mut session = self.session.lock().unwrap();
            match result {
                Ok(()) => {
                    session.device = None;
                    session.refresh_client = Some(client);
                }
                Err(error) => {
                    if let Some(device) = session.device.as_mut() {
                        device.error = Some(error.message);
                    }
                }
            }
            return Ok(json!({}));
        }
        let mut session = self.session.lock().unwrap();
        if let Some(device) = session.device.as_mut() {
            match answer["error"].as_str() {
                Some("authorization_pending") | None => {}
                Some("slow_down") => device.interval += 5000,
                Some(other) => device.error = Some(answer["error_description"].as_str().unwrap_or(other).to_string()),
            }
        }
        Ok(json!({}))
    }

    async fn repos(&self) -> Res {
        let app_mode = self.token()?.starts_with("ghu_");
        let mut all: Vec<Value> = Vec::new();
        let mut manage: Option<String> = None;
        let mut slug: Option<String> = None;
        let mut connected: Vec<Value> = Vec::new();
        if app_mode {
            let found = self.gh(Method::GET, "/user/installations?per_page=100", None).await?;
            for installation in items(&found, "installations") {
                connected.push(installation["account"]["login"].clone());
                if slug.is_none() {
                    slug = installation["app_slug"].as_str().map(String::from);
                }
                let id = installation["id"].as_u64().unwrap_or(0);
                for number in 1..=5 {
                    let batch = self
                        .gh(Method::GET, &format!("/user/installations/{id}/repositories?per_page=100&page={number}"), None)
                        .await?;
                    let list = items(&batch, "repositories");
                    let count = list.len();
                    all.extend(list);
                    if count < 100 {
                        break;
                    }
                }
            }
        } else {
            for number in 1..=5 {
                let batch = self
                    .gh(
                        Method::GET,
                        &format!("/user/repos?per_page=100&page={number}&sort=pushed&affiliation=owner,collaborator,organization_member"),
                        None,
                    )
                    .await?;
                let list = batch.as_array().cloned().unwrap_or_default();
                let count = list.len();
                all.extend(list);
                if count < 100 {
                    break;
                }
            }
        }
        if app_mode {
            if slug.is_none() {
                slug = self.session.lock().unwrap().config.app.as_ref().map(|app| app.slug.clone());
            }
            manage = slug.as_ref().map(|slug| format!("https://github.com/apps/{slug}/installations/new"));
        }
        let orgs: Vec<Value> = match self.gh(Method::GET, "/user/orgs?per_page=100", None).await {
            Ok(found) => found.as_array().map(|list| list.iter().map(|org| json!({ "login": org["login"], "id": org["id"] })).collect()).unwrap_or_default(),
            Err(_) => Vec::new(),
        };
        Ok(json!({
            "repos": all.iter().map(slim_repo).collect::<Vec<_>>(),
            "orgs": orgs,
            "connected": connected,
            "manageUrl": manage,
            "pickUrl": slug.as_ref().map(|slug| format!("https://github.com/apps/{slug}/installations/select_target")),
            "appMode": app_mode
        }))
    }

    async fn create_repo(&self, body: &Value) -> Res {
        let name = text(body, "name");
        if !word(name) || name.len() > 100 {
            return Err(fail("Use only letters, numbers, dots, dashes and underscores in the repository name"));
        }
        let owner = text(body, "owner");
        let me = self.session.lock().unwrap().user.as_ref().and_then(|user| user["login"].as_str().map(String::from)).unwrap_or_default();
        let path = if owner.is_empty() || owner.eq_ignore_ascii_case(&me) {
            "/user/repos".to_string()
        } else if word(owner) {
            format!("/orgs/{owner}/repos")
        } else {
            return Err(fail("Pick an organization first"));
        };
        let private = body.get("private").and_then(Value::as_bool).unwrap_or(true);
        let made = self.gh(Method::POST, &path, Some(json!({ "name": name, "private": private, "auto_init": true }))).await?;
        Ok(json!({ "repo": slim_repo(&made) }))
    }

    async fn upload_blob(&self, repo: &str, name: &str, path: &std::path::Path) -> Res<(String, String)> {
        let bytes = tokio::fs::read(path).await?;
        let content = base64::engine::general_purpose::STANDARD.encode(bytes);
        let made = self.gh(Method::POST, &format!("/repos/{repo}/git/blobs"), Some(json!({ "content": content, "encoding": "base64" }))).await?;
        let sha = made["sha"].as_str().ok_or_else(|| fail("GitHub did not store a file"))?.to_string();
        Ok((name.to_string(), sha))
    }

    async fn pick_folder(&self) -> Res {
        let Some(picked) = rfd::AsyncFileDialog::new().set_title("Choose the folder to upload").pick_folder().await else {
            return Ok(json!({ "picked": false }));
        };
        let root = picked.path().to_path_buf();
        let walked = root.clone();
        let found = tokio::task::spawn_blocking(move || scan(&walked)).await.map_err(|_| fail("Could not read that folder"))?;
        if found.files.len() > MAX_FILES {
            return Err(fail(format!("That folder has more than {MAX_FILES} files. Pick a smaller folder or add a .gitignore.")));
        }
        let bytes: u64 = found.files.iter().map(|file| file.2).sum();
        self.session.lock().unwrap().folder = Some(root.clone());
        Ok(json!({ "picked": true, "path": root.to_string_lossy(), "files": found.files.len(), "bytes": bytes, "skipped": found.skipped }))
    }

    async fn push(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let branch = text(body, "ref");
        if !branch_ok(branch) {
            return Err(fail("Pick a branch first"));
        }
        let given = text(body, "message");
        let message = if given.is_empty() { "Update from AEMU" } else { given };
        let prune = body.get("prune").and_then(Value::as_bool).unwrap_or(false);
        let Some(root) = self.session.lock().unwrap().folder.clone() else {
            return Err(fail("Choose a folder first"));
        };

        let head = self.gh(Method::GET, &format!("/repos/{repo}/git/ref/heads/{branch}"), None).await?;
        let parent = head["object"]["sha"].as_str().ok_or_else(|| fail("That branch has no commits yet"))?.to_string();
        let commit = self.gh(Method::GET, &format!("/repos/{repo}/git/commits/{parent}"), None).await?;
        let base = commit["tree"]["sha"].as_str().ok_or_else(|| fail("GitHub did not return the branch contents"))?.to_string();
        let tree = self.gh(Method::GET, &format!("/repos/{repo}/git/trees/{base}?recursive=1"), None).await?;
        if prune && tree["truncated"].as_bool().unwrap_or(false) {
            return Err(fail("This repository is too large to compare for deletions. Untick the delete option."));
        }
        let mut remote: HashMap<String, (String, String)> = HashMap::new();
        for item in items(&tree, "tree") {
            if item["type"] == "blob" {
                if let (Some(path), Some(sha), Some(mode)) = (item["path"].as_str(), item["sha"].as_str(), item["mode"].as_str()) {
                    remote.insert(path.to_string(), (sha.to_string(), mode.to_string()));
                }
            }
        }

        let known = remote.clone();
        let walked = root.clone();
        let (local, changed) = tokio::task::spawn_blocking(move || {
            let found = scan(&walked);
            let mut names: Vec<String> = Vec::new();
            let mut changed: Vec<(String, PathBuf)> = Vec::new();
            for (name, path, _) in found.files {
                let Ok(bytes) = std::fs::read(&path) else { continue };
                if known.get(&name).map(|(sha, _)| sha.as_str()) != Some(blob_sha(&bytes).as_str()) {
                    changed.push((name.clone(), path));
                }
                names.push(name);
            }
            (names, changed)
        })
        .await
        .map_err(|_| fail("Could not read that folder"))?;
        if local.is_empty() {
            return Err(fail("That folder has no files to upload"));
        }
        if changed.len() > MAX_CHANGED {
            return Err(fail(format!(
                "{} files are new or changed. GitHub accepts about {MAX_CHANGED} per upload this way; upload a smaller part first.",
                changed.len()
            )));
        }

        let mut uploads: Vec<Res<(String, String)>> = Vec::new();
        for group in changed.chunks(4) {
            let mut batch = futures::stream::FuturesUnordered::new();
            for (name, path) in group {
                batch.push(self.upload_blob(&repo, name, path));
            }
            while let Some(result) = batch.next().await {
                uploads.push(result);
            }
        }

        let mut entries: Vec<Value> = Vec::new();
        for upload in uploads {
            let (name, sha) = upload?;
            let mode = remote.get(&name).map(|(_, mode)| mode.clone()).unwrap_or_else(|| "100644".to_string());
            entries.push(json!({ "path": name, "mode": mode, "type": "blob", "sha": sha }));
        }
        let mut deleted = 0;
        if prune {
            let kept: std::collections::HashSet<&String> = local.iter().collect();
            for (name, (_, mode)) in &remote {
                if !kept.contains(name) {
                    entries.push(json!({ "path": name, "mode": mode, "type": "blob", "sha": Value::Null }));
                    deleted += 1;
                }
            }
        }
        if entries.is_empty() {
            return Ok(json!({ "changed": 0, "deleted": 0 }));
        }
        let made = self.gh(Method::POST, &format!("/repos/{repo}/git/trees"), Some(json!({ "base_tree": base, "tree": entries }))).await?;
        let new_tree = made["sha"].as_str().ok_or_else(|| fail("GitHub did not build the file list"))?;
        let saved = self
            .gh(Method::POST, &format!("/repos/{repo}/git/commits"), Some(json!({ "message": message, "tree": new_tree, "parents": [parent] })))
            .await?;
        let sha = saved["sha"].as_str().ok_or_else(|| fail("GitHub did not create the commit"))?.to_string();
        self.gh(Method::PATCH, &format!("/repos/{repo}/git/refs/heads/{branch}"), Some(json!({ "sha": sha }))).await?;
        Ok(json!({ "changed": changed.len(), "deleted": deleted, "url": format!("https://github.com/{repo}/commit/{sha}") }))
    }

    async fn repo(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let info_path = format!("/repos/{repo}");
        let workflows_path = format!("/repos/{repo}/actions/workflows?per_page=100");
        let branches_path = format!("/repos/{repo}/branches?per_page=100");
        let (info, workflows, branches) = tokio::join!(
            self.gh(Method::GET, &info_path, None),
            self.gh(Method::GET, &workflows_path, None),
            self.gh(Method::GET, &branches_path, None)
        );
        let (info, workflows, branches) = (info?, workflows?, branches?);
        let list: Vec<Value> = items(&workflows, "workflows")
            .iter()
            .filter(|workflow| workflow["state"] == "active")
            .filter_map(|workflow| {
                let file = workflow["path"].as_str()?.strip_prefix(".github/workflows/")?;
                Some(json!({ "id": workflow["id"], "name": workflow["name"], "file": file }))
            })
            .collect();
        let installed = list.iter().any(|workflow| workflow["file"] == SESSION_WORKFLOW);
        Ok(json!({
            "defaultBranch": info["default_branch"],
            "private": info["private"],
            "canPush": info["permissions"]["push"].as_bool().unwrap_or(false),
            "url": info["html_url"],
            "workflows": list,
            "branches": branches.as_array().map(|list| list.iter().map(|branch| branch["name"].clone()).collect::<Vec<_>>()).unwrap_or_default(),
            "sessionInstalled": installed
        }))
    }

    async fn workflow(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let file = text(body, "file");
        if !workflow_file(file) {
            return Err(fail("Pick a workflow first"));
        }
        let branch = text(body, "ref");
        let query = if branch.is_empty() { String::new() } else { format!("?ref={}", urlencoding::encode(branch)) };
        let found = self.gh(Method::GET, &format!("/repos/{repo}/contents/.github/workflows/{file}{query}"), None).await?;
        let packed: String = found["content"].as_str().unwrap_or("").chars().filter(|c| !c.is_whitespace()).collect();
        let bytes = base64::engine::general_purpose::STANDARD.decode(packed).unwrap_or_default();
        let (startable, inputs) = dispatch_inputs(&String::from_utf8_lossy(&bytes));
        Ok(json!({ "startable": startable, "inputs": inputs }))
    }

    async fn install(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let named = text(body, "name");
        let file = if named.is_empty() { SESSION_WORKFLOW } else { named };
        if !workflow_file(file) {
            return Err(fail("A workflow file must end in .yml or .yaml"));
        }
        let content = match body.get("content").and_then(Value::as_str) {
            Some(given) if !given.is_empty() => given.to_string(),
            _ => SESSION_YAML.to_string(),
        };
        let info = self.gh(Method::GET, &format!("/repos/{repo}"), None).await?;
        let branch = info["default_branch"].as_str().unwrap_or("main").to_string();
        let target = format!("/repos/{repo}/contents/.github/workflows/{file}");
        let existing = match self.gh(Method::GET, &format!("{target}?ref={}", urlencoding::encode(&branch)), None).await {
            Ok(found) => found["sha"].as_str().map(String::from),
            Err(error) if error.status == 404 => None,
            Err(error) => return Err(error),
        };
        let mut payload = json!({
            "message": format!("{} {file}", if existing.is_some() { "Update" } else { "Add" }),
            "content": base64::engine::general_purpose::STANDARD.encode(content.replace("\r\n", "\n")),
            "branch": branch
        });
        if let Some(sha) = &existing {
            payload["sha"] = json!(sha);
        }
        self.gh(Method::PUT, &target, Some(payload)).await?;
        Ok(json!({ "file": file, "branch": branch, "updated": existing.is_some() }))
    }

    async fn start(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let workflow = text(body, "workflow");
        if !workflow_file(workflow) {
            return Err(fail("Pick a workflow first"));
        }
        let branch = text(body, "ref");
        if branch.is_empty() {
            return Err(fail("Pick a branch first"));
        }
        let mut inputs = serde_json::Map::new();
        if let Some(given) = body.get("inputs").and_then(Value::as_object) {
            for (name, value) in given {
                let as_text = match value {
                    Value::String(text) => text.clone(),
                    other => other.to_string(),
                };
                inputs.insert(name.clone(), Value::String(as_text));
            }
        }
        self.gh(
            Method::POST,
            &format!("/repos/{repo}/actions/workflows/{workflow}/dispatches"),
            Some(json!({ "ref": branch, "inputs": inputs })),
        )
        .await?;
        Ok(json!({}))
    }

    async fn runs(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let data = self.gh(Method::GET, &format!("/repos/{repo}/actions/runs?per_page=25"), None).await?;
        Ok(Value::Array(items(&data, "workflow_runs").iter().map(slim_run).collect()))
    }

    async fn run(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let id = need_id(body)?;
        let jobs_path = format!("/repos/{repo}/actions/runs/{id}/jobs?per_page=50");
        let artifacts_path = format!("/repos/{repo}/actions/runs/{id}/artifacts?per_page=100");
        let (jobs, artifacts) = tokio::join!(self.gh(Method::GET, &jobs_path, None), self.gh(Method::GET, &artifacts_path, None));
        let (jobs, artifacts) = (jobs?, artifacts?);
        let jobs: Vec<Value> = items(&jobs, "jobs")
            .iter()
            .map(|job| {
                let labels: Vec<String> = items(job, "labels").iter().filter_map(|label| label.as_str().map(String::from)).collect();
                let steps: Vec<Value> = items(job, "steps")
                    .iter()
                    .map(|step| json!({ "name": step["name"], "status": step["status"], "conclusion": step["conclusion"] }))
                    .collect();
                json!({
                    "id": job["id"],
                    "name": job["name"],
                    "status": job["status"],
                    "conclusion": job["conclusion"],
                    "runner": labels.join(", "),
                    "steps": steps
                })
            })
            .collect();
        Ok(json!({ "jobs": jobs, "artifacts": items(&artifacts, "artifacts").iter().map(slim_artifact).collect::<Vec<_>>() }))
    }

    async fn download(&self, body: &Value) -> Res {
        let repo = need_repo(body)?;
        let id = need_id(body)?;
        self.fresh().await?;
        let token = self.token()?;
        let mut response = self
            .http
            .get(format!("{API}/repos/{repo}/actions/artifacts/{id}/zip"))
            .header("Accept", "application/vnd.github+json")
            .bearer_auth(token)
            .send()
            .await?;
        let status = response.status().as_u16();
        if !response.status().is_success() {
            return Err(Fail {
                status: if status == 401 { 401 } else { 400 },
                message: if status == 410 { "This build has expired on GitHub".into() } else { format!("Download failed ({status})") },
            });
        }
        let mut safe: String = text(body, "name").chars().map(|c| if word(&c.to_string()) { c } else { '_' }).take(80).collect();
        if safe.is_empty() {
            safe = "artifact".into();
        }
        let dir = downloads_dir().join(repo.replace('/', "__"));
        tokio::fs::create_dir_all(&dir).await?;
        let file = dir.join(format!("{safe}-{id}.zip"));
        let mut out = tokio::fs::File::create(&file).await?;
        let mut size: u64 = 0;
        while let Some(chunk) = response.chunk().await? {
            size += chunk.len() as u64;
            out.write_all(&chunk).await?;
        }
        out.flush().await?;
        Ok(json!({ "file": file.to_string_lossy(), "size": size }))
    }

    fn reveal(&self, body: &Value) -> Res {
        let root = downloads_dir();
        std::fs::create_dir_all(&root)?;
        let given = text(body, "file");
        let target = if given.is_empty() { root.clone() } else { PathBuf::from(given) };
        if !target.starts_with(&root) || target.components().any(|part| matches!(part, std::path::Component::ParentDir)) {
            return Err(fail("Not a downloaded file"));
        }
        let is_file = target.is_file();
        let mut command;
        if cfg!(target_os = "windows") {
            command = std::process::Command::new("explorer.exe");
            if is_file {
                command.arg(format!("/select,{}", target.display()));
            } else {
                command.arg(&root);
            }
        } else if cfg!(target_os = "macos") {
            command = std::process::Command::new("open");
            if is_file {
                command.arg("-R");
            }
            command.arg(if is_file { &target } else { &root });
        } else {
            command = std::process::Command::new("xdg-open");
            command.arg(if is_file { target.parent().unwrap_or(&root) } else { &root });
        }
        let _ = command.spawn();
        Ok(json!({}))
    }

    fn open(&self, body: &Value) -> Res {
        let url = text(body, "url");
        let local = !self.base().is_empty() && url.starts_with(self.base());
        if !local && !url.starts_with("https://github.com/") {
            return Err(fail("AEMU only opens GitHub links"));
        }
        open::that(url).map_err(|error| fail(error.to_string()))?;
        Ok(json!({}))
    }

    pub fn setup_page(&self, state: &str) -> Page {
        if !self.live(Kind::Setup, Some(state)) {
            return expired_page();
        }
        let org = self.session.lock().unwrap().pending.as_ref().map(|pending| pending.org.clone()).unwrap_or_default();
        let port = self.port();
        let mut ports = vec![port];
        ports.extend(PORTS.iter().copied().filter(|other| *other != port));
        let manifest = json!({
            "name": format!("AEMU-Action-Execution-{:06}", rand::thread_rng().next_u32() % 1_000_000),
            "url": "https://github.com",
            "description": "Lets the AEMU desktop app start and watch GitHub Actions runs.",
            "redirect_url": format!("{}setup/created", self.base()),
            "callback_urls": ports.iter().map(|each| format!("http://127.0.0.1:{each}/auth/callback")).collect::<Vec<_>>(),
            "public": true,
            "request_oauth_on_install": true,
            "default_permissions": { "contents": "write", "actions": "write", "workflows": "write", "metadata": "read" }
        });
        let action = if org.is_empty() {
            "https://github.com/settings/apps/new".to_string()
        } else {
            format!("https://github.com/organizations/{}/settings/apps/new", urlencoding::encode(&org))
        };
        let form = format!(
            "<p>Taking you to GitHub to create your private AEMU app.</p><form id=\"go\" method=\"post\" action=\"{}?state={}\"><input type=\"hidden\" name=\"manifest\" value=\"{}\"><button>Continue to GitHub</button></form><script>document.getElementById('go').submit()</script>",
            esc(&action),
            esc(state),
            esc(&manifest.to_string())
        );
        Page::Html(200, page("Opening GitHub", &form))
    }

    pub async fn created_page(&self, state: &str, code: &str) -> Page {
        if !self.live(Kind::Setup, Some(state)) || !code_ok(code) {
            return expired_page();
        }
        let answer = self
            .http
            .post(format!("{API}/app-manifests/{code}/conversions"))
            .header("Accept", "application/vnd.github+json")
            .send()
            .await;
        let created: Value = match answer {
            Ok(response) => response.json().await.unwrap_or(Value::Null),
            Err(_) => Value::Null,
        };
        let (Some(client), Some(secret), Some(slug)) =
            (created["client_id"].as_str(), created["client_secret"].as_str(), created["slug"].as_str())
        else {
            let reason = created["message"].as_str().unwrap_or("Go back to AEMU and try again.");
            return Page::Html(502, page("GitHub did not finish creating the app", &format!("<p>{}</p>", esc(reason))));
        };
        {
            let mut session = self.session.lock().unwrap();
            session.config.app = Some(AppInfo {
                id: created["id"].as_u64().unwrap_or(0),
                slug: slug.to_string(),
                name: created["name"].as_str().unwrap_or(slug).to_string(),
                owner: created["owner"]["login"].as_str().map(String::from),
            });
            session.config.client_id = Some(client.to_string());
            session.secret = Some(secret.to_string());
            session.pending = Some(Pending { kind: Kind::Auth, state: None, org: String::new(), expires: now() + WAIT_MS });
        }
        self.save_config();
        self.store.save("secret", Some(secret));
        Page::Redirect(format!("https://github.com/apps/{}/installations/new", urlencoding::encode(slug)))
    }

    pub async fn callback_page(&self, state: Option<&str>, code: &str) -> Page {
        if !self.live(Kind::Auth, state) || !code_ok(code) {
            return expired_page();
        }
        let body = {
            let session = self.session.lock().unwrap();
            json!({ "client_id": session.config.client_id, "client_secret": session.secret, "code": code })
        };
        match self.grant(body).await {
            Ok(()) => {
                self.session.lock().unwrap().pending = None;
                Page::Html(200, page("You are signed in", "<p>Close this tab and go back to AEMU.</p>"))
            }
            Err(error) => Page::Html(400, page("Sign-in did not complete", &format!("<p>{}</p>", esc(&error.message)))),
        }
    }
}
