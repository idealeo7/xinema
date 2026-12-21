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
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Fullscreen, WindowBuilder},
};
use wry::{http::Response, NewWindowResponse, WebViewBuilder};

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

    // Shared so the page's F11 message can change the window from the WebView callback.
    let window = std::sync::Arc::new(window);
    let ipc_window = window.clone();

    let webview = WebViewBuilder::new()
        .with_custom_protocol("xlunar".into(), |_id, req| serve(req.uri().path()))
        // Top-level navigation only to the app and allowed stream hosts (blocks ad redirects).
        .with_navigation_handler(move |url| nav_filter.allows_navigation(&url))
        // No popups or window.open at all.
        .with_new_window_req_handler(|_url, _features| NewWindowResponse::Deny)
        // The page sends "fullscreen" on F11. WebView2 holds keyboard focus, so the window never gets the key itself.
        .with_ipc_handler(move |req| {
            if req.body().as_str() == "fullscreen" {
                toggle_fullscreen(&ipc_window);
            }
        })
        .with_url("xlunar://localhost/index.html")
        .build(&*window)?;

    // Stop every sub-request (scripts, iframes, images, XHR) that goes to a blocked host.
    start_blocker(&webview, filter);

    let _webview = webview;
    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}

fn toggle_fullscreen(window: &tao::window::Window) {
    if window.fullscreen().is_some() {
        window.set_fullscreen(None);
    } else {
        window.set_fullscreen(Some(Fullscreen::Borderless(None)));
    }
}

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
