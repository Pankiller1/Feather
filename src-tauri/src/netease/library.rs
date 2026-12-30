//! Authenticated NetEase library operations. Only return IDs and acknowledgments
//! to the renderer, never raw API responses, headers or error messages.
use super::{
    code, query_for, track_ids, ApiClient, ApiResponse, NcmError, NeteaseState, Query, Result,
    StorageState, AUTH, INVALID, NETWORK, STALE,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::future::Future;
use std::time::Duration;

const FORBIDDEN: &str = "NETEASE_FORBIDDEN";
const DUPLICATE: &str = "NETEASE_DUPLICATE";
const NOT_FOUND: &str = "NETEASE_NOT_FOUND";
const REJECTED: &str = "NETEASE_REJECTED";

#[derive(Deserialize)]
#[serde(
    tag = "operation",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Mutation {
    SetLiked {
        id: String,
        liked: bool,
    },
    SubscribePlaylist {
        id: String,
        subscribed: bool,
    },
    CreatePlaylist {
        name: String,
        private: bool,
    },
    RenamePlaylist {
        id: String,
        name: String,
    },
    DeletePlaylist {
        id: String,
    },
    EditPlaylistTracks {
        id: String,
        track_id: String,
        add: bool,
    },
}

// The SDK accepts comma-separated IDs in several parameters, including delete.
// Never let a single selection turn into a batch operation.
pub(super) fn id_number(id: &str) -> Result<i64> {
    id.parse::<i64>()
        .ok()
        .filter(|n| *n > 0 && n.to_string() == id)
        .ok_or(INVALID)
}

fn response_id(value: &Value) -> Result<i64> {
    match value.as_str() {
        Some(id) => id_number(id),
        None => value.as_i64().filter(|n| *n > 0).ok_or(INVALID),
    }
}

fn playlist_name(name: &str) -> Result<&str> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 40 || name.chars().any(char::is_control) {
        return Err(INVALID);
    }
    Ok(name)
}

fn rejection(status: i64) -> &'static str {
    match status {
        301 | 401 => AUTH,
        403 => FORBIDDEN,
        404 => NOT_FOUND,
        _ => REJECTED,
    }
}

fn check_result(data: &Value) -> Result<()> {
    // Some business errors arrive with transport status 200. Also check the
    // nested result used by playlist-track edits before confirming a write.
    for item in [data, &data["data"], &data["body"], &data["result"]] {
        if item.get("code").is_some() {
            let status = code(item);
            if status != 200 {
                return Err(rejection(status));
            }
        }
        if item == false || item.get("success").is_some_and(|value| value == false) {
            return Err(REJECTED);
        }
    }
    data.get("code").map(|_| ()).ok_or(REJECTED)
}

async fn response(
    f: impl Future<Output = std::result::Result<ApiResponse, NcmError>>,
) -> Result<Value> {
    match tokio::time::timeout(Duration::from_secs(18), f).await {
        Ok(Ok(res)) => {
            check_result(&res.body)?;
            Ok(res.body)
        }
        Ok(Err(err)) => {
            let status = err
                .response()
                .map(|r| code(&r.body))
                .filter(|&status| status != 0)
                .or_else(|| err.status_code());
            Err(match status {
                None | Some(504) => NETWORK,
                Some(status) => rejection(status),
            })
        }
        Err(_) => Err(NETWORK),
    }
}

fn parse_liked_ids(data: &Value) -> Result<Value> {
    let ids = data["ids"]
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .map(|value| response_id(value).map(|id| id.to_string()))
        .collect::<Result<Vec<_>>>()?;
    Ok(json!({ "ids": ids }))
}

pub(super) async fn liked_ids(api: &ApiClient, q: Query, uid: &str) -> Result<Value> {
    id_number(uid)?;
    let data = response(api.likelist(&q.param("uid", uid))).await?;
    parse_liked_ids(&data)
}

impl Mutation {
    fn target_playlist(&self) -> Option<&str> {
        match self {
            Self::SetLiked { .. } | Self::CreatePlaylist { .. } => None,
            Self::SubscribePlaylist { id, .. }
            | Self::RenamePlaylist { id, .. }
            | Self::DeletePlaylist { id }
            | Self::EditPlaylistTracks { id, .. } => Some(id),
        }
    }

