import * as THREE from 'three';
import { Viewer } from './viewer.js';
import { Thumbs } from './thumbs.js';
import { MATERIALS, materialById } from './materials.js';
import { SPACES, spaceById, thumbUrl } from './spaces.js';
import {
  SHAPES, ICONS,
  geometryFromIcon, geometryFromSvg, geometryFromText, supportedText, TEXT_UNSUPPORTED,
} from './shapes.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const COLORS = [
  '#6c4bff', '#ff4d6d', '#ff8a3d', '#ffd23f', '#3ddc97',
  '#2ec4ff', '#1f3cff', '#f2f2f2', '#9a9a9a', '#1a1a1a',
];

const state = {
  source: 'shape',
  shapeId: 'sphere',
  iconId: 'heart',
  customSvg: null,
  customSvgName: '',
  modelName: '',
  text: '3D',
  depth: 0.35,
  bevel: 0.06,
  material: 'chrome',
  color: '#ffffff',
  space: 'dusk',
  horizon: 40,
  intensity: 1,
  reflection: 1,
  shadow: 0.6,
  fov: 30,
  padding: 1.25,
  aspect: '16:9',
  quality: 2048,
  format: 'png', // png | jpg | svg (render inside an SVG) | vector (flat polygons)
  angles: 1, // 1 = the current view, 4 = front, 3/4 right, 3/4 left, top
  withBackground: true,
};

const viewer = new Viewer($('#stage'));
const thumbs = new Thumbs(160);

/* ================= Sliders ================= */

/** Build a slider inside `el`; returns set(value, fire). */
function buildSlider(el, { key, label, min, max, step, unit = '' }, initial, onChange) {
  const decimals = step >= 1 ? 0 : step >= 0.01 ? 2 : 3;
  const id = `slider-${key}`;
  el.classList.add('slider');
  el.innerHTML = `
    <div class="slider-head"><label for="${id}">${label}</label><span class="val"></span></div>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}">
  `;
  const input = el.querySelector('input');
  const valEl = el.querySelector('.val');
  const set = (v, fire = false) => {
    const n = Number(v);
    input.value = n;
    input.style.setProperty('--p', `${((n - min) / (max - min)) * 100}%`);
    valEl.textContent = n.toFixed(decimals) + unit;
    if (fire) onChange(n);
  };
  input.addEventListener('input', () => set(input.value, true));
  set(initial);
  return set;
}

const sliders = {};
const SLIDER_HANDLERS = {
  depth: rebuildGeometry,
  bevel: rebuildGeometry,
  horizon: (v) => viewer.setHorizon(v),
  intensity: (v) => viewer.setIntensity(v),
  reflection: (v) => viewer.setReflection(v),
  shadow: (v) => viewer.setShadow(v),
  fov: (v) => viewer.setFov(v),
  padding: (v) => viewer.setPadding(v),
};

for (const el of $$('.slider[data-key]')) {
  const d = el.dataset;
  const spec = { key: d.key, label: d.label, min: +d.min, max: +d.max, step: +d.step, unit: d.unit || '' };
  sliders[d.key] = buildSlider(el, spec, state[d.key], (n) => {
    state[d.key] = n;
    SLIDER_HANDLERS[d.key]?.(n);
  });
}

function setActive(container, el) {
  for (const b of container.children) b.classList.toggle('active', b === el);
}

/* ================= What to place ================= */

$('#source-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn) setSource(btn.dataset.source);
});

function setSource(source) {
  state.source = source;
  setActive($('#source-tabs'), $(`#source-tabs [data-source="${source}"]`));
  for (const pane of $$('.strip-pane')) pane.hidden = pane.dataset.pane !== source;
  $('#geometry-section').hidden = !(source === 'icon' || source === 'text');
  $('#keep-materials-row').hidden = source !== 'model';
  if (source !== 'model' || state.modelName) rebuildGeometry();
}

