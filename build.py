#!/usr/bin/env python3
"""
Incremental gallery builder for screenshot_gallery.
- Optionally syncs new images from C:\\Users\\shreeshab\\Downloads\\Screenshots (--sync)
- Generates lightweight WebP thumbnails in thumbs/ using ffmpeg (if installed)
- Writes gallery-data.js (works on file:// and HTTP) and gallery.json
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import shutil
import struct
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent
SCREENSHOTS_DIR = ROOT / "screenshots"
THUMBS_DIR = ROOT / "thumbs"
DEFAULT_SYNC_SOURCE = Path(r"C:\Users\shreeshab\Downloads\Screenshots")

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp"}
THUMB_WIDTH = 420
THUMB_QUALITY = 72

NAME_PATTERN = re.compile(
    r"^Screenshot_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:_(.+))?$",
    re.IGNORECASE,
)


def find_ffmpeg() -> Optional[str]:
    """Locate ffmpeg binary on PATH or common Windows/Linux install paths."""
    found = shutil.which("ffmpeg")
    if found:
        return found
    candidates = [
        r"D:\Software\FFmpeg\bin\ffmpeg.exe",
        r"C:\ffmpeg\bin\ffmpeg.exe",
        r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def get_image_size(path: Path) -> tuple[int, int]:
    """Read (width, height) from PNG, JPEG, GIF, or WebP headers without external libs."""
    try:
        with path.open("rb") as f:
            head = f.read(32)
            # PNG
            if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n":
                w, h = struct.unpack(">II", head[16:24])
                return w, h
            # GIF
            if len(head) >= 10 and head[:6] in (b"GIF87a", b"GIF89a"):
                w, h = struct.unpack("<HH", head[6:10])
                return w, h
            # WebP
            if len(head) >= 30 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                chunk = head[12:16]
                if chunk == b"VP8 " and len(head) >= 30:
                    w = struct.unpack("<H", head[26:28])[0] & 0x3FFF
                    h = struct.unpack("<H", head[28:30])[0] & 0x3FFF
                    return w, h
                if chunk == b"VP8L" and len(head) >= 25:
                    b0, b1, b2, b3 = head[21:25]
                    w = 1 + (((b1 & 0x3F) << 8) | b0)
                    h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
                    return w, h
                if chunk == b"VP8X" and len(head) >= 30:
                    w = 1 + int.from_bytes(head[24:27], "little")
                    h = 1 + int.from_bytes(head[27:30], "little")
                    return w, h
            # JPEG
            if len(head) >= 2 and head[:2] == b"\xff\xd8":
                f.seek(2)
                while True:
                    byte = f.read(1)
                    if not byte:
                        break
                    while byte == b"\xff":
                        byte = f.read(1)
                    if not byte:
                        break
                    marker = byte[0]
                    if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                        continue
                    seg_len_bytes = f.read(2)
                    if len(seg_len_bytes) < 2:
                        break
                    seg_len = struct.unpack(">H", seg_len_bytes)[0]
                    if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                        sof = f.read(5)
                        if len(sof) == 5:
                            h, w = struct.unpack(">HH", sof[1:5])
                            return w, h
                        break
                    f.seek(seg_len - 2, os.SEEK_CUR)
    except OSError:
        pass
    return 0, 0


def parse_metadata(path: Path) -> tuple[str, str]:
    """Extract (ISO timestamp, source app) from filename or file mtime."""
    stem = path.stem
    m = NAME_PATTERN.match(stem)
    if m:
        yr, mo, dy, hr, mn, sc, src = m.groups()
        try:
            dt = datetime(int(yr), int(mo), int(dy), int(hr), int(mn), int(sc))
            iso = dt.strftime("%Y-%m-%d %H:%M:%S")
        except ValueError:
            iso = datetime.fromtimestamp(path.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
        source = (src or "Other").strip() or "Other"
        return iso, source

    iso = datetime.fromtimestamp(path.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
    return iso, "Other"


def sync_from_folder(source_dir: Path) -> int:
    """Copy new image files from source_dir into screenshots/ without overwriting existing ones."""
    if not source_dir.is_dir():
        print(f"[sync] Source folder not found: {source_dir}")
        return 0
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    copied = 0
    for item in sorted(source_dir.iterdir()):
        if item.is_file() and item.suffix.lower() in IMAGE_EXTS:
            dest = SCREENSHOTS_DIR / item.name
            if not dest.exists():
                shutil.copy2(item, dest)
                copied += 1
    print(f"[sync] Copied {copied} new screenshot(s) from {source_dir}")
    return copied


def generate_thumbnail(args: tuple[Path, Path, str]) -> tuple[str, bool]:
    """Generate a single WebP thumbnail via ffmpeg."""
    src, dst, ffmpeg_bin = args
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime and dst.stat().st_size > 0:
        return src.name, True

    cmd = [
        ffmpeg_bin,
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(src),
        "-vf",
        f"scale='min({THUMB_WIDTH},iw)':-2",
        "-c:v",
        "libwebp",
        "-quality",
        str(THUMB_QUALITY),
        "-compression_level",
        "4",
        "-frames:v",
        "1",
        str(dst),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if res.returncode == 0 and dst.exists() and dst.stat().st_size > 0:
            return src.name, True
    except (OSError, subprocess.SubprocessError):
        pass
    return src.name, False


def build(sync: bool = False, sync_dir: Path = DEFAULT_SYNC_SOURCE, force_thumbs: bool = False) -> None:
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)

    if sync:
        sync_from_folder(sync_dir)

    images = sorted(
        [p for p in SCREENSHOTS_DIR.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS],
        key=lambda p: p.name,
    )

    expected_thumbs = {f"{p.name}.webp" for p in images}
    removed = 0
    for existing in THUMBS_DIR.iterdir():
        if existing.is_file() and existing.name not in expected_thumbs:
            existing.unlink()
            removed += 1
    if removed:
        print(f"[clean] Removed {removed} orphan thumbnail(s)")

    ffmpeg_bin = find_ffmpeg()
    thumb_ok: dict[str, bool] = {}

    if ffmpeg_bin:
        jobs = []
        for img in images:
            dst = THUMBS_DIR / f"{img.name}.webp"
            if force_thumbs and dst.exists():
                dst.unlink()
            jobs.append((img, dst, ffmpeg_bin))

        workers = min(8, max(2, (os.cpu_count() or 4)))
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for name, ok in pool.map(generate_thumbnail, jobs):
                thumb_ok[name] = ok
        generated_count = sum(1 for v in thumb_ok.values() if v)
        print(f"[thumbs] Ready: {generated_count}/{len(images)} WebP thumbnails (ffmpeg: {ffmpeg_bin})")
    else:
        print("[thumbs] ffmpeg not found; existing thumbnails kept, others will load original lazily.")
        for img in images:
            dst = THUMBS_DIR / f"{img.name}.webp"
            thumb_ok[img.name] = dst.exists() and dst.stat().st_size > 0

    records = []
    total_orig_bytes = 0
    total_thumb_bytes = 0

    for img in images:
        stat = img.stat()
        total_orig_bytes += stat.st_size
        w, h = get_image_size(img)
        iso_date, source = parse_metadata(img)
        thumb_name = f"{img.name}.webp" if thumb_ok.get(img.name) else None
        if thumb_name:
            total_thumb_bytes += (THUMBS_DIR / thumb_name).stat().st_size

        records.append(
            {
                "f": img.name,
                "t": thumb_name,
                "w": w,
                "h": h,
                "s": stat.st_size,
                "d": iso_date,
                "src": source,
            }
        )

    # Newest first by parsed date then filename
    records.sort(key=lambda r: (r["d"], r["f"]), reverse=True)

    payload = {
        "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "count": len(records),
        "totalBytes": total_orig_bytes,
        "thumbBytes": total_thumb_bytes,
        "items": records,
    }

    json_text = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    (ROOT / "gallery.json").write_text(json_text, encoding="utf-8")
    (ROOT / "gallery-data.js").write_text(
        f"window.GALLERY_DATA={json_text};\n", encoding="utf-8"
    )

    orig_mb = total_orig_bytes / (1024 * 1024)
    thumb_mb = total_thumb_bytes / (1024 * 1024)
    print(
        f"[done] Indexed {len(records)} screenshots "
        f"(originals: {orig_mb:.2f} MB, thumbnails: {thumb_mb:.2f} MB)"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build lightweight screenshot gallery assets.")
    parser.add_argument(
        "--sync",
        action="store_true",
        help=f"Copy new screenshots from {DEFAULT_SYNC_SOURCE} before building.",
    )
    parser.add_argument(
        "--from",
        dest="sync_dir",
        type=Path,
        default=DEFAULT_SYNC_SOURCE,
        help="Custom source directory for --sync.",
    )
    parser.add_argument(
        "--rebuild-thumbs",
        action="store_true",
        help="Regenerate all thumbnails from scratch.",
    )
    args = parser.parse_args()
    build(sync=args.sync, sync_dir=args.sync_dir, force_thumbs=args.rebuild_thumbs)


if __name__ == "__main__":
    main()
