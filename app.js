"use strict";
/* Aoi ASCII Studio — photo/video to ASCII, 100% in the browser.
   Same logic as file.py: autocontrast, auto-invert on bright
   backgrounds, gamma boost, character ramp by brightness. */

const CHARS = " .:-=+*#%@";
const CHARS_DETAIL = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const THEMES = {
  blue: [120, 190, 255],
  green: [80, 255, 120],
  white: [235, 235, 235],
  amber: [255, 190, 80],
};
const FONT_SIZE = 13;

const $ = (id) => document.getElementById(id);
const els = {
  drop: $("drop"), fileInput: $("fileInput"), error: $("error"), warn: $("warn"),
  studio: $("studio"), width: $("width"), widthVal: $("widthVal"),
  theme: $("theme"), colorMode: $("colorMode"), detailChars: $("detailChars"),
  origImg: $("origImg"), origVideo: $("origVideo"), canvas: $("asciiCanvas"),
  previewHint: $("previewHint"), photoActions: $("photoActions"),
  videoActions: $("videoActions"), convertBtn: $("convertBtn"),
  cancelBtn: $("cancelBtn"), progressWrap: $("progressWrap"),
  progressBar: $("progressBar"), progressPct: $("progressPct"),
  progressLabel: $("progressLabel"), resultPane: $("resultPane"),
  resultVideo: $("resultVideo"), dlVideo: $("dlVideo"),
  resultNote: $("resultNote"), resetBtn: $("resetBtn"),
};

const state = {
  kind: null,            // "photo" | "video"
  fileName: "ascii",
  objectUrl: null,
  resultUrl: null,
  converting: false,
  cancelRequested: false,
  rafId: null,
  lastLines: [],
};

const sampleCanvas = document.createElement("canvas");
const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

function opts() {
  return {
    width: parseInt(els.width.value, 10),
    theme: els.theme.value,
    color: els.colorMode.checked,
    chars: els.detailChars.checked ? CHARS_DETAIL : CHARS,
  };
}

function showError(msg) {
  els.error.textContent = msg;
  els.error.hidden = !msg;
}
function showWarn(msg) {
  els.warn.textContent = msg;
  els.warn.hidden = !msg;
}

/* Draw `source` (img/video) as ASCII onto `canvas`. Returns text lines. */
function drawAscii(source, srcW, srcH, canvas, o) {
  const cols = o.width;
  const rows = Math.max(1, Math.round((srcH / srcW) * cols * 0.5));
  sampleCanvas.width = cols;
  sampleCanvas.height = rows;
  sampleCtx.drawImage(source, 0, 0, cols, rows);
  const data = sampleCtx.getImageData(0, 0, cols, rows).data;

  // Luminance + autocontrast range + mean (for auto-invert)
  const lum = new Float32Array(cols * rows);
  let min = 1, max = 0, sum = 0;
  for (let i = 0; i < cols * rows; i++) {
    const l = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    lum[i] = l;
    if (l < min) min = l;
    if (l > max) max = l;
    sum += l;
  }
  const mean = sum / lum.length;
  const invert = mean > 0.55;              // bright background -> flip
  const range = Math.max(0.05, max - min);

  const ctx = canvas.getContext("2d");
  ctx.font = `bold ${FONT_SIZE}px ui-monospace, Menlo, Consolas, monospace`;
  const cellW = ctx.measureText("M").width;
  const cellH = FONT_SIZE * 1.15;
  const outW = Math.ceil(cols * cellW);
  const outH = Math.ceil(rows * cellH);
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
    ctx.font = `bold ${FONT_SIZE}px ui-monospace, Menlo, Consolas, monospace`;
  }
  ctx.fillStyle = "#050810";
  ctx.fillRect(0, 0, outW, outH);
  ctx.textBaseline = "top";

  const theme = THEMES[o.theme] || THEMES.blue;
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = "";
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      let v = (lum[i] - min) / range;
      if (invert) v = 1 - v;
      v = Math.pow(v, 0.65);               // gamma: faint light still shows
      const ch = o.chars[Math.min(o.chars.length - 1, Math.floor(v * o.chars.length))];
      line += ch;
      if (ch === " ") continue;
      if (o.color) {
        const r = Math.min(255, data[i * 4] * 1.3 + 30);
        const g = Math.min(255, data[i * 4 + 1] * 1.3 + 30);
        const b = Math.min(255, data[i * 4 + 2] * 1.3 + 30);
        ctx.fillStyle = `rgb(${r|0},${g|0},${b|0})`;
      } else {
        const k = 0.55 + 0.45 * v;
        ctx.fillStyle = `rgb(${(theme[0]*k)|0},${(theme[1]*k)|0},${(theme[2]*k)|0})`;
      }
      ctx.fillText(ch, x * cellW, y * cellH);
    }
    lines.push(line);
  }
  return lines;
}