// Cards are live renders of each element in the current material
const thumbItems = [];
function makeCard(grid, { id, name, build, onPick }) {
  const b = document.createElement('button');
  b.className = 'card';
  b.dataset.id = id;
  b.innerHTML = `<img alt="" draggable="false"><span class="card-name">${name}</span>`;
  b.addEventListener('click', () => { setActive(grid, b); onPick(); });
  grid.appendChild(b);
  thumbItems.push({ id, build, img: b.querySelector('img') });
}

const shapeGrid = $('#shape-grid');
for (const s of SHAPES) {
  makeCard(shapeGrid, {
    id: `shape:${s.id}`, name: s.name, build: s.make,
    onPick: () => { state.shapeId = s.id; rebuildGeometry(); },
  });
}

const iconGrid = $('#icon-grid');
const svgCard = iconGrid.querySelector('.card-upload');
for (const ic of ICONS) {
  makeCard(iconGrid, {
    id: `icon:${ic.id}`, name: ic.name,
    build: () => geometryFromIcon(ic, { depth: 0.35, bevel: 0.06 }),
    onPick: () => { state.iconId = ic.id; state.customSvg = null; rebuildGeometry(); },
  });
}
iconGrid.prepend(svgCard); // upload first, so it is always in view

// Strips scroll sideways: the mouse wheel scrolls them too, and the edges fade
// where there is more to see.
for (const grid of document.querySelectorAll('.cards')) {
  const update = () => {
    const max = grid.scrollWidth - grid.clientWidth;
    grid.classList.toggle('more-left', grid.scrollLeft > 2);
    grid.classList.toggle('more-right', grid.scrollLeft < max - 2);
  };
  grid.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || grid.scrollWidth <= grid.clientWidth) return;
    e.preventDefault();
    grid.scrollLeft += e.deltaY;
  }, { passive: false });
  grid.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(grid);
  // a picked card that is partly hidden scrolls into view
  grid.addEventListener('click', (e) => {
    e.target.closest('.card')?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  });
  update();
}

let thumbTimer;
function refreshThumbs() {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(
    () => thumbs.renderAll(thumbItems, { id: viewer.materialId, values: { ...viewer.values } }),
    120
  );
}

$('#svg-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (f) await loadSvgFile(f);
  e.target.value = '';
});

async function loadSvgFile(file) {
  state.customSvg = await file.text();
  state.customSvgName = file.name.replace(/\.svg$/i, '');
  setActive(iconGrid, svgCard);
  setSource('icon');
}

let textTimer;
$('#text-input').addEventListener('input', (e) => {
  state.text = e.target.value;
  clearTimeout(textTimer);
  textTimer = setTimeout(rebuildGeometry, 200);
});

async function loadModel(file) {
  try {
    toast('Loading model…');
    await viewer.loadModelFile(file);
    state.modelName = file.name.replace(/\.(glb|gltf)$/i, '');
    setSource('model');
    toast('Model loaded');
  } catch (err) {
    console.error(err);
    toast('Could not open this model file. Use a valid .glb or .gltf.');
  }
}

$('#model-input').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f) loadModel(f);
  e.target.value = '';
});
$('#keep-materials').addEventListener('change', (e) => viewer.setKeepOriginalMaterials(e.target.checked));

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragover'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragover'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragover');
  const f = e.dataTransfer.files[0];
  if (!f) return;
  if (/\.(glb|gltf)$/i.test(f.name)) loadModel(f);
  else if (/\.svg$/i.test(f.name)) loadSvgFile(f);
  else toast('Supported files: .glb, .gltf, .svg');
});

function rebuildGeometry() {
  const opts = { depth: state.depth, bevel: state.bevel };
  try {
    if (state.source === 'shape') {
      viewer.setGeometry(SHAPES.find((s) => s.id === state.shapeId).make());
    } else if (state.source === 'icon') {
      const geo = state.customSvg
        ? geometryFromSvg(state.customSvg, opts)
        : geometryFromIcon(ICONS.find((i) => i.id === state.iconId), opts);
      viewer.setGeometry(geo);
    } else if (state.source === 'text') {
      // an empty field keeps the last word on screen instead of an empty scene
      if (!state.text.trim()) return;
      if (supportedText(state.text) !== state.text) toast(TEXT_UNSUPPORTED, 3500);
      viewer.setGeometry(geometryFromText(state.text, opts));
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'Could not build this shape');
  }
}

