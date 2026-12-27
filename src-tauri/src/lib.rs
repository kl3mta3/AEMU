mod core;
mod server;

use crate::core::{Core, Fail, Store};
use serde_json::Value;
use std::sync::Arc;

#[tauri::command]
async fn api(core: tauri::State<'_, Arc<Core>>, name: String, body: Option<Value>) -> Result<Value, Fail> {
    core.call(&name, body.unwrap_or(Value::Null)).await
}

fn serve_only() {
    let runtime = tokio::runtime::Runtime::new().expect("could not start the runtime");
    runtime.block_on(async {
        let core = Arc::new(Core::new(Store::memory(), true));
        let listener = server::bind(&core).expect("could not find a free port");
        println!("AEMU running at {}", core.base());
        server::serve(core, listener).await;
    });
}

pub fn run() {
    if cfg!(debug_assertions) && std::env::args().any(|arg| arg == "--serve") {
        serve_only();
        return;
    }

    let core = Arc::new(Core::new(Store::Keyring, false));
    let managed = core.clone();
    tauri::Builder::default()
        .manage(managed)
        .setup(move |_app| {
            let listener = server::bind(&core)?;
            tauri::async_runtime::spawn(server::serve(core.clone(), listener));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![api])
        .run(tauri::generate_context!())
        .expect("error while running AEMU");
}
