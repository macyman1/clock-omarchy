use super::{model::*, storage::Storage, time::*};
use jiff::{tz::TimeZone, Timestamp};
use std::{fs, os::unix::fs::PermissionsExt};

fn ms(utc: &str) -> i64 {
    utc.parse::<Timestamp>().unwrap().as_millisecond()
}
fn now() -> Now {
    Now {
        wall: ms("2026-12-18T11:00:05Z"),
        boot: 400_123,
    }
}
fn spec(hour: u8, minute: u8, days: Vec<u8>) -> AlarmInput {
    AlarmInput {
        hour,
        minute,
        days,
        label: "Morning".into(),
        sound: Sound::Chime,
        snooze: 9,
    }
}

#[test]
fn dst_gap_and_fold_ring_once() {
    let ny = TimeZone::get("America/New_York").unwrap();
    let next = |after: &str, h, m| next_occurrence(&ny, ms(after), h, m, &[]).unwrap();
    assert_eq!(
        next("2026-03-08T06:30:00Z", 2, 30),
        ms("2026-03-08T07:30:00Z")
    );
    assert_eq!(
        next("2026-11-01T04:30:00Z", 1, 30),
        ms("2026-11-01T05:30:00Z")
    );
    // The second 01:30 on the same local date must not fire again.
    assert_eq!(
        next("2026-11-01T05:30:00Z", 1, 30),
        ms("2026-11-02T06:30:00Z")
    );
    let lord_howe = TimeZone::get("Australia/Lord_Howe").unwrap();
    assert_eq!(
        next_occurrence(&lord_howe, ms("2026-10-03T14:30:00Z"), 2, 10, &[]).unwrap(),
        ms("2026-10-03T15:40:00Z")
    );
}
#[test]
fn weekdays_in_kolkata_and_midnight() {
    let tz = TimeZone::get("Asia/Kolkata").unwrap();
    assert_eq!(
        spec(7, 30, vec![0, 1, 2, 3, 4]).next(&tz, now()).unwrap(),
        ms("2026-12-21T02:00:00Z")
    );
    assert_eq!(
        spec(0, 0, vec![]).next(&tz, now()).unwrap(),
        ms("2026-12-18T18:30:00Z")
    );
    assert_eq!(
        spec(7, 30, vec![4]).next(&tz, now()).unwrap(),
        ms("2026-12-25T02:00:00Z")
    );
}

#[test]
fn duration_error_below_ten_ms_per_hour_with_irregular_updates_and_wall_jump() {
    let mut state = State::default();
    let base = now();
    let tz = TimeZone::UTC;
    state
        .apply(
            Command::Watch {
                action: WatchAction::Start,
            },
            base,
            &tz,
        )
        .unwrap();
    state
        .apply(
            Command::CreateTimer {
                duration_ms: 3_600_000,
                sound: Sound::Silent,
            },
            base,
            &tz,
        )
        .unwrap();
    for delta in (0..3_600_000).step_by(137).chain([3_600_000]) {
        let later = Now {
            boot: base.boot + delta,
            wall: base.wall + delta - 7_200_000,
        };
        assert!((state.watch.elapsed(later) - delta).abs() < 10);
        assert!((state.timers[0].left(later) - (3_600_000 - delta)).abs() < 10);
        assert_eq!(state.due(later), delta == 3_600_000);
    }
}

#[test]
fn atomic_restart_preserves_every_tool_and_rebases_after_reboot() {
    let dir = tempfile::tempdir().unwrap();
    let open = |boot: &str| Storage::open(dir.path().to_owned(), boot.into()).unwrap();
    let tz = TimeZone::UTC;
    let mut state = State::default();
    let start = now();
    for cmd in [
        Command::Watch {
            action: WatchAction::Start,
        },
        Command::CreateTimer {
            duration_ms: 60_000,
            sound: Sound::Ripple,
        },
        Command::SaveAlarm {
            id: None,
            input: spec(9, 10, vec![1, 6]),
        },
    ] {
        state.apply(cmd, start, &tz).unwrap();
    }
    let save = Now {
        wall: start.wall + 1_240,
        boot: start.boot + 1_240,
    };
    state
        .apply(
            Command::Watch {
                action: WatchAction::Lap,
            },
            save,
            &tz,
        )
        .unwrap();
    state.settings.analog = true;
    let store = open("first");
    store.save(&state, save, &tz).unwrap();
    assert!(Storage::open(dir.path().into(), "first".into()).is_err());
    drop(store);
    let bytes = fs::read(dir.path().join("state.json")).unwrap();
    assert_eq!(
        fs::metadata(dir.path().join("state.json"))
            .unwrap()
            .permissions()
            .mode()
            & 0o777,
        0o600
    );
    let updated = Now {
        wall: save.wall + 5_000,
        boot: save.boot + 5_000,
    };
    let store = open("first");
    let loaded = store.load(updated, &tz).unwrap();
    assert_eq!(state, loaded);
    assert_eq!(loaded.timers[0].left(updated), 53_760);
    assert_eq!(loaded.watch.elapsed(updated), 6_240);
    state.alarms[0].input.hour = 25;
    assert!(store.save(&state, updated, &tz).is_err());
    assert_eq!(bytes, fs::read(dir.path().join("state.json")).unwrap());
    drop(store);
    let fresh = Now {
        wall: updated.wall,
        boot: 760,
    };
    let rebased = open("second").load(fresh, &tz).unwrap();
    assert_eq!(rebased.timers[0].left(fresh), 53_760);
    assert_eq!(rebased.watch.elapsed(fresh), 6_240);
}

