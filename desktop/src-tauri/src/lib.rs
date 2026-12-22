// EasyTierLister for macOS and Linux: the same web app as EasyTierLister.exe in the system web view.
// The page talks to the app through one command, `native(cmd, args)`, with the same commands as the Windows app.
use base64::{engine::general_purpose::STANDARD, Engine};
use regex::Regex;
use serde_json::{json, Value};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::LazyLock;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

mod google;
mod meta;
mod update;

type Res = Result<Value, String>;

pub(crate) fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}
pub(crate) fn arg<'a>(a: &'a Value, k: &str) -> Option<&'a str> {
    a.get(k).and_then(|v| v.as_str())
}

pub(crate) fn data_dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("EasyTierLister"));
    let _ = fs::create_dir_all(&d);
    d
}

/* ---------- files the page may touch: the state file and pictures in an "images" folder ---------- */
static IMAGE_NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^img_[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png|gif|svg|avif|bin)$").unwrap());

fn path_arg(a: &Value) -> Result<PathBuf, String> {
    let p = PathBuf::from(arg(a, "path").unwrap_or(""));
    if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("A full path is required".into());
    }
    Ok(p)
}
fn name_of(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default()
}
fn state_file(a: &Value) -> Result<PathBuf, String> {
    let p = path_arg(a)?;
    if name_of(&p) != "tierlists-state.json" {
        return Err("Invalid file".into());
    }
    Ok(p)
}
fn images_dir(a: &Value) -> Result<PathBuf, String> {
    let p = path_arg(a)?;
    if name_of(&p) != "images" {
        return Err("Invalid folder".into());
    }
    Ok(p)
}
fn image_file(a: &Value) -> Result<PathBuf, String> {
    let p = path_arg(a)?;
    let dir = p.parent().map(name_of).unwrap_or_default();
    let file = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if dir != "images" || !IMAGE_NAME.is_match(&file) {
        return Err("Invalid file".into());
    }
    Ok(p)
}
pub(crate) fn write_atomic(p: &Path, data: &[u8]) -> Result<(), String> {
    write_file(p, data, false)
}
// readable only by the current user from the first byte (sign-in keys)
pub(crate) fn write_private(p: &Path, data: &[u8]) -> Result<(), String> {
    write_file(p, data, true)
}
// a temporary file next to it, then rename: a crash never leaves half a file
fn write_file(p: &Path, data: &[u8], private: bool) -> Result<(), String> {
    use std::io::Write;
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(err)?;
    }
    let tmp = PathBuf::from(format!("{}.tmp", p.display()));
    let _ = fs::remove_file(&tmp);
    let mut o = fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(if private { 0o600 } else { 0o644 });
    }
    #[cfg(not(unix))]
    let _ = private;
    let mut f = o.open(&tmp).map_err(err)?;
    f.write_all(data).map_err(err)?;
    drop(f);
    fs::rename(&tmp, p).map_err(err)
}

/* ---------- app settings (download folder) ---------- */
fn settings_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("settings.json")
}
// a JSON file of the app, or None if it is missing or broken
pub(crate) fn read_json(p: &Path) -> Option<Value> {
    fs::read_to_string(p).ok().and_then(|s| serde_json::from_str(&s).ok())
}
fn read_settings(app: &AppHandle) -> Value {
    read_json(&settings_path(app)).unwrap_or_else(|| json!({}))
}
fn set_download_dir(app: &AppHandle, dir: Option<&str>) -> Result<(), String> {
    let mut st = read_settings(app);
    st["downloadDir"] = json!(dir);
    write_settings(app, &st)
}
fn write_settings(app: &AppHandle, v: &Value) -> Result<(), String> {
    write_atomic(&settings_path(app), v.to_string().as_bytes())
}
fn download_dir(app: &AppHandle) -> Option<String> {
    read_settings(app).get("downloadDir").and_then(|v| v.as_str()).map(String::from)
}

// where files are saved: the chosen folder, or the usual Downloads folder
// (the system web view does not download files by itself, so without this an export would go nowhere)
fn save_dir(app: &AppHandle) -> Option<String> {
    download_dir(app).or_else(|| dirs::download_dir().or_else(dirs::home_dir).map(|p| p.to_string_lossy().to_string()))
}

