import { FaceLandmarker, FilesetResolver } from './vendor/vision_bundle.mjs';
import { shapeMetrics, skinMetrics, scanQuality, poseFromMatrix, poseFromLandmarks, faceShape, median, CATALOG, fmt } from './metrics.js';
import { frame, drawFace, drawOverlay, drawIdle, alignedCanvas, setFaceLandmarker } from './render.js';
import { insights, changes, changeText, flatten } from './coach.js';
import { answer, aiContext, describe } from './profile.js';
import { SOURCE_NOTE } from './knowledge.js';

const $ = id => document.getElementById(id), W = 1200, H = 740, DPR = 2;
const api = window.facet || {};
const cv = $('cv'), ctx = cv.getContext('2d'); cv.width = W * DPR; cv.height = H * DPR;
const layer = document.createElement('canvas'); layer.width = W * DPR; layer.height = H * DPR;
const vid = $('vid');

let scans = [], view = 'over', cat = 'structure', metric = 'symmetry', showMesh = false, A = null, B = null;
let imgs = {}, lmCache = {}, curLayer = null, fadeT = 0, pctShow = 0;
let landmarker = null, lmImage = null, loading = true, loadErr = '';
let cam = null, st = null;

/* ---------- stage scaling ---------- */
function fit() { const s = Math.min(innerWidth / W, innerHeight / H), st = $('stage'); st.style.transform = 'scale(' + s + ')'; st.style.left = (innerWidth - W * s) / 2 + 'px'; st.style.top = (innerHeight - H * s) / 2 + 'px'; st.style.marginLeft = 0; }
addEventListener('resize', fit); fit();

/* ---------- model ---------- */
async function loadModel() {
  try {
    const fs = await FilesetResolver.forVisionTasks('vendor/wasm');
    const mk = async mode => {
      const o = { baseOptions: { modelAssetPath: 'models/face_landmarker.task', delegate: 'GPU' }, runningMode: mode, numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true };
      try { return await FaceLandmarker.createFromOptions(fs, o); } catch (e) { o.baseOptions.delegate = 'CPU'; return await FaceLandmarker.createFromOptions(fs, o); }
    };
    landmarker = await mk('VIDEO'); lmImage = await mk('IMAGE');
    setFaceLandmarker({ tess: FaceLandmarker.FACE_LANDMARKS_TESSELATION, contours: FaceLandmarker.FACE_LANDMARKS_CONTOURS });
  } catch (e) { loadErr = String(e && e.message || e); console.error(e); }
  loading = false; renderAll();
}

/* ---------- data ---------- */
const toLm = a => a.map(p => ({ x: p[0], y: p[1], z: p[2] }));
async function refresh(selectLast) {
  scans = (await api.listScans()) || [];
  if (selectLast) sel = null;
  if (selectLast || !A) { B = scans.length ? scans[scans.length - 1].id : null; A = scans.length > 1 ? scans[0].id : B; }
  if (A && !scans.find(s => s.id === A)) A = scans[0] && scans[0].id; if (B && !scans.find(s => s.id === B)) B = scans.length ? scans[scans.length - 1].id : null;
  renderAll();
}
async function img(id) {
  if (imgs[id]) return imgs[id];
  const url = await api.scanImg(id); if (!url) return null;
  return imgs[id] = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; });
}
const latest = () => scans[scans.length - 1];
const fdate = ts => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const ftime = ts => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/* ---------- views ---------- */
const CATS = { structure: ['jawCheek', 'lowerThird', 'fwhr', 'chinAngle', 'eyeSpacing'], eyes: ['canthalTilt', 'eyeOpen', 'underEye', 'browLift', 'eyeSpacing'], skin: ['evenness', 'redness', 'underEye', 'facialHair', 'browDensity'], groom: ['browDensity', 'facialHair', 'browLift', 'evenness', 'underEye'] };
const CATNAME = { structure: 'Structure', eyes: 'Eyes', skin: 'Skin', groom: 'Grooming' };
const HINT = { symmetry: 'How closely the left and right halves mirror each other', jawCheek: 'Jaw width relative to cheek width', lowerThird: 'Lower face length vs mid face', fwhr: 'Face width vs upper-face height', chinAngle: 'How tapered the chin is', canthalTilt: 'Tilt of the eye line, outer corner up is positive', eyeOpen: 'Eye opening vs eye width', eyeSpacing: 'Gap between eyes vs eye width', browLift: 'Brow to eyelid distance, relative to eye spacing', underEye: 'How much darker the under-eye is than your cheek', evenness: 'Consistency of tone and texture', redness: 'Cheek redness in this light', browDensity: 'How filled-in the brows read', facialHair: 'Shadow from stubble or beard' };
function setView(v) {
  if (view === 'scan' && v !== 'scan') stopCam();
  view = v;
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === 'v-' + v));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('bottom').style.display = v === 'scan' ? 'none' : 'flex'; document.body.classList.toggle('notover', v !== 'over');
  $('catpill').firstElementChild.nextSibling.textContent = v === 'over' ? 'Category · ' + CATNAME[cat] : v === 'scan' ? 'Guided scan' : v === 'time' ? 'Timeline' : 'Coach';
  if (v === 'scan') startScan();
  renderAll();
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => setView(b.dataset.v));
$('startscan').onclick = () => setView('scan');
document.querySelectorAll('#cats button').forEach(b => b.onclick = () => { cat = b.dataset.c; document.querySelectorAll('#cats button').forEach(x => x.classList.toggle('on', x === b)); $('catpill').firstElementChild.nextSibling.textContent = 'Category · ' + CATNAME[cat]; renderOver(); });
$('tglmesh').onclick = () => { showMesh = !showMesh; $('tglmesh').classList.toggle('on', showMesh); if (view === 'over') renderOver(); }; 

