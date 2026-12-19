// "Looks profile": turns measurements into feature labels (eye shape, cheekbones, jaw...) and answers questions about them.
import { median, faceShape, fmt, CATALOG } from './metrics.js';
import { flatten, changes, insights } from './coach.js';
import { detectTopic, wantsHowTo, guideAnswer } from './knowledge.js';

export function agg(scans) {
  const last = scans.slice(-3).map(flatten), out = {};
  if (!last.length) return null;
  for (const k of Object.keys(last[0])) { const v = last.map(m => m[k]).filter(x => typeof x === 'number'); if (v.length) out[k] = median(v); }
  return out;
}

export function describe(scans) {
  const m = agg(scans); if (!m) return null;
  const sc = scans[scans.length - 1], P = {};
  // ----- eyes
  const tilt = m.canthalTilt, open = m.eyeOpen, brow = m.browLift, sp = m.eyeSpacing;
  const tiltName = tilt >= 4 ? 'positive (upturned)' : tilt >= 0 ? 'slightly positive' : tilt > -3 ? 'neutral to slightly negative' : 'negative (downturned)';
  const hooded = brow < .27;
  let shape = open > .37 ? 'round' : open < .3 ? 'narrow almond' : 'almond';
  const hunter = hooded && tilt >= 2 && open < .37;
  P.eye = { shape, tilt, tiltName, hooded, hunter, open, brow, spacing: sp, set: sp < .92 ? 'close-set' : sp > 1.12 ? 'wide-set' : 'evenly spaced' };
  // ----- cheekbones (front view: widest point vs jaw)
  const jc = m.jawCheek; P.cheek = { ratio: jc, level: jc < .8 ? 'prominent' : jc < .88 ? 'moderate' : 'soft / low-contrast', note: jc < .8 ? 'cheekbones are clearly wider than your jaw, which reads as defined' : jc < .88 ? 'some taper from cheekbone to jaw' : 'cheek and jaw widths are close, so the cheek line is softer' };
  // ----- jaw & chin
  const ca = m.chinAngle; P.jaw = { angle: ca, type: ca < 95 ? 'pointed / V-shaped' : ca > 115 ? 'broad / square' : 'balanced', strong: jc > .86 && ca > 105 };
  // ----- nose, brows, face
  P.nose = { ratio: m.noseMouth, type: m.noseMouth < .62 ? 'narrow' : m.noseMouth > .8 ? 'wide' : 'average width' };
  P.face = faceShape(sc.shape); P.thirds = m.lowerThird; P.sym = m.symmetry;
  P.brow = { lift: brow, density: m.browDensity, asym: sc.shape.browAsym };
  P.skin = { even: m.evenness, under: m.underEye, red: m.redness };
  P.m = m;
  return P;
}

const f1 = n => (n >= 0 ? '+' : '') + n.toFixed(1);
export function eyeText(P) {
  const e = P.eye;
  const kind = e.hunter ? '<b>Hunter-leaning eyes</b>: hooded upper lid, brow set low over the eye, with a positive tilt' : e.hooded ? '<b>Hooded ' + e.shape + ' eyes</b>: the brow sits close above the eye' : '<b>' + e.shape[0].toUpperCase() + e.shape.slice(1) + ' eyes</b>';
  return kind + '.\n• Canthal tilt ' + f1(e.tilt) + '° (' + e.tiltName + ')\n• Eye openness ' + e.open.toFixed(2) + ', brow-to-eye distance ' + e.brow.toFixed(2) + ' (lower means more hooded)\n• Spacing: ' + e.set + ' (' + e.spacing.toFixed(2) + ')';
}

const GUARD = /bone ?smash|jaw ?(implant|surgery)|surger|filler|botox|steroid|hormone|testosterone|\btrt\b|rhinoplasty|chin ?implant|chemical peel|dermaroll|peptide|needling|\bsarm/i;
const has = (q, ...w) => w.some(x => q.includes(x));

