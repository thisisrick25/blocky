use std::fs;
use std::io::{self, Write};
use std::path::Path;

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::Manager;

const MAX_SNAPSHOT_BYTES: usize = 25 * 1024 * 1024;
const SNAPSHOT_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotError {
    pub code: String,
    pub message: String,
}

impl SnapshotError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

impl From<io::Error> for SnapshotError {
    fn from(error: io::Error) -> Self {
        Self::new("snapshot.io", error.to_string())
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct SnapshotPayload {
    schema_version: u32,
    document_id: String,
    saved_at: String,
    revision: i64,
    #[allow(dead_code)]
    markdown: String,
    yjs_update: String,
}

fn validate_document_id(document_id: &str) -> Result<(), SnapshotError> {
    let parsed = uuid::Uuid::parse_str(document_id)
        .map_err(|_| SnapshotError::new("snapshot.invalid-id", "document id must be a UUID"))?;
    if parsed.hyphenated().to_string() != document_id {
        return Err(SnapshotError::new(
            "snapshot.invalid-id",
            "document id must be a canonical lowercase hyphenated UUID",
        ));
    }
    Ok(())
}

fn validate_snapshot(raw: &str, expected_document_id: &str) -> Result<(), SnapshotError> {
    let payload: SnapshotPayload = serde_json::from_str(raw)
        .map_err(|error| SnapshotError::new("snapshot.invalid-json", error.to_string()))?;
    if payload.schema_version != SNAPSHOT_SCHEMA_VERSION {
        return Err(SnapshotError::new(
            "snapshot.invalid-version",
            "unsupported snapshot schema version",
        ));
    }
    if payload.document_id != expected_document_id {
        return Err(SnapshotError::new(
            "snapshot.id-mismatch",
            "snapshot document id does not match the requested document",
        ));
    }
    chrono::DateTime::parse_from_rfc3339(&payload.saved_at)
        .map_err(|_| SnapshotError::new("snapshot.invalid-saved-at", "savedAt must be RFC 3339"))?;
    if payload.revision < 0 {
        return Err(SnapshotError::new(
            "snapshot.invalid-revision",
            "revision must be a non-negative integer",
        ));
    }
    let update = BASE64_STANDARD
        .decode(payload.yjs_update.as_bytes())
        .map_err(|_| SnapshotError::new("snapshot.invalid-update", "yjsUpdate must be base64"))?;
    if update.is_empty() {
        return Err(SnapshotError::new(
            "snapshot.invalid-update",
            "yjsUpdate must not be empty",
        ));
    }
    Ok(())
}

fn snapshot_path(root: &Path, document_id: &str) -> std::path::PathBuf {
    root.join("documents").join(document_id).join("snapshot.json")
}

fn atomic_write_with<F>(path: &Path, writer: F) -> Result<(), SnapshotError>
where
    F: FnOnce(&mut dyn Write) -> io::Result<()>,
{
    let file = atomicwrites::AtomicFile::new(path, atomicwrites::OverwriteBehavior::AllowOverwrite);
    file.write(|temporary| {
        writer(temporary)?;
        temporary.sync_all()
    })
    .map_err(|error| match error {
        atomicwrites::Error::Internal(io_error) | atomicwrites::Error::User(io_error) => {
            SnapshotError::new("snapshot.io", io_error.to_string())
        }
    })
}

pub fn save_snapshot_to_dir(root: &Path, document_id: &str, raw: &str) -> Result<(), SnapshotError> {
    validate_document_id(document_id)?;
    if raw.len() > MAX_SNAPSHOT_BYTES {
        return Err(SnapshotError::new(
            "snapshot.too-large",
            "snapshot exceeds the 25 MiB limit",
        ));
    }
    validate_snapshot(raw, document_id)?;
    let path = snapshot_path(root, document_id);
    let directory = path
        .parent()
        .ok_or_else(|| SnapshotError::new("snapshot.io", "snapshot path has no parent"))?;
    fs::create_dir_all(directory)?;
    atomic_write_with(&path, |writer| writer.write_all(raw.as_bytes()))
}

pub fn load_snapshot_from_dir(root: &Path, document_id: &str) -> Result<Option<String>, SnapshotError> {
    validate_document_id(document_id)?;
    let path = snapshot_path(root, document_id);
    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.len() > MAX_SNAPSHOT_BYTES {
                return Err(SnapshotError::new(
                    "snapshot.too-large",
                    "snapshot exceeds the 25 MiB limit",
                ));
            }
            let raw = String::from_utf8(bytes)
                .map_err(|_| SnapshotError::new("snapshot.invalid-json", "snapshot is not valid UTF-8"))?;
            validate_snapshot(&raw, document_id)?;
            Ok(Some(raw))
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

#[tauri::command]
pub async fn save_document_snapshot(
    app: tauri::AppHandle,
    document_id: String,
    snapshot_json: String,
) -> Result<(), SnapshotError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| SnapshotError::new("snapshot.io", error.to_string()))?;
    tauri::async_runtime::spawn_blocking(move || save_snapshot_to_dir(&root, &document_id, &snapshot_json))
        .await
        .map_err(|error| SnapshotError::new("snapshot.io", error.to_string()))?
}

#[tauri::command]
pub async fn load_document_snapshot(
    app: tauri::AppHandle,
    document_id: String,
) -> Result<Option<String>, SnapshotError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| SnapshotError::new("snapshot.io", error.to_string()))?;
    tauri::async_runtime::spawn_blocking(move || load_snapshot_from_dir(&root, &document_id))
        .await
        .map_err(|error| SnapshotError::new("snapshot.io", error.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOCUMENT_ID: &str = "01890a5d-ac96-774b-bcce-b302099a8057";
    const OTHER_DOCUMENT_ID: &str = "01890a5d-ac96-774b-bcce-b302099a8058";

    fn valid_snapshot(document_id: &str) -> String {
        serde_json::json!({
            "schemaVersion": 1,
            "documentId": document_id,
            "savedAt": "2026-12-07T00:00:00.000Z",
            "revision": 0,
            "markdown": "hello",
            "yjsUpdate": "AAE="
        })
        .to_string()
    }

    fn valid_snapshot_with(document_id: &str, key: &str, value: serde_json::Value) -> String {
        let mut payload: serde_json::Value = serde_json::from_str(&valid_snapshot(document_id)).unwrap();
        payload[key] = value;
        payload.to_string()
    }

    #[test]
    fn rejects_invalid_document_ids() {
        let directory = tempfile::tempdir().unwrap();
        for invalid in [
            "../escape",
            "",
            "not-a-uuid",
            "01890a5dac96774bbcceb302099a8057",
            "01890A5D-AC96-774B-BCCE-B302099A8057",
        ] {
            let error = save_snapshot_to_dir(directory.path(), invalid, &valid_snapshot(DOCUMENT_ID))
                .expect_err("invalid document id must be rejected");
            assert_eq!(error.code, "snapshot.invalid-id", "input: {invalid}");
        }
    }

    #[test]
    fn round_trips_a_saved_snapshot() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot(DOCUMENT_ID);
        save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap();
        let loaded = load_snapshot_from_dir(directory.path(), DOCUMENT_ID).unwrap();
        assert_eq!(loaded, Some(raw));
    }

    #[test]
    fn returns_none_when_no_snapshot_exists() {
        let directory = tempfile::tempdir().unwrap();
        assert_eq!(load_snapshot_from_dir(directory.path(), DOCUMENT_ID).unwrap(), None);
    }

    #[test]
    fn rejects_oversized_snapshots() {
        let directory = tempfile::tempdir().unwrap();
        let raw = "x".repeat(MAX_SNAPSHOT_BYTES + 1);
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
        assert_eq!(error.code, "snapshot.too-large");
    }

    #[test]
    fn rejects_unsupported_schema_versions() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot_with(DOCUMENT_ID, "schemaVersion", serde_json::json!(2));
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
        assert_eq!(error.code, "snapshot.invalid-version");
    }

    #[test]
    fn rejects_identity_mismatches() {
        let directory = tempfile::tempdir().unwrap();
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &valid_snapshot(OTHER_DOCUMENT_ID))
            .unwrap_err();
        assert_eq!(error.code, "snapshot.id-mismatch");
    }

    #[test]
    fn rejects_unknown_fields() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot_with(DOCUMENT_ID, "unexpected", serde_json::json!(true));
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
        assert_eq!(error.code, "snapshot.invalid-json");
    }

    #[test]
    fn rejects_invalid_saved_at() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot_with(DOCUMENT_ID, "savedAt", serde_json::json!("yesterday"));
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
        assert_eq!(error.code, "snapshot.invalid-saved-at");
    }

    #[test]
    fn rejects_negative_revisions() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot_with(DOCUMENT_ID, "revision", serde_json::json!(-1));
        let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
        assert_eq!(error.code, "snapshot.invalid-revision");
    }

    #[test]
    fn rejects_invalid_or_empty_base64_updates() {
        let directory = tempfile::tempdir().unwrap();
        for update in ["not base64!!!", ""] {
            let raw = valid_snapshot_with(DOCUMENT_ID, "yjsUpdate", serde_json::json!(update));
            let error = save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap_err();
            assert_eq!(error.code, "snapshot.invalid-update", "input: {update}");
        }
    }

    #[test]
    fn atomic_write_failure_preserves_the_previous_snapshot() {
        let directory = tempfile::tempdir().unwrap();
        let raw = valid_snapshot(DOCUMENT_ID);
        save_snapshot_to_dir(directory.path(), DOCUMENT_ID, &raw).unwrap();
        let path = snapshot_path(directory.path(), DOCUMENT_ID);
        let error = atomic_write_with(&path, |writer| {
            writer.write_all(b"partial garbage")?;
            Err(io::Error::new(io::ErrorKind::Other, "simulated write failure"))
        })
        .unwrap_err();
        assert_eq!(error.code, "snapshot.io");
        let loaded = load_snapshot_from_dir(directory.path(), DOCUMENT_ID).unwrap();
        assert_eq!(loaded, Some(raw));
    }

    #[test]
    fn load_rejects_corrupt_snapshots() {
        let directory = tempfile::tempdir().unwrap();
        let path = snapshot_path(directory.path(), DOCUMENT_ID);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "{ not json").unwrap();
        let error = load_snapshot_from_dir(directory.path(), DOCUMENT_ID).unwrap_err();
        assert_eq!(error.code, "snapshot.invalid-json");
    }
}
