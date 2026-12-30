use serde_json::{json, Value};
use std::time::Duration;
use tauri_plugin_updater::UpdaterExt;

const REPO: &str = "kl3mta3/AEMU";

fn kind() -> &'static str {
    if option_env!("AEMU_STORE").is_some() {
        return "store";
    }
    if cfg!(debug_assertions) {
        return "test";
    }
    let exe = std::env::current_exe().unwrap_or_default();
    if cfg!(target_os = "windows") {
        let beside = exe.parent().map(|folder| folder.join("uninstall.exe").exists()).unwrap_or(false);
        if beside {
            return "installer";
        }
        let path = exe.to_string_lossy().to_ascii_lowercase();
        return if path.contains("\\program files") { "msi" } else { "portable" };
    }
    if cfg!(target_os = "macos") {
        return if exe.to_string_lossy().contains(".app/Contents/MacOS") { "installer" } else { "portable" };
    }
    if std::env::var_os("APPIMAGE").is_some() {
        "installer"
    } else {
        "package"
    }
}

fn parts(version: &str) -> Option<[u64; 3]> {
    let clean = version.trim().trim_start_matches('v');
    let clean = clean.split(['-', '+']).next().unwrap_or("");
    let mut found = clean.split('.').map(|part| part.parse::<u64>().ok());
    Some([found.next()??, found.next()??, found.next().unwrap_or(Some(0))?])
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("AEMU-updater").timeout(Duration::from_secs(20)).build().map_err(|error| error.to_string())
}

async fn manifest_url(http: &reqwest::Client, pre: bool) -> Result<String, String> {
    if !pre {
        return Ok(format!("https://github.com/{REPO}/releases/latest/download/latest.json"));
    }
    let list: Value = http
        .get(format!("https://api.github.com/repos/{REPO}/releases?per_page=15"))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| error.without_url().to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    let mut best: Option<([u64; 3], String)> = None;
    for release in list.as_array().cloned().unwrap_or_default() {
        if release["draft"] == true {
            continue;
        }
        let Some(version) = parts(release["tag_name"].as_str().unwrap_or("")) else { continue };
        let asset = release["assets"].as_array().and_then(|assets| assets.iter().find(|asset| asset["name"] == "latest.json")).and_then(|asset| asset["browser_download_url"].as_str());
        if let Some(address) = asset {
            if best.as_ref().map(|(had, _)| version > *had).unwrap_or(true) {
                best = Some((version, address.to_string()));
            }
        }
    }
    best.map(|(_, address)| address).ok_or_else(|| "No release with update files was found.".to_string())
}

#[tauri::command]
pub async fn update_check(app: tauri::AppHandle, pre: Option<bool>) -> Result<Value, String> {
    let current = app.package_info().version.to_string();
    let kind = kind();
    let mut answer = json!({ "current": current, "kind": kind, "can": kind == "installer", "found": Value::Null, "page": format!("https://github.com/{REPO}/releases") });
    if kind == "store" {
        return Ok(answer);
    }
    let http = client()?;
    let address = manifest_url(&http, pre.unwrap_or(false)).await?;
    let response = http.get(&address).send().await.map_err(|error| format!("GitHub could not be reached: {}", error.without_url()))?;
    if response.status().as_u16() == 404 {
        return Ok(answer);
    }
    if !response.status().is_success() {
        return Err(format!("GitHub answered {} when asked for the newest version.", response.status().as_u16()));
    }
    let manifest: Value = response.json().await.map_err(|_| "The update details on GitHub could not be read.".to_string())?;
    let newest = manifest["version"].as_str().unwrap_or("");
    let (Some(have), Some(offered)) = (parts(&current), parts(newest)) else { return Ok(answer) };
    if offered > have {
        let notes: String = manifest["notes"].as_str().unwrap_or("").chars().take(4000).collect();
        answer["found"] = json!({ "version": newest.trim_start_matches('v'), "notes": notes, "page": format!("https://github.com/{REPO}/releases/tag/v{}", newest.trim_start_matches('v')) });
    }
    Ok(answer)
}

#[tauri::command]
pub async fn update_install(app: tauri::AppHandle, pre: Option<bool>) -> Result<(), String> {
    if kind() != "installer" {
        return Err("This copy of AEMU cannot update itself. Download the new version instead.".into());
    }
    let http = client()?;
    let address = manifest_url(&http, pre.unwrap_or(false)).await?;
    let address = address.parse().map_err(|_| "The update address is not valid.".to_string())?;
    let updater = app.updater_builder().endpoints(vec![address]).map_err(|error| error.to_string())?.build().map_err(|error| error.to_string())?;
    let found = updater.check().await.map_err(|error| format!("The update could not be checked: {error}"))?;
    let Some(update) = found else { return Err("AEMU is already up to date.".into()) };
    update.download_and_install(|_, _| {}, || {}).await.map_err(|error| format!("The update could not be installed: {error}"))?;
    app.restart();
}