function renderAll() { renderOver(); renderTime(); renderCoach(); }

/* ---------- overview ---------- */
const ANCH = { L1: { lm: 234, x: 468, y: 396 }, R1: { lm: 263, x: 936, y: 150 }, LAB: { lm: 435, x: 792, y: 482 } };
let activeAnch = [], sel = null, showThermal = true, showBeam = false, playT = null, pillAt = null;
const shown = () => (sel != null && scans[sel]) || latest();
const ICO = { arr: '<svg viewBox="0 0 12 12"><path d="M3 9l6-6M4 3h5v5"/></svg>', pulse: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2-6 4 12 2-6h6"/></svg>', ruler: '<svg viewBox="0 0 24 24"><path d="M4 16L16 4l4 4L8 20z M8 12l2 2M11 9l2 2"/></svg>', eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>', drop: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6 6 11a6 6 0 01-12 0c0-5 6-11 6-11z"/></svg>', cfg: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 10h8M8 14h5"/></svg>', heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.500-7 10-7 10z"/></svg>', face: '<svg viewBox="0 0 24 24"><path d="M12 3c4 0 7 3 7 7 0 5-3 8-7 11-4-3-7-6-7-11 0-4 3-7 7-7z"/></svg>' };
const GICON = { symmetry: 'face', jawCheek: 'ruler', lowerThird: 'ruler', fwhr: 'ruler', chinAngle: 'ruler', canthalTilt: 'eye', eyeOpen: 'eye', eyeSpacing: 'eye', browLift: 'eye', underEye: 'drop', evenness: 'drop', redness: 'drop', browDensity: 'eye', facialHair: 'pulse' };
function deltaLine(k) {
  if (scans.length < 2) return '<div class="dl">First scan</div>';
  const ch = changes(scans).find(c => c.k === k);
  if (!ch) return '<div class="dl g">Steady</div>';
  const t = (ch.delta > 0 ? '+' : '') + ch.delta.toFixed(CATALOG[k].dec);
  return '<div class="dl ' + (ch.good === false ? 'w' : 'g') + '">' + (ch.dir === 'up' ? '▲ ' : '▼ ') + t + ' vs usual</div>';
}
function metricCard(el, k, sc) {
  const c = CATALOG[k], v = sc ? flatten(sc)[k] : null, txt = v == null ? '–' : v.toFixed(c.dec);
  el.innerHTML = '<div class="lab">' + c.label + '</div>' + (sc ? deltaLine(k) : '<div class="dl">No scan yet</div>') + '<button class="arr" data-act="details" title="All measurements">' + ICO.arr + '</button><div class="un">' + (ICO[GICON[k]] || ICO.pulse) + '<span>' + (c.unit.trim() || 'ratio') + '</span></div><div class="val">' + txt + '<small>' + (c.unit.trim() ? c.unit : '') + '</small></div>';
  el.dataset.k = k; el.title = HINT[k] || '';
}
function smoothPath(p) { if (p.length < 2) return ''; let d = 'M' + p[0][0] + ',' + p[0][1]; for (let i = 1; i < p.length; i++) { const mx = (p[i - 1][0] + p[i][0]) / 2; d += ' C' + mx + ',' + p[i - 1][1] + ' ' + mx + ',' + p[i][1] + ' ' + p[i][0] + ',' + p[i][1]; } return d; }
const typical = k => { const v = scans.map(s => flatten(s)[k]).filter(x => x != null); return v.length ? median(v).toFixed(CATALOG[k].dec) : '–'; };
function ticks(sym, n, w) { const at = sym == null ? -1 : Math.round(((Math.max(70, Math.min(100, sym)) - 70) / 30) * (n - 1)); let tk = ''; for (let i = 0; i < n; i++) { const d = Math.abs(i - at), h = i === at ? 12 : d < 3 ? 9 : i % 4 === 0 ? 7 : 5; tk += '<line x1="' + (i * (w / n) + 1) + '" x2="' + (i * (w / n) + 1) + '" y1="12" y2="' + (12 - h) + '" stroke="' + (d < 3 ? '#fff' : 'rgba(255,255,255,.26)') + '" stroke-width="' + (i === at ? 1.8 : 1.1) + '"/>'; } return tk; }
function renderOver() {
  const sc = shown(), keys = CATS[cat], q = sc ? sc.quality : null;
  $('empty').style.display = !sc && !loading ? 'block' : 'none';
  $('sub').innerHTML = sc ? fdate(sc.ts) + ' · ' + ftime(sc.ts) + '<br>' + scans.length + (scans.length === 1 ? ' scan' : ' scans') + ' stored on this Mac' : (loading ? 'Loading face model…' : loadErr ? 'Face model failed to load' : 'Ready when you are');
  metricCard($('L1'), keys[0], sc); $('L1').classList.add('bloom'); $('L1').style.opacity = sc ? 1 : .6;
  metricCard($('R1'), keys[1], sc); $('R1').style.opacity = sc ? 1 : .6;
  // progress gauge
  const chs = scans.length > 1 ? changes(scans) : [], net = chs.reduce((a, c) => a + (c.good === false ? -1 : 1), 0), pos = scans.length < 2 ? .5 : Math.max(.12, Math.min(.88, .5 + net * .12));
  const R = 82, cx = 135, cy = 98, ang = Math.PI * (1 - pos), kx = cx + R * Math.cos(ang), ky = cy - R * Math.sin(ang);
  const arc = (a0, a1) => { const x0 = cx + R * Math.cos(a0), y0 = cy - R * Math.sin(a0), x1 = cx + R * Math.cos(a1), y1 = cy - R * Math.sin(a1); return 'M' + x0.toFixed(1) + ',' + y0.toFixed(1) + ' A' + R + ',' + R + ' 0 0 1 ' + x1.toFixed(1) + ',' + y1.toFixed(1); };
  const status = !sc ? 'Waiting for a scan' : scans.length < 2 ? 'Preliminary result' : chs.length ? chs.length + (chs.length === 1 ? ' change' : ' changes') + ' detected' : 'Holding steady';
  $('L3').innerHTML = '<div class="rowt">' + ICO.heart + 'Progress status</div>' +
    '<div class="stats"><div>Compared with<b>' + (scans.length > 1 ? 'Last ' + Math.min(3, scans.length - 1) : 'Nothing yet') + '</b></div></div><div class="stats stats2"><div>Scans<b>' + scans.length + '</b></div></div>' +
    '<div id="gauge"><svg viewBox="0 0 270 110" width="190" height="77" style="position:absolute;left:3px;top:-12px"><path d="' + arc(Math.PI * .93, Math.PI * .07) + '" stroke="rgba(255,255,255,.12)" stroke-width="2.4" fill="none" stroke-dasharray="1 5"/><path d="' + arc(Math.PI * .93, ang) + '" stroke="#fff" stroke-width="2.2" fill="none"/><circle cx="' + kx.toFixed(1) + '" cy="' + ky.toFixed(1) + '" r="5" fill="#7fb8a2" stroke="rgba(255,255,255,.4)"/></svg><div class="pill">' + status + '</div><span class="gl3" style="left:0">Behind</span><span class="gl3" style="left:50%;transform:translateX(-50%)">Steady</span><span class="gl3" style="right:0">Ahead</span></div>';
  // trend (selected metric across scans)
  const mk = metric, mc = CATALOG[mk], pts = scans.map(s => flatten(s)[mk]).filter(v => v != null);
  let wave = '';
  if (pts.length) { const lo = Math.min(...pts), hi = Math.max(...pts), sp = hi - lo || 1, xy = pts.map((v, i) => [pts.length === 1 ? 111 : 8 + i * (206 / (pts.length - 1)), pts.length === 1 ? 26 : 50 - ((v - lo) / sp) * 38]); wave = '<svg class="wave" viewBox="0 0 222 64"><path d="' + (xy.length > 1 ? smoothPath(xy) : 'M0,26 L222,26') + '" fill="none"/>' + xy.map((p, i) => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (i === xy.length - 1 ? 3.8 : 2.5) + '"/>').join('') + '</svg>'; }
  const lastv = pts.length ? pts[pts.length - 1] : null, med = pts.length ? median(pts) : null;
  $('R2').innerHTML = '<div class="rowt">' + ICO.pulse + mc.label + '</div><button class="arr" data-act="trend" title="Open timeline">' + ICO.arr + '</button>' + wave + '<div class="tri"><div>Latest<b>' + (lastv == null ? '–' : lastv.toFixed(mc.dec)) + '<small>' + mc.unit.trim() + '</small></b></div><div>Typical<b>' + (med == null ? '–' : med.toFixed(mc.dec)) + '<small>' + mc.unit.trim() + '</small></b></div><div>Scans<b>' + scans.length + '</b></div></div>';
  $('R2').dataset.k = mk;
  // configuration
  const tg = (id, label, on) => '<div class="tog ' + (on ? 'on' : '') + '" data-t="' + id + '">' + label + '<i></i></div>';
  $('R4').innerHTML = '<div class="rowt">' + ICO.cfg + 'Analytic configuration</div><div style="margin-top:14px">' + tg('mesh', 'Face mesh', showMesh) + tg('thermal', 'Thermal relief', showThermal) + tg('beam', 'Scan beam', showBeam) + '</div><button class="linkbtn" id="allm">All measurements</button>';
  $('R4').querySelectorAll('.tog').forEach(t => t.onclick = () => { const k = t.dataset.t; if (k === 'mesh') showMesh = !showMesh; else if (k === 'beam') showBeam = !showBeam; else { showThermal = !showThermal; } $('tglmesh').classList.toggle('on', showMesh); renderOver(); });
  $('allm').onclick = showDetails;
  // floating quality ring
  const qs = q ? q.score : 0, qlab = !q ? 'No scan' : qs >= 85 ? 'Optimal' : qs >= 70 ? 'Good' : qs >= 50 ? 'Fair' : 'Rescan advised';
  $('qring').innerHTML = '<div class="n">' + (q ? qs : '–') + '<small>Scan quality</small></div><svg viewBox="0 0 56 56"><circle class="t" cx="28" cy="28" r="25"/><circle class="p" cx="28" cy="28" r="25" stroke-dasharray="' + (157 * qs / 100).toFixed(1) + ' 157"/><text x="28" y="31">' + qlab.split(' ')[0] + '</text></svg>';
  // face callout
  const k3 = keys[2]; $('faceLab').innerHTML = sc ? CATALOG[k3].label + '<small>' + flatten(sc)[k3].toFixed(CATALOG[k3].dec) + CATALOG[k3].unit + ' · typical ' + typical(k3) + CATALOG[k3].unit + '</small>' : '';
  // instrument strip readouts
  const sym = sc ? sc.shape.symmetry : null, fs = sc ? faceShape(sc.shape) : null;
  $('readouts').innerHTML = '<div class="seg"><div class="k">Symmetry</div><div class="v">' + (sym == null ? '–' : Math.round(sym)) + '<small>%</small></div><svg class="rl" viewBox="0 0 112 12">' + ticks(sym, 28, 112) + '</svg></div><div class="seg"><div class="k">Face shape</div><div class="v" style="font-size:23px;letter-spacing:-.4px;margin-top:6px">' + (fs ? fs.name : '–') + '</div></div>';
  // scrubber
  const tr = $('strack'), n = scans.length; tr.innerHTML = '';
  scans.forEach((s, i) => { const d = document.createElement('i'); d.style.left = (n === 1 ? 50 : i / (n - 1) * 100) + '%'; if (shown() === s) d.className = 'on'; d.title = fdate(s.ts); d.onclick = () => { sel = i; renderOver(); }; tr.appendChild(d); });
  $('sdate').textContent = sc ? fdate(sc.ts) : ''; $('scrub').style.opacity = n ? 1 : 0;
  document.querySelectorAll('#v-over .arr').forEach(b => b.onclick = e => { e.stopPropagation(); if (b.dataset.act === 'trend') { metric = $('R2').dataset.k; setView('time'); } else showDetails(); });
  activeAnch = [ANCH.L1, ANCH.R1, ANCH.LAB];
  prepareLayer();
}
function showDetails() {
  const sc = shown(); if (!sc) { showSheet('<h2>All measurements</h2><p>Run a scan and every measurement appears here.</p><button class="btn" id="closesheet">Close</button>'); $('closesheet').onclick = hideSheet; return; }
  const f = flatten(sc), groups = [['Structure', CATS.structure], ['Eyes', CATS.eyes], ['Skin & grooming', ['evenness', 'redness', 'facialHair', 'browDensity']]], seen = new Set();
  let html = '<h2>All measurements</h2><p>Measured from your scan on ' + fdate(sc.ts) + '. These come from a flat 2D scan, so small differences can be noise. Tap one to see its history.</p>';
  groups.forEach(([n, ks]) => { const list = [...new Set(ks)].filter(k => CATALOG[k] && !seen.has(k)); if (!list.length) return; html += '<div class="dgrp">' + n + '</div><div class="dgrid">' + list.map(k => { seen.add(k); const c = CATALOG[k], v = f[k]; return '<button class="drow" data-k="' + k + '"><span><b>' + c.label + '</b><em>' + (HINT[k] || '') + '</em></span><span class="dv">' + (v == null ? '–' : v.toFixed(c.dec)) + '<small>' + c.unit.trim() + '</small></span></button>'; }).join('') + '</div>'; });
  html += '<button class="btn" id="closesheet">Close</button>'; showSheet(html); $('sheet').classList.add('wide'); $('closesheet').onclick = hideSheet;
  $('sheet').querySelectorAll('.drow').forEach(b => b.onclick = () => { metric = b.dataset.k; hideSheet(); setView('time'); });
}
$('splay').onclick = () => { if (playT) { clearInterval(playT); playT = null; return; } if (scans.length < 2) return; sel = 0; renderOver(); playT = setInterval(() => { sel = (sel == null ? 0 : sel + 1); if (sel >= scans.length) { clearInterval(playT); playT = null; sel = null; } renderOver(); }, 1300); };
$('srch').onclick = () => openChat(true);

let layerKey = '';
async function prepareLayer() {
  const sc = shown(); if (!sc) { curLayer = null; return; }
  const key = sc.id + (showThermal ? 't' : 'p'); if (key === layerKey && curLayer) return;
  const im = await img(sc.id); if (!im || shown() !== sc) return;
  const lm = lmCache[sc.id] || (lmCache[sc.id] = toLm(sc.landmarks));
  const fr = frame(lm, sc.w, sc.h, W, H, 600, 362, 400, false);
  const g = layer.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  drawFace(g, im, sc.w, sc.h, lm, fr, { fast: false, thermal: showThermal });
  curLayer = { sc, lm, fr }; layerKey = key; fadeT = performance.now();
}

/* ---------- main draw loop ---------- */
function loop(now) {
  const t = now / 1000; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  if (view === 'over') {
    if (curLayer) {
      const a = Math.min(1, (now - fadeT) / 900);
      ctx.globalAlpha = a; ctx.drawImage(layer, 0, 0, W, H); ctx.globalAlpha = 1;
      drawOverlay(ctx, curLayer.lm, curLayer.fr, { t, srcW: curLayer.sc.w, srcH: curLayer.sc.h, anchors: a > .6 ? activeAnch : null, beam: showBeam, meshA: showMesh ? .13 : 0, mesh: showMesh });
      const p = Math.min(100, Math.round(((now - fadeT) / 2200) * 100)), el = $('scanpct'); el.textContent = p < 100 ? 'Analyzing ' + p + '%' : 'Scan quality ' + curLayer.sc.quality.score + '%'; el.style.opacity = a > .6 ? 1 : 0; $('faceLab').style.opacity = a > .8 ? 1 : 0;
    } else drawIdle(ctx, W, H, t);
  } else if (view === 'scan') drawScan(t, now);
  requestAnimationFrame(loop);
}

/* ---------- scan ---------- */
const CHECKS = [['pose', 'Head straight'], ['light', 'Even lighting'], ['dist', 'Distance & centre'], ['expr', 'Neutral face']];
function setChecks(o) { $('checks').innerHTML = CHECKS.map(([k, l]) => '<div class="' + (o && o[k] ? 'ok' : '') + '">' + l + '</div>').join(''); }
async function startScan() {
  setChecks(null); $('guide').textContent = 'Starting camera…'; $('force').hidden = true;
  if (!landmarker) { $('guide').textContent = loading ? 'Loading face model… one moment' : 'Face model did not load: ' + loadErr; if (loading) { const w = setInterval(() => { if (!loading) { clearInterval(w); if (view === 'scan') startScan(); } }, 300); } return; }
  const ok = api.askCamera ? await api.askCamera() : true;
  if (!ok) { showSheet('<h2>Camera is off</h2><p>Facet needs the camera to scan. Turn it on in System Settings, Privacy & Security, Camera, then switch Facet on.</p><button class="btn" id="opencam">Open settings</button><button class="btn" id="closesheet">Close</button>'); $('opencam').onclick = () => api.cameraSettings(); $('closesheet').onclick = hideSheet; setView('over'); return; }
  try {
    cam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
    vid.srcObject = cam; await vid.play();
  } catch (e) { $('guide').textContent = 'Could not open the camera: ' + (e.message || e); return; }
  st = { stable: 0, frames: [], lightAt: 0, light: null, started: performance.now(), lastTs: 0, lm: null, busy: false };
}
function stopCam() { if (cam) { cam.getTracks().forEach(t => t.stop()); cam = null; } vid.srcObject = null; st = null; $('ringfg').style.strokeDasharray = '0 289'; }
$('cancel').onclick = () => setView('over');

function lightCheck(lm) {
  const c = document.createElement('canvas'), w = 480, h = Math.round(480 * vid.videoHeight / vid.videoWidth); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(vid, 0, 0, w, h);
  const r = skinMetrics(g.getImageData(0, 0, w, h), w, h, lm); return r ? { bright: r.q.brightness, diff: r.q.lightDiff } : null;
}
function readFace(res, w, h) {
  const lm = res.faceLandmarks && res.faceLandmarks[0]; if (!lm) return null;
  const mat = res.facialTransformationMatrixes && res.facialTransformationMatrixes[0];
  const pose = (mat && poseFromMatrix(mat.data)) || poseFromLandmarks(lm);
  const bs = {}; (res.faceBlendshapes && res.faceBlendshapes[0] ? res.faceBlendshapes[0].categories : []).forEach(c => bs[c.categoryName] = c.score);
  const expr = { smile: Math.max(bs.mouthSmileLeft || 0, bs.mouthSmileRight || 0), jawOpen: bs.jawOpen || 0, blink: Math.max(bs.eyeBlinkLeft || 0, bs.eyeBlinkRight || 0) };
  const faceFrac = Math.abs(lm[454].x - lm[234].x) * w / h, cxm = (lm[234].x + lm[454].x) / 2;
  return { lm, pose, expr, faceFrac, centered: cxm > .36 && cxm < .64 };
}
function drawScan(t, now) {
  if (!st || !cam || vid.readyState < 2 || !landmarker) { drawIdle(ctx, W, H, t); return; }
  if (!st.busy && now - st.lastTs > 30) {
    st.busy = true; st.lastTs = now;
    try {
      const res = landmarker.detectForVideo(vid, now), f = readFace(res, vid.videoWidth, vid.videoHeight);
      st.face = f;
      if (f) {
        if (now - st.lightAt > 500) { st.light = lightCheck(f.lm); st.lightAt = now; }
        const L = st.light, good = {
          pose: Math.abs(f.pose.yaw) < 6 && Math.abs(f.pose.pitch) < 7 && Math.abs(f.pose.roll) < 5,
          light: !!L && L.bright > 35 && L.bright < 88 && L.diff < .12,
          dist: f.faceFrac > .34 && f.faceFrac < .8 && f.centered,
          expr: f.expr.smile < .12 && f.expr.jawOpen < .08 && f.expr.blink < .35
        }; st.good = good; setChecks(good);
        const all = good.pose && good.light && good.dist && good.expr;
        let msg = 'Hold still…';
        if (!good.dist) msg = f.faceFrac <= .34 ? 'Move a little closer' : f.faceFrac >= .8 ? 'Move back a little' : 'Centre your face';
        else if (!good.pose) msg = Math.abs(f.pose.yaw) >= 6 ? 'Turn your head straight to the camera' : Math.abs(f.pose.pitch) >= 7 ? 'Level your chin' : 'Straighten your head';
        else if (!good.expr) msg = 'Relax your face, mouth closed, eyes open';
        else if (!good.light) msg = !L ? 'Checking light…' : L.bright <= 35 ? 'Too dark, face a window or lamp' : L.bright >= 88 ? 'Too bright or glare, soften the light' : 'Light one side more evenly';
        $('guide').textContent = all ? 'Hold still…' : msg;
        if (all) { if (!st.stable) st.stable = now; st.frames.push(f.lm.map(p => [p.x, p.y, p.z])); if (st.frames.length > 14) st.frames.shift(); } else { st.stable = 0; st.frames = []; }
        const prog = st.stable ? Math.min(1, (now - st.stable) / 1600) : 0; st.prog = prog;
        if (prog >= 1 && st.frames.length >= 8) { st.busy = true; capture(f).catch(e => { console.error(e); }); return; }
        if (!st.forceShown && now - st.started > 9000) { $('force').hidden = false; st.forceShown = true; }
      } else { setChecks(null); $('guide').textContent = 'Looking for your face…'; st.stable = 0; st.frames = []; st.prog = 0; }
    } catch (e) { console.error(e); }
    st.busy = false;
  }
  // render live preview (mirrored like a mirror)
  const f = st.face; ctx.save();
  if (f) {
    const fr = frame(f.lm, vid.videoWidth, vid.videoHeight, W, H, 600, 335, 400, true);
    drawFace(ctx, vid, vid.videoWidth, vid.videoHeight, f.lm, fr, { fast: true });
    drawOverlay(ctx, f.lm, fr, { t, srcW: vid.videoWidth, srcH: vid.videoHeight, beam: true, meshA: .16 });
    // progress arc
    ctx.strokeStyle = 'rgba(61,240,168,.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(600, 335, 150, 232, 0, -Math.PI / 2, -Math.PI / 2 + (st.prog || 0) * Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(600, 335, 150, 232, 0, 0, 7); ctx.stroke();
  } else { drawIdle(ctx, W, H, t); }
  ctx.restore();
}
$('force').onclick = () => { if (st && st.face && st.face.lm) { st.busy = true; st.frames = [st.face.lm.map(p => [p.x, p.y, p.z])]; capture(st.face).catch(console.error); } };

async function capture(f) {
  $('guide').textContent = 'Analyzing…';
  const w = vid.videoWidth, h = vid.videoHeight, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(vid, 0, 0, w, h);
  // steadier landmarks: median of the last frames
  const fr = st.frames, lm = fr[0].map((_, i) => ({ x: median(fr.map(a => a[i][0])), y: median(fr.map(a => a[i][1])), z: median(fr.map(a => a[i][2])) }));
  const finished = await finalize(c, g, lm, f, 'live'); stopCam(); setView('over'); return finished;
}
async function finalize(c, g, lm, f, source) {
  const w = c.width, h = c.height, sk = skinMetrics(g.getImageData(0, 0, w, h), w, h, lm);
  const shape = shapeMetrics(lm, w, h);
  const light = sk ? { bright: sk.q.brightness, diff: sk.q.lightDiff } : null;
  const quality = scanQuality({ pose: f.pose, expr: f.expr, light, faceFrac: f.faceFrac });
  const scan = { ts: Date.now(), w, h, source, landmarks: lm.map(p => [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]), pose: f.pose, quality, shape: stripPriv(shape), skin: sk ? sk.out : {}, light };
  const id = await api.saveScan(scan, c.toDataURL('image/jpeg', .88));
  imgs = {}; lmCache = {}; sel = null; layerKey = ''; await refresh(true); return id;
}
const stripPriv = o => { const r = {}; for (const k in o) if (!k.startsWith('_')) r[k] = o[k]; return r; };

/* upload */
$('upload').onclick = () => $('file').click();
$('file').onchange = e => { const f = e.target.files[0]; if (f) processFile(f); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) processFile(f); });
async function processFile(file) {
  if (!lmImage) { showSheet('<h2>Not ready</h2><p>The face model is still loading. Try again in a moment.</p><button class="btn" id="closesheet">Close</button>'); $('closesheet').onclick = hideSheet; return; }
  const url = URL.createObjectURL(file), im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; });
  if (!im) { return; }
  const sc = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, c.width, c.height);
  const res = lmImage.detect(c), f = readFace(res, c.width, c.height);
  if (!f) { showSheet('<h2>No face found</h2><p>Try a clear, front-facing photo with your whole face in view.</p><button class="btn" id="closesheet">Close</button>'); $('closesheet').onclick = hideSheet; return; }
  if (cam) stopCam(); await finalize(c, g, f.lm, f, 'upload'); setView('over');
}

