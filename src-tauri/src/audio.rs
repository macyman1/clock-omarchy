//! Original additive synthesis. Audio is raw mono PCM streamed to PipeWire.
use crate::{
    ipc::{Bus, Event},
    model::{Alert, Sound},
};
use anyhow::{Context, Result};
use std::{f64::consts::TAU, process::Stdio, time::Duration};
use tokio::{io::AsyncWriteExt, process::Command, task::JoinHandle};

const RATE: usize = 48_000;
const PERIOD: usize = RATE * 3;

fn notes(sound: Sound) -> &'static [(f64, f64)] {
    match sound {
        Sound::Chime => &[(0., 523.25), (0.28, 659.25), (0.57, 783.99)],
        Sound::Ripple => &[(0., 880.), (0.21, 659.25), (0.43, 523.25), (0.72, 659.25)],
        Sound::Horizon => &[(0., 293.66), (0.16, 440.), (0.68, 587.33)],
        Sound::Beacon => &[(0., 740.), (0.23, 740.), (0.83, 987.77), (1.06, 987.77)],
        Sound::Silent => &[],
    }
}

fn cycle(sound: Sound) -> Vec<i16> {
    let mut pcm = vec![0.; PERIOD];
    for &(start, hz) in notes(sound) {
        let offset = (start * RATE as f64) as usize;
        let tail = if sound == Sound::Beacon { 0.52 } else { 1.6 };
        for (i, v) in pcm[offset..]
            .iter_mut()
            .take((tail * RATE as f64) as usize)
            .enumerate()
        {
            let t = i as f64 / RATE as f64;
            let p = TAU * hz * t;
            let bell = p.sin() + 0.23 * (2.003 * p).sin() + 0.07 * (3.99 * p).sin();
            let envelope =
                (1. - (-t * 80.).exp()) * (-5.5 * t / tail).exp() * ((tail - t) * 24.).min(1.);
            *v += 0.3 * bell * envelope;
        }
    }
    pcm.into_iter()
        .map(|a| (a.clamp(-0.85, 0.85) * 32767.) as i16)
        .collect()
}

async fn play(pcm: &[i16], preview: bool) -> Result<()> {
    let mut child = Command::new("/usr/bin/pw-play")
        .args([
            "--raw",
            "--channels",
            "1",
            "--rate",
            "48000",
            "--format",
            "s16",
            "--media-role",
            "Notification",
            "--latency",
            "50ms",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .context("Cannot launch pw-play")?;
    let mut pipe = child.stdin.take().context("Missing audio stream")?;
    let mut buf = Vec::with_capacity(4096);
    let mut index = 0usize;
    loop {
        for block in pcm.chunks(2048) {
            buf.clear();
            for &sample in block {
                let progress = (index as f64 / (RATE * 8) as f64).min(1.);
                let gain = if preview {
                    0.43
                } else {
                    0.12 + progress * 0.88
                };
                buf.extend_from_slice(&((sample as f64 * gain) as i16).to_le_bytes());
                index += 1;
            }
            pipe.write_all(&buf).await?;
        }
        if preview {
            break;
        }
    }
    drop(pipe);
    anyhow::ensure!(child.wait().await?.success(), "PipeWire refused playback");
    Ok(())
}

#[derive(Default)]
pub struct Player {
    current: Option<(u64, Sound)>,
    task: Option<JoinHandle<()>>,
}
impl Player {
    fn stop(&mut self) {
        if let Some(task) = self.task.take() {
            task.abort()
        }
    }
    pub fn preview(&mut self, sound: Sound, bus: &Bus) {
        if self.current.is_none() {
            self.start(sound, true, bus.clone());
        }
    }
    pub fn sync(&mut self, alerts: &[Alert], bus: &Bus) {
        let next = alerts
            .iter()
            .find(|a| a.sound != Sound::Silent)
            .map(|a| (a.id, a.sound));
        if self.current == next {
            return;
        }
        self.current = next;
        self.start(next.map_or(Sound::Silent, |(_, s)| s), false, bus.clone());
    }
    fn start(&mut self, sound: Sound, preview: bool, bus: Bus) {
        self.stop();
        if sound == Sound::Silent {
            return;
        }
        self.task = Some(tokio::spawn(async move {
            let Ok(pcm) = tokio::task::spawn_blocking(move || cycle(sound)).await else {
                return;
            };
            let mut warned = false;
            loop {
                match play(&pcm, preview).await {
                    Ok(()) => break,
                    Err(e) => {
                        eprintln!("Clock audio: {e:#}");
                        if !warned {
                            let _ = bus
                                .send(Event::Warning(
                                    "Sound unavailable. Check PipeWire and pw-play.".into(),
                                ))
                                .await;
                            warned = true;
                        }
                        if preview {
                            break;
                        }
                        tokio::time::sleep(Duration::from_secs(4)).await;
                    }
                }
            }
        }));
    }
}
impl Drop for Player {
    fn drop(&mut self) {
        self.stop()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tones_have_fade_in_silence_at_end_and_headroom() {
        for s in [Sound::Chime, Sound::Ripple, Sound::Horizon, Sound::Beacon] {
            let pcm = cycle(s);
            assert_eq!(pcm[0], 0);
            assert!(pcm.iter().all(|v| v.unsigned_abs() < 28_000));
            assert!(pcm.iter().any(|v| v.unsigned_abs() > 5000));
            assert!(pcm[PERIOD - 4800..].iter().all(|&v| v == 0));
        }
        assert!(cycle(Sound::Silent).iter().all(|&v| v == 0));
    }
}