function renderPreview() {
  if (state.kind === "photo" && els.origImg.naturalWidth) {
    state.lastLines = drawAscii(els.origImg, els.origImg.naturalWidth,
      els.origImg.naturalHeight, els.canvas, opts());
  } else if (state.kind === "video" && els.origVideo.videoWidth) {
    drawAscii(els.origVideo, els.origVideo.videoWidth,
      els.origVideo.videoHeight, els.canvas, opts());
  }
}

/* Live ASCII preview while the original video plays (~24 fps). */
function previewLoop() {
  if (state.kind !== "video") return;
  if (!els.origVideo.paused && !els.origVideo.ended) renderPreview();
  state.rafId = requestAnimationFrame(previewLoop);
}

function resetResult() {
  els.resultPane.hidden = true;
  if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  state.resultUrl = null;
}

function handleFile(file) {
  showError(""); showWarn("");
  if (!file) return;
  const isVideo = file.type.startsWith("video/");
  const isPhoto = file.type.startsWith("image/");
  if (!isVideo && !isPhoto) {
    showError("That file is not a photo or video. Please choose an MP4, WebM, MOV, JPG, PNG or WebP file.");
    return;
  }
  if (file.size > 300 * 1024 * 1024) {
    showError("That file is larger than 300 MB — too big to convert smoothly in the browser. Please use a smaller file.");
    return;
  }
  resetResult();
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  state.fileName = file.name.replace(/\.[^.]+$/, "") || "ascii";
  els.studio.hidden = false;

  if (isPhoto) {
    state.kind = "photo";
    els.origVideo.hidden = true;
    els.origVideo.pause();
    els.origImg.hidden = false;
    els.photoActions.hidden = false;
    els.videoActions.hidden = true;
    els.previewHint.hidden = true;
    els.origImg.onload = renderPreview;
    els.origImg.src = state.objectUrl;
  } else {
    state.kind = "video";
    els.origImg.hidden = true;
    els.origVideo.hidden = false;
    els.photoActions.hidden = true;
    els.videoActions.hidden = false;
    els.previewHint.hidden = false;
    els.origVideo.src = state.objectUrl;
    els.origVideo.onloadedmetadata = () => {
      const d = els.origVideo.duration;
      if (d > 60) {
        showWarn(`This video is ${Math.round(d)} seconds long. Conversion runs in real time, so it will take about that long. Short clips work best.`);
      }
      renderPreview();
    };
    els.origVideo.onseeked = renderPreview;
    cancelAnimationFrame(state.rafId);
    previewLoop();
  }
  els.studio.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- photo downloads ---------- */
function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("dlPng").addEventListener("click", () => {
  els.canvas.toBlob((b) => downloadBlob(b, `${state.fileName}_ascii.png`), "image/png");
});
$("dlTxt").addEventListener("click", () => {
  downloadBlob(new Blob([state.lastLines.join("\n")], { type: "text/plain" }),
    `${state.fileName}_ascii.txt`);
});

/* ---------- video conversion ---------- */
function pickMime() {
  // WebM first: Chrome's "mp4" recording hides VP9/Opus inside,
  // which many players reject. Safari falls through to real MP4.
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4",
  ];
  for (const m of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

/* MediaRecorder WebM files carry no duration, so players show
   Infinity and seeking breaks. Patch the EBML Info element with
   the real duration before handing the file to the user. */
async function fixWebmDuration(blob, durationSec) {
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const readId = (p) => {
      let len = 1, mask = 0x80;
      while (len <= 4 && !(buf[p] & mask)) { len++; mask >>= 1; }
      let id = 0;
      for (let i = 0; i < len; i++) id = id * 256 + buf[p + i];
      return { id, len };
    };
    const readSize = (p) => {
      let len = 1, mask = 0x80;
      while (len <= 8 && !(buf[p] & mask)) { len++; mask >>= 1; }
      let val = buf[p] & (mask - 1), unknown = val === mask - 1;
      for (let i = 1; i < len; i++) {
        val = val * 256 + buf[p + i];
        if (buf[p + i] !== 0xff) unknown = false;
      }
      return { val: unknown ? -1 : val, len };
    };
    const writeSize = (p, len, val) => {
      // same byte length, set the length marker bit
      for (let i = len - 1; i >= 0; i--) { buf[p + i] = val & 0xff; val >>= 8; }
      buf[p] |= 0x80 >> (len - 1);
    };

    let p = 0;
    let segSizePos = -1, segSizeLen = 0, segSizeVal = -1;
    // walk top-level elements to Segment, then its children to Info
    for (let guard = 0; guard < 10; guard++) {
      const { id, len } = readId(p);
      const size = readSize(p + len);
      if (id === 0x18538067) {  // Segment
        segSizePos = p + len; segSizeLen = size.len; segSizeVal = size.val;
        p = p + len + size.len;
        break;
      }
      p = p + len + size.len + size.val;
    }
    for (let guard = 0; guard < 20; guard++) {
      const { id, len } = readId(p);
      const size = readSize(p + len);
      const contentStart = p + len + size.len;
      if (id === 0x1549a966) {  // Info
        let scale = 1000000, q = contentStart;
        const infoEnd = contentStart + size.val;
        let durPos = -1, durLen = 0;
        while (q < infoEnd) {
          const el = readId(q);
          const es = readSize(q + el.len);
          const cs = q + el.len + es.len;
          if (el.id === 0x2ad7b1) {  // TimecodeScale
            scale = 0;
            for (let i = 0; i < es.val; i++) scale = scale * 256 + buf[cs + i];
          } else if (el.id === 0x4489) {  // Duration
            durPos = cs; durLen = es.val;
          }
          q = cs + es.val;
        }
        const durVal = durationSec * 1000 * (1000000 / scale);
        if (durPos >= 0) {
          const dv = new DataView(buf.buffer, buf.byteOffset + durPos, durLen);
          if (durLen === 4) dv.setFloat32(0, durVal);
          else dv.setFloat64(0, durVal);
          return new Blob([buf], { type: blob.type });
        }
        // insert a Duration element (float64) at the end of Info
        const el = new Uint8Array(11);
        el[0] = 0x44; el[1] = 0x89; el[2] = 0x88;
        new DataView(el.buffer).setFloat64(3, durVal);
        const out = new Uint8Array(buf.length + el.length);
        out.set(buf.subarray(0, infoEnd), 0);
        out.set(el, infoEnd);
        out.set(buf.subarray(infoEnd), infoEnd + el.length);
        // fix Info size (same field length) and Segment size if known
        const tmp = buf; // writeSize writes into buf; do it on out via swap
        const writeInto = (arr, pos, len2, val) => {
          for (let i = len2 - 1; i >= 0; i--) { arr[pos + i] = val & 0xff; val >>= 8; }
          arr[pos] |= 0x80 >> (len2 - 1);
        };
        writeInto(out, p + len, size.len, size.val + el.length);
        if (segSizeVal >= 0) writeInto(out, segSizePos, segSizeLen, segSizeVal + el.length);
        return new Blob([out], { type: blob.type });
      }
      if (size.val < 0) break;
      p = contentStart + size.val;
    }
  } catch (e) { /* fall through: return the original blob */ }
  return blob;
}

async function convertVideo() {
  if (state.converting) return;
  const video = els.origVideo;
  if (!video.videoWidth) { showError("Video is still loading — try again in a second."); return; }
  if (!window.MediaRecorder || !els.canvas.captureStream) {
    showError("This browser cannot record video. Please try Chrome, Edge or Firefox.");
    return;
  }
  showError("");
  resetResult();
  state.converting = true;
  state.cancelRequested = false;
  els.convertBtn.disabled = true;
  els.cancelBtn.hidden = false;
  els.progressWrap.hidden = false;
  els.progressLabel.textContent = "Converting…";

  const o = opts();
  renderPreview();  // size the canvas before capturing

  const stream = els.canvas.captureStream(24);
  let audioNote = "";
  // Grab the original sound: captureStream first, WebAudio as fallback.
  try {
    const vs = video.captureStream ? video.captureStream() : null;
    const audioTracks = vs ? vs.getAudioTracks() : [];
    if (audioTracks.length) {
      audioTracks.forEach((t) => stream.addTrack(t));
    } else {
      throw new Error("no audio track");
    }
  } catch (e) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ac = new AC();
      const src = ac.createMediaElementSource(video);
      const dest = ac.createMediaStreamDestination();
      src.connect(dest);
      src.connect(ac.destination);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch (e2) {
      audioNote = "Sound could not be captured in this browser, so the output video has no audio.";
    }
  }

  const mime = pickMime();
  const ext = mime.includes("mp4") ? "mp4" : "webm";
  const chunks = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: mime || undefined,
    videoBitsPerSecond: 6_000_000,
  });
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const drawTimer = setInterval(() => {
    if (!video.paused) drawAscii(video, video.videoWidth, video.videoHeight, els.canvas, o);
  }, 1000 / 24);
  const progressTimer = setInterval(() => {
    const pct = video.duration ? Math.min(100, (video.currentTime / video.duration) * 100) : 0;
    els.progressBar.style.width = pct + "%";
    els.progressPct.textContent = Math.round(pct) + "%";
  }, 200);

  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  video.pause();
  video.currentTime = 0;
  await new Promise((r) => { video.onseeked = r; setTimeout(r, 800); });
  recorder.start(250);
  try {
    await video.play();
  } catch (e) {
    // Autoplay with sound blocked: mute and retry, warn about audio.
    video.muted = true;
    audioNote = audioNote || "The browser blocked sound during conversion, so the output may be silent.";
    await video.play();
  }

  await new Promise((resolve) => {
    const check = setInterval(() => {
      if (state.cancelRequested || video.ended) { clearInterval(check); resolve(); }
    }, 200);
  });
  clearInterval(drawTimer);
  clearInterval(progressTimer);
  video.pause();
  if (recorder.state !== "inactive") recorder.stop();
  await done;

  state.converting = false;
  els.convertBtn.disabled = false;
  els.cancelBtn.hidden = true;
  els.progressWrap.hidden = true;
  els.origVideo.onseeked = renderPreview;

  if (state.cancelRequested) {
    els.progressLabel.textContent = "Cancelled";
    showWarn("Conversion cancelled. Nothing was downloaded.");
    return;
  }

  let blob = new Blob(chunks, { type: mime || "video/webm" });
  if (ext === "webm" && isFinite(video.duration)) {
    blob = await fixWebmDuration(blob, video.duration);
  }
  state.resultUrl = URL.createObjectURL(blob);
  els.resultVideo.src = state.resultUrl;
  els.dlVideo.href = state.resultUrl;
  els.dlVideo.download = `${state.fileName}_ascii.${ext}`;
  els.dlVideo.textContent = `Download video (.${ext}, ${(blob.size / 1048576).toFixed(1)} MB)`;
  els.resultNote.textContent =
    (ext === "webm"
      ? "Your browser records WebM, so the file is .webm — it plays in browsers and most players, and uploads fine to Instagram/YouTube after conversion if needed. "
      : "") + audioNote;
  els.resultPane.hidden = false;
  els.resultPane.scrollIntoView({ behavior: "smooth", block: "start" });
}

els.convertBtn.addEventListener("click", convertVideo);
els.cancelBtn.addEventListener("click", () => { state.cancelRequested = true; });

/* ---------- wiring ---------- */
els.drop.addEventListener("click", () => els.fileInput.click());
els.drop.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); els.fileInput.click(); }
});
els.fileInput.addEventListener("change", () => handleFile(els.fileInput.files[0]));
["dragenter", "dragover"].forEach((ev) =>
  els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) =>
  els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.remove("drag"); }));
els.drop.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => e.preventDefault());

[els.width, els.theme, els.colorMode, els.detailChars].forEach((c) =>
  c.addEventListener("input", () => {
    els.widthVal.textContent = els.width.value;
    if (!state.converting) renderPreview();
  }));

els.resetBtn.addEventListener("click", () => {
  els.origVideo.pause();
  els.studio.hidden = true;
  resetResult();
  showError(""); showWarn("");
  els.fileInput.value = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
});
