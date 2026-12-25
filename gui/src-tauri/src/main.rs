use std::process::{Command, Stdio};
use std::sync::Mutex;

use serde_json::Value;
use tauri::{Manager, RunEvent, State};

// shortcut: runs noodle from this checkout with the bun on PATH; bundle a noodle
// binary before the app is distributed.
const CLI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/app/cli.ts");

/// Process ID of the request being sent. The UI sends one at a time.
#[derive(Default)]
struct Running(Mutex<Option<u32>>);

fn noodle(args: &[&str], running: Option<&Running>) -> Result<Value, String> {
    let child = Command::new("bun")
        .arg(CLI)
        .args(args)
        .arg("--json")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start noodle: {e}"))?;
    if let Some(running) = running {
        *running.0.lock().unwrap() = Some(child.id());
    }
    let output = child.wait_with_output();
    if let Some(running) = running {
        *running.0.lock().unwrap() = None;
    }
    let output = output.map_err(|e| format!("Could not read from noodle: {e}"))?;
    // Cancelled before noodle was ready to report it.
    if output.stdout.is_empty() && output.status.code().is_none() {
        return Err("Request cancelled".into());
    }
    // Failed requests exit nonzero but still print their result.
    serde_json::from_slice(&output.stdout).map_err(|_| {
        match String::from_utf8_lossy(&output.stderr).trim() {
            "" => "noodle returned no result".into(),
            stderr => stderr.into(),
        }
    })
}

/// A value that starts with "-" would be read as an option.
fn positional(value: &str) -> Result<&str, String> {
    if value.starts_with('-') {
        return Err(format!("Invalid argument: {value}"));
    }
    Ok(value)
}

// shortcut: reads one line instead of parsing YAML; replace it when noodle serves
// its settings.
#[tauri::command]
fn theme_name() -> Option<String> {
    let path = std::env::home_dir()?.join(".config/noodle/config.yml");
    let config = std::fs::read_to_string(path).ok()?;
    let name = config
        .lines()
        .find_map(|line| line.strip_prefix("theme:"))?;
    Some(name.trim().trim_matches(['"', '\'']).into())
}

#[tauri::command(async)]
fn list_collections() -> Result<Value, String> {
    noodle(&["workspace", "list"], None)
}

#[tauri::command(async)]
fn inspect_collection(dir: &str) -> Result<Value, String> {
    noodle(&["collection", "inspect", positional(dir)?], None)
}

#[tauri::command(async)]
fn run_request(running: State<Running>, dir: &str, id: &str, env: &str) -> Result<Value, String> {
    let collection = format!("--collection={dir}");
    let environment = format!("--env={env}");
    let mut args = vec!["request", "run", positional(id)?, &collection];
    if !env.is_empty() {
        args.push(&environment);
    }
    noodle(&args, Some(&running))
}

// shortcut: uses the Unix kill command; Windows needs its own way to cancel.
#[tauri::command]
fn cancel_request(running: State<Running>) {
    if let Some(pid) = *running.0.lock().unwrap() {
        let _ = Command::new("kill")
            .args(["-INT", &pid.to_string()])
            .status();
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Running::default())
        .invoke_handler(tauri::generate_handler![
            theme_name,
            list_collections,
            inspect_collection,
            run_request,
            cancel_request
        ])
        .build(tauri::generate_context!())
        .expect("could not start the Noodle window")
        .run(|app, event| {
            // Otherwise an endless stream would keep running without a window.
            if let RunEvent::Exit = event {
                cancel_request(app.state());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_collection_through_the_cli() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../dev/collection");
        let result = inspect_collection(dir).unwrap();
        assert!(!result["data"]["tree"].as_array().unwrap().is_empty());
    }

    #[test]
    fn rejects_values_that_look_like_options() {
        assert!(inspect_collection("--help").is_err());
    }
}
