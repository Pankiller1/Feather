use super::*;
use crate::storage::tests::test_storage;

fn authorized() -> Login {
    Login {
        ticket: "current".into(),
        key: "test".into(),
        created: Instant::now(),
        authorized: Some(Session {
            profile: Profile {
                user_id: "7".into(),
                nickname: "Demo".into(),
                avatar: String::new(),
            },
            cookie: "MUSIC_U=fixture".into(),
        }),
    }
}

#[test]
fn session_cookie_requires_a_login_and_keeps_padding() {
    assert!(cookie_header(&["MUSIC_A=guest".into()]).is_err());
    assert_eq!(
        cookie_header(&[
            "MUSIC_U=token==; Path=/; Secure".into(),
            "__csrf=csrf; HttpOnly".into()
        ])
        .unwrap(),
        "MUSIC_U=token==; __csrf=csrf"
    );
    assert!(public_profile(&json!({"account":{"id":1},"profile":{"userId":2}})).is_err());
    assert!(public_profile(&json!({"profile":null})).is_err());
}

#[tokio::test]
async fn only_matching_confirmed_ticket_can_replace_an_account() {
    use SessionRequest::*;
    let state = NeteaseState::default();
    let store = test_storage();
    store.kv_set("accounts.v1", "existing-kugou").unwrap();
    *state.pending.lock().await = Some(authorized());
    state
        .session(
            &store,
            Cancel {
                ticket: "older".into(),
            },
        )
        .await
        .unwrap();
    assert!(state
        .session(
            &store,
            Accept {
                ticket: "older".into()
            }
        )
        .await
        .is_err());
    assert!(read_session(&store).unwrap().is_none());
    let profile = state
        .session(
            &store,
            Accept {
                ticket: "current".into(),
            },
        )
        .await
        .unwrap();
    assert_eq!(profile["userId"], "7");
    assert!(profile.get("cookie").is_none());
    assert_eq!(
        NeteaseState::default()
            .session(&store, Profile)
            .await
            .unwrap(),
        profile
    );
    assert!(query_for(&store, "8").is_err());
    assert!(state
        .session(&store, Logout { uid: "8".into() })
        .await
        .is_err());
    assert!(state
        .session(
            &store,
            Accept {
                ticket: "current".into()
            }
        )
        .await
        .is_err());
    state
        .session(&store, Logout { uid: "7".into() })
        .await
        .unwrap();
    assert!(read_session(&store).unwrap().is_none());
    assert_eq!(
        store.kv_get("accounts.v1").unwrap().as_deref(),
        Some("existing-kugou")
    );
}

#[tokio::test]
async fn cancel_or_expiry_prevents_persistence() {
    use SessionRequest::*;
    let state = NeteaseState::default();
    let store = test_storage();
    let mut login = authorized();
    login.created -= Duration::from_secs(190);
    *state.pending.lock().await = Some(login);
    assert_eq!(state.poll("current").await.unwrap(), "expired");
    assert!(state
        .session(
            &store,
            Accept {
                ticket: "current".into()
            }
        )
        .await
        .is_err());
    *state.pending.lock().await = Some(authorized());
    state
        .session(
            &store,
            Cancel {
                ticket: "current".into(),
            },
        )
        .await
        .unwrap();
    assert!(state
        .session(
            &store,
            Accept {
                ticket: "current".into()
            }
        )
        .await
        .is_err());
    assert!(read_session(&store).unwrap().is_none());
}

