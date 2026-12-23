//! Pure logic: tracks, library scan, lyrics, play queue and saved state.
use lofty::{file::AudioFile, file::TaggedFileExt, tag::Accessor};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
pub struct Track {
    pub path: PathBuf,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub secs: u64,
}

const AUDIO: [&str; 7] = ["mp3", "flac", "wav", "ogg", "m4a", "aac", "mp4"];

pub fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| AUDIO.iter().any(|a| e.eq_ignore_ascii_case(a)))
}

pub fn read_track(path: &Path) -> Track {
    let mut t = Track {
        path: path.to_path_buf(),
        title: path
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default(),
        ..Default::default()
    };
    if let Ok(f) = lofty::read_from_path(path) {
        t.secs = f.properties().duration().as_secs();
        if let Some(tag) = f.primary_tag().or_else(|| f.first_tag()) {
            if let Some(v) = tag.title().filter(|v| !v.trim().is_empty()) {
                t.title = v.into_owned();
            }
            t.artist = tag.artist().map(|v| v.into_owned()).unwrap_or_default();
            t.album = tag.album().map(|v| v.into_owned()).unwrap_or_default();
        }
    }
    t
}

pub fn scan(dir: &Path) -> Vec<Track> {
    let mut out: Vec<Track> = walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file() && is_audio(e.path()))
        .map(|e| read_track(e.path()))
        .collect();
    out.sort_by_key(|t| {
        (
            t.artist.to_lowercase(),
            t.album.to_lowercase(),
            t.path.clone(),
        )
    });
    out
}

pub fn matches(t: &Track, query: &str) -> bool {
    let hay = format!("{} {} {}", t.title, t.artist, t.album).to_lowercase();
    query
        .to_lowercase()
        .split_whitespace()
        .all(|w| hay.contains(w))
}

/// Parses LRC text into (milliseconds, line), sorted by time.
pub fn parse_lrc(text: &str) -> Vec<(u64, String)> {
    let mut out = Vec::new();
    for line in text.lines() {
        let mut rest = line.trim();
        let mut stamps = Vec::new();
        while let Some(body) = rest.strip_prefix('[') {
            let Some((tag, after)) = body.split_once(']') else {
                break;
            };
            let Some(ms) = parse_stamp(tag) else { break };
            stamps.push(ms);
            rest = after;
        }
        for ms in stamps {
            out.push((ms, rest.trim().to_string()));
        }
    }
    out.sort_by_key(|l| l.0);
    out
}

fn parse_stamp(tag: &str) -> Option<u64> {
    let (m, s) = tag.split_once(':')?;
    let m: u64 = m.trim().parse().ok()?;
    let s: f64 = s.trim().parse().ok()?;
    if !(0.0..60.0).contains(&s) || m > 10_000 {
        return None;
    }
    Some(m * 60_000 + (s * 1000.0).round() as u64)
}

/// Index of the lyric line being sung at `ms`.
pub fn current_line(lines: &[(u64, String)], ms: u64) -> Option<usize> {
    lines.partition_point(|l| l.0 <= ms).checked_sub(1)
}

#[derive(Default, Clone, Copy, PartialEq, Debug)]
pub enum Repeat {
    #[default]
    Off,
    All,
    One,
}

#[derive(Default)]
pub struct Queue {
    pub items: Vec<Track>,
    pub pos: usize,
    pub shuffle: bool,
    pub repeat: Repeat,
    seed: u64,
}

