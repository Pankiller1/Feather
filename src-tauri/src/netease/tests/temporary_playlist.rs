// Opt-in live smoke test. Never accept an existing playlist ID or a target
// name from the caller. Only operate on the uniquely named private fixture.
use super::*;

struct Fixture<'a> {
    state: &'a NeteaseState,
    store: &'a StorageState,
    uid: &'a str,
    name: String,
    renamed: String,
    track: i64,
}

impl Fixture<'_> {
    async fn call(&self, payload: Value) -> Result<Value> {
        let request = serde_json::from_value(payload).map_err(|_| INVALID)?;
        self.state.catalog(self.store, self.uid, request).await
    }

    async fn find(&self) -> Result<Option<String>> {
        let mut offset = 0;
        loop {
            let data = self
                .call(json!({"operation":"userPlaylists","limit":50,"offset":offset}))
                .await?;
            let lists = data["playlist"].as_array().ok_or(INVALID)?;
            for list in lists {
                if list["name"] == self.name || list["name"] == self.renamed {
                    if list["userId"].as_u64().map(|v| v.to_string()).as_deref() != Some(self.uid) {
                        return Err(INVALID);
                    }
                    return Ok(Some(list["id"].as_u64().ok_or(INVALID)?.to_string()));
                }
            }
            if data["more"] != true || lists.is_empty() {
                return Ok(None);
            }
            offset += lists.len();
        }
    }

    async fn inspect(&self, id: &str, renamed: bool, added: bool) -> Result<()> {
        for delay in [300, 1000, 2000, 3500] {
            tokio::time::sleep(Duration::from_millis(delay)).await;
            let q = query_for(self.store, self.uid)?.param("id", id);
            let Ok(response) = body(self.state.api().playlist_detail(&q)).await else {
                continue;
            };
            let list = &response["playlist"];
            if list["id"].as_u64().map(|v| v.to_string()).as_deref() != Some(id)
                || list["userId"].as_u64().map(|v| v.to_string()).as_deref() != Some(self.uid)
                || list["specialType"] != 0
                || list["privacy"] != 10
            {
                return Err("Unexpected test playlist identity or privacy");
            }
            let expected = if renamed { &self.renamed } else { &self.name };
            let tracks = track_ids(list)?;
            if list["name"] == *expected
                && (if added {
                    tracks == [self.track]
                } else {
                    tracks.is_empty()
                })
            {
                return Ok(());
            }
        }
        Err("Unexpected remote name or membership")
    }

    async fn edit(&self, id: &str) -> Result<()> {
        self.inspect(id, false, false).await?;
        println!("Created private playlist and verified owner");
        self.call(json!({"operation":"renamePlaylist","id":id,"name":self.renamed}))
            .await?;
        self.inspect(id, true, false).await?;
        println!("Rename verified");
        for add in [true, false] {
            self.call(json!({"operation":"editPlaylistTracks","id":id,"trackId":self.track.to_string(),"add":add})).await?;
            self.inspect(id, true, add).await?;
            println!(
                "Track {} verified",
                if add { "addition" } else { "removal" }
            );
        }
        Ok(())
    }

    async fn cleanup(&self, created: Option<&str>) -> Result<()> {
        // Locate only this run's unique fixture, including if a create timed out.
        for delay in [300, 1200, 2500, 4500] {
            tokio::time::sleep(Duration::from_millis(delay)).await;
            let Ok(Some(id)) = self.find().await else {
                continue;
            };
            if created.is_some_and(|expected| expected != id) {
                return Err(INVALID);
            }
            self.call(json!({"operation":"deletePlaylist","id":id}))
                .await?;
            for wait in [600, 1500, 3000, 6000] {
                tokio::time::sleep(Duration::from_millis(wait)).await;
                if matches!(self.find().await, Ok(None)) {
                    println!("Temporary playlist removed and absence verified");
                    return Ok(());
                }
            }
            return Err("Delete not verified");
        }
        Err("Temporary playlist not found for cleanup")
    }
}

pub(super) async fn run(
    state: &NeteaseState,
    store: &StorageState,
    uid: &str,
    songs: &[Value],
) -> Result<()> {
    let track = songs
        .iter()
        .find_map(|song| song["id"].as_i64().filter(|n| *n > 0))
        .ok_or(INVALID)?;
    let name = format!("FeatherTest-{:016x}", rand::random::<u64>());
    let fixture = Fixture {
        state,
        store,
        uid,
        renamed: format!("{name}-2"),
        name,
        track,
    };
    if fixture.find().await?.is_some() {
        return Err(INVALID);
    }
    println!("Creating temporary private playlist {}", fixture.name);
    let result = fixture
        .call(json!({"operation":"createPlaylist","name":fixture.name,"private":true}))
        .await;
    let id = result.as_ref().ok().and_then(|v| v["id"].as_str());
    let test = match id {
        Some(id) => fixture.edit(id).await,
        None => Err(result.as_ref().err().copied().unwrap_or(INVALID)),
    };
    let cleanup = fixture.cleanup(id).await;
    if let Err(error) = cleanup {
        println!("Cleanup status: {error}");
    }
    test.and(cleanup)
}
