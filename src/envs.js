import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/*
  Procedural photo-studio environments. Each is a small scene of emissive softboxes,
  strip lights and a graded backdrop, captured into:
    - a cube render target (HDR, mip-mapped) — sampled directly by the glass shader
    - a PMREM texture — used as scene.environment by standard PBR materials
  Chrome and glass only look good if there is something bright and shaped to reflect;
  these setups mimic real product-shoot lighting.
*/

const PRESETS = {
  // Neutral grey studio: big key softbox, fill card, two rim strips.
  // Grey seamless studio: big overhead key, tall strips either side, a back card.
  studio: {
    sky: ['#a9a9ab', '#8a8a8c', '#6a6a6c'],
    boxes: [
      { size: [3, 10], pos: [-5, 1, 5], power: 0 },            // black flag (gives chrome its contrast)
      { size: [2, 10], pos: [5, 1, -5], power: 0 },            // black flag back-right
      { size: [9, 5], pos: [-3, 6.5, 5], power: 5 },           // overhead key, front-left
      { size: [1.0, 9], pos: [6, 1, 1.5], power: 9 },          // tall strip right
      { size: [1.0, 9], pos: [-6, 1, -2], power: 7 },          // tall strip left-back
      { size: [7, 2.2], pos: [0, 5, -7], power: 5 },           // back top card
      { size: [12, 12], pos: [0, -6, 0], power: 0.7 },         // floor bounce
      { size: [3, 3], pos: [4, 3, 6], power: 3 },              // small fill
    ],
  },
  // Bright, low-contrast cyclorama.
  soft: {
    sky: ['#d6d6d8', '#b4b4b6', '#7a7a7c'],
    boxes: [
      { size: [14, 9], pos: [0, 8, 3], power: 3.2 },
      { size: [8, 7], pos: [-7, 2, 2], power: 2.2 },
      { size: [8, 7], pos: [7, 2, 2], power: 1.8 },
      { size: [1.2, 10], pos: [0, 1, -7], power: 4 },
    ],
  },
  // Black studio with thin strip lights — crisp edges on glass and metal.
  dramatic: {
    sky: ['#121214', '#060606', '#000000'],
    boxes: [
      { size: [1.4, 11], pos: [-4.5, 1, 2.5], power: 16 },     // tall strip left
      { size: [1.2, 11], pos: [4.5, 1, -2], power: 13 },       // tall strip right-back
      { size: [9, 1.0], pos: [0, 6, -3], power: 10 },          // top strip behind
      { size: [12, 7], pos: [0.5, 7, -2.5], power: 2.8 },      // large soft overhead-back (gradient on flat faces)
      { size: [12, 7], pos: [0, 1, 9], power: 0.5 },           // faint card behind camera
      { size: [7, 7], pos: [0.5, -6, -1.5], power: 1.8 },      // light table under the object (glass glows from within)
    ],
  },
  // Grey studio with a hot orange panel on one side.
  warm: {
    sky: ['#8e8e90', '#6a6a6c', '#4a4a4c'],
    boxes: [
      { size: [3, 10], pos: [-5, 1, 5], power: 0 },
      { size: [7, 4], pos: [-4, 5.5, 4], power: 5 },
      { size: [3.5, 8], pos: [6, 1, 0], power: 16, color: '#ff5a14' },
      { size: [1.0, 9], pos: [-5, 1, -4], power: 7 },
      { size: [8, 8], pos: [3, -6, 2], power: 1.6, color: '#ff7a33' },
      { size: [10, 10], pos: [0, 8, 0], power: 1.2 },
    ],
  },
};


