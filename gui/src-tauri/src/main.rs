// Without it, Windows opens a console behind the window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::thread::JoinHandle;

use tauri::ipc::Channel;
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, DragDropEvent, Manager, RunEvent, State, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_updater::{Update, UpdaterExt};

/// What `bun run gui` starts, with the bun on PATH. An installed app has its own noodle.
const CLI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/app/cli.ts");

/// The running `noodle serve`. It stops when its stdin closes.
struct Noodle {
    stdin: ChildStdin,
    messages: Channel<String>,
}

#[derive(Default)]
struct Session {
    noodle: Option<Noodle>,
    /// Ends after noodle did.
    relay: Option<JoinHandle<()>>,
    unsaved: bool,
    /// The one that `check_update` found.
    update: Option<Update>,
    /// Its file, once it is here.
    update_file: Option<Vec<u8>>,
}

type Shared = Mutex<Session>;

/// The part of a variable that is not about the folder of an AppImage: this one, or
/// one that started it, such as the version before an update.
#[cfg(any(target_os = "linux", test))]
fn outside_of(folder: &str, value: &str) -> String {
    let folders = [folder, "/.mount_", "/appimage_extracted_"];
    let parts = value.split(':');
    let kept: Vec<_> = parts
        .filter(|part| !part.is_empty() && !folders.iter().any(|it| part.contains(it)))
        .collect();
    kept.join(":")
}

/// An AppImage points programs at its own libraries, which break those that noodle
/// starts, such as git or an editor.
#[cfg(target_os = "linux")]
fn leave_app_image(command: &mut Command) {
    let Ok(folder) = std::env::var("APPDIR") else {
        return;
    };
    for (name, value) in std::env::vars_os() {
        let Some(value) = value.to_str().filter(|value| value.contains(&folder)) else {
            continue;
        };
        match outside_of(&folder, value).as_str() {
            "" => command.env_remove(name),
            kept => command.env(name, kept),
        };
    }
}

fn noodle_command() -> Result<Command, String> {
    if tauri::is_dev() {
        let mut command = Command::new("bun");
        command.arg(CLI);
        return Ok(command);
    }
    let app = std::env::current_exe().map_err(|e| format!("Could not find noodle: {e}"))?;
    // Not "noodle": where case does not matter, that is the app itself.
    let name = format!("noodle-cli{}", std::env::consts::EXE_SUFFIX);
    #[allow(unused_mut)]
    let mut command = Command::new(app.with_file_name(name));
    #[cfg(target_os = "linux")]
    leave_app_image(&mut command);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    Ok(command)
}

fn start_noodle() -> Result<Child, String> {
    noodle_command()?
        .arg("serve")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start noodle: {e}"))
}

/// Starts noodle and relays every line it writes. Replaces a previous process.
#[tauri::command]
fn connect(session: State<Shared>, messages: Channel<String>) -> Result<(), String> {
    let mut child = start_noodle()?;
    let stdout = child.stdout.take().unwrap();
    session.lock().unwrap().noodle = Some(Noodle {
        stdin: child.stdin.take().unwrap(),
        messages: messages.clone(),
    });
    let relay = std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if messages.send(line).is_err() {
                break;
            }
        }
        let _ = messages.send(r#"{"event":"exit"}"#.into());
        let _ = child.wait();
    });
    session.lock().unwrap().relay = Some(relay);
    Ok(())
}

#[tauri::command(async)]
fn send(session: State<Shared>, message: &str) -> Result<(), String> {
    let mut session = session.lock().unwrap();
    let noodle = session.noodle.as_mut().ok_or("noodle is not running")?;
    writeln!(noodle.stdin, "{message}").map_err(|e| format!("Could not reach noodle: {e}"))
}

#[tauri::command]
fn set_unsaved(session: State<Shared>, unsaved: bool) {
    session.lock().unwrap().unsaved = unsaved;
}

/// Asks for a file or a folder with the dialog of the system. None when the user cancels it.
#[tauri::command(async)]
fn pick_file(
    window: WebviewWindow,
    folder: Option<PathBuf>,
    extension: Option<&str>,
    directory: bool,
) -> Option<PathBuf> {
    let mut dialog = window.dialog().file().set_parent(&window);
    if let Some(folder) = folder {
        dialog = dialog.set_directory(folder);
    }
    if let Some(extension) = extension {
        dialog = dialog.add_filter(extension, &[extension]);
    }
    let path = if directory {
        dialog.blocking_pick_folder()
    } else {
        dialog.blocking_pick_file()
    };
    path?.into_path().ok()
}