/* ---------- timeline ---------- */
async function renderTime() {
  const list = $('tlist'); list.innerHTML = '';
  if (!scans.length) { list.innerHTML = '<div class="ic"><h3>No scans yet</h3><p>Your scans will line up here so you can compare before and after.</p></div>'; $('mpills').innerHTML = ''; $('chsvg').innerHTML = ''; $('chinfo').textContent = ''; $('cmpinfo').textContent = ''; $('cmpA').getContext('2d').clearRect(0, 0, 9999, 9999); $('cmpB').getContext('2d').clearRect(0, 0, 9999, 9999); return; }
  [...scans].reverse().forEach(s => {
    const d = document.createElement('div'); d.className = 'ti';
    d.innerHTML = '<img alt=""><div><b>' + fdate(s.ts) + '</b><span>' + ftime(s.ts) + ' · quality ' + s.quality.score + '</span><div class="ab"><button data-r="A" class="' + (A === s.id ? 'on' : '') + '">Before</button><button data-r="B" class="' + (B === s.id ? 'on' : '') + '">After</button><button data-r="D">Delete</button></div></div>';
    list.appendChild(d); img(s.id).then(im => { if (im) d.querySelector('img').src = im.src; });
    d.querySelectorAll('button').forEach(b => b.onclick = async e => { e.stopPropagation(); const r = b.dataset.r; if (r === 'A') A = s.id; else if (r === 'B') B = s.id; else { showSheet('<h2>Delete this scan?</h2><p>The photo and its measurements are removed from this Mac. This cannot be undone.</p><button class="btn danger" id="yes">Delete</button><button class="btn" id="no">Keep</button>'); $('no').onclick = hideSheet; $('yes').onclick = async () => { await api.deleteScan(s.id); hideSheet(); imgs = {}; lmCache = {}; sel = null; layerKey = ''; await refresh(true); }; return; } renderTime(); });
  });
  // metric pills + chart
  $('mpills').innerHTML = Object.keys(CATALOG).map(k => '<button data-k="' + k + '" class="' + (k === metric ? 'on' : '') + '">' + CATALOG[k].label + '</button>').join('');
  $('mpills').querySelectorAll('button').forEach(b => b.onclick = () => { metric = b.dataset.k; renderTime(); });
  drawChart(); drawCompare();
}
function drawChart() {
  const svg = $('chsvg'), c = CATALOG[metric], pts = scans.map((s, i) => ({ i, v: flatten(s)[metric], ts: s.ts })).filter(p => p.v != null);
  if (!pts.length) { svg.innerHTML = ''; return; }
  const vs = pts.map(p => p.v), base = median(vs.slice(0, -1).length ? vs.slice(0, -1) : vs);
  let lo = Math.min(...vs, base - c.noise * 2), hi = Math.max(...vs, base + c.noise * 2); if (hi - lo < c.noise * 4) { const m = (hi + lo) / 2; lo = m - c.noise * 2; hi = m + c.noise * 2; }
  const pad = (hi - lo) * .15; lo -= pad; hi += pad;
  const X = i => 30 + (pts.length === 1 ? 135 : (i / (pts.length - 1)) * 270), Y = v => 190 - ((v - lo) / (hi - lo)) * 160;
  let s = '<rect x="30" y="' + Y(base + c.noise) + '" width="270" height="' + Math.max(2, Y(base - c.noise) - Y(base + c.noise)) + '" fill="rgba(61,240,168,.1)"/><line x1="30" x2="300" y1="' + Y(base) + '" y2="' + Y(base) + '" stroke="rgba(61,240,168,.35)" stroke-dasharray="3 4"/>';
  s += '<polyline fill="none" stroke="#7dffc8" stroke-width="1.8" points="' + pts.map((p, i) => X(i) + ',' + Y(p.v)).join(' ') + '"/>';
  s += pts.map((p, i) => '<circle cx="' + X(i) + '" cy="' + Y(p.v) + '" r="4" fill="#04100c" stroke="#7dffc8" stroke-width="1.8"><title>' + fdate(p.ts) + ': ' + fmt(metric, p.v) + '</title></circle>').join('');
  s += '<text x="30" y="214" fill="rgba(232,255,246,.45)" font-size="9">' + fdate(pts[0].ts) + '</text><text x="300" y="214" text-anchor="end" fill="rgba(232,255,246,.45)" font-size="9">' + fdate(pts[pts.length - 1].ts) + '</text>';
  s += '<text x="30" y="20" fill="rgba(232,255,246,.8)" font-size="12">' + c.label + '</text>';
  svg.innerHTML = s;
  const last = pts[pts.length - 1].v, ch = changes(scans).find(x => x.k === metric);
  $('chinfo').innerHTML = 'Latest <b>' + fmt(metric, last) + '</b>' + (pts.length > 1 ? ' · typical for you <b>' + fmt(metric, base) + '</b>' : '') + '<br>The shaded band is normal scan-to-scan wobble. ' + (ch ? 'This scan is outside it, so the change looks real.' : (pts.length > 1 ? 'You are inside it, so treat small moves as noise.' : 'Scan again to build your trend.'));
}
async function drawCompare() {
  const a = scans.find(s => s.id === A), b = scans.find(s => s.id === B);
  const draw = async (cvs, s) => { const c = $(cvs); c.width = 660; c.height = 880; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 660, 880); if (!s) return; const im = await img(s.id); if (!im) return; const al = alignedCanvas(im, lmCache[s.id] || (lmCache[s.id] = toLm(s.landmarks)), s.w, s.h, { w: 660, h: 880 }); g.drawImage(al, 0, 0); };
  await Promise.all([draw('cmpA', a), draw('cmpB', b)]); setSlider();
  $('cmpinfo').innerHTML = a && b ? 'Photos are lined up by your eyes and head tilt so changes are easy to see.<br>Before: ' + fdate(a.ts) + ' · After: ' + fdate(b.ts) : '';
}
function setSlider() { const v = +$('cmpr').value; $('cmpB').style.clipPath = 'inset(0 0 0 ' + v + '%)'; $('cmpline').style.left = v + '%'; }
$('cmpr').oninput = setSlider;

