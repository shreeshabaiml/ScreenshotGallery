# Screenshot Vault

Ultra-lightweight static screenshot gallery built for fast loading, easy viewing, and instant downloading.

## Why it's fast
- **Tiny WebP thumbnails**: `thumbs/` stores compressed 420px WebP previews (~3.3 MB total for 94 screenshots vs ~90 MB originals).
- **Progressive lazy loading**: Renders 24 cards at a time (`loading="lazy"`) and loads more as you scroll.
- **Zero external dependencies**: Pure HTML, CSS, and vanilla JS (~21 KB total). Works both via `file://` (double-clicking `index.html`) and on GitHub Pages.

## Features
- **One-click Download** on every card + **Multi-select ZIP Download** (select multiple screenshots and pack them into a single `.zip`).
- **Full-resolution Lightbox** with `Fit / 100%` zoom, keyboard navigation (`←` `→` `Esc` `Z` `D`), touch swipe, **Copy Image**, and **Download**.
- **Source & Search Filters**: Auto-groups by app (`Facebook`, `LinkedIn`, `X`, `Google`, etc.) and sorts newest-first.
- **Grid vs Full View**: Cropped top-aligned grid for quick scanning, or uncropped full-aspect layout.

## Adding new screenshots & pushing

### Option A: One-click Windows sync (from `C:\Users\shreeshab\Downloads\Screenshots`)
1. Double-click `update.bat` (or run `python build.py --sync`).
2. Commit and push:
   ```bash
   git add .
   git commit -m "Add new screenshots"
   git push
   ```

### Option B: Drop directly into `screenshots/` and push
- Put new images in `screenshots/` and run `python build.py`, OR just push to GitHub—the included GitHub Actions workflow (`.github/workflows/update-gallery.yml`) automatically generates missing WebP thumbnails and updates `gallery-data.js` / `gallery.json`.
