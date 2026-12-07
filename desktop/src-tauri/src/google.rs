// Google sign-in for the desktop app: the system browser, the code comes back to 127.0.0.1, PKCE.
// The refresh key is kept in the app data folder, readable only by the current user.
use crate::{data_dir, err};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::RngCore;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const SCOPE: &str = "openid email https://www.googleapis.com/auth/drive.file";
const EMBEDDED: &str = include_str!(concat!(env!("OUT_DIR"), "/google-client.json"));
pub const NO_DRIVE: &str = "Google did not grant access to Drive. Sign in again and tick every checkbox on the Google page, including access to Google Drive files.";

struct Access {
    token: String,
    exp: u64, // ms since 1970
}
static ACCESS: Mutex<Option<Access>> = Mutex::new(None);

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// understands both the file downloaded from Google Cloud ({"installed":{...}}) and plain {"client_id","client_secret"}
fn parse_config(s: &str) -> Option<(String, String)> {
    let v: Value = serde_json::from_str(s).ok()?;
    let d = v.get("installed").or(v.get("web")).unwrap_or(&v);
    let id = d.get("client_id")?.as_str()?.to_string();
    let secret = d.get("client_secret").and_then(|x| x.as_str()).unwrap_or("").to_string();
    if id.is_empty() { None } else { Some((id, secret)) }
}
fn config(app: &AppHandle) -> Option<(String, String)> {
    fs::read_to_string(data_dir(app).join("google-client.json")).ok().and_then(|s| parse_config(&s)).or_else(|| parse_config(EMBEDDED))
}

fn token_file(app: &AppHandle) -> std::path::PathBuf {
    data_dir(app).join("google.json")
}
fn saved(app: &AppHandle) -> Value {
    fs::read_to_string(token_file(app)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null)
}
fn save(app: &AppHandle, v: &Value) -> Result<(), String> {
    let p = token_file(app);
    fs::write(&p, v.to_string()).map_err(err)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&p, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}
fn clear_local(app: &AppHandle) {
    *ACCESS.lock().unwrap() = None;
    let _ = fs::remove_file(token_file(app));
}

pub fn status(app: &AppHandle) -> Value {
    let s = saved(app);
    json!({ "configured": config(app).is_some(), "signedIn": s.get("refresh").and_then(|v| v.as_str()).is_some(), "email": s.get("email") })
}

pub fn save_config(app: &AppHandle, text: &str) -> Result<Value, String> {
    if parse_config(text).is_none() {
        return Err("The file has no client_id. Download the JSON of a “Desktop app” client.".into());
    }
    fs::write(data_dir(app).join("google-client.json"), text).map_err(err)?;
    Ok(status(app))
}

async fn token_request(app: &AppHandle, form: &[(&str, &str)]) -> Result<Value, String> {
    let (id, secret) = config(app).ok_or("The Google app key (client_id) is not set.")?;
    let mut f: Vec<(&str, &str)> = form.to_vec();
    f.push(("client_id", id.as_str()));
    if !secret.is_empty() {
        f.push(("client_secret", secret.as_str()));
    }
    let r = reqwest::Client::new().post("https://oauth2.googleapis.com/token").form(&f).timeout(Duration::from_secs(20)).send().await.map_err(err)?;
    let ok = r.status().is_success();
    let v: Value = r.json().await.unwrap_or(Value::Null);
    if !ok {
        return Err(format!("google:{}", v.get("error").and_then(|e| e.as_str()).unwrap_or("error")));
    }
    Ok(v)
}

fn apply_access(v: &Value) {
    let secs = v.get("expires_in").and_then(|x| x.as_u64()).unwrap_or(3600);
    if let Some(t) = v.get("access_token").and_then(|x| x.as_str()) {
        *ACCESS.lock().unwrap() = Some(Access { token: t.to_string(), exp: now_ms() + secs.saturating_sub(120).max(60) * 1000 });
    }
}

fn email_from_id_token(t: Option<&str>) -> Option<String> {
    let payload = t?.split('.').nth(1)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload.trim_end_matches('=')).ok()?;
    let v: Value = serde_json::from_slice(&bytes).ok()?;
    v.get("email").and_then(|e| e.as_str()).map(String::from)
}

fn random(n: usize) -> String {
    let mut b = vec![0u8; n];
    rand::thread_rng().fill_bytes(&mut b);
    URL_SAFE_NO_PAD.encode(b)
}

fn page(title: &str, text: &str) -> String {
    format!("<!doctype html><meta charset=utf-8><title>EasyTierLister</title><body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#111113;color:#F4F4F5;font:16px -apple-system,system-ui,sans-serif\"><div style=\"text-align:center\"><div style=\"font-size:28px;font-weight:700;margin-bottom:8px\">{title}</div><div style=\"color:#A1A1AA\">{text}</div></div></body>")
}

fn query_param(q: &str, key: &str) -> Option<String> {
    url::form_urlencoded::parse(q.as_bytes()).find(|(k, _)| k == key).map(|(_, v)| v.into_owned())
}