#[test]
fn missed_on_resume_and_snooze_do_not_duplicate() {
    let mut state = State::default();
    let zone = TimeZone::UTC;
    let start = now();
    state
        .apply(
            Command::SaveAlarm {
                id: None,
                input: spec(11, 1, vec![]),
            },
            start,
            &zone,
        )
        .unwrap();
    state
        .apply(
            Command::SaveAlarm {
                id: None,
                input: spec(11, 2, vec![4]),
            },
            start,
            &zone,
        )
        .unwrap();
    state
        .apply(
            Command::CreateTimer {
                duration_ms: 9000,
                sound: Sound::Horizon,
            },
            start,
            &zone,
        )
        .unwrap();
    let wake = Now {
        wall: start.wall + 600_000,
        boot: start.boot + 600_000,
    };
    state.fire_due(wake, &zone).unwrap();
    state.fire_due(wake, &zone).unwrap();
    assert_eq!(state.alerts.len(), 3);
    assert!(!state.alarms[0].enabled);
    assert_eq!(state.alarms[1].next_ms, Some(ms("2026-12-25T11:02:00Z")));
    assert!(state.timers.is_empty());
    let id = state.alerts[0].id;
    state
        .apply(
            Command::Alert {
                id,
                action: AlertAction::Snooze,
            },
            wake,
            &zone,
        )
        .unwrap();
    let snoozed = Now {
        wall: wake.wall + 9 * 60_000,
        boot: wake.boot + 9 * 60_000,
    };
    assert!(state.due(snoozed));
    state.fire_due(snoozed, &zone).unwrap();
    assert_eq!(state.alerts.len(), 3);
    assert_ne!(id, state.alerts.last().unwrap().id);
    assert!(!state.alarms[0].enabled);
    assert!(!state.due(snoozed));
}

#[test]
fn rejects_malformed_commands_and_invalid_domains() {
    for input in [
        r#"{"type":"get","ignore":0}"#,
        r#"{"type":"timer","id":-1,"action":"pause"}"#,
        r#"{"type":"preview","sound":"../../speaker"}"#,
        r#"{"type":"watch","action":"lap","extra":123}"#,
    ] {
        assert!(serde_json::from_str::<Command>(input).is_err(), "{input}");
    }
    let mut s = State::default();
    for bad in [
        spec(24, 0, vec![]),
        spec(0, 60, vec![]),
        spec(12, 59, vec![1, 1]),
        spec(0, 0, vec![7]),
    ] {
        assert!(s
            .apply(
                Command::SaveAlarm {
                    id: None,
                    input: bad
                },
                now(),
                &TimeZone::UTC
            )
            .is_err());
    }
    assert!(s
        .apply(
            Command::CreateTimer {
                duration_ms: i64::MAX,
                sound: Sound::Silent
            },
            now(),
            &TimeZone::UTC
        )
        .is_err());
    s.settings.cities.push("Europe/London".into());
    assert!(s.settings.validate().is_err());
}

/// Run independently with cargo test live_hour -- --ignored --nocapture.
/// Keep the test machine awake. Instant excludes suspend but BOOTTIME includes it.
#[test]
#[ignore = "one real hour, checked separately from the deterministic suite"]
fn live_hour() {
    let mut state = State::default();
    let start = std::time::Instant::now();
    let first = Now::read();
    state
        .apply(
            Command::Watch {
                action: WatchAction::Start,
            },
            first,
            &TimeZone::UTC,
        )
        .unwrap();
    state
        .apply(
            Command::CreateTimer {
                duration_ms: 7_200_000,
                sound: Sound::Silent,
            },
            first,
            &TimeZone::UTC,
        )
        .unwrap();
    let mut worst = 0f64;
    for minute in 1..=60 {
        let due = std::time::Duration::from_secs(minute * 60);
        std::thread::sleep(due.saturating_sub(start.elapsed()));
        let now = Now::read();
        let reference = start.elapsed().as_secs_f64() * 1000.;
        let watch = state.watch.elapsed(now);
        let timer = 7_200_000 - state.timers[0].left(now);
        worst = worst
            .max((watch as f64 - reference).abs())
            .max((timer as f64 - reference).abs());
        println!("minute {minute}: reference={reference:.3} ms watch={watch} ms timer={timer} ms maximum_error={worst:.3} ms");
    }
    assert!(worst < 10.);
}