/* ================= Surface ================= */

const materialGrid = $('#material-grid');
const materialBalls = [];
for (const m of MATERIALS) {
  const b = document.createElement('button');
  b.className = 'mat';
  b.dataset.material = m.id;
  b.innerHTML = `<img alt=""><span>${m.label.toLowerCase()}</span>`;
  b.addEventListener('click', () => setMaterial(m.id));
  materialGrid.appendChild(b);
  materialBalls.push({ id: 'ball', build: () => new THREE.SphereGeometry(1, 96, 64), img: b.querySelector('img'), materialId: m.id, def: m });
}

function renderMaterialBalls() {
  for (const ball of materialBalls) {
    ball.values = { ...Object.fromEntries(ball.def.params.map((p) => [p.key, p.value])), color: ball.def.color };
  }
  thumbs.renderAll(materialBalls, { id: 'glossy', values: {} }, 'balls');
}

function setMaterial(id) {
  state.material = id;
  setActive(materialGrid, materialGrid.querySelector(`[data-material="${id}"]`));
  const def = viewer.setMaterial(id);
  // each material comes with its natural colour (gold is gold); swatches can tint it
  state.color = def.color;
  markSwatch(def.color);
  buildMaterialParams(def);
  refreshThumbs();
}

function buildMaterialParams(def) {
  const box = $('#material-params');
  box.innerHTML = '';
  for (const p of def.params) {
    const el = document.createElement('div');
    box.appendChild(el);
    buildSlider(el, { ...p, label: p.label.toLowerCase(), key: `m-${p.key}` }, viewer.values[p.key], (n) => {
      viewer.setMaterialValue(p.key, n);
      refreshThumbs();
    });
  }
}

const swatches = $('#swatches');
const customSwatch = swatches.querySelector('.custom');
for (const c of COLORS) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.dataset.color = c;
  b.style.background = c;
  b.title = c;
  b.setAttribute('aria-label', `Colour ${c}`);
  b.addEventListener('click', () => setColor(c));
  swatches.insertBefore(b, customSwatch);
}
$('#color-input').addEventListener('input', (e) => setColor(e.target.value));

function markSwatch(c) {
  for (const b of swatches.querySelectorAll('[data-color]')) b.classList.toggle('active', b.dataset.color === c);
}

function setColor(c) {
  state.color = c;
  viewer.setColor(c);
  markSwatch(c);
  refreshThumbs();
}

/* ================= Environment ================= */

const spaceGrid = $('#space-grid');
for (const s of SPACES) {
  const b = document.createElement('button');
  b.className = 'space';
  b.dataset.space = s.id;
  const thumb = thumbUrl(s);
  const bg = thumb ? `url(${thumb})` : `linear-gradient(${s.backdrop[0]}, ${s.backdrop[1]})`;
  b.innerHTML = `<span class="space-img" style="background-image:${bg}"></span><span>${s.label.toLowerCase()}</span>`;
  b.addEventListener('click', () => setSpace(s.id));
  spaceGrid.appendChild(b);
}

async function setSpace(id) {
  const s = spaceById(id);
  state.space = id;
  setActive(spaceGrid, spaceGrid.querySelector(`[data-space="${id}"]`));
  const loading = $('#loading');
  const slow = setTimeout(() => { loading.hidden = false; }, 150);
  try {
    await viewer.setSpace(s);
    document.body.dataset.space = id; // which space is on screen (handy for checks)
    state.horizon = s.horizon || 0;
    sliders.horizon(state.horizon);
  } catch (err) {
    console.error(err);
    // say which file failed and why, so a problem can be reported precisely
    toast(`Could not load this space: ${err?.message || err}`, 9000);
  } finally {
    clearTimeout(slow);
    loading.hidden = true;
  }
}

