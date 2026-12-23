# Aoi ASCII Studio

Turn any **photo or video into ASCII art** — characters on a dark screen,
like the viral terminal reels. Everything runs **in the browser**:
your file never leaves your device, there is no upload and no account.

## Features

- Drag & drop or pick a file — MP4, WebM, MOV, JPG, PNG, WebP
- Photo → instant ASCII preview, download as **PNG** or **TXT**
- Video → live ASCII preview while it plays, then **Convert & Download**
  with progress bar, cancel button, and the original sound included
- Detail slider, themes (blue / green / white / amber), colour mode,
  extra character set
- Smart contrast: bright backgrounds flip automatically so the subject
  stays readable
- Mobile-first, dark UI, no build step, no dependencies, no CDN

## Run it

**Locally**

```bash
python3 server.py        # then open http://localhost:8000
```

(or any static server, e.g. `npx serve .`)

**GitHub Pages**

Repo → Settings → Pages → Deploy from branch `main`, folder `/ (root)`.

**AoiNetwork**

This repo has an `aoi.json`, so it deploys in one click:
`https://www.aoinetwork.in/deploy?template=https://github.com/MrZyro/aoi-ascii-studio`
It runs `python3 server.py` (512 MB is plenty — conversion happens
on the visitor's device, not the server).

## Notes

- Video conversion runs in **real time** (a 30s clip takes ~30s),
  so short clips work best. Keep the tab open while converting.
- Output format depends on the browser: Chrome/Edge usually record
  WebM, Safari records MP4. The download button always shows the
  real format and size.
- Prefer the command line? The same logic exists as a Python tool
  (`file.py`) in the Aoi ASCII tool — photo, video and live webcam.

## Files

| File | What |
| --- | --- |
| `index.html` | Page structure |
| `style.css` | Dark, mobile-first styling |
| `app.js` | ASCII engine + preview + conversion (all client-side) |
| `server.py` | Tiny static server for AoiNetwork/local |
| `aoi.json` | AoiNetwork one-click deploy config |

Made with AoiNetwork.