/// Asks where to save a file, and before it replaces one. None when the user cancels it.
#[tauri::command(async)]
fn save_file(window: WebviewWindow, name: &str) -> Option<PathBuf> {
    let dialog = window.dialog().file().set_parent(&window);
    let path = dialog.set_file_name(name).blocking_save_file()?;
    path.into_path().ok()
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// Looks for a newer version. Returns its number, or None when this is the last one.
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    // Only a release has the key that updates are signed with.
    if !has_updates(&app) {
        return Err("This build of Noodle does not update itself".into());
    }
    let updater = app.updater().map_err(|e| e.to_string())?;
    let found = updater.check().await.map_err(|e| e.to_string())?;
    let version = found.as_ref().map(|update| update.version.clone());
    let state = app.state::<Shared>();
    let mut session = state.lock().unwrap();
    session.update = found;
    session.update_file = None;
    Ok(version)
}

/// Downloads the update that was found and checks its signature. Tells its percentage.
#[tauri::command]
async fn download_update(app: AppHandle, progress: Channel<u64>) -> Result<(), String> {
    let found = app.state::<Shared>().lock().unwrap().update.clone();
    let update = found.ok_or("There is no update")?;
    let (mut received, mut shown) = (0, 0);
    let tell = |bytes: usize, total: Option<u64>| {
        received += bytes as u64;
        let percent = total.map_or(0, |total| received * 100 / total.max(1));
        if percent > shown {
            shown = percent;
            let _ = progress.send(percent);
        }
    };
    let file = update.download(tell, || {}).await;
    let file = file.map_err(|e| e.to_string())?;
    app.state::<Shared>().lock().unwrap().update_file = Some(file);
    Ok(())
}

