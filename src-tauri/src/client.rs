use crate::{
    ipc::{self, Reply, Snapshot},
    model::Command,
    storage,
    time::Now,
};
use anyhow::{ensure, Context, Result};
use std::{
    env, fs::File, os::unix::process::CommandExt, path::PathBuf, process::Stdio, sync::Mutex,
    time::Duration,
};
use tauri::{ipc::Channel, WebviewWindow};
use tokio::time::{sleep, timeout};

pub fn single_instance() -> Result<Option<File>> {
    let path = storage::runtime()?.join("omarchy-clock-ui.lock");
    match storage::lock(&path) {
        Ok(guard) => Ok(Some(guard)),
        Err(e)
            if matches!(
                e.downcast_ref::<std::fs::TryLockError>(),
                Some(std::fs::TryLockError::WouldBlock)
            ) =>
        {
            if env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some() {
                let _ = std::process::Command::new("/usr/bin/hyprctl")
                    .args([
                        "dispatch",
                        r#"hl.dsp.focus({window = "class:^omarchy-clock$"})"#,
                    ])
                    .stdout(Stdio::null())
                    .status();
            }
            Ok(None)
        }
        Err(e) => Err(e),
    }
}

async fn start_daemon() -> Result<()> {
    let exe = env::current_exe()?;
    let installed = env::var_os("HOME")
        .map(PathBuf::from)
        .is_some_and(|home| exe == home.join(".local/bin/clock"));
    if installed {
        let mut start = tokio::process::Command::new("/usr/bin/systemctl");
        start
            .args(["--user", "start", "omarchy-clock.service"])
            .kill_on_drop(true);
        if timeout(Duration::from_secs(4), start.status())
            .await
            .is_ok_and(|s| s.is_ok_and(|s| s.success()))
        {
            return Ok(());
        }
    }
    // Source builds and sessions without a user manager use the same binary.
    let mut child = std::process::Command::new(exe)
        .arg("--daemon")
        .env_remove("OMARCHY_CLOCK_ALERT_WINDOW")
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .context("Could not start the clock engine")?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

async fn subscribe() -> Result<ipc::Reader> {
    let cmd = Command::Subscribe {};
    match ipc::connect(&cmd).await {
        Ok(stream) => return Ok(stream),
        Err(e) => {
            let retry = e.downcast_ref::<std::io::Error>().is_some_and(|e| {
                matches!(
                    e.kind(),
                    std::io::ErrorKind::NotFound | std::io::ErrorKind::ConnectionRefused
                )
            });
            if !retry {
                return Err(e);
            }
        }
    }
    start_daemon().await?;
    for _ in 0..40 {
        sleep(Duration::from_millis(50)).await;
        if let Ok(stream) = ipc::connect(&cmd).await {
            return Ok(stream);
        }
    }
    anyhow::bail!("Cannot reach the clock engine. Check omarchy-clock.service.")
}

async fn stream(window: &WebviewWindow, channel: &Channel<Reply>) -> Result<()> {
    let mut reader = subscribe().await?;
    let alert_only = env::var_os("OMARCHY_CLOCK_ALERT_WINDOW").is_some();
    let mut ringing = false;
    loop {
        let mut snap = ipc::receive(&mut reader).await?;
        if alert_only && snap.state.alerts.is_empty() {
            window.close()?;
            return Ok(());
        }
        if !ringing && !snap.state.alerts.is_empty() {
            let _ = window.set_focus();
        }
        ringing = !snap.state.alerts.is_empty();
        snap.now = Now::read();
        channel.send(Reply::View {
            view: Box::new(snap),
        })?;
    }
}

#[derive(Default)]
pub struct Subscription(Mutex<Option<tauri::async_runtime::JoinHandle<()>>>);

#[tauri::command]
pub fn follow(
    window: WebviewWindow,
    subscription: tauri::State<'_, Subscription>,
    on_event: Channel<Reply>,
) {
    let mut slot = subscription.0.lock().expect("Clock subscription lock");
    if let Some(task) = slot.take() {
        task.abort();
    }
    *slot = Some(tauri::async_runtime::spawn(async move {
        loop {
            match stream(&window, &on_event).await {
                Ok(()) => break,
                Err(e) => {
                    eprintln!("Clock subscription: {e:#}");
                    if on_event.send(Reply::error(e.to_string())).is_err() {
                        break;
                    }
                    sleep(Duration::from_secs(2)).await;
                }
            }
        }
    }));
}

#[tauri::command]
pub async fn engine(request: Command) -> Result<Snapshot, String> {
    async fn send(request: Command) -> Result<Snapshot> {
        ensure!(
            !matches!(request, Command::Subscribe {}),
            "Subscriptions must use a channel"
        );
        let mut snap = ipc::call(&request).await?;
        snap.now = Now::read();
        Ok(snap)
    }
    send(request).await.map_err(|e| e.to_string())
}
