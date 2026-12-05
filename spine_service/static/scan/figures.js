// Stick-figure pose illustrations (inline SVG). Viewed as the camera sees the person.
const S = 'fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"';
const A = 'fill="none" stroke="var(--accent-2)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"';
const svg = (body, label) =>
  `<svg viewBox="0 0 160 180" role="img" aria-label="${label}">${body}</svg>`;
// Seen from behind, so the person's left is on the left; the right bend is this drawing mirrored.
const bendLeft = `
    <circle cx="51" cy="25" r="15" ${S}/>
    <path d="M80 104 L59 46 M41 63 L83 48 M41 63 L58 136 M83 48 L101 98 M80 104 L66 166 M80 104 L94 166" ${S}/>
    <path d="M78 98 L62 54" ${A} stroke-dasharray="4 7"/>
    <path d="M104 26 Q90 4 68 8 M76 2 L68 8 L76 15" ${A}/>`;

export const FIGURES = {
  front: svg(`
    <circle cx="80" cy="26" r="15" ${S}/>
    <circle cx="74" cy="25" r="1.8" fill="currentColor"/><circle cx="86" cy="25" r="1.8" fill="currentColor"/>
    <path d="M58 52 H102 M80 42 V104 M58 52 L52 104 M102 52 L108 104 M80 104 L66 166 M80 104 L94 166" ${S}/>`,
  "Standing, facing the camera, arms by the sides"),
  side: svg(`
    <circle cx="80" cy="26" r="15" ${S}/>
    <path d="M94 24 L100 28 L94 31" ${S} stroke-width="5"/>
    <path d="M80 42 V104 M80 52 L84 104 M80 104 L74 166 M80 104 L86 166" ${S}/>
    <path d="M18 92 H44 M36 84 L44 92 L36 100" ${A}/>`,
  "Standing sideways, one shoulder toward the camera"),
  back: svg(`
    <circle cx="80" cy="26" r="15" ${S}/>
    <path d="M58 52 H102 M80 42 V104 M58 52 L52 104 M102 52 L108 104 M80 104 L66 166 M80 104 L94 166" ${S}/>
    <path d="M80 50 V100" ${A} stroke-dasharray="4 7"/>`,
  "Standing with the back to the camera"),
  bendLeft: svg(bendLeft, "Back to the camera, bending to the left, left hand sliding down the leg"),
  bendRight: svg(`<g transform="translate(160 0) scale(-1 1)">${bendLeft}</g>`,
    "Back to the camera, bending to the right, right hand sliding down the leg"),
  arms: svg(`
    <circle cx="80" cy="26" r="15" ${S}/>
    <circle cx="74" cy="25" r="1.8" fill="currentColor"/><circle cx="86" cy="25" r="1.8" fill="currentColor"/>
    <path d="M14 54 H146 M80 42 V104 M80 104 L66 166 M80 104 L94 166" ${S}/>
    <path d="M22 76 V60 M138 76 V60" ${A}/>`,
  "Facing the camera, both arms out to the side at shoulder height"),
  walk: svg(`
    <circle cx="80" cy="26" r="15" ${S}/>
    <path d="M80 42 V100 M80 54 L62 92 M80 54 L98 88 M80 100 L60 164 M80 100 L102 160" ${S}/>
    <path d="M124 150 V112 M114 122 L124 110 L134 122" ${A}/>`,
  "Walking toward the camera"),
};
