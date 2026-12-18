use crate::{model::State, time::Now};
use anyhow::{ensure, Context, Result};
use jiff::tz::TimeZone;
use serde::{Deserialize, Serialize};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt, PermissionsExt},
    path::{Path, PathBuf},
};

pub fn uid() -> u32 {
    // SAFETY: geteuid has no arguments or side effects.
    unsafe { libc::geteuid() }
}

pub fn directory() -> Result<PathBuf> {
    let root = env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
        .context("No data directory")?;
    Ok(root.join("omarchy-clock"))
}

pub fn runtime() -> Result<PathBuf> {
    let root = PathBuf::from(env::var_os("XDG_RUNTIME_DIR").context("XDG_RUNTIME_DIR is not set")?);
    let m = fs::symlink_metadata(&root)?;
    ensure!(
        root.is_absolute() && m.is_dir() && m.uid() == uid() && m.mode() & 0o077 == 0,
        "A private XDG_RUNTIME_DIR is required"
    );
    Ok(root)
}

pub fn socket() -> Result<PathBuf> {
    Ok(runtime()?.join("omarchy-clock.sock"))
}

pub fn lock(path: &Path) -> Result<File> {
    let lock = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .custom_flags(libc::O_NOFOLLOW)
        .mode(0o600)
        .open(path)?;
    lock.try_lock().context("Clock is already running")?;
    Ok(lock)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Record {
    version: u32,
    boot_id: String,
    saved: Now,
    zone: String,
    state: State,
}

pub struct Storage {
    dir: PathBuf,
    boot_id: String,
    _lock: File,
}

impl Storage {
    pub fn open(dir: PathBuf, boot_id: String) -> Result<Self> {
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&dir)?;
        let m = fs::symlink_metadata(&dir)?;
        ensure!(
            m.is_dir() && m.uid() == uid(),
            "Invalid Clock data directory"
        );
        if m.mode() & 0o077 != 0 {
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
        }
        let lock = lock(&dir.join("engine.lock"))?;
        Ok(Self {
            dir,
            boot_id,
            _lock: lock,
        })
    }
    fn file(&self) -> PathBuf {
        self.dir.join("state.json")
    }

    pub fn load(&self, now: Now, zone: &TimeZone) -> Result<State> {
        let file = match OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW)
            .open(self.file())
        {
            Ok(file) => file,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(State::default()),
            Err(e) => return Err(e.into()),
        };
        let m = file.metadata()?;
        ensure!(
            m.is_file() && m.len() <= 512 * 1024 && m.uid() == uid(),
            "Invalid state file"
        );
        let mut record: Record = serde_json::from_reader(file.take(512 * 1024))
            .context("Cannot read saved Clock data")?;
        ensure!(record.version == 1, "Unsupported Clock state version");
        record.state.validate(record.saved)?;
        if record.boot_id != self.boot_id {
            record.state.rebase(record.saved, now);
        }
        if record.zone != zone.iana_name().unwrap_or("local") {
            record.state.rezone(zone, now)?;
        }
        record.state.fire_due(now, zone)?;
        Ok(record.state)
    }

    pub fn save(&self, state: &State, now: Now, zone: &TimeZone) -> Result<()> {
        state.validate(now)?;
        let record = Record {
            version: 1,
            boot_id: self.boot_id.clone(),
            saved: now,
            zone: zone.iana_name().unwrap_or("local").to_owned(),
            state: state.clone(),
        };
        let mut temp = tempfile::NamedTempFile::new_in(&self.dir)?;
        temp.as_file()
            .set_permissions(fs::Permissions::from_mode(0o600))?;
        let buf = serde_json::to_vec(&record)?;
        temp.write_all(&buf)?;
        temp.as_file().sync_all()?;
        temp.persist(self.file())?;
        File::open(&self.dir)?.sync_all()?;
        Ok(())
    }
}
