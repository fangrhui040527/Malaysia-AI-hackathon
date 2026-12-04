const REPEAT_MS = 3000;
const recent = new Map();
let muted = false;
let audio;

export function say(text, { lang = "en-GB", rate = 0.95 } = {}) {
  const speech = globalThis.speechSynthesis;
  const Utterance = globalThis.SpeechSynthesisUtterance;
  if (muted || !text || !speech || !Utterance) return;

  const now = performance.now();
  for (const [cue, at] of recent) {
    if (now - at >= REPEAT_MS) recent.delete(cue);
  }
  if (recent.has(text)) return;

  // Some platform voices send text to an online service. Keep cues on-device.
  const local = speech.getVoices().filter((voice) => voice.localService);
  const language = lang.split("-")[0];
  const voice = local.find((entry) => entry.lang === lang)
    ?? local.find((entry) => entry.lang.split("-")[0] === language)
    ?? local.find((entry) => entry.default) ?? local[0];
  if (!voice) return;

  const utterance = new Utterance(text);
  utterance.lang = lang;
  utterance.rate = rate;
  utterance.voice = voice;
  recent.set(text, now);
  speech.cancel();
  speech.speak(utterance);
}

export function beep() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (muted || !Audio) return;
  try {
    audio ??= new Audio();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime;
    const end = start + 0.18;
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  } catch { /* Sound is optional when audio is unavailable or blocked. */ }
}

export function setMuted(value) {
  muted = Boolean(value);
  if (muted) globalThis.speechSynthesis?.cancel();
}
