mod audio;
mod client;
mod daemon;
mod desktop;
mod ipc;
mod model;
mod storage;
#[cfg(test)]
mod tests;
mod time;
#[tauri::command]
fn frame_sample(sample: String) {
    if cfg!(debug_assertions) && sample.len() < 1024 {
        println!("Frames {sample}");
    }
}

fn main() -> anyhow::Result<()> {
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--daemon")) {
        // SAFETY: set the daemon umask before starting any runtime threads.
        unsafe {
            libc::umask(0o077);
        }
        return tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()?
            .block_on(daemon::run());
    }
    let Some(_lock) = client::single_instance()? else {
        return Ok(());
    };
    gtk::glib::set_prgname(Some("omarchy-clock"));
    tauri::Builder::default()
        .manage(client::Subscription::default())
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let _ = webview.window().show();
            }
        })
        .invoke_handler(tauri::generate_handler![
            frame_sample,
            client::follow,
            client::engine
        ])
        .run(tauri::generate_context!())
        .expect("Unable to run Clock");
    Ok(())
}