export function answer(q, scans, ctx = {}) {
  const t = q.toLowerCase().trim();
  const topic = detectTopic(t), how = wantsHowTo(t);
  if (!GUARD.test(t) && topic && (how || topic === 'trends' || topic === 'mew')) { ctx.topic = topic; return guideAnswer(topic, scans.length ? describe(scans) : null); }
  if (!GUARD.test(t) && !topic && how && ctx.topic && /\b(them|it|those|that|this|these)\b|sharper|better|more|bigger|stronger/.test(t)) return guideAnswer(ctx.topic, scans.length ? describe(scans) : null);
  if (topic) ctx.topic = topic;
  if (!scans.length) return 'Run a scan first and I can describe your features: eye shape, cheekbones, jaw and more. Tap <b>Start scan</b>.';
  const P = describe(scans), sc = scans[scans.length - 1], lowq = sc.quality.score < 60;
  const caveat = lowq ? '\n\n(Your latest scan quality is ' + sc.quality.score + '/100, so treat this as a rough read and rescan in better light.)' : '';
  if (GUARD.test(t)) return 'I won\'t push anything risky. Quick honest take:\n• <b>Bone smashing</b> and DIY jaw tricks can cause real, permanent injury.\n• <b>Fillers, peptides, needling and hormones</b> are medical decisions with real risks.\n• Surgery, fillers, hormones and prescription treatments are medical decisions: a dermatologist, orthodontist or qualified surgeon can tell you what is safe for you.\n\nWhat reliably changes how your face reads: body fat level, skin, sleep, brows, hair, facial hair shape, posture, and good lighting. Ask me "how do I make my eyes read sharper?" or "jawline tips" and I will give you a guide.';
  if (has(t, 'rate', 'score', 'attractive', 'ugly', 'handsome', 'good looking', 'out of 10', '/10', 'pretty')) return 'I do not give looks scores. A number says little and is easy to take the wrong way. What I can do is tell you what stands out about your features and what you can actually improve. Ask "what are my best features?" or "what should I work on?"';
  if (has(t, 'hunter', 'almond', 'eye shape', 'eyes', 'eye ', 'canthal', 'tilt', 'hooded')) {
    let s = eyeText(P) + '\n\n';
    s += P.eye.hunter ? 'Hunter eyes are valued for the intense, focused look. You keep it by keeping brows tidy (not over-plucked, which raises the brow and weakens the effect) and sleeping well so the lids do not puff.' : P.eye.hooded ? 'A hooded look is natural. Keep brows clean and avoid over-plucking so the eye area stays defined.' : 'Almond-type eyes are versatile. Brow shape and under-eye health do most of the work to make them read sharper.';
    return s + caveat;
  }
  if (has(t, 'cheek', 'zygo', 'hollow')) return '<b>Cheekbones: ' + P.cheek.level + '.</b> ' + P.cheek.note + '.\n• Jaw / cheek width ratio ' + P.cheek.ratio.toFixed(2) + ' (lower = more taper)\n\nFront-view shape only: bone prominence in 3D also depends on soft tissue. Leaner face (lower body fat) usually makes cheekbones show more; side-lighting makes them read stronger in photos.' + caveat;
  if (has(t, 'jaw', 'chin', 'gonial', 'square')) return '<b>Jaw: ' + P.jaw.type + '.</b>\n• Chin taper ' + P.jaw.angle.toFixed(0) + '°\n• Jaw / cheek ratio ' + P.cheek.ratio.toFixed(2) + '\n\n' + (P.jaw.strong ? 'You have a strong, squared lower face. Keep the neckline crisp and hold a healthy body-fat level so the jawline stays visible.' : 'Definition mostly comes from leanness and a clean neckline. A short beard with a sharp neckline can add structure; I cannot judge profile jaw angle yet because Facet only scans front-on.') + caveat;
  if (has(t, 'nose')) return '<b>Nose: ' + P.nose.type + '</b> relative to your mouth width (' + P.nose.ratio.toFixed(2) + '). Front view only, so I cannot judge bridge height or projection.' + caveat;
  if (has(t, 'face shape', 'shape of my face', 'oval', 'round face', 'haircut', 'hair', 'beard')) {
    const hint = insights(scans).find(i => i.grp === 'shape'); return '<b>' + P.face.name + ' face</b> (approximate): ' + P.face.note + '.\n\n' + (hint ? hint.body : '') + caveat;
  }
  if (has(t, 'symmetr')) return '<b>Symmetry ' + Math.round(P.sym) + '%.</b> Every face has some asymmetry, and a slight head turn or smile alone can shift this by a few points. Compare across scans taken the same way rather than judging one number.' + caveat;
  if (has(t, 'brow', 'eyebrow')) return '<b>Brows:</b> brow-to-eye distance ' + P.brow.lift.toFixed(2) + ', definition ' + Math.round(P.brow.density) + '%.\n' + (P.brow.density < 28 ? '• They read light. Fill with a brow pencil or tinted gel in short hair-like strokes.\n' : '') + (P.brow.asym > .07 ? '• One brow sits higher; pencil the lower one rather than removing hair.\n' : '') + '• Remove only strays below the line. Over-plucking is the most common mistake.' + caveat;
  if (has(t, 'skin', 'acne', 'dark circle', 'under eye', 'under-eye', 'puffy', 'bags', 'tired')) return '<b>Skin & eye area:</b> evenness ' + Math.round(P.skin.even) + '%, under-eye contrast ' + Math.round(P.skin.under) + '%, redness ' + P.skin.red.toFixed(1) + '.\n• Daily SPF 30+, gentle cleanser, moisturizer\n• 7–9 hours of sleep and steady hydration for the under-eyes\n• Change one product at a time\nFor acne or anything that bothers you medically, see a dermatologist.' + caveat;
  if (has(t, 'change', 'progress', 'improv', 'compare', 'since')) { const ch = changes(scans); return ch.length ? 'Since your recent scans:\n' + ch.map(c => '• ' + c.label + ': ' + fmt(c.k, c.base) + ' → ' + fmt(c.k, c.cur)).join('\n') : (scans.length < 2 ? 'Scan again (same light, same spot) and I can compare.' : 'Nothing moved beyond normal scan-to-scan wobble, which usually means things are steady.'); }
  if (has(t, 'best feature', 'strength', 'stand out', 'summary', 'overview', 'everything', 'tell me about', 'profile', 'analy')) {
    const bits = [];
    bits.push('• Eyes: ' + (P.eye.hunter ? 'hunter-leaning' : P.eye.hooded ? 'hooded ' + P.eye.shape : P.eye.shape) + ', ' + P.eye.tiltName + ' tilt, ' + P.eye.set);
    bits.push('• Cheekbones: ' + P.cheek.level); bits.push('• Jaw: ' + P.jaw.type); bits.push('• Face shape: ' + P.face.name.toLowerCase()); bits.push('• Nose: ' + P.nose.type); bits.push('• Symmetry: ' + Math.round(P.sym) + '%');
    const strengths = []; if (P.eye.tilt >= 3) strengths.push('positive canthal tilt'); if (P.cheek.ratio < .82) strengths.push('cheekbone-to-jaw taper'); if (P.sym > 92) strengths.push('high symmetry'); if (P.jaw.strong) strengths.push('strong jaw');
    return '<b>Your profile</b>\n' + bits.join('\n') + (strengths.length ? '\n\n<b>What stands out:</b> ' + strengths.join(', ') + '.' : '') + caveat;
  }
  if (has(t, 'work on', 'improve', 'enhance', 'looksmax', 'glow', 'plan', 'routine', 'better', 'tips', 'help')) {
    const todo = insights(scans).filter(i => i.tone === 'watch' || i.tone === 'warn').slice(0, 3);
    return '<b>Highest-impact, safe things to work on:</b>\n' + (todo.length ? todo.map(i => '• ' + i.title + ': ' + i.body.split('. ')[0] + '.').join('\n') + '\n' : '') + '• Sleep 7–9h and stay near a healthy body-fat level (biggest effect on jaw and cheek definition)\n• Daily SPF and a simple skincare routine\n• Brow shape, a haircut that fits a ' + P.face.name.toLowerCase() + ' face, and a clean beard line or shave\n• Posture and good lighting in photos\nSee the Coach tab for the full list.' + caveat;
  }
  return 'I can tell you about your <b>eye shape</b> (almond, hooded, hunter), <b>cheekbones</b>, <b>jaw and chin</b>, <b>nose</b>, <b>face shape</b>, <b>brows</b>, <b>skin</b>, and <b>changes since your last scan</b>. You can also ask <b>how to improve</b> any of it, for example "how can I make my eyes sharper?", "how do I get clearer skin?" or "what is true about mewing and TikTok jaw tricks?".';
}