function buildScene(preset) {
  const scene = new THREE.Scene();

  // Graded backdrop sphere
  const [top, mid, bottom] = preset.sky.map((c) => new THREE.Color(c));
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(40, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTop: { value: top }, uMid: { value: mid }, uBottom: { value: bottom } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uTop, uMid, uBottom; varying vec3 vDir;
        void main(){ float y = vDir.y; vec3 c = y > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.9, y)) : mix(uMid, uBottom, smoothstep(0.0, 0.6, -y));
        gl_FragColor = vec4(c, 1.0); }`,
    })
  );
  scene.add(sky);

  // Softboxes: emissive cards with slightly soft edges, all facing the centre
  const edgeTex = softboxTexture();
  for (const b of preset.boxes) {
    const color = new THREE.Color(b.color || '#ffffff').multiplyScalar(b.power);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(b.size[0], b.size[1]),
      // power 0 = a black flag: a matte card that blocks the backdrop
      new THREE.MeshBasicMaterial({ color, map: b.power > 0 ? edgeTex : null, side: THREE.DoubleSide, toneMapped: false })
    );
    m.position.set(...b.pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
  return scene;
}

// White card fading a little at the border, so reflections have soft-but-defined edges
let _edge;
function softboxTexture() {
  if (_edge) return _edge;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 92);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.75, '#f0f0f0');
  g.addColorStop(1, '#202020');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _edge = new THREE.CanvasTexture(c);
  return _edge;
}

/**
 * Per-renderer cache of captured environments.
 * get(name) → { cube: CubeTexture (HDR, mipmapped), pmrem: Texture }
 */
export class EnvLibrary {
  constructor(renderer, { cubeSize = 512 } = {}) {
    this.renderer = renderer;
    this.cubeSize = cubeSize;
    this.pmremGen = new THREE.PMREMGenerator(renderer);
    this.cache = new Map();
  }

  get(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const scene = buildScene(PRESETS[name] || PRESETS.studio);
    const rt = new THREE.WebGLCubeRenderTarget(this.cubeSize, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const cam = new THREE.CubeCamera(0.1, 100, rt);
    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    cam.update(this.renderer, scene);
    this.renderer.toneMapping = prevTone;
    const pmrem = this.pmremGen.fromCubemap(rt.texture).texture;
    // studio key softbox sits up and to the front-left
    const sun = { dir: new THREE.Vector3(-0.45, 0.75, 0.5).normalize(), strength: 0.35, color: new THREE.Color('#ffffff') };
    const env = { cube: rt.texture, pmrem, sun };
    this.cache.set(name, env);
    return env;
  }

  /** Load a real HDR panorama: PMREM for PBR, a mip-mapped cube for glass, and the sun's direction. */
  async loadHDRI(url) {
    if (this.cache.has(url)) return this.cache.get(url);
    let tex, sun;
    // packed PNG: a file named *.rgbe.png, or the same file embedded as a data: URL
    if (url.endsWith('.rgbe.png') || url.startsWith('data:image/png')) {
      const { data, width, height } = await decodeRgbePng(url);
      sun = findSun({ data, width, height });
      // 16-bit floats: linear filtering of 32-bit float textures is missing on many GPUs
      // (Safari, phones, some laptops) — the same reason three.js RGBELoader defaults to half floats
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 65000));
      tex = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = true;
      tex.needsUpdate = true;
    } else {
      tex = await new RGBELoader().setDataType(THREE.FloatType).loadAsync(url);
      sun = findSun(tex.image);
    }
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = this.pmremGen.fromEquirectangular(tex).texture;
    const rt = new THREE.WebGLCubeRenderTarget(512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.fromEquirectangularTexture(this.renderer, tex);
    tex.dispose();
    const env = { cube: rt.texture, pmrem, sun };
    this.cache.set(url, env);
    return env;
  }
}

/**
 * Decode an HDR panorama shipped as a lossless PNG (see scripts/pack-hdr.mjs):
 * left half = RGB mantissas, right half = shared exponent. Returns linear float pixels
 * identical to what RGBELoader would produce from the original .hdr.
 */
/** Fetch a published file as a Blob, with an error that names the file and the reason. */
export async function fetchFile(url) {
  const name = url.startsWith('data:') ? 'embedded file' : url;
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error(`${name} → network error (${e.message})`);
  }
  if (!res.ok) throw new Error(`${name} → HTTP ${res.status}`);
  const type = res.headers.get('content-type') || '';
  // a server that doesn't have the file often answers with a web page (sign-in, 404 page…)
  if (type.includes('text/html')) throw new Error(`${name} → got a web page instead of the file`);
  return res.blob();
}

async function decodeRgbePng(url) {
  const blob = await fetchFile(url);
  let src;
  try {
    src = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch {
    // older browsers: decode through an <img>
    src = await loadImage(URL.createObjectURL(blob));
  }
  const W = src.width, width = W / 2, height = src.height;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0);
  src.close?.();
  const px = ctx.getImageData(0, 0, W, height).data;

  const out = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const m = (y * W + x) * 4;
      const e = px[(y * W + width + x) * 4];
      const o = (y * width + x) * 4;
      // same conversion as three.js RGBELoader
      const scale = e === 0 ? 0 : Math.pow(2, e - 128) / 255;
      out[o] = px[m] * scale;
      out[o + 1] = px[m + 1] * scale;
      out[o + 2] = px[m + 2] * scale;
      out[o + 3] = 1;
    }
  }
  return { data: out, width, height };
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${src.slice(0, 80)} → could not decode image`));
    img.src = src;
  });
}

/**
 * Find the brightest region of an equirectangular HDR and turn it into a light direction.
 * Strength tells a hard sun (bright, small) from overcast or night skies.
 */
function findSun({ data, width, height }) {
  let best = 0, bx = 0, by = 0, total = 0;
  const step = 2;
  for (let y = 0; y < height * 0.6; y += step) {          // ignore the floor half
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      total += l;
      if (l > best) { best = l; bx = x; by = y; }
    }
  }
  const avg = total / ((width / step) * (height * 0.6 / step));
  const i = (by * width + bx) * 4;
  const color = new THREE.Color(data[i], data[i + 1], data[i + 2]);
  const m = Math.max(color.r, color.g, color.b, 1e-6);
  color.multiplyScalar(1 / m);

  // three.js equirect: u = atan(z, x) / 2π + 0.5, v = asin(y) / π + 0.5; image row 0 is the top
  const u = (bx + 0.5) / width;
  const v = 1 - (by + 0.5) / height;
  const lon = (u - 0.5) * Math.PI * 2;
  const lat = (v - 0.5) * Math.PI;
  const dir = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
  if (dir.y < 0.08) dir.y = 0.08;
  dir.normalize();

  // ratio of peak to average: a clear sun is hundreds of times brighter than the sky
  const ratio = best / Math.max(avg, 1e-6);
  const strength = THREE.MathUtils.clamp((ratio - 8) / 120, 0, 1);
  return { dir, strength, color };
}
