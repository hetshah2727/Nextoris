//! HTTP + WebSocket API for the web app.
//!
//! ```text
//! GET  /api/health                      no auth: is the server up, which providers are on
//! GET  /api/projects                    the project registry
//! GET  /api/tasks                       every task, newest first
//! GET  /api/tasks/{id}                  { task, items }: one task with its chat
//! POST /api/tasks                       { text, projectId?, taskId?, screenshot?, tabLabel? } -> task
//! POST /api/tasks/{id}/answer           { questionId, option } -> task
//! POST /api/tasks/{id}/cancel           stop the running Claude process
//! POST /api/tasks/{id}/merge            merge the task branch into its base
//! POST /api/tasks/{id}/undo             delete the task branch
//! GET  /api/shots/{file}                a saved screenshot
//! POST /api/voice/transcribe            audio body -> { text }        (501 without a voice API)
//! POST /api/voice/speak                 { text } -> audio             (501 without a voice API)
//! GET  /ws                              live events: { type: "task" | "item" | "resync", … }
//! ```
//!
//! Everything except /api/health needs the token: `Authorization: Bearer <token>`,
//! or `?token=<token>` where a header can't be set (WebSocket, <img src>).

use std::sync::Arc;

use axum::{
    body::Bytes,
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        DefaultBodyLimit, Path, Request, State,
    },
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::broadcast::error::RecvError;
use tower_http::cors::{AllowOrigin, CorsLayer};

use crate::{
    agent::{self, Submit},
    app::App,
    error::{ApiError, ApiResult},
    model::{ChatItem, Project, Task},
    providers::Providers,
};

/// Screenshots and voice clips can be a few MB.
const BODY_LIMIT: usize = 16 * 1024 * 1024;

pub fn router(app: Arc<App>) -> Router {
    let origins: Vec<HeaderValue> = app.cfg.cors_origins.iter().filter_map(|o| o.parse().ok()).collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    let protected = Router::new()
        .route("/api/projects", get(projects))
        .route("/api/tasks", get(tasks).post(create_task))
        .route("/api/tasks/{id}", get(task))
        .route("/api/tasks/{id}/answer", post(answer))
        .route("/api/tasks/{id}/cancel", post(cancel))
        .route("/api/tasks/{id}/merge", post(merge))
        .route("/api/tasks/{id}/undo", post(undo))
        .route("/api/shots/{file}", get(shot))
        .route("/api/voice/transcribe", post(transcribe))
        .route("/api/voice/speak", post(speak))
        .route("/ws", get(ws))
        .route_layer(middleware::from_fn_with_state(app.clone(), auth));

    Router::new()
        .route("/api/health", get(health))
        .merge(protected)
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .layer(cors)
        .with_state(app)
}

async fn auth(State(app): State<Arc<App>>, req: Request, next: Next) -> Response {
    let token = &app.cfg.token;
    if token.is_empty() {
        return next.run(req).await;
    }
    let by_header = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .is_some_and(|t| t == token);
    let by_query = req
        .uri()
        .query()
        .is_some_and(|q| q.split('&').any(|kv| kv.strip_prefix("token=").is_some_and(|t| t == token)));
    if by_header || by_query {
        next.run(req).await
    } else {
        ApiError::new(StatusCode::UNAUTHORIZED, "Missing or wrong Nextoris token.").into_response()
    }
}

async fn health(State(app): State<Arc<App>>) -> Json<serde_json::Value> {
    Json(json!({
        "ok": true,
        "providers": Providers::describe(&app.cfg.providers),
        "voice": app.providers.voice.is_some(),
    }))
}

async fn projects(State(app): State<Arc<App>>) -> ApiResult<Json<Vec<Project>>> {
    Ok(Json(app.projects()?))
}

async fn tasks(State(app): State<Arc<App>>) -> Json<Vec<Task>> {
    Json(app.tasks())
}

#[derive(serde::Serialize)]
struct TaskWithChat {
    task: Task,
    items: Vec<ChatItem>,
}

