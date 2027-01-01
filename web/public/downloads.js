/* Legal direct downloads for explicitly public-domain / Creative Commons media.
   Unlike playback embeds, this never scrapes third-party mirror hosts. */
(() => {
  "use strict";
  const IA = "https://archive.org";
  const searchCache = new Map();
  const metaCache = new Map();

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }
  function scalar(value) {
    return Array.isArray(value) ? String(value[0] || "") : String(value || "");
  }
  function isOpenLicense(value) {
    const license = scalar(value).trim().toLowerCase();
    return /creativecommons\.org\/publicdomain\/(?:zero|mark)\/1\.0(?:\/|$)/i.test(license) ||
      /creativecommons\.org\/licenses\/(?:by|by-sa|by-nd|by-nc|by-nc-sa|by-nc-nd)\/(?:1\.0|2\.0|2\.5|3\.0|4\.0)(?:\/|$)/i.test(license);
  }
  function normalizeTitle(value) {
    return String(value || "")
      .replace(/\(\s*\d{4}\s*\)/g, " ")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  }
  function formatBytes(value) {
    const bytes = Number(value) || 0;
    if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + " GB";
    if (bytes >= 1e6) return Math.round(bytes / 1e6) + " MB";
    if (bytes >= 1e3) return Math.round(bytes / 1e3) + " KB";
    return "";
  }
  function fileUrl(identifier, name) {
    const encodedName = String(name || "").split("/").map(encodeURIComponent).join("/");
    return IA + "/download/" + encodeURIComponent(identifier) + "/" + encodedName;
  }
  async function getJSON(url, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 10000);
    try {
      const response = await fetch(url, {
        method: "GET", signal: ctl.signal, cache: "no-store",
        credentials: "omit", mode: "cors", referrerPolicy: "no-referrer"
      });
      if (!response.ok) throw new Error("Source returned HTTP " + response.status);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  async function metadata(identifier) {
    if (!metaCache.has(identifier)) {
      const work = getJSON(IA + "/metadata/" + encodeURIComponent(identifier), 10000)
        .catch(error => { metaCache.delete(identifier); throw error; });
      metaCache.set(identifier, work);
    }
    return metaCache.get(identifier);
  }
  function videoFiles(item) {
    const files = Array.isArray(item.files) ? item.files : [];
    const allowed = /\.(?:mp4|m4v|webm|ogv|mkv|mov|avi|mpg|mpeg)$/i;
    return files.filter(file => {
      const name = String(file.name || "");
      const size = Number(file.size) || 0;
      return name && allowed.test(name) && file.private !== true && file.private !== "true" &&
        !/sample|trailer|preview|teaser|thumbnail|poster/i.test(name) &&
        (!size || size >= 5 * 1024 * 1024);
    }).sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0)).slice(0, 5);
  }
  async function findDownloads(options) {
    const title = String(options.queryTitle || options.title || "").trim();
    const year = parseInt(options.year, 10) || 0;
    if (title.length < 2) return [];
    const cacheKey = normalizeTitle(title) + ":" + year;
    if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

    const work = (async () => {
      const words = title.normalize("NFKD").replace(/\p{M}/gu, "").match(/[a-z0-9]+/gi) || [];
      if (!words.length) return [];
      const query = "mediatype:(movies) AND title:(" + words.join(" AND ") + ") AND -access-restricted-item:true";
      const url = new URL(IA + "/advancedsearch.php");
      url.searchParams.set("q", query);
      ["identifier", "title", "year", "downloads"].forEach(field => url.searchParams.append("fl[]", field));
      url.searchParams.set("rows", "60");
      url.searchParams.append("sort[]", "downloads desc");
      url.searchParams.set("output", "json");
      const response = await getJSON(url.toString(), 12000);
      const docs = response && response.response && Array.isArray(response.response.docs)
        ? response.response.docs : [];
      const want = normalizeTitle(title);
      const candidates = docs.filter(doc => {
        if (!doc || !doc.identifier || normalizeTitle(doc.title) !== want) return false;
        const foundYear = parseInt(doc.year, 10) || 0;
        return !year || !foundYear || Math.abs(year - foundYear) <= 2;
      }).slice(0, 8);

      const checked = await Promise.all(candidates.map(async doc => {
        try {
          const item = await metadata(doc.identifier);
          const md = item && item.metadata || {};
          const license = scalar(md.licenseurl || md.license_url || md.license);
          if (!isOpenLicense(license)) return null;
          const files = videoFiles(item).map(file => {
            const ext = (String(file.name).match(/\.([^.\/]+)$/) || [null, "video"])[1].toUpperCase();
            return {
              name: String(file.name),
              url: fileUrl(doc.identifier, file.name),
              size: Number(file.size) || 0,
              label: ext + (file.size ? " · " + formatBytes(file.size) : "")
            };
          });
          if (!files.length) return null;
          return {
            identifier: doc.identifier,
            title: scalar(md.title || doc.title),
            year: parseInt(scalar(md.year || doc.year), 10) || 0,
            license: license,
            files: files
          };
        } catch (_) {
          return null;
        }
      }));
      return checked.filter(Boolean);
    })().catch(error => {
      searchCache.delete(cacheKey);
      throw error;
    });
    searchCache.set(cacheKey, work);
    return work;
  }
  function noMatchText(category) {
    return "No download with explicit Public Domain or Creative Commons license metadata was found for this " +
      (category || "title") + ". Try the creator's official download option if one is available.";
  }
  function renderResults(node, items, category) {
    if (!items.length) {
      node.innerHTML = '<p class="xl-dl-note">' + esc(noMatchText(category)) + '</p>';
      return;
    }
    node.innerHTML = items.map(item => {
      const license = '<a href="' + esc(item.license) + '" target="_blank" rel="noopener noreferrer nofollow">View license</a>';
      const links = item.files.map(file =>
        '<a class="btn g xl-dl-link" href="' + esc(file.url) + '" target="_blank" rel="noopener noreferrer nofollow" aria-label="Download ' +
        esc(item.title) + ' ' + esc(file.label) + '">' + esc("Download " + file.label) + '</a>'
      ).join("");
      return '<section class="xl-dl-entry"><div class="xl-dl-title">' + esc(item.title) +
        (item.year ? ' <span>(' + item.year + ')</span>' : "") +
        '</div><p class="xl-dl-license">Open license metadata · ' + license +
        ' · <a href="' + esc(IA + "/details/" + encodeURIComponent(item.identifier)) +
        '" target="_blank" rel="noopener noreferrer nofollow">Internet Archive</a></p>' +
        '<div class="xl-dl-links">' + links + '</div></section>';
    }).join("");
  }
  function mount(button, resultsNode, options) {
    if (!button || !resultsNode) return;
    const opts = Object.assign({}, options || {});
    const category = String(opts.category || "").toLowerCase();
    const episodic = /series|episode/.test(category);
    const initialLabel = opts.buttonLabel || (/episode/i.test(category) ? "↓ Download episode" : "↓ Download");
    button.disabled = false;
    button.textContent = initialLabel;
    resultsNode.hidden = true;
    resultsNode.classList.add("xl-dl-overlay");
    resultsNode.innerHTML = "";
    resultsNode.removeAttribute("aria-busy");

    function selectOptions(count, firstLabel) {
      return '<option value="">'+esc(firstLabel)+'</option>' +
        Array.from({length:count}, (_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join("");
    }
    button.onclick = () => {
      const wasOpen = !resultsNode.hidden;
      resultsNode.hidden = wasOpen;
      if (wasOpen) return;
      resultsNode.setAttribute("aria-busy", "false");
      const seasons = episodic ? '<label class="xl-dl-field"><span>Season</span><select class="xl-dl-select" id="xlDlSeason" required>'+selectOptions(30,"Choose season")+'</select></label>' : "";
      const episodes = episodic ? '<label class="xl-dl-field"><span>Episode</span><select class="xl-dl-select" id="xlDlEpisode" required>'+selectOptions(100,"Choose episode")+'</select></label>' : "";
      const providerChoices = '<div class="xl-dl-providers"><button class="xl-dl-provider on" type="button" data-provider="archive"><span class="xl-dl-provider-icon">↓</span><span><b>Licensed downloads</b><small>Public Domain / Creative Commons</small></span><span class="xl-dl-radio"></span></button><button class="xl-dl-provider" type="button" data-provider="watch"><span class="xl-dl-provider-icon">↗</span><span><b>Where to watch</b><small>Official availability search</small></span><span class="xl-dl-radio"></span></button></div>';
      resultsNode.innerHTML = '<div class="xl-dl-menu"><div class="xl-dl-menu-head"><span class="xl-dl-eyebrow">XINEMA DOWNLOADS</span><button class="xl-dl-close" type="button" aria-label="Close download menu">×</button></div><h3>Choose your download</h3><p class="xl-dl-note">'+(episodic ? 'Select a season and episode to continue.' : 'Choose a source for this title.')+'</p>'+seasons+episodes+providerChoices+'<button class="btn xl-dl-continue" type="button">Continue <span>→</span></button><div class="xl-dl-output" aria-live="polite"></div></div>';
      const menu = resultsNode.querySelector(".xl-dl-menu");
      const closeMenu = () => { resultsNode.hidden = true; document.removeEventListener("keydown", onEscape); };
      const onEscape = event => { if (event.key === "Escape") closeMenu(); };
      document.addEventListener("keydown", onEscape);
      resultsNode.onclick = event => { if (event.target === resultsNode) closeMenu(); };
      resultsNode.querySelector(".xl-dl-close").onclick = closeMenu;
      let provider = "archive";
      resultsNode.querySelectorAll("[data-provider]").forEach(choice => choice.onclick = () => {
        provider = choice.dataset.provider;
        resultsNode.querySelectorAll("[data-provider]").forEach(x => x.classList.toggle("on",x===choice));
      });
      resultsNode.querySelector(".xl-dl-continue").onclick = async () => {
        const seasonNode = resultsNode.querySelector("#xlDlSeason");
        const episodeNode = resultsNode.querySelector("#xlDlEpisode");
        if (episodic && (!seasonNode.value || !episodeNode.value)) {
          const note = resultsNode.querySelector(".xl-dl-output");
          note.innerHTML = '<p class="xl-dl-note">Choose both a season and an episode first.</p>';
          if (!seasonNode.value) seasonNode.focus(); else episodeNode.focus();
          return;
        }
        if (provider === "watch") {
          const query = String(opts.title || opts.queryTitle || "").trim() +
            (episodic ? " season " + seasonNode.value + " episode " + episodeNode.value : "");
          const url = "https://www.justwatch.com/us/search?q=" + encodeURIComponent(query);
          window.open(url,"_blank","noopener,noreferrer");
          return;
        }
        const output = resultsNode.querySelector(".xl-dl-output");
        output.innerHTML = '<p class="xl-dl-note">Checking explicitly licensed files…</p>';
        resultsNode.setAttribute("aria-busy","true");
        const continueButton = resultsNode.querySelector(".xl-dl-continue");
        continueButton.disabled = true;
        try {
          const searchOpts = Object.assign({}, opts);
          if (category === "series") searchOpts.queryTitle = String(opts.title || "") + " S" + String(seasonNode.value).padStart(2,"0") + "E" + String(episodeNode.value).padStart(2,"0");
          const items = await findDownloads(searchOpts);
          renderResults(output, items, opts.category);
          if (episodic) {
            const picked = document.createElement("p");
            picked.className = "xl-dl-note";
            picked.textContent = "Selected season " + seasonNode.value + ", episode " + episodeNode.value + ". Only openly licensed matching files are listed below.";
            output.prepend(picked);
          }
        } catch (_) {
          output.innerHTML = '<p class="xl-dl-note">Could not check downloads right now. Check your connection and try again.</p>';
        } finally {
          resultsNode.setAttribute("aria-busy","false");
          continueButton.disabled = false;
          continueButton.innerHTML = 'Check again <span>↻</span>';
        }
      };
    };
  }
  window.XLDownloads = { mount: mount, isOpenLicense: isOpenLicense };
})();