// keep the horizon slider in step with a drifting sky
viewer.onFrame(() => {
  if (viewer.drift && viewer.frameCount % 10 === 0) {
    state.horizon = viewer.horizon;
    sliders.horizon(Math.round(viewer.horizon));
  }
});

$('#animate').addEventListener('change', (e) => viewer.setAnimated(e.target.checked));

/* ================= Camera ================= */

$('#view-presets').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  viewer.setView(btn.dataset.view);
  setActive($('#view-presets'), btn);
});
viewer.controls.addEventListener('start', () => setActive($('#view-presets'), null));

$('#btn-reset-view').addEventListener('click', () => {
  viewer.setView('three-quarter');
  setActive($('#view-presets'), $('#view-presets [data-view="three-quarter"]'));
});

$('#autorotate').addEventListener('change', (e) => viewer.setAutoRotate(e.target.checked));

/* ================= Export settings ================= */

$('#bg-mode').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.withBackground = btn.dataset.bg === 'with';
  setActive($('#bg-mode'), btn);
  updateExportHint();
});

const FORMATS = {
  png: { label: 'PNG', ext: 'png' },
  jpg: { label: 'JPEG', ext: 'jpg' },
  svg: { label: 'SVG', ext: 'svg' },
  vector: { label: 'SVG vector', ext: 'svg' },
};

function setFormat(f) {
  state.format = f;
  setActive($('#format'), $(`#format [data-format="${f}"]`));
  // vector always drops the space: only the object can be traced into polygons
  $('#bg-mode').classList.toggle('disabled', f === 'vector');
  updateExportHint();
}

$('#format').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn) setFormat(btn.dataset.format);
});

$('#angles').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.angles = Number(btn.dataset.angles);
  setActive($('#angles'), btn);
  updateExportHint();
});