    fn query(&self, q: Query) -> Result<Query> {
        if let Some(id) = self.target_playlist() {
            id_number(id)?;
        }
        Ok(match self {
            Self::SetLiked { id, liked } => {
                id_number(id)?;
                q.param("id", id)
                    .param("like", if *liked { "true" } else { "false" })
            }
            Self::SubscribePlaylist { id, subscribed } => q
                .param("id", id)
                .param("t", if *subscribed { "1" } else { "2" }),
            Self::CreatePlaylist { name, private } => q
                .param("name", playlist_name(name)?)
                .param("privacy", if *private { "10" } else { "0" }),
            Self::RenamePlaylist { id, name } => {
                q.param("id", id).param("name", playlist_name(name)?)
            }
            Self::DeletePlaylist { id } => q.param("id", id),
            Self::EditPlaylistTracks { id, track_id, add } => {
                id_number(track_id)?;
                q.param("pid", id)
                    .param("tracks", track_id)
                    .param("op", if *add { "add" } else { "del" })
            }
        })
    }

    fn authorize_playlist(&self, uid: &str, playlist: &Value) -> Result<()> {
        let id = self.target_playlist().ok_or(INVALID)?;
        if response_id(&playlist["id"])? != id_number(id)? {
            return Err(INVALID);
        }
        let owner = playlist
            .get("userId")
            .unwrap_or(&playlist["creator"]["userId"]);
        let owned = response_id(owner)? == id_number(uid)?;
        if let Some(creator) = playlist["creator"].get("userId") {
            if response_id(creator)? != response_id(owner)? {
                return Err(INVALID);
            }
        }
        if matches!(self, Self::SubscribePlaylist { .. }) {
            return if owned { Err(FORBIDDEN) } else { Ok(()) };
        }
        // Only ordinary, self-created playlists can be changed. This protects
        // the system "Liked songs" list (specialType 5) even if IPC is misused.
        if !owned || playlist["specialType"].as_i64() != Some(0) {
            return Err(FORBIDDEN);
        }
        if let Self::EditPlaylistTracks { track_id, add, .. } = self {
            let present = track_ids(playlist)?.contains(&id_number(track_id)?);
            if present == *add {
                return Err(if present { DUPLICATE } else { NOT_FOUND });
            }
        }
        Ok(())
    }

    async fn send(&self, api: &ApiClient, q: &Query) -> Result<Value> {
        let data = match self {
            Self::SetLiked { .. } => response(api.like(q)).await?,
            Self::SubscribePlaylist { .. } => response(api.playlist_subscribe(q)).await?,
            Self::CreatePlaylist { .. } => response(api.playlist_create(q)).await?,
            Self::RenamePlaylist { .. } => response(api.playlist_name_update(q)).await?,
            Self::DeletePlaylist { .. } => response(api.playlist_delete(q)).await?,
            Self::EditPlaylistTracks { .. } => response(api.playlist_tracks(q)).await?,
        };
        self.acknowledgement(&data)
    }

    fn acknowledgement(&self, data: &Value) -> Result<Value> {
        if matches!(self, Self::CreatePlaylist { .. }) {
            let mut ids = [
                data.get("id"),
                data.get("playlistId"),
                data["playlist"].get("id"),
            ]
            .into_iter()
            .flatten()
            .map(response_id);
            let id = ids.next().and_then(Result::ok).ok_or(REJECTED)?;
            if ids.any(|other| other != Ok(id)) {
                return Err(REJECTED);
            }
            return Ok(json!({ "id": id.to_string() }));
        }
        Ok(json!({ "ok": true }))
    }
}

