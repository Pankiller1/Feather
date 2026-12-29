use super::{body, ApiClient, Query, Result, INVALID};
use serde::Deserialize;
use serde_json::{json, Value};

const RESTRICTED: &str = "NETEASE_RESTRICTED";
const TRIAL: &str = "NETEASE_TRIAL";
const UNSUPPORTED: &str = "NETEASE_UNSUPPORTED";

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Standard,
    Exhigh,
    Lossless,
    Hires,
}

fn song_id(id: &str) -> Result<u64> {
    id.parse::<u64>()
        .ok()
        .filter(|n| *n > 0 && n.to_string() == id)
        .ok_or(INVALID)
}

pub(super) async fn stream(api: &ApiClient, q: Query, id: &str, level: Level) -> Result<Value> {
    let number = song_id(id)?;
    let level = match level {
        Level::Standard => "standard",
        Level::Exhigh => "exhigh",
        Level::Lossless => "lossless",
        Level::Hires => "hires",
    };
    let response = body(api.song_url_v1(&q.param("id", id).param("level", level))).await?;
    authorized_stream(&response["data"][0], number)
}

// The online player accepts only the requested recording and a full stream
// granted by the service. Never forward session cookies to an audio CDN.
fn authorized_stream(item: &Value, requested: u64) -> Result<Value> {
    if item["id"].as_u64() != Some(requested) || item["code"].as_i64() != Some(200) {
        return Err(RESTRICTED);
    }
    if !item["freeTrialInfo"].is_null() {
        return Err(TRIAL);
    }
    let raw = item["url"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or(RESTRICTED)?;
    let mut url = url::Url::parse(raw).map_err(|_| INVALID)?;
    let host = url.host_str().ok_or(INVALID)?;
    if !matches!(url.scheme(), "https" | "http")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || !(host.ends_with(".music.126.net") || host.ends_with(".music.163.com"))
    {
        return Err(INVALID);
    }
    url.set_scheme("https").map_err(|_| INVALID)?;
    let format = item["type"].as_str().unwrap_or_default().to_lowercase();
    if !matches!(
        format.as_str(),
        "mp3" | "flac" | "aac" | "m4a" | "ogg" | "wav" | "alac"
    ) {
        return Err(UNSUPPORTED);
    }
    // The effective level can differ from what the user requested.
    Ok(json!({
        "id": requested.to_string(), "url": url.as_str(), "level": item["level"],
        "br": item["br"], "format": format, "expi": item["expi"]
    }))
}

pub(super) async fn lyrics(api: &ApiClient, q: Query, id: &str) -> Result<Value> {
    song_id(id)?;
    let data = body(api.lyric_new(&q.param("id", id))).await?;
    let mut result = json!({"nolyric":data["nolyric"], "uncollected":data["uncollected"]});
    for key in ["yrc", "ytlrc", "yromalrc", "lrc", "tlyric", "romalrc"] {
        if let Some(text) = data[key]["lyric"].as_str() {
            result[key] = json!({"lyric":text});
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Value {
        json!({"id":42,"code":200,"url":"http://m1.music.126.net/test?x=1","level":"standard","br":128000,
            "type":"mp3","expi":1200,"cookie":"test","token":"test","freeTrialInfo":null})
    }

    #[test]
    fn passes_only_the_authorized_stream_and_effective_quality() {
        let data = authorized_stream(&fixture(), 42).unwrap();
        assert_eq!(data["url"], "https://m1.music.126.net/test?x=1");
        assert_eq!(data["level"], "standard");
        assert_eq!(data["expi"], 1200);
        assert!(data.get("cookie").is_none() && data.get("token").is_none());
        assert!(serde_json::from_value::<super::super::CatalogRequest>(
            json!({"operation":"stream","id":"42","level":"hires"})
        )
        .is_ok());
        assert!(serde_json::from_value::<super::super::CatalogRequest>(
            json!({"operation":"stream","id":"42","level":"other"})
        )
        .is_err());
        for invalid in ["0", "42,43", "-1", "42x", "+1"] {
            assert!(song_id(invalid).is_err());
        }
    }

    #[test]
    fn rejects_mismatch_trials_denied_or_non_service_urls() {
        assert_eq!(authorized_stream(&fixture(), 1), Err(RESTRICTED));
        for (key, value) in [
            ("code", json!(403)),
            ("freeTrialInfo", json!({"start":0,"end":30})),
            ("type", json!("ncm")),
            ("url", Value::Null),
            ("url", json!("file:///private/tmp/item")),
            ("url", json!("https://m1.music.126.net.other.test/item")),
            ("url", json!("http://localhost@media.music.126.net/item")),
        ] {
            let mut data = fixture();
            data[key] = value;
            assert!(authorized_stream(&data, 42).is_err());
        }
    }
}
