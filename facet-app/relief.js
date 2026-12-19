// Lit-relief face renderer: builds a height map of the head from the face landmarks (their depth values) plus a cranium volume,
// then shades it with a directional key light, a rim light and soft occlusion, in a narrow teal ramp. The photo only supplies a
// very low-frequency tonal wash, so no eyes, mouth or hair are legible. Everything is an estimate from a flat camera image.

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const RAMP = [[0, 2, 8, 7], [.18, 7, 30, 25], [.4, 18, 82, 66], [.6, 34, 112, 94], [.78, 100, 166, 142], [.92, 176, 214, 186], [1, 228, 241, 216]];
const lut = new Uint8ClampedArray(256 * 3);
for (let i = 0; i < 256; i++) { const t = i / 255; let k = 0; while (k < RAMP.length - 2 && t > RAMP[k + 1][0]) k++; const a = RAMP[k], b = RAMP[k + 1], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u; }

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s / d; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / d; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  return out;
}

export function headPath(P, fw, fh) {
  const top = P[10], cx = (P[234].x + P[454].x) / 2, p = new Path2D();
  p.ellipse(cx, top.y + fh * .30, fw * .50, fh * .62, 0, 0, Math.PI * 2);
  p.moveTo(P[OVAL[0]].x, P[OVAL[0]].y); for (let i = 1; i < OVAL.length; i++) p.lineTo(P[OVAL[i]].x, P[OVAL[i]].y); p.closePath();
  const ey = (P[234].y + P[454].y) / 2 - fh * .02;
  p.moveTo(P[234].x + fw * .02 + fw * .055, ey); p.ellipse(P[234].x + fw * .02, ey, fw * .055, fh * .11, 0, 0, Math.PI * 2);
  p.moveTo(P[454].x - fw * .02 + fw * .055, ey); p.ellipse(P[454].x - fw * .02, ey, fw * .055, fh * .11, 0, 0, Math.PI * 2);
  return p;
}

