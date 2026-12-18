use crate::{
    audio::Player,
    desktop::{self, Notifications},
    ipc::{self, Bus, Event, Reply, Snapshot},
    model::{Command, State},
    storage::{self, Storage},
    time::{Deadline, Now},
};
use anyhow::{Context, Result};
use jiff::tz::TimeZone;
use std::{
    env, fs,
    time::{Duration, Instant},
};
use tokio::{
    signal::unix::{signal, SignalKind},
    sync::{mpsc, watch},
};

fn zone() -> Result<TimeZone> {
    if env::var_os("TZ").is_none() {
        if let Ok(link) = fs::canonicalize("/etc/localtime") {
            if let Some(id) = link
                .to_str()
                .and_then(|p| p.strip_prefix("/usr/share/zoneinfo/"))
            {
                if let Ok(zone) = TimeZone::get(id) {
                    return Ok(zone);
                }
            }
        }
    }
    Ok(TimeZone::try_system()?)
}

struct Engine {
    store: Storage,
    zone: TimeZone,
    view: Snapshot,
    bus: Bus,
    changes: watch::Sender<Snapshot>,
    player: Player,
    notes: Notifications,
    last_preview: Option<Instant>,
    dirty: bool,
}

impl Engine {
    fn publish(&mut self, bring_forward: bool) {
        self.view.revision += 1;
        self.view.now = Now::read();
        self.changes.send_replace(self.view.clone());
        let alerts = &self.view.state.alerts;
        self.notes.sync(alerts, &self.bus);
        self.player.sync(alerts, &self.bus);
        if bring_forward && !alerts.is_empty() && self.changes.receiver_count() == 0 {
            desktop::show_window();
        }
    }

    fn save(&mut self, state: &State, now: Now) -> Result<()> {
        self.store
            .save(state, now, &self.zone)
            .context("Could not save Clock data")?;
        self.dirty = false;
        Ok(())
    }

    fn check_due(&mut self, now: Now, rezone: bool, refresh: bool) -> Result<()> {
        let changed_zone = if rezone {
            let new_zone = zone()?;
            let changed = self.zone != new_zone;
            self.zone = new_zone;
            changed
        } else {
            false
        };
        if !changed_zone && !self.view.state.due(now) && !self.dirty {
            if refresh {
                self.publish(false)
            }
            return Ok(());
        }
        let mut next = self.view.state.clone();
        if changed_zone {
            next.rezone(&self.zone, now)?;
        }
        next.fire_due(now, &self.zone)?;
        let ringing = next.alerts.len() > self.view.state.alerts.len();
        // A full disk must never suppress an otherwise due alert.
        if let Err(e) = self.save(&next, now) {
            self.dirty = true;
            self.view.warning =
                Some("Clock could not write its data. Check free disk space.".into());
            eprintln!("Clock: {e:#}");
        }
        self.view.state = next;
        self.publish(ringing);
        Ok(())
    }

    fn handle(&mut self, command: Command, now: Now) -> Result<Reply> {
        let mut created = None;
        match command {
            Command::Get {} => (),
            Command::Subscribe {} => anyhow::bail!("Use a subscription connection"),
            Command::Preview { sound } => {
                if self
                    .last_preview
                    .is_none_or(|last| last.elapsed() >= Duration::from_millis(100))
                {
                    self.player.preview(sound, &self.bus);
                    self.last_preview = Some(Instant::now());
                }
            }
            cmd => {
                let mut next = self.view.state.clone();
                created = next.apply(cmd, now, &self.zone)?;
                if next != self.view.state {
                    self.save(&next, now)?;
                    self.view.state = next;
                    self.view.warning = None;
                    self.publish(false);
                }
            }
        }
        let mut snap = self.view.clone();
        snap.created_id = created;
        Ok(Reply::view(snap))
    }

    fn process(&mut self, event: Event) -> Result<()> {
        let now = Now::read();
        self.check_due(
            now,
            matches!(event, Event::Resume | Event::Rezone),
            matches!(event, Event::Resume | Event::Rezone),
        )?;
        match event {
            Event::Request(cmd, tx) => {
                let result = self
                    .handle(cmd, now)
                    .unwrap_or_else(|e| Reply::error(e.to_string()));
                let _ = tx.send(result);
            }
            Event::Respond(id, action) => {
                if let Err(e) = self.handle(Command::Alert { id, action }, now) {
                    eprintln!("Notification action: {e:#}")
                }
            }
            Event::Prepare => {
                if let Err(e) = self.store.save(&self.view.state, now, &self.zone) {
                    eprintln!("Clock before sleep: {e:#}")
                }
            }
            Event::Resume => eprintln!("Clock rechecked deadlines after resume"),
            Event::Rezone => (),
            Event::Warning(message) => {
                self.view.warning = Some(message);
                self.publish(false);
            }
        }
        Ok(())
    }

    async fn run(mut self, mut rx: mpsc::Receiver<Event>) -> Result<()> {
        let wall = Deadline::new(libc::CLOCK_REALTIME)?;
        let boot = Deadline::new(libc::CLOCK_BOOTTIME)?;
        let mut stop = signal(SignalKind::terminate())?;
        let mut interrupt = signal(SignalKind::interrupt())?;
        self.publish(true);
        loop {
            let (next_alarm, next_timer) = self.view.state.deadlines();
            wall.set(next_alarm)?;
            boot.set(next_timer)?;
            tokio::select! {
                Some(event)=rx.recv()=>self.process(event)?,
                expired=wall.expired()=>{expired?;self.check_due(Now::read(),true,true)?;},
                expired=boot.expired()=>{expired?;self.check_due(Now::read(),false,false)?;},
                _=tokio::time::sleep(Duration::from_secs(15)), if self.dirty=>self.check_due(Now::read(),false,true)?,
                _=stop.recv()=>break,
                _=interrupt.recv()=>break,
            }
        }
        self.player.sync(&[], &self.bus);
        self.notes.shutdown().await;
        self.store.save(&self.view.state, Now::read(), &self.zone)?;
        Ok(())
    }
}

pub async fn run() -> Result<()> {
    let boot = fs::read_to_string("/proc/sys/kernel/random/boot_id")?
        .trim()
        .to_owned();
    let store = Storage::open(storage::directory()?, boot)?;
    let tz = zone()?;
    let now = Now::read();
    let state = store.load(now, &tz)?;
    store.save(&state, now, &tz)?;
    let socket = ipc::Socket::bind()?;
    let view = Snapshot {
        state,
        revision: 0,
        now,
        warning: None,
        created_id: None,
        instance: format!("{}-{}", std::process::id(), now.boot),
    };
    let (changes, _) = watch::channel(view.clone());
    let (bus, rx) = mpsc::channel(64);
    desktop::listen(bus.clone());
    let engine = Engine {
        store,
        zone: tz,
        view,
        bus: bus.clone(),
        changes: changes.clone(),
        player: Player::default(),
        notes: Notifications::default(),
        last_preview: None,
        dirty: false,
    };
    tokio::select! {
        result=ipc::listen(socket,bus,changes)=>result,
        result=engine.run(rx)=>result,
    }
}
