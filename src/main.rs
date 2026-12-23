#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod logic;

use crate::logic::{
    current_line, fetch_lyrics, matches, parse_lrc, scan, Queue, Repeat, State, Track,
};
use eframe::egui::{self, Color32, RichText};
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink, Source};
use std::{
    fs::File,
    io::BufReader,
    path::PathBuf,
    sync::mpsc::{channel, Receiver},
    time::Duration,
};

const ACCENT: Color32 = Color32::from_rgb(150, 120, 255);

#[derive(Default)]
struct Audio {
    out: Option<(OutputStream, OutputStreamHandle)>,
    sink: Option<Sink>,
    length: Duration,
}

impl Audio {
    fn play(&mut self, t: &Track, volume: f32) -> Result<(), String> {
        self.sink = None;
        if self.out.is_none() {
            self.out =
                Some(OutputStream::try_default().map_err(|e| format!("No audio device: {e}"))?);
        }
        let Some((_, handle)) = &self.out else {
            return Err("No audio device".into());
        };
        let file = File::open(&t.path).map_err(|e| format!("Cannot open {}: {e}", t.title))?;
        let source = Decoder::new(BufReader::new(file))
            .map_err(|e| format!("Cannot play {}: {e}", t.title))?;
        self.length = source
            .total_duration()
            .unwrap_or(Duration::from_secs(t.secs));
        let sink = Sink::try_new(handle).map_err(|e| e.to_string())?;
        sink.set_volume(volume);
        sink.append(source);
        self.sink = Some(sink);
        Ok(())
    }
}

#[derive(PartialEq)]
enum View {
    Library,
    Playlist(String),
    Queue,
    Lyrics,
}

struct App {
    state: State,
    library: Vec<Track>,
    scanning: Option<Receiver<Vec<Track>>>,
    queue: Queue,
    audio: Audio,
    view: View,
    search: String,
    new_list: String,
    lyrics: Vec<(u64, String)>,
    plain: String,
    lyric_rx: Option<Receiver<Option<String>>>,
    last_line: Option<usize>,
    message: String,
}