// One place for export: the Export button opens the settings, Download saves.
const exportPop = $('#export-pop');
const exportBtn = $('#btn-export');
function toggleExport(open = exportPop.hidden) {
  exportPop.hidden = !open;
  exportBtn.setAttribute('aria-expanded', String(open));
}
exportBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleExport(); });
document.addEventListener('pointerdown', (e) => {
  if (!exportPop.hidden && !e.target.closest('.export-wrap')) toggleExport(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleExport(false); });

$('#aspect').addEventListener('change', (e) => { state.aspect = e.target.value; updateExportHint(); });
$('#quality').addEventListener('change', (e) => { state.quality = Number(e.target.value); updateExportHint(); });

function ratio() {
  const [a, b] = state.aspect.split(':').map(Number);
  return a / b;
}

function exportDims() {
  const r = ratio();
  const L = state.quality;
  return r >= 1 ? [L, Math.round(L / r)] : [Math.round(L * r), L];
}

function updateExportHint() {
  const [w, h] = exportDims();
  const f = state.format;
  let note;
  if (f === 'vector') note = 'flat-shaded polygons, object only, materials become plain colour';
  else if (!state.withBackground) note = f === 'jpg' ? 'object only on white (JPEG has no transparency)' : 'transparent, object only';
  else note = 'with background';
  if (f === 'svg') note += ', render embedded in SVG';
  const files = state.angles === 4 ? '4 files: front, 3/4 right, 3/4 left, top. ' : '';
  $('#export-hint').textContent = `${files}${w} × ${h} ${FORMATS[f].label}, ${note}`;
  $('#btn-save').textContent = `Download ${FORMATS[f].label}${state.angles === 4 ? ' × 4' : ''}`;
}

/* ================= Panel ================= */

const panel = $('#panel');
const panelBtn = $('#btn-panel');
function setPanel(open) {
  panel.classList.toggle('closed', !open);
  document.body.classList.toggle('panel-closed', !open);
  panelBtn.setAttribute('aria-expanded', String(open));
}
panelBtn.addEventListener('click', () => setPanel(panel.classList.contains('closed')));

/* ================= Export ================= */

function elementName() {
  if (state.source === 'shape') return SHAPES.find((s) => s.id === state.shapeId).name;
  if (state.source === 'icon') return state.customSvg ? state.customSvgName : ICONS.find((i) => i.id === state.iconId).name;
  if (state.source === 'text') return state.text;
  return state.modelName || 'model';
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'element';
}

// Inside a claude.ai artifact, files are saved through the `downloads` capability
// (the viewer confirms each file). Opened as a plain page, a regular link is used.
const downloadsReady = window.claude?.use
  ? window.claude.use('downloads').catch(() => null)
  : Promise.resolve(null);

async function download(blob, name) {
  const api = await downloadsReady;
  if (api) {
    await api.save({ filename: name, data: blob });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function renderExport() {
  const f = state.format;
  if (f === 'vector') return viewer.exportVectorSVG(state.quality, ratio());
  const type = f === 'jpg' ? 'image/jpeg' : 'image/png';
  const out = await viewer.exportImage(state.quality, ratio(), { background: state.withBackground, type });
  if (f === 'svg') out.blob = await pngToSvg(out.blob, out.width, out.height);
  return out;
}

/** Wrap a PNG render in an SVG document (pixels inside, transparency kept). */
async function pngToSvg(png, w, h) {
  const b64 = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(png);
  });
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>
` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
` +
    `<image width="${w}" height="${h}" href="data:image/png;base64,${b64}" xlink:href="data:image/png;base64,${b64}"/>
</svg>
`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

async function saveCurrent(suffix = '') {
  const { blob, width, height } = await renderExport();
  const bg = state.withBackground && state.format !== 'vector';
  const tag = state.format === 'vector' ? 'vector' : bg ? state.space : state.format === 'jpg' ? 'white' : 'transparent';
  const mat = state.format === 'vector' ? '' : `-${materialById(state.material).id}`;
  await download(blob, `volume-${slug(elementName())}${mat}-${tag}${suffix}-${width}x${height}.${FORMATS[state.format].ext}`);
}

function saveErrorMessage(err) {
  if (err?.code === 'declined') return 'Export cancelled';
  if (err?.code === 'rate_limited') return 'A save prompt is already open. Finish it first.';
  if (err?.code) return 'Saving files is not available in this view';
  return 'Export failed';
}

$('#btn-save').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  const label = FORMATS[state.format].label;
  try {
    if (state.angles === 4) {
      await saveAngles();
      toast(`4 angles exported as ${label}`);
    } else {
      await saveCurrent();
      toast(`${label} exported`);
    }
  } catch (err) {
    console.error(err);
    toast(saveErrorMessage(err));
  } finally {
    btn.disabled = false;
  }
});

/** Same element and settings from 4 standard angles, one file each. */
async function saveAngles() {
  const prevPos = viewer.camera.position.clone();
  const rotating = viewer.controls.autoRotate;
  viewer.setAutoRotate(false);
  try {
    for (const v of ['front', 'three-quarter', 'three-quarter-l', 'top']) {
      viewer.setView(v);
      await saveCurrent(`-${v}`);
      await new Promise((r) => setTimeout(r, 250));
    }
  } finally {
    viewer.camera.position.copy(prevPos);
    viewer.controls.update();
    viewer.setAutoRotate(rotating);
  }
}

/* ================= Toast ================= */

let toastTimer;
function toast(msg, ms = 2200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ================= Start ================= */

setActive(shapeGrid, shapeGrid.querySelector('[data-id="shape:sphere"]'));
setActive(iconGrid, iconGrid.querySelector('[data-id="icon:heart"]'));
setMaterial(state.material);
renderMaterialBalls();
viewer.setShadow(state.shadow);
viewer.setFov(state.fov);
viewer.setPadding(state.padding);
setSource('shape');
viewer.setView('three-quarter');
setActive($('#view-presets'), $('#view-presets [data-view="three-quarter"]'));
updateExportHint();
setPanel(window.innerWidth > 760);
requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.remove('no-anim')));
setSpace(state.space);

// for debugging from the console
window.__viewer = viewer;
