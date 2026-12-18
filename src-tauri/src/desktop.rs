use crate::{
    ipc::{Bus, Event},
    model::{Alert, AlertAction, Kind},
};
use anyhow::{bail, Context, Result};
use futures_util::StreamExt;
use std::{collections::HashMap, env, process::Stdio, time::Duration};
use tokio::{
    sync::oneshot,
    time::{sleep, timeout},
};
use zbus::{zvariant::Value, Connection, Proxy};

const IFACE: &str = "org.freedesktop.Notifications";

async fn login_signals(bus: &Bus) -> Result<()> {
    let conn = Connection::system().await?;
    let proxy = Proxy::new(
        &conn,
        "org.freedesktop.login1",
        "/org/freedesktop/login1",
        "org.freedesktop.login1.Manager",
    )
    .await?;
    let mut messages = proxy.receive_signal("PrepareForSleep").await?;
    while let Some(msg) = messages.next().await {
        let (sleeping,) = msg.body().deserialize::<(bool,)>()?;
        bus.send(if sleeping {
            Event::Prepare
        } else {
            Event::Resume
        })
        .await?;
    }
    bail!("logind disconnected")
}

async fn zone_signals(bus: &Bus) -> Result<()> {
    let conn = Connection::system().await?;
    let proxy = Proxy::new(
        &conn,
        "org.freedesktop.timedate1",
        "/org/freedesktop/timedate1",
        "org.freedesktop.DBus.Properties",
    )
    .await?;
    let mut messages = proxy.receive_signal("PropertiesChanged").await?;
    while messages.next().await.is_some() {
        bus.send(Event::Rezone).await?
    }
    bail!("timedate1 disconnected")
}

pub fn listen(bus: Bus) {
    for login in [true, false] {
        let tx = bus.clone();
        tokio::spawn(async move {
            loop {
                let result = if login {
                    login_signals(&tx).await
                } else {
                    zone_signals(&tx).await
                };
                if tx.is_closed() {
                    break;
                }
                if let Err(e) = result {
                    eprintln!("Clock desktop signal: {e:#}")
                }
                sleep(Duration::from_secs(20)).await;
            }
        });
    }
}

pub fn show_window() {
    if env::var_os("WAYLAND_DISPLAY").is_none() && env::var_os("DISPLAY").is_none() {
        return;
    }
    tokio::spawn(async move {
        let result = async {
            let exe = env::current_exe().context("Cannot find Clock window")?;
            let mut child = tokio::process::Command::new(exe)
                .env("OMARCHY_CLOCK_ALERT_WINDOW", "1")
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .spawn()?;
            let status = child.wait().await?;
            anyhow::ensure!(status.success(), "Window exited with {status}");
            Ok::<(), anyhow::Error>(())
        }
        .await;
        if let Err(e) = result {
            eprintln!("Clock alert window: {e:#}")
        }
    });
}

fn actions(alert: &Alert) -> Vec<&'static str> {
    let mut actions = vec![];
    if alert.kind == Kind::Alarm && alert.snooze != 0 {
        actions.extend(["snooze", "Snooze"]);
    }
    if alert.kind == Kind::Timer {
        actions.extend(["repeat", "Repeat"]);
    }
    actions.extend(["stop", "Stop"]);
    actions
}

async fn notification(alert: &Alert, bus: &Bus, close: &mut oneshot::Receiver<()>) -> Result<()> {
    let conn = Connection::session().await?;
    let proxy = Proxy::new(&conn, IFACE, "/org/freedesktop/Notifications", IFACE).await?;
    let mut signals = proxy.receive_signal("ActionInvoked").await?;
    let title = if alert.kind == Kind::Alarm {
        "Alarm"
    } else {
        "Timer finished"
    };
    let body = if alert.label.is_empty() {
        if alert.kind == Kind::Alarm {
            "Time to wake up".into()
        } else {
            "Time’s up".into()
        }
    } else {
        alert
            .label
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let mut hints = HashMap::<&str, Value>::new();
    hints.insert("urgency", Value::U8(2));
    hints.insert("category", Value::from("alarm"));
    hints.insert("desktop-entry", Value::from("omarchy-clock"));
    hints.insert("suppress-sound", Value::Bool(true));
    let params = (
        "Clock",
        0u32,
        "omarchy-clock",
        title,
        &body,
        actions(alert),
        hints,
        0i32,
    );
    let notification_id: u32 =
        timeout(Duration::from_secs(5), proxy.call("Notify", &params)).await??;
    loop {
        tokio::select! {
            _=&mut *close=>break,
            incoming=signals.next()=>{
                let Some(msg)=incoming else {bail!("Notification service disconnected")};
                let Ok((id,key))=msg.body().deserialize::<(u32,String)>() else {continue};
                if id!=notification_id {continue}
                let action=match key.as_str() {
                    "stop"=>AlertAction::Stop,
                    "snooze" if alert.kind==Kind::Alarm && alert.snooze>0=>AlertAction::Snooze,
                    "repeat" if alert.kind==Kind::Timer=>AlertAction::Repeat,
                    _=>continue,
                };
                bus.send(Event::Respond(alert.id,action)).await?;
                break
            }
        }
    }
    let _ = timeout(
        Duration::from_secs(2),
        proxy.call::<_, _, ()>("CloseNotification", &(notification_id,)),
    )
    .await;
    Ok(())
}

#[derive(Default)]
pub struct Notifications {
    close: HashMap<u64, oneshot::Sender<()>>,
    workers: tokio::task::JoinSet<()>,
}
impl Notifications {
    pub async fn shutdown(&mut self) {
        self.close.clear();
        let _ = timeout(Duration::from_secs(2), async {
            while self.workers.join_next().await.is_some() {}
        })
        .await;
    }
    pub fn sync(&mut self, active: &[Alert], bus: &Bus) {
        while self.workers.try_join_next().is_some() {}
        self.close
            .retain(|id, _| active.iter().any(|a| a.id == *id));
        for alert in active {
            if self.close.contains_key(&alert.id) {
                continue;
            }
            let (tx, mut rx) = oneshot::channel();
            self.close.insert(alert.id, tx);
            let item = alert.clone();
            let bus = bus.clone();
            self.workers.spawn(async move {
                let mut warned = false;
                loop {
                    match notification(&item, &bus, &mut rx).await {
                        Ok(()) => break,
                        Err(e) => {
                            eprintln!("Clock notification: {e:#}");
                            if !warned {
                                let _ = bus
                                    .send(Event::Warning(
                                        "Desktop notifications unavailable.".into(),
                                    ))
                                    .await;
                                warned = true;
                            }
                        }
                    }
                    tokio::select! {_=&mut rx=>break,_=sleep(Duration::from_secs(10))=>()}
                }
            });
        }
    }
}