fn clock(secs: u64) -> String {
    format!("{}:{:02}", secs / 60, secs % 60)
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let mut v = egui::Visuals::dark();
        v.panel_fill = Color32::from_rgb(14, 14, 20);
        v.selection.bg_fill = ACCENT;
        v.hyperlink_color = ACCENT;
        cc.egui_ctx.set_visuals(v);
        let mut app = App {
            state: State::load(),
            library: Vec::new(),
            scanning: None,
            queue: Queue::default(),
            audio: Audio::default(),
            view: View::Library,
            search: String::new(),
            new_list: String::new(),
            lyrics: Vec::new(),
            plain: String::new(),
            lyric_rx: None,
            last_line: None,
            message: String::new(),
        };
        if let Some(folder) = app.state.folder.clone() {
            app.rescan(folder, &cc.egui_ctx);
        }
        app
    }

    fn save(&mut self) {
        if let Err(e) = self.state.save() {
            self.message = format!("Could not save settings: {e}");
        }
    }

    fn rescan(&mut self, folder: PathBuf, ctx: &egui::Context) {
        let (tx, rx) = channel();
        let ctx = ctx.clone();
        std::thread::spawn(move || {
            let _ = tx.send(scan(&folder));
            ctx.request_repaint();
        });
        self.scanning = Some(rx);
    }

    fn volume(&self) -> f32 {
        self.state.volume.unwrap_or(0.8).clamp(0.0, 1.0)
    }

    fn start(&mut self, ctx: &egui::Context) {
        let Some(t) = self.queue.current().cloned() else {
            return;
        };
        self.message = match self.audio.play(&t, self.volume()) {
            Ok(()) => String::new(),
            Err(e) => e,
        };
        self.lyrics.clear();
        self.plain.clear();
        self.last_line = None;
        let (tx, rx) = channel();
        let ctx = ctx.clone();
        std::thread::spawn(move || {
            let _ = tx.send(fetch_lyrics(&t));
            ctx.request_repaint();
        });
        self.lyric_rx = Some(rx);
    }

    fn toggle(&mut self, ctx: &egui::Context) {
        match &self.audio.sink {
            Some(s) if !s.empty() => {
                if s.is_paused() {
                    s.play()
                } else {
                    s.pause()
                }
            }
            _ => {
                if self.queue.current().is_none() {
                    self.queue.set(self.library.clone(), 0);
                }
                self.start(ctx);
            }
        }
    }

    fn poll(&mut self, ctx: &egui::Context) {
        if let Some(found) = self.scanning.as_ref().and_then(|r| r.try_recv().ok()) {
            self.library = found;
            self.scanning = None;
        }
        if let Some(text) = self.lyric_rx.as_ref().and_then(|r| r.try_recv().ok()) {
            if let Some(text) = text {
                self.lyrics = parse_lrc(&text);
                if self.lyrics.is_empty() {
                    self.plain = text;
                }
            }
            self.lyric_rx = None;
        }
        if self.audio.sink.as_ref().is_some_and(|s| s.empty()) {
            self.audio.sink = None;
            if self.queue.next(true) {
                self.start(ctx);
            }
        }
    }

    fn tracks(&mut self, ui: &mut egui::Ui, list: Vec<Track>, playlist: Option<String>) {
        if list.is_empty() {
            ui.label("No songs here yet.");
            return;
        }
        let playing = self.queue.current().map(|t| t.path.clone());
        let names: Vec<String> = self.state.playlists.keys().cloned().collect();
        let (mut play, mut add, mut remove) = (None, None, None);
        egui::ScrollArea::vertical().auto_shrink(false).show_rows(
            ui,
            26.0,
            list.len(),
            |ui, rows| {
                for i in rows {
                    let t = &list[i];
                    ui.horizontal(|ui| {
                        let on = playing.as_ref() == Some(&t.path);
                        let label = if t.artist.is_empty() {
                            t.title.clone()
                        } else {
                            format!("{}  ·  {}", t.title, t.artist)
                        };
                        if ui.selectable_label(on, label).clicked() {
                            play = Some(i);
                        }
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.weak(clock(t.secs));
                            if playlist.is_some() {
                                if ui.small_button("Remove").clicked() {
                                    remove = Some(t.path.clone());
                                }
                            } else if !names.is_empty() {
                                ui.menu_button("+", |ui| {
                                    for n in &names {
                                        if ui.button(n).clicked() {
                                            add = Some((n.clone(), t.path.clone()));
                                            ui.close_menu();
                                        }
                                    }
                                });
                            }
                        });
                    });
                }
            },
        );
        if let Some(i) = play {
            let ctx = ui.ctx().clone();
            self.queue.set(list, i);
            self.start(&ctx);
        }
        if let Some((name, path)) = add {
            let l = self.state.playlists.entry(name).or_default();
            if !l.contains(&path) {
                l.push(path);
            }
            self.save();
        }
        if let (Some(name), Some(path)) = (playlist, remove) {
            if let Some(l) = self.state.playlists.get_mut(&name) {
                l.retain(|p| p != &path);
            }
            self.save();
        }
    }

    fn lyrics_view(&mut self, ui: &mut egui::Ui) {
        if self.lyric_rx.is_some() {
            ui.spinner();
            return;
        }
        if self.lyrics.is_empty() {
            let text = if self.plain.is_empty() {
                "No lyrics found."
            } else {
                &self.plain
            };
            egui::ScrollArea::vertical()
                .auto_shrink(false)
                .show(ui, |ui| {
                    ui.label(text);
                });
            return;
        }
        let ms = self
            .audio
            .sink
            .as_ref()
            .map_or(0, |s| s.get_pos().as_millis() as u64);
        let now = current_line(&self.lyrics, ms);
        let moved = now != self.last_line;
        self.last_line = now;
        egui::ScrollArea::vertical()
            .auto_shrink(false)
            .show(ui, |ui| {
                for (i, (_, line)) in self.lyrics.iter().enumerate() {
                    let on = Some(i) == now;
                    let glow =
                        ui.ctx()
                            .animate_bool_with_time(egui::Id::new(("lyric", i)), on, 0.35);
                    let color = Color32::GRAY.lerp_to_gamma(ACCENT, glow);
                    let r = ui.label(RichText::new(line).size(17.0 + 7.0 * glow).color(color));
                    if on && moved {
                        r.scroll_to_me(Some(egui::Align::Center));
                    }
                    ui.add_space(6.0);
                }
            });
    }

    fn player_bar(&mut self, ui: &mut egui::Ui) {
        let ctx = ui.ctx().clone();
        let playing = self
            .audio
            .sink
            .as_ref()
            .is_some_and(|s| !s.is_paused() && !s.empty());
        ui.add_space(6.0);
        ui.horizontal(|ui| {
            // Animated bars while music plays.
            let (rect, _) = ui.allocate_exact_size(egui::vec2(28.0, 22.0), egui::Sense::hover());
            let time = ui.input(|i| i.time) as f32;
            for k in 0..4 {
                let h = if playing {
                    6.0 + 14.0 * (time * (4.0 + k as f32) + k as f32).sin().abs()
                } else {
                    4.0
                };
                let x = rect.left() + k as f32 * 7.0;
                ui.painter().rect_filled(
                    egui::Rect::from_min_max(
                        egui::pos2(x, rect.bottom() - h),
                        egui::pos2(x + 5.0, rect.bottom()),
                    ),
                    2.0,
                    ACCENT,
                );
            }
            match self.queue.current() {
                Some(t) => {
                    ui.strong(&t.title);
                    ui.weak(&t.artist);
                }
                None => {
                    ui.weak("Nothing playing");
                }
            }
        });
        let length = self.audio.length.as_secs_f32().max(1.0);
        let mut at = self
            .audio
            .sink
            .as_ref()
            .map_or(0.0, |s| s.get_pos().as_secs_f32())
            .min(length);
        ui.horizontal(|ui| {
            ui.label(clock(at as u64));
            ui.spacing_mut().slider_width = (ui.available_width() - 60.0).max(80.0);
            if ui
                .add(egui::Slider::new(&mut at, 0.0..=length).show_value(false))
                .changed()
            {
                if let Some(s) = &self.audio.sink {
                    if s.try_seek(Duration::from_secs_f32(at)).is_err() {
                        self.message = "This file does not support seeking.".into();
                    }
                }
            }
            ui.label(clock(length as u64));
        });
        ui.horizontal(|ui| {
            if ui.button("⏮").clicked() {
                self.queue.prev();
                self.start(&ctx);
            }
            if ui
                .button(if playing { "⏸ Pause" } else { "▶ Play" })
                .clicked()
            {
                self.toggle(&ctx);
            }
            if ui.button("⏭").clicked() && self.queue.next(false) {
                self.start(&ctx);
            }
            ui.toggle_value(&mut self.queue.shuffle, "Shuffle");
            let label = match self.queue.repeat {
                Repeat::Off => "Repeat: off",
                Repeat::All => "Repeat: all",
                Repeat::One => "Repeat: one",
            };
            if ui.button(label).clicked() {
                self.queue.repeat = match self.queue.repeat {
                    Repeat::Off => Repeat::All,
                    Repeat::All => Repeat::One,
                    Repeat::One => Repeat::Off,
                };
            }
            let mut vol = self.volume();
            ui.label("Volume");
            let r = ui.add(egui::Slider::new(&mut vol, 0.0..=1.0).show_value(false));
            if r.changed() {
                self.state.volume = Some(vol);
                if let Some(s) = &self.audio.sink {
                    s.set_volume(vol);
                }
            }
            if r.drag_stopped() {
                self.save();
            }
        });
        if !self.message.is_empty() {
            ui.colored_label(Color32::LIGHT_RED, &self.message);
        }
        ui.add_space(4.0);
        if playing {
            ctx.request_repaint_after(Duration::from_millis(33));
        }
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _: &mut eframe::Frame) {
        self.poll(ctx);
        // Wake up regularly so the next song starts even while the window is idle.
        ctx.request_repaint_after(Duration::from_millis(500));
        if !ctx.wants_keyboard_input() && ctx.input(|i| i.key_pressed(egui::Key::Space)) {
            self.toggle(ctx);
        }
        egui::TopBottomPanel::bottom("player").show(ctx, |ui| self.player_bar(ui));
        egui::SidePanel::left("nav")
            .default_width(180.0)
            .show(ctx, |ui| {
                ui.add_space(8.0);
                ui.heading(RichText::new("Cadence").color(ACCENT));
                ui.add_space(8.0);
                ui.selectable_value(&mut self.view, View::Library, "Library");
                ui.selectable_value(&mut self.view, View::Queue, "Queue");
                ui.selectable_value(&mut self.view, View::Lyrics, "Lyrics");
                if ui.button("Open music folder…").clicked() {
                    if let Some(folder) = rfd::FileDialog::new().pick_folder() {
                        self.state.folder = Some(folder.clone());
                        self.save();
                        self.rescan(folder, ctx);
                    }
                }
                ui.separator();
                ui.weak("Playlists");
                for name in self.state.playlists.keys().cloned().collect::<Vec<_>>() {
                    ui.selectable_value(&mut self.view, View::Playlist(name.clone()), name);
                }
                let typed = ui
                    .add(egui::TextEdit::singleline(&mut self.new_list).hint_text("New playlist"));
                let enter = typed.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if (ui.button("Create").clicked() || enter) && !self.new_list.trim().is_empty() {
                    let name = self.new_list.trim().to_string();
                    self.state.playlists.entry(name.clone()).or_default();
                    self.new_list.clear();
                    self.view = View::Playlist(name);
                    self.save();
                }
            });
        egui::CentralPanel::default().show(ctx, |ui| {
            let key = match &self.view {
                View::Library => "library".to_string(),
                View::Queue => "queue".into(),
                View::Lyrics => "lyrics".into(),
                View::Playlist(n) => format!("list {n}"),
            };
            // Fade each page in when it is opened.
            let changed = ui.data_mut(|d| {
                let old: Option<String> = d.get_temp(egui::Id::new("page"));
                d.insert_temp(egui::Id::new("page"), key.clone());
                old.as_ref() != Some(&key)
            });
            let fade = egui::Id::new(("fade", &key));
            if changed {
                ctx.animate_bool_with_time(fade, false, 0.0);
            }
            ui.multiply_opacity(ctx.animate_bool_with_time(fade, true, 0.3));
            match &self.view {
                View::Library => {
                    ui.add(
                        egui::TextEdit::singleline(&mut self.search)
                            .hint_text("Search songs, artists, albums")
                            .desired_width(f32::INFINITY),
                    );
                    if self.scanning.is_some() {
                        ui.spinner();
                    } else if self.library.is_empty() {
                        ui.label("Open a music folder to begin.");
                    } else {
                        let list = self
                            .library
                            .iter()
                            .filter(|t| matches(t, &self.search))
                            .cloned()
                            .collect();
                        self.tracks(ui, list, None);
                    }
                }
                View::Playlist(name) => {
                    let name = name.clone();
                    ui.horizontal(|ui| {
                        ui.heading(&name);
                        if ui.button("Delete playlist").clicked() {
                            self.state.playlists.remove(&name);
                            self.view = View::Library;
                            self.save();
                        }
                    });
                    let paths = self.state.playlists.get(&name).cloned().unwrap_or_default();
                    let list = paths
                        .iter()
                        .filter_map(|p| self.library.iter().find(|t| &t.path == p).cloned())
                        .collect();
                    self.tracks(ui, list, Some(name));
                }
                View::Queue => {
                    let list = self.queue.items.clone();
                    self.tracks(ui, list, None);
                }
                View::Lyrics => self.lyrics_view(ui),
            }
        });
    }
}

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([960.0, 640.0])
            .with_min_inner_size([640.0, 420.0]),
        ..Default::default()
    };
    eframe::run_native(
        "Cadence",
        options,
        Box::new(|cc| Ok(Box::new(App::new(cc)))),
    )
}
