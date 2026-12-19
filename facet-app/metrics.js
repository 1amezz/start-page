// Pure measurement code: landmarks (MediaPipe 478 points) + pixels -> metrics. No UI in here.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
export const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

/* ---------- geometry (pixel space, rolled upright so tilted heads compare fairly) ---------- */
export function toPoints(lm, w, h) {
  let P = lm.map(p => ({ x: p.x * w, y: p.y * h }));
  const a = P[468] || P[133], b = P[473] || P[362];
  const roll = Math.atan2(b.y - a.y, b.x - a.x);
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, c = Math.cos(-roll), s = Math.sin(-roll);
  const U = P.map(p => ({ x: cx + (p.x - cx) * c - (p.y - cy) * s, y: cy + (p.x - cx) * s + (p.y - cy) * c }));
  return { P, U, roll: roll * 180 / Math.PI };
}
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const ang = (a, v, b) => { const x = Math.atan2(a.y - v.y, a.x - v.x), y = Math.atan2(b.y - v.y, b.x - v.x); let r = Math.abs(x - y) * 180 / Math.PI; return r > 180 ? 360 - r : r; };

const PAIRS = [[33, 263], [133, 362], [61, 291], [234, 454], [58, 288], [172, 397], [70, 300], [105, 334], [107, 336], [129, 358], [93, 323], [159, 386], [145, 374], [50, 280], [205, 425]];

export function shapeMetrics(lm, w, h) {
  const { U, roll } = toPoints(lm, w, h);
  const ipd = d(U[468] || mid(U[33], U[133]), U[473] || mid(U[362], U[263]));
  const faceW = d(U[234], U[454]);
  const out = {};
  // symmetry: mirror every pair across the face midline
  const xm = mean([10, 168, 6, 1, 2, 152].map(i => U[i].x));
  const off = PAIRS.map(([l, r]) => Math.hypot(((U[l].x + U[r].x) / 2 - xm), (U[l].y - U[r].y)) / ipd);
  out.symmetry = clamp(100 - mean(off) * 330, 0, 100);
  // proportions
  const mid3 = d(U[9], U[2]), low3 = d(U[2], U[152]);
  out.lowerThird = low3 / mid3;
  out.jawCheek = d(U[58], U[288]) / faceW;
  out.fwhr = faceW / d(U[9], U[0]);
  out.chinAngle = ang(U[172], U[152], U[397]);
  out.faceLW = d(U[10], U[152]) / faceW;
  out.foreheadW = d(U[54], U[284]) / faceW;
  // eyes
  const tilt = (i, o) => Math.atan2(-(U[o].y - U[i].y), Math.abs(U[o].x - U[i].x)) * 180 / Math.PI;
  out.canthalTilt = (tilt(133, 33) + tilt(362, 263)) / 2;
  out.eyeOpen = (d(U[159], U[145]) / d(U[33], U[133]) + d(U[386], U[374]) / d(U[362], U[263])) / 2;
  out.eyeSpacing = d(U[133], U[362]) / ((d(U[33], U[133]) + d(U[362], U[263])) / 2);
  out.browLift = (d(U[105], U[159]) + d(U[334], U[386])) / 2 / ipd;
  out.browAsym = Math.abs(d(U[105], U[159]) - d(U[334], U[386])) / ipd;
  out.noseMouth = d(U[129], U[358]) / d(U[61], U[291]);
  out.ipdFace = ipd / faceW;
  out._ipd = ipd; out._roll = roll;
  return out;
}

export function poseFromMatrix(m) {
  if (!m) return null;
  const R02 = m[8], R12 = m[9], R22 = m[10], R00 = m[0], R10 = m[1];
  return { yaw: Math.atan2(R02, R22) * 180 / Math.PI, pitch: Math.atan2(-R12, Math.hypot(R02, R22)) * 180 / Math.PI, roll: Math.atan2(R10, R00) * 180 / Math.PI };
}
export function poseFromLandmarks(lm) {
  // fallback when no head matrix: nose offset between the cheeks (yaw) and nose height between eyes and mouth (pitch)
  const fw = lm[454].x - lm[234].x; const yaw = ((lm[1].x - (lm[234].x + lm[454].x) / 2) / fw) * 120;
  const eyeY = (lm[33].y + lm[263].y) / 2, mouthY = lm[13].y; const pitch = (((lm[1].y - eyeY) / (mouthY - eyeY)) - 0.58) * 90;
  return { yaw, pitch, roll: Math.atan2(lm[263].y - lm[33].y, lm[263].x - lm[33].x) * 180 / Math.PI };
}

