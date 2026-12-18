//! Wall time for civil alarms, Linux BOOTTIME for durations (including suspend).
use anyhow::{bail, Result};
use jiff::{tz::TimeZone, Timestamp};
use serde::{Deserialize, Serialize};
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use tokio::io::unix::AsyncFd;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Now {
    pub wall: i64,
    pub boot: i64,
}

impl Now {
    pub fn read() -> Self {
        let mut ts = libc::timespec {
            tv_sec: 0,
            tv_nsec: 0,
        };
        // SAFETY: the kernel writes one initialized timespec at this address.
        let rc = unsafe { libc::clock_gettime(libc::CLOCK_BOOTTIME, &mut ts) };
        assert_eq!(rc, 0, "CLOCK_BOOTTIME is required");
        Self {
            wall: Timestamp::now().as_millisecond(),
            boot: ts.tv_sec * 1000 + ts.tv_nsec / 1_000_000,
        }
    }
}

pub fn next_occurrence(
    zone: &TimeZone,
    after: i64,
    hour: u8,
    minute: u8,
    days: &[u8],
) -> Result<i64> {
    if hour > 23 || minute > 59 || days.iter().any(|&d| d > 6) {
        bail!("Invalid alarm time or weekday")
    }
    let mut date = Timestamp::from_millisecond(after)?
        .to_zoned(zone.clone())
        .date();
    for _ in 0..=7 {
        if days.is_empty() || days.contains(&(date.weekday().to_monday_zero_offset() as u8)) {
            let local = date.at(hour as i8, minute as i8, 0, 0);
            // Compatible disambiguation shifts gaps forward and takes the first
            // occurrence of a repeated hour. Never ring twice on a fall-back day.
            let ts = zone.to_timestamp(local)?.as_millisecond();
            if ts > after {
                return Ok(ts);
            }
        }
        date = date.tomorrow()?;
    }
    bail!("No valid occurrence within the next week")
}

/// One absolute timer per clock domain. Neither wakes a suspended machine.
pub struct Deadline {
    fd: AsyncFd<OwnedFd>,
    clock: libc::clockid_t,
}
impl Deadline {
    pub fn new(clock: libc::clockid_t) -> io::Result<Self> {
        // SAFETY: timerfd_create returns a new owned descriptor or -1.
        let fd = unsafe { libc::timerfd_create(clock, libc::TFD_CLOEXEC | libc::TFD_NONBLOCK) };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: only the OwnedFd below owns this descriptor.
        let fd = unsafe { AsyncFd::register(OwnedFd::from_raw_fd(fd)) }?;
        Ok(Self { fd, clock })
    }
    pub fn set(&self, target: Option<i64>) -> io::Result<()> {
        let ms = target.map(|v| v.max(1)).unwrap_or(0);
        let spec = libc::itimerspec {
            it_interval: libc::timespec {
                tv_sec: 0,
                tv_nsec: 0,
            },
            it_value: libc::timespec {
                tv_sec: ms / 1000,
                tv_nsec: (ms % 1000) * 1_000_000,
            },
        };
        let flags = libc::TFD_TIMER_ABSTIME
            | if self.clock == libc::CLOCK_REALTIME {
                libc::TFD_TIMER_CANCEL_ON_SET
            } else {
                0
            };
        // SAFETY: fd is live and spec is readable for the duration of the call.
        let rc = unsafe {
            libc::timerfd_settime(self.fd.as_raw_fd(), flags, &spec, std::ptr::null_mut())
        };
        if rc == 0 {
            return Ok(());
        }
        let err = io::Error::last_os_error();
        if err.raw_os_error() == Some(libc::ECANCELED) {
            return Ok(());
        }
        Err(err)
    }
    pub async fn expired(&self) -> io::Result<()> {
        loop {
            let mut ready = self.fd.readable().await?;
            let result = ready.try_io(|inner| {
                let mut bytes = [0u8; 8];
                // SAFETY: timerfd reads exactly one u64 into the provided buffer.
                let n = unsafe {
                    libc::read(inner.as_raw_fd(), bytes.as_mut_ptr().cast(), bytes.len())
                };
                if n >= 0 {
                    return Ok(());
                }
                let err = io::Error::last_os_error();
                if err.raw_os_error() == Some(libc::ECANCELED) {
                    return Ok(());
                }
                Err(err)
            });
            if let Ok(value) = result {
                return value;
            }
        }
    }
}