impl Queue {
    pub fn set(&mut self, items: Vec<Track>, pos: usize) {
        self.pos = pos.min(items.len().saturating_sub(1));
        self.items = items;
    }
    pub fn current(&self) -> Option<&Track> {
        self.items.get(self.pos)
    }
    fn random(&mut self, n: usize) -> usize {
        if self.seed == 0 {
            self.seed = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos() as u64)
                .unwrap_or(1)
                | 1;
        }
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 7;
        self.seed ^= self.seed << 17;
        (self.seed % n as u64) as usize
    }
    /// Moves forward. `auto` means the track ended by itself. Returns false when playback should stop.
    pub fn next(&mut self, auto: bool) -> bool {
        let n = self.items.len();
        if n == 0 {
            return false;
        }
        if auto && self.repeat == Repeat::One {
            return true;
        }
        if self.shuffle && n > 1 {
            let step = 1 + self.random(n - 1);
            self.pos = (self.pos + step) % n;
        } else if self.pos + 1 < n {
            self.pos += 1;
        } else if self.repeat == Repeat::All || !auto {
            self.pos = 0;
        } else {
            return false;
        }
        true
    }
    pub fn prev(&mut self) {
        if !self.items.is_empty() {
            self.pos = (self.pos + self.items.len() - 1) % self.items.len();
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
pub struct State {
    pub folder: Option<PathBuf>,
    pub volume: Option<f32>,
    pub playlists: BTreeMap<String, Vec<PathBuf>>,
}

fn state_file() -> Option<PathBuf> {
    let base = std::env::var_os("APPDATA").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(base).join("Cadence").join("state.json"))
}

impl State {
    pub fn load() -> Self {
        state_file()
            .and_then(|p| std::fs::read(p).ok())
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }
    /// Writes to a temporary file first so a crash cannot leave a half-written file.
    pub fn save(&self) -> std::io::Result<()> {
        let Some(path) = state_file() else {
            return Ok(());
        };
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(self)?)?;
        std::fs::rename(tmp, path)
    }
}

/// Lyrics from a .lrc file beside the song, otherwise from LRCLIB.
pub fn fetch_lyrics(t: &Track) -> Option<String> {
    if let Ok(text) = std::fs::read_to_string(t.path.with_extension("lrc")) {
        return Some(text);
    }
    if t.artist.is_empty() {
        return None;
    }
    let body: serde_json::Value = ureq::get("https://lrclib.net/api/get")
        .timeout(std::time::Duration::from_secs(10))
        .set("User-Agent", "Cadence/0.1")
        .query("track_name", &t.title)
        .query("artist_name", &t.artist)
        .call()
        .ok()?
        .into_json()
        .ok()?;
    body["syncedLyrics"]
        .as_str()
        .or_else(|| body["plainLyrics"].as_str())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn queue(n: usize) -> Queue {
        let mut q = Queue::default();
        q.set(vec![Track::default(); n], 0);
        q
    }

    #[test]
    fn lrc_is_parsed_sorted_and_tolerant() {
        let l = parse_lrc("[ar:x]\n[00:10.50]b\n[00:01.00][00:20]a\nplain\n[bad]");
        assert_eq!(
            l,
            vec![(1000, "a".into()), (10500, "b".into()), (20000, "a".into())]
        );
        assert_eq!(current_line(&l, 0), None);
        assert_eq!(current_line(&l, 10500), Some(1));
        assert_eq!(current_line(&l, 99999), Some(2));
    }

    #[test]
    fn queue_follows_repeat_modes() {
        let mut q = queue(2);
        assert!(q.next(true));
        assert!(!q.next(true));
        q.repeat = Repeat::All;
        assert!(q.next(true));
        assert_eq!(q.pos, 0);
        q.repeat = Repeat::One;
        assert!(q.next(true));
        assert_eq!(q.pos, 0);
        q.prev();
        assert_eq!(q.pos, 1);
    }

    #[test]
    fn shuffle_never_repeats_the_same_song_and_empty_is_safe() {
        let mut q = queue(5);
        q.shuffle = true;
        for _ in 0..200 {
            let before = q.pos;
            assert!(q.next(false));
            assert_ne!(before, q.pos);
            assert!(q.pos < 5);
        }
        assert!(!queue(0).next(false));
        queue(0).prev();
    }

    #[test]
    fn search_and_file_types() {
        let t = Track {
            title: "Blue Sky".into(),
            artist: "Ann".into(),
            ..Default::default()
        };
        assert!(matches(&t, "sky ann"));
        assert!(!matches(&t, "red"));
        assert!(is_audio(Path::new("a.FLAC")));
        assert!(!is_audio(Path::new("a.txt")));
    }
}