/* ---------- pixels: skin, eye area, brows, stubble ---------- */
const srgb = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
function lab(r, g, b) {
  const R = srgb(r), G = srgb(g), B = srgb(b);
  let X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; X = f(X); Y = f(Y); Z = f(Z);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
// sample an ellipse patch; returns per-pixel Lab arrays
function patch(img, W, cx, cy, rx, ry) {
  const H = img.length / 4 / W, L = [], A = [], B = [];
  const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx)), y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
    const i = (y * W + x) * 4, c = lab(img[i], img[i + 1], img[i + 2]); L.push(c[0]); A.push(c[1]); B.push(c[2]);
  }
  return { L, A, B, n: L.length };
}
const pm = p => ({ L: mean(p.L), A: mean(p.A), B: mean(p.B), sdL: sd(p.L) });

export function skinMetrics(imageData, W, H, lm) {
  const img = imageData.data, { U, P } = toPoints(lm, W, H);
  const ipd = d(U[468] || mid(U[33], U[133]), U[473] || mid(U[362], U[263])), faceW = d(P[234], P[454]);
  const at = (i, dx = 0, dy = 0) => ({ x: P[i].x + dx, y: P[i].y + dy });
  const out = {}, q = {};
  // reference cheeks
  const cR = patch(img, W, P[50].x, P[50].y, ipd * .16, ipd * .12), cL = patch(img, W, P[280].x, P[280].y, ipd * .16, ipd * .12);
  const fh = mid(P[9], P[10]), fore = patch(img, W, fh.x, fh.y - ipd * .05, ipd * .26, ipd * .1);
  if (cR.n < 20 || cL.n < 20 || fore.n < 20) return null;
  const mR = pm(cR), mL = pm(cL), mF = pm(fore), cheekL = (mR.L + mL.L) / 2;
  q.brightness = cheekL; q.lightDiff = Math.abs(mR.L - mL.L) / Math.max(cheekL, 1);
  // under-eye: below each lower lid
  const under = (lid, inner, outer) => { const c = at(lid, 0, ipd * .17); const r = d(P[inner], P[outer]); return patch(img, W, c.x, c.y, r * .38, ipd * .07); };
  const uR = pm(under(145, 133, 33)), uL = pm(under(374, 362, 263));
  out.underEye = clamp(((cheekL - (uR.L + uL.L) / 2) / cheekL) * 100 * 2.2, 0, 100); // contrast vs cheek, % scaled so 0..~40 typical
  out.underEyeBlue = clamp((((mR.B + mL.B) / 2) - (uR.B + uL.B) / 2) * 3, -20, 60); // bluer (lower b*) under the eye
  // skin evenness / redness
  const cheekA = (mR.A + mL.A) / 2;
  out.redness = clamp(cheekA, -5, 40);
  const chroma = [mR, mL, mF].map(m => Math.hypot(m.A, m.B));
  out.evenness = clamp(100 - (sd(chroma) * 4 + mean([mR.sdL, mL.sdL, mF.sdL]) * 2.2), 0, 100);
  out.brightness = cheekL;
  // brows: darkness of brow band vs surrounding skin
  const brow = (ids, below) => { const xs = ids.map(i => P[i]); const cx = mean(xs.map(p => p.x)), cy = mean(xs.map(p => p.y)); const rx = (Math.max(...xs.map(p => p.x)) - Math.min(...xs.map(p => p.x))) / 2; return patch(img, W, cx, cy, rx * .9, ipd * .06); };
  const bR = brow([70, 63, 105, 66, 107]), bL = brow([300, 293, 334, 296, 336]);
  const skinRef = (mR.L + mL.L) / 2;
  const dark = p => p.L.filter(l => l < skinRef * .72).length / Math.max(p.n, 1);
  out.browDensity = clamp((dark(bR) + dark(bL)) / 2 * 100, 0, 100);
  out.browAsymDensity = Math.abs(dark(bR) - dark(bL)) * 100;
  // facial hair / stubble: shadow in beard zones
  const zones = [patch(img, W, P[0].x, P[0].y - ipd * .1, ipd * .22, ipd * .06), patch(img, W, P[152].x, P[152].y - ipd * .17, ipd * .3, ipd * .12), patch(img, W, P[172].x + ipd * .1, P[172].y - ipd * .1, ipd * .16, ipd * .16), patch(img, W, P[397].x - ipd * .1, P[397].y - ipd * .1, ipd * .16, ipd * .16)];
  const share = zones.map(z => z.L.filter(l => l < skinRef * .8).length / Math.max(z.n, 1));
  out.facialHair = clamp(mean(share) * 100, 0, 100);
  out.facialHairPatchy = clamp(sd(share) * 100, 0, 100);
  q.faceW = faceW;
  return { out, q };
}

