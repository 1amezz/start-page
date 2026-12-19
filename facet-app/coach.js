// Turns measurements into plain-language grooming guidance and flags real changes vs your own baseline.
import { CATALOG, median, faceShape, fmt } from './metrics.js';

export function flatten(scan) { return Object.assign({}, scan.shape, scan.skin); }

// change vs baseline = median of up to 3 earlier scans; flagged only when it clears the metric's normal scan-to-scan wobble
export function changes(scans) {
  if (scans.length < 2) return [];
  const cur = flatten(scans[scans.length - 1]), prev = scans.slice(Math.max(0, scans.length - 4), -1).map(flatten);
  const out = [];
  for (const k of Object.keys(CATALOG)) {
    if (cur[k] == null) continue;
    const base = median(prev.map(p => p[k]).filter(v => v != null)); if (isNaN(base)) continue;
    const dlt = cur[k] - base, c = CATALOG[k];
    if (Math.abs(dlt) > c.noise * 2) out.push({ k, label: c.label, delta: dlt, base, cur: cur[k], dir: dlt > 0 ? 'up' : 'down', good: c.good ? (c.good === 'up') === (dlt > 0) : null });
  }
  return out;
}

export function insights(scans) {
  if (!scans.length) return [];
  const sc = scans[scans.length - 1], m = flatten(sc), out = [];
  const add = (grp, title, body, tone = 'info') => out.push({ grp, title, body, tone });
  if (sc.quality && sc.quality.score < 70) add('scan', 'Retake for a cleaner read', 'This scan scored ' + sc.quality.score + '/100' + (sc.quality.reasons.length ? ' (' + sc.quality.reasons.slice(0, 3).join(', ') + ')' : '') + '. Numbers from a clean scan are far more trustworthy, so change nothing about your routine based on this one.', 'warn');
  // eyes & skin
  if (m.underEye != null) {
    if (m.underEye > 30) add('eyes', 'Eye area looks shadowed', 'Under-eye contrast is high. Common causes: short sleep, dehydration, allergies, or light coming from above. Try 7–9 hours for a week, water earlier in the day, a cold compress in the morning, and SPF around the eyes. Rescan in the same spot at the same time of day to see whether it moves.', 'watch');
    else if (m.underEye < 14) add('eyes', 'Eye area looks fresh', 'Under-eye contrast is low right now. Note what your sleep and routine were this week so you can repeat it.', 'good');
  }
  if (m.evenness != null) {
    if (m.evenness < 65) add('skin', 'Skin tone looks uneven', 'Tone and texture vary more across your cheeks and forehead. A simple routine does most of the work: gentle cleanser, moisturizer, and daily SPF 30+. If breakouts, patches or irritation are new or persistent, a dermatologist is the right next step.', 'watch');
    else add('skin', 'Skin looks even', 'Tone is consistent across the zones I measure. Keep the routine steady and change one product at a time.', 'good');
  }
  if (m.redness != null && m.redness > 17) add('skin', 'Some redness showing', 'Cheek redness is on the higher side in this lighting. It can be warm light, heat, or irritation. Skip harsh scrubs, use a fragrance-free moisturizer, and compare against a scan in neutral light.', 'watch');
  // brows
  if (m.browDensity != null) {
    if (m.browDensity < 28) add('groom', 'Brows read light or sparse', 'Define them with a tinted brow gel or pencil in short hair-like strokes, and avoid over-plucking. Let stray growth in for a few weeks before shaping.', 'watch');
    else if (m.browDensity > 70) add('groom', 'Brows are dense', 'Trim any hairs that grow past the brow line and clean up between the brows only; keep the natural top line.', 'info');
  }
  if (sc.shape.browAsym > .07) add('groom', 'Brow heights differ a little', 'One brow sits higher than the other, which is normal and often just how you hold your face. A pencil on the lower brow evens it out. Do not shave to match.', 'info');
  // facial hair
  if (m.facialHair != null) {
    if (m.facialHair > 55 && m.facialHairPatchy > 20) add('groom', 'Stubble is patchy', 'Growth is uneven across lip, chin and jaw. Either keep it short and even (a guard #1–2 trimmer) with a clean neckline one finger above the Adam\'s apple, or shave fully. Patchy medium length tends to read as unkempt.', 'watch');
    else if (m.facialHair > 55) add('groom', 'Stubble coverage is solid', 'Keep the cheek line natural and the neckline crisp. Trim every 2–3 days to hold the shape.', 'info');
    else if (m.facialHair < 15) add('groom', 'Clean-shaven read', 'To avoid irritation: shave after a warm wash, with the grain, then moisturize. Replace blades often.', 'info');
  }
  // shape-based style hints
  const fs = faceShape(sc.shape);
  const style = {
    Oval: 'Most cuts work. Keep some length on top for texture and avoid heavy fringe that hides the forehead.',
    Round: 'Add height on top and keep the sides tighter (fade) to lengthen the face. Angular beard lines add structure.',
    Square: 'You carry short crops and textured tops well. A little softness on top balances a strong jaw.',
    Heart: 'Keep fullness around the jaw and chin (a short beard helps) and avoid slicked-back tops that widen the forehead.',
    Oblong: 'Avoid tall volume. Side-swept or fringe-forward cuts and fuller sides shorten the look of length.'
  }[fs.name];
  add('shape', fs.name + ' face shape (approximate)', fs.note + '. ' + style, 'info');
  // honest framing for structure metrics
  add('structure', 'About the structure numbers', 'Jaw, width and symmetry readings come from a flat camera view, so small shifts (a degree or a hundredth) are lighting and angle noise. Bone structure does not change meaningfully week to week in adults; the real, trackable wins are skin, eye area, hair, brows, posture, and body composition (which changes how the jaw and cheeks show). Facet only flags a change when it clears normal scan-to-scan wobble.', 'info');
  return out;
}

export function changeText(c) {
  const f = (k, v) => fmt(k, v);
  const arrow = c.dir === 'up' ? '↑' : '↓';
  return { label: c.label, text: f(c.k, c.base) + ' → ' + f(c.k, c.cur), arrow, good: c.good };
}
