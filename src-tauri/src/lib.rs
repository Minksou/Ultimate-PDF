use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;
use tauri_plugin_dialog::DialogExt;

/// Fichiers enregistrés pendant cette session : seuls ceux-là peuvent être
/// ouverts ou montrés dans l'explorateur depuis l'interface.
#[derive(Default)]
struct SavedFiles(Mutex<HashSet<PathBuf>>);

/// Demande où enregistrer (boîte « Enregistrer sous » de Windows) puis écrit
/// le fichier. Le chemin est choisi ici, côté application, jamais par
/// l'interface : elle ne peut donc pas écrire où elle veut sur le disque.
/// Le contenu arrive brut (octets) ; le nom proposé et le libellé du type de
/// fichier arrivent dans les en-têtes `name` et `label` (encodés en URI).
#[tauri::command]
async fn save_file(
    app: tauri::AppHandle,
    request: Request<'_>,
    saved: State<'_, SavedFiles>,
) -> Result<Option<String>, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("contenu manquant".into());
    };
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .map(percent_decode)
            .unwrap_or_default()
    };
    // Seulement un nom de fichier, sans dossier ni caractère interdit
    let name: String = header("name")
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let name = if name.trim_matches('.').is_empty() { "document".to_string() } else { name };
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase()).unwrap_or_default();
    let label = header("label");

    let mut dialog = app.dialog().file().set_file_name(&name);
    if !ext.is_empty() && ext.chars().all(|c| c.is_ascii_alphanumeric()) {
        let label = if label.is_empty() { ext.to_uppercase() } else { label };
        dialog = dialog.add_filter(label, &[ext.as_str()]);
    }
    let Some(choice) = dialog.blocking_save_file() else {
        return Ok(None); // annulé
    };
    let path = choice.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, data)
        .map_err(|e| format!("impossible d'écrire {} : {e}", path.display()))?;
    let shown = path.to_string_lossy().into_owned();
    saved.0.lock().unwrap().insert(path);
    Ok(Some(shown))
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
