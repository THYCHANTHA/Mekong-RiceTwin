"""Builds the shareable story media from the frames written by frontend/scripts/capture_story.mjs:
  media/video/*.mp4            1080p H.264 videos, one frame per simulated day (needs an ffmpeg with libx264)
  media/images/*.png           montage of key days (1080x1350, LinkedIn portrait) and a first-day vs last-day image (1200x627)

    backend\\.venv\\Scripts\\python.exe scripts\\make_story_media.py --ffmpeg <path-to-ffmpeg.exe> [--fps 8] [--media media]

Every image carries the notice that the data is synthetic. Captions are read from manifest.json (which was read from the fixture).
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

NOTICE = "SYNTHETIC DEMONSTRATION DATA \u2014 NOT MEASURED FARM OBSERVATIONS."
FONT_DIR = Path("C:/Windows/Fonts")
BG = (24, 33, 26)
INK = (240, 244, 238)
MUTED = (170, 186, 170)
WARN_BG = (255, 243, 196)
WARN_INK = (90, 67, 0)
STAGE_LABEL = {"seedling": "Seedling", "tillering": "Tillering", "reproductive": "Reproductive development", "ripening": "Ripening"}


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    for name in (("segoeuib.ttf" if bold else "segoeui.ttf"), ("arialbd.ttf" if bold else "arial.ttf")):
        p = FONT_DIR / name
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def fit(img: Image.Image, w: int, h: int) -> Image.Image:
    """Resize to fill w x h and centre-crop."""
    s = max(w / img.width, h / img.height)
    img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x, y = (img.width - w) // 2, (img.height - h) // 2
    return img.crop((x, y, x + w, y + h))


def pretty_date(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{int(d)} {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(m) - 1]} {y}"


def caption(f: dict) -> tuple[str, str]:
    return (
        f"Day {f['dayNumber']}  \u00b7  {pretty_date(f['date'])}  \u00b7  {STAGE_LABEL.get(f['liveStage'], f['liveStage'])}",
        f"ponded water {f['pondedWaterMm']:.0f} mm  \u00b7  canopy {f['canopyCoverFraction'] * 100:.0f} %  \u00b7  rain {f['rainMm']:.0f} mm",
    )


def notice_bar(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, size: int) -> None:
    draw.rectangle((x, y, x + w, y + h), fill=WARN_BG)
    f = font(size, True)
    tw = draw.textlength(NOTICE, font=f)
    draw.text((x + (w - tw) / 2, y + (h - size) / 2 - 2), NOTICE, font=f, fill=WARN_INK)


def encode(ffmpeg: str, frames_dir: Path, out: Path, fps: int) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-framerate", str(fps), "-i", str(frames_dir / "day_%03d.png"),
        "-vf", "tpad=start_mode=clone:start_duration=1:stop_mode=clone:stop_duration=2.5,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-movflags", "+faststart", "-r", "30", str(out),
    ]
    subprocess.run(cmd, check=True)


def montage(media: Path, man: dict, out: Path) -> None:
    ov = {f["dayIndex"]: f for f in man["views"][0]["frames"]}
    stills = man["stills"]
    # six tiles that tell the story; the 'reproductive begins' still is skipped (it looks like the tillering one from this distance)
    pick = [s for s in stills if s["label"] != "reproductive begins"][:6]
    assert len(pick) == 6 and pick[-1] is stills[-1], "montage must end on the last simulated day"
    W, H = 1080, 1350
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((40, 28), "Mekong RiceTwin", font=font(44, True), fill=INK)
    d.text((40, 84), "A synthetic demo rice season, day by day (interactive 3D digital twin)", font=font(26), fill=MUTED)
    tile_w, tile_h, cap_h = 500, 281, 66
    top, gap = 150, 20
    for k, s in enumerate(pick):
        col, row = k % 2, k // 2
        x = 30 + col * (tile_w + gap)
        y = top + row * (tile_h + cap_h + gap)
        im = fit(Image.open(media / s["file"]).convert("RGB"), tile_w, tile_h)
        img.paste(im, (x, y))
        c1, c2 = caption(ov[s["dayIndex"]])
        d.text((x, y + tile_h + 8), c1, font=font(19, True), fill=INK)
        d.text((x, y + tile_h + 34), c2, font=font(16), fill=MUTED)
    notice_bar(d, 0, H - 76, W, 76, 25)
    img.save(out, optimize=True)


def before_after(media: Path, man: dict, out: Path) -> None:
    ov = {f["dayIndex"]: f for f in man["views"][0]["frames"]}
    stills = man["stills"]
    a, b = stills[0], stills[-1]
    W, H = 1200, 627
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    tw, th = 580, 380
    for k, s in enumerate((a, b)):
        x = 15 + k * (tw + 10)
        img.paste(fit(Image.open(media / s["file"]).convert("RGB"), tw, th), (x, 78))
        c1, c2 = caption(ov[s["dayIndex"]])
        d.text((x, 78 + th + 10), c1, font=font(21, True), fill=INK)
        d.text((x, 78 + th + 40), c2, font=font(17), fill=MUTED)
    d.text((15, 14), "Mekong RiceTwin \u2014 same field, same simulation, 104 days apart", font=font(30, True), fill=INK)
    notice_bar(d, 0, H - 64, W, 64, 22)
    img.save(out, optimize=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--fps", type=int, default=8)
    ap.add_argument("--media", default="media")
    a = ap.parse_args()
    media = Path(a.media)
    man = json.loads((media / "manifest.json").read_text(encoding="utf8"))
    assert man["notice"] == NOTICE, "unexpected notice text in manifest"
    for v in man["views"]:
        out = media / "video" / f"mekong_ricetwin_{v['name']}.mp4"
        encode(a.ffmpeg, media / "frames" / v["name"], out, a.fps)
        print("video", out, f"{out.stat().st_size / 1e6:.1f} MB")
    (media / "images").mkdir(exist_ok=True)
    montage(media, man, media / "images" / "mekong_ricetwin_key_days_1080x1350.png")
    before_after(media, man, media / "images" / "mekong_ricetwin_first_vs_last_day_1200x627.png")
    print("images written")


if __name__ == "__main__":
    main()
