mod git;
mod persistence;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            git::git_init,
            git::git_commit,
            git::git_push,
            persistence::save_document_snapshot,
            persistence::load_document_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