#[tokio::test]
async fn validates_requests_and_handles_last_page_without_network() {
    use CatalogRequest::*;
    let state = NeteaseState::default();
    let store = test_storage();
    assert_eq!(state.catalog(&store, "", Daily).await, Err(AUTH));
    assert!(serde_json::from_value::<CatalogRequest>(json!({"operation":"anythingElse"})).is_err());
    assert!(serde_json::from_value::<CatalogRequest>(
        json!({"operation":"search","type":1,"keywords":"demo","limit":10,"offset":0})
    )
    .is_ok());
    assert_eq!(
        state
            .catalog(
                &store,
                "",
                PlaylistPage {
                    id: "7".into(),
                    limit: 251,
                    offset: 0
                }
            )
            .await,
        Err(INVALID)
    );
    *state.playlist.lock().await = Some(Playlist {
        owner: String::new(),
        id: "7".into(),
        updated: Instant::now(),
        summary: json!({"id":7}),
        tracks: track_ids(&json!({"trackIds":[{"id":1},{"id":2}]})).unwrap(),
    });
    let page = state
        .catalog(
            &store,
            "",
            PlaylistPage {
                id: "7".into(),
                limit: 50,
                offset: 500,
            },
        )
        .await
        .unwrap();
    assert_eq!(page["total"], 2);
    assert_eq!(page["songs"], json!([]));
    assert_eq!(page["hasMore"], false);
    assert!(track_ids(&json!({"trackCount":0})).unwrap().is_empty());
}

// Run only on request. No local accounts, credentials or player are involved.
#[tokio::test]
#[ignore = "requires public NetEase endpoints"]
async fn guest_catalog_live() {
    use CatalogRequest::*;
    let state = NeteaseState::default();
    let store = test_storage();
    let call = |req| state.catalog(&store, "", req);
    let hot = call(Hot).await.unwrap();
    assert!(hot["data"].as_array().is_some_and(|v| !v.is_empty()));
    let rec = call(Recommend { limit: 18 }).await.unwrap();
    let count = rec["result"].as_array().unwrap().len();
    assert!(count > 0);
    let mut playlist_id = None;
    for (kind, field) in [(1, "songs"), (1000, "playlists")] {
        let search = call(Search {
            keywords: "华语".into(),
            r#type: kind,
            limit: 10,
            offset: 0,
        })
        .await
        .unwrap();
        let results = search["result"][field].as_array().unwrap();
        assert!(!results.is_empty());
        if kind == 1000 {
            playlist_id = results
                .iter()
                .find(|p| p["trackCount"].as_u64().unwrap_or(0) > 12)
                .and_then(|p| p["id"].as_u64());
        }
    }
    let id = playlist_id.unwrap().to_string();
    let detail = call(PlaylistDetail { id: id.clone() }).await.unwrap();
    assert!(detail["playlist"].get("tracks").is_none());
    for offset in [0, 5] {
        let page = call(PlaylistPage {
            id: id.clone(),
            limit: 5,
            offset,
        })
        .await
        .unwrap();
        let songs = page["songs"].as_array().unwrap();
        let cache = state.playlist.lock().await;
        let ids = &cache.as_ref().unwrap().tracks;
        assert_eq!(songs.len(), 5);
        assert!(songs
            .iter()
            .enumerate()
            .all(|(i, s)| s["id"] == ids[offset + i]));
    }
    println!("Hot search, {count} recommendations, song and playlist search, and two ordered track pages OK");
}

