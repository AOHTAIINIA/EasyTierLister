// Updates for macOS and Linux, the same way as in EasyTierLister.exe: the latest GitHub release of the app.
// The file is checked against the SHA-256 that GitHub keeps for it, and only the latest release can be installed
// (the page cannot ask for an older one). What can be replaced in place:
//  - macOS: the whole EasyTierLister.app (the release has it as EasyTierLister_X.Y.Z_universal.app.tar.gz);
//  - Linux: the EasyTierLister AppImage the app runs from. A .deb install belongs to the system: there the page only
//    offers the download.
// Installing only puts the new version in place; the page saves everything and then calls `restart` (relaunch).
use crate::arg;
use futures_util::StreamExt;
use regex::Regex;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;
use tauri::AppHandle;

const REPO: &str = "AOHTAIINIA/EasyTierLister";
const MAX_SIZE: u64 = 200 * 1024 * 1024; // the AppImage is about 80 MB
// macOS: the new bundle is unpacked here, the old one waits here until the next start (both next to the app)
const MAC_STAGE: &str = ".EasyTierLister-update";
const MAC_OLD: &str = ".EasyTierLister-old.app";
static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\d{1,3}\.\d{1,3}$").unwrap());
// the downloaded and checked file and its SHA-256
static READY: Mutex<Option<(PathBuf, String)>> = Mutex::new(None);

fn ok() -> Value {
    json!({ "ok": true })
}
fn fail(why: &str) -> Value {
    json!({ "ok": false, "error": why })
}

// only GitHub over https, also after redirects (release files live on *.githubusercontent.com)
fn github(u: &url::Url) -> bool {
    let h = u.host_str().unwrap_or("").to_ascii_lowercase();
    u.scheme() == "https" && (h == "github.com" || h == "api.github.com" || h.ends_with(".githubusercontent.com"))
}
static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent("EasyTierLister")
        .connect_timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() > 5 {
                a.error("too many redirects")
            } else if github(a.url()) {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()
        .unwrap_or_default()
});

// What this copy of the app can replace
enum Target {
    Mac(PathBuf),      // EasyTierLister.app
    AppImage(PathBuf), // the EasyTierLister .AppImage file
}
fn target() -> Option<Target> {
    let exe = std::env::current_exe().ok()?;
    if cfg!(target_os = "macos") {
        let bundle = exe.parent()?.parent()?.parent()?; // .app/Contents/MacOS/easytierlister
        if bundle.extension().map(|e| e == "app").unwrap_or(false) {
            return Some(Target::Mac(bundle.to_path_buf()));
        }
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        // APPIMAGE is inherited by child processes: trust it only when this program itself runs from that AppImage
        // (its files are mounted at APPDIR) and the file is ours, never some other AppImage that started us
        let dir = PathBuf::from(std::env::var_os("APPDIR")?);
        let p = PathBuf::from(std::env::var_os("APPIMAGE")?);
        let ours = p.file_name().map(|n| n.to_string_lossy().starts_with("EasyTierLister")).unwrap_or(false);
        if dir.is_absolute() && exe.starts_with(&dir) && ours && p.is_file() {
            return Some(Target::AppImage(p));
        }
    }
    None
}
// the release file for this copy: EasyTierLister_<any version>_universal.app.tar.gz or _amd64.AppImage
fn is_asset(t: &Target, name: &str) -> bool {
    let tail = match t {
        Target::Mac(_) => "_universal.app.tar.gz",
        Target::AppImage(_) => "_amd64.AppImage",
    };
    name.starts_with("EasyTierLister_") && name.ends_with(tail) && !name.contains('/')
}
// the download goes next to what it replaces: the same disk, so the swap is a rename
fn download_path(t: &Target) -> Option<PathBuf> {
    match t {
        Target::Mac(b) => Some(b.parent()?.join(".EasyTierLister-update.tar.gz")),
        Target::AppImage(p) => Some(PathBuf::from(format!("{}.update", p.to_string_lossy()))),
    }
}

