// Link details: Spotify pages, Steam games and any page (title, <meta> tags, JSON-LD); links.js parses them.
// Internal network addresses are never opened. Redirects are followed by hand and every hop is checked;
// each request is pinned to the address that was checked, so DNS cannot swap it afterwards.
use crate::err;
use futures_util::StreamExt;
use regex::Regex;
use serde_json::{json, Map, Value};
use std::net::{IpAddr, SocketAddr};
use std::sync::LazyLock;
use std::time::Duration;

const BROWSER_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const SHORT_UA: &str = "Mozilla/5.0 (compatible; EasyTierLister)";

static SPOTIFY_URL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^https://open\.spotify\.com/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?(track|album|episode|show|playlist|artist)/([A-Za-z0-9]{10,40})").unwrap()
});
static META_TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?is)<meta\b[^>]*>").unwrap());
static TITLE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?is)<title[^>]*>([^<]{0,400})").unwrap());
static LD_JSON: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?is)<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>"#).unwrap());
static USEFUL_META: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:(?:og|twitter|music|video|article):.+|author|description|datepublished)$").unwrap());
static ATTR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?is)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#).unwrap());

// every named and numeric HTML entity, like WebUtility.HtmlDecode in the Windows app
fn decode(s: &str) -> String {
    html_escape::decode_html_entities(s).into_owned()
}

// attributes of one tag: name="…", name='…' or name=…; names in lower case
fn attrs(tag: &str) -> std::collections::HashMap<String, String> {
    ATTR.captures_iter(tag)
        .filter_map(|c| {
            let v = c.get(2).or(c.get(3)).or(c.get(4))?;
            Some((c[1].to_lowercase(), decode(v.as_str()).trim().to_string()))
        })
        .collect()
}

fn metas(html: &str, limit: usize) -> Map<String, Value> {
    let mut out = Map::new();
    for m in META_TAG.find_iter(html) {
        if out.len() >= limit {
            break;
        }
        let at = attrs(m.as_str());
        let get = |k: &str| at.get(k).map(String::as_str).filter(|v| !v.is_empty());
        let key = get("property").or_else(|| get("name")).or_else(|| get("itemprop")).unwrap_or("").to_lowercase();
        if !USEFUL_META.is_match(&key) || out.contains_key(&key) {
            continue;
        }
        if let Some(content) = get("content") {
            out.insert(key, json!(content.chars().take(2000).collect::<String>()));
        }
    }
    out
}

/* ---------- only public internet addresses ---------- */
fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let o = v.octets();
            !(v.is_private() || v.is_loopback() || v.is_link_local() || v.is_broadcast() || v.is_documentation() || v.is_unspecified()
                || o[0] == 0 || (o[0] == 100 && (64..128).contains(&o[1])) || o[0] >= 224 || (o[0] == 192 && o[1] == 0 && o[2] == 0)
                || (o[0] == 198 && (o[1] == 18 || o[1] == 19)))
        }
        IpAddr::V6(v) => {
            if let Some(v4) = v.to_ipv4_mapped() {
                return public_ip(IpAddr::V4(v4));
            }
            let s = v.segments();
            !(v.is_loopback() || v.is_unspecified() || (s[0] & 0xfe00) == 0xfc00 || (s[0] & 0xffc0) == 0xfe80 || (s[0] & 0xff00) == 0xff00
                || (s[0] == 0x2001 && s[1] == 0x0db8) || (s[0] == 0x0064 && s[1] == 0xff9b))
        }
    }
}

// the first public address of the host, or None if any address is internal
async fn resolve_public(host: &str, port: u16) -> Option<SocketAddr> {
    let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host, port)).await.ok()?.collect();
    if addrs.is_empty() || addrs.iter().any(|a| !public_ip(a.ip())) {
        return None;
    }
    addrs.into_iter().next()
}

pub(crate) async fn read_limited(resp: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    let mut s = resp.bytes_stream();
    while let Some(chunk) = s.next().await {
        buf.extend_from_slice(&chunk.map_err(err)?);
        if buf.len() >= limit {
            buf.truncate(limit);
            break;
        }
    }
    Ok(buf)
}

fn client(ua: &str, pin: Option<(&str, SocketAddr)>) -> Result<reqwest::Client, String> {
    let mut b = reqwest::Client::builder().user_agent(ua).timeout(Duration::from_secs(15)).redirect(reqwest::redirect::Policy::none());
    if let Some((host, addr)) = pin {
        b = b.resolve(host, addr);
    }
    b.build().map_err(err)
}

struct Fetched {
    code: u16,
    url: String,
    content_type: String,
    body: Vec<u8>,
}
fn no_page(code: u16, url: &url::Url) -> Result<Fetched, String> {
    Ok(Fetched { code, url: url.to_string(), content_type: String::new(), body: vec![] })
}