// Optional end-to-end sign-in test. Pass a private temporary directory in
// FEATHER_NCM_TEST_QR_DIR. Only the short-lived QR image leaves memory.
#[tokio::test]
#[ignore = "requires a phone, Node and NetEase network access"]
async fn account_live() {
    use std::io::Write;
    use std::process::{Command, Stdio};
    use CatalogRequest::*;
    use SessionRequest::*;
    struct QrImage(std::path::PathBuf);
    impl Drop for QrImage {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }
    let path = std::path::PathBuf::from(
        std::env::var_os("FEATHER_NCM_TEST_QR_DIR").expect("private test directory"),
    )
    .join("scan.png");
    let state = NeteaseState::default();
    let store = test_storage();
    let start = state.session(&store, Start).await.unwrap();
    let ticket = start["ticket"].as_str().unwrap().to_owned();
    let file = std::fs::File::create_new(&path).unwrap();
    let image = QrImage(path);
    // Use the same QR encoder as the desktop dialog. No URL in logs or argv.
    let mut encoder = Command::new("node")
        .args(["-e", "require('qrcode').toFileStream(process.stdout, require('fs').readFileSync(0,'utf8'), {width:432,margin:4})"])
        .stdin(Stdio::piped()).stdout(file).spawn().unwrap();
    encoder
        .stdin
        .take()
        .unwrap()
        .write_all(start["url"].as_str().unwrap().as_bytes())
        .unwrap();
    assert!(encoder.wait().unwrap().success());
    println!("QR_READY");
    let mut last = Value::Null;
    let mut failures = 0;
    loop {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let status = match state
            .session(
                &store,
                Poll {
                    ticket: ticket.clone(),
                },
            )
            .await
        {
            Ok(s) => {
                failures = 0;
                s
            }
            Err(NETWORK) if failures < 2 => {
                failures += 1;
                continue;
            }
            Err(e) => panic!("{e}"),
        };
        if status != last {
            println!("QR status: {status}");
        }
        if status == "success" {
            break;
        }
        assert_ne!(status, "expired");
        last = status;
    }
    drop(image);
    let profile = state.session(&store, Accept { ticket }).await.unwrap();
    let uid = profile["userId"].as_str().unwrap().to_owned();
    let restored = NeteaseState::default();
    let checked = restored
        .session(&store, Verify { uid: uid.clone() })
        .await
        .unwrap();
    assert!(checked["userId"] == uid);
    println!("Fresh client verified the same account");
    let liked = restored.catalog(&store, &uid, LikedIds).await.unwrap();
    println!("Liked songs: {}", liked["ids"].as_array().unwrap().len());
    let daily = restored.catalog(&store, &uid, Daily).await.unwrap();
    let songs = daily["data"]["dailySongs"].as_array().unwrap();
    println!("Daily recommendations: {}", songs.len());
    let library = restored
        .catalog(
            &store,
            &uid,
            UserPlaylists {
                limit: 50,
                offset: 0,
            },
        )
        .await
        .unwrap();
    let playlists = library["playlist"].as_array().unwrap();
    println!("Personal playlists returned: {}", playlists.len());
    if let Some(list) = playlists
        .iter()
        .find(|p| p["trackCount"].as_u64().unwrap_or(0) > 0)
    {
        let id = list["id"].as_u64().unwrap().to_string();
        let page = restored
            .catalog(
                &store,
                &uid,
                PlaylistPage {
                    id,
                    limit: 10,
                    offset: 0,
                },
            )
            .await
            .unwrap();
        assert!(page["songs"]
            .as_array()
            .is_some_and(|tracks| !tracks.is_empty()));
        println!("Personal playlist page OK");
    }
    // Requires separate, explicit authorization for one private test playlist.
    let edits = if std::env::var("FEATHER_NCM_TEST_PRIVATE_PLAYLIST").as_deref() == Ok("1") {
        temporary_playlist::run(&restored, &store, &uid, songs).await
    } else {
        Ok(())
    };
    restored.session(&store, Logout { uid }).await.unwrap();
    assert!(read_session(&store).unwrap().is_none());
    println!("Test session removed");
    edits.unwrap();
}

mod temporary_playlist;

#[tokio::test]
async fn radio_requires_a_matching_session_and_bounded_inputs() {
    let state = NeteaseState::default();
    let store = test_storage();
    let roam = |mode: &str| CatalogRequest::Roam { mode: mode.into() };
    let heart = |id: &str, playlist: &str| CatalogRequest::Heartbeat {
        id: id.into(),
        playlist: playlist.into(),
    };
    for req in [roam("default"), heart("42", "123")] {
        assert_eq!(state.catalog(&store, "", req).await, Err(AUTH));
    }
    let session = authorized().authorized.unwrap();
    store
        .kv_set(SESSION_KEY, &serde_json::to_string(&session).unwrap())
        .unwrap();
    assert_eq!(state.catalog(&store, "8", roam("focus")).await, Err(STALE));
    for req in [roam("unknown"), heart("1,2", "123"), heart("4", "0")] {
        assert_eq!(state.catalog(&store, "7", req).await, Err(INVALID));
    }
}