async fn latest() -> Result<Value, String> {
    let get = HTTP.get(format!("https://api.github.com/repos/{REPO}/releases/latest")).header("Accept", "application/vnd.github+json").send();
    let resp = tokio::time::timeout(Duration::from_secs(20), get).await.map_err(crate::err)?.map_err(crate::err)?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    // more than 2 MB is not a release description: cut off, the JSON below then fails
    let bytes = tokio::time::timeout(Duration::from_secs(20), crate::meta::read_limited(resp, 2 << 20)).await.map_err(crate::err)??;
    let r: Value = serde_json::from_slice(&bytes).map_err(crate::err)?;
    let tag = arg(&r, "tag_name").unwrap_or("");
    let flag = |k: &str| r.get(k).and_then(|v| v.as_bool()).unwrap_or(false);
    if !TAG.is_match(tag) || flag("draft") || flag("prerelease") {
        return Err("no release".into());
    }
    Ok(r)
}
// the release file for this copy, with exactly the expected address: (address, size, sha256)
fn find(r: &Value, t: &Target) -> Option<(String, u64, Option<String>)> {
    let tag = arg(r, "tag_name")?;
    r.get("assets")?.as_array()?.iter().find_map(|a| {
        let name = arg(a, "name")?;
        let url = format!("https://github.com/{REPO}/releases/download/{tag}/{name}");
        if !is_asset(t, name) || arg(a, "browser_download_url") != Some(url.as_str()) {
            return None;
        }
        let sha = arg(a, "digest").filter(|d| d.len() == 71 && d.starts_with("sha256:")).map(|d| d[7..].to_ascii_lowercase());
        Some((url, a.get("size").and_then(|v| v.as_u64()).unwrap_or(0), sha))
    })
}

// Is there a release: { version, url, exe } - exe: this copy can install it itself (the page compares versions)
pub async fn check() -> Value {
    let Ok(r) = latest().await else { return Value::Null };
    let tag = arg(&r, "tag_name").unwrap_or("").to_string();
    let exe = target().map(|t| find(&r, &t).is_some()).unwrap_or(false);
    json!({ "version": tag, "url": format!("https://github.com/{REPO}/releases/tag/{tag}"), "exe": exe })
}

fn sha_file(p: &Path) -> Option<String> {
    let mut f = fs::File::open(p).ok()?;
    let mut h = Sha256::new();
    std::io::copy(&mut f, &mut h).ok()?;
    Some(format!("{:x}", h.finalize()))
}

// Download the file of release `tag` (it must be the latest one) next to the app and check it
pub async fn download(tag: &str) -> Value {
    if !TAG.is_match(tag) {
        return fail("bad");
    }
    let Some(t) = target() else { return fail("noasset") };
    let Some(path) = download_path(&t) else { return fail("nowrite") };
    let r = match latest().await {
        Ok(r) => r,
        Err(_) => return fail("net"),
    };
    if arg(&r, "tag_name") != Some(tag) {
        return fail("notlatest");
    }
    let Some((url, size, sha)) = find(&r, &t) else { return fail("noasset") };
    if size == 0 || size > MAX_SIZE {
        return fail("size");
    }
    let Some(want) = sha else { return fail("nohash") };
    let file = match fs::File::create(&path) {
        Ok(f) => f,
        Err(_) => return fail("nowrite"), // the folder is read-only (for example /Applications without admin rights)
    };
    if let Err(why) = fetch(&url, file, &want).await {
        let _ = fs::remove_file(&path);
        return fail(why);
    }
    #[cfg(unix)]
    if let Target::AppImage(_) = t {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o755));
    }
    *READY.lock().unwrap() = Some((path, want));
    ok()
}
async fn fetch(url: &str, file: fs::File, want: &str) -> Result<(), &'static str> {
    // no answer at all (a stalled connection): give up instead of waiting forever
    let resp = tokio::time::timeout(Duration::from_secs(30), HTTP.get(url).header("Accept", "application/octet-stream").send())
        .await
        .map_err(|_| "net")?
        .map_err(|_| "net")?;
    if !github(resp.url()) {
        return Err("host");
    }
    if !resp.status().is_success() {
        return Err("net");
    }
    let mut out = BufWriter::with_capacity(256 << 10, file);
    let mut stream = resp.bytes_stream();
    let mut h = Sha256::new();
    let mut total: u64 = 0;
    loop {
        // the connection dropped: give up after 30 s instead of waiting forever
        let next = tokio::time::timeout(Duration::from_secs(30), stream.next()).await.map_err(|_| "net")?;
        let Some(chunk) = next else { break };
        let chunk = chunk.map_err(|_| "net")?;
        total += chunk.len() as u64;
        if total > MAX_SIZE {
            return Err("size");
        }
        out.write_all(&chunk).map_err(|_| "nowrite")?;
        h.update(&chunk);
    }
    // on disk for real before it replaces the app: a power cut right after the swap must not leave a broken file
    let file = out.into_inner().map_err(|_| "nowrite")?;
    file.sync_all().map_err(|_| "nowrite")?;
    if format!("{:x}", h.finalize()) != want {
        return Err("hash");
    }
    Ok(())
}