/// Asks for the password and installs the package. The updater would do it without
/// `--nosignature`, and Fedora then refuses it, because only the updater has our key.
/// It checked that signature after the download.
#[cfg(target_os = "linux")]
fn install_rpm(file: &[u8]) -> Result<(), String> {
    use std::os::unix::fs::OpenOptionsExt;
    let path = std::env::temp_dir().join(format!("noodle-update-{}.rpm", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let mut options = std::fs::OpenOptions::new();
    // Never a file or link that someone else put there.
    let package = options.write(true).create_new(true).mode(0o600).open(&path);
    let written = package.and_then(|mut package| package.write_all(file));
    let status = written.and_then(|()| {
        let mut command = Command::new("pkexec");
        command.args(["rpm", "-U", "--nosignature"]).arg(&path);
        command.status()
    });
    let _ = std::fs::remove_file(&path);
    match status.map_err(|e| e.to_string())?.code() {
        Some(0) => Ok(()),
        Some(126 | 127) => Err("it needs the password of an administrator".into()),
        _ => Err("rpm could not install the package".into()),
    }
}

/// Installs the downloaded update and starts it. The interface asks about unsaved changes first.
#[tauri::command(async)]
fn install_update(app: AppHandle) -> Result<(), String> {
    let state = app.state::<Shared>();
    let (update, file) = {
        let session = state.lock().unwrap();
        // It stays for another try, such as after a wrong password.
        let file = session.update_file.clone();
        let file = file.ok_or("Download the update first")?;
        (session.update.clone().ok_or("There is no update")?, file)
    };
    if cfg!(windows) {
        // Its file cannot be replaced while it runs, and it must finish saving.
        let relay = {
            let mut session = state.lock().unwrap();
            session.noodle = None;
            session.relay.take()
        };
        if let Some(relay) = relay {
            let _ = relay.join();
        }
    }
    #[cfg(target_os = "linux")]
    if tauri::utils::platform::bundle_type() == Some(tauri::utils::config::BundleType::Rpm) {
        install_rpm(&file)?;
        app.restart()
    }
    // On Windows, this ends the app, and its installer starts the new one.
    update.install(file).map_err(|e| e.to_string())?;
    app.restart()
}

fn has_updates(app: &AppHandle) -> bool {
    app.config().plugins.0.contains_key("updater")
}

/// Returns whether the interface must first ask about unsaved changes.
fn must_ask(app: &AppHandle) -> bool {
    let session = app.state::<Shared>();
    let session = session.lock().unwrap();
    session.unsaved
        && session
            .noodle
            .as_ref()
            .is_some_and(|noodle| noodle.messages.send(r#"{"event":"quit"}"#.into()).is_ok())
}

/// Tells the interface about a file over the window. A page never learns its path.
fn tell_drag(app: &AppHandle, drag: &DragDropEvent) {
    let (over, path) = match drag {
        DragDropEvent::Enter { .. } => (true, None),
        DragDropEvent::Drop { paths, .. } => (false, paths.first()),
        DragDropEvent::Leave => (false, None),
        _ => return,
    };
    let message = serde_json::json!({ "event": "drag", "over": over, "path": path });
    if let Some(noodle) = &app.state::<Shared>().lock().unwrap().noodle {
        let _ = noodle.messages.send(message.to_string());
    }
}

/// Whether the window is maximized, or nothing where the system draws its title bar.
#[tauri::command]
fn is_maximized(window: WebviewWindow) -> Option<bool> {
    (!cfg!(target_os = "macos")).then(|| window.is_maximized().unwrap_or(false))
}

/// The buttons that the interface draws where the window has no title bar.
#[tauri::command]
fn press_window_button(window: WebviewWindow, button: &str) -> tauri::Result<()> {
    match button {
        "minimize" => window.minimize(),
        "maximize" if window.is_maximized()? => window.unmaximize(),
        "maximize" => window.maximize(),
        // Asks about unsaved changes, like the button of the system.
        _ => window.close(),
    }
}

/// Quit in the Dock and logging out ask only the delegate, and Tauri has no event for it.
#[cfg(target_os = "macos")]
fn ask_before_terminating(app: &AppHandle) {
    use objc2::ffi::class_addMethod;
    use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
    use objc2::{class, msg_send, sel};
    use std::sync::OnceLock;

    static APP: OnceLock<AppHandle> = OnceLock::new();
    extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: *const AnyObject) -> usize {
        // NSTerminateCancel is 0 and NSTerminateNow is 1.
        usize::from(!APP.get().is_some_and(must_ask))
    }
    let _ = APP.set(app.clone());
    // SAFETY: runs on the main thread after Tauri set its delegate, and the function has
    // the signature of applicationShouldTerminate:, which "Q@:@" describes.
    unsafe {
        let ns_app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let delegate: *mut AnyObject = msg_send![ns_app, delegate];
        let class: *mut AnyClass = msg_send![delegate, class];
        let answer: extern "C-unwind" fn(&AnyObject, Sel, *const AnyObject) -> usize =
            should_terminate;
        class_addMethod(
            class,
            sel!(applicationShouldTerminate:),
            std::mem::transmute::<_, Imp>(answer),
            c"Q@:@".as_ptr(),
        );
    }
}

fn main() {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    // The header of the interface is the title bar, as on macOS, where the system
    // still draws its buttons over it.
    #[cfg(not(target_os = "macos"))]
    {
        context.config_mut().app.windows[0].decorations = false;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Shared::default())
        .invoke_handler(tauri::generate_handler![
            connect,
            send,
            set_unsaved,
            pick_file,
            save_file,
            check_update,
            download_update,
            install_update,
            is_maximized,
            press_window_button,
            quit
        ])
        // The default Quit item ends the app without asking about unsaved changes.
        .menu(|app| {
            let quit = MenuItemBuilder::with_id("quit", "Quit Noodle")
                .accelerator("CmdOrCtrl+Q")
                .build(app)?;
            let noodle = SubmenuBuilder::new(app, "Noodle")
                .about(None)
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .item(&quit)
                .build()?;
            let edit = SubmenuBuilder::new(app, "Edit")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()?;
            let window = SubmenuBuilder::new(app, "Window")
                .minimize()
                .close_window()
                .build()?;
            MenuBuilder::new(app)
                .items(&[&noodle, &edit, &window])
                .build()
        })
        .setup(|_app| {
            // It does not start without its settings.
            if has_updates(_app.handle()) {
                let updater = tauri_plugin_updater::Builder::new().build();
                _app.handle().plugin(updater)?;
            }
            #[cfg(target_os = "macos")]
            ask_before_terminating(_app.handle());
            // Elsewhere it would be a bar inside the window; useShortcuts.ts has its keys.
            #[cfg(not(target_os = "macos"))]
            _app.remove_menu()?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id() == "quit" && !must_ask(app) {
                app.exit(0);
            }
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } if must_ask(window.app_handle()) => {
                api.prevent_close();
            }
            WindowEvent::DragDrop(drag) => tell_drag(window.app_handle(), drag),
            _ => {}
        })
        .build(context)
        .expect("could not start the Noodle window")
        .run(|app, event| {
            // Closing stdin lets noodle cancel requests and finish saving history.
            if let RunEvent::Exit = event {
                app.state::<Shared>().lock().unwrap().noodle = None;
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leaves_the_folder_of_an_app_image() {
        let folder = "/tmp/.mount_abc";
        let path = "/tmp/.mount_abc/usr/bin/:/usr/bin::/bin";
        assert_eq!(outside_of(folder, path), "/usr/bin:/bin");
        assert_eq!(outside_of(folder, "/tmp/.mount_abc/usr/lib/"), "");
        // The version before an update started this one.
        for old in ["/tmp/.mount_old", "/tmp/appimage_extracted_old"] {
            let path = format!("{folder}/usr/bin:{old}/usr/bin:/usr/bin");
            assert_eq!(outside_of(folder, &path), "/usr/bin");
        }
    }

    #[test]
    fn talks_to_noodle_and_stops_it() {
        let mut child = start_noodle().unwrap();
        let mut stdin = child.stdin.take().unwrap();
        writeln!(stdin, r#"{{"id":1,"method":"settings"}}"#).unwrap();
        let mut line = String::new();
        BufReader::new(child.stdout.take().unwrap())
            .read_line(&mut line)
            .unwrap();
        assert!(line.starts_with(r#"{"id":1,"result":{"version":"#), "{line}");
        drop(stdin);
        assert!(child.wait().unwrap().success());
    }
}