// GET a public page: manual redirects (at most 4), every hop checked and pinned
async fn get_public(start: &str, ua: &str, accept: &str, limit: usize) -> Result<Fetched, String> {
    let mut url = url::Url::parse(start).map_err(|_| "Not a link to a page".to_string())?;
    for _ in 0..4 {
        if url.scheme() != "http" && url.scheme() != "https" {
            return no_page(400, &url);
        }
        let host = url.host_str().unwrap_or("").to_string();
        let port = url.port_or_known_default().unwrap_or(443);
        let Some(addr) = resolve_public(host.trim_matches(&['[', ']'][..]), port).await else {
            return no_page(403, &url);
        };
        let c = client(ua, Some((&host, addr)))?;
        let resp = match c.get(url.clone()).header("Accept", accept).header("Accept-Language", "en,ru;q=0.8").send().await {
            Ok(r) => r,
            Err(_) => return no_page(0, &url),
        };
        let code = resp.status().as_u16();
        if (300..400).contains(&code) {
            let loc = resp.headers().get("location").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
            match url.join(&loc) {
                Ok(next) if !loc.is_empty() => { url = next; continue; }
                _ => return no_page(code, &url),
            }
        }
        let content_type = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        let body = if code == 200 { read_limited(resp, limit).await? } else { vec![] };
        return Ok(Fetched { code, url: url.to_string(), content_type, body });
    }
    no_page(310, &url)
}

pub async fn page_limited(url: &str) -> Result<Value, String> {
    match tokio::time::timeout(Duration::from_secs(15), page(url)).await {
        Ok(r) => r,
        Err(_) => Ok(json!({ "status": 0 })),
    }
}

async fn page(url: &str) -> Result<Value, String> {
    let f = get_public(url, BROWSER_UA, "text/html,application/xhtml+xml", 1_500_000).await?;
    if f.code != 200 {
        return Ok(json!({ "status": f.code }));
    }
    if !f.content_type.to_lowercase().contains("html") {
        return Ok(json!({ "status": 415 }));
    }
    let html = String::from_utf8_lossy(&f.body);
    let title = TITLE.captures(&html).map(|c| decode(&c[1]).trim().to_string()).unwrap_or_default();
    let ld: Vec<Value> = LD_JSON
        .captures_iter(&html)
        .map(|c| c[1].trim().to_string())
        .filter(|v| !v.is_empty() && v.len() <= 60000)
        .take(3)
        .map(Value::from)
        .collect();
    Ok(json!({ "status": 200, "url": f.url, "title": title, "meta": metas(&html, 60), "jsonld": ld }))
}

// Spotify page: title, "Artist · Album · Song · 1987" and the cover (only open.spotify.com, no sign-in)
pub async fn spotify(url: &str) -> Result<Value, String> {
    let c = SPOTIFY_URL.captures(url).ok_or("Not a Spotify link")?;
    let page = format!("https://open.spotify.com/{}/{}", c[1].to_lowercase(), &c[2]);
    // a full browser user agent gets an empty player without the track details
    let f = get_public(&page, SHORT_UA, "text/html", 2_000_000).await?;
    if f.code != 200 {
        return Ok(json!({ "status": f.code }));
    }
    let m = metas(&String::from_utf8_lossy(&f.body), 200);
    let get = |k: &str| m.get(k).cloned().unwrap_or_else(|| json!(""));
    Ok(json!({
        "status": 200, "title": get("og:title"), "description": get("og:description"), "image": get("og:image"),
        "date": get("music:release_date"), "duration": get("music:duration"),
    }))
}

fn names(v: Option<&Value>, field: Option<&str>) -> String {
    let Some(Value::Array(a)) = v else { return v.and_then(|x| x.as_str()).unwrap_or("").to_string() };
    a.iter()
        .filter_map(|x| match field { Some(f) => x.get(f).and_then(|y| y.as_str()), None => x.as_str() })
        .filter(|s| !s.is_empty())
        .take(5)
        .collect::<Vec<_>>()
        .join(", ")
}

// Steam game: name, release date, developer, publisher, genres, description and the vertical cover if there is one
pub async fn steam(id: &str) -> Result<Value, String> {
    if id.is_empty() || id.len() > 10 || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Not a Steam game".into());
    }
    let api = format!("https://store.steampowered.com/api/appdetails?l=english&filters=basic,release_date,developers,publishers,genres&appids={id}");
    let capsule = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900.jpg");
    // the game details and the check for the vertical cover go at the same time
    let has_capsule = async {
        match client(SHORT_UA, None) {
            Ok(c) => c.head(&capsule).send().await.map(|r| r.status().as_u16() == 200).unwrap_or(false),
            Err(_) => false,
        }
    };
    let (f, has_capsule) = tokio::join!(get_public(&api, SHORT_UA, "application/json", 2_000_000), has_capsule);
    let f = f?;
    if f.code != 200 {
        return Ok(json!({ "status": f.code }));
    }
    let root: Value = serde_json::from_slice(&f.body).unwrap_or(Value::Null);
    let data = &root[id]["data"];
    if !data.is_object() {
        return Ok(json!({ "status": 404 }));
    }
    static TAGS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^>]+>").unwrap());
    let desc = decode(&TAGS.replace_all(data["short_description"].as_str().unwrap_or(""), "")).trim().to_string();
    Ok(json!({
        "status": 200,
        "name": data["name"].as_str().unwrap_or(""),
        "date": data["release_date"]["date"].as_str().unwrap_or(""),
        "developer": names(data.get("developers"), None),
        "publisher": names(data.get("publishers"), None),
        "genres": names(data.get("genres"), Some("description")),
        "description": desc,
        "image": if has_capsule { capsule } else { data["header_image"].as_str().unwrap_or("").to_string() },
    }))
}
