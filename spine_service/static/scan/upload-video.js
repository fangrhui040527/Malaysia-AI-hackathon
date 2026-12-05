import { sampleVideo } from '../body/upload-media.js';
import { createScanUpload } from './upload-session.js';
import { cropBox } from './protocol.js';

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const done = () => { signal.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(done, ms);
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

export async function openUploadSocket(signal, makeSocket = () => new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws/infer')) {
  const socket = makeSocket();
  let pending = null, lastSend = -Infinity;
  const fail = err => { pending?.reject(err); pending = null; };
  const abort = () => { fail(signal.reason); socket.close(); };
  signal.addEventListener('abort', abort, { once: true });
  socket.onmessage = event => {
    let data;
    try { data = JSON.parse(event.data); } catch { fail(new Error('Invalid inference reply. Retry the clip.')); return; }
    if (!pending?.request) return;
    if (data.error) { fail(new Error('The local spine service could not measure this frame. Retry the clip.')); return; }
    const { request } = pending;
    if (data.session_id !== request.session_id || data.step !== request.step || data.timestamp_ms !== request.timestamp_ms) return;
    pending.resolve(data); pending = null;
  };
  const closed = () => fail(new Error('The local spine service disconnected. Retry the clip.'));
  socket.onclose = closed;
  socket.onerror = closed;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Connecting to the local spine service timed out.')), 10000);
      pending = { reject: err => { clearTimeout(timer); reject(err); } };
      socket.onopen = () => { clearTimeout(timer); pending = null; resolve(); };
      if (signal.aborted) abort();
    });
  } catch (err) { signal.removeEventListener('abort', abort); socket.close(); throw err; }
  return {
    async infer(request) {
      signal.throwIfAborted();
      if (pending) throw new Error('An inference request is already pending.');
      await wait(Math.max(0, Math.ceil(1000 / 15 - (performance.now() - lastSend))), signal);
      signal.throwIfAborted();
      if (socket.readyState !== 1) throw new Error('The local spine service is unavailable.');
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => fail(new Error('Spine inference timed out. Retry the clip.')), 10000);
        pending = { request, resolve: data => { clearTimeout(timer); resolve(data); }, reject: err => { clearTimeout(timer); reject(err); } };
        lastSend = performance.now();
        try { socket.send(JSON.stringify(request)); } catch (err) { fail(err); }
      });
    },
    close() { signal.removeEventListener('abort', abort); fail(new Error('Analysis closed.')); socket.close(); },
  };
}

export async function analyzeScanUpload({ source, gate, signal, progress, loadTracker, previous = null,
  connect = openUploadSocket }) {
  const session = previous?.session ?? 'upload-' + crypto.randomUUID();
  const tracker = await loadTracker();
  let connection;
  const crop = document.createElement('canvas'), ctx = crop.getContext('2d');
  const engine = createScanUpload(previous?.missing ?? undefined);
  try {
    signal.throwIfAborted();
    connection = await connect(signal);
    const video = source.video, aspect = video.videoWidth / video.videoHeight;
    await sampleVideo({ source, gate, signal, fps: 15, onFrame: async t => {
      const lm = tracker.detectForVideo(video, t + 1).landmarks?.[0] ?? [];
      const candidate = engine.prepare(t, lm, aspect);
      if (candidate) {
        const box = cropBox(lm, video.videoWidth, video.videoHeight);
        if (box) {
          const scale = Math.min(1, 512 / box.h);
          crop.width = Math.max(2, Math.round(box.w * scale)); crop.height = Math.max(2, Math.round(box.h * scale));
          ctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, crop.width, crop.height);
          const data = await connection.infer({ session_id: session, step: candidate.step, timestamp_ms: Math.round(t),
            image_b64: crop.toDataURL('image/jpeg', .85).split(',')[1] });
          signal.throwIfAborted();
          engine.accept(candidate, data);
        }
      }
      progress(engine.progress, t, lm, { drawPose() {} });
      return engine.done;
    } });
    const outcome = engine.end();
    const frames = [...(previous?.frames ?? []), ...outcome.frames];
    if (new TextEncoder().encode(JSON.stringify(frames)).length > 8 * 1024 * 1024) throw new Error('Scan data exceeds the report limit. Retry with a shorter clip.');
    return { session, frames, missing: outcome.missing };
  } finally { tracker.close(); connection?.close(); crop.width = crop.height = 0; }
}