/* ---------- coach ---------- */
function renderCoach() {
  const sc = latest();
  $('sub3').textContent = sc ? 'Based on your latest scan (' + fdate(sc.ts) + '). Suggestions are rule-based tips, not medical advice.' : 'Run a scan and your personal grooming and skin guidance shows up here.';
  $('cgrid').innerHTML = insights(scans).map(i => '<div class="ic ' + i.tone + '"><h3>' + i.title + '</h3><p>' + i.body + '</p></div>').join('');
  const chs = changes(scans);
  $('cchg').innerHTML = '<h2>What changed vs your recent scans</h2>' + (scans.length < 2 ? '<div class="chg"><span>Scan at least twice to see changes.</span></div>' : chs.length ? chs.map(c => { const t = changeText(c); return '<div class="chg"><div><b>' + t.label + '</b><span>' + t.text + '</span></div><em class="' + (c.good === false ? 'n' : 'g') + '">' + t.arrow + '</em></div>'; }).join('') : '<div class="chg"><span>Nothing moved beyond normal scan-to-scan wobble.</span></div>');
}

/* ---------- sheets ---------- */
function showSheet(html) { $('sheet').classList.remove('wide'); $('sheet').innerHTML = html; $('modal').hidden = false; }
function hideSheet() { $('modal').hidden = true; }
$('modal').onclick = e => { if (e.target.id === 'modal') hideSheet(); };
function showInfo() { showSheet('<h2>How accurate is this?</h2><p><b>Be realistic about what it can see.</b> Facet reads 478 points on your face from a flat camera. Lighting, angle and expression move the numbers more than your face actually changes, so Facet only calls something a change when it is bigger than normal scan-to-scan wobble.</p><p><b>Bone structure</b> does not change noticeably week to week in adults. What you can really track and improve: skin, under-eye area, brows, facial hair, hair, posture, and body composition (which changes how jaw and cheeks show).</p><p><b>For clean comparisons:</b> same spot, same light (a window in front of you), same time of day, relaxed face.</p><p><b>There is deliberately no looks score.</b> Rating a face with a number is not meaningful, and it is easy for it to feel worse than it is.</p><button class="btn" id="closesheet">Got it</button>'); $('closesheet').onclick = hideSheet; }
$('tglinfo').onclick = showInfo;
$('gear').onclick = () => { showSheet('<h2>Privacy & data</h2><p>Your photos and measurements are stored only in this app\'s folder on this Mac. Nothing is uploaded. The camera turns off the moment a scan ends.</p><p>' + scans.length + ' scan' + (scans.length === 1 ? '' : 's') + ' stored.</p><p><b>Optional: web research.</b> Paste your own Anthropic API key and Ask Facet searches the live web (reputable sites first, TikTok and Reddit flagged as anecdotal) for looksmaxxing and grooming guides. It sends only your question and measurement numbers, never photos or your name. The key is stored encrypted on this Mac. ' + (hasKey ? 'A key is saved.' : 'No key saved, so chat runs privately on this Mac.') + '</p><input id="keyin" type="password" placeholder="sk-ant-…"><button class="btn" id="savekey">' + (hasKey ? 'Replace key' : 'Save key') + '</button>' + (hasKey ? '<button class="btn" id="clearkey">Remove key</button>' : '') + '<br><button class="btn danger" id="wipe">Delete all my data</button><button class="btn" id="closesheet">Close</button>'); $('closesheet').onclick = hideSheet; $('savekey').onclick = async () => { const ok = await api.aiSetKey($('keyin').value); await refreshKey(); showSheet('<h2>' + (ok ? 'Key saved' : 'Not saved') + '</h2><p>' + (ok ? 'Ask Facet now researches the web with Claude. Only your questions and measurement numbers are sent.' : 'Enter a key first (and encryption must be available on this Mac).') + '</p><button class="btn" id="closesheet">OK</button>'); $('closesheet').onclick = hideSheet; }; if ($('clearkey')) $('clearkey').onclick = async () => { await api.aiSetKey(''); await refreshKey(); hideSheet(); }; $('wipe').onclick = () => { showSheet('<h2>Delete everything?</h2><p>All scans, photos and measurements will be removed from this Mac. This cannot be undone.</p><button class="btn danger" id="yes">Yes, delete all</button><button class="btn" id="no">Cancel</button>'); $('no').onclick = hideSheet; $('yes').onclick = async () => { await api.wipe(); hideSheet(); imgs = {}; lmCache = {}; sel = null; layerKey = ''; await refresh(true); }; }; };