/* ---------- scan quality ---------- */
export function scanQuality({ pose, expr, light, faceFrac }) {
  const reasons = []; let s = 100;
  const pen = (v, lim, w, msg) => { if (v > lim) { s -= Math.min(w, (v - lim) * (w / lim)); reasons.push(msg); } };
  if (pose) { pen(Math.abs(pose.yaw), 6, 30, 'turn your head straight'); pen(Math.abs(pose.pitch), 7, 20, 'level your chin'); pen(Math.abs(pose.roll), 5, 10, 'straighten your head tilt'); }
  if (expr) { pen(expr.smile, .12, 12, 'relax your mouth'); pen(expr.jawOpen, .08, 15, 'close your mouth'); pen(expr.blink, .35, 12, 'eyes open'); }
  if (light) { pen(light.diff, .12, 15, 'even lighting'); if (light.bright < 35) { s -= 15; reasons.push('more light'); } if (light.bright > 88) { s -= 10; reasons.push('less glare'); } }
  if (faceFrac != null) { if (faceFrac < .34) { s -= 15; reasons.push('move closer'); } if (faceFrac > .8) { s -= 10; reasons.push('move back'); } }
  return { score: Math.round(clamp(s, 0, 100)), reasons };
}

/* ---------- face shape (approximate) ---------- */
export function faceShape(m) {
  const lw = m.faceLW, jaw = m.jawCheek, fore = m.foreheadW;
  if (lw > 1.52) return { name: 'Oblong', note: 'longer than wide' };
  if (lw < 1.33 && jaw > .84) return { name: 'Round', note: 'width and length are close, soft jaw' };
  if (jaw > .88 && Math.abs(fore - jaw) < .1) return { name: 'Square', note: 'forehead, cheeks and jaw are similar widths' };
  if (fore > jaw + .12) return { name: 'Heart', note: 'wider forehead, narrower chin' };
  return { name: 'Oval', note: 'balanced length with a gently tapered jaw' };
}

/* ---------- metric catalogue (labels, units, typical scan-to-scan noise) ---------- */
export const CATALOG = {
  symmetry: { label: 'Symmetry', unit: '%', dec: 0, noise: 2.5, grp: 'structure', good: 'up' },
  jawCheek: { label: 'Jaw / cheek width', unit: '', dec: 2, noise: .015, grp: 'structure' },
  lowerThird: { label: 'Lower : mid face', unit: '', dec: 2, noise: .04, grp: 'structure' },
  fwhr: { label: 'Width / height', unit: '', dec: 2, noise: .04, grp: 'structure' },
  chinAngle: { label: 'Chin taper', unit: '°', dec: 0, noise: 3, grp: 'structure' },
  canthalTilt: { label: 'Canthal tilt', unit: '°', dec: 1, noise: 1.2, grp: 'eyes' },
  eyeOpen: { label: 'Eye openness', unit: '', dec: 2, noise: .03, grp: 'eyes' },
  eyeSpacing: { label: 'Eye spacing', unit: '', dec: 2, noise: .03, grp: 'eyes' },
  browLift: { label: 'Brow height', unit: '', dec: 2, noise: .03, grp: 'eyes' },
  underEye: { label: 'Under-eye contrast', unit: '%', dec: 0, noise: 5, grp: 'eyes', good: 'down' },
  evenness: { label: 'Skin evenness', unit: '%', dec: 0, noise: 4, grp: 'skin', good: 'up' },
  redness: { label: 'Redness', unit: '', dec: 1, noise: 1.6, grp: 'skin', good: 'down' },
  browDensity: { label: 'Brow definition', unit: '%', dec: 0, noise: 7, grp: 'groom' },
  facialHair: { label: 'Facial hair shadow', unit: '%', dec: 0, noise: 7, grp: 'groom' }
};
export const fmt = (k, v) => v == null || isNaN(v) ? '–' : v.toFixed(CATALOG[k].dec) + CATALOG[k].unit;
