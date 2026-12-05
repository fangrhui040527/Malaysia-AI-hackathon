import { validateFile, validateMetadata } from './upload-session.js';

const aborted = () => new DOMException('Video analysis cancelled.', 'AbortError');
function check(signal) { if (signal?.aborted) throw aborted(); }

// Register before setting src/currentTime; cancellation removes every listener and timer.
function mediaEvent(video, name, signals, start) {
  return new Promise((resolve, reject) => {
    const clean = () => {
      clearTimeout(timer);
      video.removeEventListener(name, ready); video.removeEventListener('error', error);
      for (const signal of signals) signal?.removeEventListener('abort', cancel);
    };
    const ready = () => { clean(); resolve(); };
    const error = () => { clean(); reject(new Error('This video could not be decoded. Try another MP4 or WebM recording.')); };
    const cancel = () => { clean(); reject(aborted()); };
    const timer = setTimeout(() => { clean(); reject(new Error('Video decoding timed out. Try another recording.')); }, 15000);
    video.addEventListener(name, ready); video.addEventListener('error', error);
    for (const signal of signals) signal?.addEventListener('abort', cancel, { once: true });
    if (signals.some(s => s?.aborted)) { cancel(); return; }
    try { start(); } catch (err) { clean(); reject(err); }
  });
}

export function createVideoSource(video, urls = URL) {
  let url = null, lifetime = new AbortController();
  const close = () => {
    lifetime.abort();
    video.pause(); video.removeAttribute('src'); video.load();
    if (url) urls.revokeObjectURL(url);
    url = null;
  };
  return {
    video, close,
    async load(file) {
      close(); validateFile(file);
      const mine = lifetime = new AbortController();
      url = urls.createObjectURL(file);
      video.loop = false; video.muted = true; video.controls = true;
      try {
        await mediaEvent(video, 'loadeddata', [mine.signal], () => { video.src = url; video.load(); });
        check(mine.signal); validateMetadata(video);
      } catch (err) { if (lifetime === mine) close(); throw err; }
    },
    async seek(t, signal) {
      check(lifetime.signal); check(signal);
      video.pause();
      if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - t) < 1e-7) return;
      await mediaEvent(video, 'seeked', [lifetime.signal, signal], () => { video.currentTime = t; });
      check(signal);
      if (video.readyState < 2) throw new Error('No decoded frame is available at this point in the video.');
    },
  };
}

export function playbackGate() {
  let paused = false;
  const listeners = new Set();
  return {
    get paused() { return paused; },
    pause() { paused = true; },
    resume() { paused = false; for (const wake of [...listeners]) wake(); },
    async wait(signal) {
      check(signal);
      if (!paused) return;
      await new Promise((resolve, reject) => {
        const clean = () => { listeners.delete(wake); signal?.removeEventListener('abort', cancel); };
        const wake = () => { clean(); resolve(); };
        const cancel = () => { clean(); reject(aborted()); };
        listeners.add(wake); signal?.addEventListener('abort', cancel, { once: true });
        if (signal?.aborted) cancel();
      });
      check(signal);
    },
  };
}

export async function sampleVideo({ source, gate, signal, onFrame, fps = 30 }) {
  const duration = source.video.duration;
  for (let i = 0; i / fps < duration; i++) {
    await gate.wait(signal);
    const seconds = i / fps;
    await source.seek(seconds, signal);
    await gate.wait(signal);
    if (await onFrame(seconds * 1000)) return;
    // Yield for controls/paint even when seek/inference complete synchronously.
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  check(signal);
}