async fn task(State(app): State<Arc<App>>, Path(id): Path<String>) -> ApiResult<Json<TaskWithChat>> {
    let task = app.task(&id).ok_or_else(|| ApiError::not_found("No such task."))?;
    Ok(Json(TaskWithChat { items: app.chat(&id), task }))
}

async fn create_task(State(app): State<Arc<App>>, Json(req): Json<Submit>) -> ApiResult<Json<Task>> {
    Ok(Json(agent::submit(&app, req).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnswerReq {
    question_id: String,
    option: String,
}

async fn answer(State(app): State<Arc<App>>, Path(id): Path<String>, Json(req): Json<AnswerReq>) -> ApiResult<Json<Task>> {
    Ok(Json(agent::answer(&app, &id, &req.question_id, &req.option).await?))
}

async fn cancel(State(app): State<Arc<App>>, Path(id): Path<String>) -> ApiResult<Json<serde_json::Value>> {
    if app.cancel(&id) {
        Ok(Json(json!({ "stopped": true })))
    } else {
        Err(ApiError::conflict("This task isn't running."))
    }
}

async fn merge(State(app): State<Arc<App>>, Path(id): Path<String>) -> ApiResult<Json<Task>> {
    Ok(Json(agent::merge(&app, &id).await?))
}

async fn undo(State(app): State<Arc<App>>, Path(id): Path<String>) -> ApiResult<Json<Task>> {
    Ok(Json(agent::undo(&app, &id).await?))
}

async fn shot(State(app): State<Arc<App>>, Path(file): Path<String>) -> ApiResult<Response> {
    // only names this server wrote: letters, digits, dashes, ".jpg"
    let ok = file.ends_with(".jpg")
        && file.trim_end_matches(".jpg").chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !ok {
        return Err(ApiError::not_found("No such screenshot."));
    }
    let bytes = tokio::fs::read(app.shots_dir().join(&file)).await.map_err(|_| ApiError::not_found("No such screenshot."))?;
    Ok(([(header::CONTENT_TYPE, "image/jpeg"), (header::CACHE_CONTROL, "private, max-age=86400")], bytes).into_response())
}

fn no_voice() -> ApiError {
    ApiError::new(
        StatusCode::NOT_IMPLEMENTED,
        "No voice API is configured on the server, so the browser's own speech is used.",
    )
}

async fn transcribe(State(app): State<Arc<App>>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<serde_json::Value>> {
    let voice = app.providers.voice.clone().ok_or_else(no_voice)?;
    let mime = headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("audio/webm").to_string();
    let text = voice.transcribe(body, &mime).await?;
    Ok(Json(json!({ "text": text })))
}

#[derive(Deserialize)]
struct SpeakReq {
    text: String,
}

async fn speak(State(app): State<Arc<App>>, Json(req): Json<SpeakReq>) -> ApiResult<Response> {
    let voice = app.providers.voice.clone().ok_or_else(no_voice)?;
    let (audio, mime) = voice.speak(&req.text).await?;
    Ok(([(header::CONTENT_TYPE, mime)], audio).into_response())
}

async fn ws(State(app): State<Arc<App>>, upgrade: WebSocketUpgrade) -> Response {
    upgrade.on_upgrade(move |socket| client(app, socket))
}

/// Forwards every task/chat change to one connected web app.
async fn client(app: Arc<App>, mut socket: WebSocket) {
    let mut rx = app.subscribe();
    loop {
        tokio::select! {
            ev = rx.recv() => {
                let text = match ev {
                    Ok(ev) => match serde_json::to_string(&ev) {
                        Ok(t) => t,
                        Err(_) => continue,
                    },
                    // fell behind: tell the app to refetch instead of missing events
                    Err(RecvError::Lagged(_)) => r#"{"type":"resync"}"#.to_string(),
                    Err(RecvError::Closed) => break,
                };
                if socket.send(Message::Text(text.into())).await.is_err() {
                    break;
                }
            }
            msg = socket.recv() => match msg {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {}
            }
        }
    }
}
