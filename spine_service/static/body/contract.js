// Shared contract for the full-body MVP (/body/). Every module imports names from here.
// Add entries only; never rename or remove one (the rule tables and the 3D model use these strings).
// Plan: docs/plans/2026-12-05-fullbody-mvp.md
import { vertebraName } from "../app/wording.js";

// ---------- Bones ----------
// _L / _R = the PERSON's left / right (not the viewer's).
// Model space: metres, Y up, the person faces +Z, the person's left is +X.
export const SPINE_IDS = [
  "C1", "C2", "C3", "C4", "C5", "C6", "C7",
  "T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12",
  "L1", "L2", "L3", "L4", "L5",
];
const PAIRED = [
  "pelvis", "ribs", "clavicle", "scapula", "humerus", "radius", "ulna", "hand",
  "femur", "patella", "tibia", "fibula", "foot",
];
export const BONE_IDS = [
  "skull", "mandible", ...SPINE_IDS, "sacrum", "coccyx", "sternum",
  ...PAIRED.flatMap((b) => [`${b}_L`, `${b}_R`]),
];

const BONE_WORDS = {
  skull: "skull", mandible: "jaw (mandible)", sacrum: "base of the spine (sacrum)", coccyx: "tailbone (coccyx)",
  sternum: "breastbone (sternum)", pelvis: "hip bone (pelvis)", ribs: "ribs",
  clavicle: "collarbone (clavicle)", scapula: "shoulder blade (scapula)", humerus: "upper arm bone (humerus)",
  radius: "forearm bone, thumb side (radius)", ulna: "forearm bone, little-finger side (ulna)",
  hand: "wrist and hand bones", femur: "thigh bone (femur)", patella: "kneecap (patella)",
  tibia: "shin bone (tibia)", fibula: "outer shin bone (fibula)", foot: "ankle and foot bones",
};
export function boneName(id) {
  if (SPINE_IDS.includes(id)) return vertebraName(id); // "Upper-back bone 6 (T6)"
  const m = /^(.+)_(L|R)$/.exec(id);
  if (m) return `${m[2] === "L" ? "Left" : "Right"} ${BONE_WORDS[m[1]]}`;
  return BONE_WORDS[id] ? BONE_WORDS[id][0].toUpperCase() + BONE_WORDS[id].slice(1) : id;
}

// Highlight levels shared by the 3D viewer, the rule engine and the UI. Colours match /scan.
export const LEVELS = { watch: "#f7d079", check: "#ff9b84", info: "#60dfc2" };