pub async fn sign_in(app: &AppHandle, _lang: &str) -> Result<Value, String> {
    let (client_id, _) = config(app).ok_or("The Google app key (client_id) is not set.")?;
    let verifier = random(48);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = random(16);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.map_err(err)?;
    let redirect = format!("http://127.0.0.1:{}/", listener.local_addr().map_err(err)?.port());
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id={}&redirect_uri={}&scope={}&code_challenge={}&code_challenge_method=S256&state={}&access_type=offline&prompt=consent",
        url::form_urlencoded::byte_serialize(client_id.as_bytes()).collect::<String>(),
        url::form_urlencoded::byte_serialize(redirect.as_bytes()).collect::<String>(),
        url::form_urlencoded::byte_serialize(SCOPE.as_bytes()).collect::<String>(),
        challenge, state
    );
    app.opener().open_url(&url, None::<&str>).map_err(err)?;

    let deadline = Instant::now() + Duration::from_secs(300);
    let too_long = "Sign-in was not completed within 5 minutes. Please try again.";
    let (mut code, mut error) = (None::<String>, None::<String>);
    while code.is_none() && error.is_none() {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(too_long.into());
        }
        let Ok(Ok((mut sock, _))) = tokio::time::timeout(left, listener.accept()).await else { return Err(too_long.into()) };
        let mut buf = vec![0u8; 8192];
        let n = match tokio::time::timeout(Duration::from_secs(5), sock.read(&mut buf)).await { Ok(Ok(n)) => n, _ => continue };
        let req = String::from_utf8_lossy(&buf[..n]).to_string();
        let Some(path) = req.lines().next().filter(|l| l.starts_with("GET ")).and_then(|l| l.split(' ').nth(1)) else { continue };
        let q = path.split_once('?').map(|x| x.1).unwrap_or("");
        // only an answer with our state can sign in or cancel
        if query_param(q, "state").as_deref() == Some(state.as_str()) {
            error = query_param(q, "error");
            code = query_param(q, "code");
        }
        let body = if code.is_some() {
            page("Done!", "You are signed in. You can close this tab and return to EasyTierLister.")
        } else if error.is_some() {
            page("Sign-in cancelled", "Return to EasyTierLister and try again.")
        } else {
            String::new()
        };
        let status = if body.is_empty() { "404 Not Found" } else { "200 OK" };
        let resp = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        let _ = sock.write_all(resp.as_bytes()).await;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_focus();
    }
    if let Some(e) = error {
        return Err(if e == "access_denied" { "Sign-in cancelled.".into() } else { format!("Sign-in error: {e}") });
    }
    let code = code.unwrap();
    let tok = token_request(app, &[("code", code.as_str()), ("redirect_uri", redirect.as_str()), ("grant_type", "authorization_code"), ("code_verifier", verifier.as_str())]).await?;
    let Some(refresh) = tok.get("refresh_token").and_then(|v| v.as_str()) else {
        return Err("Google did not return a refresh token. Please sign in again.".into());
    };
    // Google may give a sign-in without Drive access if the Drive checkbox was not ticked
    if !tok.get("scope").and_then(|v| v.as_str()).unwrap_or("").contains("drive.file") {
        revoke(refresh).await;
        return Err(NO_DRIVE.into());
    }
    apply_access(&tok);
    let email = email_from_id_token(tok.get("id_token").and_then(|v| v.as_str()));
    save(app, &json!({ "refresh": refresh, "email": email }))?;
    Ok(status(app))
}

async fn revoke(token: &str) {
    let _ = reqwest::Client::new().post("https://oauth2.googleapis.com/revoke").form(&[("token", token)]).timeout(Duration::from_secs(10)).send().await;
}

pub async fn token(app: &AppHandle, force: bool) -> Result<Value, String> {
    let s = saved(app);
    let Some(refresh) = s.get("refresh").and_then(|v| v.as_str()).map(String::from) else { return Ok(Value::Null) };
    let fresh = ACCESS.lock().unwrap().as_ref().filter(|a| !force && now_ms() < a.exp).map(|a| (a.token.clone(), a.exp));
    let (tok, exp) = match fresh {
        Some(x) => x,
        None => {
            match token_request(app, &[("refresh_token", refresh.as_str()), ("grant_type", "refresh_token")]).await {
                Ok(v) => apply_access(&v),
                Err(e) if e == "google:invalid_grant" || e == "google:invalid_client" || e == "google:unauthorized_client" => {
                    clear_local(app);
                    return Ok(Value::Null);
                }
                Err(e) => return Err(e),
            }
            let a = ACCESS.lock().unwrap();
            let a = a.as_ref().ok_or("No connection to Google")?;
            (a.token.clone(), a.exp)
        }
    };
    Ok(json!({ "token": tok, "exp": exp, "email": s.get("email") }))
}

pub async fn sign_out(app: &AppHandle) -> Result<Value, String> {
    let s = saved(app);
    clear_local(app);
    if let Some(t) = s.get("refresh").and_then(|v| v.as_str()) {
        revoke(t).await;
    }
    Ok(status(app))
}
