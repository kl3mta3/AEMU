use std::{env, fs, path::Path};

fn main() {
    let file = Path::new("../keys/oauth-client-secret.txt");
    println!("cargo:rerun-if-env-changed=AEMU_OAUTH_SECRET");
    if file.exists() {
        println!("cargo:rerun-if-changed={}", file.display());
    }
    let given = env::var("AEMU_OAUTH_SECRET").unwrap_or_else(|_| fs::read_to_string(file).unwrap_or_default());
    let secret = given.trim();
    if secret.is_empty() {
        println!("cargo:warning=AEMU_OAUTH_SECRET is not set, so this build can only sign in with a code.");
    }
    println!("cargo:rustc-env=AEMU_OAUTH_SECRET={secret}");
    tauri_build::build()
}
