use crate::time::{next_occurrence, Now};
use anyhow::{bail, ensure, Context, Result};
use jiff::tz::TimeZone;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    sync::LazyLock,
};

pub const MAX_TIMERS: usize = 32;
pub const MAX_ALARMS: usize = 128;
pub const MAX_LAPS: usize = 1_000;
const MAX_SECONDS: i64 = 100 * 3600 - 1;
const MAX_ID: u64 = 9_007_199_254_740_990;
static ZONES: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/zones.json")).expect("embedded zone.tab")
});

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
pub enum Sound {
    #[default]
    Chime,
    Ripple,
    Horizon,
    Beacon,
    Silent,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub reduced_motion: bool,
    pub hour24: bool,
    pub seconds: bool,
    pub analog: bool,
    pub dial: bool,
    pub cities: Vec<String>,
    pub timer_seconds: i64,
    pub timer_sound: Sound,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            reduced_motion: false,
            hour24: true,
            seconds: true,
            analog: false,
            dial: false,
            timer_seconds: 300,
            timer_sound: Sound::Chime,
            cities: ["Europe/London", "America/New_York", "Asia/Tokyo"]
                .map(String::from)
                .into(),
        }
    }
}
impl Settings {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            (0..=MAX_SECONDS).contains(&self.timer_seconds),
            "Invalid timer duration"
        );
        let mut seen = HashSet::new();
        ensure!(
            self.cities.len() <= 64
                && self
                    .cities
                    .iter()
                    .all(|z| ZONES.contains_key(z) && seen.insert(z)),
            "Invalid or duplicate city"
        );
        Ok(())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Watch {
    pub elapsed_ms: i64,
    pub since: Option<i64>,
    pub laps: Vec<i64>,
}
impl Watch {
    pub fn elapsed(&self, now: Now) -> i64 {
        self.elapsed_ms + self.since.map_or(0, |s| (now.boot - s).max(0))
    }
    fn command(&mut self, action: WatchAction, now: Now) -> Result<()> {
        match (action, self.since) {
            (WatchAction::Start, None) => self.since = Some(now.boot),
            (WatchAction::Stop, Some(_)) => {
                self.elapsed_ms = self.elapsed(now);
                self.since = None;
            }
            (WatchAction::Reset, None) => *self = Self::default(),
            (WatchAction::Lap, Some(_)) => {
                ensure!(
                    self.laps.len() < MAX_LAPS,
                    "The stopwatch has reached 1,000 laps"
                );
                self.laps.push(self.elapsed(now))
            }
            _ => bail!("This action does not apply to the current stopwatch"),
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Timer {
    pub id: u64,
    pub duration_ms: i64,
    pub remaining_ms: i64,
    pub since: Option<i64>,
    pub sound: Sound,
}
impl Timer {
    pub fn deadline(&self) -> Option<i64> {
        self.since.map(|s| s + self.remaining_ms)
    }
    pub fn left(&self, now: Now) -> i64 {
        self.deadline()
            .map_or(self.remaining_ms, |ms| (ms - now.boot).max(0))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AlarmInput {
    pub hour: u8,
    pub minute: u8,
    pub days: Vec<u8>,
    pub label: String,
    pub sound: Sound,
    pub snooze: u8,
}
impl AlarmInput {
    pub fn validate(&self) -> Result<()> {
        ensure!(self.hour < 24 && self.minute < 60, "Invalid alarm time");
        ensure!(
            self.days.len() <= 7
                && self.days.iter().all(|d| *d < 7)
                && self.days.windows(2).all(|p| p[0] < p[1]),
            "Invalid repeat days"
        );
        ensure!(self.snooze <= 30, "Invalid snooze duration");
        ensure!(
            self.label.chars().count() <= 60 && !self.label.chars().any(char::is_control),
            "Use a label of up to 60 printable characters"
        );
        Ok(())
    }
    pub fn next(&self, zone: &TimeZone, now: Now) -> Result<i64> {
        next_occurrence(zone, now.wall, self.hour, self.minute, &self.days)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Alarm {
    pub id: u64,
    pub enabled: bool,
    pub next_ms: Option<i64>,
    pub snooze_until: Option<i64>,
    #[serde(flatten)]
    pub input: AlarmInput,
}
impl Alarm {
    pub fn deadline(&self) -> Option<i64> {
        self.snooze_until.into_iter().chain(self.next_ms).min()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Alarm,
    Timer,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Alert {
    pub id: u64,
    pub source_id: u64,
    pub kind: Kind,
    pub label: String,
    pub sound: Sound,
    pub snooze: u8,
    pub duration_ms: i64,
    pub fired_ms: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WatchAction {
    Start,
    Stop,
    Reset,
    Lap,
}
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TimerAction {
    Pause,
    Resume,
    Cancel,
}
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AlertAction {
    Stop,
    Snooze,
    Repeat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Command {
    Get {},
    Subscribe {},
    Settings { value: Settings },
    Watch { action: WatchAction },
    CreateTimer { duration_ms: i64, sound: Sound },
    Timer { id: u64, action: TimerAction },
    SaveAlarm { id: Option<u64>, input: AlarmInput },
    EnableAlarm { id: u64, enabled: bool },
    DeleteAlarm { id: u64 },
    Alert { id: u64, action: AlertAction },
    Preview { sound: Sound },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct State {
    pub settings: Settings,
    pub watch: Watch,
    pub timers: Vec<Timer>,
    pub alarms: Vec<Alarm>,
    pub alerts: Vec<Alert>,
    pub next_id: u64,
}
impl Default for State {
    fn default() -> Self {
        Self {
            settings: Settings::default(),
            watch: Watch::default(),
            alarms: vec![],
            timers: vec![],
            alerts: vec![],
            next_id: 1,
        }
    }
}

impl State {
    fn allocate(&mut self) -> Result<u64> {
        ensure!(self.next_id < MAX_ID, "Clock identifier limit reached");
        let id = self.next_id;
        self.next_id += 1;
        Ok(id)
    }
    fn start_timer(&mut self, duration_ms: i64, sound: Sound, now: Now) -> Result<u64> {
        ensure!(
            (1000..=MAX_SECONDS * 1000).contains(&duration_ms) && duration_ms % 1000 == 0,
            "Select a duration of 1 second to 99:59:59"
        );
        ensure!(
            self.timers.len() + self.alerts.iter().filter(|a| a.kind == Kind::Timer).count()
                < MAX_TIMERS,
            "Up to 32 timers can run at once"
        );
        let id = self.allocate()?;
        self.timers.insert(
            0,
            Timer {
                id,
                duration_ms,
                remaining_ms: duration_ms,
                since: Some(now.boot),
                sound,
            },
        );
        Ok(id)
    }
    fn clear_alert(&mut self, id: u64) {
        self.alerts.retain(|a| a.source_id != id)
    }
    fn respond(&mut self, id: u64, action: AlertAction, now: Now) -> Result<Option<u64>> {
        let idx = self
            .alerts
            .iter()
            .position(|a| a.id == id)
            .context("Alert already dismissed")?;
        let alert = self.alerts[idx].clone();
        match action {
            AlertAction::Stop => (),
            AlertAction::Repeat => {
                ensure!(alert.kind == Kind::Timer, "Only a timer can be repeated")
            }
            AlertAction::Snooze => {
                ensure!(
                    alert.kind == Kind::Alarm && alert.snooze > 0,
                    "Snooze is not enabled"
                );
                let alarm = self
                    .alarms
                    .iter_mut()
                    .find(|a| a.id == alert.source_id)
                    .context("Alarm no longer exists")?;
                alarm.enabled = true;
                alarm.snooze_until = Some(now.wall + alert.snooze as i64 * 60_000);
            }
        }
        self.alerts.remove(idx);
        if matches!(action, AlertAction::Repeat) {
            return self
                .start_timer(alert.duration_ms, alert.sound, now)
                .map(Some);
        }
        Ok(None)
    }

    /// Mutate a private candidate. Only publish it after a successful atomic save.
    pub fn apply(&mut self, command: Command, now: Now, zone: &TimeZone) -> Result<Option<u64>> {
        match command {
            Command::Settings { value } => {
                value.validate()?;
                self.settings = value;
            }
            Command::Watch { action } => self.watch.command(action, now)?,
            Command::CreateTimer { duration_ms, sound } => {
                return self.start_timer(duration_ms, sound, now).map(Some)
            }
            Command::Timer { id, action } => {
                let i = self
                    .timers
                    .iter()
                    .position(|t| t.id == id)
                    .context("Timer no longer exists")?;
                let t = &mut self.timers[i];
                match (action, t.since) {
                    (TimerAction::Cancel, _) => {
                        self.timers.remove(i);
                    }
                    (TimerAction::Pause, Some(_)) => {
                        t.remaining_ms = t.left(now);
                        t.since = None;
                    }
                    (TimerAction::Resume, None) => t.since = Some(now.boot),
                    _ => bail!("This timer has already changed"),
                }
            }
            Command::SaveAlarm { id, input } => {
                input.validate()?;
                let next_ms = Some(input.next(zone, now)?);
                let id = if let Some(id) = id {
                    let pos = self
                        .alarms
                        .iter()
                        .position(|a| a.id == id)
                        .context("Alarm no longer exists")?;
                    self.alarms.remove(pos);
                    self.clear_alert(id);
                    id
                } else {
                    ensure!(
                        self.alarms.len() < MAX_ALARMS,
                        "Up to 128 alarms can be saved"
                    );
                    self.allocate()?
                };
                self.alarms.push(Alarm {
                    id,
                    enabled: true,
                    next_ms,
                    snooze_until: None,
                    input,
                });
                self.alarms
                    .sort_by_key(|a| (a.input.hour, a.input.minute, a.id));
                return Ok(Some(id));
            }
            Command::DeleteAlarm { id } => {
                let pos = self
                    .alarms
                    .iter()
                    .position(|a| a.id == id)
                    .context("Alarm no longer exists")?;
                self.alarms.remove(pos);
                self.clear_alert(id);
            }
            Command::EnableAlarm { id, enabled } => {
                let alarm = self
                    .alarms
                    .iter_mut()
                    .find(|a| a.id == id)
                    .context("Alarm no longer exists")?;
                alarm.enabled = enabled;
                alarm.snooze_until = None;
                alarm.next_ms = if enabled {
                    Some(alarm.input.next(zone, now)?)
                } else {
                    None
                };
                self.clear_alert(id);
            }
            Command::Alert { id, action } => return self.respond(id, action, now),
            Command::Get {} | Command::Subscribe {} | Command::Preview { .. } => (),
        }
        Ok(None)
    }

    pub fn deadlines(&self) -> (Option<i64>, Option<i64>) {
        (
            self.alarms.iter().filter_map(Alarm::deadline).min(),
            self.timers.iter().filter_map(Timer::deadline).min(),
        )
    }

    pub fn due(&self, now: Now) -> bool {
        let (alarm, timer) = self.deadlines();
        alarm.is_some_and(|ts| ts <= now.wall) || timer.is_some_and(|ts| ts <= now.boot)
    }

    pub fn fire_due(&mut self, now: Now, zone: &TimeZone) -> Result<()> {
        let mut alerts = Vec::new();
        for alarm in &mut self.alarms {
            if !alarm.enabled || !alarm.deadline().is_some_and(|t| t <= now.wall) {
                continue;
            }
            let info = &alarm.input;
            // Missed repeats coalesce to a single alert on resume.
            if alarm.next_ms.is_some_and(|t| t <= now.wall) {
                alarm.next_ms = if info.days.is_empty() {
                    None
                } else {
                    Some(info.next(zone, now)?)
                };
            }
            alarm.snooze_until = None;
            alarm.enabled = alarm.next_ms.is_some();
            alerts.push(Alert {
                id: 0,
                kind: Kind::Alarm,
                source_id: alarm.id,
                label: info.label.clone(),
                sound: info.sound,
                snooze: info.snooze,
                duration_ms: 0,
                fired_ms: now.wall,
            });
        }
        self.timers.retain(|t| {
            if !t.deadline().is_some_and(|end| end <= now.boot) {
                return true;
            }
            alerts.push(Alert {
                id: 0,
                kind: Kind::Timer,
                source_id: t.id,
                label: String::new(),
                sound: t.sound,
                snooze: 0,
                duration_ms: t.duration_ms,
                fired_ms: now.wall,
            });
            false
        });
        for mut alert in alerts {
            if self.alerts.iter().any(|a| a.source_id == alert.source_id) {
                continue;
            }
            alert.id = self.allocate()?;
            self.alerts.push(alert)
        }
        Ok(())
    }

    pub fn rezone(&mut self, zone: &TimeZone, now: Now) -> Result<()> {
        for alarm in &mut self.alarms {
            if alarm.next_ms.is_some() {
                alarm.next_ms = Some(alarm.input.next(zone, now)?);
            }
        }
        Ok(())
    }

    /// Boot anchors survive a daemon restart. Only a new kernel boot needs a
    /// wall-time estimate of downtime, bounded to avoid negative durations.
    pub fn rebase(&mut self, saved: Now, now: Now) {
        let downtime = (now.wall - saved.wall).max(0);
        if self.watch.since.is_some() {
            self.watch.elapsed_ms = self.watch.elapsed(saved) + downtime;
            self.watch.since = Some(now.boot);
        }
        for t in &mut self.timers {
            if t.since.is_some() {
                t.remaining_ms = (t.left(saved) - downtime).max(0);
                t.since = Some(now.boot);
            }
        }
    }
    pub fn validate(&self, saved: Now) -> Result<()> {
        ensure!(
            (0..=253_402_300_799_999).contains(&saved.wall)
                && (0..1_000_000_000_000_000).contains(&saved.boot),
            "Invalid saved clock"
        );
        self.settings.validate()?;
        ensure!(
            (1..=MAX_ID).contains(&self.next_id)
                && self.alarms.len() <= MAX_ALARMS
                && self.timers.len() <= MAX_TIMERS
                && self.alerts.len() <= MAX_TIMERS + MAX_ALARMS,
            "Invalid state size"
        );
        let mut ids = HashSet::new();
        let mut check_id = |id| (1..self.next_id).contains(&id) && ids.insert(id);
        let anchor = |stamp: i64| (0..=saved.boot).contains(&stamp);
        let w = &self.watch;
        ensure!(
            (0..1_000_000_000_000_000).contains(&w.elapsed_ms)
                && w.since.is_none_or(anchor)
                && w.laps.len() <= MAX_LAPS
                && w.laps.windows(2).all(|p| p[0] <= p[1])
                && w.laps.iter().all(|&ms| ms >= 0 && ms <= w.elapsed(saved)),
            "Invalid stopwatch"
        );
        for t in &self.timers {
            ensure!(
                check_id(t.id)
                    && t.since.is_none_or(anchor)
                    && (1000..=MAX_SECONDS * 1000).contains(&t.duration_ms)
                    && (0..=t.duration_ms).contains(&t.remaining_ms),
                "Invalid timer"
            );
        }
        for a in &self.alarms {
            a.input.validate()?;
            ensure!(
                check_id(a.id)
                    && a.enabled == a.deadline().is_some()
                    && a.next_ms
                        .into_iter()
                        .chain(a.snooze_until)
                        .all(|ms| (0..=253_402_300_799_999).contains(&ms)),
                "Invalid saved alarm"
            );
        }
        let mut sources = HashSet::new();
        for a in &self.alerts {
            ensure!(
                check_id(a.id)
                    && sources.insert(a.source_id)
                    && a.source_id < a.id
                    && a.snooze <= 30
                    && a.label.chars().count() <= 60
                    && !a.label.chars().any(char::is_control),
                "Invalid alert"
            );
            match a.kind {
                Kind::Alarm => ensure!(
                    self.alarms.iter().any(|x| x.id == a.source_id),
                    "Missing alarm"
                ),
                Kind::Timer => ensure!(
                    (1000..=MAX_SECONDS * 1000).contains(&a.duration_ms),
                    "Invalid ended timer"
                ),
            }
        }
        Ok(())
    }
}
