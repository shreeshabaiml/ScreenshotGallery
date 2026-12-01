(() => {
  const BATCH_SIZE = 24;

  const state = {
    allItems: [],
    filtered: [],
    renderedCount: 0,
    source: "All",
    query: "",
    sort: "newest",
    layout: localStorage.getItem("sv_layout") || "grid",
    theme: localStorage.getItem("sv_theme") || "dark",
    selectMode: false,
    selected: new Set(),
    lbIndex: -1,
    lbZoomed: false,
  };

  const els = {
    statsText: document.getElementById("statsText"),
    searchInput: document.getElementById("searchInput"),
    sortSelect: document.getElementById("sortSelect"),
    layoutBtn: document.getElementById("layoutBtn"),
    layoutLabel: document.getElementById("layoutLabel"),
    selectModeBtn: document.getElementById("selectModeBtn"),
    themeBtn: document.getElementById("themeBtn"),
    filterBar: document.getElementById("filterBar"),
    selectionBar: document.getElementById("selectionBar"),
    selectedCount: document.getElementById("selectedCount"),
    selectVisibleBtn: document.getElementById("selectVisibleBtn"),
    clearSelectionBtn: document.getElementById("clearSelectionBtn"),
    downloadZipBtn: document.getElementById("downloadZipBtn"),
    gallery: document.getElementById("gallery"),
    emptyState: document.getElementById("emptyState"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    loadMoreWrap: document.getElementById("loadMoreWrap"),
    loadMoreBtn: document.getElementById("loadMoreBtn"),
    showingCount: document.getElementById("showingCount"),
    lightbox: document.getElementById("lightbox"),
    lbCounter: document.getElementById("lbCounter"),
    lbSource: document.getElementById("lbSource"),
    lbInfo: document.getElementById("lbInfo"),
    lbZoomBtn: document.getElementById("lbZoomBtn"),
    lbCopyBtn: document.getElementById("lbCopyBtn"),
    lbOpenBtn: document.getElementById("lbOpenBtn"),
    lbDownloadBtn: document.getElementById("lbDownloadBtn"),
    lbCloseBtn: document.getElementById("lbCloseBtn"),
    lbPrevBtn: document.getElementById("lbPrevBtn"),
    lbNextBtn: document.getElementById("lbNextBtn"),
    lbViewport: document.getElementById("lbViewport"),
    lbThumbPreview: document.getElementById("lbThumbPreview"),
    lbFullImg: document.getElementById("lbFullImg"),
    lbSpinner: document.getElementById("lbSpinner"),
    lbFilename: document.getElementById("lbFilename"),
    lbStrip: document.getElementById("lbStrip"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2400);
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDate(iso) {
    if (!iso) return "";
    const [datePart, timePart] = iso.split(" ");
    const [y, m, d] = datePart.split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const label = dt.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    return timePart ? `${label} · ${timePart.slice(0, 5)}` : label;
  }

  function origUrl(item) {
    return `./screenshots/${encodeURIComponent(item.f)}`;
  }

  function thumbUrl(item) {
    return item.t ? `./thumbs/${encodeURIComponent(item.t)}` : origUrl(item);
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("sv_theme", theme);
  }

  function applyLayout(layout) {
    state.layout = layout;
    localStorage.setItem("sv_layout", layout);
    els.gallery.classList.toggle("mode-grid", layout === "grid");
    els.gallery.classList.toggle("mode-full", layout === "full");
    els.layoutLabel.textContent = layout === "grid" ? "Grid" : "Full";
    els.layoutBtn.classList.toggle("active", layout === "full");
  }

  function renderSourcePills() {
    const counts = new Map();
    for (const item of state.allItems) {
      counts.set(item.src, (counts.get(item.src) || 0) + 1);
    }
    const sources = [...counts.entries()].sort((a, b) => b[1] - a[1]);

    els.filterBar.innerHTML = "";
    const makePill = (label, value, count) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `filter-pill${state.source === value ? " active" : ""}`;
      btn.textContent = `${label} (${count})`;
      btn.addEventListener("click", () => {
        state.source = value;
        renderSourcePills();
        applyFilters();
      });
      return btn;
    };

    els.filterBar.appendChild(makePill("All", "All", state.allItems.length));
    for (const [src, count] of sources) {
      els.filterBar.appendChild(makePill(src, src, count));
    }
  }

  function applyFilters() {
    const q = state.query.trim().toLowerCase();
    let list = state.allItems.filter((item) => {
      if (state.source !== "All" && item.src !== state.source) return false;
      if (!q) return true;
      return (
        item.f.toLowerCase().includes(q) ||
        item.src.toLowerCase().includes(q) ||
        item.d.toLowerCase().includes(q)
      );
    });

    list = [...list];
    if (state.sort === "newest") {
      list.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.f.localeCompare(a.f)));
    } else if (state.sort === "oldest") {
      list.sort((a, b) => (a.d > b.d ? 1 : a.d < b.d ? -1 : a.f.localeCompare(b.f)));
    } else if (state.sort === "largest") {
      list.sort((a, b) => b.s - a.s);
    } else if (state.sort === "smallest") {
      list.sort((a, b) => a.s - b.s);
    }

    state.filtered = list;
    state.renderedCount = 0;
    els.gallery.innerHTML = "";

    const totalSize = list.reduce((sum, i) => sum + (i.s || 0), 0);
    els.statsText.textContent = `${list.length} of ${state.allItems.length} screenshots · ${formatBytes(totalSize)}`;

    els.emptyState.classList.toggle("hidden", list.length > 0);
    renderNextBatch();
  }

  function createCard(item, index) {
    const card = document.createElement("article");
    card.className = `card${state.selected.has(item.f) ? " selected" : ""}`;
    card.dataset.file = item.f;

    const img = document.createElement("img");
    img.className = "card-img";
    img.src = thumbUrl(item);
    img.alt = item.f;
    img.loading = "lazy";
    img.decoding = "async";
    if (item.w && item.h && state.layout === "full") {
      img.style.aspectRatio = `${item.w} / ${item.h}`;
    }
    img.addEventListener("error", () => {
      if (!img.dataset.fallback) {
        img.dataset.fallback = "1";
        img.src = origUrl(item);
      }
    });

    const top = document.createElement("div");
    top.className = "card-top";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.dataset.src = item.src;
    badge.textContent = item.src;

    const check = document.createElement("button");
    check.type = "button";
    check.className = "card-check";
    check.title = "Select screenshot";
    check.setAttribute("aria-label", `Select ${item.f}`);
    check.textContent = state.selected.has(item.f) ? "✓" : "";
    check.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSelect(item.f, card, check);
    });

    top.append(badge, check);

    const bottom = document.createElement("div");
    bottom.className = "card-bottom";

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const dateEl = document.createElement("div");
    dateEl.className = "card-date";
    dateEl.textContent = formatDate(item.d);
    const sizeEl = document.createElement("div");
    sizeEl.className = "card-size";
    sizeEl.textContent = item.w && item.h ? `${formatBytes(item.s)} · ${item.w}×${item.h}` : formatBytes(item.s);
    meta.append(dateEl, sizeEl);

    const dl = document.createElement("a");
    dl.className = "card-dl";
    dl.href = origUrl(item);
    dl.download = item.f;
    dl.title = `Download ${item.f}`;
    dl.setAttribute("aria-label", `Download ${item.f}`);
    dl.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    dl.addEventListener("click", (e) => e.stopPropagation());

    bottom.append(meta, dl);
    card.append(img, top, bottom);

    card.addEventListener("click", () => {
      if (state.selectMode) {
        toggleSelect(item.f, card, check);
      } else {
        openLightbox(index);
      }
    });

    return card;
  }

  function renderNextBatch() {
    const nextEnd = Math.min(state.renderedCount + BATCH_SIZE, state.filtered.length);
    if (nextEnd <= state.renderedCount) {
      updateLoadMore();
      return;
    }
    const frag = document.createDocumentFragment();
    for (let i = state.renderedCount; i < nextEnd; i++) {
      frag.appendChild(createCard(state.filtered[i], i));
    }
    els.gallery.appendChild(frag);
    state.renderedCount = nextEnd;
    updateLoadMore();
  }

  function updateLoadMore() {
    const remaining = state.filtered.length - state.renderedCount;
    els.loadMoreWrap.classList.toggle("hidden", state.filtered.length === 0 || remaining <= 0);
    if (remaining > 0) {
      els.loadMoreBtn.textContent = `Load more (${Math.min(BATCH_SIZE, remaining)})`;
      els.showingCount.textContent = `Showing ${state.renderedCount} of ${state.filtered.length}`;
    }
  }

  function setSelectMode(enabled) {
    state.selectMode = enabled;
    document.body.classList.toggle("selecting", enabled);
    els.selectModeBtn.classList.toggle("active", enabled);
    els.selectionBar.classList.toggle("hidden", !enabled);
    if (!enabled) {
      clearSelection();
    }
  }

  function toggleSelect(filename, cardEl, checkEl) {
    if (!state.selectMode) {
      setSelectMode(true);
    }
    if (state.selected.has(filename)) {
      state.selected.delete(filename);
      cardEl?.classList.remove("selected");
      if (checkEl) checkEl.textContent = "";
    } else {
      state.selected.add(filename);
      cardEl?.classList.add("selected");
      if (checkEl) checkEl.textContent = "✓";
    }
    updateSelectionUI();
  }

  function clearSelection() {
    state.selected.clear();
    for (const card of els.gallery.querySelectorAll(".card.selected")) {
      card.classList.remove("selected");
      const chk = card.querySelector(".card-check");
      if (chk) chk.textContent = "";
    }
    updateSelectionUI();
  }

  function updateSelectionUI() {
    const n = state.selected.size;
    els.selectedCount.textContent = `${n} selected`;
    els.downloadZipBtn.disabled = n === 0;
  }

  /* Lightbox */
  function openLightbox(index) {
    if (index < 0 || index >= state.filtered.length) return;
    state.lbIndex = index;
    state.lbZoomed = false;
    els.lightbox.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    renderLightboxItem();
  }

  function closeLightbox() {
    els.lightbox.classList.add("hidden");
    document.body.style.overflow = "";
    state.lbIndex = -1;
    els.lbFullImg.src = "";
  }

  function setZoom(zoomed) {
    state.lbZoomed = zoomed;
    els.lbViewport.classList.toggle("zoomed", zoomed);
    els.lbZoomBtn.textContent = zoomed ? "Fit" : "100%";
  }

  function renderLightboxItem() {
    const item = state.filtered[state.lbIndex];
    if (!item) return;

    setZoom(false);
    els.lbCounter.textContent = `${state.lbIndex + 1} / ${state.filtered.length}`;
    els.lbSource.textContent = item.src;
    els.lbSource.dataset.src = item.src;
    const dims = item.w && item.h ? `${item.w}×${item.h} · ` : "";
    els.lbInfo.textContent = `${formatDate(item.d)} · ${dims}${formatBytes(item.s)}`;
    els.lbFilename.textContent = item.f;

    const fullSrc = origUrl(item);
    els.lbOpenBtn.href = fullSrc;
    els.lbDownloadBtn.href = fullSrc;
    els.lbDownloadBtn.download = item.f;

    els.lbFullImg.classList.remove("loaded");
    els.lbFullImg.removeAttribute("src");
    els.lbThumbPreview.classList.remove("hidden");
    els.lbSpinner.classList.remove("hidden");
    els.lbThumbPreview.src = thumbUrl(item);
    els.lbFullImg.alt = item.f;

    const loader = new Image();
    const activeIdx = state.lbIndex;
    loader.onload = () => {
      if (state.lbIndex !== activeIdx) return;
      els.lbFullImg.src = fullSrc;
      els.lbFullImg.classList.add("loaded");
      els.lbThumbPreview.classList.add("hidden");
      els.lbSpinner.classList.add("hidden");
    };
    loader.onerror = () => {
      if (state.lbIndex !== activeIdx) return;
      els.lbFullImg.src = fullSrc;
      els.lbFullImg.classList.add("loaded");
      els.lbThumbPreview.classList.add("hidden");
      els.lbSpinner.classList.add("hidden");
    };
    loader.src = fullSrc;

    els.lbPrevBtn.disabled = state.lbIndex <= 0;
    els.lbNextBtn.disabled = state.lbIndex >= state.filtered.length - 1;
    renderStrip();
  }

  function renderStrip() {
    const windowRadius = 7;
    const start = Math.max(0, state.lbIndex - windowRadius);
    const end = Math.min(state.filtered.length, state.lbIndex + windowRadius + 1);
    els.lbStrip.innerHTML = "";

    for (let i = start; i < end; i++) {
      const it = state.filtered[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lb-strip-item${i === state.lbIndex ? " active" : ""}`;
      btn.title = it.f;
      const im = document.createElement("img");
      im.src = thumbUrl(it);
      im.alt = "";
      im.loading = "lazy";
      btn.appendChild(im);
      btn.addEventListener("click", () => {
        state.lbIndex = i;
        renderLightboxItem();
      });
      els.lbStrip.appendChild(btn);
    }
  }

  async function copyCurrentImage() {
    const item = state.filtered[state.lbIndex];
    if (!item) return;
    if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
      showToast("Clipboard image copy not supported in this browser");
      return;
    }
    try {
      const img = els.lbFullImg.classList.contains("loaded") ? els.lbFullImg : null;
      if (!img) return;
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Image copied to clipboard");
    } catch {
      showToast("Copy blocked (try opening over http/https)");
    }
  }

  /* Pure-JS Store-mode ZIP builder (zero dependencies) */
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(entries) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { name, data } of entries) {
      const nameBytes = enc.encode(name);
      const crc = crc32(data);
      const size = data.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // store
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localParts.push(new Uint8Array(lh), data);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += lh.byteLength + size;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
      type: "application/zip",
    });
  }

  async function downloadSelectedZip() {
    const names = [...state.selected];
    if (!names.length) return;

    els.downloadZipBtn.disabled = true;
    const origLabel = els.downloadZipBtn.textContent;
    try {
      const entries = [];
      for (let i = 0; i < names.length; i++) {
        els.downloadZipBtn.textContent = `Packing ${i + 1}/${names.length}...`;
        const fname = names[i];
        const res = await fetch(`./screenshots/${encodeURIComponent(fname)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        entries.push({ name: fname, data: new Uint8Array(await res.arrayBuffer()) });
      }
      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `screenshots-${names.length}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast(`Downloaded ${names.length} screenshots as ZIP`);
    } catch {
      // Fallback for file:// where fetch() is blocked by browser CORS
      showToast("Downloading files individually...");
      names.forEach((fname, idx) => {
        setTimeout(() => {
          const a = document.createElement("a");
          a.href = `./screenshots/${encodeURIComponent(fname)}`;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }, idx * 250);
      });
    } finally {
      els.downloadZipBtn.textContent = origLabel;
      els.downloadZipBtn.disabled = state.selected.size === 0;
    }
  }

  function wireEvents() {
    els.searchInput.addEventListener("input", () => {
      state.query = els.searchInput.value;
      applyFilters();
    });

    els.sortSelect.addEventListener("change", () => {
      state.sort = els.sortSelect.value;
      applyFilters();
    });

    els.layoutBtn.addEventListener("click", () => {
      applyLayout(state.layout === "grid" ? "full" : "grid");
      applyFilters();
    });

    els.selectModeBtn.addEventListener("click", () => {
      setSelectMode(!state.selectMode);
    });

    els.selectVisibleBtn.addEventListener("click", () => {
      for (const card of els.gallery.querySelectorAll(".card")) {
        const fname = card.dataset.file;
        if (!state.selected.has(fname)) {
          state.selected.add(fname);
          card.classList.add("selected");
          const chk = card.querySelector(".card-check");
          if (chk) chk.textContent = "✓";
        }
      }
      updateSelectionUI();
    });

    els.clearSelectionBtn.addEventListener("click", clearSelection);
    els.downloadZipBtn.addEventListener("click", downloadSelectedZip);

    els.themeBtn.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    els.resetFiltersBtn.addEventListener("click", () => {
      state.source = "All";
      state.query = "";
      els.searchInput.value = "";
      renderSourcePills();
      applyFilters();
    });

    els.loadMoreBtn.addEventListener("click", renderNextBatch);

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && state.renderedCount < state.filtered.length) {
            renderNextBatch();
          }
        },
        { rootMargin: "320px" }
      );
      io.observe(els.loadMoreWrap);
    }

    // Lightbox controls
    els.lbCloseBtn.addEventListener("click", closeLightbox);
    els.lbPrevBtn.addEventListener("click", () => {
      if (state.lbIndex > 0) {
        state.lbIndex--;
        renderLightboxItem();
      }
    });
    els.lbNextBtn.addEventListener("click", () => {
      if (state.lbIndex < state.filtered.length - 1) {
        state.lbIndex++;
        renderLightboxItem();
      }
    });
    els.lbZoomBtn.addEventListener("click", () => setZoom(!state.lbZoomed));
    els.lbFullImg.addEventListener("click", () => setZoom(!state.lbZoomed));
    els.lbCopyBtn.addEventListener("click", copyCurrentImage);
    els.lbViewport.addEventListener("click", (e) => {
      if (e.target === els.lbViewport) closeLightbox();
    });

    // Touch swipe in lightbox
    let touchStartX = 0;
    els.lbViewport.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
    }, { passive: true });
    els.lbViewport.addEventListener("touchend", (e) => {
      if (state.lbZoomed || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 55) {
        if (dx < 0 && state.lbIndex < state.filtered.length - 1) {
          state.lbIndex++;
          renderLightboxItem();
        } else if (dx > 0 && state.lbIndex > 0) {
          state.lbIndex--;
          renderLightboxItem();
        }
      }
    }, { passive: true });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (state.lbIndex >= 0) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft" && state.lbIndex > 0) {
          state.lbIndex--;
          renderLightboxItem();
        } else if (e.key === "ArrowRight" && state.lbIndex < state.filtered.length - 1) {
          state.lbIndex++;
          renderLightboxItem();
        } else if (e.key.toLowerCase() === "z") {
          setZoom(!state.lbZoomed);
        } else if (e.key.toLowerCase() === "d") {
          els.lbDownloadBtn.click();
        }
        return;
      }

      if (e.key === "/" && document.activeElement !== els.searchInput) {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === "Escape" && state.selectMode) {
        setSelectMode(false);
      }
    });
  }

  async function init() {
    applyTheme(state.theme);
    applyLayout(state.layout);
    wireEvents();

    let data = window.GALLERY_DATA;
    if (!data) {
      try {
        const res = await fetch("./gallery.json");
        data = await res.json();
      } catch {
        els.statsText.textContent = "Run build.py to generate gallery index";
        return;
      }
    }

    state.allItems = data.items || [];
    renderSourcePills();
    applyFilters();
  }

  init();
})();