impl NeteaseState {
    pub(super) async fn update_library(
        &self,
        store: &StorageState,
        uid: &str,
        q: Query,
        edit: Mutation,
    ) -> Result<Value> {
        id_number(uid)?;
        let params = edit.query(q.clone())?;
        // Serialize read-modify-write sequences, without blocking playback.
        let _write = self.writes.lock().await;
        let check_session = || {
            if query_for(store, uid)?.cookie != params.cookie {
                return Err(STALE);
            }
            Ok(())
        };
        check_session()?;
        if let Some(id) = edit.target_playlist() {
            // Obtain ownership and membership from NetEase, never from the UI
            // or the short-lived browse cache.
            let detail = response(self.api().playlist_detail(&q.param("id", id))).await?;
            edit.authorize_playlist(uid, &detail["playlist"])?;
            // A logout or replacement during an ownership check cancels the edit.
            check_session()?;
        }
        let result = edit.send(self.api(), &params).await;
        // Even a timeout may hide a successful write. Always read fresh IDs
        // next time, including after heart toggles on the system playlist.
        self.playlist.lock().await.take();
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::netease::{CatalogRequest, SESSION_KEY};
    use crate::storage::tests::test_storage;

    fn mutation(request: Value) -> Mutation {
        match serde_json::from_value(request).unwrap() {
            CatalogRequest::Mutation(edit) => edit,
            _ => panic!("expected a library mutation"),
        }
    }

    #[test]
    fn ipc_maps_only_the_selected_operation_to_sdk_parameters() {
        let cases = [
            (
                json!({"operation":"setLiked","id":"1","liked":false}),
                json!({"id":"1","like":"false"}),
            ),
            (
                json!({"operation":"subscribePlaylist","id":"2","subscribed":true}),
                json!({"id":"2","t":"1"}),
            ),
            (
                json!({"operation":"subscribePlaylist","id":"2","subscribed":false}),
                json!({"id":"2","t":"2"}),
            ),
            (
                json!({"operation":"createPlaylist","private":true,"name":" 测试 "}),
                json!({"name":"测试","privacy":"10"}),
            ),
            (
                json!({"operation":"createPlaylist","private":false,"name":"歌单"}),
                json!({"name":"歌单","privacy":"0"}),
            ),
            (
                json!({"operation":"renamePlaylist","id":"42","name":" 新名 "}),
                json!({"name":"新名","id":"42"}),
            ),
            (
                json!({"operation":"deletePlaylist","id":"42"}),
                json!({"id":"42"}),
            ),
            (
                json!({"operation":"editPlaylistTracks","id":"42","trackId":"1","add":true}),
                json!({"pid":"42","tracks":"1","op":"add"}),
            ),
            (
                json!({"operation":"editPlaylistTracks","id":"42","trackId":"1","add":false}),
                json!({"pid":"42","tracks":"1","op":"del"}),
            ),
        ];
        for (request, expected) in cases {
            let q = mutation(request)
                .query(Query::new().cookie("fixture"))
                .unwrap();
            assert_eq!(json!(q.params), expected);
            assert_eq!(q.cookie.as_deref(), Some("fixture"));
        }
    }

    #[test]
    fn invalid_or_ambiguous_edits_are_rejected_before_network_access() {
        for request in [
            json!({"operation":"setLiked","id":"1","liked":"false"}),
            json!({"operation":"createPlaylist","name":"Missing privacy"}),
            json!({"operation":"deletePlaylist","id":"42","uid":"7"}),
            json!({"operation":"deletePlaylist","id":"42","cookie":"fake"}),
            json!({"operation":"editPlaylistTracks","id":"42","trackId":"1","op":"del"}),
        ] {
            assert!(serde_json::from_value::<CatalogRequest>(request).is_err());
        }
        for id in [
            "",
            "-1",
            "0",
            "012",
            "+1",
            "1,2",
            " 1",
            "99999999999999999999",
        ] {
            assert!(mutation(json!({"operation":"deletePlaylist","id":id}))
                .query(Query::new())
                .is_err());
            assert!(mutation(
                json!({"operation":"editPlaylistTracks","id":"42","trackId":id,"add":false})
            )
            .query(Query::new())
            .is_err());
        }
        assert!(playlist_name("  ").is_err());
        assert!(playlist_name("a\nb").is_err());
        assert!(playlist_name(&"名".repeat(41)).is_err());
        assert!(playlist_name(&"名".repeat(40)).is_ok());
    }

    #[tokio::test]
    async fn guests_missing_sessions_and_replaced_sessions_cannot_write() {
        let state = NeteaseState::default();
        let store = test_storage();
        let edit = || mutation(json!({"operation":"setLiked","id":"42","liked":true}));
        for uid in ["", "7"] {
            assert_eq!(
                state.catalog(&store, uid, CatalogRequest::LikedIds).await,
                Err(AUTH)
            );
            assert_eq!(
                state
                    .catalog(&store, uid, CatalogRequest::Mutation(edit()))
                    .await,
                Err(AUTH)
            );
        }
        let session =
            json!({"profile":{"userId":"7","nickname":"","avatar":""},"cookie":"MUSIC_U=new"});
        store.kv_set(SESSION_KEY, &session.to_string()).unwrap();
        assert_eq!(
            state
                .catalog(&store, "8", CatalogRequest::Mutation(edit()))
                .await,
            Err(STALE)
        );
        let old = Query::new().cookie("MUSIC_U=old");
        assert_eq!(
            state.update_library(&store, "7", old, edit()).await,
            Err(STALE)
        );
        assert!(state.client.get().is_none());
    }

    #[test]
    fn only_the_owner_can_edit_ordinary_playlists_and_only_others_can_subscribe() {
        let delete = mutation(json!({"operation":"deletePlaylist","id":"42"}));
        let subscribe =
            mutation(json!({"operation":"subscribePlaylist","id":"42","subscribed":true}));
        let ordinary = json!({"id":42,"userId":7,"specialType":0,"trackIds":[{"id":1}]});
        assert_eq!(delete.authorize_playlist("7", &ordinary), Ok(()));
        assert_eq!(delete.authorize_playlist("8", &ordinary), Err(FORBIDDEN));
        assert_eq!(subscribe.authorize_playlist("7", &ordinary), Err(FORBIDDEN));
        assert_eq!(subscribe.authorize_playlist("8", &ordinary), Ok(()));
        for denied in [
            json!({"id":42,"userId":7,"specialType":5}),
            json!({"id":42,"userId":7}),
            json!({"id":42,"userId":7,"creator":{"userId":8},"specialType":0}),
            json!({"id":99,"userId":7,"specialType":0}),
            json!({"id":42,"specialType":0}),
        ] {
            assert!(delete.authorize_playlist("7", &denied).is_err());
        }
        let track = |id: &str, add| {
            mutation(json!({
                "operation":"editPlaylistTracks","id":"42","trackId":id,"add":add
            }))
            .authorize_playlist("7", &ordinary)
        };
        assert_eq!(track("1", true), Err(DUPLICATE));
        assert_eq!(track("1", false), Ok(()));
        assert_eq!(track("2", true), Ok(()));
        assert_eq!(track("2", false), Err(NOT_FOUND));
    }

    #[test]
    fn business_errors_and_invalid_responses_never_look_like_success() {
        for (data, error) in [
            (json!({"code":502}), REJECTED),
            (json!({"code":200,"data":{"code":"301"}}), AUTH),
            (json!({"code":200,"body":{"code":403}}), FORBIDDEN),
            (json!({"code":200,"result":{"code":404}}), NOT_FOUND),
            (json!({"code":200,"success":false}), REJECTED),
            (json!({"code":200,"data":false}), REJECTED),
            (json!({}), REJECTED),
        ] {
            assert_eq!(check_result(&data), Err(error));
        }
        let create = mutation(json!({"operation":"createPlaylist","name":"测试","private":true}));
        let result = json!({"code":200,"playlist":{"id":12},"cookie":"secret"});
        assert_eq!(check_result(&result), Ok(()));
        assert_eq!(create.acknowledgement(&result), Ok(json!({"id":"12"})));
        assert!(create
            .acknowledgement(&json!({"code":200,"id":12,"playlist":{"id":13}}))
            .is_err());
        assert!(create.acknowledgement(&json!({"code":200})).is_err());
        assert!(parse_liked_ids(&json!({"ids":[1,"1,2"]})).is_err());
        assert_eq!(
            parse_liked_ids(&json!({"ids":[1,"2"],"token":"secret"})),
            Ok(json!({"ids":["1","2"]}))
        );
    }
}
