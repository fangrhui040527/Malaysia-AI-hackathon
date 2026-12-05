// Upload-specific policy around the existing lunge engine. No DOM or media storage.
import { analyzePose } from '../scan/protocol.js';
import { checkSetup } from './camera.js';
import { createSession } from './session.js';

export const MAX_VIDEO_BYTES = 500000000;
export const MAX_VIDEO_SECONDS = 120;
const TARGET = 10, ACTIVE_MS = 90000;

export function validateFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) throw new Error('Choose a non-empty MP4 or WebM video.');
  if (file.size > MAX_VIDEO_BYTES) throw new Error('This video exceeds 500 MB. Choose a smaller recording.');
  const mime = (file.type || '').split(';')[0].toLowerCase();
  if (!/\.(mp4|webm)$/i.test(file.name || '') || (mime && !['video/mp4', 'video/webm', 'application/octet-stream'].includes(mime)))
    throw new Error('Choose an MP4 or WebM video. Other formats are not supported.');
}

export function validateMetadata(video) {
  if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Cannot determine this video’s duration. Export it as a finite MP4 or WebM and try again.');
  if (video.duration > MAX_VIDEO_SECONDS) throw new Error('This video exceeds 2 minutes. Choose a shorter recording.');
  if (!(video.videoWidth > 0 && video.videoHeight > 0)) throw new Error('No decodable video was found. Choose a supported MP4 or WebM recording.');
}

export function usableLunge(rep) {
  const m = rep.events?.bottom?.metrics;
  return rep.quality?.ok === true && ['L', 'R'].includes(rep.side)
    && Number.isFinite(m?.['knee_valgus_' + rep.side]);
}

export function coverageFor(reps) {
  const usable = reps.filter(usableLunge);
  return { upload: 1, detected_reps: reps.length, usable_reps: usable.length, target_reps: TARGET,
    limited: Number(usable.length < TARGET), fatigue_samples: usable.length,
    measured_sides: new Set(usable.map(r => r.side)).size };
}

export function coverageText(c) {
  if (!c) return '';
  return `${c.limited ? 'Limited assessment' : 'Recorded-video assessment'}: ${c.usable_reps} usable lunges out of ${c.detected_reps} detected (target ${c.target_reps}).`
    + (c.limited ? ' More clear repetitions are needed for a full set; unflagged areas are not proof of good form.' : '');
}

export function createLungeUpload(options = {}) {
  let session = null, started = null, lastT = -Infinity, result = null, stopReason = null;
  let hint = 'Looking for a front view with both feet visible.';
  return {
    get done() { return stopReason !== null; },
    get progress() { return { ...coverageFor(session?.reps ?? []), hint, started, stop_reason: stopReason }; },
    push(frame) {
      if (stopReason || !Number.isFinite(frame?.t) || frame.t <= lastT) return;
      lastT = frame.t;
      if (!session) {
        const setup = checkSetup(analyzePose(frame.lm, frame.aspect), frame.lm, 'lunge');
        hint = setup.message;
        if (!setup.ok) return;
        started = frame.t;
        session = createSession({ ...options, mode: 'badminton', drill: 'lunge', aspect: frame.aspect });
      }
      // Do not let a frame beyond the limit complete another rep.
      if (frame.t - started >= ACTIVE_MS) { stopReason = 'time_limit'; return; }
      session.push(frame);
      hint = session.status === 'setup' ? 'Tracking is limited. Keep the front view and both feet visible in the recording.' : 'Analyzing recorded lunges…';
      if (session.reps.length >= TARGET) stopReason = 'target';
    },
    end() {
      if (result) return result;
      stopReason ??= 'ended';
      const block = session?.end();
      const coverage = { ...coverageFor(block?.reps ?? []), stop_reason: stopReason };
      if (!coverage.usable_reps) throw new Error('No usable complete lunges were found. Use a front-view recording with both feet visible and lunge forward, then step back.');
      result = { mode: 'badminton', demo: false, blocks: [block], coverage, replay: null };
      return result;
    },
  };
}
