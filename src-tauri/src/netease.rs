//! Desktop-only NetEase catalog, player and account library. No generic SDK routes.
//! Cookies never cross IPC, including on failed requests.
use crate::storage::StorageState;
use ncm_api_rs::{create_client, ApiClient, ApiResponse, NcmError, Query};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::future::Future;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use tauri::State;
use tokio::sync::Mutex;

mod discovery;
mod library;
mod playback;
#[cfg(test)]
mod tests;

pub(crate) const SESSION_KEY: &str = "desktop.netease.session.v1";
const AUTH: &str = "NETEASE_AUTH";
const STALE: &str = "NETEASE_STALE";
const INVALID: &str = "NETEASE_INVALID";
const NETWORK: &str = "NETEASE_NETWORK";
const STORAGE: &str = "NETEASE_STORAGE";
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Profile {
    user_id: String,
    nickname: String,
    avatar: String,
}

#[derive(Serialize, Deserialize)]
struct Session {
    profile: Profile,
    cookie: String,
}

struct Login {
    ticket: String,
    key: String,
    created: Instant,
    authorized: Option<Session>,
}

struct Playlist {
    owner: String,
    id: String,
    updated: Instant,
    summary: Value,
    tracks: Vec<i64>,
}

#[derive(Default)]
pub struct NeteaseState {
    client: OnceLock<ApiClient>,
    pending: Mutex<Option<Login>>,
    playlist: Mutex<Option<Playlist>>,
    writes: Mutex<()>,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase")]
pub enum SessionRequest {
    Profile,
    Verify { uid: String },
    Start,
    Poll { ticket: String },
    Cancel { ticket: String },
    Accept { ticket: String },
    Logout { uid: String },
}

#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "camelCase")]
pub enum CatalogRequest {
    Stream {
        id: String,
        level: playback::Level,
    },
    Lyrics {
        id: String,
    },
    Hot,
    Search {
        keywords: String,
        r#type: u16,
        limit: usize,
        offset: usize,
    },
    Daily,
    Roam {
        mode: String,
    },
    Heartbeat {
        id: String,
        playlist: String,
    },
    UserPlaylists {
        limit: usize,
        offset: usize,
    },
    Recommend {
        limit: usize,
    },
    PlaylistDetail {
        id: String,
    },
    PlaylistPage {
        id: String,
        limit: usize,
        offset: usize,
    },
    LikedIds,
    #[serde(untagged)]
    Discovery(discovery::Request),
    // Library writes use the same operation tag but have their own strict schema.
    #[serde(untagged)]
    Mutation(library::Mutation),
}

fn read_session(store: &StorageState) -> Result<Option<Session>> {
    store
        .kv_get(SESSION_KEY)
        .map_err(|_| STORAGE)?
        .map(|raw| serde_json::from_str(&raw).map_err(|_| STORAGE))
        .transpose()
}

fn query_for(store: &StorageState, uid: &str) -> Result<Query> {
    if uid.is_empty() {
        return Ok(Query::new());
    }
    let session = read_session(store)?.ok_or(AUTH)?;
    if session.profile.user_id != uid {
        return Err(STALE);
    }
    Ok(Query::new().cookie(&session.cookie))
}

fn cookie_header(cookies: &[String]) -> Result<String> {
    let mut map = BTreeMap::new();
    for cookie in cookies {
        let pair = cookie.split(';').next().unwrap_or_default().trim();
        if let Some((name, value)) = pair.split_once('=') {
            if value.is_empty() || pair.contains(['\r', '\n']) {
                continue;
            }
            map.insert(name, value);
        }
    }
    if !map.contains_key("MUSIC_U") {
        return Err(AUTH);
    }
    Ok(map
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; "))
}

fn code(body: &Value) -> i64 {
    body["code"]
        .as_i64()
        .or_else(|| body["code"].as_str()?.parse().ok())
        .unwrap_or_default()
}

async fn request(
    f: impl Future<Output = std::result::Result<ApiResponse, NcmError>>,
) -> Result<ApiResponse> {
    // Do not propagate SDK errors. Upstream responses may contain private fields.
    match tokio::time::timeout(Duration::from_secs(18), f).await {
        Ok(Ok(response)) => Ok(response),
        Ok(Err(e))
            if e.is_auth_required() || e.response().is_some_and(|r| code(&r.body) == 301) =>
        {
            Err(AUTH)
        }
        _ => Err(NETWORK),
    }
}

async fn body(
    f: impl Future<Output = std::result::Result<ApiResponse, NcmError>>,
) -> Result<Value> {
    let mut data = request(f).await?.body;
    match code(&data) {
        301 | 401 => Err(AUTH),
        200 => {
            if let Some(obj) = data.as_object_mut() {
                obj.remove("cookie");
                obj.remove("token");
            }
            Ok(data)
        }
        _ => Err(NETWORK),
    }
}

fn public_profile(data: &Value) -> Result<Profile> {
    let p = &data["profile"];
    let uid = p["userId"].as_u64().filter(|id| *id > 0).ok_or(AUTH)?;
    if data["account"]["id"].as_u64().is_some_and(|id| id != uid) {
        return Err(AUTH);
    }
    let avatar = p["avatarUrl"]
        .as_str()
        .and_then(|raw| url::Url::parse(raw).ok())
        .filter(|url| {
            matches!(url.scheme(), "http" | "https")
                && url
                    .host_str()
                    .is_some_and(|h| h.ends_with(".music.126.net") || h.ends_with(".music.163.com"))
        })
        .map(|mut url| {
            let _ = url.set_scheme("https");
            url.to_string()
        })
        .unwrap_or_default();
    Ok(Profile {
        user_id: uid.to_string(),
        nickname: p["nickname"].as_str().unwrap_or_default().to_owned(),
        avatar,
    })
}

impl NeteaseState {
    fn api(&self) -> &ApiClient {
        self.client.get_or_init(|| create_client(None))
    }

    async fn start(&self) -> Result<Value> {
        // Reserve the slot before awaiting the network. A late response from
        // a dismissed dialog cannot replace the next dialog's ticket.
        let ticket = hex::encode(rand::random::<[u8; 16]>());
        *self.pending.lock().await = Some(Login {
            ticket: ticket.clone(),
            key: String::new(),
            authorized: None,
            created: Instant::now(),
        });
        let res = body(self.api().login_qr_key(&Query::new())).await?;
        let key = res["data"]["unikey"]
            .as_str()
            .filter(|k| !k.is_empty())
            .ok_or(INVALID)?;
        let q = Query::new().param("key", key).param("platform", "web");
        let qr = body(self.api().login_qr_create(&q)).await?;
        let url = qr["data"]["qrurl"]
            .as_str()
            .filter(|s| s.starts_with("https://music.163.com/login?codekey="))
            .ok_or(INVALID)?;
        let mut guard = self.pending.lock().await;
        guard
            .as_mut()
            .filter(|p| p.ticket == ticket)
            .ok_or(STALE)?
            .key = key.to_owned();
        Ok(json!({"ticket":ticket, "url":url}))
    }

    async fn poll(&self, ticket: &str) -> Result<Value> {
        let key = {
            let guard = self.pending.lock().await;
            let login = guard.as_ref().filter(|p| p.ticket == ticket).ok_or(STALE)?;
            if login.created.elapsed() >= Duration::from_secs(180) {
                return Ok(json!("expired"));
            }
            if login.authorized.is_some() {
                return Ok(json!("success"));
            }
            login.key.clone()
        };
        let q = Query::new().param("key", &key).param("platform", "web");
        let response = request(self.api().login_qr_check(&q)).await?;
        match code(&response.body) {
            800 => Ok(json!("expired")),
            801 => Ok(json!("waiting")),
            802 => Ok(json!("scanned")),
            803 => {
                let cookie = cookie_header(&response.cookie)?;
                let profile = public_profile(
                    &body(self.api().login_status(&Query::new().cookie(&cookie))).await?,
                )?;
                // A closed dialog must never replace a session. Only a second,
                // explicit accept after player suspension writes to storage.
                let mut guard = self.pending.lock().await;
                let login = guard.as_mut().filter(|p| p.ticket == ticket).ok_or(STALE)?;
                login.authorized = Some(Session { profile, cookie });
                Ok(json!("success"))
            }
            _ => Err(NETWORK),
        }
    }

    async fn session(&self, store: &StorageState, req: SessionRequest) -> Result<Value> {
        use SessionRequest::*;
        match req {
            Profile => Ok(json!(read_session(store)?.map(|s| s.profile))),
            Verify { uid } => {
                let q = query_for(store, &uid)?;
                let profile = public_profile(&body(self.api().login_status(&q)).await?)?;
                if profile.user_id != uid {
                    return Err(AUTH);
                }
                Ok(json!(profile))
            }
            Start => self.start().await,
            Poll { ticket } => self.poll(&ticket).await,
            Cancel { ticket } => {
                let mut guard = self.pending.lock().await;
                if guard.as_ref().is_some_and(|p| p.ticket == ticket) {
                    *guard = None;
                }
                Ok(Value::Null)
            }
            Accept { ticket } => {
                let mut guard = self.pending.lock().await;
                let session = guard
                    .as_ref()
                    .filter(|p| {
                        p.ticket == ticket && p.created.elapsed() < Duration::from_secs(180)
                    })
                    .and_then(|p| p.authorized.as_ref())
                    .ok_or(STALE)?;
                let serialized = serde_json::to_string(session).map_err(|_| STORAGE)?;
                store
                    .kv_set(SESSION_KEY, &serialized)
                    .map_err(|_| STORAGE)?;
                let result = json!(session.profile);
                *guard = None;
                drop(guard);
                self.playlist.lock().await.take();
                Ok(result)
            }
            Logout { uid } => {
                let mut guard = self.pending.lock().await;
                if read_session(store)?.is_some_and(|s| s.profile.user_id != uid) {
                    return Err(STALE);
                }
                store.kv_delete(SESSION_KEY).map_err(|_| STORAGE)?;
                *guard = None;
                drop(guard);
                self.playlist.lock().await.take();
                Ok(Value::Null)
            }
        }
    }

    async fn playlist(
        &self,
        q: Query,
        owner: &str,
        id: String,
        page: Option<(usize, usize)>,
    ) -> Result<Value> {
        if !id.parse::<u64>().is_ok_and(|id| id > 0) {
            return Err(INVALID);
        }
        // The detail and first page arrive concurrently. Share one short-lived
        // index and never send the entire track or subscriber list across IPC.
        let mut cache = self.playlist.lock().await;
        if !cache.as_ref().is_some_and(|pl| {
            pl.owner == owner && pl.id == id && pl.updated.elapsed() < Duration::from_secs(60)
        }) {
            let mut res = body(self.api().playlist_detail(&q.clone().param("id", &id))).await?;
            let mut summary = res["playlist"].take();
            if summary["id"].as_u64().map(|n| n.to_string()).as_ref() != Some(&id) {
                return Err(INVALID);
            }
            let tracks = track_ids(&summary)?;
            if let Some(p) = summary.as_object_mut() {
                p.remove("tracks");
                p.remove("trackIds");
                p.remove("subscribers");
            }
            *cache = Some(Playlist {
                owner: owner.to_string(),
                id,
                updated: Instant::now(),
                summary,
                tracks,
            });
        }
        let pl = cache.as_ref().ok_or(INVALID)?;
        let Some((limit, offset)) = page else {
            return Ok(json!({"code":200,"playlist":pl.summary}));
        };
        let total = pl.tracks.len();
        let ids = pl
            .tracks
            .iter()
            .skip(offset)
            .take(limit)
            .copied()
            .collect::<Vec<_>>();
        drop(cache);
        let mut songs = Vec::new();
        if !ids.is_empty() {
            let csv = ids
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(",");
            let mut result = body(self.api().song_detail(&q.param("ids", &csv))).await?;
            let items = result["songs"].as_array_mut().ok_or(INVALID)?;
            let by_id: HashMap<i64, Value> = items
                .drain(..)
                .filter_map(|v| Some((v["id"].as_i64()?, v)))
                .collect();
            songs = ids.iter().filter_map(|i| by_id.get(i).cloned()).collect();
        }
        Ok(
            json!({"code":200,"songs":songs,"total":total,"hasMore":offset.saturating_add(limit)<total}),
        )
    }

    async fn catalog(&self, store: &StorageState, uid: &str, req: CatalogRequest) -> Result<Value> {
        use CatalogRequest::*;
        let q = query_for(store, uid)?;
        match req {
            Stream { id, level } => playback::stream(self.api(), q, &id, level).await,
            Lyrics { id } => playback::lyrics(self.api(), q, &id).await,
            Hot => body(self.api().search_hot_detail(&q)).await,
            Search {
                keywords,
                r#type: kind,
                limit,
                offset,
            } => {
                let clean = keywords.trim();
                if clean.is_empty()
                    || clean.chars().count() > 256
                    || !matches!(kind, 1 | 10 | 100 | 1000 | 1006)
                {
                    return Err(INVALID);
                }
                let q = paged(q, limit, offset, 100)?
                    .param("keywords", clean)
                    .param("type", &kind.to_string());
                let mut out = body(self.api().cloudsearch(&q)).await?;
                if kind == 1006 {
                    if let Some(songs) = out["result"]["songs"].as_array_mut() {
                        for song in songs {
                            if let Some(obj) = song.as_object_mut() {
                                obj.remove("lyrics");
                            }
                        }
                    }
                }
                Ok(out)
            }
            Daily
            | Roam { .. }
            | Heartbeat { .. }
            | UserPlaylists { .. }
            | LikedIds
            | Mutation(_)
                if uid.is_empty() =>
            {
                Err(AUTH)
            }
            Roam { mode } => {
                let (mode, scene) = match mode.as_str() {
                    "default" => ("DEFAULT", ""),
                    "familiar" => ("FAMILIAR", ""),
                    "explore" => ("EXPLORE", ""),
                    "focus" => ("SCENE_RCMD", "FOCUS"),
                    "relax" => ("SCENE_RCMD", "RELAX"),
                    "sleep" => ("SCENE_RCMD", "SLEEP_HELP"),
                    "rain" => ("SCENE_RCMD", "RAINY"),
                    "coffee" => ("SCENE_RCMD", "COFFEE_SHOP"),
                    "commute" => ("SCENE_RCMD", "COMMUTE"),
                    _ => return Err(INVALID),
                };
                let q = q
                    .param("mode", mode)
                    .param("submode", scene)
                    .param("limit", "6");
                body(self.api().personal_fm_mode(&q)).await
            }
            Heartbeat { id, playlist } => {
                library::id_number(&id)?;
                library::id_number(&playlist)?;
                let q = q
                    .param("id", &id)
                    .param("pid", &playlist)
                    .param("sid", &id)
                    .param("count", "12");
                body(self.api().playmode_intelligence_list(&q)).await
            }
            Discovery(request) => request.run(self, store, uid, q).await,
            LikedIds => library::liked_ids(self.api(), q, uid).await,
            Mutation(edit) => self.update_library(store, uid, q, edit).await,
            Daily => body(self.api().recommend_songs(&q)).await,
            UserPlaylists { limit, offset } => {
                let arg = paged(q, limit, offset, 100)?.param("uid", uid);
                body(self.api().user_playlist(&arg)).await
            }
            Recommend { limit } => body(self.api().personalized(&paged(q, limit, 0, 50)?)).await,
            PlaylistDetail { id } => self.playlist(q, uid, id, None).await,
            PlaylistPage { id, limit, offset } => {
                if !(1..=250).contains(&limit) {
                    return Err(INVALID);
                }
                self.playlist(q, uid, id, Some((limit, offset))).await
            }
        }
    }
}

fn track_ids(summary: &Value) -> Result<Vec<i64>> {
    if summary["trackCount"].as_u64() == Some(0) && summary["trackIds"].is_null() {
        return Ok(vec![]);
    }
    summary["trackIds"]
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .map(|v| v["id"].as_i64().filter(|id| *id > 0).ok_or(INVALID))
        .collect()
}

fn paged(q: Query, limit: usize, offset: usize, max: usize) -> Result<Query> {
    if !(1..=max).contains(&limit) || offset > i32::MAX as usize {
        return Err(INVALID);
    }
    Ok(q.param("limit", &limit.to_string())
        .param("offset", &offset.to_string()))
}

#[tauri::command]
pub async fn ncm_session(
    state: State<'_, NeteaseState>,
    store: State<'_, Arc<StorageState>>,
    request: SessionRequest,
) -> Result<Value> {
    state.session(&store, request).await
}

#[tauri::command]
pub async fn ncm_catalog(
    state: State<'_, NeteaseState>,
    store: State<'_, Arc<StorageState>>,
    uid: String,
    request: CatalogRequest,
) -> Result<Value> {
    state.catalog(&store, &uid, request).await
}