/* ---------- chat ---------- */
let chatHist = [], hasKey = false, chatBusy = false, chatCtx = {}, noted = false;
const CHIPS = ['How can I make my eyes read sharper?', 'What\'s my eye shape?', 'Do I have hunter eyes?', 'Are my cheekbones prominent?', 'How do I sharpen my jawline?', 'What\'s true about TikTok looksmaxxing tips?', 'Skin routine that works', 'What should I work on?'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function addMsg(role, html, cls) { const d = document.createElement('div'); d.className = 'm ' + (role === 'user' ? 'u' : 'a') + (cls ? ' ' + cls : ''); if (role === 'user') d.textContent = html; else d.innerHTML = html; $('msgs').appendChild(d); $('msgs').scrollTop = 1e9; return d; }
function chatMode() { $('chatmode').textContent = hasKey ? 'Web research on · numbers only, never photos' : 'Private · built-in guides'; }
function openChat(on) { const c = $('chat'); const v = on == null ? !c.classList.contains('on') : on; c.classList.toggle('on', v); $('tglchat').classList.toggle('on', v); if (v) { setTimeout(() => $('cin').focus(), 300); if (!$('msgs').children.length) addMsg('assistant', scans.length ? 'Hey. Ask me about your <b>eye shape</b>, <b>cheekbones</b>, <b>jaw</b>, <b>skin</b> or <b>brows</b>, and ask <b>how to improve</b> any of them, for example "how can I make my eyes read sharper?"' : 'Hey. I can already answer <b>how-to</b> questions (eyes, jaw, cheekbones, skin, hair, brows, posture). Run a scan and I can also tell you your eye shape, cheekbone prominence and more from your own measurements.'); } }
$('tglchat').onclick = () => openChat(); $('chatx').onclick = () => openChat(false);
$('chips').innerHTML = CHIPS.map(c => '<button type="button">' + c + '</button>').join('');
$('chips').querySelectorAll('button').forEach(b => b.onclick = () => ask(b.textContent));
$('cform').onsubmit = e => { e.preventDefault(); const v = $('cin').value.trim(); if (v) { $('cin').value = ''; ask(v); } };
function webSheet() { $('gear').click(); }
async function ask(q) {
  if (chatBusy) return; chatBusy = true; addMsg('user', q); chatHist.push({ role: 'user', content: q });
  const wait = addMsg('assistant', '…'); let done = false;
  if (hasKey) {
    wait.textContent = 'Researching…';
    const r = await api.aiAsk(chatHist, scans.length ? aiContext(scans) : '{}');
    if (r && r.text) { const t = esc(r.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[(Proven|Likely|Anecdotal)\]/g, (m, w) => '<span class="tag ' + (w === 'Proven' ? 's' : w === 'Likely' ? 'm2' : 'a2') + '">' + w + '</span>').replace(/\n/g, '<br>'); wait.innerHTML = t + (r.sources && r.sources.length ? '<span class="src">Web sources: ' + r.sources.map(esc).join(' · ') + '</span>' : (r.web === false ? '<span class="src">Web search was not available on this key, so this is Claude without live research.</span>' : '')); chatHist.push({ role: 'assistant', content: r.text }); done = true; }
    else wait.innerHTML = '<i>Claude is unavailable (' + esc(r && r.error || 'unknown') + '). Using the built-in guides instead.</i><br><br>';
  }
  if (!done) { const base = answer(q, scans, chatCtx); wait.innerHTML = (wait.textContent === '…' ? '' : wait.innerHTML) + base; chatHist.push({ role: 'assistant', content: base.replace(/<[^>]+>/g, '') }); if (!hasKey && !noted && /class="tag/.test(base)) { noted = true; const n = addMsg('assistant', SOURCE_NOTE + '<br><button type="button" class="linkbtn" id="webon">Turn on web research</button>', 'note'); n.querySelector('#webon').onclick = webSheet; } }
  $('msgs').scrollTop = 1e9; chatBusy = false;
}
async function refreshKey() { hasKey = api.aiHasKey ? await api.aiHasKey() : false; chatMode(); }
refreshKey();

/* ---------- go ---------- */
if (api.listScans) refresh(true); else renderAll();
loadModel();
requestAnimationFrame(loop);
window.__facet = { scans: () => scans, setView, processFile, dbg: () => st && st.face ? { frac: st.face.faceFrac, cen: st.face.centered, pose: st.face.pose, expr: st.face.expr, light: st.light, good: st.good, vw: vid.videoWidth, vh: vid.videoHeight, x: [st.face.lm[234].x, st.face.lm[454].x] } : null };
