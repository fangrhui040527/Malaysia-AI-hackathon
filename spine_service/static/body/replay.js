import { LEVELS } from "./contract.js";

const LINKS = [
  [0, 7], [0, 8], [7, 11], [8, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];

function bounded(value, min, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : max;
}

export function createRecorder({ fps = 15, seconds = 20, width = 480 } = {}) {
  fps = bounded(fps, 1, 15);
  seconds = bounded(seconds, 1, 20);
  width = Math.floor(bounded(width, 1, 480));
  const limit = Math.floor(fps * seconds);
  const interval = 1000 / fps;
  const frames = [];
  let pin = null;
  let pending = null;
  let lastT = -Infinity;

  const isPinned = ({ t }) => pin && t >= pin.start && t <= pin.end;

  function evict(index) {
    const [frame] = frames.splice(index, 1);
    frame.bitmap.close();
  }

  return {
    add(t, video, lm) {
      if (!Number.isFinite(t) || !video?.videoWidth || !video.videoHeight || video.readyState < 2) return;
      while (frames.length) {
        const expired = frames.findIndex((frame) => t - frame.t > seconds * 1000 && !isPinned(frame));
        if (expired === -1) break;
        evict(expired);
      }
      if (pending) return pending.promise;
      if (t + 1e-6 < lastT + interval || typeof globalThis.createImageBitmap !== "function") return;

      // Reserve a slot before decoding so the pending bitmap counts toward the cap.
      // Keep at least half the ring available for newer reps when the pinned clip is long.
      if (frames.length >= limit) {
        const free = frames.filter((frame) => !isPinned(frame));
        const index = free.length >= Math.max(1, Math.ceil(limit / 2)) ? frames.indexOf(free[0]) : 0;
        evict(index);
      }

      const resizeWidth = Math.min(width, video.videoWidth);
      const resizeHeight = Math.max(1, Math.round(resizeWidth * video.videoHeight / video.videoWidth));
      const landmarks = lm?.map((point) => ({ ...point }));
      lastT = t;
      const capture = pending = { keep: true };
      capture.promise = (async () => {
        try {
          const bitmap = await globalThis.createImageBitmap(video, { resizeWidth, resizeHeight, resizeQuality: "medium" });
          // The user may end or leave while the browser is still creating the image.
          if (capture.keep) frames.push({ t, bitmap, lm: landmarks });
          else bitmap.close();
        } catch { /* A video frame can disappear before it can be decoded. */ }
        finally { if (pending === capture) pending = null; }
      })();
      return capture.promise;
    },
    // A candidate may outlive the rolling window. Its frames still count toward the same cap.
    keep(tStart, tEnd) { pin = { start: tStart, end: tEnd }; },
    clip(tStart, tEnd, { take = false } = {}) {
      const selected = frames.filter(({ t }) => t >= tStart && t <= tEnd);
      if (take) {
        // End recording and let the replay own just the selected bitmaps until dismissal.
        for (const frame of selected) frames.splice(frames.indexOf(frame), 1);
      }
      return {
        frames: selected,
        close() {
          if (take) for (const frame of selected.splice(0)) frame.bitmap.close();
        },
      };
    },
    clear() {
      if (pending) pending.keep = false;
      pending = null;
      pin = null;
      lastT = -Infinity;
      for (const frame of frames.splice(0)) frame.bitmap.close();
    },
  };
}

export function worstRep(reps, scoreFn) {
  let worst, max = -Infinity;
  for (const rep of reps) {
    const score = scoreFn(rep);
    if (Number.isFinite(score) && score > max) {
      worst = rep;
      max = score;
    }
  }
  return worst;
}

const visible = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5;

function drawPose(ctx, lm, w, h, { color, dashed = false, highlight = [], level = "check" }) {
  if (!lm?.length) return;
  const line = Math.max(2, w / 200);
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.lineCap = "round";
  ctx.setLineDash(dashed ? [line * 2, line * 2] : []);
  ctx.beginPath();
  for (const [i, j] of LINKS) {
    const a = lm[i], b = lm[j];
    if (!visible(a) || !visible(b)) continue;
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
  }
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.fillStyle = ctx.strokeStyle = LEVELS[level] ?? LEVELS.check;
  for (const i of highlight) {
    const p = lm[i];
    if (!visible(p)) continue;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, line * 3, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, line, 0, 2 * Math.PI);
    ctx.fill();
  }
}

export function playReplay(canvas, clip, {
  speed = 0.25, freezeAt, freezeMs = 2500, ghost, highlight = [], mirror = true, level = "check",
} = {}) {
  const ctx = canvas.getContext("2d");
  const { frames } = clip;
  if (!ctx || !frames.length) return { stop() {} };

  const first = frames[0];
  const last = frames.at(-1);
  const w = canvas.width = first.bitmap.width;
  const h = canvas.height = first.bitmap.height;
  const freezeFrame = Number.isFinite(freezeAt) ? frames.reduce((closest, frame) =>
    Math.abs(frame.t - freezeAt) < Math.abs(closest.t - freezeAt) ? frame : closest) : null;
  const rate = speed > 0 ? speed : 0.25;
  const freezeStart = freezeFrame ? (freezeFrame.t - first.t) / rate : Infinity;
  const pause = freezeFrame ? Math.max(0, freezeMs) : 0;
  const loopMs = (last.t - first.t + 1000 / 15) / rate + pause;
  const corrected = freezeFrame?.lm?.length && ghost ? ghost(freezeFrame.lm) : null;
  let requestId, start, previous, wasFrozen;

  function paint(now) {
    start ??= now;
    const pos = (now - start) % loopMs;
    const frozen = pos >= freezeStart && pos < freezeStart + pause;
    const frameTime = first.t + (pos - (pos >= freezeStart + pause ? pause : 0)) * rate;
    const frame = frozen ? freezeFrame : frames.findLast((image) => image.t <= frameTime) ?? first;
    if (frame !== previous || frozen !== wasFrozen) {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(frame.bitmap, 0, 0, w, h);
      drawPose(ctx, frame.lm, w, h, { color: "#eef3fa", highlight, level });
      if (frozen) drawPose(ctx, corrected, w, h, { color: LEVELS.info, dashed: true });
      ctx.restore();
      previous = frame;
      wasFrozen = frozen;
    }
    requestId = requestAnimationFrame(paint);
  }

  requestId = requestAnimationFrame(paint);
  return {
    stop() {
      cancelAnimationFrame(requestId);
      ctx.clearRect(0, 0, w, h);
    },
  };
}
