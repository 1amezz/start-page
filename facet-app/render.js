// Draws the teal "telemetry" look: aligned duotone face, mesh, crosshair, corner boxes, scan beam.
import { toPoints } from './metrics.js';
import { drawRelief } from './relief.js';

let FL = null; export const setFaceLandmarker = c => { FL = c; };
const off = document.createElement('canvas');

export function frame(lm, srcW, srcH, W, H, cx, cy, faceH, mirror) {
  const { P, roll } = toPoints(lm, srcW, srcH);
  const top = P[10], chin = P[152], fc = { x: (top.x + chin.x) / 2, y: (top.y + chin.y) / 2 };
  const len = Math.hypot(top.x - chin.x, top.y - chin.y), s = faceH / len;
  const r = -roll * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
  const map = p => { const x = p.x - fc.x, y = p.y - fc.y; let X = (x * c - y * sn) * s, Y = (x * sn + y * c) * s; if (mirror) X = -X; return { x: cx + X, y: cy + Y }; };
  return { map, s, r, fc, mirror, W, H, cx, cy };
}

export function drawFace(ctx, src, srcW, srcH, lm, fr, o = {}) {
  if (!o.fast && o.thermal !== false && o.relief !== false) { drawRelief(ctx, src, srcW, srcH, lm, fr, o); return; }
  const { W, H, cx, cy } = fr; const t = o.t || 0;
  const q = o.fast ? 1 : 2; off.width = W * q; off.height = H * q; const g = off.getContext('2d'); g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, W, H);
  // 1. aligned, tinted image
  g.save(); g.translate(cx, cy); if (fr.mirror) g.scale(-1, 1); g.rotate(fr.r); g.scale(fr.s, fr.s); g.translate(-fr.fc.x, -fr.fc.y);
  g.filter = o.thermal === false ? 'grayscale(1) contrast(1.15) brightness(.9)' : 'blur(' + (o.fast ? 16 : 30) + 'px) grayscale(1) contrast(2.6) brightness(.88) url(#thermal)';
  g.drawImage(src, 0, 0, srcW, srcH); g.restore(); g.filter = 'none';
  // 2. soft oval mask so it floats on the dark stage
  g.save(); g.globalCompositeOperation = 'destination-in'; g.translate(cx, cy); g.scale(.72, 1);
  const gr = g.createRadialGradient(0, 0, 40, 0, 0, 345); gr.addColorStop(0, '#000'); gr.addColorStop(.62, 'rgba(0,0,0,.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(-500, -500, 1000, 1000); g.restore();
  ctx.save(); ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
  ctx.drawImage(off, 0, 0, W, H);
  if (!o.fast) { ctx.globalCompositeOperation = 'screen'; ctx.filter = 'blur(22px) brightness(1.5) saturate(1.2)'; ctx.globalAlpha = .55 * (o.alpha == null ? 1 : o.alpha); ctx.drawImage(off, 0, 0, W, H); ctx.filter = 'blur(5px) brightness(1.15)'; ctx.globalAlpha = .28 * (o.alpha == null ? 1 : o.alpha); ctx.drawImage(off, 0, 0, W, H); }
  ctx.restore(); ctx.filter = 'none';
}