// compact numbers-only profile for the optional Claude mode (never includes photos)
export function aiContext(scans) {
  const P = describe(scans); if (!P) return null;
  const sc = scans[scans.length - 1];
  return JSON.stringify({ scanQuality: sc.quality.score, scans: scans.length, eye: { shape: P.eye.shape, hooded: P.eye.hooded, hunterLeaning: P.eye.hunter, canthalTiltDeg: +P.eye.tilt.toFixed(1), openness: +P.eye.open.toFixed(2), browToEyeDistance: +P.eye.brow.toFixed(2), spacing: P.eye.set }, cheekbones: { level: P.cheek.level, jawToCheekRatio: +P.cheek.ratio.toFixed(2) }, jaw: { type: P.jaw.type, chinAngleDeg: Math.round(P.jaw.angle) }, nose: P.nose.type, faceShape: P.face.name, symmetryPct: Math.round(P.sym), skin: { evennessPct: Math.round(P.skin.even), underEyeContrastPct: Math.round(P.skin.under), redness: +P.skin.red.toFixed(1) }, browDefinitionPct: Math.round(P.brow.density), facialHairShadowPct: Math.round(P.m.facialHair || 0), changesSinceRecentScans: changes(scans).map(c => c.label + ' ' + (c.dir === 'up' ? 'up' : 'down')) });
}
