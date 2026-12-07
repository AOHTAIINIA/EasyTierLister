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
static ENTITY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp);").unwrap());

fn decode(s: &str) -> String {
    ENTITY
        .replace_all(s, |c: &regex::Captures| {
            let e = &c[1];
            let ch = if let Some(h) = e.strip_prefix("#x") {
                u32::from_str_radix(h, 16).ok().and_then(char::from_u32)
            } else if let Some(d) = e.strip_prefix('#') {
                d.parse().ok().and_then(char::from_u32)
            } else {
                Some(match e { "amp" => '&', "lt" => '<', "gt" => '>', "quot" => '"', "apos" => '\'', _ => ' ' })
            };
            ch.map(String::from).unwrap_or_default()
        })
        .into_owned()
}

// attribute value of one tag: name="…", name='…' or name=…
fn attr(tag: &str, name: &str) -> String {
    let re = Regex::new(&format!(r#"(?is)\b{}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#, regex::escape(name))).unwrap();
    re.captures(tag)
        .and_then(|c| c.get(1).or(c.get(2)).or(c.get(3)))
        .map(|m| decode(m.as_str()).trim().to_string())
        .unwrap_or_default()
}

fn metas(html: &str, limit: usize) -> Map<String, Value> {
    let mut out = Map::new();
    for m in META_TAG.find_iter(html) {
        if out.len() >= limit {
            break;
        }
        let t = m.as_str();
        let mut key = attr(t, "property");
        if key.is_empty() { key = attr(t, "name"); }
        if key.is_empty() { key = attr(t, "itemprop"); }
        let key = key.to_lowercase();
        if !USEFUL_META.is_match(&key) || out.contains_key(&key) {
            continue;
        }
        let content = attr(t, "content");
        if !content.is_empty() {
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

async fn read_limited(resp: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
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

// GET a public page: manual redirects (at most 4), every hop checked and pinned
async fn get_public(start: &str, ua: &str, accept: &str, limit: usize) -> Result<(u16, String, String, Vec<u8>), String> {
    let mut url = url::Url::parse(start).map_err(|_| "Not a link to a page".to_string())?;
    for _ in 0..4 {
        if url.scheme() != "http" && url.scheme() != "https" {
            return Ok((400, url.to_string(), String::new(), vec![]));
        }
        let host = url.host_str().unwrap_or("").to_string();
        let port = url.port_or_known_default().unwrap_or(443);
        let Some(addr) = resolve_public(host.trim_matches(&['[', ']'][..]), port).await else {
            return Ok((403, url.to_string(), String::new(), vec![]));
        };
        let c = client(ua, Some((&host, addr)))?;
        let resp = match c.get(url.clone()).header("Accept", accept).header("Accept-Language", "en,ru;q=0.8").send().await {
            Ok(r) => r,
            Err(_) => return Ok((0, url.to_string(), String::new(), vec![])),
        };
        let code = resp.status().as_u16();
        if (300..400).contains(&code) {
            let loc = resp.headers().get("location").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
            match url.join(&loc) {
                Ok(next) if !loc.is_empty() => { url = next; continue; }
                _ => return Ok((code, url.to_string(), String::new(), vec![])),
            }
        }
        let ct = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        if code != 200 {
            return Ok((code, url.to_string(), ct, vec![]));
        }
        let body = read_limited(resp, limit).await?;
        return Ok((200, url.to_string(), ct, body));
    }
    Ok((310, url.to_string(), String::new(), vec![]))
}

pub async fn page_limited(url: &str) -> Result<Value, String> {
    match tokio::time::timeout(Duration::from_secs(15), page(url)).await {
        Ok(r) => r,
        Err(_) => Ok(json!({ "status": 0 })),
    }
}

async fn page(url: &str) -> Result<Value, String> {
    let (code, final_url, ct, body) = get_public(url, BROWSER_UA, "text/html,application/xhtml+xml", 1_500_000).await?;
    if code != 200 {
        return Ok(json!({ "status": code }));
    }
    if !ct.to_lowercase().contains("html") {
        return Ok(json!({ "status": 415 }));
    }
    let html = String::from_utf8_lossy(&body).to_string();
    let title = TITLE.captures(&html).map(|c| decode(&c[1]).trim().to_string()).unwrap_or_default();
    let ld: Vec<Value> = LD_JSON
        .captures_iter(&html)
        .map(|c| c[1].trim().to_string())
        .filter(|v| !v.is_empty() && v.len() <= 60000)
        .take(3)
        .map(Value::from)
        .collect();
    Ok(json!({ "status": 200, "url": final_url, "title": title, "meta": metas(&html, 60), "jsonld": ld }))
}

fn meta_of(html: &str, key: &str) -> String {
    metas(html, 200).get(key).and_then(|v| v.as_str()).unwrap_or("").to_string()
}

// Spotify page: title, "Artist · Album · Song · 1987" and the cover (only open.spotify.com, no sign-in)
pub async fn spotify(url: &str) -> Result<Value, String> {
    let c = SPOTIFY_URL.captures(url).ok_or("Not a Spotify link")?;
    let page = format!("https://open.spotify.com/{}/{}", c[1].to_lowercase(), &c[2]);
    // a full browser user agent gets an empty player without the track details
    let (code, _, _, body) = get_public(&page, SHORT_UA, "text/html", 2_000_000).await?;
    if code != 200 {
        return Ok(json!({ "status": code }));
    }
    let html = String::from_utf8_lossy(&body);
    Ok(json!({
        "status": 200, "title": meta_of(&html, "og:title"), "description": meta_of(&html, "og:description"),
        "image": meta_of(&html, "og:image"), "date": meta_of(&html, "music:release_date"),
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
    let (code, _, _, body) = get_public(&api, SHORT_UA, "application/json", 2_000_000).await?;
    if code != 200 {
        return Ok(json!({ "status": code }));
    }
    let root: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let data = &root[id]["data"];
    if !data.is_object() {
        return Ok(json!({ "status": 404 }));
    }
    static TAGS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^>]+>").unwrap());
    let desc = decode(&TAGS.replace_all(data["short_description"].as_str().unwrap_or(""), "")).trim().to_string();
    let capsule = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900.jpg");
    let has_capsule = match client(SHORT_UA, None) {
        Ok(c) => c.head(&capsule).send().await.map(|r| r.status().as_u16() == 200).unwrap_or(false),
        Err(_) => false,
    };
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
