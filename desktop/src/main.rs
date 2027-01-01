//! Xinema desktop build: the web app in a native window (WebView2 on Windows).
//! The web files are compiled into the .exe and served from a custom `xlunar://` scheme,
//! so the app works offline for its own files; streams still load from their providers.

#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod adblock;

use adblock::Filter;
use include_dir::{include_dir, Dir};
use std::borrow::Cow;
use std::time::{Duration, Instant};
use tao::{
    dpi::LogicalSize,
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Fullscreen, WindowBuilder},
};
use wry::{http::Response, NewWindowResponse, WebContext, WebViewBuilder};

static WEB: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../web/public");

// Shared lists (also used by the APK) plus the strict-only Windows list. The allow-list wins over both.
const AD_HOSTS: &str = include_str!("../../web/adblock/adblock-hosts.txt");
const STRICT_HOSTS: &str = include_str!("../strict-hosts.txt");
const ALLOW_HOSTS: &str = include_str!("../../web/adblock/adblock-allow.txt");

fn serve(path: &str) -> Response<Cow<'static, [u8]>> {
    let rel = path.trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };
    match WEB.get_file(rel) {
        Some(file) => {
            let mime = mime_guess::from_path(rel).first_or_octet_stream();
            Response::builder()
                .status(200)
                .header("Content-Type", mime.as_ref())
                .body(Cow::Borrowed(file.contents()))
                .unwrap()
        }
        None => Response::builder()
            .status(404)
            .body(Cow::Borrowed(&b"Not found"[..]))
            .unwrap(),
    }
}

fn main() -> wry::Result<()> {
    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("Xinema")
        .with_inner_size(LogicalSize::new(1280.0, 800.0))
        .with_min_inner_size(LogicalSize::new(360.0, 640.0))
        .build(&event_loop)
        .expect("failed to create window");

    let filter = Filter::new(&[AD_HOSTS, STRICT_HOSTS], ALLOW_HOSTS);
    let nav_filter = filter.clone();

    // Shared so the F11 handler can change the window from the WebView callback.
    let window = std::sync::Arc::new(window);
    let key_window = window.clone();

    // WebView2 keeps its data beside the exe by default. An installed copy sits in Program Files, which is
    // read-only for normal users, so the app failed on launch. Keep the data in the user's own folder.
    let data_dir =
        std::env::var_os("LOCALAPPDATA").map(|p| std::path::PathBuf::from(p).join("Xinema"));
    let mut web_context = WebContext::new(data_dir);

    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_custom_protocol("xlunar".into(), |_id, req| serve(req.uri().path()))
        // Top-level navigation only to the app and allowed stream hosts (blocks ad redirects).
        .with_navigation_handler(move |url| nav_filter.allows_navigation(&url))
        // No popups. Only our own download and profile links open, in the default browser.
        .with_new_window_req_handler(|url, _features| {
            if EXTERNAL.iter().any(|prefix| url.starts_with(prefix)) {
                open_external(&url);
            }
            NewWindowResponse::Deny
        })
        .with_url("xlunar://localhost/index.html")
        .build(&*window)?;

    // Stop every sub-request (scripts, iframes, images, XHR) that goes to a blocked host.
    start_blocker(&webview, filter);
    start_f11(&webview, key_window);

    // Closing: let the page play its short exit (see splash.js), then quit. A second close quits at once.
    let mut closing: Option<Instant> = None;
    event_loop.run(move |event, _, control_flow| {
        *control_flow = closing.map_or(ControlFlow::Wait, ControlFlow::WaitUntil);
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if closing.is_some() {
                    *control_flow = ControlFlow::Exit;
                } else {
                    let _ = webview.evaluate_script("window.xlClosing&&window.xlClosing()");
                    let end = Instant::now() + Duration::from_millis(420);
                    closing = Some(end);
                    *control_flow = ControlFlow::WaitUntil(end);
                }
            }
            Event::NewEvents(StartCause::ResumeTimeReached { .. }) if closing.is_some() => {
                *control_flow = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}

const EXTERNAL: [&str; 6] = [
    "https://archive.org/download/",
    "https://github.com/idealeo7/x-lunar",
    "https://github.com/idealeo7/xinema/releases/",
    "https://github.com/idealeo7/x-lunar/issues/",
    "https://github.com/idealeo7/x-lunar/releases/",
    "https://www.instagram.com/haisam.munir",
];

fn open_external(url: &str) {
    #[cfg(windows)]
    let _ = std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn();
    #[cfg(not(windows))]
    let _ = url;
}

fn toggle_fullscreen(window: &tao::window::Window) {
    if window.fullscreen().is_some() {
        window.set_fullscreen(None);
    } else {
        window.set_fullscreen(Some(Fullscreen::Borderless(None)));
    }
}

/// F11 is read from WebView2 itself, so it also works while a stream's own frame has keyboard focus.
#[cfg(windows)]
fn start_f11(webview: &wry::WebView, window: std::sync::Arc<tao::window::Window>) {
    use webview2_com::{
        AcceleratorKeyPressedEventHandler,
        Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
            COREWEBVIEW2_PHYSICAL_KEY_STATUS,
        },
    };
    use wry::WebViewExtWindows;
    const VK_F11: u32 = 0x7A;

    let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else {
            return Ok(());
        };
        unsafe {
            let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
            args.KeyEventKind(&mut kind)?;
            let mut key = 0u32;
            args.VirtualKey(&mut key)?;
            if key == VK_F11 && kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN {
                let mut status = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
                args.PhysicalKeyStatus(&mut status)?;
                // Holding the key down must not flicker in and out.
                if !status.WasKeyDown.as_bool() {
                    toggle_fullscreen(&window);
                }
                args.SetHandled(true)?;
            }
        }
        Ok(())
    }));
    let mut token: i64 = 0;
    if let Err(e) = unsafe {
        webview
            .controller()
            .add_AcceleratorKeyPressed(&handler, &mut token)
    } {
        eprintln!("F11 could not be set up: {e}");
    }
}

#[cfg(not(windows))]
fn start_f11(_webview: &wry::WebView, _window: std::sync::Arc<tao::window::Window>) {}

#[cfg(windows)]
fn start_blocker(webview: &wry::WebView, filter: adblock::Filter) {
    if let Err(e) = winblock::install(webview, filter) {
        eprintln!("ad blocking could not start: {e}");
    }
}

#[cfg(not(windows))]
fn start_blocker(_webview: &wry::WebView, _filter: adblock::Filter) {}

#[cfg(windows)]
mod winblock {
    use super::adblock::Filter;
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        WebResourceRequestedEventHandler,
    };
    use windows::core::HSTRING;
    use wry::{WebView, WebViewExtWindows};

    /// Subscribe to WebView2's request events and answer blocked URLs with a 403.
    pub fn install(webview: &WebView, filter: Filter) -> windows::core::Result<()> {
        unsafe {
            let core = webview.webview();
            let env = webview.environment();
            core.AddWebResourceRequestedFilter(
                &HSTRING::from("*"),
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            )?;
            let mut token: i64 = 0;
            core.add_WebResourceRequested(
                &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let request = args.Request()?;
                    let mut uri = windows::core::PWSTR::null();
                    request.Uri(&mut uri)?;
                    let url = webview2_com::take_pwstr(uri);
                    if filter.blocks(&url) {
                        let response = env.CreateWebResourceResponse(
                            None,
                            403,
                            &HSTRING::from("Blocked by Xinema"),
                            &HSTRING::from("Content-Type: text/plain"),
                        )?;
                        args.SetResponse(&response)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
        }
        Ok(())
    }
}
