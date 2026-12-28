use crate::core::{Core, Page, PORTS};
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode, Uri};
use axum::response::{Html, IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use axum::Router;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;

type Shared = State<Arc<Core>>;
type Params = Query<HashMap<String, String>>;

pub fn bind(core: &Core) -> std::io::Result<std::net::TcpListener> {
    for port in PORTS {
        if let Ok(listener) = std::net::TcpListener::bind(("127.0.0.1", port)) {
            listener.set_nonblocking(true)?;
            core.set_base(format!("http://127.0.0.1:{port}/"));
            return Ok(listener);
        }
    }
    Err(std::io::Error::new(std::io::ErrorKind::AddrInUse, "AEMU could not find a free port"))
}

pub async fn serve(core: Arc<Core>, listener: std::net::TcpListener) {
    let Ok(listener) = tokio::net::TcpListener::from_std(listener) else { return };
    let mut app = Router::new()
        .route("/setup", get(setup))
        .route("/setup/created", get(created))
        .route("/auth/callback", get(callback))
        .route("/callback", get(web));
    if core.dev {
        app = app.route("/api/:name", post(api)).fallback(get(asset));
    }
    let _ = axum::serve(listener, app.with_state(core)).await;
}

fn host_ok(core: &Core, headers: &HeaderMap) -> bool {
    let host = headers.get(header::HOST).and_then(|value| value.to_str().ok()).unwrap_or("");
    let port = core.port();
    host == format!("127.0.0.1:{port}") || host == format!("localhost:{port}")
}

fn forbidden() -> Response {
    (StatusCode::FORBIDDEN, "Forbidden").into_response()
}

fn show(page: Page) -> Response {
    match page {
        Page::Html(status, body) => (
            StatusCode::from_u16(status).unwrap_or(StatusCode::OK),
            [(header::CACHE_CONTROL, "no-store")],
            Html(body),
        )
            .into_response(),
        Page::Redirect(url) => Redirect::to(&url).into_response(),
    }
}

fn param<'a>(params: &'a HashMap<String, String>, key: &str) -> &'a str {
    params.get(key).map(String::as_str).unwrap_or("")
}

async fn setup(State(core): Shared, headers: HeaderMap, Query(params): Params) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    show(core.setup_page(param(&params, "state")))
}

async fn created(State(core): Shared, headers: HeaderMap, Query(params): Params) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    show(core.created_page(param(&params, "state"), param(&params, "code")).await)
}

async fn callback(State(core): Shared, headers: HeaderMap, Query(params): Params) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    show(core.callback_page(params.get("state").map(String::as_str), param(&params, "code")).await)
}

async fn web(State(core): Shared, headers: HeaderMap, Query(params): Params) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    show(core.web_page(params.get("state").map(String::as_str), param(&params, "code")).await)
}

async fn api(State(core): Shared, headers: HeaderMap, Path(name): Path<String>, body: Bytes) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    if headers.get("x-aemu-key").and_then(|value| value.to_str().ok()) != Some(core.key.as_str()) {
        return forbidden();
    }
    let body: Value = if body.is_empty() { Value::Null } else { serde_json::from_slice(&body).unwrap_or(Value::Null) };
    let called = if name.starts_with("host") { crate::host::call(&name, body).await } else { core.call(&name, body).await };
    let (status, payload) = match called {
        Ok(value) => (StatusCode::OK, value),
        Err(error) => (
            StatusCode::from_u16(error.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
            json!({ "error": error.message }),
        ),
    };
    (status, [(header::CONTENT_TYPE, "application/json; charset=utf-8"), (header::CACHE_CONTROL, "no-store")], payload.to_string())
        .into_response()
}

async fn asset(State(core): Shared, headers: HeaderMap, uri: Uri) -> Response {
    if !host_ok(&core, &headers) {
        return forbidden();
    }
    let name = match uri.path() {
        "/" => "index.html",
        other => other.trim_start_matches('/'),
    };
    let kind = match name.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        _ => return (StatusCode::NOT_FOUND, "Not found").into_response(),
    };
    if name.contains("..") || name.contains('/') || name.contains('\\') {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("ui").join(name);
    match std::fs::read_to_string(file) {
        Ok(text) => {
            let text = if name == "index.html" { text.replace("__KEY__", &core.key) } else { text };
            ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "no-store")], text).into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, "Not found").into_response(),
    }
}
