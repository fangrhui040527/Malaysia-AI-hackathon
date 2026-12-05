import { createVideoSource, playbackGate, sampleVideo } from './upload-media.js';
import { createLungeUpload, usableLunge } from './upload-session.js';
import { createRecorder } from './replay.js';

export async function analyzeUpload({ source, gate, signal, ctx, progress, loadCapture = () => import('./capture.js') }) {
  const capture = await loadCapture();
  signal.throwIfAborted();
  const tracker = await capture.loadTracker();
  const recorder = createRecorder();
  let best = 0;
  const engine = createLungeUpload({ onRep(rep) {
    if (!usableLunge(rep)) return;
    const score = capture.repScore(rep, ctx);
    if (score > best) { best = score; recorder.keep(rep.tStart - 300, rep.tEnd + 300); }
  } });
  try {
    signal.throwIfAborted();
    const video = source.video, aspect = video.videoWidth / video.videoHeight;
    await sampleVideo({ source, gate, signal, onFrame: async t => {
      const pose = tracker.detectForVideo(video, t + 1);
      const lm = pose.landmarks?.[0] ?? [];
      await recorder.add(t, video, lm);
      signal.throwIfAborted();
      engine.push({ t, lm, world: pose.worldLandmarks?.[0], aspect });
      progress(engine.progress, t, lm, capture);
      return engine.done;
    } });
    signal.throwIfAborted();
    const result = engine.end();
    result.replay = capture.buildReplay(result.blocks.map(b => ({ ...b, reps: b.reps.filter(usableLunge) })), recorder, ctx, aspect, false);
    return result;
  } finally { recorder.clear(); tracker.close(); }
}

export function mountUpload({ ui, context, complete, back, run = analyzeUpload, describe = (p, t, duration) => `${(t / 1000).toFixed(1)} / ${duration.toFixed(1)} s · ${p.detected_reps}/10 detected · ${p.usable_reps} usable. ${p.hint}` }) {
  const source = createVideoSource(ui.video);
  let generation = 0, controller = null, gate = null, ready = false;
  function controls(running) {
    ui.file.disabled = running;
    ui.start.disabled = running || !ready;
    ui.pause.disabled = !running;
    ui.video.controls = !running;
    ui.pause.textContent = 'Pause';
  }
  function reset() {
    generation++; controller?.abort(); controller = null;
    source.close(); ready = false; ui.file.value = '';
    ui.overlay.getContext('2d').clearRect(0, 0, ui.overlay.width, ui.overlay.height);
    controls(false); ui.status.textContent = 'Choose a recording to preview.';
  }
  ui.file.onchange = async () => {
    const mine = ++generation;
    ready = false; controls(false);
    ui.overlay.getContext('2d').clearRect(0, 0, ui.overlay.width, ui.overlay.height);
    ui.status.textContent = 'Opening video…';
    try {
      await source.load(ui.file.files[0]);
      if (mine !== generation) return;
      ready = true; controls(false);
      ui.status.textContent = `${source.video.duration.toFixed(1)} seconds. Preview your clip, then start analysis from the beginning.`;
    } catch (err) { if (mine === generation) ui.status.textContent = err.message; }
  };
  ui.start.onclick = async () => {
    if (!ready || controller) return;
    const mine = ++generation;
    controller = new AbortController(); gate = playbackGate(); controls(true);
    ui.video.pause(); ui.status.textContent = 'Loading the pose tracker…';
    let result;
    try {
      result = await run({ source, gate, signal: controller.signal, ctx: context(), progress(p, t, lm, capture) {
        if (mine !== generation) return;
        capture.drawPose(ui.overlay, ui.video, lm);
        ui.status.textContent = describe(p, t, source.video.duration);
      } });
      if (mine !== generation) { result.replay?.close(); return; }
      reset();
      await complete(result);
    } catch (err) {
      if (mine !== generation) return;
      ui.status.textContent = `${err.message} You can retry from the beginning or choose another recording.`;
    } finally {
      if (mine === generation) { controller = null; controls(false); }
    }
  };
  ui.pause.onclick = () => {
    if (!controller) return;
    if (gate.paused) gate.resume(); else gate.pause();
    ui.pause.textContent = gate.paused ? 'Resume' : 'Pause';
  };
  ui.reset.onclick = reset;
  ui.back.onclick = () => { reset(); back(); };
  window.addEventListener('pagehide', reset);
  controls(false);
  return { reset };
}
