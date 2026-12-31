//! NetEase recommendations and the signed-in user's own listening history.
use super::{
    body, code, library::id_number, NeteaseState, Query, Result, StorageState, AUTH, INVALID,
    NETWORK, STORAGE,
};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    Toplist {},
    NewSongs { area: u8 },
    DailyPlaylists,
    StylePreference,
    CategoryConfigs,
    CategorySongs,
    SaveCategory { category: String, tags: String },
    DislikeDaily { id: String },
    FirstListen { id: String },
    ListeningRecord { weekly: bool },
    Scrobble { id: String, seconds: u32 },
}

fn category_query(q: Query, category: &str, tags: &str) -> Result<Query> {
    id_number(category)?;
    if tags.len() > 640 {
        return Err(INVALID);
    }
    let mut ids = std::collections::HashSet::new();
    for tag in tags.split(',') {
        if !ids.insert(id_number(tag)?) || ids.len() > 32 {
            return Err(INVALID);
        }
    }
    Ok(q.param("category", category).param("tags", tags))
}

impl Request {
    pub(super) async fn run(
        self,
        state: &NeteaseState,
        store: &StorageState,
        uid: &str,
        q: Query,
    ) -> Result<Value> {
        if !matches!(self, Self::Toplist {} | Self::NewSongs { .. }) && uid.is_empty() {
            return Err(AUTH);
        }
        let api = state.api();
        match self {
            Self::Toplist {} => {
                let mut res = body(api.toplist_detail(&q)).await?;
                Ok(json!({"list": res["list"].take()}))
            }
            Self::NewSongs { area } => {
                if !matches!(area, 0 | 7 | 96 | 16 | 8) {
                    return Err(INVALID);
                }
                body(api.top_song(&q.param("type", &area.to_string()))).await
            }
            Self::DailyPlaylists => body(api.recommend_resource(&q)).await,
            Self::StylePreference => {
                let mut res = body(api.style_preference(&q)).await?;
                Ok(json!({"tags": res["data"]["tagPreferenceVos"].take()}))
            }
            Self::CategoryConfigs => body(api.recommend_category_configs(&q)).await,
            Self::CategorySongs => body(api.recommend_category_songs(&q)).await,
            Self::SaveCategory { category, tags } => {
                let q = category_query(q, &category, &tags)?;
                let result = body(api.recommend_category_set(&q)).await?;
                if result["data"] == false || result["success"] == false {
                    return Err(NETWORK);
                }
                Ok(json!({"ok":true}))
            }
            Self::DislikeDaily { id } => {
                id_number(&id)?;
                let mut result = body(api.recommend_songs_dislike(&q.param("id", &id))).await?;
                if result["data"] == false || result["success"] == false {
                    return Err(NETWORK);
                }
                Ok(json!({"ok":true,"replacement":result["data"].take()}))
            }
            Self::FirstListen { id } => {
                let expected = id_number(&id)?;
                let result = body(api.music_first_listen_info(&q.param("id", &id))).await?;
                let data = &result["data"];
                if data["songInfoDto"]["songId"]
                    .as_i64()
                    .is_some_and(|v| v != expected)
                {
                    return Err(INVALID);
                }
                Ok(json!({
                    "date": data["musicFirstListenDto"]["date"],
                    "timestamp": data["musicFirstListenDto"]["listenTime"],
                    "count": data["musicTotalPlayDto"]["playCount"],
                    "likedOn": data["musicLikeSongDto"]["redTime"]
                }))
            }
            Self::ListeningRecord { weekly } => {
                let q = q
                    .param("uid", uid)
                    .param("type", if weekly { "1" } else { "0" });
                let mut result = body(api.user_record(&q)).await?;
                Ok(json!({"records":result[if weekly {"weekData"} else {"allData"}].take()}))
            }
            Self::Scrobble { id, seconds } => {
                id_number(uid)?;
                id_number(&id)?;
                if !(1..=86400).contains(&seconds) {
                    return Err(INVALID);
                }
                // Match the scopedKey used by the playback preference. Fail closed
                // even if a stale renderer sends an event after opting out.
                let key = format!("player.scrobble.v1:netease:user:{uid}");
                if store.kv_get(&key).map_err(|_| STORAGE)?.as_deref() != Some("true") {
                    return Err("NETEASE_DISABLED");
                }
                let q = q.param("id", &id).param("time", &seconds.to_string());
                let result = body(api.scrobble(&q)).await?;
                // The SDK synthesizes a 200 envelope around two independent writes.
                for name in ["startplay", "play"] {
                    match code(&result["details"][name]) {
                        200 => (),
                        301 | 401 => return Err(AUTH),
                        _ => return Err(NETWORK),
                    }
                }
                Ok(json!({"ok":true}))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::netease::CatalogRequest;
    use crate::storage::tests::test_storage;

    #[test]
    fn toplist_only_accepts_the_public_directory_request() {
        assert!(matches!(
            serde_json::from_value::<CatalogRequest>(json!({"operation":"toplist"})),
            Ok(CatalogRequest::Discovery(Request::Toplist {}))
        ));
        assert!(serde_json::from_value::<CatalogRequest>(
            json!({"operation":"toplist", "uid":"3"})
        )
        .is_err());
    }

    #[tokio::test]
    async fn new_songs_validates_public_regions_before_requesting() {
        for area in [0, 7, 96, 16, 8] {
            let req = json!({"operation":"newSongs","area":area});
            assert!(matches!(
                serde_json::from_value::<CatalogRequest>(req),
                Ok(CatalogRequest::Discovery(Request::NewSongs { area: parsed })) if parsed == area
            ));
        }
        let result = Request::NewSongs { area: 99 }
            .run(&NeteaseState::default(), &test_storage(), "", Query::new())
            .await;
        assert_eq!(result, Err(INVALID));
    }

    #[tokio::test]
    async fn private_discovery_uses_session_identity_and_requires_explicit_reporting_consent() {
        let state = NeteaseState::default();
        let store = test_storage();
        for req in [
            json!({"operation":"dailyPlaylists"}),
            json!({"operation":"categoryConfigs"}),
            json!({"operation":"stylePreference"}),
            json!({"operation":"categorySongs"}),
            json!({"operation":"saveCategory","category":"1","tags":"2,3"}),
            json!({"operation":"dislikeDaily","id":"1"}),
            json!({"operation":"firstListen","id":"1"}),
            json!({"operation":"listeningRecord","weekly":true}),
            json!({"operation":"scrobble","id":"1","seconds":30}),
        ] {
            let parsed = serde_json::from_value::<CatalogRequest>(req).unwrap();
            assert_eq!(state.catalog(&store, "", parsed).await, Err(AUTH));
        }
        assert!(serde_json::from_value::<CatalogRequest>(
            json!({"operation":"listeningRecord","weekly":true,"uid":"8"})
        )
        .is_err());
        store
            .kv_set("player.scrobble.v1:netease:user:8", "true")
            .unwrap();
        let report = Request::Scrobble {
            id: "1".into(),
            seconds: 30,
        };
        assert_eq!(
            report.run(&state, &store, "7", Query::new()).await,
            Err("NETEASE_DISABLED")
        );
        assert!(category_query(Query::new(), "1", "2,3").is_ok());
        for tags in ["", "1,,2", "2,2", "-1", "3.2"] {
            assert!(category_query(Query::new(), "1", tags).is_err());
        }
    }
}