// Cloud folders that are already on this computer (Dropbox, Google Drive, iCloud, Yandex Disk, OneDrive)
fn detect_clouds() -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let Some(home) = dirs::home_dir() else { return out };
    let mut add = |kind: &str, name: &str, p: PathBuf| {
        if p.is_dir() {
            let s = p.to_string_lossy().to_string();
            if !out.iter().any(|v| v["path"] == s) {
                out.push(json!({ "kind": kind, "name": name, "path": s }));
            }
        }
    };
    // macOS keeps cloud providers in ~/Library/CloudStorage
    if let Ok(rd) = fs::read_dir(home.join("Library/CloudStorage")) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            let p = e.path();
            if n.starts_with("GoogleDrive") {
                add("gdrive", "Google Drive", p.join("My Drive"));
                // the same folder on a Mac in Russian
                add("gdrive", "Google Drive", p.join("\u{41c}\u{43e}\u{439} \u{434}\u{438}\u{441}\u{43a}"));
            } else if n.starts_with("Dropbox") {
                add("dropbox", "Dropbox", p);
            } else if n.starts_with("OneDrive") {
                add("onedrive", "OneDrive", p);
            } else if n.to_lowercase().contains("yandex") {
                add("yandex", "Yandex Disk", p);
            }
        }
    }
    add("icloud", "iCloud Drive", home.join("Library/Mobile Documents/com~apple~CloudDocs"));
    add("gdrive", "Google Drive", home.join("Google Drive/My Drive"));
    add("gdrive", "Google Drive", home.join("Google Drive"));
    add("dropbox", "Dropbox", home.join("Dropbox"));
    add("yandex", "Yandex Disk", home.join("Yandex.Disk.localized"));
    add("yandex", "Yandex Disk", home.join("Yandex.Disk"));
    add("yandex", "Yandex Disk", home.join("YandexDisk"));
    add("onedrive", "OneDrive", home.join("OneDrive"));
    out
}

/* ---------- closing: the page saves and finishes sync first, like in the Windows app ---------- */
static CLOSE_OK: AtomicBool = AtomicBool::new(false);
static CLOSE_ASK: AtomicU64 = AtomicU64::new(0);

pub(crate) fn close_now(app: &AppHandle) {
    CLOSE_OK.store(true, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.close();
    } else {
        app.exit(0);
    }
}

// the system folder dialog; the answer comes back through a channel, so no worker thread waits for it
async fn pick_folder(app: &AppHandle, title: &str) -> Option<String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().set_title(title).pick_folder(move |f| {
        let _ = tx.send(f);
    });
    rx.await.ok().flatten().and_then(|f| f.into_path().ok()).map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
