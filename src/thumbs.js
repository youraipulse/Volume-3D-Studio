import * as THREE from 'three';
import { EnvLibrary } from './envs.js';
import { createMaterial, applyValues, setMaterialEnv, applyBoxUV, setObjectScale } from './materials.js';

// Renders small previews (element cards, material balls) in a separate renderer,
// with the same studio environment and material library as the main view.
export class Thumbs {
  constructor(size = 160) {
    this.size = size;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.setClearColor(0x000000, 0);

    this.envs = new EnvLibrary(r, { cubeSize: 256 });
    this.env = this.envs.get('studio');

    this.scene = new THREE.Scene();
    this.scene.environment = this.env.pmrem;
    const key = new THREE.DirectionalLight('#ffffff', 1.2);
    key.position.set(4, 6, 6);
    const rim = new THREE.DirectionalLight('#ffffff', 0.8);
    rim.position.set(-5, 3, -5);
    this.scene.add(key, rim);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    this.dir = new THREE.Vector3().setFromSpherical(
      new THREE.Spherical(1, THREE.MathUtils.degToRad(70), THREE.MathUtils.degToRad(35))
    );

    this.mesh = new THREE.Mesh();
    this.holder = new THREE.Group();
    this.holder.add(this.mesh);
    this.scene.add(this.holder);

    this.cache = new Map(); // id -> geometry
    this.materials = new Map(); // material id -> material
    this._job = 0;
  }

  _material(id, values) {
    let m = this.materials.get(id);
    if (!m) {
      m = createMaterial(id, this.env);
      setMaterialEnv(m, this.env, THREE.MathUtils.degToRad(40), 1);
      this.materials.set(id, m);
    }
    applyValues(m, values);
    return m;
  }

  _geometry(id, build) {
    let geo = this.cache.get(id);
    if (!geo) {
      geo = build();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const size = geo.boundingBox.getSize(new THREE.Vector3());
      geo.userData.scale = 2 / Math.max(size.x, size.y, size.z, 1e-6);
      applyBoxUV(geo, geo.userData.scale);
      this.cache.set(id, geo);
    }
    return geo;
  }

  /**
   * Render each {id, build, img, materialId?, values?} item.
   * `spec` = {id, values} is the material for items that don't name their own.
   * A newer call cancels an older one still in progress.
   */
  async renderAll(items, spec, channel = 'cards') {
    this._jobs ||= {};
    const job = (this._jobs[channel] = (this._jobs[channel] || 0) + 1);
    for (const item of items) {
      if (job !== this._jobs[channel]) return;
      const matId = item.materialId || spec.id;
      const values = item.values || spec.values;
      item.img.src = this._render(this._geometry(item.id, item.build), this._material(matId, values));
      await new Promise((r) => setTimeout(r, 0)); // keep the main view smooth
    }
  }

  _render(geo, material) {
    this.mesh.geometry = geo;
    this.mesh.material = material;
    setObjectScale(material, geo.userData.scale, 1);
    const bs = geo.boundingSphere;
    this.mesh.position.copy(bs.center).multiplyScalar(-1);
    this.holder.scale.setScalar(1 / bs.radius);
    const dist = 1.12 / Math.sin(THREE.MathUtils.degToRad(15));
    this.camera.position.copy(this.dir).multiplyScalar(dist);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}