// ---------- Pain body map ----------
// Regions the user can tap on the start screen. Ids are sent to /coach; bones = what each region covers.
export const PAIN_REGIONS = {
  head: { label: "Head", bones: ["skull"] },
  neck: { label: "Neck", bones: ["C1", "C2", "C3", "C4", "C5", "C6", "C7"] },
  upper_back: { label: "Upper back", bones: ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12", "ribs_L", "ribs_R"] },
  lower_back: { label: "Lower back", bones: ["L1", "L2", "L3", "L4", "L5", "sacrum"] },
  shoulder_L: { label: "Left shoulder", bones: ["clavicle_L", "scapula_L", "humerus_L"] },
  shoulder_R: { label: "Right shoulder", bones: ["clavicle_R", "scapula_R", "humerus_R"] },
  elbow_L: { label: "Left elbow", bones: ["humerus_L", "radius_L", "ulna_L"] },
  elbow_R: { label: "Right elbow", bones: ["humerus_R", "radius_R", "ulna_R"] },
  wrist_L: { label: "Left wrist or hand", bones: ["radius_L", "ulna_L", "hand_L"] },
  wrist_R: { label: "Right wrist or hand", bones: ["radius_R", "ulna_R", "hand_R"] },
  hip_L: { label: "Left hip", bones: ["pelvis_L", "femur_L"] },
  hip_R: { label: "Right hip", bones: ["pelvis_R", "femur_R"] },
  knee_L: { label: "Left knee", bones: ["femur_L", "patella_L", "tibia_L", "fibula_L"] },
  knee_R: { label: "Right knee", bones: ["femur_R", "patella_R", "tibia_R", "fibula_R"] },
  shin_L: { label: "Left shin", bones: ["tibia_L", "fibula_L"] },
  shin_R: { label: "Right shin", bones: ["tibia_R", "fibula_R"] },
  ankle_L: { label: "Left ankle or foot", bones: ["fibula_L", "foot_L"] },
  ankle_R: { label: "Right ankle or foot", bones: ["fibula_R", "foot_R"] },
};

// ---------- Metrics ----------
// Computed per frame by the session engine (body/angles.js). Degrees unless the unit says otherwise.
// "img" = from the 2D image landmarks (needs the stated view); "world" = from MediaPipe world landmarks.
export const METRICS = {
  knee_flex_L: "world; 0 = straight, + = bent", knee_flex_R: "world; 0 = straight, + = bent",
  knee_valgus_L: "img, front view; frontal-plane projection angle, + = knee caves inward",
  knee_valgus_R: "img, front view; frontal-plane projection angle, + = knee caves inward",
  hip_flex_L: "world; 0 = standing, + = thigh forward", hip_flex_R: "world; 0 = standing, + = thigh forward",
  ankle_roll_L: "img, front view; + = sole turns inward (inversion proxy, low confidence)",
  ankle_roll_R: "img, front view; + = sole turns inward (inversion proxy, low confidence)",
  trunk_ext: "img, side view; shoulder-hip line vs vertical, + = leaning back (arching), - = leaning forward",
  trunk_lat: "img, front view; + = trunk leans to the person's left",
  shoulder_elev_L: "world; arm vs trunk, 0 = by the side, 180 = straight overhead",
  shoulder_elev_R: "world; arm vs trunk, 0 = by the side, 180 = straight overhead",
  elbow_flex_L: "world; 0 = straight", elbow_flex_R: "world; 0 = straight",
  wrist_height_L: "ratio of torso length; + = wrist above shoulder",
  wrist_height_R: "ratio of torso length; + = wrist above shoulder",
  shoulder_tilt: "img, front view; + = the person's left shoulder higher",
  pelvis_drop: "img, front view; + = the person's left hip lower",
  neck_fwd: "img, side view; shoulder-ear line vs vertical, + = head ahead",
  cva: "img, side view; craniovertebral angle (shoulder centre stands in for C7), lower = more forward head",
  hip_height: "ratio of leg length above the standing baseline (jumps)",
  absorb_ms: "ms from landing contact to deepest knee bend (jumps); short = stiff landing",
  overstride: "ratio of leg length; heel ahead of hip at foot strike, side view",
  cadence: "steps per minute, rolling",
  sway: "ratio of torso length; hip-centre wobble during a balance hold",
};

// ---------- Drills ----------
// A drill is a movement the engine knows how to cut into reps. events = named moments inside one rep;
// the engine stores every metric at each event so rules can test "knee_valgus_R at bottom".
export const DRILLS = {
  lunge: { view: "front", feet: true, events: ["bottom"], side: true, say: "Lunge forward, then step back. Ten times." },
  jump_land: { view: "front", feet: true, events: ["contact", "deepest"], say: "Jump up and land softly. Eight times." },
  serve: { view: "side", feet: true, events: ["trophy", "contact"], say: "Shadow serve, no ball. Twelve times." },
  gait: { view: "side", feet: true, events: ["strike"], say: "Jog on the spot, or walk across the frame, for thirty seconds." },
  overhead_reach: { view: "front", feet: false, events: ["top"], say: "Raise both arms straight overhead, then lower. Eight times." },
  balance: { view: "front", feet: true, events: ["hold"], side: true, say: "Stand on one leg for twenty seconds, then switch." },
  hold_side: { view: "side", feet: false, events: ["hold"], say: "Stand side-on, relaxed, for five seconds." },
  hold_front: { view: "front", feet: true, events: ["hold"], say: "Face the camera, stand tall, for five seconds." },
};

// ---------- Modes ----------
export const MODES = {
  badminton: { label: "Badminton", drills: ["lunge"] },
  tennis: { label: "Tennis", drills: ["serve"] },
  basketball: { label: "Basketball", drills: ["jump_land"] },
  running: { label: "Running", drills: ["gait"] },
  swimming: { label: "Swimming (dryland)", drills: ["overhead_reach"] },
  pickleball: { label: "Pickleball", drills: ["lunge", "balance"] },
  posture: { label: "Everyday posture", drills: ["hold_side", "hold_front"] },
  kids: { label: "Kids posture", drills: ["hold_side", "hold_front"], minAge: 6, maxAge: 17 },
};

/**
 * One frame pushed into the session engine.
 * @typedef {{ t: number, lm: {x:number,y:number,z:number,visibility:number}[], world: ({x:number,y:number,z:number}[]|null), aspect?: number }} Frame
 *   aspect = video width / height (optional; the session engine also takes it in createSession, default 4/3).
 *   lm = MediaPipe Pose 33 landmarks, normalised 0..1, RAW (unmirrored) camera image. world = metres, hip-centred.
 *
 * One completed repetition.
 * @typedef {{
 *   drill: string, index: number, side: ("L"|"R"|null), tStart: number, tEnd: number,
 *   events: Object<string, { t: number, metrics: Object<string, number> }>,
 *   peak: Object<string, number>,      // max over the rep for each metric
 *   quality: { view: string, visibility: number, ok: boolean }
 * }} Rep
 *
 * One fired rule (made by body/rules.js, shown by the UI, sent to /coach, drawn by the 3D viewer).
 * @typedef {{ rule: string, level: ("watch"|"check"), bones: string[], metric: string, value: number,
 *   threshold: number, count: number, outOf: number, cue: string, evidence: string[] }} Flag
 *
 * Pose for the 3D skeleton: joint -> [x, y, z] degrees.
 *   Spine keys (C1..L5, pelvis, shoulder_girdle, skull) follow SpinalStatus.bones (x = forward bend, z = lean
 *   to the person's left). Limb keys: hip_L/R [flex, abd, rot], knee_L/R [flex, valgus, 0],
 *   ankle_L/R [dorsiflex, inversion, 0], shoulder_L/R [flex, abd, rot], elbow_L/R [flex, 0, 0].
 * @typedef {Object<string, number[]>} SkeletonPose
 */