async fn native(app: AppHandle, window: WebviewWindow, cmd: String, args: Option<Value>) -> Res {
    let a = args.unwrap_or_else(|| json!({}));
    match cmd.as_str() {
        "info" => Ok(json!({
            "documents": dirs::document_dir().map(|p| p.to_string_lossy().to_string()),
            "suggestions": detect_clouds(),
        })),
        "exists" => {
            let p = path_arg(&a)?;
            Ok(json!(p.exists()))
        }
        "ensureDir" => {
            fs::create_dir_all(path_arg(&a)?).map_err(err)?;
            Ok(json!(true))
        }
        "readText" => {
            let p = state_file(&a)?;
            Ok(if p.is_file() { json!(fs::read_to_string(p).map_err(err)?) } else { Value::Null })
        }
        "writeText" => {
            write_atomic(&state_file(&a)?, arg(&a, "text").unwrap_or("").as_bytes())?;
            Ok(json!(true))
        }
        "list" => {
            let p = images_dir(&a)?;
            let mut names = Vec::new();
            if let Ok(rd) = fs::read_dir(p) {
                for e in rd.flatten() {
                    if e.path().is_file() {
                        names.push(e.file_name().to_string_lossy().to_string());
                    }
                }
            }
            Ok(json!(names))
        }
        "readBase64" => {
            let p = image_file(&a)?;
            Ok(if p.is_file() { json!(STANDARD.encode(fs::read(p).map_err(err)?)) } else { Value::Null })
        }
        "writeBase64" => {
            let data = STANDARD.decode(arg(&a, "data").unwrap_or("")).map_err(err)?;
            write_atomic(&image_file(&a)?, &data)?;
            Ok(json!(true))
        }
        // folder for saved files (PNG, exports): chosen only in the system dialog, new files with safe names only
        "pickDownloadDir" => {
            let title = arg(&a, "title").unwrap_or("Where to save images and files").to_string();
            match pick_folder(&app, &title).await {
                Some(p) => {
                    set_download_dir(&app, Some(&p))?;
                    Ok(json!(p))
                }
                None => Ok(json!(download_dir(&app))),
            }
        }
        "clearDownloadDir" => {
            set_download_dir(&app, None)?;
            Ok(json!(true))
        }
        "saveDownload" => {
            let Some(dir) = save_dir(&app) else { return Ok(Value::Null) };
            let dir = PathBuf::from(dir);
            fs::create_dir_all(&dir).map_err(err)?;
            let raw = Path::new(arg(&a, "name").unwrap_or("")).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let mut name: String = raw.chars().map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { '_' } else { c }).collect();
            name = name.trim().trim_start_matches('.').chars().take(120).collect();
            if name.is_empty() {
                name = "EasyTierLister".into();
            }
            let (stem, ext) = match name.rfind('.') {
                Some(i) if i > 0 => (name[..i].to_string(), name[i..].to_string()),
                _ => (name.clone(), String::new()),
            };
            let mut target = dir.join(&name);
            let mut i = 2;
            while target.exists() {
                target = dir.join(format!("{stem} ({i}){ext}"));
                i += 1;
            }
            fs::write(&target, STANDARD.decode(arg(&a, "data").unwrap_or("")).map_err(err)?).map_err(err)?;
            Ok(json!(target.to_string_lossy()))
        }
        "showDownload" => {
            // only inside the folder files are saved to
            if let Some(dir) = save_dir(&app) {
                let p = path_arg(&a).ok();
                match p {
                    Some(p) if p.is_file() && p.starts_with(&dir) => { let _ = app.opener().reveal_item_in_dir(p); }
                    _ => { let _ = app.opener().open_path(dir, None::<&str>); }
                }
            }
            Ok(json!(true))
        }
        "pickFolder" => {
            let title = arg(&a, "title").unwrap_or("Choose a folder for your tier lists").to_string();
            Ok(json!(pick_folder(&app, &title).await))
        }
        "openFolder" => {
            let p = path_arg(&a)?;
            // a macOS app or bundle is a folder too: opening it would start a program, so only plain folders
            let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            let bundle = ["app", "bundle", "framework", "plugin", "kext", "pkg", "mpkg", "workflow", "action", "prefpane", "saver", "service", "appex"].contains(&ext.as_str());
            if p.is_dir() && !bundle {
                let _ = app.opener().open_path(p.to_string_lossy(), None::<&str>);
            }
            Ok(json!(true))
        }
        // links from the page open in the usual browser; only web addresses
        "openUrl" => {
            let u = arg(&a, "url").unwrap_or("");
            if u.starts_with("https://") || u.starts_with("http://") {
                app.opener().open_url(u, None::<&str>).map_err(err)?;
            }
            Ok(json!(true))
        }
        "getNative" => Ok(json!({ "dataDir": data_dir(&app).to_string_lossy(), "downloadDir": download_dir(&app) })),
        "setZoom" => {
            if let Some(z) = a.get("value").and_then(|v| v.as_f64()) {
                let _ = window.set_zoom(z.clamp(0.5, 2.0));
            }
            Ok(json!(true))
        }
        "closeNow" => {
            close_now(&app);
            Ok(json!(true))
        }
        // the page answered "wait": it will call closeNow itself, the safety timer is not needed
        "closeWait" => {
            CLOSE_ASK.fetch_add(1, Ordering::SeqCst);
            Ok(json!(true))
        }
        "spotifyMeta" => meta::spotify(arg(&a, "url").unwrap_or("")).await,
        "steamMeta" => meta::steam(arg(&a, "id").unwrap_or("")).await,
        "pageMeta" => meta::page_limited(arg(&a, "url").unwrap_or("")).await,
        // updates: the same commands as in the Windows app
        "updateCheck" => Ok(update::check().await),
        "updateDownload" => Ok(update::download(arg(&a, "version").unwrap_or("")).await),
        "updateInstall" => Ok(update::install().await),
        // restart the app (after an update: into the new version); the page has saved everything before
        "restart" => Ok(json!(update::relaunch(&app))),
        "googleStatus" => Ok(google::status(&app)),
        "googleConfig" => google::save_config(&app, arg(&a, "json").unwrap_or("")),
        "googleSignIn" => google::sign_in(&app).await,
        "googleToken" => google::token(&app, a.get("force").and_then(|v| v.as_bool()).unwrap_or(false)).await,
        "googleSignOut" => google::sign_out(&app).await,
        "removeAppFiles" => {
            let p = path_arg(&a)?;
            if p.is_dir() {
                for n in ["tierlists-state.json", "tierlists-state.json.tmp"] {
                    let _ = fs::remove_file(p.join(n));
                }
                let _ = fs::remove_dir_all(p.join("images"));
                if fs::read_dir(&p).map(|mut r| r.next().is_none()).unwrap_or(false) {
                    let _ = fs::remove_dir(&p);
                }
            }
            Ok(json!(true))
        }
        // "Delete all data": the app's files, the page storage, then quit (the program itself stays: remove it like any app)
        "wipeAndExit" => {
            let _ = window.clear_all_browsing_data();
            let _ = fs::remove_dir_all(data_dir(&app));
            CLOSE_OK.store(true, Ordering::SeqCst);
            app.exit(0);
            Ok(json!(true))
        }
        _ => Err(format!("Unknown command: {cmd}")),
    }
}

// ask the page to save and finish sync; if it does not answer in 2.5 s (frozen, still loading) close anyway
fn ask_close(app: &AppHandle) {
    let ask = CLOSE_ASK.fetch_add(1, Ordering::SeqCst) + 1;
    let _ = app.emit("etl-close", ());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(2500)).await;
        if CLOSE_ASK.load(Ordering::SeqCst) == ask {
            close_now(&app);
        }
    });
}

pub fn run() {
    update::cleanup();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![native])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !CLOSE_OK.load(Ordering::SeqCst) {
                    api.prevent_close();
                    ask_close(window.app_handle());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while starting EasyTierLister")
        // Cmd+Q and the app menu quit the whole app without closing the window: the same check first
        .run(|app, event| {
            if let RunEvent::ExitRequested { code: None, api, .. } = event {
                if !CLOSE_OK.load(Ordering::SeqCst) {
                    api.prevent_exit();
                    ask_close(app);
                }
            }
        });
}
