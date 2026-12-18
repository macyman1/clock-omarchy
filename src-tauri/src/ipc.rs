//! One bounded, newline-delimited JSON request per Unix connection. Subscriptions
//! are one way. A slow reader cannot hold the scheduler or grow an event backlog.
use crate::{
    model::{AlertAction, Command, State},
    storage,
    time::Now,
};
use anyhow::{ensure, Context, Result};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    fs,
    os::unix::fs::{FileTypeExt, MetadataExt, PermissionsExt},
    path::PathBuf,
    sync::Arc,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::{UnixListener, UnixStream},
    sync::{mpsc, oneshot, watch, Semaphore},
    time::timeout,
};

const COMMAND_LIMIT: usize = 16 * 1024;
const RESPONSE_LIMIT: usize = 512 * 1024;
const MAX_WAIT: Duration = Duration::from_secs(4);
pub type Reader = BufReader<UnixStream>;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Snapshot {
    pub state: State,
    pub revision: u64,
    pub instance: String,
    pub now: Now,
    pub warning: Option<String>,
    pub created_id: Option<u64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Reply {
    View { view: Box<Snapshot> },
    Error { message: String },
}
impl Reply {
    pub fn view(mut snap: Snapshot) -> Self {
        snap.now = Now::read();
        Self::View {
            view: Box::new(snap),
        }
    }
    pub fn error(message: impl Into<String>) -> Self {
        Self::Error {
            message: message.into(),
        }
    }
}

pub enum Event {
    Request(Command, oneshot::Sender<Reply>),
    Respond(u64, AlertAction),
    Resume,
    Prepare,
    Rezone,
    Warning(String),
}
pub type Bus = mpsc::Sender<Event>;

pub struct Socket {
    pub listener: UnixListener,
    path: PathBuf,
    _lock: fs::File,
}

impl Socket {
    pub fn bind() -> Result<Self> {
        let path = storage::socket()?;
        let lock = storage::lock(&path.with_extension("lock"))?;
        if let Ok(m) = fs::symlink_metadata(&path) {
            ensure!(
                m.file_type().is_socket() && m.uid() == storage::uid(),
                "Refusing to replace non-Clock file at socket path"
            );
            fs::remove_file(&path)?;
        }
        let listener = UnixListener::bind(&path)?;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
        Ok(Self {
            listener,
            path,
            _lock: lock,
        })
    }
}
impl Drop for Socket {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

pub async fn read<T: DeserializeOwned>(reader: &mut Reader, limit: usize) -> Result<T> {
    let mut line = Vec::with_capacity(1024);
    (&mut *reader)
        .take((limit + 1) as u64)
        .read_until(b'\n', &mut line)
        .await?;
    ensure!(
        line.len() <= limit && line.last() == Some(&b'\n'),
        "Oversized or incomplete message"
    );
    Ok(serde_json::from_slice(&line)?)
}
async fn write(stream: &mut UnixStream, packet: &impl Serialize, limit: usize) -> Result<()> {
    let mut line = serde_json::to_vec(packet)?;
    ensure!(line.len() < limit, "Message is too large");
    line.push(b'\n');
    timeout(MAX_WAIT, stream.write_all(&line)).await??;
    Ok(())
}
fn check_peer(stream: &UnixStream) -> Result<()> {
    ensure!(
        stream.peer_cred()?.uid() == storage::uid(),
        "Wrong socket owner"
    );
    Ok(())
}

async fn handle(stream: UnixStream, tx: Bus, updates: watch::Sender<Snapshot>) -> Result<()> {
    check_peer(&stream)?;
    let mut reader = BufReader::new(stream);
    let cmd = match timeout(MAX_WAIT, read::<Command>(&mut reader, COMMAND_LIMIT)).await? {
        Ok(cmd) => cmd,
        Err(_) => {
            return write(
                reader.get_mut(),
                &Reply::error("Invalid Clock request"),
                RESPONSE_LIMIT,
            )
            .await
        }
    };
    if matches!(cmd, Command::Subscribe {}) {
        let mut events = updates.subscribe();
        loop {
            let snap = events.borrow_and_update().clone();
            write(reader.get_mut(), &Reply::view(snap), RESPONSE_LIMIT).await?;
            tokio::select! {
                changed=events.changed()=>changed?,
                _=reader.read_u8()=>return Ok(()),
            }
        }
    }
    let (response, answer) = oneshot::channel();
    tx.send(Event::Request(cmd, response))
        .await
        .context("Engine offline")?;
    let packet = timeout(MAX_WAIT, answer).await??;
    write(reader.get_mut(), &packet, RESPONSE_LIMIT).await
}

pub async fn listen(socket: Socket, tx: Bus, updates: watch::Sender<Snapshot>) -> Result<()> {
    let bound = Arc::new(Semaphore::new(40));
    loop {
        let (stream, _) = socket.listener.accept().await?;
        let Ok(slot) = bound.clone().try_acquire_owned() else {
            continue;
        };
        let (tx, updates) = (tx.clone(), updates.clone());
        tokio::spawn(async move {
            let _slot = slot;
            let _ = handle(stream, tx, updates).await;
        });
    }
}

pub async fn connect(command: &Command) -> Result<Reader> {
    let path = storage::socket()?;
    let m = fs::symlink_metadata(&path)?;
    ensure!(
        m.file_type().is_socket() && m.uid() == storage::uid() && m.mode() & 0o777 == 0o600,
        "Unsafe Clock socket"
    );
    let mut stream = timeout(MAX_WAIT, UnixStream::connect(path)).await??;
    check_peer(&stream)?;
    write(&mut stream, command, COMMAND_LIMIT).await?;
    Ok(BufReader::new(stream))
}
pub async fn receive(reader: &mut Reader) -> Result<Snapshot> {
    match read::<Reply>(reader, RESPONSE_LIMIT).await? {
        Reply::View { view } => {
            view.state.validate(view.now)?;
            Ok(*view)
        }
        Reply::Error { message } => anyhow::bail!("{message}"),
    }
}
pub async fn call(command: &Command) -> Result<Snapshot> {
    let mut conn = connect(command).await?;
    timeout(MAX_WAIT, receive(&mut conn)).await?
}