export function drawOverlay(ctx, lm, fr, o = {}) {
  const t = o.t || 0, M = i => fr.map({ x: lm[i].x * o.srcW, y: lm[i].y * o.srcH });
  const pts = lm.map((_, i) => M(i));
  ctx.save(); ctx.lineWidth = 1;
  // mesh
  if (FL && FL.tess && o.mesh !== false) {
    ctx.strokeStyle = 'rgba(120,255,214,' + (o.meshA == null ? .12 : o.meshA) + ')'; ctx.beginPath();
    for (const e of FL.tess) { ctx.moveTo(pts[e.start].x, pts[e.start].y); ctx.lineTo(pts[e.end].x, pts[e.end].y); } ctx.stroke();
  }
  if (FL && FL.contours && o.mesh !== false && o.mesh !== undefined) {
    ctx.strokeStyle = 'rgba(170,255,228,.55)'; ctx.lineWidth = 1.1; ctx.beginPath();
    for (const e of FL.contours) { ctx.moveTo(pts[e.start].x, pts[e.start].y); ctx.lineTo(pts[e.end].x, pts[e.end].y); } ctx.stroke();
  }
  // crosshair through the midline and the eye line
  const nas = pts[168], chin = pts[152], eyeM = { x: (pts[468].x + pts[473].x) / 2, y: (pts[468].y + pts[473].y) / 2 };
  ctx.strokeStyle = 'rgba(190,255,235,.45)'; ctx.setLineDash([2, 5]);
  ctx.beginPath(); ctx.moveTo(nas.x + (nas.x - chin.x) * 1.1, nas.y + (nas.y - chin.y) * 1.1); ctx.lineTo(chin.x - (nas.x - chin.x) * .15, chin.y - (nas.y - chin.y) * .15); ctx.stroke();
  const e1 = pts[468], e2 = pts[473], dx = e2.x - e1.x, dy = e2.y - e1.y;
  ctx.beginPath(); ctx.moveTo(e1.x - dx * 1.6, e1.y - dy * 1.6); ctx.lineTo(e2.x + dx * 1.6, e2.y + dy * 1.6); ctx.stroke(); ctx.setLineDash([]);
  // corner-bracket boxes on key regions
  const box = (i, r) => { const p = pts[i]; ctx.strokeStyle = 'rgba(225,255,240,.8)'; ctx.lineWidth = 1; ctx.setLineDash([1.4, 2.6]); ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2); ctx.setLineDash([]); };
  const dot = (p, a = .9) => { ctx.fillStyle = 'rgba(235,255,245,' + a + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.7, 0, 7); ctx.fill(); };
  const fw = Math.hypot(pts[234].x - pts[454].x, pts[234].y - pts[454].y);
  if (o.guides !== false) {
    // forehead markers meeting at the glabella, like the reference
    box(54, fw * .045); box(284, fw * .045); box(172, fw * .05); box(397, fw * .05);
    ctx.strokeStyle = 'rgba(225,255,240,.65)'; ctx.lineWidth = 1;
    [54, 284].forEach(i => { ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[168].x, pts[168].y + fw * .04); ctx.stroke(); }); dot({ x: pts[168].x, y: pts[168].y + fw * .04 });
    // fine dot grid over the right cheek
    const c = pts[280], gs = fw * .2; ctx.fillStyle = 'rgba(225,255,240,.34)';
    for (let gx = 0; gx < 14; gx++) for (let gy = 0; gy < 12; gy++) { ctx.beginPath(); ctx.arc(c.x - gs * .4 + gx * gs / 13, c.y - gs * .2 + gy * gs / 11, .8, 0, 7); ctx.fill(); }
    // two ring nodes
    [[234, 0], [454, 0]].forEach(([i]) => { const p = pts[i]; ctx.strokeStyle = 'rgba(225,255,240,.7)'; ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.stroke(); dot(p); });
  }
  // anchors -> cards
  if (o.anchors) { ctx.strokeStyle = 'rgba(190,255,235,.4)'; ctx.lineWidth = 1; for (const a of o.anchors) { const p = pts[a.lm]; if (!p) continue; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(a.x, a.y); ctx.stroke(); ctx.fillStyle = '#d9fff3'; ctx.beginPath(); ctx.arc(a.x, a.y, 2.2, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(190,255,235,.6)'; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.stroke(); ctx.strokeStyle = 'rgba(190,255,235,.4)'; } }
  // scan beam
  if (o.beam) {
    const ys = pts[10].y - 20, ye = pts[152].y + 20, ph = (Math.sin(t * 1.3) + 1) / 2, y = ys + (ye - ys) * ph, wv = fw * .62;
    const gr = ctx.createLinearGradient(0, y - 46, 0, y + 2); gr.addColorStop(0, 'rgba(120,255,214,0)'); gr.addColorStop(1, 'rgba(120,255,214,.26)');
    ctx.fillStyle = gr; ctx.fillRect(cxMid(pts) - wv, y - 46, wv * 2, 48);
    ctx.strokeStyle = 'rgba(220,255,245,.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cxMid(pts) - wv, y); ctx.lineTo(cxMid(pts) + wv, y); ctx.stroke();
  }
  ctx.restore();
  return pts;
}
const cxMid = pts => (pts[234].x + pts[454].x) / 2;

export function drawIdle(ctx, W, H, t) {
  ctx.save(); const cx = W / 2, cy = H / 2 - 10;
  for (let i = 0; i < 4; i++) { const r = 70 + i * 62 + Math.sin(t * .9 + i) * 5; ctx.strokeStyle = 'rgba(120,255,214,' + (.22 - i * .04) + ')'; ctx.setLineDash(i % 2 ? [3, 7] : []); ctx.beginPath(); ctx.ellipse(cx, cy, r * .78, r * 1.05, 0, 0, 7); ctx.stroke(); }
  ctx.setLineDash([2, 6]); ctx.strokeStyle = 'rgba(190,255,235,.3)'; ctx.beginPath(); ctx.moveTo(cx, cy - 300); ctx.lineTo(cx, cy + 300); ctx.moveTo(cx - 250, cy); ctx.lineTo(cx + 250, cy); ctx.stroke(); ctx.restore();
}

// aligned copy of a scan photo for before/after compare
export function alignedCanvas(img, lm, w, h, size) {
  const c = document.createElement('canvas'); c.width = size.w; c.height = size.h; const g = c.getContext('2d');
  const fr = frame(lm, w, h, size.w, size.h, size.w / 2, size.h / 2, size.h * .66, false);
  g.translate(size.w / 2, size.h / 2); g.rotate(fr.r); g.scale(fr.s, fr.s); g.translate(-fr.fc.x, -fr.fc.y); g.drawImage(img, 0, 0, w, h);
  return c;
}
