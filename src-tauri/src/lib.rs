// The desktop shell. All app logic lives in the React frontend and Supabase; add Rust
// commands here only for things a browser cannot do (filesystem, OS integration, etc.).
// Every command you add is callable from the WebView, so validate its inputs.
// See https://v2.tauri.app/develop/calling-rust/
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
