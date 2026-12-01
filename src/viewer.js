import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { EnvLibrary, loadImage, fetchFile } from './envs.js';
import { Effects } from './effects.js';
import { hdrUrl, jpgUrl, fileLabel } from './spaces.js';
import {
  createMaterial, applyValues, setMaterialEnv, applyBoxUV, setObjectScale,
  materialById, defaultValues,
} from './materials.js';

// Camera angles: azimuth and polar angle in degrees
const VIEW_PRESETS = {
  front:           { az: 0,   polar: 87 },
  'three-quarter': { az: 35,  polar: 82 },
  'three-quarter-l': { az: -35, polar: 82 },
  top:             { az: 20,  polar: 35 },
  low:             { az: 25,  polar: 96 },
  iso:             { az: 45,  polar: 60 },
};

export class Viewer {
  /**
   * @param container  element the canvas goes into; the canvas fills it
   */
  constructor(container) {
    this.container = container;
    this.aspect = 1;

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.VSMShadowMap;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.envs = new EnvLibrary(r, { cubeSize: 512 });
    this.env = this.envs.get('studio');
    this.scene.environment = this.env.pmrem;

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 400);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.autoRotateSpeed = 1.5;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 30;
    this.target = new THREE.Vector3();

    // Sun (direction found in the panorama) — the only direct light
    this.sun = new THREE.DirectionalLight('#ffffff', 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -4;
    sc.right = sc.top = 4;
    sc.near = 0.5;
    sc.far = 40;
    this.scene.add(this.sun, this.sun.target);

    // Shadow catcher on the ground
    this.shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 }));
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.receiveShadow = true;
    this.scene.add(this.shadowPlane);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.effects = new Effects(this.scene);

    this.materialId = 'glossy';
    this.values = { ...defaultValues('glossy'), color: materialById('glossy').color };
    this.material = createMaterial(this.materialId, this.env);
    applyValues(this.material, this.values);

    this.keepOriginalMaterials = true;
    this.isImportedModel = false;
    this.objScale = 1;
    this.radius = 1;
    this.fov = 30;
    this.padding = 1.25;
    this.horizon = 0;           // panorama rotation, degrees
    this.drift = 0;             // degrees/second of sky rotation
    this.exposure = 1;          // per-space base exposure
    this.intensity = 1;         // user multiplier
    this.reflection = 1;        // environment strength on the object
    this.shadowStrength = 0.5;
    this.grounded = false;
    this.space = null;

    this.gltfLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    this.gltfLoader.setDRACOLoader(draco);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this._ro = new ResizeObserver(() => this.layout());
    this._ro.observe(container);
    this.layout();

    this.clock = new THREE.Clock();
    this.frameListeners = new Set();
    this.frameCount = 0;
    r.setAnimationLoop(() => {
      const dt = Math.min(this.clock.getDelta(), 0.1);
      if (this.drift && this.effects.enabled) this.setHorizon(this.horizon + this.drift * dt);
      this.effects.update(dt);
      this.controls.update();
      r.render(this.scene, this.camera);
      this.frameCount++;
      for (const fn of this.frameListeners) fn(this);
    });
  }

  onFrame(fn) {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  /* ---------------- Space (panorama + light + effects) ---------------- */

  /** Load and switch to a space from spaces.js. Resolves when it is on screen. */
  async setSpace(space) {
    const token = (this._spaceToken = {});
    let env, bg = null;
    if (space.kind === 'hdri') {
      const [e, jpg] = await Promise.all([this.envs.loadHDRI(hdrUrl(space)), this._loadBackground(jpgUrl(space))]);
      env = e; bg = jpg;
    } else {
      env = this.envs.get(space.env);
    }
    if (token !== this._spaceToken) return; // a newer choice won

    this.space = space;
    this.env = env;
    this.scene.environment = env.pmrem;

    // background
    if (this.skybox) { this.scene.remove(this.skybox); this.skybox.geometry.dispose(); this.skybox.material.dispose(); this.skybox = null; }
    this.scene.background = null;
    this.backdropColor = null;
    this.grounded = space.kind === 'hdri' && space.ground != null;
    if (space.kind === 'hdri') {
      if (this.grounded) {
        // project the photo's floor onto a real ground so the object stands on it
        this.skybox = new GroundedSkybox(bg, space.ground, space.radius || 90, 128);
        this.skybox.position.y = space.ground - 0.01;
        this.scene.add(this.skybox);
      } else {
        this.scene.background = bg;
      }
    } else {
      this.backdropColor = new THREE.Color(space.backdrop[1]);
      this.scene.background = gradientBackground(space.backdrop);
    }

    this.drift = space.drift || 0;
    this.exposure = space.exposure || 1;
    this._applyExposure();
    this.effects.set(space.effects || [], { grounded: this.grounded });

    // Sun from the panorama (night spaces cap it: street lamps are not a sun)
    this.sunInfo = { ...env.sun, strength: Math.min(env.sun.strength, space.sun ?? 1) };
    this.setHorizon(space.horizon || 0);
    this._applySun();

    this.controls.maxPolarAngle = this.grounded ? THREE.MathUtils.degToRad(88) : Math.PI;
    this._placeObject();
    this._syncEnv();
  }

  async _loadBackground(url) {
    this._bgCache ||= new Map();
    if (this._bgCache.has(url)) return this._bgCache.get(url);
    const objectUrl = URL.createObjectURL(await fetchFile(url));
    let img;
    try {
      img = await loadImage(objectUrl);
    } catch {
      throw new Error(`${fileLabel(url)} → could not decode image`);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
    // fit the GPU: some devices top out at 4096 px textures
    const max = this.renderer.capabilities.maxTextureSize;
    let t;
    if (img.width > max) {
      const c = document.createElement('canvas');
      c.width = max;
      c.height = Math.round((img.height / img.width) * max);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      t = new THREE.CanvasTexture(c);
    } else {
      t = new THREE.Texture(img);
      t.needsUpdate = true;
    }
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this._bgCache.set(url, t);
    return t;
  }

  setHorizon(deg) {
    this.horizon = ((deg % 360) + 360) % 360;
    const rad = THREE.MathUtils.degToRad(this.horizon);
    this.scene.environmentRotation.y = rad;
    this.scene.backgroundRotation.y = rad;
    if (this.skybox) this.skybox.rotation.y = rad;
    this._applySun();
    this._syncEnv();
  }

  setIntensity(v) {
    this.intensity = v;
    this._applyExposure();
  }

  setReflection(v) {
    this.reflection = v;
    this.scene.environmentIntensity = v;
    this._syncEnv();
    this.root.traverse((o) => {
      if (o.isMesh && o.material && o.material !== this.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = v;
    });
  }

  setShadow(v) {
    this.shadowStrength = v;
    this._applySun();
  }

  _applyExposure() {
    this.renderer.toneMappingExposure = this.exposure * this.intensity;
  }

  _applySun() {
    const s = this.sunInfo;
    if (!s) return;
    const dir = s.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(this.horizon));
    this.sun.position.copy(this.target).addScaledVector(dir, 15);
    this.sun.target.position.copy(this.target);
    this.sun.target.updateMatrixWorld();
    this.sun.color.copy(s.color);
    // a clear sun casts a crisp, strong shadow; an overcast sky only a soft contact shadow
    this.sun.intensity = 0.4 + s.strength * 3.2;
    this.sun.shadow.radius = THREE.MathUtils.lerp(14, 3, s.strength);
    this.sun.shadow.blurSamples = 16;
    this.shadowPlane.material.opacity = this.shadowStrength * (0.35 + s.strength * 0.45);
    // a floating object in an open sky has nothing to cast a shadow on
    const floatingInSky = this.space?.kind === 'hdri' && !this.grounded && !this.space.floor;
    this.shadowPlane.visible = this.shadowStrength > 0 && !floatingInSky;
  }

  _syncEnv() {
    setMaterialEnv(this.material, this.env, THREE.MathUtils.degToRad(this.horizon), this.reflection);
  }

  setAnimated(on) {
    this.effects.setAnimated(on);
  }

  /* ---------------- Material ---------------- */

  setMaterial(id, values = {}) {
    const def = materialById(id);
    const old = this.material;
    this.materialId = id;
    this.values = { ...defaultValues(id), color: def.color, ...values };
    this.material = createMaterial(id, this.env);
    applyValues(this.material, this.values);
    setObjectScale(this.material, this.objScale, this.radius);
    this._syncEnv();
    this._applyMaterials();
    old.dispose();
    return def;
  }

  setMaterialValue(key, value) {
    this.values[key] = value;
    applyValues(this.material, this.values);
  }

  setColor(hex) {
    this.setMaterialValue('color', hex);
  }

  setKeepOriginalMaterials(keep) {
    this.keepOriginalMaterials = keep;
    if (this.isImportedModel) this._applyMaterials();
  }

  _applyMaterials() {
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.originalMaterial) o.userData.originalMaterial = o.material;
      const useOriginal = this.isImportedModel && this.keepOriginalMaterials;
      o.material = useOriginal ? o.userData.originalMaterial : this.material;
      o.castShadow = true;
    });
  }

  /* ---------------- Object ---------------- */

  setGeometry(geometry) {
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.userData.generated = true;
    this.isImportedModel = false;
    this._setObject(mesh);
  }

  async loadModelFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.isImportedModel = true;
      this._setObject(gltf.scene);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  _setObject(obj) {
    // Refuse empty geometry before touching the current object: its bounds are infinite,
    // and the camera fit would turn into NaN and leave the screen black for good.
    const check = new THREE.Box3().setFromObject(obj);
    const checkSize = check.getSize(new THREE.Vector3());
    if (check.isEmpty() || !Number.isFinite(checkSize.x + checkSize.y + checkSize.z) || Math.max(checkSize.x, checkSize.y, checkSize.z) <= 0) {
      throw new Error('Nothing to show: this element has no visible geometry');
    }

    for (const child of [...this.root.children]) {
      this.root.remove(child);
      child.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose();
          const orig = o.userData.originalMaterial;
          if (orig && orig !== this.material) [].concat(orig).forEach((m) => m.dispose());
        }
      });
    }

    // Normalise: centred, largest side = 2 (roughly a 2 m sculpture in the photo spaces)
    const wrapper = new THREE.Group();
    wrapper.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = 2 / Math.max(size.x, size.y, size.z, 1e-6);
    obj.position.sub(center);
    wrapper.scale.setScalar(scale);
    this.root.add(wrapper);
    this.wrapper = wrapper;

    this.objScale = scale;
    obj.traverse((o) => {
      if (o.isMesh && o.userData.generated) applyBoxUV(o.geometry, scale);
    });
    this._applyMaterials();

    const finalBox = new THREE.Box3().setFromObject(wrapper);
    this.halfHeight = (finalBox.max.y - finalBox.min.y) / 2;
    this.radius = finalBox.getBoundingSphere(new THREE.Sphere()).radius;
    setObjectScale(this.material, scale, this.radius);
    this._placeObject();
  }

  /** On the ground in photo spaces, floating at the origin elsewhere. */
  _placeObject() {
    if (!this.wrapper) return;
    const lift = this.grounded ? this.halfHeight + 0.002 : 0;
    const prevTarget = this.target.clone();
    this.root.position.y = lift;
    this.target.set(0, lift, 0);
    this.shadowPlane.position.y = this.grounded ? 0.001 : -this.halfHeight - 0.002;
    // keep the camera's offset from the object when the object moves
    this.camera.position.add(this.target.clone().sub(prevTarget));
    this.controls.target.copy(this.target);
    this._applySun();
    this.frame();
  }

  /* ---------------- Camera ---------------- */

  setFov(fov) {
    this.fov = fov;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.frame();
  }

  setPadding(p) {
    this.padding = p;
    this.frame();
  }

  _fitDistance(aspect = this.camera.aspect) {
    const vHalf = THREE.MathUtils.degToRad(this.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const half = Math.min(vHalf, hHalf);
    return (this.radius * this.padding) / Math.sin(half);
  }

  frame() {
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize().multiplyScalar(this._fitDistance());
    this.controls.target.copy(this.target);
    this.camera.position.copy(this.target).add(dir);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setView(name) {
    const v = VIEW_PRESETS[name];
    let polar = v.polar;
    if (this.grounded) polar = Math.min(polar, 86);
    const s = new THREE.Spherical(this._fitDistance(), THREE.MathUtils.degToRad(polar), THREE.MathUtils.degToRad(v.az));
    this.controls.target.copy(this.target);
    this.camera.position.setFromSpherical(s).add(this.target);
    this.controls.update();
  }

  setAutoRotate(on) {
    this.controls.autoRotate = on;
  }

  layout() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /* ---------------- Export ---------------- */

  /**
   * Render one frame and return an image blob.
   * @param longSide   output long side in px
   * @param ratio      output width / height
   * @param background true = the space around the object, false = object only (transparent)
   * @param type       'image/png' or 'image/jpeg' (JPEG has no alpha: object only gets a white backdrop)
   */
  async exportImage(longSide, ratio, { background = true, type = 'image/png', quality = 0.92 } = {}) {
    const [w, h] = exportSize(longSide, ratio);
    const prevBg = this.scene.background;

    if (!background) {
      this.scene.background = null;
      if (this.skybox) this.skybox.visible = false;
      this.effects.setVisible(false);
      this.renderer.setClearColor(0x000000, 0);
    }

    let pending;
    try {
      pending = this._withExportCamera(w, h, () => {
        this.renderer.render(this.scene, this.camera);
        let canvas = this.renderer.domElement;
        if (type === 'image/jpeg') {
          // JPEG has no transparency: flatten onto white instead of black
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(canvas, 0, 0);
          canvas = c;
        }
        // toBlob snapshots the bitmap synchronously, so the renderer can be resized right after
        return new Promise((res) => canvas.toBlob(res, type, quality));
      });
    } finally {
      this.scene.background = prevBg;
      if (this.skybox) this.skybox.visible = true;
      this.effects.setVisible(true);
    }
    const blob = await pending;
    return { blob, width: w, height: h };
  }

  exportPNG(longSide, ratio, opts = {}) {
    return this.exportImage(longSide, ratio, { ...opts, type: 'image/png' });
  }

  /** Resize renderer and camera to the export frame, run fn, restore. Returns fn's result. */
  _withExportCamera(w, h, fn) {
    const prevSize = this.renderer.getSize(new THREE.Vector2());
    const prevRatio = this.renderer.getPixelRatio();
    const prevCam = this.camera.position.clone();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the object the same size relative to the shorter side
    const dir = this.camera.position.clone().sub(this.target).normalize();
    this.camera.position.copy(this.target).addScaledVector(dir, this._fitDistance(w / h));
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    try {
      return fn();
    } finally {
      this.renderer.setPixelRatio(prevRatio);
      this.renderer.setSize(prevSize.x, prevSize.y, false);
      this.camera.position.copy(prevCam);
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * True vector SVG of the object: every visible triangle as a flat-filled polygon,
   * lit by a fixed key/fill/rim rig relative to the camera, sorted back to front.
   * Materials (reflections, glass, textures) cannot be expressed in vector and are dropped;
   * only the object's colour and its light and shade remain.
   */
  exportVectorSVG(longSide, ratio) {
    const [w, h] = exportSize(longSide, ratio);
    const polys = this._withExportCamera(w, h, () => {
      const out = [];
      const cam = this.camera;
      const proj = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const camPos = cam.position;
      // light directions given in camera space (x right, y up, z towards the viewer)
      const toWorld = (x, y, z) => new THREE.Vector3(x, y, z).normalize().transformDirection(cam.matrixWorld);
      const key = toWorld(-0.55, 0.75, 0.6);
      const fill = toWorld(0.7, 0.1, 0.5);
      const rim = toWorld(0.1, 0.5, -1);

      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      const view = new THREE.Vector3(), centre = new THREE.Vector3(), half = new THREE.Vector3();
      const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3();
      const toScreen = (v, o) => {
        o.copy(v).applyMatrix4(proj);
        return o.set((o.x * 0.5 + 0.5) * w, (0.5 - o.y * 0.5) * h, o.z);
      };

      this.root.updateMatrixWorld(true);
      this.root.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        const g = o.geometry;
        const pos = g.attributes.position;
        if (!pos) return;
        const base = baseColorOf(o.material);
        const idx = g.index;
        const count = idx ? idx.count : pos.count;
        const m = o.matrixWorld;
        const flip = m.determinant() < 0;
        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
          a.fromBufferAttribute(pos, i0).applyMatrix4(m);
          b.fromBufferAttribute(pos, i1).applyMatrix4(m);
          c.fromBufferAttribute(pos, i2).applyMatrix4(m);
          n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
          if (flip) n.negate();
          const len = n.length();
          if (len < 1e-12) continue;
          n.divideScalar(len);
          centre.copy(a).add(b).add(c).divideScalar(3);
          view.subVectors(camPos, centre).normalize();
          if (n.dot(view) <= 0) continue; // faces away from the camera

          toScreen(a, pa); toScreen(b, pb); toScreen(c, pc);
          const area = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y);
          if (Math.abs(area) < 0.02) continue; // sub-pixel sliver

          const diff = Math.max(0, n.dot(key)) * 0.85 + Math.max(0, n.dot(fill)) * 0.25;
          const rimL = Math.pow(1 - Math.max(0, n.dot(view)), 3) * Math.max(0, n.dot(rim) + 0.3) * 0.5;
          half.copy(view).add(key).normalize();
          const spec = Math.pow(Math.max(0, n.dot(half)), 40) * 0.35;
          const lit = 0.18 + diff;
          const col = [0, 1, 2].map((k) => toSrgb(base[k] * lit + rimL + spec));
          out.push({ depth: centre.distanceTo(camPos), pts: [pa.x, pa.y, pb.x, pb.y, pc.x, pc.y], col });
        }
      });
      return out;
    });

    polys.sort((p, q) => q.depth - p.depth); // painter's order: far to near
    const f = (v) => Math.round(v * 10) / 10;
    const hex = (col) => '#' + col.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
    const parts = [];
    for (const p of polys) {
      const fill = hex(p.col);
      const d = `M${f(p.pts[0])} ${f(p.pts[1])}L${f(p.pts[2])} ${f(p.pts[3])}L${f(p.pts[4])} ${f(p.pts[5])}Z`;
      // a hairline stroke in the same colour hides the anti-aliasing seams between faces
      parts.push(`<path d="${d}" fill="${fill}" stroke="${fill}"/>`);
    }
    const svg =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n` +
      `<g stroke-width="0.6" stroke-linejoin="round">\n${parts.join('\n')}\n</g>\n</svg>\n`;
    return { blob: new Blob([svg], { type: 'image/svg+xml' }), width: w, height: h, faces: polys.length };
  }
}

function exportSize(longSide, ratio) {
  return ratio >= 1 ? [longSide, Math.round(longSide / ratio)] : [Math.round(longSide * ratio), longSide];
}

/** Linear base colour of a material, for the vector export. */
function baseColorOf(mat) {
  const m = Array.isArray(mat) ? mat[0] : mat;
  const c = m?.color || m?.uniforms?.uTint?.value;
  if (c?.isColor) return [c.r, c.g, c.b];
  if (c?.isVector3) return [c.x, c.y, c.z];
  return [0.6, 0.6, 0.6];
}

function toSrgb(v) {
  v = Math.min(1, Math.max(0, v));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** Vertical gradient used as the backdrop of the procedural studios. */
function gradientBackground([top, bottom]) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