// Put the downloaded version in place of this one; it starts with `restart` (relaunch) or the next time
pub async fn install() -> Value {
    let Some((file, want)) = READY.lock().unwrap().take() else { return fail("nofile") };
    let Some(t) = target() else { return fail("nofile") };
    // re-hash, unpack and rename are disk work: off the async workers
    let res = tauri::async_runtime::spawn_blocking(move || {
        // the file was not changed after the check
        let res = if sha_file(&file).as_deref() != Some(want.as_str()) {
            Err("hash")
        } else {
            match &t {
                // the running AppImage keeps working from the old file: a rename replaces it in one step
                Target::AppImage(p) => fs::rename(&file, p).map_err(|_| "move").map(|_| sync_dir(p)),
                Target::Mac(bundle) => swap_mac(bundle, &file),
            }
        };
        let _ = fs::remove_file(&file);
        res
    })
    .await
    .unwrap_or(Err("move"));
    match res {
        Ok(()) => ok(),
        Err(why) => fail(why),
    }
}
// the rename itself on disk too
fn sync_dir(p: &Path) {
    if let Some(d) = p.parent() {
        if let Ok(f) = fs::File::open(d) {
            let _ = f.sync_all();
        }
    }
}
// macOS: unpack next to the app, then EasyTierLister.app -> old, new -> EasyTierLister.app; anything fails - the old one
// stays. The old bundle is removed at the next start (cleanup), when the new one has started
fn swap_mac(bundle: &Path, tarball: &Path) -> Result<(), &'static str> {
    let dir = bundle.parent().ok_or("move")?;
    let stage = dir.join(MAC_STAGE);
    let old = dir.join(MAC_OLD);
    let _ = fs::remove_dir_all(&stage);
    let _ = fs::remove_dir_all(&old);
    fs::create_dir(&stage).map_err(|_| "nowrite")?;
    let unpacked = Command::new("/usr/bin/tar").arg("-xzf").arg(tarball).arg("-C").arg(&stage).status().map(|s| s.success()).unwrap_or(false);
    let new_app = stage.join("EasyTierLister.app");
    if !unpacked || !new_app.join("Contents/MacOS").is_dir() {
        let _ = fs::remove_dir_all(&stage);
        return Err("unpack");
    }
    // the unpacked files on disk before the swap
    let _ = Command::new("/bin/sync").status();
    if fs::rename(bundle, &old).is_err() {
        let _ = fs::remove_dir_all(&stage);
        return Err("move");
    }
    if fs::rename(&new_app, bundle).is_err() {
        let _ = fs::rename(&old, bundle);
        let _ = fs::remove_dir_all(&stage);
        return Err("move");
    }
    let _ = fs::remove_dir_all(&stage);
    sync_dir(bundle);
    Ok(())
}

// Start this app again once this process has quit (after an update: the new version), then quit
pub fn relaunch(app: &AppHandle) -> bool {
    let Some(t) = target() else { return false };
    let (path, open) = match t {
        Target::Mac(b) => (b, "open -n \"$1\""),
        Target::AppImage(p) => (p, "exec \"$1\""),
    };
    // a small shell waits for this process to end, so the two versions never write the data at the same time
    let mut cmd = Command::new("/bin/sh");
    cmd.arg("-c")
        .arg(format!("while kill -0 {} 2>/dev/null; do sleep 0.2; done; {open}", std::process::id()))
        .arg("sh")
        .arg(&path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    // the new AppImage sets up its own environment: entries pointing into the old one (gone on exit) are dropped,
    // the rest of each variable (PATH, XDG_DATA_DIRS…) stays as it was
    if let Some(dir) = std::env::var("APPDIR").ok().filter(|d| !d.is_empty()) {
        for (k, v) in std::env::vars() {
            if !v.contains(&dir) {
                continue;
            }
            let rest: Vec<&str> = v.split(':').filter(|part| !part.contains(&dir)).collect();
            if rest.iter().all(|x| x.is_empty()) {
                cmd.env_remove(&k);
            } else {
                cmd.env(&k, rest.join(":"));
            }
        }
    }
    for k in ["APPDIR", "APPIMAGE", "ARGV0", "OWD"] {
        cmd.env_remove(k);
    }
    let started = cmd.spawn().is_ok();
    if started {
        crate::close_now(app);
    }
    started
}

// Leftovers of an update: the old macOS bundle, a download that stopped half way
pub fn cleanup() {
    let Some(t) = target() else { return };
    if let Some(p) = download_path(&t) {
        let _ = fs::remove_file(p);
    }
    if let Target::Mac(b) = &t {
        if let Some(dir) = b.parent() {
            let _ = fs::remove_dir_all(dir.join(MAC_STAGE));
            let _ = fs::remove_dir_all(dir.join(MAC_OLD));
        }
    }
}