export function drawRelief(ctx, im, srcW, srcH, lm, fr, o = {}) {
  const P = lm.map(p => fr.map({ x: p.x * srcW, y: p.y * srcH })), dz = lm.map(p => -p.z * srcW * fr.s);
  const top = P[10], chin = P[152], fw = Math.hypot(P[454].x - P[234].x, P[454].y - P[234].y), fh = chin.y - top.y, cx = (P[234].x + P[454].x) / 2;
  const x0 = Math.floor(cx - fw * .8), y0 = Math.floor(top.y - fh * .5), Wb = Math.ceil(fw * 1.6), Hb = Math.ceil(fh * 1.95);
  const q = o.q || 1, w = Math.round(Wb * q), h = Math.round(Hb * q), S = q;
  const px = P.map(p => ({ x: (p.x - x0) * S, y: (p.y - y0) * S })), cxL = (cx - x0) * S, fwL = fw * S, fhL = fh * S, topL = (top.y - y0) * S, chinL = (chin.y - y0) * S;

  // --- depth from landmarks (Gaussian-splatted, normalised), restricted to the face oval
  const cell = 4, gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, Wt = new Float32Array(gw * gh), Zt = new Float32Array(gw * gh), sig = fw * .062 * S, R = Math.ceil(sig * 2.6 / cell);
  let zm = 0; for (let i = 0; i < 468; i++) zm += dz[i]; zm /= 468;
  for (let i = 0; i < 468; i++) { const gx = px[i].x / cell, gy = px[i].y / cell; for (let yy = Math.max(0, Math.floor(gy - R)); yy <= Math.min(gh - 1, Math.ceil(gy + R)); yy++) for (let xx = Math.max(0, Math.floor(gx - R)); xx <= Math.min(gw - 1, Math.ceil(gx + R)); xx++) { const d2 = ((xx - gx) * cell) ** 2 + ((yy - gy) * cell) ** 2, wt = Math.exp(-d2 / (2 * sig * sig)); Wt[yy * gw + xx] += wt; Zt[yy * gw + xx] += wt * (dz[i] - zm); } }
  const lmH = (x, y) => { const gx = x / cell, gy = y / cell, x1 = Math.min(gw - 2, Math.max(0, Math.floor(gx))), y1 = Math.min(gh - 2, Math.max(0, Math.floor(gy))), fx = Math.min(1, Math.max(0, gx - x1)), fy = Math.min(1, Math.max(0, gy - y1)); let sw = 0, sz = 0; for (let j = 0; j < 4; j++) { const xx = x1 + (j & 1), yy = y1 + (j >> 1), k = (j & 1 ? fx : 1 - fx) * (j >> 1 ? fy : 1 - fy), i = yy * gw + xx; sw += Wt[i] * k; sz += Zt[i] * k; } return { w: sw, z: sw > 1e-4 ? sz / sw : 0 }; };

  // --- membership masks drawn at working size
  const mc = document.createElement('canvas'); mc.width = w; mc.height = h; const mg = mc.getContext('2d', { willReadFrequently: true });
  mg.setTransform(S, 0, 0, S, -x0 * S, -y0 * S); mg.fillStyle = '#fff'; mg.fill(headPath(P, fw, fh));
  const head = mg.getImageData(0, 0, w, h).data;
  mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, w, h); mg.setTransform(S, 0, 0, S, -x0 * S, -y0 * S); mg.beginPath(); OVAL.forEach((i, k) => k ? mg.lineTo(P[i].x, P[i].y) : mg.moveTo(P[i].x, P[i].y)); mg.closePath(); mg.fill();
  const faceM = new Float32Array(w * h); { const d = mg.getImageData(0, 0, w, h).data; for (let i = 0; i < w * h; i++) faceM[i] = d[i * 4 + 3] / 255; }
  const faceS = boxBlur(boxBlur(faceM, w, h, Math.round(14 * S)), w, h, Math.round(10 * S));

  // --- height map: cranium ellipsoid + landmark relief
  const ecy = (topL - fhL * .32 + chinL + fhL * .02) / 2, eb = (chinL + fhL * .02 - (topL - fhL * .32)) / 2, ea = fwL * .52, ec = fwL * .46, K = o.relief == null ? 1.25 : o.relief;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - cxL) / ea, dy = (y - ecy) / eb, e = 1 - dx * dx - dy * dy; let hh = e > 0 ? ec * Math.pow(e, .72) : 0;
    const L = lmH(x, y); hh += K * L.z * S * Math.min(1, L.w * 1.2) * faceS[y * w + x]; H[y * w + x] = hh;
  }
  const hm = new Float32Array(w * h); for (let i = 0; i < w * h; i++) hm[i] = head[i * 4 + 3] / 255;
  const hmS = boxBlur(boxBlur(hm, w, h, Math.round(9 * S)), w, h, Math.round(9 * S)); for (let i = 0; i < w * h; i++) { const y = (i / w) | 0, x = i % w, dx = (x - cxL) / ea, dy = (y - ecy) / eb; if (dx * dx + dy * dy >= 1) H[i] = Math.max(H[i], hmS[i] * ec * .45 * (hm[i] > 0 ? 1 : 0)); }
  const Hs = boxBlur(boxBlur(H, w, h, Math.round(4 * S)), w, h, Math.round(4 * S)), Hb2 = boxBlur(boxBlur(Hs, w, h, Math.round(16 * S)), w, h, Math.round(16 * S));

  // --- low-frequency tone from the photo (gives believable planes, never features)
  const pc = document.createElement('canvas'); pc.width = w; pc.height = h; const pg = pc.getContext('2d', { willReadFrequently: true });
  pg.save(); pg.setTransform(S, 0, 0, S, -x0 * S, -y0 * S); pg.translate(fr.cx, fr.cy); if (fr.mirror) pg.scale(-1, 1); pg.rotate(fr.r); pg.scale(fr.s, fr.s); pg.translate(-fr.fc.x, -fr.fc.y); pg.drawImage(im, 0, 0, srcW, srcH); pg.restore();
  const pd = pg.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h); for (let i = 0; i < w * h; i++) lum[i] = (pd[i * 4] * .3 + pd[i * 4 + 1] * .59 + pd[i * 4 + 2] * .11) / 255;
  const wash = boxBlur(boxBlur(lum, w, h, Math.round(22 * S)), w, h, Math.round(22 * S));
  let wm = 0, wn = 0; for (let i = 0; i < w * h; i += 7) if (faceM[i] > .5) { wm += wash[i]; wn++; } wm = wm / Math.max(1, wn) || .5;

  // --- shading
  const out = new ImageData(w, h), od = out.data, lx = -.16, ly = -.5, lz = .85, ln = Math.hypot(lx, ly, lz), Lx = lx / ln, Ly = ly / ln, Lz = lz / ln, st = Math.max(1, Math.round(1.5 * S));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = head[i * 4 + 3]; if (a < 8) continue;
    const gx = (Hs[y * w + Math.min(w - 1, x + st)] - Hs[y * w + Math.max(0, x - st)]) / (2 * st), gy = (Hs[Math.min(h - 1, y + st) * w + x] - Hs[Math.max(0, y - st) * w + x]) / (2 * st);
    const nl = Math.hypot(gx, gy, 1), nx = -gx / nl, ny = -gy / nl, nz = 1 / nl;
    const diff = Math.max(0, nx * Lx + ny * Ly + nz * Lz), rim = Math.pow(1 - nz, 1.7), ao = Math.max(.35, Math.min(1.08, 1 - (Hb2[i] - Hs[i]) * .024 / S));
    const tone = .84 + .32 * Math.max(0, Math.min(1, (wash[i] - wm) * 1.6 + .5));
    let v = (.11 + .30 * diff + 1.45 * Math.pow(rim, 1.35)) * ao * tone; v = Math.pow(Math.max(0, v), 1.12);
    const k = Math.max(0, Math.min(255, Math.round(v * 255))) * 3; od[i * 4] = lut[k]; od[i * 4 + 1] = lut[k + 1]; od[i * 4 + 2] = lut[k + 2]; od[i * 4 + 3] = 255;
  }
  const rc = document.createElement('canvas'); rc.width = w; rc.height = h; rc.getContext('2d').putImageData(out, 0, 0);
  // crisp, slightly feathered silhouette
  const sc = document.createElement('canvas'); sc.width = Wb; sc.height = Hb; const sg = sc.getContext('2d');
  sg.setTransform(1, 0, 0, 1, -x0, -y0); sg.filter = 'blur(.7px)'; sg.fillStyle = '#fff'; sg.fill(headPath(P, fw, fh)); sg.setTransform(1, 0, 0, 1, 0, 0); sg.filter = 'none';
  sg.globalCompositeOperation = 'source-in'; sg.imageSmoothingQuality = 'high'; sg.drawImage(rc, 0, 0, Wb, Hb);
  const ny0 = chin.y - y0 - fh * .1, gr = sg.createLinearGradient(0, 0, 0, Hb), t0 = Math.min(.99, ny0 / Hb), t1 = Math.min(1, (ny0 + fh * .24) / Hb); gr.addColorStop(0, '#000'); gr.addColorStop(t0, '#000'); gr.addColorStop(t1, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.globalCompositeOperation = 'destination-in'; sg.fillStyle = gr; sg.fillRect(0, 0, Wb, Hb); sg.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalAlpha = o.alpha == null ? 1 : o.alpha; ctx.drawImage(sc, x0, y0); ctx.restore();
  return { P, x0, y0, Wb, Hb };
}
