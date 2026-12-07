// Embeds the Google OAuth client ("Desktop app" JSON) from the GOOGLE_CLIENT_JSON environment variable.
// Without it the app builds fine and Google sign-in shows "not set up".
fn main() {
    let out = std::env::var("OUT_DIR").unwrap();
    let json = std::env::var("GOOGLE_CLIENT_JSON").unwrap_or_else(|_| "{}".to_string());
    std::fs::write(std::path::Path::new(&out).join("google-client.json"), json).unwrap();
    println!("cargo:rerun-if-env-changed=GOOGLE_CLIENT_JSON");
    tauri_build::build()
}
