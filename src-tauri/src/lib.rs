use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

/// Fichiers enregistrés pendant cette session : seuls ceux-là peuvent être
/// ouverts ou montrés dans l'explorateur depuis l'interface.
#[derive(Default)]
struct SavedFiles(Mutex<HashSet<PathBuf>>);

/// Écrit un fichier choisi par l'utilisateur dans la boîte « Enregistrer sous ».
/// Le contenu arrive brut (octets) et le chemin dans l'en-tête `path`
/// (encodé en URI pour les accents).
#[tauri::command]
fn save_file(request: Request<'_>, saved: State<'_, SavedFiles>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("contenu manquant".into());
    };
    let raw = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .ok_or("chemin manquant")?;
    let path = percent_decode(raw);
    std::fs::write(&path, data).map_err(|e| format!("impossible d'écrire {path} : {e}"))?;
    saved.0.lock().unwrap().insert(PathBuf::from(path));
    Ok(())
}

fn check_saved(path: &str, saved: &State<'_, SavedFiles>) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if saved.0.lock().unwrap().contains(&p) {
        Ok(p)
    } else {
        Err("fichier inconnu".into())
    }
}

/// Ouvre un fichier enregistré avec le programme par défaut (lecteur PDF, Word…).
#[tauri::command]
fn open_saved(path: String, saved: State<'_, SavedFiles>) -> Result<(), String> {
    let p = check_saved(&path, &saved)?;
    tauri_plugin_opener::open_path(p, None::<&str>).map_err(|e| e.to_string())
}

/// Ouvre l'explorateur Windows sur le dossier du fichier, fichier sélectionné.
#[tauri::command]
fn reveal_saved(path: String, saved: State<'_, SavedFiles>) -> Result<(), String> {
    let p = check_saved(&path, &saved)?;
    tauri_plugin_opener::reveal_item_in_dir(p).map_err(|e| e.to_string())
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(SavedFiles::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![save_file, open_saved, reveal_saved])
        .run(tauri::generate_context!())
        .expect("erreur au lancement d'Ultimate PDF");
}
