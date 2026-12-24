//! Host-based blocking shared by the Windows build.
//!
//! Rules: a request is blocked when its host (or a parent domain) is on a block list, unless the host
//! is on the allow list. The allow list always wins, so the stream servers keep working.

use std::sync::Arc;

#[derive(Clone)]
pub struct Filter {
    block: Arc<Vec<String>>,
    allow: Arc<Vec<String>>,
}

fn parse(list: &str) -> Vec<String> {
    list.lines()
        .map(|l| l.trim().to_ascii_lowercase())
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect()
}

/// Host part of an absolute URL, lower-cased. None for URLs without a host.
pub fn host_of(url: &str) -> Option<String> {
    let rest = url.split_once("://")?.1;
    let authority = rest.split(|c| c == '/' || c == '?' || c == '#').next()?;
    let host = authority.rsplit('@').next()?.split(':').next()?;
    if host.is_empty() {
        None
    } else {
        Some(host.to_ascii_lowercase())
    }
}

fn matches(host: &str, domain: &str) -> bool {
    if host == domain {
        return true;
    }
    host.strip_suffix(domain)
        .map(|prefix| prefix.ends_with('.'))
        .unwrap_or(false)
}

impl Filter {
    /// `block_lists` are block-list texts (one host per line, `#` for comments). `allow` is the allow-list text.
    pub fn new(block_lists: &[&str], allow: &str) -> Self {
        let block = block_lists.iter().flat_map(|l| parse(l)).collect();
        Filter {
            block: Arc::new(block),
            allow: Arc::new(parse(allow)),
        }
    }

    pub fn is_allowed_host(&self, host: &str) -> bool {
        self.allow.iter().any(|d| matches(host, d))
    }

    /// True if a request to `url` should be stopped.
    pub fn blocks(&self, url: &str) -> bool {
        let Some(host) = host_of(url) else {
            return false;
        };
        if self.is_allowed_host(&host) {
            return false;
        }
        self.block.iter().any(|d| matches(&host, d))
    }

    /// True if the top-level page may navigate to `url`. The app itself and allowed stream hosts are fine;
    /// anything else (ad redirects, unknown sites) stays where it is.
    pub fn allows_navigation(&self, url: &str) -> bool {
        if url.starts_with("xlunar:")
            || url.starts_with("http://xlunar.localhost")
            || url.starts_with("about:")
        {
            return true;
        }
        match host_of(url) {
            Some(host) => self.is_allowed_host(&host) && !self.blocks(url),
            None => false,
        }
    }
}
